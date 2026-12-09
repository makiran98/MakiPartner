import type { ComprobanteFiscalData } from './xmlFiscalParser'

export type TipoCuentaContable = 'activo' | 'pasivo' | 'patrimonio' | 'ingreso' | 'costo' | 'gasto'
export type NaturalezaCuenta = 'deudora' | 'acreedora'

export interface CuentaSugeridaFactura {
  codigo: string
  tipo: TipoCuentaContable
  naturaleza: NaturalezaCuenta
  nombreEsperado: string
  tokensNombre: string[]
}

export interface LineaSugeridaFactura extends CuentaSugeridaFactura {
  debe: number
  haber: number
}

export interface ResultadoLineasFactura {
  ok: boolean
  tipoOperacion?: 'compra' | 'venta'
  fecha?: string
  subtotal?: number
  iva?: number
  total?: number
  lineas: LineaSugeridaFactura[]
  advertencias: string[]
  error?: string
}

const CUENTAS = {
  CLIENTES: {
    codigo: '1.1.05', tipo: 'activo', naturaleza: 'deudora',
    nombreEsperado: 'Cuentas y Documentos por Cobrar Clientes', tokensNombre: ['cliente'],
  },
  IVA_COMPRAS: {
    codigo: '1.1.07', tipo: 'activo', naturaleza: 'deudora',
    nombreEsperado: 'Credito Tributario IVA en Compras', tokensNombre: ['credito', 'iva'],
  },
  INVENTARIO_MERCADERIAS: {
    codigo: '1.1.11', tipo: 'activo', naturaleza: 'deudora',
    nombreEsperado: 'Inventario de Mercaderias', tokensNombre: ['inventario'],
  },
  INVENTARIO_MATERIAS_PRIMAS: {
    codigo: '1.1.12', tipo: 'activo', naturaleza: 'deudora',
    nombreEsperado: 'Inventario de Materias Primas', tokensNombre: ['materias', 'primas'],
  },
  PROVEEDORES: {
    codigo: '2.1.01', tipo: 'pasivo', naturaleza: 'acreedora',
    nombreEsperado: 'Cuentas y Documentos por Pagar Proveedores', tokensNombre: ['proveedores'],
  },
  IVA_VENTAS: {
    codigo: '2.1.09', tipo: 'pasivo', naturaleza: 'acreedora',
    nombreEsperado: 'Debito Fiscal IVA en Ventas', tokensNombre: ['iva', 'ventas'],
  },
  VENTAS: {
    codigo: '4.1.01', tipo: 'ingreso', naturaleza: 'acreedora',
    nombreEsperado: 'Ventas de Bienes Tarifa 15% IVA', tokensNombre: ['ventas'],
  },
  GASTO_HONORARIOS: {
    codigo: '6.1.06', tipo: 'gasto', naturaleza: 'deudora',
    nombreEsperado: 'Honorarios Profesionales y Consultoria', tokensNombre: ['honorarios'],
  },
  GASTO_SERVICIOS_BASICOS: {
    codigo: '6.1.10', tipo: 'gasto', naturaleza: 'deudora',
    nombreEsperado: 'Servicios Basicos', tokensNombre: ['servicios'],
  },
  GASTO_INTERNET: {
    codigo: '6.1.11', tipo: 'gasto', naturaleza: 'deudora',
    nombreEsperado: 'Internet y Telecomunicaciones', tokensNombre: ['internet'],
  },
  GASTO_SUMINISTROS: {
    codigo: '6.1.12', tipo: 'gasto', naturaleza: 'deudora',
    nombreEsperado: 'Suministros y Utiles de Oficina', tokensNombre: ['suministros'],
  },
  GASTO_MANTENIMIENTO: {
    codigo: '6.1.14', tipo: 'gasto', naturaleza: 'deudora',
    nombreEsperado: 'Mantenimiento y Reparaciones', tokensNombre: ['mantenimiento'],
  },
  GASTO_ADMINISTRATIVO: {
    codigo: '6.1.20', tipo: 'gasto', naturaleza: 'deudora',
    nombreEsperado: 'Otros Gastos Administrativos', tokensNombre: ['otros', 'gastos'],
  },
  GASTO_BANCARIO: {
    codigo: '6.3.02', tipo: 'gasto', naturaleza: 'deudora',
    nombreEsperado: 'Comisiones Bancarias', tokensNombre: ['comisiones'],
  },
} satisfies Record<string, CuentaSugeridaFactura>

