import { describe, expect, it } from 'vitest'
import { esFacturaSRI } from './sriConsolidadoParser'

describe('esFacturaSRI', () => {
  it.each(['Factura', 'FACTURA DE VENTA', '01', '01 - FACTURA'])('acepta factura reconocida: %s', (tipo) => {
    expect(esFacturaSRI(tipo)).toBe(true)
  })

  it.each(['Comprobante de retención', 'RETENCION', 'Nota de crédito', 'NOTA DE CREDITO', 'Liquidación de compra', '02', '', 'desconocido'])('bloquea documento sin reglas: %s', (tipo) => {
    expect(esFacturaSRI(tipo)).toBe(false)
  })
})
