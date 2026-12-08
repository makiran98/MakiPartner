/**
 * proactiveDispatchService.ts — Despacho Proactivo Automatizado vía Webhooks / API WhatsApp
 * 
 * Permite que el Agente Senior envíe de forma 100% desatendida el Dictamen Ejecutivo Mensual
 * y las alertas fiscales a través de webhooks HTTP (compatible con n8n, Make, Zapier, Evolution API,
 * WhatsApp Cloud API, Telegram bots o servidores locales de mensajería).
 */

import { compilarResumenEjecutivo, generarMensajeWhatsApp } from './executiveBriefingGenerator'

export interface ConfiguracionDespacho {
  webhookUrl: string
  bearerToken?: string
  telefonoDestino: string
  nombreDestinatario: string
  autoDespachoFinMes: boolean
  ultimoDespacho?: string
}

const LLAVE_CONFIG_DESPACHO = 'maki_proactive_dispatch_config'

export function obtenerConfiguracionDespacho(): ConfiguracionDespacho {
  try {
    const raw = localStorage.getItem(LLAVE_CONFIG_DESPACHO)
    if (raw) return JSON.parse(raw)
  } catch (e) {
    console.warn('[proactiveDispatch] Error leyendo config:', e)
  }
  return {
    webhookUrl: '',
    bearerToken: '',
    telefonoDestino: '',
    nombreDestinatario: 'Director de Negocio',
    autoDespachoFinMes: false
  }
}

export function guardarConfiguracionDespacho(cfg: ConfiguracionDespacho): void {
  try {
    localStorage.setItem(LLAVE_CONFIG_DESPACHO, JSON.stringify(cfg))
  } catch (e) {
    console.warn('[proactiveDispatch] Error guardando config:', e)
  }
}

/**
 * Realiza una prueba de conexión rápida al endpoint Webhook
 */
export async function probarConexionWebhook(
  url: string,
  token?: string
): Promise<{ ok: boolean; status?: number; error?: string }> {
  if (!url || !url.startsWith('http')) {
    return { ok: false, error: 'URL de webhook inválida. Debe iniciar con http:// o https://' }
  }

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json'
    }
    if (token) headers['Authorization'] = `Bearer ${token}`

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        evento: 'maki_test_ping',
        origen: 'Tecont Agente CPA',
        timestamp: new Date().toISOString(),
        mensaje: 'Test de conectividad exitoso desde Tecont'
      })
    })

    if (res.ok || res.status === 200 || res.status === 201 || res.status === 204) {
      return { ok: true, status: res.status }
    } else {
      return { ok: false, status: res.status, error: `El servidor respondió con código HTTP ${res.status}` }
    }
  } catch (err: any) {
    return { ok: false, error: err.message || 'Error de red o timeout conectando al Webhook' }
  }
}

/**
 * Despacha automáticamente el Dictamen Ejecutivo del mes a través del Webhook configurado
 */
export async function despacharDictamenEjecutivo(
  empresaId: string | number,
  anio = new Date().getFullYear(),
  mes = new Date().getMonth() + 1
): Promise<{ ok: boolean; mensaje: string; timestamp: string }> {
  const cfg = obtenerConfiguracionDespacho()
  const timestamp = new Date().toLocaleString('es-EC')

  if (!cfg.webhookUrl) {
    return {
      ok: false,
      mensaje: 'No hay URL de Webhook configurada. Configura el endpoint en los ajustes de despacho proactivo.',
      timestamp
    }
  }

  try {
    const resumen = await compilarResumenEjecutivo(String(empresaId), anio, mes)
    const textoMensaje = generarMensajeWhatsApp(resumen)

    const payload = {
      evento: 'dictamen_ejecutivo_mensual',
      timestamp: new Date().toISOString(),
      origen: 'Tecont Agente CPA',
      empresa: {
        nombre: resumen.empresaNombre,
        ruc: resumen.ruc
      },
      periodo: resumen.periodo,
      destinatario: {
        telefono: cfg.telefonoDestino,
        nombre: cfg.nombreDestinatario
      },
      kpis: {
        totalVentas: resumen.ventas,
        totalCompras: resumen.compras,
        utilidadOperativa: resumen.utilidadOperativa,
        margenOperativoPct: resumen.margenOperativoPct,
        saldoBancos: resumen.saldoBancos,
        ivaPagar: resumen.ivaAPagar,
        creditoTributarioIva: resumen.creditoIvaFavor,
        diasVencimientoSri: resumen.diasRestantes,
        fechaVencimientoExacta: resumen.fechaVencimientoCompleta
      },
      dictamenContador: resumen.dictamenAuditor,
      mensajeTexto: textoMensaje
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json'
    }
    if (cfg.bearerToken) headers['Authorization'] = `Bearer ${cfg.bearerToken}`

    const res = await fetch(cfg.webhookUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    })

    if (res.ok || res.status === 200 || res.status === 201 || res.status === 204) {
      cfg.ultimoDespacho = timestamp
      guardarConfiguracionDespacho(cfg)
      return {
        ok: true,
        mensaje: `Dictamen de ${resumen.periodo} despachado exitosamente a ${cfg.nombreDestinatario} (${cfg.telefonoDestino || 'Webhook'}).`,
        timestamp
      }
    } else {
      return {
        ok: false,
        mensaje: `Error en el servidor de destino: HTTP ${res.status}`,
        timestamp
      }
    }
  } catch (err: any) {
    return {
      ok: false,
      mensaje: `Error de despacho: ${err.message}`,
      timestamp
    }
  }
}
