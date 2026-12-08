import { describe, expect, it } from 'vitest'
import { extraerCompraFiscal } from './fiscalAuditorEngine'

describe('fiscalAuditorEngine', () => {
  it('extrae la base de compras de gastos y datos del proveedor de documentoRef', () => {
    const result = extraerCompraFiscal({
      descripcion: 'FACTURA COMPRA: 001-001-000123 - Proveedor',
      documentoRef: '001-001-000123|0991234567001|Proveedor S.A.',
      lineas: [
        { cuentaCodigo: '6.1.12', debe: 250, haber: 0 },
        { cuentaCodigo: '1.1.07', debe: 37.5, haber: 0 },
        { cuentaCodigo: '2.1.01', debe: 0, haber: 287.5 },
      ],
    })
    expect(result).toEqual({
      numeroDocumento: '001-001-000123',
      rucProveedor: '0991234567001',
      razonSocial: 'Proveedor S.A.',
      subtotalCompra: 250,
    })
  })

  it('incluye inventarios y materias primas en el valor de compras', () => {
    const result = extraerCompraFiscal({
      descripcion: 'FACTURA COMPRA: inventario',
      documentoRef: '001-001-000456|0991234567001|Proveedor',
      lineas: [
        { cuentaCodigo: '1.1.11', debe: 400, haber: 0 },
        { cuentaCodigo: '1.1.12', debe: 150, haber: 0 },
        { cuentaCodigo: '1.1.07', debe: 82.5, haber: 0 },
        { cuentaCodigo: '2.1.01', debe: 0, haber: 632.5 },
      ],
    })
    expect(result?.subtotalCompra).toBe(550)
  })

  it('no interpreta ventas ni comisiones bancarias como compras', () => {
    expect(extraerCompraFiscal({
      descripcion: 'FACTURA VENTA: 001-001-000001',
      documentoRef: '001-001-000001|0991234567001|Cliente',
      lineas: [
        { cuentaCodigo: '1.1.05', debe: 115, haber: 0 },
        { cuentaCodigo: '4.1.01', debe: 0, haber: 100 },
        { cuentaCodigo: '2.1.09', debe: 0, haber: 15 },
      ],
    })).toBeNull()

    expect(extraerCompraFiscal({
      descripcion: 'Comision transferencia bancaria',
      lineas: [
        { cuentaCodigo: '6.3.02', debe: 3, haber: 0 },
        { cuentaCodigo: '1.1.03', debe: 0, haber: 3 },
      ],
    })).toBeNull()
  })

  it('no genera hallazgo de compra si no hay base imponible', () => {
    expect(extraerCompraFiscal({
      descripcion: 'FACTURA COMPRA: sin detalle',
      lineas: [
        { cuentaCodigo: '1.1.07', debe: 15, haber: 0 },
        { cuentaCodigo: '2.1.01', debe: 0, haber: 15 },
      ],
    })).toBeNull()
  })
})
