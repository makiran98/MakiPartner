/**
 * ─────────────────────────────────────────────────────────────────────────────
 * MAKI PARTNER — ORGANIZADOR MÁGICO (magicOrganizer.ts)
 * Motor de Automatización Masiva v1.0
 *
 * Este motor orquesta 5 fases de trabajo sobre una carpeta raíz:
 *  1. Escaneo: Descubrir todos los archivos del sistema de archivos (hasta 5000)
 *  2. Clasificación: Identificar tipo de doc (XML Factura, PDF, Excel, CSV)
 *  3. Extracción: Parsear XML para extraer RUC, nombre empresa, fecha, montos
 *  4. Registro: Crear empresa en DB si no existe + generar asiento Libro Mayor
 *  5. Reorganización: Mover físicamente los archivos a carpetas ordenadas
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { db } from '../db/database'
import { clasificarDocumento } from '../localAnalyzer'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ScannedFile {
  name: string
  fullPath: string
  ext: string
  size: number
  relativePath: string
}

export type FileClassification =
  | 'xml_factura'
  | 'xml_nomina'
  | 'xml_retencion'
  | 'pdf_factura'
  | 'pdf_contrato'
  | 'excel_banco'
  | 'excel_contabilidad'
  | 'csv_datos'
  | 'desconocido'

export interface ClassifiedFile extends ScannedFile {
  classification: FileClassification
  empresaRuc?: string
  empresaNombre?: string
  empresaId?: string
  anio?: string
  mes?: string
  esVenta?: boolean
  movido?: boolean
  destino?: string
  destinoPropuesto?: string
  error?: string
  propuestaCuentaId?: string
  propuestaCuentaCodigo?: string
  propuestaCuentaNombre?: string
  propuestaCuentaEstado?: 'propuesta' | 'sin_regla' | 'cuenta_no_existente' | 'sin_empresa'
  claveAcceso?: string
  numeroComprobante?: string
  fechaEmision?: string
  importeTotal?: number
  tipoComprobante?: 'factura' | 'retencion'
  identidadFiscal?: string
  duplicado?: boolean
  duplicadoDe?: string
  confianzaExtraccion?: { ruc: number; numero: number; fecha: number; total: number }
  requiereRevision?: boolean
  revisionAprobada?: boolean
  asientosCoincidentesPendientes?: string[]
}

export interface OrganizerProgress {
  fase: 'escaneando' | 'clasificando' | 'registrando' | 'reorganizando' | 'completado' | 'error'
  total: number
  procesado: number
  actual: string
  empresasCreadas: string[]
  asientosGenerados: number
  archivosMovidos: number
  errores: string[]
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const MESES = [
  '01_Enero', '02_Febrero', '03_Marzo', '04_Abril',
  '05_Mayo', '06_Junio', '07_Julio', '08_Agosto',
  '09_Septiembre', '10_Octubre', '11_Noviembre', '12_Diciembre'
]

/** Resuelve una regla proveedor→cuenta solo como propuesta revisable.
 * La cuenta debe existir en el plan contable de la empresa; nunca crea asientos.
 */
async function proponerCuentaProveedor(
  empresaId: string | undefined,
  terceroRuc: string | undefined,
  terceroNombre: string | undefined
): Promise<Pick<ClassifiedFile, 'propuestaCuentaId' | 'propuestaCuentaCodigo' | 'propuestaCuentaNombre' | 'propuestaCuentaEstado'>> {
  if (!empresaId) return { propuestaCuentaEstado: 'sin_empresa' }
  if (typeof window === 'undefined') return { propuestaCuentaEstado: 'sin_regla' }
  let reglas: any[] = []
  try {
    const raw = window.localStorage.getItem('makipartner_archivero_settings_v1')
    const config = raw ? JSON.parse(raw) : null
    reglas = Array.isArray(config?.reglas) ? config.reglas : []
  } catch {
    return { propuestaCuentaEstado: 'sin_regla' }
  }
  const nombre = (terceroNombre || '').trim()
  const ruc = (terceroRuc || '').trim()
  const regla = reglas.find((item) => {
    if (!item || item.activa !== true || typeof item.patron !== 'string' || typeof item.cuentaId !== 'string') return false
    const valor = item.tipoBusqueda === 'ruc' ? ruc : nombre
    if (!valor) return false
    try { return new RegExp(item.patron, 'i').test(valor) } catch { return false }
  })
  if (!regla) return { propuestaCuentaEstado: 'sin_regla' }
  const cuenta = await db.cuentasContables.where('empresaId').equals(String(empresaId))
    .filter((item) => item.codigo === regla.cuentaId || item.id === regla.cuentaId).first()
  if (!cuenta) return { propuestaCuentaEstado: 'cuenta_no_existente' }
  return {
    propuestaCuentaId: String(cuenta.id || cuenta.codigo),
    propuestaCuentaCodigo: cuenta.codigo,
    propuestaCuentaNombre: cuenta.nombre,
    propuestaCuentaEstado: 'propuesta',
  }
}

