export type EstadoSaldoDocumento = 'pendiente' | 'parcial' | 'pagado'

export interface ResultadoSaldoDocumento {
  valido: boolean
  totalCentavos: number
  pagadoCentavos: number
  pendienteCentavos: number
  estado: EstadoSaldoDocumento
  error?: string
}

function aCentavos(valor: number): number | null {
  if (!Number.isFinite(valor) || valor < 0) return null
  return Math.round((valor + Number.EPSILON) * 100)
}

/**
 * Calcula el saldo de una factura de cliente o proveedor sin modificar
 * registros. Los pagos deben ser importes positivos/no negativos en USD.
 * Rechaza pagos acumulados superiores al total en lugar de ocultar el crédito.
 */
export function calcularSaldoDocumento(
  total: number,
  pagos: readonly number[]
): ResultadoSaldoDocumento {
  const totalCentavos = aCentavos(total)
  if (totalCentavos === null || totalCentavos <= 0) {
    return { valido: false, totalCentavos: 0, pagadoCentavos: 0, pendienteCentavos: 0, estado: 'pendiente', error: 'El total del documento debe ser mayor que cero.' }
  }

  let pagadoCentavos = 0
  for (const pago of pagos) {
    const centavos = aCentavos(pago)
    if (centavos === null || centavos <= 0) {
      return { valido: false, totalCentavos, pagadoCentavos, pendienteCentavos: totalCentavos - pagadoCentavos, estado: 'pendiente', error: 'Cada pago debe ser un importe válido mayor que cero.' }
    }
    pagadoCentavos += centavos
    if (!Number.isSafeInteger(pagadoCentavos)) {
      return { valido: false, totalCentavos, pagadoCentavos: 0, pendienteCentavos: totalCentavos, estado: 'pendiente', error: 'La suma de pagos excede el rango permitido.' }
    }
    if (pagadoCentavos > totalCentavos) {
      return { valido: false, totalCentavos, pagadoCentavos, pendienteCentavos: 0, estado: 'pendiente', error: 'Los pagos acumulados superan el total del documento.' }
    }
  }

  const pendienteCentavos = totalCentavos - pagadoCentavos
  const estado: EstadoSaldoDocumento = pagadoCentavos === 0
    ? 'pendiente'
    : pendienteCentavos === 0 ? 'pagado' : 'parcial'

  return { valido: true, totalCentavos, pagadoCentavos, pendienteCentavos, estado }
}
