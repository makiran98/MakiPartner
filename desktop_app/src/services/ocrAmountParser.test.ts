import { describe, expect, it } from 'vitest'
import { parsearImporteOCR } from './ocrAmountParser'

describe('parsearImporteOCR', () => {
  it('interpreta separadores decimales ecuatorianos y miles', () => {
    expect(parsearImporteOCR('1.234,56')).toBe(1234.56)
    expect(parsearImporteOCR('2.500,00')).toBe(2500)
    expect(parsearImporteOCR('1.234')).toBe(1234)
  })

  it('interpreta formatos con coma de miles y punto decimal', () => {
    expect(parsearImporteOCR('1,234.56')).toBe(1234.56)
    expect(parsearImporteOCR('2,500.00')).toBe(2500)
  })

  it('mantiene importes con punto decimal sin separador de miles', () => {
    expect(parsearImporteOCR('1234.56')).toBe(1234.56)
    expect(parsearImporteOCR('1234.5')).toBe(1234.5)
  })

  it('acepta símbolo monetario y espacios', () => {
    expect(parsearImporteOCR('USD $ 2.500,00')).toBe(2500)
  })

  it('devuelve NaN para valores vacíos o sin dígitos', () => {
    expect(Number.isNaN(parsearImporteOCR(''))).toBe(true)
    expect(Number.isNaN(parsearImporteOCR('---'))).toBe(true)
  })
})
