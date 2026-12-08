export interface LineaAsientoFiscal {
  cuentaCodigo?: string
  debe?: number
  haber?: number
}

export interface AsientoFiscalAuditable {
  documentoRef?: string
  descripcion?: string
  lineas?: LineaAsientoFiscal[]
}

export interface CompraFiscalDetectada {
  numeroDocumento: string
  rucProveedor: string
  razonSocial: string
  subtotalCompra: number
}

/**
 * Detecta compras asentadas usando la cuenta de proveedor o la descripción
 * de la factura. La base imponible incluye inventarios (1.1.11/1.1.12),
 * costos (5.*) y gastos (6.*), pero excluye IVA crédito y cuentas por pagar.
 */
export function extraerCompraFiscal(asiento: AsientoFiscalAuditable): CompraFiscalDetectada | null {
  const lineas = Array.isArray(asiento.lineas) ? asiento.lineas : []
  const tieneProveedor = lineas.some(linea =>
    linea.cuentaCodigo === '2.1.01' && Number(linea.haber) > 0
  )
  const descripcionFacturaCompra = /factura\s+compra/i.test(asiento.descripcion || '')

  if (!tieneProveedor && !descripcionFacturaCompra) return null

  const lineasBase = lineas.filter(linea => {
    const codigo = linea.cuentaCodigo || ''
    return codigo.startsWith('5.') ||
      codigo.startsWith('6.') ||
      codigo === '1.1.11' ||
      codigo === '1.1.12'
  })
  const subtotalCompra = Math.round(
    lineasBase.reduce((total, linea) => {
      const debe = Number(linea.debe)
      return total + (Number.isFinite(debe) && debe > 0 ? debe : 0)
    }, 0) * 100
  ) / 100

  if (subtotalCompra <= 0) return null

  const partes = (asiento.documentoRef || '').split('|')
  return {
    numeroDocumento: partes[0] || 'Documento sin número',
    rucProveedor: (partes[1] || '').replace(/\D/g, ''),
    razonSocial: partes[2] || asiento.descripcion || 'Proveedor no identificado',
    subtotalCompra,
  }
}
