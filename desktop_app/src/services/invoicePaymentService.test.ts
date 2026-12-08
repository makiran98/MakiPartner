import { describe, expect, it } from 'vitest'
import { convertirImporteACentavos, normalizarFechaPago } from './invoicePaymentService'

describe('validaciones de cobros y pagos', () => {
  it('acepta fechas reales en formato ISO', () => {
    expect(normalizarFechaPago('2026-12-08')).toBe('2026-12-08')
    expect(normalizarFechaPago('2024-02-29')).toBe('2024-02-29')
  })

  it('rechaza fechas imposibles y formatos ambiguos', () => {
    expect(normalizarFechaPago('2026-02-31')).toBeNull()
    expect(normalizarFechaPago('2025-02-29')).toBeNull()
    expect(normalizarFechaPago('2026-13-01')).toBeNull()
    expect(normalizarFechaPago('08/12/2026')).toBeNull()
    expect(normalizarFechaPago('')).toBeNull()
  })

  it('convierte importes a centavos sin errores binarios', () => {
    expect(convertirImporteACentavos(10.1)).toBe(1010)
    expect(convertirImporteACentavos(0.1 + 0.2)).toBe(30)
  })

  it('rechaza importes cero, negativos y fuera de rango', () => {
    expect(convertirImporteACentavos(0)).toBeNull()
    expect(convertirImporteACentavos(-1)).toBeNull()
    expect(convertirImporteACentavos(Number.NaN)).toBeNull()
    expect(convertirImporteACentavos(Number.POSITIVE_INFINITY)).toBeNull()
  })
})
