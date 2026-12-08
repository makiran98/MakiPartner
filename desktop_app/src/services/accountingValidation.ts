import type { AsientoContableEntity } from '../db/database';

export interface ResultadoValidacionAsiento {
  valido: boolean;
  sumaDebeCentavos: number;
  sumaHaberCentavos: number;
  diferenciaCentavos: number;
  errores: string[];
}

function aCentavos(valor: unknown): number | null {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0) return null;
  const centavos = Math.round(valor * 100);
  if (Math.abs(valor * 100 - centavos) > 0.000001) return null;
  return centavos;
}

/**
 * Valida la integridad de un asiento sin acceder a la base de datos.
 * Las sumas se comparan en centavos enteros para evitar errores flotantes.
 */
export function validarAsientoContable(
  asiento: Partial<AsientoContableEntity>,
): ResultadoValidacionAsiento {
  const errores: string[] = [];
  let sumaDebeCentavos = 0;
  let sumaHaberCentavos = 0;

  if (!String(asiento.empresaId || '').trim()) errores.push('El asiento no tiene empresa asociada.');
  if (!String(asiento.fecha || '').trim()) errores.push('El asiento no tiene fecha.');
  if (!Array.isArray(asiento.lineas) || asiento.lineas.length < 2) {
    errores.push('Un asiento debe tener al menos dos líneas contables.');
  }

  const lineas = Array.isArray(asiento.lineas) ? asiento.lineas : [];
  lineas.forEach((linea, indice) => {
    if (!String(linea.cuentaId || '').trim() && !String(linea.cuentaCodigo || '').trim()) {
      errores.push(`La línea ${indice + 1} no identifica una cuenta contable.`);
    }

    const debe = aCentavos(linea.debe);
    const haber = aCentavos(linea.haber);

    if (debe === null) errores.push(`La línea ${indice + 1} tiene un Debe inválido o con más de dos decimales.`);
    if (haber === null) errores.push(`La línea ${indice + 1} tiene un Haber inválido o con más de dos decimales.`);
    if (debe !== null && haber !== null) {
      if (debe === 0 && haber === 0) {
        errores.push(`La línea ${indice + 1} no registra importe en Debe ni Haber.`);
      }
      if (debe > 0 && haber > 0) {
        errores.push(`La línea ${indice + 1} no puede tener importe simultáneo en Debe y Haber.`);
      }
      sumaDebeCentavos += debe;
      sumaHaberCentavos += haber;
    }
  });

  const totalDeclarado = aCentavos(asiento.total);
  if (totalDeclarado === null) {
    errores.push('El total declarado del asiento es inválido.');
  } else if (totalDeclarado !== sumaDebeCentavos) {
    errores.push('El total declarado no coincide con la suma real del Debe.');
  }

  const diferenciaCentavos = sumaDebeCentavos - sumaHaberCentavos;
  if (diferenciaCentavos !== 0) {
    errores.push('El asiento no cuadra: la suma del Debe es distinta de la suma del Haber.');
  }

  return {
    valido: errores.length === 0,
    sumaDebeCentavos,
    sumaHaberCentavos,
    diferenciaCentavos,
    errores,
  };
}
