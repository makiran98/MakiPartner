import { describe, expect, it } from 'vitest'
import type { ComprobanteFiscalData } from './xmlFiscalParser'
import { construirLineasAsientoFactura, normalizarFechaFactura } from './invoiceJournalBuilder'

const RUC_EMPRESA = '1790011674001'

function factura(overrides: Partial<ComprobanteFiscalData> = {}): ComprobanteFiscalData {
  return {
    tipoDoc: 'factura',
    numeroComprobante: '001-001-000000123',
    fechaEmision: '2026-12-01',
    emisor: { ruc: '0990012345001', razonSocial: 'Proveedor Demo' },
    receptor: { identificacion: RUC_EMPRESA, razonSocial: 'Empresa Demo' },
    totales: {
      subtotalSinImpuestos: 100,
      subtotal0: 0,
      subtotalGravado: 100,
      porcentajeIva: 15,
      ivaTotal: 15,
      descuentoTotal: 0,
      propina: 0,
      importeTotal: 115,
    },
    detalles: [{ descripcion: 'Papel para oficina', cantidad: 1, precioUnitario: 100, subtotal: 100 }],
    moneda: 'USD',
    pais: 'ecuador',
    ...overrides,
  }
}

describe('invoiceJournalBuilder', () => {
  it('construye una compra con las cuentas del plan de cuentas Ecuador', () => {
    const result = construirLineasAsientoFactura(factura(), RUC_EMPRESA)

    expect(result.ok).toBe(true)
    expect(result.tipoOperacion).toBe('compra')
    expect(result.lineas.map(linea => linea.codigo)).toEqual(['6.1.12', '1.1.07', '2.1.01'])
    expect(result.lineas.reduce((sum, linea) => sum + linea.debe, 0)).toBe(115)
    expect(result.lineas.reduce((sum, linea) => sum + linea.haber, 0)).toBe(115)
  })

  it('clasifica inventario en activo y no como gasto del período', () => {
    const result = construirLineasAsientoFactura(factura({
      detalles: [{ descripcion: 'Compra de mercadería para inventario', cantidad: 2, precioUnitario: 50, subtotal: 100 }],
    }), RUC_EMPRESA)

    expect(result.ok).toBe(true)
    expect(result.lineas[0].codigo).toBe('1.1.11')
    expect(result.lineas[0].tipo).toBe('activo')
  })

  it('construye una venta contra clientes, ingresos e IVA generado', () => {
    const sale = factura({
      emisor: { ruc: RUC_EMPRESA, razonSocial: 'Empresa Demo' },
      receptor: { identificacion: '0990012345001', razonSocial: 'Cliente Demo' },
    })
    const result = construirLineasAsientoFactura(sale, RUC_EMPRESA)

    expect(result.ok).toBe(true)
    expect(result.tipoOperacion).toBe('venta')
    expect(result.lineas.map(linea => linea.codigo)).toEqual(['1.1.05', '4.1.01', '2.1.09'])
    expect(result.lineas[0].debe).toBe(115)
    expect(result.lineas[1].haber).toBe(100)
    expect(result.lineas[2].haber).toBe(15)
  })

  it('rechaza documentos distintos de factura para evitar asientos incompletos', () => {
    const result = construirLineasAsientoFactura(factura({ tipoDoc: 'retencion' }), RUC_EMPRESA)
    expect(result.ok).toBe(false)
    expect(result.lineas).toHaveLength(0)
  })

  it('rechaza una factura cuando no se puede identificar empresa, emisor y receptor', () => {
    const result = construirLineasAsientoFactura(factura({
      emisor: { ruc: '', razonSocial: 'Proveedor Demo' },
    }), RUC_EMPRESA)
    expect(result.ok).toBe(false)
  })

  it('rechaza monedas no soportadas por el libro en USD', () => {
    const result = construirLineasAsientoFactura(factura({ moneda: 'PEN' }), RUC_EMPRESA)
    expect(result.ok).toBe(false)
  })

  it('rechaza importes cuyo total no coincide con subtotal, IVA y propina', () => {
    const result = construirLineasAsientoFactura(factura({
      totales: {
        subtotalSinImpuestos: 100,
        subtotal0: 0,
        subtotalGravado: 100,
        porcentajeIva: 15,
        ivaTotal: 15,
        descuentoTotal: 0,
        propina: 0,
        importeTotal: 120,
      },
    }), RUC_EMPRESA)
    expect(result.ok).toBe(false)
  })

  it('normaliza fechas DD/MM/AAAA y rechaza fechas imposibles', () => {
    expect(normalizarFechaFactura('07/12/2026')).toBe('2026-12-07')
    expect(normalizarFechaFactura('31/02/2026')).toBeNull()
    expect(normalizarFechaFactura('')).toBeNull()
  })
})
