import type { TaxEvent } from '../countries/types'

/**
 * Obtiene el access token de Google almacenado tras el inicio de sesión
 */
export function getGoogleAccessToken(): string | null {
  return localStorage.getItem('maki_google_access_token')
}

/**
 * Guarda o actualiza el access token de Google
 */
export function setGoogleAccessToken(token: string): void {
  localStorage.setItem('maki_google_access_token', token)
}

/**
 * Elimina el access token de Google
 */
export function removeGoogleAccessToken(): void {
  localStorage.removeItem('maki_google_access_token')
}

/**
 * Formatea un objeto Date a YYYY-MM-DD
 */
function formatDate(d: Date): string {
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Sincroniza un evento fiscal individual a Google Calendar
 */
export async function createGoogleCalendarEvent(event: TaxEvent, token: string): Promise<boolean> {
  const dateStr = formatDate(event.date)

  const payload = {
    summary: `[MakiPartner] ${event.title} — ${event.client.nombre}`,
    description: `Obligación Fiscal: ${event.title}\nContribuyente: ${event.client.nombre} (RUC: ${event.client.ruc})\nTipo: ${event.type}\nEstado: ${event.status}\n\nEvento sincronizado automáticamente por MakiPartner.`,
    start: { date: dateStr },
    end: { date: dateStr },
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'popup', minutes: 24 * 60 }, // Notificación 1 día antes
        { method: 'popup', minutes: 120 }       // Notificación 2 horas antes
      ]
    }
  }

  const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  })

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}))
    console.error('[Google Calendar] Error creando evento:', res.status, errData)
    if (res.status === 401) {
      removeGoogleAccessToken()
    }
    return false
  }

  return true
}

/**
 * Sincroniza una lista de eventos fiscales con Google Calendar en lote
 */
export async function syncTaxEventsToGoogleCalendar(
  events: TaxEvent[],
  onProgress?: (current: number, total: number) => void
): Promise<{ synced: number; errors: number; needAuth?: boolean }> {
  const token = getGoogleAccessToken()
  if (!token) {
    return { synced: 0, errors: 0, needAuth: true }
  }

  let synced = 0
  let errors = 0
  const pendingEvents = events.filter(e => e.status !== 'done')

  for (let i = 0; i < pendingEvents.length; i++) {
    const ev = pendingEvents[i]
    if (onProgress) onProgress(i + 1, pendingEvents.length)

    const success = await createGoogleCalendarEvent(ev, token)
    if (success) {
      synced++
    } else {
      errors++
      // Si el token expiró, detener
      if (!getGoogleAccessToken()) {
        return { synced, errors, needAuth: true }
      }
    }
    // Pequeña pausa de 100ms para respetar cuotas de la API de Google
    await new Promise(r => setTimeout(r, 100))
  }

  return { synced, errors }
}

/**
 * Enviar un correo electrónico a través de la API de Gmail del usuario
 */
export async function sendEmailViaGmail(
  to: string,
  subject: string,
  bodyText: string
): Promise<{ ok: boolean; error?: string }> {
  const token = getGoogleAccessToken()
  if (!token) {
    return { ok: false, error: 'No has iniciado sesión con Google para enviar correos.' }
  }

  try {
    const utf8Subject = `=?utf-8?B?${btoa(unescape(encodeURIComponent(subject)))}?=`
    const messageParts = [
      `To: ${to}`,
      'Content-Type: text/plain; charset=utf-8',
      'MIME-Version: 1.0',
      `Subject: ${utf8Subject}`,
      '',
      bodyText
    ]
    const message = messageParts.join('\r\n')
    const encodedMessage = btoa(unescape(encodeURIComponent(message)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')

    const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ raw: encodedMessage })
    })

    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      return { ok: false, error: err.error?.message || 'Error al enviar por Gmail' }
    }

    return { ok: true }
  } catch (e: any) {
    return { ok: false, error: e.message || 'Error de red con Gmail' }
  }
}

/**
 * Envía automáticamente el correo de bienvenida al titular con su código de despacho
 */
export async function enviarCorreoBienvenida(
  email: string,
  nombre: string,
  codigoDespacho: string
): Promise<void> {
  const subject = `¡Bienvenido a MakiPartner! Tu Despacho: ${codigoDespacho}`
  const body = `Hola ${nombre},\n\n¡Te damos la bienvenida a MakiPartner, tu plataforma contable y tributaria inteligente!\n\nTu Despacho ha sido configurado exitosamente:\n- Titular del Despacho: ${nombre}\n- Código de Despacho Único: ${codigoDespacho}\n\n¿Cómo conectar a tus empleados?\n1. Tus empleados abren MakiPartner en sus computadoras.\n2. Ingresan a la pestaña "Soy Empleado".\n3. Introducen el código "${codigoDespacho}" y sus credenciales.\n\nAtentamente,\nEl Equipo de MakiPartner`

  try {
    await sendEmailViaGmail(email, subject, body)
  } catch (err) {
    console.warn('[Welcome Email] Envío omitido (sin sesión de Gmail activa):', err)
  }
}
