import { describe, expect, it } from 'vitest'
import { generarArchivoBancoGuayaquil, generarArchivoBancoPichincha, generarArchivoProdubancoPagosFull, type ItemPagoCash } from './cashManagementGenerator'

const pagoBase: ItemPagoCash = {
  identificacion: '0912378320001',
  tipoId: 'R',
  nombreBeneficiario: 'Juan Perez Izquierdo',
  bancoDestinoCodigo: '36',
  tipoCuenta: 'AHO',
  numeroCuenta: '1825321',
  monto: 645.76,
  referencia: 'FACTURA 78999',
  email: 'pagos@example.com',
  telefono: '2460125',
  direccion: '10 de Agosto 5844 y Pereira',
  ciudad: 'Quito',
}

describe('generarArchivoProdubancoPagosFull', () => {
  it('genera TXT tabulado de 20 campos con cuenta empresa y beneficiario Produbanco', () => {
    const file = generarArchivoProdubancoPagosFull([pagoBase], '13040143820')
    const campos = file.split('\t')

    expect(file).not.toContain(',')
    expect(file.split('\r\n')).toHaveLength(1)
    expect(campos).toHaveLength(20)
    expect(campos[0]).toBe('PA')
    expect(campos[1]).toBe('13040143820')
    expect(campos[2]).toBe('1')
    expect(campos[4]).toBe('00001825321')
    expect(campos[5]).toBe('USD')
    expect(campos[6]).toBe('0000000064576')
    expect(campos[7]).toBe('CTA')
    expect(campos[8]).toBe('0036')
    expect(campos[9]).toBe('AHO')
    expect(campos[10]).toBe('00001825321')
    expect(campos[11]).toBe('R')
    expect(campos[12]).toBe('0912378320001')
    expect(campos[13]).toBe('JUAN PEREZ IZQUIERDO')
    expect(campos[15]).toBe('QUITO')
    expect(campos[17]).toBe('')
    expect(campos[18]).toBe('FACTURA 78999')
    expect(campos[19]).toBe('|pagos@example.com')
  })

  it('completa con ceros solo la cuenta de Produbanco, no la cuenta de otra institución', () => {
    const externo = generarArchivoProdubancoPagosFull([{
      ...pagoBase,
      bancoDestinoCodigo: '17',
      numeroCuenta: '123456789',
      identificacion: '0912378320',
      tipoId: 'C',
      email: undefined,
    }], '1234567').split('\t')

    expect(externo[1]).toBe('00001234567')
    expect(externo[8]).toBe('0017')
    expect(externo[10]).toBe('123456789')
    expect(externo[19]).toBe('')
  })

  it('acepta pasaporte alfanumérico y preserva el tipo P', () => {
    const campos = generarArchivoProdubancoPagosFull([{
      ...pagoBase,
      tipoId: 'P',
      identificacion: 'PX39582',
    }], '13040143820').split('\t')

    expect(campos[11]).toBe('P')
    expect(campos[12]).toBe('PX39582')
  })

  it('rechaza cuenta origen que excede los 11 dígitos del formato', () => {
    expect(() => generarArchivoProdubancoPagosFull([pagoBase], '123456789012'))
      .toThrow(/máximo 11/i)
  })

  it('rechaza una cuenta Produbanco destino que excede 11 dígitos', () => {
    expect(() => generarArchivoProdubancoPagosFull([{
      ...pagoBase,
      numeroCuenta: '123456789012',
    }], '13040143820')).toThrow(/no puede superar 11/i)
  })

  it('rechaza correos de notificación inválidos', () => {
    expect(() => generarArchivoProdubancoPagosFull([{
      ...pagoBase,
      email: 'correo-invalido',
    }], '13040143820')).toThrow(/correo electrónico inválido/i)
  })

  it('rechaza montos fuera del formato numérico de 13 dígitos', () => {
    expect(() => generarArchivoProdubancoPagosFull([{
      ...pagoBase,
      monto: 100000000000,
    }], '13040143820')).toThrow(/supera el formato/i)
  })
})

describe('bank layouts without an official confirmed template', () => {
  it('blocks Pichincha export until the exact current file layout is verified', () => {
    expect(() => generarArchivoBancoPichincha([pagoBase], '1234567')).toThrow(/plantilla oficial vigente/i)
  })

  it('blocks Banco Guayaquil export until the official payroll guide is implemented', () => {
    expect(() => generarArchivoBancoGuayaquil([pagoBase], '1234567')).toThrow(/guía oficial/i)
  })
})
