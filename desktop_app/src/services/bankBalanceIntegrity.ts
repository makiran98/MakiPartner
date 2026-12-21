/**
 * Control aritmético de integridad del período de un extracto bancario.
 *
 * Este módulo NO detecta saldos iniciales/finales dentro de documentos.
 * El llamador solo debe pasar valores identificados explícitamente y
 * pertenecientes al mismo extracto, cuenta y período.
 */

export type EstadoIntegridadSaldos = 'correcto' | 'requiere_revision' | 'no_verificable'

export interface ResultadoIntegridadSaldos {
  estado: EstadoIntegridadSaldos
  saldoInicial?: number
  saldoFinal?: number
  totalCreditos: number
  totalDebitos: number
  saldoFinalCalculado?: number
  diferencia?: number
  tolerancia: number
  motivo: string
}

export function verificarIntegridadSaldos(
  saldoInicial: number | null | undefined,
  saldoFinal: number | null | undefined,
  movimientos: Array<{ monto: number }>,
  tolerancia = 0.02
): ResultadoIntegridadSaldos {
  const base = {
    totalCreditos: 0,
    totalDebitos: 0,
    tolerancia: Number.isFinite(tolerancia) && tolerancia >= 0 ? tolerancia : 0.02
  }

  if (
    saldoInicial === null || saldoInicial === undefined ||
    saldoFinal === null || saldoFinal === undefined
  ) {
    return { ...base, estado: 'no_verificable', motivo: 'No se identificaron explícitamente ambos saldos del mismo período.' }
  }

  if (
    !Number.isFinite(saldoInicial) ||
    !Number.isFinite(saldoFinal) ||
    !Array.isArray(movimientos) ||
    movimientos.some(item => !item || !Number.isFinite(item.monto)) ||
    !Number.isFinite(tolerancia) || tolerancia < 0
  ) {
    return { ...base, estado: 'requiere_revision', saldoInicial, saldoFinal, motivo: 'Hay saldos, movimientos o tolerancia inválidos; no se puede verificar el período.' }
  }

  // Trabajar en centavos enteros evita acumulación de errores binarios.
  const centavos = (valor: number) => Math.round(valor * 100)
  let creditos = 0
  let debitos = 0
  for (const movimiento of movimientos) {
    const valor = centavos(movimiento.monto)
    if (valor > 0) creditos += valor
    else if (valor < 0) debitos += Math.abs(valor)
  }

  const inicial = centavos(saldoInicial)
  const final = centavos(saldoFinal)
  const calculado = inicial + creditos - debitos
  const diferenciaCentavos = final - calculado
  const diferencia = diferenciaCentavos / 100
  const limiteCentavos = Math.round(tolerancia * 100)

  return {
    estado: Math.abs(diferenciaCentavos) <= limiteCentavos ? 'correcto' : 'requiere_revision',
    saldoInicial,
    saldoFinal,
    totalCreditos: creditos / 100,
    totalDebitos: debitos / 100,
    saldoFinalCalculado: calculado / 100,
    diferencia,
    tolerancia,
    motivo: Math.abs(diferenciaCentavos) <= limiteCentavos
      ? 'El saldo inicial más créditos menos débitos coincide con el saldo final dentro de la tolerancia.'
      : 'El saldo calculado no coincide con el saldo final declarado; revisar integridad del extracto.'
  }
}
