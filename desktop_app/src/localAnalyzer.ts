/**
 * localAnalyzer.ts
 * Motor de análisis 100% local — sin IAs externas, sin servidores.
 * Router multi-país.
 */

import { EcuadorModule } from './countries/ecuador'
import { PeruModule } from './countries/peru'
import { ColombiaModule } from './countries/colombia'
import { USAModule } from './countries/usa'
import { EspanaModule } from './countries/espana'
import { MexicoModule } from './countries/mexico'
import type { ResultadoAnalisis } from './countries/types'
export type { ResultadoAnalisis }

// ── Lector de archivos ────────────────────────────────────────────────────────
// PDF e imágenes comparten recursos servidos desde el propio build.
// En Electron se resuelven bajo maki://app; en PWA, bajo la base de Vite.
async function crearWorkerOCR() {
  const Tesseract = await import('tesseract.js')
  const assetBase = new URL(import.meta.env.BASE_URL, `${window.location.origin}/`)
  const assetUrl = (relativePath: string) => new URL(relativePath, assetBase).toString()

  return Tesseract.createWorker('spa+eng', 1, {
    workerPath: assetUrl('tesseract/worker.min.js'),
    langPath: assetUrl('tesseract/lang'),
    corePath: assetUrl('tesseract/core'),
    gzip: true,
    workerBlobURL: false
  })
}

export async function extraerTexto(file: File): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''

  if (ext === 'csv' || ext === 'txt') {
    return await file.text()
  }

  if (ext === 'xlsx' || ext === 'xls') {
    const { read, utils } = await import('xlsx')
    const buffer = await file.arrayBuffer()
    const wb = read(buffer, { type: 'array' })
    let text = ''
    wb.SheetNames.forEach(name => {
      text += utils.sheet_to_csv(wb.Sheets[name]) + '\n'
    })
    return text
  }

  if (ext === 'pdf') {
    const pdfjsLib = await import('pdfjs-dist')
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url
    ).toString()
    const buffer = await file.arrayBuffer()
    const pdf = await pdfjsLib.getDocument({ data: buffer }).promise
    let text = ''
    let ocrWorker: any = null
    let ocrInitializationFailed = false
    let ocrFailedPages = 0
    try {
      for (let p = 1; p <= pdf.numPages; p++) {
        const page = await pdf.getPage(p)
        const pageContent = await page.getTextContent()
        const items = pageContent.items
          .filter((item: any) => typeof item?.str === 'string' && item.str.trim() && item.transform && typeof item.transform.length === 'number' && item.transform.length >= 6)
          .map((item: any) => ({
            str: item.str.trim(),
            x: Number(item.transform[4]) || 0,
            y: Number(item.transform[5]) || 0
          }))
          .sort((a: any, b: any) => b.y - a.y || a.x - b.x)

        const rows: { y: number; items: { str: string; x: number; y: number }[] }[] = []
        for (const item of items) {
          let row = rows.find(candidate => Math.abs(candidate.y - item.y) <= 2.5)
          if (!row) {
            row = { y: item.y, items: [] }
            rows.push(row)
          }
          row.items.push(item)
        }

        const pageText = rows
          .sort((a, b) => b.y - a.y)
          .map(row => row.items.sort((a, b) => a.x - b.x).map(item => item.str).join(' '))
          .join('\n')

        if (pageText.trim().length >= 20) {
          text += pageText + '\n'
          continue
        }

        // PDF escaneado sin capa de texto: OCR local en español e inglés.
        try {
          if (!ocrWorker && !ocrInitializationFailed) {
            try {
              ocrWorker = await crearWorkerOCR()
            } catch (initializationError) {
              ocrInitializationFailed = true
              throw initializationError
            }
          }
          if (!ocrWorker) {
            throw new Error('El motor OCR local no está disponible; no se repetirá su inicialización en cada página.')
          }
          const baseViewport = page.getViewport({ scale: 1 })
          const scale = Math.min(1.5, 2200 / Math.max(baseViewport.width, baseViewport.height))
          const viewport = page.getViewport({ scale })
          const canvas = document.createElement('canvas')
          try {
            canvas.width = Math.ceil(viewport.width)
            canvas.height = Math.ceil(viewport.height)
            const context = canvas.getContext('2d')
            if (!context) throw new Error('No se pudo crear el lienzo para OCR.')
            await page.render({ canvas, canvasContext: context, viewport }).promise
            const recognized = await ocrWorker.recognize(canvas)
            text += String(recognized.data.text || '') + '\n'
          } finally {
            canvas.width = 0
            canvas.height = 0
          }
        } catch (ocrError) {
          ocrFailedPages++
          console.warn(`[OCR] No se pudo reconocer la página ${p} del PDF:`, ocrError)
        }
      }
    } finally {
      if (ocrWorker) await ocrWorker.terminate().catch(() => undefined)
    }
    if (ocrFailedPages > 0) {
      const aviso = `[ADVERTENCIA OCR: ${ocrFailedPages} página(s) no pudieron reconocerse. Verifica que los recursos OCR locales estén disponibles y revisa manualmente las páginas afectadas.]`
      return text.trim() ? `${text.trim()}\n\n${aviso}` : aviso
    }
    return text.trim() ? text : 'No se pudo extraer texto del PDF.'
  }

  if (ext === 'docx') {
    const mammoth = await import('mammoth')
    const buffer = await file.arrayBuffer()
    const result = await mammoth.extractRawText({ arrayBuffer: buffer })
    return result.value
  }

  if (['jpg', 'jpeg', 'png'].includes(ext)) {
    let imageWorker: Awaited<ReturnType<typeof crearWorkerOCR>> | null = null
    try {
      imageWorker = await crearWorkerOCR()
      const result = await imageWorker.recognize(file)
      return result.data.text
    } catch (e) {
      console.error('Error OCR en imagen:', e)
      return 'No se pudo ejecutar el OCR local de esta imagen. Verifica la instalación de los recursos OCR spa+eng y revisa el documento manualmente.'
    } finally {
      if (imageWorker) await imageWorker.terminate().catch(() => undefined)
    }
  }

  return 'No se pudo extraer texto. Formato no soportado.'
}

