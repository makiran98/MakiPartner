import { describe, expect, it } from 'vitest'
import type { AsientoContableEntity, CuentaContableEntity } from '../db/database'
import { construirBalanceComprobacion } from './balanceComprobacionEngine'

const cuentas = [
  { id: 'empresa-1.1.01', codigo: '1.1.01', nombre: 'Caja General', tipo: 'activo', nivel: 3 },
  { id: 'empresa-1.1.03', codigo: '1.1.03', nombre: 'Bancos', tipo: 'activo', nivel: 3 },
  { id: 'empresa-1.1.05', codigo: '1.1.05', nombre: 'Clientes', tipo: 'activo', nivel: 3 },
  { id: 'empresa-2.1.01', codigo: '2.1.01', nombre: 'Proveedores', tipo: 'pasivo', nivel: 3 },
  { id: 'empresa-4.1.01', codigo: '4.1.01', nombre: 'Ventas', tipo: 'ingreso', nivel: 3 },
  { id: 'empresa-6.1.01', codigo: '6.1.01', nombre: 'Gastos', tipo: 'gasto', nivel: 3 },
] as Pick<CuentaContableEntity, 'id' | 'codigo' | 'nombre' | 'tipo' | 'nivel'>[]

function asiento(
  id: string,
  fecha: string,
  estado: 'asentado' | 'borrador',
  lineas: AsientoContableEntity['lineas']
): AsientoContableEntity {
  return { id, empresaId: '1', fecha, descripcion: id, documentoRef: id, lineas, total: 100, estado }
}

