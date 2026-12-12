/**
 * Ajusta una fecha base del SRI por fines de semana y feriados registrados
 * para la empresa. Si el traslado cruza al mes siguiente, usa el último día
 * hábil del mes de vencimiento, conforme a la regla publicada por el SRI.
 */
export function ajustarFechaVencimientoSRI(fechaBase: string, feriadosLocales: readonly string[] = []): string {
  const match = String(fechaBase || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return fechaBase;
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const monthIndex = Number(monthText) - 1;
  const date = new Date(Date.UTC(year, monthIndex, Number(dayText)));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== monthIndex) return fechaBase;

  const holidays = new Set(feriadosLocales.map(value => String(value || '').slice(0, 10)));
  const format = (value: Date) => [
    value.getUTCFullYear(),
    String(value.getUTCMonth() + 1).padStart(2, '0'),
    String(value.getUTCDate()).padStart(2, '0')
  ].join('-');
  const esNoLaborable = (value: Date) => {
    const day = value.getUTCDay();
    return day === 0 || day === 6 || holidays.has(format(value));
  };

  while (esNoLaborable(date)) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (date.getUTCMonth() !== monthIndex || date.getUTCFullYear() !== year) {
      const ultimoDiaMes = new Date(Date.UTC(year, monthIndex + 1, 0));
      while (esNoLaborable(ultimoDiaMes)) ultimoDiaMes.setUTCDate(ultimoDiaMes.getUTCDate() - 1);
      return format(ultimoDiaMes);
    }
  }
  return format(date);
}