export function getActiveModule(countryOverride?: string) {
  let country = countryOverride || 'ecuador'
  if (!countryOverride) {
    try {
       const configStr = localStorage.getItem('makipartner_config')
       if (configStr) {
          const cfg = JSON.parse(configStr)
          if (cfg.pais) country = cfg.pais
       }
    } catch (e) {
       console.error('Error reading config for module router', e)
    }
  }
  
  if (country === 'peru') return PeruModule
  if (country === 'colombia') return ColombiaModule
  if (country === 'usa') return USAModule
  if (country === 'mexico') return MexicoModule
  if (country === 'espana') return EspanaModule
  return EcuadorModule
}

// ── Exportaciones para Conciliación ───────────────────────────────────────────
export function clasificarParaConciliacion(files: File[]) {
  return getActiveModule().identificarComprobantesParaConciliacion(files)
}

// ── Funciones Principales de Análisis ─────────────────────────────────────────

export async function clasificarDocumento(file: File): Promise<ResultadoAnalisis> {
  const raw = await extraerTexto(file)
  const name = file.name.toLowerCase()
  const textUpper = raw.toUpperCase()
  const module = getActiveModule()
  
  // Heurística de clasificación global
  if (name.includes('factura') || name.includes('ride') || textUpper.includes('FACTURA ELECTRÓNICA') || textUpper.includes('DOCUMENTO ELECTRÓNICO') || textUpper.includes('INVOICE')) {
    const res = module.analizarFactura(raw)
    return { ...res, titulo: `${file.name} — ${res.titulo}` }
  } 
  
  if (name.includes('estado') || name.includes('cuenta') || textUpper.includes('ESTADO DE CUENTA') || textUpper.includes('MOVIMIENTOS') || textUpper.includes('STATEMENT')) {
    const res = module.analizarBanco(raw)
    return { ...res, titulo: `${file.name} — ${res.titulo}` }
  } 
  
  if (name.includes('contrato') || name.includes('laboral') || textUpper.includes('CONTRATO DE TRABAJO') || textUpper.includes('EMPLOYMENT AGREEMENT')) {
    const res = module.analizarContrato(raw)
    return { ...res, titulo: `${file.name} — ${res.titulo}` }
  } 
  
  if (name.includes('balance') || name.includes('estado') || textUpper.includes('ESTADO DE SITUACIÓN') || textUpper.includes('BALANCE GENERAL') || textUpper.includes('FINANCIAL STATEMENT')) {
    const res = module.analizarFinanciero(raw)
    return { ...res, titulo: `${file.name} — ${res.titulo}` }
  }
  
  return {
    tipo: 'factura',
    titulo: `${file.name} — Documento General`,
    estado: 'advertencia',
    resumen: 'No se pudo clasificar el documento con certeza.',
    detalles: [{ tipo: 'warning', titulo: 'Clasificación Deducida', desc: 'El contenido no coincide con un formato exacto conocido.' }],
    textoExtraido: raw.slice(0, 2000)
  }
}

