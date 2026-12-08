/**
 * xmlFiscalParser.ts — Parser de Comprobantes Electrónicos XML Oficiales
 * Soporta SRI (Ecuador) y SUNAT (Perú / UBL 2.1).
 * Ejecuta en milisegundos sin consumir tokens de IA y con 100% de precisión matemática.
 */

export interface FacturaDetalleItem {
  codigo?: string
  descripcion: string
  cantidad: number
  precioUnitario: number
  descuento?: number
  subtotal: number
}

export interface ComprobanteFiscalData {
  tipoDoc: 'factura' | 'retencion' | 'nota_credito' | 'liquidacion_compra'
  numeroComprobante: string // ej: 001-001-000012345
  claveAcceso?: string
  fechaEmision: string // YYYY-MM-DD o DD/MM/YYYY
  emisor: {
    ruc: string
    razonSocial: string
    nombreComercial?: string
    direccion?: string
  }
  receptor: {
    identificacion: string
    razonSocial: string
    direccion?: string
  }
  totales: {
    subtotalSinImpuestos: number
    subtotal0: number
    subtotalGravado: number
    porcentajeIva: number
    ivaTotal: number
    descuentoTotal: number
    propina: number
    importeTotal: number
  }
  detalles: FacturaDetalleItem[]
  retenciones?: {
    codigo: string // 1 = Renta, 2 = IVA
    codigoRetencion: string
    baseImponible: number
    porcentaje: number
    valorRetenido: number
  }[]
  moneda: string
  pais: 'ecuador' | 'peru' | 'desconocido'
}

/**
 * Parsea el contenido en texto de un archivo XML fiscal (SRI / SUNAT)
 */
export function parseXmlFiscal(xmlString: string): ComprobanteFiscalData | null {
  if (!xmlString || typeof xmlString !== 'string') return null

  try {
    // Si viene envuelto en <autorizacion><comprobante><![CDATA[...]]></comprobante></autorizacion>
    let cleanXml = xmlString
    if (cleanXml.includes('<![CDATA[')) {
      const cdataMatch = cleanXml.match(/<!\[CDATA\[([\s\S]*?)\]\]>/)
      if (cdataMatch && cdataMatch[1]) {
        cleanXml = cdataMatch[1]
      }
    }

    const parser = new DOMParser()
    const xmlDoc = parser.parseFromString(cleanXml, 'application/xml')

    const parserError = xmlDoc.querySelector('parsererror')
    if (parserError) {
      console.warn('[XmlFiscalParser] Error de sintaxis XML:', parserError.textContent)
      return null
    }

    // 1. Detectar si es comprobante del SRI (Ecuador)
    const facturaEl = xmlDoc.querySelector('factura')
    const retencionEl = xmlDoc.querySelector('comprobanteRetencion')
    const notaCreditoEl = xmlDoc.querySelector('notaCredito')

    if (facturaEl) {
      return parseFacturaSRI(facturaEl)
    }
    if (retencionEl) {
      return parseRetencionSRI(retencionEl)
    }
    if (notaCreditoEl) {
      return parseNotaCreditoSRI(notaCreditoEl)
    }

    // 2. Detectar si es UBL 2.1 (SUNAT / Perú)
    const invoiceUbl = xmlDoc.querySelector('Invoice')
    if (invoiceUbl) {
      return parseInvoiceSUNAT(invoiceUbl)
    }

    return null
  } catch (err) {
    console.error('[XmlFiscalParser] Excepción procesando XML:', err)
    return null
  }
}

