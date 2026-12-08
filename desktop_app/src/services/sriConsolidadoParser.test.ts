import { describe, expect, it } from 'vitest'
import { esFacturaSRI, validarDesgloseTributarioSRI } from './sriConsolidadoParser'

describe('esFacturaSRI', () => {
  it.each(['Factura', 'FACTURA DE VENTA', '01', '01 - FACTURA'])('acepta factura reconocida: %s', (tipo) => {
    expect(esFacturaSRI(tipo)).toBe(true)
  })

  it.each(['Comprobante de retención', 'RETENCION', 'Nota de crédito', 'NOTA DE CREDITO', 'Liquidación de compra', '02', '', 'desconocido'])('bloquea documento sin reglas: %s', (tipo) => {
    expect(esFacturaSRI(tipo)).toBe(false)
  })
})


describe('validarDesgloseTributarioSRI', () => {
  it('acepta subtotal e IVA explícitos que cuadran con el total', () => {
    expect(validarDesgloseTributarioSRI(100, 15, 115)).toEqual({ subtotal: 100, iva: 15, total: 115 })
  })

  it('acepta una factura con IVA cero cuando los importes cuadran', () => {
    expect(validarDesgloseTributarioSRI(100, 0, 100)).not.toBeNull()
  })

  it('rechaza totales que no cuadran o importes inválidos', () => {
    expect(validarDesgloseTributarioSRI(100, 15, 120)).toBeNull()
    expect(validarDesgloseTributarioSRI(-1, 0, 10)).toBeNull()
  })
})
