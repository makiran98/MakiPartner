import { describe, expect, it } from 'vitest'
import { normalizarIdentificadorFiscalDetectado } from './empresaImport'

describe('identificador fiscal detectado en documentos', () => {
  it('acepta longitudes de identificación soportadas sin inventar dígitos', () => {
    expect(normalizarIdentificadorFiscalDetectado('0912345678')).toBe('0912345678')
    expect(normalizarIdentificadorFiscalDetectado('1790012350001')).toBe('1790012350001')
  })

  it('rechaza longitudes parciales, exceso de dígitos y valores de relleno', () => {
    expect(normalizarIdentificadorFiscalDetectado('0000000001')).toBeNull()
    expect(normalizarIdentificadorFiscalDetectado('12345678901')).toBeNull()
    expect(normalizarIdentificadorFiscalDetectado('12345678901234')).toBeNull()
    expect(normalizarIdentificadorFiscalDetectado('')).toBeNull()
  })
})