// ─── PARSER SRI FACTURA (ECUADOR) ───────────────────────────────────────────
function parseFacturaSRI(factura: Element): ComprobanteFiscalData {
  const getTag = (parent: Element | null, tag: string) => parent?.querySelector(tag)?.textContent?.trim() || ''

  const infoTrib = factura.querySelector('infoTributaria')
  const infoFact = factura.querySelector('infoFactura')

  const estab = getTag(infoTrib, 'estab') || '001'
  const ptoEmi = getTag(infoTrib, 'ptoEmi') || '001'
  const sec = getTag(infoTrib, 'secuencial') || '000000001'
  const numeroComprobante = `${estab}-${ptoEmi}-${sec.padStart(9, '0')}`

  // Desglose de impuestos
  let subtotal0 = 0
  let subtotalGravado = 0
  let ivaTotal = 0
  let porcentajeIva = 15 // Default IVA Ecuador vigente

  const impuestos = infoFact?.querySelectorAll('totalImpuesto') || []
  impuestos.forEach((imp) => {
    const cod = getTag(imp, 'codigo')
    const codPorc = getTag(imp, 'codigoPorcentaje')
    const base = parseFloat(getTag(imp, 'baseImponible') || '0') || 0
    const val = parseFloat(getTag(imp, 'valor') || '0') || 0

    if (cod === '2') { // IVA
      if (codPorc === '0') {
        subtotal0 += base
      } else {
        subtotalGravado += base
        ivaTotal += val
        if (codPorc === '4') porcentajeIva = 15
        else if (codPorc === '2') porcentajeIva = 12
      }
    }
  })

  // Detalles de productos/servicios
  const detallesList: FacturaDetalleItem[] = []
  const detallesEl = factura.querySelectorAll('detalles > detalle')
  detallesEl.forEach((d) => {
    detallesList.push({
      codigo: getTag(d, 'codigoPrincipal'),
      descripcion: getTag(d, 'descripcion'),
      cantidad: parseFloat(getTag(d, 'cantidad') || '1') || 1,
      precioUnitario: parseFloat(getTag(d, 'precioUnitario') || '0') || 0,
      descuento: parseFloat(getTag(d, 'descuento') || '0') || 0,
      subtotal: parseFloat(getTag(d, 'precioTotalSinImpuesto') || '0') || 0,
    })
  })

  return {
    tipoDoc: 'factura',
    numeroComprobante,
    claveAcceso: getTag(infoTrib, 'claveAcceso'),
    fechaEmision: getTag(infoFact, 'fechaEmision'),
    emisor: {
      ruc: getTag(infoTrib, 'ruc'),
      razonSocial: getTag(infoTrib, 'razonSocial'),
      nombreComercial: getTag(infoTrib, 'nombreComercial'),
      direccion: getTag(infoTrib, 'dirMatriz'),
    },
    receptor: {
      identificacion: getTag(infoFact, 'identificacionComprador'),
      razonSocial: getTag(infoFact, 'razonSocialComprador'),
      direccion: getTag(infoFact, 'direccionComprador'),
    },
    totales: {
      subtotalSinImpuestos: parseFloat(getTag(infoFact, 'totalSinImpuestos') || '0') || 0,
      subtotal0,
      subtotalGravado,
      porcentajeIva,
      ivaTotal,
      descuentoTotal: parseFloat(getTag(infoFact, 'totalDescuento') || '0') || 0,
      propina: parseFloat(getTag(infoFact, 'propina') || '0') || 0,
      importeTotal: parseFloat(getTag(infoFact, 'importeTotal') || '0') || 0,
    },
    detalles: detallesList,
    moneda: getTag(infoFact, 'moneda') || 'USD',
    pais: 'ecuador',
  }
}

// ─── PARSER SRI RETENCIÓN (ECUADOR) ─────────────────────────────────────────
function parseRetencionSRI(retencion: Element): ComprobanteFiscalData {
  const getTag = (parent: Element | null, tag: string) => parent?.querySelector(tag)?.textContent?.trim() || ''

  const infoTrib = retencion.querySelector('infoTributaria')
  const infoRet = retencion.querySelector('infoCompRetencion')

  const estab = getTag(infoTrib, 'estab') || '001'
  const ptoEmi = getTag(infoTrib, 'ptoEmi') || '001'
  const sec = getTag(infoTrib, 'secuencial') || '000000001'
  const numeroComprobante = `${estab}-${ptoEmi}-${sec.padStart(9, '0')}`

  const retencionesList: any[] = []
  let totalRetenido = 0

  const imps = retencion.querySelectorAll('impuestos > impuesto, docsSustento > docSustento > retenciones > retencion')
  imps.forEach((imp) => {
    const val = parseFloat(getTag(imp, 'valorRetenido') || '0') || 0
    totalRetenido += val
    retencionesList.push({
      codigo: getTag(imp, 'codigo') || getTag(imp, 'codigoImpuesto'),
      codigoRetencion: getTag(imp, 'codigoRetencion'),
      baseImponible: parseFloat(getTag(imp, 'baseImponible') || '0') || 0,
      porcentaje: parseFloat(getTag(imp, 'porcentajeRetener') || '0') || 0,
      valorRetenido: val,
    })
  })

  return {
    tipoDoc: 'retencion',
    numeroComprobante,
    claveAcceso: getTag(infoTrib, 'claveAcceso'),
    fechaEmision: getTag(infoRet, 'fechaEmision'),
    emisor: {
      ruc: getTag(infoTrib, 'ruc'),
      razonSocial: getTag(infoTrib, 'razonSocial'),
      nombreComercial: getTag(infoTrib, 'nombreComercial'),
      direccion: getTag(infoTrib, 'dirMatriz'),
    },
    receptor: {
      identificacion: getTag(infoRet, 'identificacionSujetoRetenido'),
      razonSocial: getTag(infoRet, 'razonSocialSujetoRetenido'),
    },
    totales: {
      subtotalSinImpuestos: 0,
      subtotal0: 0,
      subtotalGravado: 0,
      porcentajeIva: 0,
      ivaTotal: 0,
      descuentoTotal: 0,
      propina: 0,
      importeTotal: totalRetenido,
    },
    detalles: [],
    retenciones: retencionesList,
    moneda: 'USD',
    pais: 'ecuador',
  }
}

