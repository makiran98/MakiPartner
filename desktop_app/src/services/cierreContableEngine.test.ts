import { describe, expect, it } from 'vitest'
import type { AsientoContableEntity, CuentaContableEntity } from '../db/database'
import { calcularLineasCierre } from './cierreContableEngine'

const cuentas = [
  { id: 'e-4.1.01', empresaId: 'e', codigo: '4.1.01', nombre: 'Ventas', tipo: 'ingreso', naturaleza: 'acreedora', nivel: 3 },
  { id: 'e-5.1.01', empresaId: 'e', codigo: '5.1.01', nombre: 'Costo de Ventas', tipo: 'costo', naturaleza: 'deudora', nivel: 3 },
  { id: 'e-6.1.01', empresaId: 'e', codigo: '6.1.01', nombre: 'Gastos', tipo: 'gasto', naturaleza: 'deudora', nivel: 3 },
  { id: 'e-3.3.03', empresaId: 'e', codigo: '3.3.03', nombre: 'Utilidad / Perdida del Ejercicio en Curso', tipo: 'patrimonio', naturaleza: 'acreedora', nivel: 3 },
] as CuentaContableEntity[]

function asiento(id: string, lineas: AsientoContableEntity['lineas']): AsientoContableEntity {
  return { id, empresaId: 'e', fecha: '2026-12-15', descripcion: id, documentoRef: id, lineas, total: 100, estado: 'asentado' }
}

