/**
 * Siembra eventos fiscales sin inferir obligaciones desde el RUC.
 * Solo genera obligaciones explícitamente confirmadas en Mis Empresas.
 * Los vencimientos son fechas base: deben validarse/ajustarse con el calendario
 * oficial SRI importado para el ejercicio (feriados y excepciones incluidos).
 */
import { db, type EventoFiscalEntity } from '../db/database';
import {
  generarEventosEmpresa,
  type ResponsabilidadesTributarias
} from '../../../shared/calendarioFiscalRules';

/**
 * Valida estructura básica de RUC ecuatoriano para mostrar el calendario.
 * No verifica el dígito con el SRI ni determina obligaciones tributarias.
 */
export function tieneRucValidoParaCalendario(value: unknown): boolean {
  if (typeof value !== 'string' && typeof value !== 'number') return false
  const digits = String(value).replace(/[\s-]/g, '')
  if (!/^\d{13}$/.test(digits) || /^0+$/.test(digits)) return false
  const provincia = Number(digits.slice(0, 2))
  const establecimiento = Number(digits.slice(-3))
  return provincia >= 1 && provincia <= 24 && establecimiento > 0
}

export async function sembrarCalendarioFiscal(
  empresaId: string | number,
  ruc: string,
  empresaNombre: string,
  anio = new Date().getFullYear(),
  _tieneEmpleados = false,
  responsabilidades?: ResponsabilidadesTributarias,
  feriadosLocales: string[] = [],
  fuenteFeriadosLocales = ''
): Promise<{ creados: number; actualizados: number }> {
  const eid = String(empresaId);
  const generated = generarEventosEmpresa({
    id: eid,
    nombre: empresaNombre,
    ruc,
    responsabilidades
  }, anio);

  // Retirar eventos automáticos obsoletos de este ejercicio cuando aún no
  // fueron marcados como cumplidos. Los eventos ya declarados se conservan.
  const generatedIds = new Set(generated.map(item => item.id));
  const existingForCompany = await db.eventosFiscales
    .filter(evento => (evento.clientesIds || []).includes(eid) &&
      typeof evento.id === 'string' &&
      (evento.id.startsWith(`fiscal-${eid}-`) || evento.id.startsWith(`fiscal-${eid}`)))
    .toArray();
  for (const oldEvent of existingForCompany) {
    const sameExercise = oldEvent.periodo?.startsWith(String(anio)) ||
      oldEvent.id?.includes(String(anio));
    if (sameExercise && oldEvent.id && !generatedIds.has(oldEvent.id) &&
        !Object.values(oldEvent.declaradoPor || {}).some(Boolean)) {
      await db.eventosFiscales.delete(oldEvent.id);
    }
  }

  let creados = 0;
  let actualizados = 0;
  for (const item of generated) {
    const existente = await db.eventosFiscales.get(item.id);
    const evento: EventoFiscalEntity = {
      id: item.id,
      fecha: item.fechaBase,
      titulo: `${item.obligacion.toUpperCase()} — ${item.periodo} · ${empresaNombre}`,
      tipo: item.obligacion === 'ats' ? 'retencion' : 'impuesto',
      descripcion: `RUC ${ruc}. Fecha base calculada por noveno dígito (${item.novenoDigito}). Confirmar fecha definitiva con calendario oficial SRI del ejercicio.${feriadosLocales.length ? ` Feriados locales registrados: ${feriadosLocales.join(', ')}.` : ''}${fuenteFeriadosLocales ? ` Fuente de feriados locales: ${fuenteFeriadosLocales}.` : ''}`,
      clientesIds: [eid],
      declaradoPor: existente?.declaradoPor || {},
      periodo: item.periodo,
      obligacion: item.obligacion,
      fuente: [item.fuente, fuenteFeriadosLocales].filter(Boolean).join(' · '),
      fechaBase: item.fechaBase
    };
    await db.eventosFiscales.put(evento);
    if (existente) actualizados++;
    else creados++;
  }

  window.dispatchEvent(new CustomEvent('maki_calendario_actualizado', {
    detail: { empresaId: eid, anio, creados, actualizados }
  }));
  window.dispatchEvent(new CustomEvent('calendario_fiscal_refresh', {
    detail: { empresaId: eid, ruc }
  }));
  return { creados, actualizados };
}

export async function sembrarCalendarioTodasEmpresas(anio = new Date().getFullYear()): Promise<void> {
  const empresas = await db.empresas.toArray();
  for (const empresa of empresas) {
    await sembrarCalendarioFiscal(
      String(empresa.id),
      empresa.ruc,
      empresa.nombre,
      anio,
      false,
      empresa.responsabilidadesTributarias,
      empresa.feriadosLocales || [],
      empresa.fuenteFeriadosLocales || ''
    );
  }
}

export async function getEventosFiscales(): Promise<EventoFiscalEntity[]> {
  try {
    return await db.eventosFiscales.toArray();
  } catch (error) {
    console.warn('[calendarioAutoSeeder] Error obteniendo eventos:', error);
    return [];
  }
}
