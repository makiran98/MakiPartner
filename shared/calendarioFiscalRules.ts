/**
 * Reglas puras y conservadoras del calendario fiscal de Ecuador.
 *
 * Importante: el RUC determina el dígito de vencimiento, NO determina por sí solo
 * qué formularios debe presentar un contribuyente. Cada obligación requiere
 * confirmación explícita en la ficha de la empresa.
 *
 * Las fechas generadas son fechas base. Para publicar fechas definitivas de un
 * ejercicio, importar el calendario oficial SRI del año (incluye feriados,
 * regímenes y excepciones) y confirmar las reglas con el contador.
 */
export type EstadoResponsabilidad = 'pendiente' | 'aplica' | 'no_aplica';
export type PeriodicidadIVA = 'mensual' | 'semestral' | 'ninguna';

export interface ResponsabilidadesTributarias {
  iva: { estado: EstadoResponsabilidad; periodicidad: PeriodicidadIVA };
  retenciones: EstadoResponsabilidad;
  impuestoRenta: EstadoResponsabilidad;
  ats: EstadoResponsabilidad;
  iessPatronal: EstadoResponsabilidad;
  decimos: EstadoResponsabilidad;
}

export const RESPONSABILIDADES_PENDIENTES: ResponsabilidadesTributarias = {
  iva: { estado: 'pendiente', periodicidad: 'ninguna' },
  retenciones: 'pendiente',
  impuestoRenta: 'pendiente',
  ats: 'pendiente',
  iessPatronal: 'pendiente',
  decimos: 'pendiente'
};

export interface EmpresaCalendarioInput {
  id: string;
  nombre: string;
  ruc: string;
  responsabilidades?: ResponsabilidadesTributarias;
}

export interface EventoCalendarioGenerado {
  id: string;
  empresaId: string;
  empresaNombre: string;
  ruc: string;
  obligacion: keyof ResponsabilidadesTributarias;
  periodo: string;
  fechaBase: string;
  novenoDigito: string;
  estado: 'pendiente_configuracion' | 'pendiente';
  fuente: 'regla_base_sri';
}

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (year: number, month: number, day: number) =>
  `${year}-${pad(month)}-${pad(day)}`;

export function obtenerNovenoDigito(ruc: string): string | null {
  const normalized = String(ruc || '').replace(/\D/g, '');
  if (normalized.length !== 13) return null;
  return normalized[8];
}

/** Día base mensual según noveno dígito, antes de aplicar feriados oficiales. */
export function obtenerFechaBaseRuc(year: number, month: number, ruc: string): string | null {
  const digit = obtenerNovenoDigito(ruc);
  if (!digit || month < 1 || month > 12) return null;
  const day = digit === '0' ? 28 : Number(digit) * 2 + 8;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return iso(year, month, Math.min(day, lastDay));
}

export function generarEventosEmpresa(
  empresa: EmpresaCalendarioInput,
  ejercicio: number
): EventoCalendarioGenerado[] {
  const ruc = String(empresa.ruc || '').replace(/\D/g, '');
  const digit = obtenerNovenoDigito(ruc);
  if (!digit) return [];
  const resp = empresa.responsabilidades || RESPONSABILIDADES_PENDIENTES;
  const result: EventoCalendarioGenerado[] = [];

  const add = (obligacion: keyof ResponsabilidadesTributarias, periodo: string, year: number, month: number, periodicidad: 'mensual' | 'semestral' = 'mensual') => {
    const date = obtenerFechaBaseRuc(year, month, ruc);
    if (!date) return;
    result.push({
      id: `fiscal-${empresa.id}-${obligacion}-${periodo}`,
      empresaId: empresa.id,
      empresaNombre: empresa.nombre,
      ruc,
      obligacion,
      periodo,
      fechaBase: date,
      novenoDigito: digit,
      estado: 'pendiente',
      fuente: 'regla_base_sri'
    });
  };

  // No se genera nada para una responsabilidad pendiente o no aplicable.
  if (resp.iva.estado === 'aplica' && resp.iva.periodicidad === 'mensual') {
    for (let m = 1; m <= 12; m++) {
      const dueMonth = m === 12 ? 1 : m + 1;
      add('iva', `${ejercicio}-${pad(m)}`, m === 12 ? ejercicio + 1 : ejercicio, dueMonth);
    }
  } else if (resp.iva.estado === 'aplica' && resp.iva.periodicidad === 'semestral') {
    add('iva', `${ejercicio}-S1`, ejercicio, 7, 'semestral');
    add('iva', `${ejercicio}-S2`, ejercicio + 1, 1, 'semestral');
  }

  if (resp.retenciones === 'aplica') {
    for (let m = 1; m <= 12; m++) {
      const dueMonth = m === 12 ? 1 : m + 1;
      add('retenciones', `${ejercicio}-${pad(m)}`, m === 12 ? ejercicio + 1 : ejercicio, dueMonth);
    }
  }
  if (resp.ats === 'aplica') {
    // El ATS es mensual y se presenta en el mes subsiguiente al período.
    for (let m = 1; m <= 12; m++) {
      const dueMonthIndex = m + 2;
      const dueYear = ejercicio + Math.floor((dueMonthIndex - 1) / 12);
      const dueMonth = ((dueMonthIndex - 1) % 12) + 1;
      add('ats', `${ejercicio}-${pad(m)}`, dueYear, dueMonth);
    }
  }
  // Renta e IESS/beneficios dependen de tipo, período, región y circunstancias
  // que no se pueden deducir de un RUC genérico: se muestran como configuración
  // confirmada pendiente de calendario oficial, no se inventa una fecha.
  return result;
}
