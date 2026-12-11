/**
 * Servicio de Notificaciones Locales y PWA para MakiPartner Mobile.
 * Permite alertar al contador cuando Desktop procesa un comprobante o hay vencimientos inminentes.
 */

export async function requestNotificationPermission(): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }

  if (Notification.permission === 'granted') {
    return true;
  }

  if (Notification.permission !== 'denied') {
    const permission = await Notification.requestPermission();
    return permission === 'granted';
  }

  return false;
}

export function showLocalNotification(title: string, options?: NotificationOptions): void {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return;
  }

  if (Notification.permission === 'granted') {
    try {
      new Notification(title, {
        icon: '/favicon.ico',
        badge: '/favicon.ico',
        ...options
      });

      // Vibración háptica en teléfonos móviles si está soportado
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate([100, 50, 100]);
      }
    } catch (e) {
      console.warn('[Notification Service] Error mostrando notificación:', e);
    }
  }
}

export function notificarComprobanteProcesadoDesktop(
  tipoComprobante: string,
  empresaNombre: string,
  total: number
): void {
  showLocalNotification('✅ Comprobante Procesado por Desktop', {
    body: `${tipoComprobante} de ${empresaNombre} ($${total.toFixed(2)}) fue ingresado como asiento contable en tu PC.`,
    tag: 'scan_processed'
  });
}

export function notificarVencimientoUrgente(
  tipoObligacion: string,
  empresaNombre: string,
  fechaLimite: string
): void {
  showLocalNotification('⚠️ Vencimiento SRI Próximo (<48h)', {
    body: `${tipoObligacion} de ${empresaNombre} vence el ${fechaLimite}. Revise las facturas pendientes.`,
    tag: `venc_${fechaLimite}`
  });
}

export function notificarConciliacionLista(empresaNombre: string): void {
  showLocalNotification('⚖️ Conciliación Bancaria Lista', {
    body: `El cruce entre Mayor y Banco para ${empresaNombre} fue procesado exitosamente por Desktop.`,
    tag: 'conciliacion_done'
  });
}

/**
 * Evalúa vencimientos guardados y notifica únicamente eventos reales del calendario.
 * Se ejecuta al abrir/actualizar la pantalla; las notificaciones en segundo plano
 * requieren un servicio push/worker del proyecto y no se simulan aquí.
 */
export function notificarVencimientosDelCalendario(
  vencimientos: Array<{ id: string; tipoObligacion: string; empresaNombre?: string; fechaLimite: string; estado: string }>
): void {
  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return;
  const today = new Date();
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  for (const item of vencimientos) {
    if (item.estado === 'declarado' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(item.fechaLimite)) continue;
    const [year, month, day] = item.fechaLimite.split('-').map(Number);
    const dueUtc = Date.UTC(year, month - 1, day);
    const days = Math.round((dueUtc - todayUtc) / 86400000);
    if (days < 0 || days > 7) continue;
    const dedupeKey = `maki_fiscal_notified_${todayKey}_${item.id}_${item.fechaLimite}`;
    try {
      if (window.localStorage.getItem(dedupeKey) === '1') continue;
    } catch {
      // Si el almacenamiento está bloqueado, no se omite una alerta fiscal.
    }
    const when = days === 0 ? 'vence hoy' : `vence en ${days} día(s)`;
    showLocalNotification(`⏰ ${item.tipoObligacion} — ${when}`, {
      body: `${item.empresaNombre || 'Empresa'} · fecha límite: ${item.fechaLimite}`,
      tag: `fiscal-${item.id}`,
    });
    try {
      window.localStorage.setItem(dedupeKey, '1');
    } catch {
      // El fallo de almacenamiento no debe interrumpir la pantalla.
    }
  }
}