describe('cierreContableEngine', () => {
  it('consolida varias líneas de la misma cuenta antes de revertir su saldo neto', () => {
    const result = calcularLineasCierre([
      asiento('ventas-1', [
        { cuentaId: 'e-4.1.01', cuentaCodigo: '4.1.01', cuentaNombre: 'Ventas', debe: 0, haber: 100 },
        { cuentaId: 'e-6.1.01', cuentaCodigo: '6.1.01', cuentaNombre: 'Gastos', debe: 20, haber: 0 },
      ]),
      asiento('ventas-2', [
        { cuentaId: 'e-4.1.01', cuentaCodigo: '4.1.01', cuentaNombre: 'Ventas', debe: 20, haber: 0 },
        { cuentaId: 'e-6.1.01', cuentaCodigo: '6.1.01', cuentaNombre: 'Gastos', debe: 10, haber: 0 },
      ]),
    ], cuentas)

    expect(result.ok).toBe(true)
    expect(result.totalIngresos).toBe(80)
    expect(result.totalGastos).toBe(30)
    expect(result.utilidadPerdida).toBe(50)
    expect(result.lineas.find(linea => linea.cuentaCodigo === '4.1.01')).toMatchObject({ debe: 80, haber: 0 })
    expect(result.lineas.find(linea => linea.cuentaCodigo === '6.1.01')).toMatchObject({ debe: 0, haber: 30 })
    expect(result.lineas.find(linea => linea.cuentaCodigo === '3.3.03')).toMatchObject({ debe: 0, haber: 50 })
    expect(result.totalDebe).toBe(result.totalHaber)
  })

  it('registra la pérdida cargándola a la cuenta de resultado del ejercicio', () => {
    const result = calcularLineasCierre([
      asiento('gasto', [
        { cuentaId: 'e-6.1.01', cuentaCodigo: '6.1.01', cuentaNombre: 'Gastos', debe: 75, haber: 0 },
        { cuentaId: 'e-4.1.01', cuentaCodigo: '4.1.01', cuentaNombre: 'Ventas', debe: 0, haber: 25 },
      ]),
    ], cuentas)

    expect(result.ok).toBe(true)
    expect(result.utilidadPerdida).toBe(-50)
    expect(result.lineas.find(linea => linea.cuentaCodigo === '3.3.03')).toMatchObject({ debe: 50, haber: 0 })
    expect(result.totalDebe).toBe(result.totalHaber)
  })

  it('rechaza un plan sin la cuenta de resultados', () => {
    const result = calcularLineasCierre([], cuentas.filter(c => c.codigo !== '3.3.03'))
    expect(result.ok).toBe(false)
    expect(result.error).toMatch(/3.3.03/)
  })

  it('rechaza cuentas de resultado que no sean patrimonio acreedor', () => {
    const plan = cuentas.map(c => c.codigo === '3.3.03' ? { ...c, naturaleza: 'deudora' as const } : c)
    const result = calcularLineasCierre([], plan)
    expect(result.ok).toBe(false)
    expect(result.error).toMatch(/naturaleza/i)
  })

  it('rechaza un cierre sin movimientos de resultados', () => {
    const result = calcularLineasCierre([asiento('balance', [
      { cuentaId: 'e-6.1.01', cuentaCodigo: '1.1.01', cuentaNombre: 'Caja', debe: 100, haber: 100 },
    ])], cuentas)
    expect(result.ok).toBe(false)
  })
  it('rechaza importes no finitos aunque el motor se invoque sin el servicio', () => {
    const result = calcularLineasCierre([
      asiento('importe-invalido', [
        { cuentaId: 'e-4.1.01', cuentaCodigo: '4.1.01', cuentaNombre: 'Ventas', debe: 0, haber: Number.NaN },
      ]),
    ], cuentas)

    expect(result.ok).toBe(false)
    expect(result.error).toMatch(/importes inválidos/i)
    expect(result.lineas).toHaveLength(0)
  })

  it('rechaza una línea con debe y haber simultáneos', () => {
    const result = calcularLineasCierre([
      asiento('doble-lado', [
        { cuentaId: 'e-4.1.01', cuentaCodigo: '4.1.01', cuentaNombre: 'Ventas', debe: 10, haber: 10 },
      ]),
    ], cuentas)

    expect(result.ok).toBe(false)
    expect(result.error).toMatch(/importes inválidos/i)
  })

  it('acepta devoluciones y descuentos en ventas como contra-ingreso de naturaleza deudora', () => {
    const plan = [
      ...cuentas,
      { id: 'e-4.1.05', empresaId: 'e', codigo: '4.1.05', nombre: 'Devoluciones y Descuentos en Ventas', tipo: 'ingreso', naturaleza: 'deudora', nivel: 3 },
    ] as CuentaContableEntity[]
    const result = calcularLineasCierre([
      asiento('venta-y-devolucion', [
        { cuentaId: 'e-4.1.01', cuentaCodigo: '4.1.01', cuentaNombre: 'Ventas', debe: 0, haber: 100 },
        { cuentaId: 'e-4.1.05', cuentaCodigo: '4.1.05', cuentaNombre: 'Devoluciones y Descuentos en Ventas', debe: 10, haber: 0 },
        { cuentaId: 'e-6.1.01', cuentaCodigo: '6.1.01', cuentaNombre: 'Gastos', debe: 20, haber: 0 },
      ]),
    ], plan)

    expect(result.ok).toBe(true)
    expect(result.totalIngresos).toBe(90)
    expect(result.utilidadPerdida).toBe(70)
    expect(result.lineas.find(linea => linea.cuentaCodigo === '4.1.05')).toMatchObject({ debe: 0, haber: 10 })
    expect(result.totalDebe).toBe(result.totalHaber)
  })

  it('rechaza cuentas de resultados cuya naturaleza no coincide con su código', () => {
    const planIncorrecto = cuentas.map(cuenta =>
      cuenta.codigo === '4.1.01' ? { ...cuenta, naturaleza: 'deudora' as const } : cuenta
    )
    const result = calcularLineasCierre([
      asiento('cuenta-mal-configurada', [
        { cuentaId: 'e-4.1.01', cuentaCodigo: '4.1.01', cuentaNombre: 'Ventas', debe: 0, haber: 100 },
      ]),
    ], planIncorrecto)

    expect(result.ok).toBe(false)
    expect(result.error).toMatch(/clasificación contable esperada/i)
  })

})
