/**
 * Días de descanso nacionales de Ecuador por año.
 * Las fechas incluyen traslados ya publicados. No incluye feriados cantonales/provinciales.
 * 2026-01-02 se incorpora por Decreto Ejecutivo 249 (suspensión nacional no recuperable).
 * Mantener los años no publicados fuera de esta tabla para evitar inventar feriados.
 */
const FERIADOS_NACIONALES: Record<number, readonly string[]> = {
  2025: [
    '2025-01-01', '2025-03-03', '2025-03-04', '2025-04-18',
    '2025-05-02', '2025-05-23', '2025-08-11', '2025-10-10',
    '2025-11-03', '2025-11-04', '2025-12-25'
  ],
  2026: [
    '2026-01-01', '2026-01-02', '2026-02-16', '2026-02-17',
    '2026-04-03', '2026-05-01', '2026-05-25', '2026-08-10',
    '2026-10-09', '2026-11-02', '2026-11-03', '2026-12-25'
  ],
  2027: [
    '2027-01-01', '2027-02-08', '2027-02-09', '2027-03-26',
    '2027-04-30', '2027-05-24', '2027-08-09', '2027-10-08',
    '2027-11-01', '2027-11-02', '2027-12-25'
  ]
};

export function obtenerFeriadosNacionalesEcuador(anio: number): string[] {
  return [...(FERIADOS_NACIONALES[anio] || [])];
}
