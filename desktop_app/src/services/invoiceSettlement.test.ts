import { describe, expect, it } from 'vitest'
import { calcularSaldoDocumento } from './invoiceSettlement'

describe('calcularSaldoDocumento', () => {
  it('marca como pendiente una factura sin pagos', () => {
    expect(calcularSaldoDocumento(100, [])).toMatchObject({
      valido: true, totalCentavos: 10000, pagadoCentavos: 0,
      pendienteCentavos: 10000, estado: 'pendiente',
    })
  })

  it('calcula correctamente varios abonos parciales en centavos', () => {
    expect(calcularSaldoDocumento(100, [20.1, 30.2])).toMatchObject({
      valido: true, totalCentavos: 10000, pagadoCentavos: 5030,
      pendienteCentavos: 4970, estado: 'parcial',
    })
  })

  it('marca pagada la factura cuando los abonos cubren el total', () => {
    expect(calcularSaldoDocumento(100, [33.33, 33.33, 33.34])).toMatchObject({
      valido: true, pagadoCentavos: 10000, pendienteCentavos: 0, estado: 'pagado',
    })
  })

  it('rechaza pagos acumulados superiores al total', () => {
    expect(calcularSaldoDocumento(100, [60, 40.01])).toMatchObject({
      valido: false, estado: 'pendiente', pendienteCentavos: 0,
    })
  })

  it('rechaza totales nulos, negativos o no numéricos', () => {
    for (const total of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(calcularSaldoDocumento(total, []).valido).toBe(false)
    }
  })

  it('rechaza pagos cero, negativos o no numéricos', () => {
    for (const pago of [0, -0.01, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(calcularSaldoDocumento(100, [pago]).valido).toBe(false)
    }
  })

  it('no pierde precisión en importes con fracciones de centavo', () => {
    expect(calcularSaldoDocumento(10.1, [0.1, 0.2])).toMatchObject({
      valido: true, totalCentavos: 1010, pagadoCentavos: 30,
      pendienteCentavos: 980, estado: 'parcial',
    })
  })
})
