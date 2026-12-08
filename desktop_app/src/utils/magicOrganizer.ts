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
import { generarAsientoDesdeFacturaXML } from './accountingEngine'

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
  error?: string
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

/** Extrae RUC/NIT/RFC del texto XML sin parsear el DOM (rápido) */
function extractRucFromXmlText(xmlText: string): { ruc: string; nombre: string; esVenta: boolean } | null {
  // Detectar formato SRI Ecuador
  const rucMatch = xmlText.match(/<ruc>([\d]{13})<\/ruc>/)
  const razonMatch = xmlText.match(/<razonSocial>([^<]+)<\/razonSocial>/)
  if (rucMatch) {
    return {
      ruc: rucMatch[1],
      nombre: razonMatch ? razonMatch[1].trim() : `Empresa ${rucMatch[1]}`,
      esVenta: true // Si el RUC principal es del emisor, es venta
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
  const upper = xmlText.substring(0, 2000).toUpperCase()
  if (upper.includes('FACTURA') || upper.includes('INVOICE') || upper.includes('COMPROBANTE')) return 'xml_factura'
  if (upper.includes('NOMINA') || upper.includes('PAYROLL') || upper.includes('RDEP')) return 'xml_nomina'
  if (upper.includes('RETENCION') || upper.includes('RETENTION')) return 'xml_retencion'
  return 'xml_factura' // Default para XMLs desconocidos
}

/** Determina el tipo de archivo por nombre y extensión */
function classifyByName(file: ScannedFile): FileClassification {
  const n = file.name.toLowerCase()

  if (file.ext === '.pdf') {
    if (n.includes('contrato') || n.includes('contract')) return 'pdf_contrato'
    return 'pdf_factura'
  }
  if (file.ext === '.xlsx' || file.ext === '.xls') {
    if (n.includes('banco') || n.includes('estado') || n.includes('cuenta') || n.includes('bank')) return 'excel_banco'
    return 'excel_contabilidad'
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
  onProgress: (p: OrganizerProgress) => void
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
          // Leer el XML via Electron IPC
          const xmlText: string | null = ipc ? await ipc.readFileText(file.fullPath) : null
          if (!xmlText) { cf.error = 'No se pudo leer el archivo'; return cf }

          cf.classification = classifyXmlContent(xmlText)
          const extracted = extractRucFromXmlText(xmlText)

          if (extracted) {
            cf.empresaRuc = extracted.ruc
            cf.empresaNombre = extracted.nombre
            cf.esVenta = extracted.esVenta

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

            // ── FASE 3: REGISTRO EN DB ──────────────────────────────────────
            // Verificar si la empresa ya existe en el catálogo local
            if (!empresasCatalog.has(extracted.ruc)) {
              // Buscar en IndexedDB
              let existing = await db.empresas.where('ruc').equals(extracted.ruc).first()

              if (!existing) {
                // CREAR LA EMPRESA AUTOMÁTICAMENTE
                const newId = await db.empresas.add({
                  nombre: extracted.nombre,
                  ruc: extracted.ruc,
                  tipo: 'Sociedad',
                  sector: 'General',
                  categoriaNegocio: 'Comercial',
                  responsable: 'Auto-registrado',
                  email: '',
                  telefono: '',
                  ciudad: '',
                  fechaInicio: cf.anio || new Date().getFullYear().toString(),
                  estado: 'Al día',
                  salud: 50,
                  pendientes: 0,
                  completados: 0,
                  ultimaActividad: new Date().toISOString(),
                  regimen: 'Régimen General',
                  obligadoContabilidad: true
                })
                empresasCatalog.set(extracted.ruc, { nombre: extracted.nombre, id: newId.toString() })
                cf.empresaId = newId.toString()
              } else {
                empresasCatalog.set(extracted.ruc, { nombre: existing.nombre, id: existing.id!.toString() })
                cf.empresaId = existing.id!.toString()
                cf.empresaNombre = existing.nombre // Usar nombre canónico de la DB
              }
            } else {
              const cat = empresasCatalog.get(extracted.ruc)!
              cf.empresaId = cat.id
              cf.empresaNombre = cat.nombre
            }

            // Generar asiento contable si es una factura XML
            if (cf.classification === 'xml_factura' && cf.empresaId) {
              try {
                // Parsear XML completo para el accountingEngine
                const parser = new DOMParser()
                const xmlDoc = parser.parseFromString(xmlText, 'text/xml')
                const getTag = (tag: string) => xmlDoc.getElementsByTagName(tag)[0]?.textContent?.trim() || ''
                const getTagAny = (tags: string[]) => tags.map(t => getTag(t)).find(v => v !== '') || ''

                const subtotal = parseFloat(getTagAny(['totalSinImpuestos', 'SubTotal', 'LineExtensionAmount'])) || 0
                const total = parseFloat(getTagAny(['importeTotal', 'Total', 'PayableAmount'])) || 0
                const impuestos = total - subtotal

                await generarAsientoDesdeFacturaXML(cf.empresaId, extracted.ruc, {
                  origen: 'sri_ecuador',
                  emisorNombre: extracted.nombre,
                  emisorRuc: extracted.ruc,
                  receptorNombre: '',
                  receptorRuc: '',
                  numeroDoc: file.name.replace('.xml', ''),
                  fechaEmision: `${cf.anio}-${(MESES.indexOf(cf.mes || '') + 1).toString().padStart(2, '0')}-01`,
                  subtotal,
                  totalImpuestos: impuestos > 0 ? impuestos : 0,
                  total: total || subtotal,
                  moneda: 'USD',
                  items: [],
                  rawXml: xmlText.substring(0, 200)
                })
                asientosGenerados++
              } catch { /* Asiento falla silenciosamente, el archivo igual se organiza */ }
            }
          }
        } else {
          // Clasificar por nombre para PDFs, Excel, CSV
          cf.classification = classifyByName(file)
          cf.empresaNombre = '_Sin_Empresa'
          cf.anio = new Date().getFullYear().toString()
          cf.mes = MESES[new Date().getMonth()]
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

  // ── FASE 4: REORGANIZACIÓN FÍSICA DE ARCHIVOS ────────────────────────────────
  if (moverArchivos && ipc) {
    onProgress({ fase: 'reorganizando', total, procesado: 0, actual: 'Reorganizando archivos en el disco...', empresasCreadas: Array.from(empresasCatalog.keys()), asientosGenerados, archivosMovidos: 0, errores })

    for (let i = 0; i < classified.length; i++) {
      const cf = classified[i]
      if (cf.error) continue // Saltar archivos con error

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
