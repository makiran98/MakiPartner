import type { AsientoContableEntity, CuentaContableEntity } from '../db/database';
import { validarAsientoContable } from './accountingValidation';
import { normalizarFechaConciliacion } from './bankReconciliationEngine';

export interface MovimientoLibroMayor {
  id: string;
  asientoId: string;
  fecha: string;
  documentoRef: string;
  descripcion: string;
  cuentaCodigo: string;
  debe: number;
  haber: number;
  saldoAcumulado: number;
  saldoTipo: 'deudor' | 'acreedor' | 'cero';
  asientoValido: boolean;
}

/**
 * Construye el auxiliar de una cuenta a partir de los asientos asentados.
 * Incluye subcuentas cuando se consulta una cuenta padre y calcula el saldo
 * acumulado según su naturaleza deudora o acreedora.
 */
export function construirLibroMayor(
  cuenta: CuentaContableEntity,
  asientos: AsientoContableEntity[],
): MovimientoLibroMayor[] {
  const filas = asientos
    .filter(asiento => asiento.estado === 'asentado')
    .flatMap(asiento => {
      const validacion = validarAsientoContable(asiento);
      return (asiento.lineas || [])
        .filter(linea => {
          const codigo = String(linea.cuentaCodigo || '');
          const coincidePorCodigo = codigo === cuenta.codigo ||
            codigo.startsWith(`${cuenta.codigo}.`);
          const coincidePorId = Boolean(cuenta.id && linea.cuentaId === cuenta.id);
          return coincidePorCodigo || coincidePorId;
        })
        .map((linea, indice) => ({
          asiento,
          linea,
          indice,
          asientoValido: validacion.valido,
        }));
    })
    .sort((a, b) => {
      const fechaA = normalizarFechaConciliacion(a.asiento.fecha);
      const fechaB = normalizarFechaConciliacion(b.asiento.fecha);
      if (fechaA && fechaB && fechaA !== fechaB) return fechaA.localeCompare(fechaB);
      if (fechaA && !fechaB) return -1;
      if (!fechaA && fechaB) return 1;
      return String(a.asiento.documentoRef || '').localeCompare(String(b.asiento.documentoRef || '')) ||
        String(a.asiento.id || '').localeCompare(String(b.asiento.id || '')) ||
        a.indice - b.indice;
    });

  let saldoNaturalCentavos = 0;
  return filas.map(({ asiento, linea, indice, asientoValido }) => {
    const debeCentavos = Math.round((Number(linea.debe) || 0) * 100);
    const haberCentavos = Math.round((Number(linea.haber) || 0) * 100);
    if (cuenta.naturaleza === 'deudora') {
      saldoNaturalCentavos += debeCentavos - haberCentavos;
    } else {
      saldoNaturalCentavos += haberCentavos - debeCentavos;
    }

    const saldoTipo: MovimientoLibroMayor['saldoTipo'] =
      saldoNaturalCentavos === 0
        ? 'cero'
        : saldoNaturalCentavos > 0
          ? cuenta.naturaleza === 'deudora' ? 'deudor' : 'acreedor'
          : cuenta.naturaleza === 'deudora' ? 'acreedor' : 'deudor';

    return {
      id: `${asiento.id || 'asiento'}:${indice}`,
      asientoId: asiento.id || '',
      fecha: asiento.fecha,
      documentoRef: asiento.documentoRef || '',
      descripcion: asiento.descripcion || linea.cuentaNombre || '',
      cuentaCodigo: linea.cuentaCodigo || cuenta.codigo,
      debe: debeCentavos / 100,
      haber: haberCentavos / 100,
      saldoAcumulado: Math.abs(saldoNaturalCentavos) / 100,
      saldoTipo,
      asientoValido,
    };
  });
}