/** Valida el dígito verificador módulo 11 de la clave de acceso SRI (49 dígitos). */
export function validarClaveAccesoSRI(clave: string | undefined): boolean {
  if (!clave || !/^\\d{49}$/.test(clave)) return false
  let suma = 0
  let peso = 2
  for (let index = 47; index >= 0; index--) {
    suma += Number(clave[index]) * peso
    peso = peso === 7 ? 2 : peso + 1
  }
  const residuo = suma % 11
  const calculado = 11 - residuo
  const digitoVerificador = calculado === 11 ? 0 : calculado === 10 ? 1 : calculado
  return Number(clave[48]) === digitoVerificador
}

/** Extrae campos fiscales estructurados del XML SRI sin ejecutar contenido ni crear registros. */
function extraerDatosComprobanteXml(xmlText: string) {
  const get = (tag: string) => {
    const match = xmlText.match(new RegExp('<(?:[\\w.-]+:)?' + tag + '>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?' + tag + '>', 'i'))
    return match?.[1]?.replace(/<!\[CDATA\[|\]\]>/g, '').trim() || undefined
  }
  const claveAcceso = get('claveAcceso')?.replace(/\s/g, '')
  const estab = get('estab')
  const ptoEmi = get('ptoEmi')
  const secuencial = get('secuencial')
  const codDoc = get('codDoc')
  const ruc = get('ruc')
  const fechaEmision = get('fechaEmision')
  const totalRaw = get('importeTotal')
  const importeTotal = totalRaw && /^\d+(?:[.,]\d{1,2})?$/.test(totalRaw)
    ? Number(totalRaw.replace(',', '.')) : undefined
  const numeroComprobante = estab && ptoEmi && secuencial
    ? [estab, ptoEmi, secuencial].join('-') : undefined
  const tipoComprobante = codDoc === '01' ? 'factura' : codDoc === '07' ? 'retencion' : undefined
  // La clave de acceso es el identificador fiscal preferido. El fallback exige
  // emisor + tipo + establecimiento + punto de emisión + secuencial completos.
  const identidadFiscal = claveAcceso && /^\d{49}$/.test(claveAcceso)
    ? 'SRI:' + claveAcceso
    : ruc && codDoc && numeroComprobante
      ? ['SRI', ruc, codDoc, numeroComprobante].join(':') : undefined
  return { claveAcceso, numeroComprobante, fechaEmision, importeTotal, tipoComprobante, identidadFiscal }
}

/** Compara y registra identidades fiscales contra escaneos anteriores.
 * Conserva un registro canónico por identidad; nunca borra ni mueve duplicados.
 */
/** Actualiza la ruta del registro canónico después de mover el mismo documento.
 * Evita que un nuevo escaneo confunda el archivo reorganizado con un duplicado.
 */
async function actualizarRutaDocumentoFiscal(
  identidadFiscal: string | undefined,
  rutaAnterior: string,
  rutaNueva: string
): Promise<void> {
  if (!identidadFiscal || !rutaNueva) return
  const bytes = new TextEncoder().encode(identidadFiscal)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const identidadFiscalHash = Array.from(new Uint8Array(digest))
    .map((value) => value.toString(16).padStart(2, '0')).join('')
  const anteriorNormalizada = rutaAnterior.replace(/\\/g, '/')
  const nuevaNormalizada = rutaNueva.replace(/\\/g, '/')

  await db.transaction('rw', db.archiveroDocumentos, async () => {
    const registros = await db.archiveroDocumentos
      .where('identidadFiscalHash').equals(identidadFiscalHash).toArray()
    const registro = registros.find(item => item.rutaArchivo.replace(/\\/g, '/') === anteriorNormalizada)
    if (registro?.id !== undefined) {
      await db.archiveroDocumentos.update(registro.id, { rutaArchivo: nuevaNormalizada })
    }
  })
}

