export interface AsientoDashboard {
  empresaId: string
  estado: 'borrador' | 'asentado'
}

export interface MetricasAsientosDashboard {
  borradores: number
  asentados: number
}

/**
 * Cuenta exclusivamente asientos de la empresa seleccionada.
 * La comprobación local es una segunda barrera además del índice Dexie.
 */
export function contarAsientosDashboard(
  asientos: readonly AsientoDashboard[],
  empresaId: string | number | null | undefined
): MetricasAsientosDashboard {
  if (empresaId === null || empresaId === undefined || String(empresaId).trim() === '') {
    return { borradores: 0, asentados: 0 }
  }

  const id = String(empresaId)
  return asientos.reduce<MetricasAsientosDashboard>((total, asiento) => {
    if (String(asiento.empresaId) !== id) return total
    if (asiento.estado === 'borrador') total.borradores += 1
    if (asiento.estado === 'asentado') total.asentados += 1
    return total
  }, { borradores: 0, asentados: 0 })
}
