/**
 * Compatibilidad del antiguo sembrador fiscal.
 *
 * El sembrador anterior generaba IVA, retenciones y anticipos para todas las
 * empresas sin comprobar sus responsabilidades. Se desactiva esa inferencia:
 * los eventos sólo deben crearse desde reglas oficiales SRI importadas,
 * revisadas y vinculadas a la empresa.
 */
import { db, type EventoFiscalEntity } from '../db/database'

export async function sembrarCalendarioFiscal(
  empresaId: string | number,
  _ruc: string,
  _empresaNombre: string,
  anio = new Date().getFullYear(),
  _tieneEmpleados = false
): Promise<{ creados: number; actualizados: number }> {
  // Mantiene la API para los llamadores existentes, pero no fabrica obligaciones.
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('maki_calendario_actualizado', {
      detail: { empresaId: String(empresaId), anio, creados: 0, actualizados: 0, requiereFuenteSRI: true }
    }))
  }
  return { creados: 0, actualizados: 0 }
}

export async function sembrarCalendarioTodasEmpresas(
  _anio = new Date().getFullYear()
): Promise<void> {
  // No crear eventos genéricos al iniciar la aplicación.
}

export async function getEventosFiscales(): Promise<EventoFiscalEntity[]> {
  try {
    return await db.eventosFiscales.toArray()
  } catch (e) {
    console.warn('[calendarioAutoSeeder] Error obteniendo eventos:', e)
    return []
  }
}