async function marcarDuplicadosPersistentes(archivos: ClassifiedFile[], aprobaciones: string[] = []) {
  for (const archivo of archivos) {
    if (!archivo.identidadFiscal) continue
    const bytes = new TextEncoder().encode(archivo.identidadFiscal)
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    const identidadFiscalHash = Array.from(new Uint8Array(digest))
      .map((value) => value.toString(16).padStart(2, '0')).join('')
    await db.transaction('rw', db.archiveroDocumentos, async () => {
      const anteriores = await db.archiveroDocumentos
        .where('identidadFiscalHash').equals(identidadFiscalHash).toArray()
      const rutaActual = archivo.fullPath.replace(/\\/g, '/')
      const mismoArchivo = anteriores.find((item) => item.rutaArchivo.replace(/\\/g, '/') === rutaActual)
      if (mismoArchivo) {
        if (archivo.revisionAprobada || aprobaciones.includes(archivo.fullPath)) {
          archivo.revisionAprobada = true
          await db.archiveroDocumentos.update(mismoArchivo.id!, {
            revisionAprobada: true,
            revisionAprobadaEn: new Date().toISOString(),
          })
        } else if (mismoArchivo.revisionAprobada) {
          archivo.revisionAprobada = true
        }
        return
      }
      const anterior = anteriores[0]
      if (anterior) {
        archivo.duplicado = true
        archivo.duplicadoDe = anterior.nombreArchivo
        const aviso = 'Documento fiscal ya registrado en un escaneo anterior.'
        archivo.error = archivo.error ? archivo.error + ' ' + aviso : aviso
        return
      }
      await db.archiveroDocumentos.add({
        identidadFiscalHash,
        empresaId: archivo.empresaId,
        nombreArchivo: archivo.name,
        rutaArchivo: rutaActual,
        fechaRegistro: new Date().toISOString(),
        revisionAprobada: archivo.revisionAprobada || aprobaciones.includes(archivo.fullPath),
        revisionAprobadaEn: archivo.revisionAprobada || aprobaciones.includes(archivo.fullPath) ? new Date().toISOString() : undefined,
      })
    })
  }
}

function marcarDuplicadosDelEscaneo(archivos: ClassifiedFile[]) {
  const vistos = new Map<string, string>()
  for (const archivo of archivos) {
    if (!archivo.identidadFiscal) continue
    const anterior = vistos.get(archivo.identidadFiscal)
    if (anterior) {
      archivo.duplicado = true
      archivo.duplicadoDe = anterior
      archivo.error = archivo.error
        ? archivo.error + ' Coincidencia fiscal duplicada dentro del escaneo.'
        : 'Coincidencia fiscal duplicada dentro del escaneo.'
    } else {
      vistos.set(archivo.identidadFiscal, archivo.name)
    }
  }
}

/** Extrae RUC/NIT/RFC del texto XML sin parsear el DOM (rápido) */
function extractRucFromXmlText(xmlText: string): { ruc: string; nombre: string; esVenta: boolean; receptorRuc?: string; receptorNombre?: string } | null {
  // Detectar formato SRI Ecuador
  const rucMatch = xmlText.match(/<ruc>([\d]{13})<\/ruc>/)
  const razonMatch = xmlText.match(/<razonSocial>([^<]+)<\/razonSocial>/)
  if (rucMatch) {
    const receptorRucMatch = xmlText.match(/<identificacionComprador>(\d{10,13})<\/identificacionComprador>/i)
    const receptorNombreMatch = xmlText.match(/<razonSocialComprador>([^<]+)<\/razonSocialComprador>/i)
    return {
      ruc: rucMatch[1],
      nombre: razonMatch ? razonMatch[1].trim() : `Empresa ${rucMatch[1]}`,
      esVenta: true,
      receptorRuc: receptorRucMatch?.[1],
      receptorNombre: receptorNombreMatch?.[1]?.trim(),
    }
  }

  // Detectar formato CFDI México
  const rfcMatch = xmlText.match(/\bRfc="([A-Z]{3,4}\d{6}[A-Z\d]{3})"/i)
  const nombreMexMatch = xmlText.match(/Nombre="([^"]+)"/i)
  if (rfcMatch) {
    return {
      ruc: rfcMatch[1],
      nombre: nombreMexMatch ? nombreMexMatch[1] : `Empresa ${rfcMatch[1]}`,
      esVenta: xmlText.includes('<cfdi:Emisor')
    }
  }

  // Detectar formato UBL (Colombia / Perú)
  const nitMatch = xmlText.match(/<cbc:ID>(\d{9,13})<\/cbc:ID>/)
  const nitNombre = xmlText.match(/<cac:PartyName>[\s\S]*?<cbc:Name>([^<]+)<\/cbc:Name>/i)
  if (nitMatch) {
    return {
      ruc: nitMatch[1],
      nombre: nitNombre ? nitNombre[1].trim() : `Empresa ${nitMatch[1]}`,
      esVenta: true
    }
  }

  return null
}