describe('balanceComprobacionEngine', () => {
  it('arrastra el saldo inicial desde todos los períodos asentados anteriores', () => {
    const asientos = [
      asiento('enero-1', '2026-01-03', 'asentado', [
        { cuentaId: 'empresa-1.1.01', cuentaCodigo: '1.1.01', cuentaNombre: 'Caja General', debe: 100, haber: 0 },
        { cuentaId: 'empresa-2.1.01', cuentaCodigo: '2.1.01', cuentaNombre: 'Proveedores', debe: 0, haber: 100 },
      ]),
      asiento('enero-2', '2026-01-10', 'asentado', [
        { cuentaId: 'empresa-1.1.01', cuentaCodigo: '1.1.01', cuentaNombre: 'Caja General', debe: 0, haber: 40 },
        { cuentaId: 'empresa-2.1.01', cuentaCodigo: '2.1.01', cuentaNombre: 'Proveedores', debe: 40, haber: 0 },
      ]),
      asiento('febrero', '2026-02-05', 'asentado', [
        { cuentaId: 'empresa-1.1.01', cuentaCodigo: '1.1.01', cuentaNombre: 'Caja General', debe: 25, haber: 0 },
        { cuentaId: 'empresa-2.1.01', cuentaCodigo: '2.1.01', cuentaNombre: 'Proveedores', debe: 0, haber: 25 },
      ]),
    ]
    const result = construirBalanceComprobacion(cuentas, asientos, 2026, 2)
    const caja = result.lineas.find(l => l.codigo === '1.1.01')!
    const proveedores = result.lineas.find(l => l.codigo === '2.1.01')!

    expect(caja.saldoDeudorInicial).toBe(60)
    expect(caja.movimientoDebe).toBe(25)
    expect(caja.saldoDeudorFinal).toBe(85)
    expect(proveedores.saldoAcreedor).toBe(60)
    expect(proveedores.saldoAcreedor2).toBe(85)
    expect(result.cuadra).toBe(true)
  })

  it('ignora asientos borrador y movimientos posteriores al período', () => {
    const asientos = [
      asiento('borrador', '2026-02-02', 'borrador', [
        { cuentaId: '1.1.01', cuentaCodigo: '1.1.01', cuentaNombre: 'Caja', debe: 500, haber: 0 },
      ]),
      asiento('futuro', '2026-03-02', 'asentado', [
        { cuentaId: '1.1.01', cuentaCodigo: '1.1.01', cuentaNombre: 'Caja', debe: 400, haber: 0 },
      ]),
    ]
    const result = construirBalanceComprobacion(cuentas, asientos, 2026, 2)
    expect(result.lineas).toHaveLength(0)
    expect(result.totalDebitos).toBe(0)
    expect(result.totalHaberes).toBe(0)
    expect(result.cuadra).toBe(true)
  })

  it('calcula utilidad o pérdida con movimientos de resultados del período, no con saldos históricos', () => {
    const asientos = [
      asiento('enero', '2026-01-10', 'asentado', [
        { cuentaId: '4.1.01', cuentaCodigo: '4.1.01', cuentaNombre: 'Ventas', debe: 0, haber: 100 },
        { cuentaId: '1.1.01', cuentaCodigo: '1.1.01', cuentaNombre: 'Caja', debe: 100, haber: 0 },
      ]),
      asiento('febrero', '2026-02-10', 'asentado', [
        { cuentaId: '6.1.01', cuentaCodigo: '6.1.01', cuentaNombre: 'Gastos', debe: 20, haber: 0 },
        { cuentaId: '1.1.01', cuentaCodigo: '1.1.01', cuentaNombre: 'Caja', debe: 0, haber: 20 },
      ]),
    ]
    const result = construirBalanceComprobacion(cuentas, asientos, 2026, 2)
    expect(result.utilidadPerdida).toBe(-20)
    expect(result.lineas.find(l => l.codigo === '4.1.01')?.saldoAcreedor).toBe(100)
  })

  it('marca como descuadrado un movimiento de período que no cumple partida doble', () => {
    const asientos = [
      asiento('mal', '2026-02-10', 'asentado', [
        { cuentaId: '1.1.01', cuentaCodigo: '1.1.01', cuentaNombre: 'Caja', debe: 100, haber: 0 },
      ]),
    ]
    const result = construirBalanceComprobacion(cuentas, asientos, 2026, 2)
    expect(result.cuadraMovimientos).toBe(false)
    expect(result.cuadra).toBe(false)
  })

  it('rechaza un mes fuera del rango', () => {
    expect(() => construirBalanceComprobacion(cuentas, [], 2026, 13)).toThrow(/mes/i)
  })
  it('no marca como cuadrado un balance que contiene cuentas inexistentes en el plan', () => {
    const asientos = [
      asiento('cuenta-desconocida', '2026-02-10', 'asentado', [
        { cuentaId: 'cuenta-antigua-9.9.99', cuentaCodigo: '9.9.99', cuentaNombre: 'Cuenta antigua', debe: 100, haber: 0 },
        { cuentaId: 'empresa-1.1.01', cuentaCodigo: '1.1.01', cuentaNombre: 'Caja General', debe: 0, haber: 100 },
      ]),
    ]
    const result = construirBalanceComprobacion(cuentas, asientos, 2026, 2)

    expect(result.cuadraMovimientos).toBe(true)
    expect(result.cuadraIntegridadCuentas).toBe(false)
    expect(result.cuentasNoEncontradas).toEqual(['9.9.99'])
    expect(result.lineas.find(linea => linea.codigo === '9.9.99')?.tipo).toBe('sin_clasificar')
    expect(result.cuadra).toBe(false)
  })

  it('ignora fechas imposibles o con formato inválido para no contaminar el período', () => {
    const asientos = [
      asiento('fecha-imposible', '2026-02-30', 'asentado', [
        { cuentaId: 'empresa-1.1.01', cuentaCodigo: '1.1.01', cuentaNombre: 'Caja General', debe: 900, haber: 0 },
      ]),
      asiento('fecha-mal-formada', '2026-2-05', 'asentado', [
        { cuentaId: 'empresa-1.1.01', cuentaCodigo: '1.1.01', cuentaNombre: 'Caja General', debe: 800, haber: 0 },
      ]),
      asiento('fecha-valida', '2026-02-05', 'asentado', [
        { cuentaId: 'empresa-1.1.01', cuentaCodigo: '1.1.01', cuentaNombre: 'Caja General', debe: 100, haber: 0 },
        { cuentaId: 'empresa-2.1.01', cuentaCodigo: '2.1.01', cuentaNombre: 'Proveedores', debe: 0, haber: 100 },
      ]),
    ]
    const result = construirBalanceComprobacion(cuentas, asientos, 2026, 2)
    expect(result.totalDebitos).toBe(100)
    expect(result.totalHaberes).toBe(100)
    expect(result.lineas.find(linea => linea.codigo === '1.1.01')?.movimientoDebe).toBe(100)
  })

  it('refleja un cobro por su asiento y reduce una sola vez el saldo de clientes', () => {
    const asientos = [
      asiento('factura-venta', '2026-02-01', 'asentado', [
        { cuentaId: 'empresa-1.1.05', cuentaCodigo: '1.1.05', cuentaNombre: 'Clientes', debe: 100, haber: 0 },
        { cuentaId: 'empresa-4.1.01', cuentaCodigo: '4.1.01', cuentaNombre: 'Ventas', debe: 0, haber: 100 },
      ]),
      asiento('cobro-factura', '2026-02-10', 'asentado', [
        { cuentaId: 'empresa-1.1.03', cuentaCodigo: '1.1.03', cuentaNombre: 'Bancos', debe: 40, haber: 0 },
        { cuentaId: 'empresa-1.1.05', cuentaCodigo: '1.1.05', cuentaNombre: 'Clientes', debe: 0, haber: 40 },
      ]),
    ]
    const result = construirBalanceComprobacion(cuentas, asientos, 2026, 2)
    expect(result.totalDebitos).toBe(140)
    expect(result.totalHaberes).toBe(140)
    expect(result.lineas.find(linea => linea.codigo === '1.1.05')?.saldoDeudorFinal).toBe(60)
    expect(result.lineas.find(linea => linea.codigo === '1.1.03')?.movimientoDebe).toBe(40)
    expect(result.cuadra).toBe(true)
  })

})
