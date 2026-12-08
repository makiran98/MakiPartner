/**
 * Tabla oficial de vencimientos tributarios SRI Ecuador 2026
 * Fuente: Resolución NAC-DGERCGC16-00000125 y actualizaciones.
 * Columnas: 9no dígito del RUC → fecha límite de declaración
 */

export interface SriVencimientoRow {
  novenoDigito: string;
  fechaMes: string; // YYYY-MM-DD
}

// Retenciones en la Fuente e IVA Mensual — tabla de vencimientos por mes/9no dígito
const tablaVencimientosIVA: Record<string, string[]> = {
  '1': ['2026-01-10','2026-02-10','2026-03-10','2026-04-10','2026-05-10','2026-06-10','2026-07-10','2026-08-10','2026-09-10','2026-10-10','2026-11-10','2026-12-10'],
  '2': ['2026-01-12','2026-02-12','2026-03-12','2026-04-12','2026-05-12','2026-06-12','2026-07-12','2026-08-12','2026-09-12','2026-10-12','2026-11-12','2026-12-12'],
  '3': ['2026-01-14','2026-02-14','2026-03-14','2026-04-14','2026-05-14','2026-06-14','2026-07-14','2026-08-14','2026-09-14','2026-10-14','2026-11-14','2026-12-14'],
  '4': ['2026-01-16','2026-02-16','2026-03-16','2026-04-16','2026-05-16','2026-06-16','2026-07-16','2026-08-16','2026-09-16','2026-10-16','2026-11-16','2026-12-16'],
  '5': ['2026-01-18','2026-02-18','2026-03-18','2026-04-18','2026-05-18','2026-06-18','2026-07-18','2026-08-18','2026-09-18','2026-10-18','2026-11-18','2026-12-18'],
  '6': ['2026-01-20','2026-02-20','2026-03-20','2026-04-20','2026-05-20','2026-06-20','2026-07-20','2026-08-20','2026-09-20','2026-10-20','2026-11-20','2026-12-20'],
  '7': ['2026-01-22','2026-02-22','2026-03-22','2026-04-22','2026-05-22','2026-06-22','2026-07-22','2026-08-22','2026-09-22','2026-10-22','2026-11-22','2026-12-22'],
  '8': ['2026-01-24','2026-02-24','2026-03-24','2026-04-24','2026-05-24','2026-06-24','2026-07-24','2026-08-24','2026-09-24','2026-10-24','2026-11-24','2026-12-24'],
  '9': ['2026-01-26','2026-02-26','2026-03-26','2026-04-26','2026-05-26','2026-06-26','2026-07-26','2026-08-26','2026-09-26','2026-10-26','2026-11-26','2026-12-26'],
  '0': ['2026-01-28','2026-02-28','2026-03-28','2026-04-28','2026-05-28','2026-06-28','2026-07-28','2026-08-28','2026-09-28','2026-10-28','2026-11-28','2026-12-28'],
};

const mesesPeriodo = [
  '2026-01','2026-02','2026-03','2026-04','2026-05','2026-06',
  '2026-07','2026-08','2026-09','2026-10','2026-11','2026-12'
];

export interface VencimientoGenerado {
  id: string;
  empresaId: string;
  empresaNombre: string;
  ruc: string;
  tipoObligacion: string;
  periodo: string;
  fechaLimite: string;
  novenoDigito: string;
  estado: 'pendiente';
}

/**
 * Genera los vencimientos de IVA y Retenciones para todas las empresas dadas,
 * sólo para el mes actual y los próximos 2 meses.
 */
export function generarVencimientosSRI(
  empresas: Array<{ id: string; razonSocial: string; ruc: string }>,
  mesActual?: number // 0-based, por defecto el mes real
): VencimientoGenerado[] {
  const now = new Date();
  const mesBase = mesActual ?? now.getMonth(); // 0-based
  const mesesAGenerar = [mesBase, mesBase + 1, mesBase + 2].filter(m => m < 12);

  const result: VencimientoGenerado[] = [];

  for (const empresa of empresas) {
    const ruc = empresa.ruc || '';
    // 9no dígito del RUC (índice 8 del string, 0-based)
    const novenoDigito = ruc.length >= 9 ? ruc[8] : '0';
    const tablaMes = tablaVencimientosIVA[novenoDigito] || tablaVencimientosIVA['0'];

    for (const mesIdx of mesesAGenerar) {
      const periodo = mesesPeriodo[mesIdx];
      if (!periodo) continue;

      const fechaLimite = tablaMes[mesIdx];

      // IVA Mensual
      result.push({
        id: `sri_iva_${empresa.id}_${periodo}`,
        empresaId: empresa.id,
        empresaNombre: empresa.razonSocial,
        ruc,
        tipoObligacion: 'IVA Mensual',
        periodo,
        fechaLimite,
        novenoDigito,
        estado: 'pendiente'
      });

      // Retenciones en la Fuente
      result.push({
        id: `sri_ret_${empresa.id}_${periodo}`,
        empresaId: empresa.id,
        empresaNombre: empresa.razonSocial,
        ruc,
        tipoObligacion: 'Retenciones en la Fuente',
        periodo,
        fechaLimite,
        novenoDigito,
        estado: 'pendiente'
      });
    }

    // Impuesto a la Renta — vence en abril 2026 para personas naturales, marzo para sociedades
    const tipoContribuyente = ruc.endsWith('001') ? 'Sociedad' : 'Persona Natural';
    const fechaRenta = tipoContribuyente === 'Sociedad' ? '2026-03-31' : '2026-04-28';
    result.push({
      id: `sri_renta_${empresa.id}_2025`,
      empresaId: empresa.id,
      empresaNombre: empresa.razonSocial,
      ruc,
      tipoObligacion: `Impuesto a la Renta (${tipoContribuyente})`,
      periodo: '2025-12',
      fechaLimite: fechaRenta,
      novenoDigito,
      estado: 'pendiente'
    });

    // Anexo Transaccional Simplificado (ATS) — último día hábil del mes siguiente al periodo
    result.push({
      id: `sri_ats_${empresa.id}_${mesesPeriodo[mesBase]}`,
      empresaId: empresa.id,
      empresaNombre: empresa.razonSocial,
      ruc,
      tipoObligacion: 'Anexo Transaccional ATS',
      periodo: mesesPeriodo[mesBase],
      fechaLimite: tablaMes[Math.min(mesBase + 1, 11)],
      novenoDigito,
      estado: 'pendiente'
    });
  }

  return result;
}