/** Determina el tipo de XML por su contenido */
function classifyXmlContent(xmlText: string): FileClassification {
  const upper = xmlText.substring(0, 6000).toUpperCase()
  // Retenciones antes que "COMPROBANTE": los XML SRI incluyen esa palabra en ambos tipos.
  if (upper.includes('RETENCION') || upper.includes('RETENCIÓN') || upper.includes('RETENTION') || /<codDoc>\s*07\s*<\/codDoc>/i.test(xmlText)) return 'xml_retencion'
  if (upper.includes('NOMINA') || upper.includes('NÓMINA') || upper.includes('PAYROLL') || upper.includes('RDEP')) return 'xml_nomina'
  if (upper.includes('FACTURA') || upper.includes('INVOICE') || /<codDoc>\s*01\s*<\/codDoc>/i.test(xmlText)) return 'xml_factura'
  return 'desconocido' // No asumir que un XML desconocido es una factura
}

/** Determina el tipo de archivo por nombre y extensión */
function classifyByName(file: ScannedFile): FileClassification {
  const n = file.name.toLowerCase()

  if (file.ext === '.pdf') {
    if (n.includes('contrato') || n.includes('contract')) return 'pdf_contrato'
    if (n.includes('factura') || n.includes('gasto') || n.includes('compra') || n.includes('ticket') || n.includes('ride')) return 'pdf_factura'
    return 'desconocido'
  }
  if (file.ext === '.xlsx' || file.ext === '.xls') {
    if (n.includes('banco') || n.includes('estado') || n.includes('cuenta') || n.includes('bank')) return 'excel_banco'
    if (n.includes('mayor') || n.includes('contable') || n.includes('balance') || n.includes('diario')) return 'excel_contabilidad'
    return 'desconocido'
  }
  if (file.ext === '.csv') return 'csv_datos'

  return 'desconocido'
}

