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
  ice: EstadoResponsabilidad;
  impuestoRenta: EstadoResponsabilidad;
  ats: EstadoResponsabilidad;
  iessPatronal: EstadoResponsabilidad;
  decimos: EstadoResponsabilidad;
}

export const RESPONSABILIDADES_PENDIENTES: ResponsabilidadesTributarias = {
  iva: { estado: 'pendiente', periodicidad: 'ninguna' },
  retenciones: 'pendiente',
  ice: 'pendiente',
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
  /** Solo cuando la calidad está verificada en el catastro/certificado SRI. */
  esContribuyenteEspecial?: boolean | null;
  /** Perfil fiscal explícito; no inferirlo solo del RUC. */
  categoriaNegocio?: string | null;
  tipoEmpresa?: string | null;
  regimen?: string | null;
  esSectorPublico?: boolean | null;
  domicilioGalapagos?: boolean | null;
  /** Fechas locales oficiales confirmadas para la jurisdicción de la empresa (YYYY-MM-DD). */
  feriadosLocales?: string[];
  fuenteFeriadosLocales?: string;
  provincia?: string;
  canton?: string;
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
  const day = digit === '0' ? 28 : (digit === '0' ? 28 : Number(digit) * 2 + 8);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return iso(year, month, Math.min(day, lastDay));
}

/**
 * Ajusta la fecha base al siguiente día hábil según la regla publicada por el SRI.
 * Si el traslado cruza al mes siguiente, devuelve el último día hábil del mes
 * original. El llamador debe proporcionar feriados nacionales/locales del año.
 */
export function ajustarFechaVencimientoSRI(fechaBase: string, feriados: string[] = []): string {
  const [year, month, day] = fechaBase.split('-').map(Number);
  if (!year || !month || !day) return fechaBase;
  const originalMonth = month;
  const originalYear = year;
  const holidaySet = new Set(feriados);
  const isNonBusinessDay = (date: Date) => {
    const weekday = date.getUTCDay();
    const dateKey = iso(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
    return weekday === 0 || weekday === 6 || holidaySet.has(dateKey);
  };

  const adjusted = new Date(Date.UTC(year, month - 1, day));
  while (isNonBusinessDay(adjusted)) adjusted.setUTCDate(adjusted.getUTCDate() + 1);

  if (adjusted.getUTCFullYear() !== originalYear || adjusted.getUTCMonth() + 1 !== originalMonth) {
    const lastBusinessDay = new Date(Date.UTC(originalYear, originalMonth, 0));
    while (isNonBusinessDay(lastBusinessDay)) lastBusinessDay.setUTCDate(lastBusinessDay.getUTCDate() - 1);
    return iso(lastBusinessDay.getUTCFullYear(), lastBusinessDay.getUTCMonth() + 1, lastBusinessDay.getUTCDate());
  }
  return iso(adjusted.getUTCFullYear(), adjusted.getUTCMonth() + 1, adjusted.getUTCDate());
}

export function generarEventosEmpresa(
  empresa: EmpresaCalendarioInput,
  ejercicio: number,
  feriados: string[] = []
): EventoCalendarioGenerado[] {
  const ruc = String(empresa.ruc || '').replace(/\D/g, '');
  const digit = obtenerNovenoDigito(ruc);
  if (!digit) return [];
  const resp = empresa.responsabilidades || RESPONSABILIDADES_PENDIENTES;
  const result: EventoCalendarioGenerado[] = [];

  const add = (obligacion: keyof ResponsabilidadesTributarias, periodo: string, year: number, month: number) => {
    const baseDate = empresa.esContribuyenteEspecial === true && (obligacion === 'iva' || obligacion === 'retenciones' || obligacion === 'ice')
      ? iso(year, month, Math.min(11, new Date(Date.UTC(year, month, 0)).getUTCDate()))
      : obtenerFechaBaseRuc(year, month, ruc);
    if (!baseDate) return;
    const date = ajustarFechaVencimientoSRI(baseDate, [...feriados, ...(empresa.feriadosLocales || [])]);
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
    add('iva', `${ejercicio}-S1`, ejercicio, 7);
    add('iva', `${ejercicio}-S2`, ejercicio + 1, 1);
  }

  if (resp.ice === 'aplica') {
    // Formulario 105: declaración mensual al mes siguiente según noveno dígito;
    // contribuyente especial aplica día 11 conforme art. 254 RALRTI.
    for (let m = 1; m <= 12; m++) {
      const dueMonth = m === 12 ? 1 : m + 1;
      add('ice', `${ejercicio}-${pad(m)}`, m === 12 ? ejercicio + 1 : ejercicio, dueMonth);
    }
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
  // Impuesto a la renta: obligación anual del ejercicio anterior, con calendario
  // diferenciado por naturaleza del contribuyente y régimen. Solo se genera si el
  // perfil tributario está confirmado; no se deduce la condición desde el RUC.
  if (resp.impuestoRenta === 'aplica') {
    const categoria = String(empresa.categoriaNegocio || '').toLowerCase();
    const regimen = String(empresa.regimen || '').toLowerCase();
    const tipoEmpresa = String(empresa.tipoEmpresa || '').toLowerCase();
    const esNatural = categoria.includes('persona natural') || tipoEmpresa.includes('persona natural');
    const esSociedad = categoria === 'sociedad' || categoria.includes('compañ') || /s\.a\.|cia|sas|empresa pública|fundación|ong/.test(tipoEmpresa) || (empresa.esContribuyenteEspecial === true && !esNatural && tipoEmpresa.length > 0);
    const esRimpe = regimen.includes('rimpe');
    const esNegocioPopular = regimen.includes('negocio popular');
    const esEmprendedor = regimen.includes('emprendedor');
    const perfilConfirmado = (esNatural || esSociedad) && (!esRimpe || esNegocioPopular || esEmprendedor);

    if (perfilConfirmado) {
      const dueYear = ejercicio + 1;
      const dueMonth = esRimpe && esNatural ? 5 : esNatural ? 3 : 4;
      const dueDay = empresa.esContribuyenteEspecial === true ? 11
        : empresa.esSectorPublico === true ? 20
        : empresa.domicilioGalapagos === true ? 28
        : (digit === '0' ? 28 : Number(digit) * 2 + 8);
      const date = ajustarFechaVencimientoSRI(
        iso(dueYear, dueMonth, Math.min(dueDay, new Date(Date.UTC(dueYear, dueMonth, 0)).getUTCDate())),
        [...feriados, ...(empresa.feriadosLocales || [])]
      );
      result.push({
        id: `fiscal-${empresa.id}-impuestoRenta-${ejercicio}`,
        empresaId: empresa.id,
        empresaNombre: empresa.nombre,
        ruc,
        obligacion: 'impuestoRenta',
        periodo: String(ejercicio),
        fechaBase: date,
        novenoDigito: digit,
        estado: 'pendiente',
        fuente: 'regla_base_sri'
      });
    }
  }

  // IESS/beneficios dependen de afiliación, nómina y circunstancias laborales;
  // no se inventan vencimientos desde el RUC.
  return result;
}
