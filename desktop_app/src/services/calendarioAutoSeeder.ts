/**
 * Siembra eventos fiscales sin inferir obligaciones desde el RUC.
 * Solo genera obligaciones explícitamente confirmadas en Mis Empresas.
 * Ajusta fines de semana y feriados registrados por empresa; las fechas finales
 * deben contrastarse con el calendario oficial SRI del ejercicio y sus excepciones.
 */
import { db, type EventoFiscalEntity } from '../db/database';
import { ajustarFechaVencimientoSRI } from './calendarioFecha';
import {
  generarEventosEmpresa,
  type ResponsabilidadesTributarias
} from '../../../shared/calendarioFiscalRules';

export function tieneRucValidoParaCalendario(ruc: string): boolean {
  const normalized = String(ruc || '').replace(/\D/g, '');
  return normalized.length === 13 && !/^0+$/.test(normalized);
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
  const normalizedRuc = String(ruc || '').replace(/\D/g, '');
  // No borrar ni regenerar obligaciones si falta un RUC ecuatoriano válido.
  // Un identificador incompleto no debe convertirse en obligaciones ficticias.
  if (!tieneRucValidoParaCalendario(normalizedRuc)) {
    return { creados: 0, actualizados: 0 };
  }
  const generated = generarEventosEmpresa({
    id: eid,
    nombre: empresaNombre,
    ruc: normalizedRuc,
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
    const fechaAjustada = ajustarFechaVencimientoSRI(item.fechaBase, feriadosLocales);
    const detalleFecha = fechaAjustada !== item.fechaBase
      ? `Fecha base ${item.fechaBase}; ajustada a ${fechaAjustada} por fines de semana/feriados registrados${fuenteFeriadosLocales ? ` (${fuenteFeriadosLocales})` : ''}.`
      : `Fecha base calculada por noveno dígito (${item.novenoDigito}); verificar feriados nacionales/locales no registrados con el calendario oficial SRI.`;
    const evento: EventoFiscalEntity = {
      id: item.id,
      fecha: fechaAjustada,
      titulo: `${item.obligacion.toUpperCase()} — ${item.periodo} · ${empresaNombre}`,
      tipo: item.obligacion === 'ats' ? 'retencion' : 'impuesto',
      descripcion: `RUC ${normalizedRuc}. ${detalleFecha}`,
      clientesIds: [eid],
      declaradoPor: existente?.declaradoPor || {},
      periodo: item.periodo,
      obligacion: item.obligacion,
      fuente: item.fuente,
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
    detail: { empresaId: eid, ruc: normalizedRuc }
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
