import { describe, expect, it } from 'vitest'
import { verificarIntegridadSaldos } from './bankBalanceIntegrity'

describe('verificarIntegridadSaldos', () => {
  it('cuadra saldo inicial más créditos menos débitos', () => {
    const result = verificarIntegridadSaldos(100, 145, [
      { monto: 60 }, { monto: -15 }
    ])
    expect(result.estado).toBe('correcto')
    expect(result.totalCreditos).toBe(60)
    expect(result.totalDebitos).toBe(15)
    expect(result.saldoFinalCalculado).toBe(145)
  })

  it('acepta diferencias dentro de dos centavos', () => {
    expect(verificarIntegridadSaldos(100, 145.01, [
      { monto: 60 }, { monto: -15 }
    ]).estado).toBe('correcto')
  })

  it('marca discrepancias superiores a la tolerancia para revisión', () => {
    const result = verificarIntegridadSaldos(100, 146, [
      { monto: 60 }, { monto: -15 }
    ])
    expect(result.estado).toBe('requiere_revision')
    expect(result.diferencia).toBe(1)
  })

  it('no declara correcto si falta cualquiera de los saldos explícitos', () => {
    expect(verificarIntegridadSaldos(undefined, 145, [{ monto: 45 }]).estado).toBe('no_verificable')
    expect(verificarIntegridadSaldos(100, null, [{ monto: 45 }]).estado).toBe('no_verificable')
  })

  it('no depende del orden de los movimientos', () => {
    const asc = verificarIntegridadSaldos(100, 145, [{ monto: 60 }, { monto: -15 }])
    const desc = verificarIntegridadSaldos(100, 145, [{ monto: -15 }, { monto: 60 }])
    expect(desc.estado).toBe(asc.estado)
    expect(desc.saldoFinalCalculado).toBe(asc.saldoFinalCalculado)
  })

  it('rechaza importes inválidos sin alterar movimientos', () => {
    const movimientos = [{ monto: 20 }, { monto: Number.NaN }]
    const result = verificarIntegridadSaldos(100, 120, movimientos)
    expect(result.estado).toBe('requiere_revision')
    expect(movimientos).toHaveLength(2)
  })
})