/** Construye la ruta destino organizada */
function buildDestPath(
  rootFolder: string,
  empresaNombre: string,
  anio: string,
  mes: string,
  subCategoria: string,
  fileName: string
): { dir: string; name: string } {
  // Sanitizar nombre de empresa para usar en ruta de carpeta
  const safeName = empresaNombre
    .replace(/[<>:"/\\|?*]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .substring(0, 50)

  // Ordenar alfabéticamente dentro de la carpeta (el nombre mismo hace el orden)
  const dir = `${rootFolder}/${safeName}/${anio}/${mes}/${subCategoria}`
  return { dir, name: fileName }
}

/** Determina la subcategoría de la carpeta destino */
function getSubCategoria(classification: FileClassification, esVenta?: boolean): string {
  switch (classification) {
    case 'xml_factura':   return esVenta ? 'Facturas_Emitidas' : 'Facturas_Recibidas'
    case 'xml_nomina':    return 'Nomina'
    case 'xml_retencion': return 'Retenciones'
    case 'pdf_factura':   return 'PDFs_Facturas'
    case 'pdf_contrato':  return 'Contratos'
    case 'excel_banco':   return 'Estados_de_Cuenta'
    case 'excel_contabilidad': return 'Contabilidad'
    case 'csv_datos':     return 'Datos_CSV'
    default:              return '_Sin_Clasificar'
  }
}

// ─── Motor Principal ──────────────────────────────────────────────────────────

export interface OrganizerResult {
  archivos: ClassifiedFile[]
  empresasCatalog: Map<string, { nombre: string; id: string }>
  totalArchivos: number
  archivosMovidos: number
  asientosGenerados: number
  empresasCreadas: number
  errores: string[]
}

export async function ejecutarOrganizadorMagico(
  rootFolder: string,
  moverArchivos: boolean,
  onProgress: (p: OrganizerProgress) => void,
  aprobaciones: string[] = []
): Promise<OrganizerResult> {

  const isElectron = typeof window !== 'undefined' && (window as any).makiElectron?.organizer
  const ipc = isElectron ? (window as any).makiElectron.organizer : null

  const errores: string[] = []
  const empresasCatalog = new Map<string, { nombre: string; id: string }>()
  let asientosGenerados = 0
  let archivosMovidos = 0

  // ── FASE 1: ESCANEO ─────────────────────────────────────────────────────────
  onProgress({ fase: 'escaneando', total: 0, procesado: 0, actual: 'Escaneando carpeta...', empresasCreadas: [], asientosGenerados: 0, archivosMovidos: 0, errores: [] })

  let rawFiles: ScannedFile[] = []
  if (ipc) {
    rawFiles = (await ipc.scanDirectory(rootFolder)) || []
  }

  const total = rawFiles.length
  onProgress({ fase: 'clasificando', total, procesado: 0, actual: `Se encontraron ${total} documentos. Clasificando...`, empresasCreadas: [], asientosGenerados: 0, archivosMovidos: 0, errores: [] })

  // ── FASE 2 & 3: CLASIFICACIÓN Y REGISTRO (paralelo por lotes) ───────────────
  const classified: ClassifiedFile[] = []
  const BATCH_SIZE = 20 // Procesar 20 archivos a la vez para no bloquear la UI

  for (let i = 0; i < rawFiles.length; i += BATCH_SIZE) {
    const batch = rawFiles.slice(i, i + BATCH_SIZE)
    const batchPromises = batch.map(async (file): Promise<ClassifiedFile> => {
      const cf: ClassifiedFile = { ...file, classification: 'desconocido' }

      try {
        if (file.ext === '.xml') {
          // Limitar la lectura para evitar cargar XML excesivos en memoria.
          if (file.size > 30 * 1024 * 1024) {
            cf.error = 'XML superior a 30 MB: requiere revisión manual.'
            return cf
          }
          // Leer el XML via Electron IPC
          const xmlText: string | null = ipc ? await ipc.readFileText(file.fullPath) : null
          if (!xmlText) { cf.error = 'No se pudo leer el archivo'; return cf }

          cf.classification = classifyXmlContent(xmlText)
          const extracted = extractRucFromXmlText(xmlText)
          const datosComprobante = extraerDatosComprobanteXml(xmlText)
          Object.assign(cf, datosComprobante)
          cf.confianzaExtraccion = { ruc: datosComprobante.identidadFiscal ? 1 : 0, numero: datosComprobante.numeroComprobante ? 1 : 0.7, fecha: datosComprobante.fechaEmision ? 0.95 : 0, total: typeof datosComprobante.importeTotal === 'number' ? 0.95 : 0 }
          cf.requiereRevision = !datosComprobante.claveAcceso || !datosComprobante.numeroComprobante || !datosComprobante.fechaEmision || typeof datosComprobante.importeTotal !== 'number'
          if (datosComprobante.tipoComprobante === 'retencion') cf.classification = 'xml_retencion'
          else if (datosComprobante.tipoComprobante === 'factura') cf.classification = 'xml_factura'

          if (extracted) {
            // El RUC del emisor no siempre identifica a nuestro cliente:
            // en compras el cliente es el receptor. Asociar solo si existe una
            // coincidencia única con el catálogo local del despacho.
            const emisorExistente = await db.empresas.where('ruc').equals(extracted.ruc).first()
            const receptorExistente = extracted.receptorRuc
              ? await db.empresas.where('ruc').equals(extracted.receptorRuc).first()
              : null
            if (emisorExistente && receptorExistente && String(emisorExistente.id) !== String(receptorExistente.id)) {
              cf.empresaNombre = '_Sin_Empresa'
              cf.error = 'Emisor y receptor coinciden con empresas del despacho; asignación manual requerida.'
            } else {
              const empresa = emisorExistente || receptorExistente
              if (empresa) {
                const rucEmpresa = emisorExistente ? extracted.ruc : extracted.receptorRuc!
                cf.empresaRuc = rucEmpresa
                cf.empresaNombre = empresa.nombre
                cf.empresaId = String(empresa.id ?? '')
                cf.esVenta = !!emisorExistente
                empresasCatalog.set(rucEmpresa, { nombre: empresa.nombre, id: cf.empresaId })
              } else {
                cf.empresaNombre = '_Sin_Empresa'
                cf.error = 'No se encontró coincidencia de emisor o receptor con las empresas registradas.'
              }
            }

            // Proponer cuenta del proveedor únicamente si existe en el plan de la empresa.
            // En compras el proveedor suele ser el emisor; en ventas no se propone cuenta de gasto.
            if (!cf.esVenta) {
              Object.assign(cf, await proponerCuentaProveedor(cf.empresaId, extracted.ruc, extracted.nombre))
            }

            // Extraer año y mes de la fecha de la factura
            const fechaMatch = xmlText.match(/(\d{2}\/\d{2}\/\d{4})|(\d{4}-\d{2}-\d{2})/)
            if (fechaMatch) {
              const f = fechaMatch[0]
              if (f.includes('-')) {
                cf.anio = f.substring(0, 4)
                cf.mes = MESES[parseInt(f.substring(5, 7)) - 1] || '01_Enero'
              } else {
                const parts = f.split('/')
                cf.anio = parts[2]
                cf.mes = MESES[parseInt(parts[1]) - 1] || '01_Enero'
              }
            } else {
              cf.anio = new Date().getFullYear().toString()
              cf.mes = MESES[new Date().getMonth()]
            }


          }
        } else {
          // Leer PDF y hojas de cálculo localmente para clasificarlos por contenido.
          // Los archivos grandes se mantienen en clasificación preliminar por nombre
          // para evitar cargar documentos excesivos en memoria.
          let analysisText = ''
          if (ipc && file.size > 0 && file.size <= 30 * 1024 * 1024) {
            const buffer = await ipc.readFileBuffer(file.fullPath)
            if (buffer) {
              const mime = file.ext === '.pdf' ? 'application/pdf' : 'application/octet-stream'
              const inputFile = new File([buffer], file.name, { type: mime })
              const analysis = await clasificarDocumento(inputFile)
              analysisText = analysis.textoExtraido || ''

              if (analysis.tipo === 'banco') cf.classification = 'excel_banco'
              else if (analysis.tipo === 'financiero') cf.classification = 'excel_contabilidad'
              else if (analysis.tipo === 'contrato') cf.classification = 'pdf_contrato'
              else if (
                analysis.tipo === 'factura' &&
                (analysis.estado !== 'advertencia' || /factura|gasto|compra|ticket|recibo|ride/i.test(file.name))
              ) cf.classification = 'pdf_factura'
              else cf.classification = classifyByName(file)
            } else {
              cf.classification = classifyByName(file)
              cf.error = 'No se pudo leer el archivo para analizar su contenido.'
            }
          } else {
            cf.classification = classifyByName(file)
            if (file.size > 30 * 1024 * 1024) cf.error = 'Archivo superior a 30 MB: requiere revisión manual.'
          }

          const rucMatch = analysisText.match(/(?:R\.?U\.?C\.?\s*[:#]?\s*)?\b(\d{13})\b/i)
          const nombreMatch = analysisText.match(/(?:RAZ[OÓ]N\s+SOCIAL|NOMBRE\s+COMERCIAL|EMISOR)\s*[:#]?\s*([^\r\n]{3,100})/i)
          // Extracción preliminar desde OCR/PDF: confianza moderada y revisión obligatoria.
          if (cf.classification === 'pdf_factura') {
            const numeroMatch = analysisText.match(/(?:NO\.?\s*(?:DE\s*)?(?:FACTURA|COMPROBANTE)?|FACTURA\s*N[ÚU]MERO)\s*[:#-]?\s*(\d{3}-\d{3}-\d{6,9})/i)
              || analysisText.match(/\b(\d{3}-\d{3}-\d{6,9})\b/)
            const fechaPdf = analysisText.match(/(?:FECHA(?:\s+DE\s+EMISI[ÓO]N)?\s*[:#]?\s*)(\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{4}-\d{2}-\d{2})/i)
            const totalPdf = analysisText.match(/(?:TOTAL(?:\s+A\s+PAGAR)?|VALOR\s+TOTAL)\s*[:$]*\s*(?:USD\s*)?([0-9]{1,3}(?:[.,][0-9]{3})*(?:[.,][0-9]{2})|[0-9]+[.,][0-9]{2})/i)
            const numero = numeroMatch?.[1]?.trim()
            const fecha = fechaPdf?.[1]?.trim()
            const totalRaw = totalPdf?.[1]?.trim()
            const totalNormalizado = totalRaw ? (totalRaw.includes(',') && totalRaw.includes('.')
              ? (totalRaw.lastIndexOf(',') > totalRaw.lastIndexOf('.') ? totalRaw.replace(/\./g, '').replace(',', '.') : totalRaw.replace(/,/g, ''))
              : totalRaw.replace(',', '.')) : ''
            const total = totalNormalizado && Number.isFinite(Number(totalNormalizado)) ? Number(totalNormalizado) : undefined
            cf.numeroComprobante = numero
            cf.fechaEmision = fecha
            cf.importeTotal = total
            cf.confianzaExtraccion = { ruc: rucMatch ? 0.85 : 0, numero: numero ? 0.75 : 0, fecha: fecha ? 0.7 : 0, total: typeof total === 'number' ? 0.65 : 0 }
            cf.requiereRevision = true
            if (rucMatch && numero) cf.identidadFiscal = ['PDF', rucMatch[1], numero.replace(/\D/g, '')].join(':')
          }
          if (rucMatch) {
            cf.empresaRuc = rucMatch[1]
            cf.empresaNombre = nombreMatch?.[1]?.trim() || `Empresa ${rucMatch[1]}`
            const existing = await db.empresas.where('ruc').equals(cf.empresaRuc).first()
            if (existing) {
              cf.empresaId = String(existing.id ?? '')
              cf.empresaNombre = existing.nombre
              empresasCatalog.set(cf.empresaRuc, { nombre: existing.nombre, id: cf.empresaId })
            } else {
              empresasCatalog.set(cf.empresaRuc, { nombre: cf.empresaNombre, id: '' })
            }
          } else {
            cf.empresaNombre = '_Sin_Empresa'
          }

          const fechaMatch = analysisText.match(/(\d{2}\/\d{2}\/\d{4})|(\d{4}-\d{2}-\d{2})/)
          if (fechaMatch) {
            const fecha = fechaMatch[0]
            const mesNumero = fecha.includes('-') ? Number(fecha.slice(5, 7)) : Number(fecha.split('/')[1])
            cf.anio = fecha.includes('-') ? fecha.slice(0, 4) : fecha.split('/')[2]
            cf.mes = MESES[mesNumero - 1] || MESES[new Date().getMonth()]
          } else {
            cf.anio = new Date().getFullYear().toString()
            cf.mes = MESES[new Date().getMonth()]
          }
        }
      } catch (e: any) {
        cf.error = e?.message || 'Error desconocido'
        errores.push(`${file.name}: ${cf.error}`)
      }

      return cf
    })

    const batchResults = await Promise.all(batchPromises)
    classified.push(...batchResults)

    const empresasCreadas = Array.from(new Set(
      classified.filter(c => c.empresaNombre && c.empresaNombre !== '_Sin_Empresa').map(c => c.empresaNombre!)
    ))

    onProgress({
      fase: 'clasificando',
      total,
      procesado: classified.length,
      actual: `Clasificando: ${batch[0]?.name || ''}`,
      empresasCreadas,
      asientosGenerados,
      archivosMovidos,
      errores
    })
  }

  // Cotejo conservador: mismo despacho/empresa + mismo número de documento.
  // Como el asiento histórico no almacena RUC del proveedor, solo se informa
  // como candidato para revisión; nunca se declara duplicado contable automático.
  for (const archivo of classified) {
    if (!archivo.empresaId || !archivo.numeroComprobante) continue
    const numeroNormalizado = archivo.numeroComprobante.replace(/\D/g, '')
    const asientos = await db.asientosContables.where('empresaId').equals(archivo.empresaId)
      .filter((asiento) => (asiento.documentoRef || '').replace(/\D/g, '') === numeroNormalizado)
      .toArray()
    if (asientos.length) archivo.asientosCoincidentesPendientes = asientos.map(asiento => String(asiento.id || 'sin-id'))
    if (aprobaciones.includes(archivo.fullPath)) archivo.revisionAprobada = true
  }

  // Preparar destinos propuestos sin tocar el sistema de archivos.
  for (const archivo of classified) {
    const empresaNombre = archivo.empresaNombre || '_Sin_Empresa'
    const anio = archivo.anio || new Date().getFullYear().toString()
    const mes = archivo.mes || MESES[new Date().getMonth()]
    const subCat = getSubCategoria(archivo.classification, archivo.esVenta)
    const { dir, name } = buildDestPath(rootFolder, empresaNombre, anio, mes, subCat, archivo.name)
    archivo.destinoPropuesto = `${dir}/${name}`
  }

  // Detectar duplicados con identidad fiscal exacta dentro del lote escaneado.
  // No elimina, fusiona ni mueve documentos por esta marca.
  marcarDuplicadosDelEscaneo(classified)
  await marcarDuplicadosPersistentes(classified, aprobaciones)

  // ── FASE 4: REORGANIZACIÓN FÍSICA DE ARCHIVOS ────────────────────────────────
  if (moverArchivos && ipc) {
    onProgress({ fase: 'reorganizando', total, procesado: 0, actual: 'Reorganizando archivos en el disco...', empresasCreadas: Array.from(empresasCatalog.keys()), asientosGenerados, archivosMovidos: 0, errores })

    for (let i = 0; i < classified.length; i++) {
      const cf = classified[i]
      if (cf.error || cf.duplicado || (cf.requiereRevision && !cf.revisionAprobada) || !cf.destinoPropuesto) continue // Solo mover elementos sin alertas y con destino propuesto

      const empresaNombre = cf.empresaNombre || '_Sin_Empresa'
      const anio = cf.anio || new Date().getFullYear().toString()
      const mes = cf.mes || MESES[new Date().getMonth()]
      const subCat = getSubCategoria(cf.classification, cf.esVenta)
      const { dir, name } = buildDestPath(rootFolder, empresaNombre, anio, mes, subCat, cf.name)

      // Solo mover si el destino es diferente al origen
      const destFullPath = `${dir}/${name}`
      if (cf.fullPath.replace(/\\/g, '/') === destFullPath.replace(/\\/g, '/')) {
        cf.movido = false // Ya está en su lugar
        continue
      }

      const result = await ipc.moveFile(cf.fullPath, dir, name)
      if (result?.ok) {
        cf.movido = true
        cf.destino = result.destPath
        archivosMovidos++
        // Mantener el índice fiscal sincronizado con la nueva ruta física.
        try {
          await actualizarRutaDocumentoFiscal(cf.identidadFiscal, cf.fullPath, result.destPath || destFullPath)
        } catch (indexError: any) {
          const aviso = `Archivo movido, pero no se pudo actualizar su índice fiscal: ${indexError?.message || 'error desconocido'}`
          cf.error = aviso
          errores.push(`${cf.name}: ${aviso}`)
        }
      } else {
        cf.error = result?.error || 'Error al mover'
        errores.push(`No se pudo mover ${cf.name}: ${cf.error}`)
      }

      if (i % 10 === 0) {
        onProgress({
          fase: 'reorganizando',
          total,
          procesado: i,
          actual: `Moviendo: ${cf.name}`,
          empresasCreadas: Array.from(new Set(classified.map(c => c.empresaNombre || ''))).filter(Boolean),
          asientosGenerados,
          archivosMovidos,
          errores
        })
        // Yield a la UI cada 10 archivos
        await new Promise(r => setTimeout(r, 0))
      }
    }
  }

  // ── FASE 5: COMPLETADO ───────────────────────────────────────────────────────
  const empresasCreadas = Array.from(new Set(classified.map(c => c.empresaNombre || ''))).filter(e => e && e !== '_Sin_Empresa')
  onProgress({
    fase: 'completado',
    total,
    procesado: total,
    actual: '¡Organización completada exitosamente!',
    empresasCreadas,
    asientosGenerados,
    archivosMovidos,
    errores
  })

  return {
    archivos: classified,
    empresasCatalog,
    totalArchivos: total,
    archivosMovidos,
    asientosGenerados,
    empresasCreadas: empresasCatalog.size,
    errores
  }
}
