import { describe, expect, it } from 'vitest'
import { convertirImporteACentavos, normalizarFechaPago, validarLineaControlFactura, validarAsientoFacturaParaPago } from './invoicePaymentService'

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

describe('integridad de la cuenta de control de factura', () => {
  it('exige que Clientes tenga el total al debe en ventas', () => {
    expect(validarLineaControlFactura(125.5, 'venta', { debe: 125.5, haber: 0 })).toBe(true)
    expect(validarLineaControlFactura(125.5, 'venta', { debe: 100, haber: 0 })).toBe(false)
    expect(validarLineaControlFactura(125.5, 'venta', { debe: 125.5, haber: 1 })).toBe(false)
  })

  it('exige que Proveedores tenga el total al haber en compras', () => {
    expect(validarLineaControlFactura(80, 'compra', { debe: 0, haber: 80 })).toBe(true)
    expect(validarLineaControlFactura(80, 'compra', { debe: 0, haber: 79.99 })).toBe(false)
    expect(validarLineaControlFactura(80, 'compra', { debe: 1, haber: 80 })).toBe(false)
  })

  it('rechaza totales inválidos o líneas inexistentes', () => {
    expect(validarLineaControlFactura(0, 'venta', { debe: 0, haber: 0 })).toBe(false)
    expect(validarLineaControlFactura(100, 'venta', undefined)).toBe(false)
    expect(validarLineaControlFactura(100, 'compra', { debe: Number.NaN, haber: 100 })).toBe(false)
  })
})

describe('integridad completa del asiento antes de aplicar pagos', () => {
  const venta = {
    total: 115,
    lineas: [
      { cuentaId: '1.1.05', cuentaCodigo: '1.1.05', cuentaNombre: 'Clientes', debe: 115, haber: 0 },
      { cuentaId: '4.1.01', cuentaCodigo: '4.1.01', cuentaNombre: 'Ventas', debe: 0, haber: 100 },
      { cuentaId: '2.1.03', cuentaCodigo: '2.1.03', cuentaNombre: 'IVA por pagar', debe: 0, haber: 15 },
    ],
  }

  it('acepta una factura de venta cuadrada con Clientes por el total', () => {
    expect(validarAsientoFacturaParaPago(venta, 'venta')).toBe(true)
  })

  it('rechaza asientos descuadrados o con total distinto', () => {
    expect(validarAsientoFacturaParaPago({ ...venta, total: 100 }, 'venta')).toBe(false)
    expect(validarAsientoFacturaParaPago({ ...venta, lineas: venta.lineas.map((linea, i) => i === 2 ? { ...linea, haber: 14 } : linea) }, 'venta')).toBe(false)
  })

  it('rechaza líneas con debe y haber simultáneos y cuentas de control duplicadas', () => {
    expect(validarAsientoFacturaParaPago({ ...venta, lineas: venta.lineas.map((linea, i) => i === 0 ? { ...linea, haber: 1 } : linea) }, 'venta')).toBe(false)
    expect(validarAsientoFacturaParaPago({ ...venta, lineas: [...venta.lineas, venta.lineas[0]] }, 'venta')).toBe(false)
  })

  it('rechaza factura de venta cuando se intenta aplicar como compra', () => {
    expect(validarAsientoFacturaParaPago(venta, 'compra')).toBe(false)
  })
})
