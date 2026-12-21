import { describe, expect, it } from 'vitest'
import {
  coincideComprobanteFiscal,
  extraerIdentidadComprobanteFiscal,
  normalizarNumeroComprobanteFiscal,
} from './invoiceDocumentIdentity'

describe('invoiceDocumentIdentity', () => {
  it('normaliza número de comprobante con o sin separadores', () => {
    expect(normalizarNumeroComprobanteFiscal('001-001-000123456')).toBe('001001000123456')
    expect(normalizarNumeroComprobanteFiscal(' 001 001 000123456 ')).toBe('001001000123456')
  })

  it('extrae número y RUC, ignorando la razón social como parte de la identidad', () => {
    expect(extraerIdentidadComprobanteFiscal(
      '001-001-000123456|0990012345001|PROVEEDOR S.A.'
    )).toEqual({
      numero: '001001000123456',
      ruc: '0990012345001',
    })
  })

  it('detecta duplicado cuando número y RUC coinciden aunque cambie la razón social', () => {
    expect(coincideComprobanteFiscal(
      '001-001-000123456|0990012345001|PROVEEDOR S.A.',
      '001 001 000123456',
      '0990012345001'
    )).toBe(true)
  })

  it('no confunde comprobantes con el mismo número emitidos por RUC distintos', () => {
    expect(coincideComprobanteFiscal(
      '001-001-000123456|0990012345001|PROVEEDOR A',
      '001-001-000123456',
      '1790011674001'
    )).toBe(false)
  })

  it('no considera duplicados números diferentes', () => {
    expect(coincideComprobanteFiscal(
      '001-001-000123456|0990012345001|PROVEEDOR',
      '001-001-000654321',
      '0990012345001'
    )).toBe(false)
  })

  it('no compara referencias históricas sin RUC para evitar falsos positivos', () => {
    expect(coincideComprobanteFiscal(
      '001-001-000123456',
      '001-001-000123456',
      '0990012345001'
    )).toBe(false)
  })

  it('rechaza referencias con un RUC inválido', () => {
    expect(extraerIdentidadComprobanteFiscal(
      '001-001-000123456|09912345|PROVEEDOR'
    )).toBeNull()
  })
})