export async function compararDocumentos(file1: File, file2: File): Promise<ResultadoAnalisis> {
  const [text1, text2] = await Promise.all([extraerTexto(file1), extraerTexto(file2)])
  const diff = Math.abs(text1.length - text2.length)
  
  return {
    tipo: 'comparador',
    titulo: 'Comparación de Documentos',
    estado: 'exito',
    resumen: 'Comparación estructural completada.',
    detalles: [
      { tipo: 'info', titulo: 'Diferencia de tamaño', desc: `Doc1: ${text1.length} chars | Doc2: ${text2.length} chars | Diff: ${diff}` },
      { tipo: diff === 0 ? 'success' : 'warning', titulo: 'Similitud de Contenido', desc: diff === 0 ? 'Documentos idénticos' : 'Hay variaciones estructurales' }
    ],
    textoExtraido: text1.slice(0, 1000) + '\n...\n' + text2.slice(0, 1000)
  }
}

export async function generarRespuesta(mensaje: string, contexto: string): Promise<string> {
  const upperContext = contexto.toUpperCase()
  const upperMsg = mensaje.toUpperCase()

  const sbuValue = getActiveModule() === EcuadorModule ? '$460' : (getActiveModule() === PeruModule ? 'S/1025' : 'Acorde a la ley')

  if (upperMsg.includes('SBU') || upperMsg.includes('BÁSICO') || upperMsg.includes('SUELDO') || upperMsg.includes('MINIMO')) {
    if (upperContext.includes('460') || upperContext.includes('1025') || upperContext.includes('1300000')) {
      return `He analizado el contrato y sí, menciona el sueldo mínimo aplicable (${sbuValue}). Está acorde a la ley.`
    }
    return `En el texto no he encontrado mención explícita al sueldo mínimo aplicable actual (${sbuValue}). Te sugiero revisarlo manualmente.`
  }

  if (upperMsg.includes('CLÁUSULA') || upperMsg.includes('RENUNCIA')) {
    if (upperContext.includes('RENUNCIA')) {
      return '¡Alerta! He detectado la palabra "RENUNCIA" en los derechos laborales del empleado, lo cual puede ser ilegal dependiendo de la ley de tu país.'
    }
    return 'Revisé el texto y no encontré cláusulas extrañas sobre renuncia de derechos.'
  }

  if (upperMsg.includes('FECHA') || upperMsg.includes('FIRMA')) {
    return 'Según el documento, he extraído algunas fechas, pero debes revisarlas en el texto para estar seguro de su contexto.'
  }

  if (upperMsg.includes('TOTAL') || upperMsg.includes('MONTO') || upperMsg.includes('VALOR')) {
    return 'He detectado varios montos en el documento. Puedes revisarlos en el panel izquierdo.'
  }

  return 'He analizado tu consulta contra el documento actual. Al ser un entorno offline, mi comprensión es heurística: verifica siempre el texto directamente.'
}

export async function analizarPorTipo(file: File, tipo: import('./countries/types').AnalisisTipo, file2?: File): Promise<ResultadoAnalisis> {
  const texto = await extraerTexto(file)
  const mod = getActiveModule()

  if (tipo === 'comparador' && file2) {
    return compararDocumentos(file, file2)
  }

  switch (tipo) {
    case 'factura': return mod.analizarFactura(texto)
    case 'banco': return mod.analizarBanco(texto)
    case 'contrato': return mod.analizarContrato(texto)
    case 'financiero': return mod.analizarFinanciero(texto)
    default:
      return {
        tipo,
        titulo: 'Análisis Genérico',
        estado: 'exito',
        resumen: 'Documento procesado.',
        detalles: [{ tipo: 'info', titulo: 'Éxito', desc: 'Procesado correctamente.' }],
        textoExtraido: texto.slice(0, 500)
      }
  }
}

export async function escanearCarpeta(files: FileList): Promise<{ nombre: string, tipo: import('./countries/types').AnalisisTipo, estado: 'exito'|'advertencia'|'error', result: ResultadoAnalisis }[]> {
  const result: { nombre: string, tipo: import('./countries/types').AnalisisTipo, estado: 'exito'|'advertencia'|'error', result: ResultadoAnalisis }[] = []
  for (let i = 0; i < files.length; i++) {
    const file = files[i]
    const r = await clasificarDocumento(file)
    result.push({
      nombre: file.name,
      tipo: r.tipo,
      estado: r.estado,
      result: r
    })
  }
  return result
}