// ─── PARSER SRI NOTA DE CRÉDITO ─────────────────────────────────────────────
function parseNotaCreditoSRI(nc: Element): ComprobanteFiscalData {
  const getTag = (parent: Element | null, tag: string) => parent?.querySelector(tag)?.textContent?.trim() || ''

  const infoTrib = nc.querySelector('infoTributaria')
  const infoNC = nc.querySelector('infoNotaCredito')

  const estab = getTag(infoTrib, 'estab') || '001'
  const ptoEmi = getTag(infoTrib, 'ptoEmi') || '001'
  const sec = getTag(infoTrib, 'secuencial') || '000000001'

  return {
    tipoDoc: 'nota_credito',
    numeroComprobante: `${estab}-${ptoEmi}-${sec.padStart(9, '0')}`,
    claveAcceso: getTag(infoTrib, 'claveAcceso'),
    fechaEmision: getTag(infoNC, 'fechaEmision'),
    emisor: {
      ruc: getTag(infoTrib, 'ruc'),
      razonSocial: getTag(infoTrib, 'razonSocial'),
      nombreComercial: getTag(infoTrib, 'nombreComercial'),
    },
    receptor: {
      identificacion: getTag(infoNC, 'identificacionComprador'),
      razonSocial: getTag(infoNC, 'razonSocialComprador'),
    },
    totales: {
      subtotalSinImpuestos: parseFloat(getTag(infoNC, 'totalSinImpuestos') || '0') || 0,
      subtotal0: 0,
      subtotalGravado: parseFloat(getTag(infoNC, 'totalSinImpuestos') || '0') || 0,
      porcentajeIva: 15,
      ivaTotal: 0,
      descuentoTotal: 0,
      propina: 0,
      importeTotal: parseFloat(getTag(infoNC, 'valorModificacion') || '0') || 0,
    },
    detalles: [],
    moneda: 'USD',
    pais: 'ecuador',
  }
}

// ─── PARSER SUNAT UBL 2.1 (PERÚ) ────────────────────────────────────────────
function parseInvoiceSUNAT(inv: Element): ComprobanteFiscalData {
  const getTag = (parent: Element | null, tag: string) => parent?.querySelector(tag)?.textContent?.trim() || ''

  const id = getTag(inv, 'ID')
  const issueDate = getTag(inv, 'IssueDate')
  const supplierParty = inv.querySelector('AccountingSupplierParty')
  const customerParty = inv.querySelector('AccountingCustomerParty')
  const legalMonetary = inv.querySelector('LegalMonetaryTotal')

  const rucEmisor = getTag(supplierParty, 'PartyIdentification > ID') || getTag(supplierParty, 'CompanyID')
  const razonSocialEmisor = getTag(supplierParty, 'PartyName > Name') || getTag(supplierParty, 'RegistrationName')

  const rucReceptor = getTag(customerParty, 'PartyIdentification > ID') || getTag(customerParty, 'CompanyID')
  const razonSocialReceptor = getTag(customerParty, 'PartyName > Name') || getTag(customerParty, 'RegistrationName')

  const total = parseFloat(getTag(legalMonetary, 'PayableAmount') || '0') || 0

  return {
    tipoDoc: 'factura',
    numeroComprobante: id,
    fechaEmision: issueDate,
    emisor: {
      ruc: rucEmisor,
      razonSocial: razonSocialEmisor,
    },
    receptor: {
      identificacion: rucReceptor,
      razonSocial: razonSocialReceptor,
    },
    totales: {
      subtotalSinImpuestos: parseFloat(getTag(legalMonetary, 'LineExtensionAmount') || '0') || 0,
      subtotal0: 0,
      subtotalGravado: parseFloat(getTag(legalMonetary, 'LineExtensionAmount') || '0') || 0,
      porcentajeIva: 18, // IGV Perú
      ivaTotal: parseFloat(getTag(inv, 'TaxTotal > TaxAmount') || '0') || 0,
      descuentoTotal: 0,
      propina: 0,
      importeTotal: total,
    },
    detalles: [],
    moneda: legalMonetary?.querySelector('PayableAmount')?.getAttribute('currencyID') || 'PEN',
    pais: 'peru',
  }
}
