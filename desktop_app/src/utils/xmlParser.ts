// ─── Motor Universal de Facturas XML (MakiPartner 10/10) ──────────────────────
// Este analizador procesa múltiples estándares latinoamericanos de facturación
// electrónica de forma local sin usar dependencias externas ni enviar datos a la nube.

export interface XMLFacturaData {
  origen: 'sri_ecuador' | 'cfdi_mexico' | 'ubl_dian_colombia' | 'ubl_sunat_peru' | 'desconocido'
  emisorNombre: string
  emisorRuc: string
  receptorNombre: string
  receptorRuc: string
  numeroDoc: string
  fechaEmision: string
  subtotal: number
  totalImpuestos: number
  subtotal0?: number
  subtotalGravado?: number
  ivaTotal?: number
  porcentajeIva?: number
  porcentajesIva?: number[]
  total: number
  moneda: string
  items: Array<{
    descripcion: string
    cantidad: number
    precioUnitario: number
    totalSinImpuestos: number
  }>
  rawXml?: string
}

export async function parsearFacturaXML(file: File): Promise<XMLFacturaData> {
  const text = await file.text()
  const parser = new DOMParser()
  const xml = parser.parseFromString(text, 'text/xml')

  // Helper para buscar un tag rápido sin importar el namespace prefix
  const getTag = (node: Element | Document, tagName: string): Element | null => {
    // try exact
    let els = node.getElementsByTagName(tagName)
    if (els.length > 0) return els[0]
    // try localName
    els = node.getElementsByTagNameNS('*', tagName)
    if (els.length > 0) return els[0]
    return null
  }

  const getTagText = (node: Element | Document | null, tagName: string): string => {
    if (!node) return ''
    const el = getTag(node, tagName)
    return el ? (el.textContent || '').trim() : ''
  }

  // 1. Detectar Formato
  // CFDI 4.0 o 3.3 (México)
  const isCfdi = getTag(xml, 'Comprobante') && getTag(xml, 'Emisor') && getTag(xml, 'Receptor')
  
  // SRI (Ecuador)
  const isSri = getTag(xml, 'factura') && getTag(xml, 'infoTributaria')

  // UBL 2.1 (Colombia DIAN / Perú SUNAT)
  const isUbl = getTag(xml, 'Invoice') && getTag(xml, 'AccountingSupplierParty')

  const res: XMLFacturaData = {
    origen: 'desconocido',
    emisorNombre: '', emisorRuc: '',
    receptorNombre: '', receptorRuc: '',
    numeroDoc: '', fechaEmision: '',
    subtotal: 0, totalImpuestos: 0, total: 0,
    moneda: '', items: []
  }

  if (isSri) {
    res.origen = 'sri_ecuador'
    const infoTributaria = getTag(xml, 'infoTributaria')
    const infoFactura = getTag(xml, 'infoFactura')
    
    res.emisorNombre = getTagText(infoTributaria, 'razonSocial')
    res.emisorRuc = getTagText(infoTributaria, 'ruc')
    res.numeroDoc = `${getTagText(infoTributaria, 'estab')}-${getTagText(infoTributaria, 'ptoEmi')}-${getTagText(infoTributaria, 'secuencial')}`
    
    res.receptorNombre = getTagText(infoFactura, 'razonSocialComprador')
    res.receptorRuc = getTagText(infoFactura, 'identificacionComprador')
    res.fechaEmision = getTagText(infoFactura, 'fechaEmision')
    
    res.subtotal = parseFloat(getTagText(infoFactura, 'totalSinImpuestos')) || 0
    res.total = parseFloat(getTagText(infoFactura, 'importeTotal')) || 0
    res.totalImpuestos = res.total - res.subtotal
    res.moneda = 'USD'

    // Conservar el desglose fiscal del SRI para no contabilizar una factura
    // con tarifa mixta como si toda su base tuviera una sola tarifa.
    let subtotal0 = 0
    let subtotalGravado = 0
    let ivaTotal = 0
    const porcentajesIva = new Set<number>()
    const impuestos = infoFactura?.querySelectorAll('totalConImpuestos > totalImpuesto') || []
    impuestos.forEach(impuesto => {
      if (getTagText(impuesto, 'codigo') !== '2') return
      const codigoPorcentaje = getTagText(impuesto, 'codigoPorcentaje')
      const base = parseFloat(getTagText(impuesto, 'baseImponible')) || 0
      const valor = parseFloat(getTagText(impuesto, 'valor')) || 0
      if (codigoPorcentaje === '0') {
        subtotal0 += base
      } else {
        subtotalGravado += base
        ivaTotal += valor
        if (codigoPorcentaje === '4') porcentajesIva.add(15)
        else if (codigoPorcentaje === '2') porcentajesIva.add(12)
        else if (codigoPorcentaje === '5') porcentajesIva.add(5)
        else porcentajesIva.add(-1)
      }
    })
    res.subtotal0 = Math.round(subtotal0 * 100) / 100
    res.subtotalGravado = Math.round(subtotalGravado * 100) / 100
    res.ivaTotal = Math.round(ivaTotal * 100) / 100
    res.porcentajesIva = [...porcentajesIva]
    res.porcentajeIva = porcentajesIva.size === 1 ? [...porcentajesIva][0] : undefined

    const detalles = getTag(xml, 'detalles')
    if (detalles) {
      Array.from(detalles.children).forEach(det => {
        if (det.localName !== 'detalle' && det.tagName !== 'detalle') return
        res.items.push({
          descripcion: getTagText(det, 'descripcion'),
          cantidad: parseFloat(getTagText(det, 'cantidad')) || 1,
          precioUnitario: parseFloat(getTagText(det, 'precioUnitario')) || 0,
          totalSinImpuestos: parseFloat(getTagText(det, 'precioTotalSinImpuesto')) || 0
        })
      })
    }
  } else if (isCfdi) {
    res.origen = 'cfdi_mexico'
    const comprobante = getTag(xml, 'Comprobante')
    const emisor = getTag(xml, 'Emisor')
    const receptor = getTag(xml, 'Receptor')
    
    if (comprobante) {
      res.numeroDoc = `${comprobante.getAttribute('Serie') || ''}${comprobante.getAttribute('Folio') || ''}`
      res.fechaEmision = comprobante.getAttribute('Fecha') || ''
      res.subtotal = parseFloat(comprobante.getAttribute('SubTotal') || '0')
      res.total = parseFloat(comprobante.getAttribute('Total') || '0')
      res.moneda = comprobante.getAttribute('Moneda') || 'MXN'
      res.totalImpuestos = res.total - res.subtotal
    }

    if (emisor) {
      res.emisorNombre = emisor.getAttribute('Nombre') || ''
      res.emisorRuc = emisor.getAttribute('Rfc') || ''
    }

    if (receptor) {
      res.receptorNombre = receptor.getAttribute('Nombre') || ''
      res.receptorRuc = receptor.getAttribute('Rfc') || ''
    }

    const conceptos = getTag(xml, 'Conceptos')
    if (conceptos) {
      Array.from(conceptos.children).forEach(conc => {
        if (conc.localName !== 'Concepto' && conc.tagName !== 'cfdi:Concepto') return
        res.items.push({
          descripcion: conc.getAttribute('Descripcion') || '',
          cantidad: parseFloat(conc.getAttribute('Cantidad') || '1'),
          precioUnitario: parseFloat(conc.getAttribute('ValorUnitario') || '0'),
          totalSinImpuestos: parseFloat(conc.getAttribute('Importe') || '0')
        })
      })
    }
  } else if (isUbl) {
    const isDian = !!getTag(xml, 'ProfileExecutionID') || getTagText(xml, 'CustomizationID').includes('DIAN')
    res.origen = isDian ? 'ubl_dian_colombia' : 'ubl_sunat_peru'

    res.numeroDoc = getTagText(xml, 'ID')
    res.fechaEmision = getTagText(xml, 'IssueDate')
    res.moneda = getTagText(xml, 'DocumentCurrencyCode') || (isDian ? 'COP' : 'PEN')

    const emisor = getTag(xml, 'AccountingSupplierParty')
    if (emisor) {
      const emisorParty = getTag(emisor, 'Party')
      res.emisorNombre = getTagText(emisorParty, 'RegistrationName') || getTagText(emisorParty, 'Name') || getTagText(emisor, 'RegistrationName')
      res.emisorRuc = getTagText(emisorParty, 'ID') || getTagText(emisorParty, 'CompanyID') || getTagText(emisor, 'ID')
    }

    const receptor = getTag(xml, 'AccountingCustomerParty')
    if (receptor) {
      const receptorParty = getTag(receptor, 'Party')
      res.receptorNombre = getTagText(receptorParty, 'RegistrationName') || getTagText(receptorParty, 'Name') || getTagText(receptor, 'RegistrationName')
      res.receptorRuc = getTagText(receptorParty, 'ID') || getTagText(receptorParty, 'CompanyID') || getTagText(receptor, 'ID')
    }

    const legalMonetaryTotal = getTag(xml, 'LegalMonetaryTotal')
    if (legalMonetaryTotal) {
      res.subtotal = parseFloat(getTagText(legalMonetaryTotal, 'LineExtensionAmount')) || 0
      res.total = parseFloat(getTagText(legalMonetaryTotal, 'PayableAmount')) || parseFloat(getTagText(legalMonetaryTotal, 'TaxInclusiveAmount')) || 0
      res.totalImpuestos = parseFloat(getTagText(xml, 'TaxAmount')) || (res.total - res.subtotal)
    }

    const invoiceLines = xml.getElementsByTagNameNS('*', 'InvoiceLine')
    if (invoiceLines.length === 0) {
      const fallbackLines = xml.getElementsByTagName('cac:InvoiceLine')
      Array.from(fallbackLines).forEach(line => {
        res.items.push({
          descripcion: getTagText(line, 'Description') || getTagText(line, 'Name') || 'Item',
          cantidad: parseFloat(getTagText(line, 'InvoicedQuantity')) || 1,
          precioUnitario: parseFloat(getTagText(line, 'PriceAmount')) || 0,
          totalSinImpuestos: parseFloat(getTagText(line, 'LineExtensionAmount')) || 0
        })
      })
    } else {
      Array.from(invoiceLines).forEach(line => {
        res.items.push({
          descripcion: getTagText(line, 'Description') || getTagText(line, 'Name') || 'Item',
          cantidad: parseFloat(getTagText(line, 'InvoicedQuantity')) || 1,
          precioUnitario: parseFloat(getTagText(line, 'PriceAmount')) || 0,
          totalSinImpuestos: parseFloat(getTagText(line, 'LineExtensionAmount')) || 0
        })
      })
    }
  }

  return res
}
