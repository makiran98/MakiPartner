import { describe, expect, it } from 'vitest'
import type { LineaBalanceEngine } from './balanceComprobacionEngine'
import { mapearLineaEstadoFinanciero } from './estadoFinancieroMapper'

function linea(overrides: Partial<LineaBalanceEngine> = {}): LineaBalanceEngine {
  return {
    codigo: '1.2.03', nombre: 'Activo fijo', tipo: 'activo',
    saldoDeudorInicial: 100, saldoAcreedor: 0, movimientoDebe: 0, movimientoHaber: 0,
    saldoDeudorFinal: 100, saldoAcreedor2: 0, ...overrides,
  }
}

describe('estadoFinancieroMapper', () => {
  it('conserva el saldo acreedor de una cuenta correctora de activo como valor negativo', () => {
    const result = mapearLineaEstadoFinanciero(linea({
      codigo: '1.2.99', nombre: 'Depreciación acumulada',
      saldoDeudorInicial: 0, saldoAcreedor: 20, saldoDeudorFinal: 0, saldoAcreedor2: 30,
    }))
    expect(result.categoria).toBe('activo_no_corriente')
    expect(result.saldoAnterior).toBe(-20)
    expect(result.saldoActual).toBe(-30)
  })

  it('calcula pasivos por naturaleza acreedora y conserva un saldo deudor anómalo negativo', () => {
    const result = mapearLineaEstadoFinanciero(linea({
      codigo: '2.1.01', tipo: 'pasivo', saldoDeudorInicial: 10, saldoAcreedor: 50,
      saldoDeudorFinal: 15, saldoAcreedor2: 70,
    }))
    expect(result.categoria).toBe('pasivo_corriente')
    expect(result.saldoAnterior).toBe(40)
    expect(result.saldoActual).toBe(55)
  })

  it('usa saldo inicial como comparativo y saldo final como saldo actual en cuentas de resultados', () => {
    const result = mapearLineaEstadoFinanciero(linea({
      codigo: '4.1.01', tipo: 'ingreso', saldoDeudorInicial: 0, saldoAcreedor: 120,
      saldoDeudorFinal: 0, saldoAcreedor2: 175,
    }))
    expect(result.categoria).toBe('ingresos')
    expect(result.saldoAnterior).toBe(120)
    expect(result.saldoActual).toBe(175)
  })

  it('clasifica gastos de naturaleza deudora', () => {
    const result = mapearLineaEstadoFinanciero(linea({
      codigo: '5.2.01', tipo: 'gasto', saldoDeudorInicial: 25, saldoAcreedor: 0,
      saldoDeudorFinal: 40, saldoAcreedor2: 0,
    }))
    expect(result.categoria).toBe('gastos')
    expect(result.saldoAnterior).toBe(25)
    expect(result.saldoActual).toBe(40)
  })
})