function redondearCentavos(valor: number): number {
  return Math.round((valor + Number.EPSILON) * 100) / 100
}

function normalizarTexto(valor: string): string {
  return valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

export function normalizarFechaFactura(fecha: string): string | null {
  const valor = (fecha || '').trim()
  let iso: string

  const isoMatch = valor.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/)
  if (isoMatch) {
    iso = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`
  } else {
    const localMatch = valor.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
    if (!localMatch) return null
    iso = `${localMatch[3]}-${localMatch[2].padStart(2, '0')}-${localMatch[1].padStart(2, '0')}`
  }

  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) return null

  return iso
}

function cuentaGastoPorDescripcion(descripcion: string): CuentaSugeridaFactura {
  const texto = normalizarTexto(descripcion)

  if (/materias? primas?/.test(texto)) return CUENTAS.INVENTARIO_MATERIAS_PRIMAS
  if (texto.includes('inventario') || texto.includes('mercaderia')) return CUENTAS.INVENTARIO_MERCADERIAS
  if (/honorario|abogado|asesoria|auditoria|legal/.test(texto)) return CUENTAS.GASTO_HONORARIOS
  if (/papel|toner|suministro|impresora|utiles/.test(texto)) return CUENTAS.GASTO_SUMINISTROS
  if (/internet|telecomunicaciones|cnt|claro|movistar/.test(texto)) return CUENTAS.GASTO_INTERNET
  if (/luz|agua|telefono|servicio basico/.test(texto)) return CUENTAS.GASTO_SERVICIOS_BASICOS
  if (/mantenimiento|taller|repuesto|limpieza|reparacion/.test(texto)) return CUENTAS.GASTO_MANTENIMIENTO
  if (/comision|banco|chequera|transferencia/.test(texto)) return CUENTAS.GASTO_BANCARIO
  return CUENTAS.GASTO_ADMINISTRATIVO
}

function resultadoError(error: string): ResultadoLineasFactura {
  return { ok: false, lineas: [], advertencias: [], error }
}

/**
 * Construye las líneas de una factura ecuatoriana sin acceder a la base de datos.
 * Los códigos corresponden al plan de cuentas instalado por planCuentasSeeder.
 * Retenciones, notas de crédito y liquidaciones se bloquean hasta contar con
 * reglas específicas para evitar generar asientos contablemente incorrectos.
 */
export function construirLineasAsientoFactura(
  comprobante: ComprobanteFiscalData,
  rucEmpresaActiva: string
): ResultadoLineasFactura {
  if (comprobante.tipoDoc !== 'factura') {
    return resultadoError(`El documento "${comprobante.tipoDoc}" aún no tiene reglas de contabilización verificadas; no se creó ningún asiento.`)
  }
  if (comprobante.pais !== 'ecuador') {
    return resultadoError('Este motor usa el plan contable de Ecuador y solo contabiliza facturas ecuatorianas en esta versión.')
  }
  const moneda = normalizarTexto(comprobante.moneda || '').toUpperCase()
  if (!['USD', 'DOLAR', 'DOLARES'].includes(moneda)) {
    return resultadoError(`Moneda no compatible con el libro contable en USD: "${comprobante.moneda || 'no especificada'}".`)
  }

  const limpiarRuc = (valor: string) => (valor || '').replace(/\D/g, '')
  const rucEmpresa = limpiarRuc(rucEmpresaActiva)
  const rucEmisor = limpiarRuc(comprobante.emisor?.ruc || '')
  const rucReceptor = limpiarRuc(comprobante.receptor?.identificacion || '')
  if (!rucEmpresa || !rucEmisor || !rucReceptor) {
    return resultadoError('No se pudo identificar el RUC de la empresa, emisor y receptor. Completa esos datos antes de contabilizar.')
  }

  const esVenta = rucEmisor === rucEmpresa
  const esCompra = rucReceptor === rucEmpresa
  if (esVenta === esCompra) {
    return resultadoError('El RUC de la empresa no permite identificar de forma única si la factura es compra o venta.')
  }

  const documentoRef = (comprobante.numeroComprobante || '').trim()
  if (!documentoRef) return resultadoError('La factura no tiene número de comprobante; no se creó ningún asiento.')

  const fecha = normalizarFechaFactura(comprobante.fechaEmision)
  if (!fecha) return resultadoError('La fecha de emisión está vacía o no tiene un formato válido (AAAA-MM-DD o DD/MM/AAAA).')

  const subtotal = redondearCentavos(Number(comprobante.totales?.subtotalSinImpuestos))
  const iva = redondearCentavos(Number(comprobante.totales?.ivaTotal || 0))
  const propina = redondearCentavos(Number(comprobante.totales?.propina || 0))
  const totalInformado = redondearCentavos(Number(comprobante.totales?.importeTotal))
  const total = totalInformado > 0 ? totalInformado : redondearCentavos(subtotal + iva + propina)

  if (![subtotal, iva, propina, total].every(Number.isFinite) || subtotal < 0 || iva < 0 || propina < 0 || total <= 0) {
    return resultadoError('Los importes de la factura están vacíos, son negativos o no son válidos.')
  }

  const totalEsperado = redondearCentavos(subtotal + iva + propina)
  if (Math.abs(totalEsperado - total) > 0.02) {
    return resultadoError(`Los totales no cuadran: subtotal + IVA + propina = $${totalEsperado.toFixed(2)}, pero el comprobante informa $${total.toFixed(2)}. Revisa impuestos o cargos adicionales antes de contabilizar.`)
  }

  const lineas: LineaSugeridaFactura[] = []
  const advertencias: string[] = []
  const detalle = Array.isArray(comprobante.detalles)
    ? comprobante.detalles.map(item => item.descripcion || '').join(' ')
    : ''

  if (esCompra) {
    const cuentaCompra = cuentaGastoPorDescripcion(detalle)
    lineas.push({ ...cuentaCompra, debe: subtotal, haber: 0 })
    if (iva > 0) lineas.push({ ...CUENTAS.IVA_COMPRAS, debe: iva, haber: 0 })
    lineas.push({ ...CUENTAS.PROVEEDORES, debe: 0, haber: total })
    advertencias.push('La cuenta de la compra se sugirió a partir de las descripciones del XML; revisa su clasificación antes de aprobar el asiento.')
  } else {
    lineas.push({ ...CUENTAS.CLIENTES, debe: total, haber: 0 })
    lineas.push({ ...CUENTAS.VENTAS, debe: 0, haber: subtotal })
    if (iva > 0) lineas.push({ ...CUENTAS.IVA_VENTAS, debe: 0, haber: iva })
    advertencias.push('La venta se asignó inicialmente a 4.1.01; confirma si corresponde a bienes o servicios y la tarifa aplicable.')
  }

  const debe = redondearCentavos(lineas.reduce((suma, linea) => suma + linea.debe, 0))
  const haber = redondearCentavos(lineas.reduce((suma, linea) => suma + linea.haber, 0))
  if (debe !== haber) {
    return resultadoError(`El asiento no está balanceado: Debe $${debe.toFixed(2)} y Haber $${haber.toFixed(2)}. No se guardó.`)
  }

  return {
    ok: true,
    tipoOperacion: esCompra ? 'compra' : 'venta',
    fecha,
    subtotal,
    iva,
    total,
    lineas,
    advertencias,
  }
}


export interface DatosFacturaMovil {
  tipoComprobante: string
  numeroComprobante: string
  fechaEmision: string
  emisorRuc: string
  subtotal: number
  iva: number
  total: number
  notas?: string
}

/**
 * Convierte metadatos del escáner móvil en un asiento provisional.
 * El escáner no extrae líneas de detalle ni moneda, por eso:
 * - solo acepta Factura Compra / Factura Venta con RUC emisor identificable;
 * - usa la cuenta provisional sugerida y deja advertencia de revisión;
 * - nunca auto-asienta: el consumidor debe guardar como borrador.
 */
export function construirLineasAsientoMovil(
  datos: DatosFacturaMovil,
  rucEmpresaActiva: string
): ResultadoLineasFactura {
  const tipo = normalizarTexto(datos.tipoComprobante || '')
  const esCompra = tipo === 'factura compra'
  const esVenta = tipo === 'factura venta'
  if (!esCompra && !esVenta) {
    return resultadoError(`El escáner móvil registró "${datos.tipoComprobante || 'tipo desconocido'}". Este tipo de documento necesita reglas propias y quedó pendiente de revisión.`)
  }

  const limpiarRuc = (valor: string) => (valor || '').replace(/\D/g, '')
  const rucEmpresa = limpiarRuc(rucEmpresaActiva)
  const rucEmisor = limpiarRuc(datos.emisorRuc || '')
  if (!/^\d{13}$/.test(rucEmpresa) || !/^\d{13}$/.test(rucEmisor)) {
    return resultadoError('Se necesita el RUC de 13 dígitos de la empresa y del emisor para clasificar el comprobante móvil.')
  }
  if (esCompra && rucEmisor === rucEmpresa) {
    return resultadoError('El tipo indica compra, pero el RUC emisor coincide con la empresa seleccionada. Revisa empresa o tipo de comprobante.')
  }
  if (esVenta && rucEmisor !== rucEmpresa) {
    return resultadoError('El tipo indica venta, pero el RUC emisor no coincide con la empresa seleccionada. Revisa empresa o tipo de comprobante.')
  }

  const numero = (datos.numeroComprobante || '').trim()
  if (!numero || /^MOB[-_]/i.test(numero)) {
    return resultadoError('El número de comprobante no fue capturado de forma fiable. Corrígelo antes de contabilizar.')
  }

  const fecha = normalizarFechaFactura(datos.fechaEmision)
  if (!fecha) return resultadoError('La fecha del comprobante móvil no es válida.')

  const subtotal = redondearCentavos(Number(datos.subtotal))
  const iva = redondearCentavos(Number(datos.iva))
  const total = redondearCentavos(Number(datos.total))
  if (![subtotal, iva, total].every(Number.isFinite) || subtotal < 0 || iva < 0 || total <= 0) {
    return resultadoError('Los importes del comprobante móvil están vacíos o no son válidos.')
  }
  const esperado = redondearCentavos(subtotal + iva)
  if (Math.abs(esperado - total) > 0.02) {
    return resultadoError(`Los importes del comprobante móvil no cuadran: subtotal + IVA = $${esperado.toFixed(2)} y el total informado es $${total.toFixed(2)}.`)
  }

  const lineas: LineaSugeridaFactura[] = []
  const advertencias = [
    'El escáner móvil no envía moneda ni detalle fiscal por línea; se interpreta en USD por el plan contable Ecuador.',
    'El asiento se guarda como BORRADOR. El contador debe revisar clasificación, tarifa de IVA y soporte antes de aprobarlo.',
  ]

  if (esCompra) {
    const cuentaCompra = cuentaGastoPorDescripcion(datos.notas || '')
    lineas.push({ ...cuentaCompra, debe: subtotal, haber: 0 })
    if (iva > 0) lineas.push({ ...CUENTAS.IVA_COMPRAS, debe: iva, haber: 0 })
    lineas.push({ ...CUENTAS.PROVEEDORES, debe: 0, haber: total })
    advertencias.push('La cuenta del gasto se sugirió a partir de las notas del escaneo; confirma su naturaleza antes de aprobar.')
  } else {
    lineas.push({ ...CUENTAS.CLIENTES, debe: total, haber: 0 })
    lineas.push({ ...CUENTAS.VENTAS, debe: 0, haber: subtotal })
    if (iva > 0) lineas.push({ ...CUENTAS.IVA_VENTAS, debe: 0, haber: iva })
    advertencias.push('La venta se asignó provisionalmente a 4.1.01; confirma bienes/servicios y tarifa 0%/15% antes de aprobar.')
  }

  const debe = redondearCentavos(lineas.reduce((suma, linea) => suma + linea.debe, 0))
  const haber = redondearCentavos(lineas.reduce((suma, linea) => suma + linea.haber, 0))
  if (debe !== haber) return resultadoError(`El asiento móvil no está balanceado: Debe $${debe.toFixed(2)} y Haber $${haber.toFixed(2)}.`)

  return {
    ok: true,
    tipoOperacion: esCompra ? 'compra' : 'venta',
    fecha,
    subtotal,
    iva,
    total,
    lineas,
    advertencias,
  }
}
