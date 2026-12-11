import { createHash } from "node:crypto";
import { initializeApp, getApps } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { logger } from "firebase-functions";
import { onSchedule } from "firebase-functions/v2/scheduler";

if (getApps().length === 0) initializeApp();

const db = getFirestore();

function dateInEcuador(daysFromToday = 0): string {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  const date = new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day) + daysFromToday));
  return date.toISOString().slice(0, 10);
}

function deliveryId(eventId: string, day: string): string {
  return createHash("sha256").update(`${eventId}:${day}`).digest("hex");
}

/**
 * Envía recordatorios de obligaciones fiscales cada día a las 08:00 (Ecuador).
 * Requiere tokens FCM guardados en despachos/{codigo}/push_tokens/{uid}.
 * No cambia ni declara obligaciones; solo notifica vencimientos pendientes.
 */
export const notificarVencimientosFiscales = onSchedule({
  schedule: "0 8 * * *",
  timeZone: "America/Guayaquil",
  region: "southamerica-west1",
  timeoutSeconds: 300,
  memory: "256MiB"
}, async () => {
  const today = dateInEcuador(0);
  const lastDay = dateInEcuador(7);
  const snapshot = await db.collectionGroup("vencimientos")
    .where("fechaLimite", ">=", today)
    .where("fechaLimite", "<=", lastDay)
    .get();

  let sent = 0;
  let skipped = 0;

  for (const eventDoc of snapshot.docs) {
    const path = eventDoc.ref.path.split("/");
    if (path.length !== 4 || path[0] !== "despachos" || path[2] !== "vencimientos") {
      skipped++;
      continue;
    }

    const event = eventDoc.data();
    if (event.estado === "declarado" || event.estado === "no_aplica" || event.estado === "cancelado") {
      skipped++;
      continue;
    }

    const despachoCode = path[1];
    const dueDate = String(event.fechaLimite || "");
    const eventId = eventDoc.id;
    const logRef = db.collection("despachos").doc(despachoCode)
      .collection("push_delivery_log").doc(deliveryId(eventId, today));

    const reserved = await db.runTransaction(async transaction => {
      const existing = await transaction.get(logRef);
      if (existing.exists) return false;
      transaction.create(logRef, {
        eventId,
        fechaLimite: dueDate,
        estado: "sending",
        createdAt: FieldValue.serverTimestamp()
      });
      return true;
    });
    if (!reserved) {
      skipped++;
      continue;
    }

    try {
      const tokenSnapshot = await db.collection("despachos").doc(despachoCode)
        .collection("push_tokens").get();
      const tokens = [...new Set(tokenSnapshot.docs
        .map(tokenDoc => String(tokenDoc.data().token || ""))
        .filter(Boolean))];

      if (tokens.length === 0) {
        await logRef.delete();
        skipped++;
        continue;
      }

      const daysLeft = Math.max(0, Math.round(
        (Date.parse(`${dueDate}T12:00:00-05:00`) - Date.parse(`${today}T12:00:00-05:00`)) / 86400000
      ));
      const title = daysLeft === 0 ? "Vencimiento tributario: vence hoy" : "Próximo vencimiento tributario";
      const obligation = String(event.tipoObligacion || event.obligacion || "Obligación tributaria");
      const company = String(event.empresaNombre || "Empresa");
      const body = `${company} · ${obligation} · fecha límite ${dueDate}`;

      let successCount = 0;
      let failureCount = 0;
      const invalidTokens: string[] = [];
      for (let offset = 0; offset < tokens.length; offset += 500) {
        const batch = tokens.slice(offset, offset + 500);
        const result = await getMessaging().sendEachForMulticast({
          tokens: batch,
          data: {
            title,
            body,
            url: "/?tab=calendario",
            eventId,
            fechaLimite: dueDate
          },
          webpush: { headers: { Urgency: "high", TTL: "86400" } }
        });
        successCount += result.successCount;
        failureCount += result.failureCount;
        result.responses.forEach((response, index) => {
          const code = response.error?.code || "";
          if (code.includes("registration-token-not-registered") || code.includes("invalid-registration-token")) {
            invalidTokens.push(batch[index]);
          }
        });
      }

      if (invalidTokens.length) {
        const stale = tokenSnapshot.docs.filter(doc => invalidTokens.includes(String(doc.data().token || "")));
        await Promise.all(stale.map(doc => doc.ref.delete()));
      }

      await logRef.set({
        estado: successCount > 0 ? "sent" : "failed",
        successCount,
        failureCount,
        sentAt: FieldValue.serverTimestamp()
      }, { merge: true });
      sent += successCount;
      if (successCount === 0) logger.warn("No se pudo entregar recordatorio fiscal", { despachoCode, eventId, failureCount });
    } catch (error) {
      await logRef.delete().catch(() => undefined);
      logger.error("Error enviando recordatorio fiscal", { despachoCode, eventId, error });
    }
  }

  logger.info("Proceso diario de recordatorios fiscales finalizado", { today, events: snapshot.size, sent, skipped });
});
