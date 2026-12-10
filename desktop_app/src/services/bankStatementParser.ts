/**
 * bankStatementParser.ts — Parser Universal Heurístico de Estados de Cuenta Bancarios
 * Detecta y procesa extractos de Banco Pichincha, Banco Guayaquil, Produbanco,
 * Banco del Pacífico, Cooperativas y formatos bancarios internacionales (CSV / TXT / Excel).
 */

import ExcelJS from 'exceljs'
import { verificarIntegridadSaldos, type ResultadoIntegridadSaldos } from './bankBalanceIntegrity'

export interface MovimientoBancarioParsed {
  id: string
  fecha: string
  referencia: string
  cuentaCodigo?: string
  descripcion: string
  monto: number // Positivo = Abono/Depósito, Negativo = Débito/Egreso
  saldo?: number
  esGastoBancario: boolean
  bancoDetectado: string
  archivoOrigen?: string
  hojaOrigen?: string
  filaOrigen?: number
}

export interface ParseBankStatementResult {
  ok: boolean
  banco: string
  totalMovimientos: number
  filasLeidas?: number
  filasProcesadas?: number
  filasOmitidas?: number
  filasPendientes?: number
  filasConFechaInvalida?: number
  filasConFechaNoNormalizada?: number
  filasConImporteInvalido?: number
  filasAmbiguas?: number
  totalDebitos: number
  totalCreditos: number
  movimientos: MovimientoBancarioParsed[]
  advertencias: string[]
  controlesSaldo?: Array<{ hoja?: string; filaSaldoInicial?: number; filaSaldoFinal?: number; saldoInicial?: number; saldoFinal?: number; resultado: ResultadoIntegridadSaldos }>
}

// Palabras clave para detectar gastos y comisiones del banco
const PATRONES_GASTO_BANCARIO = [
  'comision bancaria', 'comisiones bancarias',
  'comision transferencia', 'comisiones transferencia', 'comision transf',
  'comision servicio bancario', 'comision tarjeta',
  'mantenimiento cuenta', 'mantenimiento de cuenta',
  'mantenimiento cuenta corriente', 'costo servicio bancario',
  'cargo por servicio bancario', 'cargo de servicio bancario',
  'tarifa bancaria', 'emision chequera', 'emision de chequera',
  // Retenciones e IVA de comisiones no se clasifican como gasto bancario:
  // requieren tratamiento fiscal/cuentas separadas y revisión del contador.
  'servicios bancarios', 'spi recibido costo', 'costo banca web',
  'banca web servicio', 'tasa administrativa bancaria'
]

/**
 * Normaliza cadenas de texto para búsqueda insensible a acentos y mayúsculas
 */
function normalizar(str: string): string {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}

/**
 * Limpia y parsea números en formato latino (1.250,50) o anglosajón (1,250.50)
 */
function parseMonto(val: any): number {
  if (typeof val === 'number') return Number.isFinite(val) ? Math.round(val * 100) / 100 : Number.NaN
  if (val === null || val === undefined || String(val).trim() === '') return 0

  let str = String(val).trim().replace(/[−–]/g, '-')
  const negativo = /^\s*-/.test(str) || /-$/.test(str) || /^\(.*\)$/.test(str)
  // Algunos bancos exportan el código ISO de moneda junto al importe.
  // Retirarlo antes de normalizar separadores evita descartar filas válidas.
  str = str.replace(/\b(?:USD|EUR|GBP|CAD|AUD)\b/gi, '')
    .replace(/[()$€£\s+]/g, '').replace(/-$/g, '').replace(/^-/, '')
  if (!str) return Number.NaN

  const lastComma = str.lastIndexOf(',')
  const lastDot = str.lastIndexOf('.')
  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) str = str.replace(/\./g, '').replace(',', '.')
    else str = str.replace(/,/g, '')
  } else if (lastComma !== -1 || lastDot !== -1) {
    const sep = lastComma !== -1 ? ',' : '.'
    const decimals = str.length - str.lastIndexOf(sep) - 1
    if (decimals === 3) str = str.replace(/[.,]/g, '')
    else str = str.replace(sep, '.')
  }

  const num = Number(str)
  if (!Number.isFinite(num)) return Number.NaN
  return Math.round((negativo ? -num : num) * 100) / 100
}

/**
 * Normaliza fechas variadas (DD/MM/YYYY, YYYY-MM-DD, DD-MM-YYYY)
 */

interface SaldoExplicitoDetectado {
  saldoInicial?: number
  saldoFinal?: number
  filaSaldoInicial?: number
  filaSaldoFinal?: number
  ambiguo: boolean
}

/**
 * Solo reconoce filas de resumen con etiquetas explícitas. Nunca deduce los
 * saldos de apertura/cierre a partir del primer o último movimiento.
 */
function detectarSaldosExplicitosEnFilas(
  filas: any[][],
  origenes: Array<{ hoja?: string; fila: number }>,
  inicio: number,
  fin: number
): SaldoExplicitoDetectado {
  const iniciales: Array<{ valor: number; fila: number }> = []
  const finales: Array<{ valor: number; fila: number }> = []
  const etiquetasIniciales = new Set(['saldo inicial', 'saldo anterior', 'saldo de apertura', 'saldo al inicio'])
  const etiquetasFinales = new Set(['saldo final', 'saldo de cierre', 'saldo al cierre', 'saldo al final'])

  for (let i = inicio; i < fin; i++) {
    const fila = filas[i] || []
    for (let c = 0; c < fila.length; c++) {
      const etiqueta = normalizar(String(fila[c] ?? '')).replace(/[:：]/g, '').trim()
      const destino = etiquetasIniciales.has(etiqueta) ? iniciales
        : etiquetasFinales.has(etiqueta) ? finales : undefined
      if (!destino) continue
      const candidatos: number[] = []
      // El valor debe estar inmediatamente junto a la etiqueta. No se buscan
      // números en toda la fila porque podría haber otro total no relacionado.
      for (const j of [c + 1, c - 1]) {
        if (j < 0 || j >= fila.length || fila[j] === null || fila[j] === undefined || String(fila[j]).trim() === '') continue
        const valor = parseMonto(fila[j])
        if (Number.isFinite(valor)) candidatos.push(valor)
      }
      const unicos = [...new Set(candidatos.map(valor => Math.round(valor * 100) / 100))]
      if (unicos.length === 1) destino.push({ valor: unicos[0], fila: origenes[i]?.fila ?? i + 1 })
      else destino.push({ valor: Number.NaN, fila: origenes[i]?.fila ?? i + 1 })
    }
  }

  const valoresIniciales = [...new Set(iniciales.filter(x => Number.isFinite(x.valor)).map(x => x.valor))]
  const valoresFinales = [...new Set(finales.filter(x => Number.isFinite(x.valor)).map(x => x.valor))]
  const ambiguo = iniciales.some(x => !Number.isFinite(x.valor)) || finales.some(x => !Number.isFinite(x.valor)) ||
    valoresIniciales.length > 1 || valoresFinales.length > 1 || iniciales.length > 1 && valoresIniciales.length === 0 || finales.length > 1 && valoresFinales.length === 0
  return {
    ...(valoresIniciales.length === 1 ? { saldoInicial: valoresIniciales[0], filaSaldoInicial: iniciales.find(x => x.valor === valoresIniciales[0])?.fila } : {}),
    ...(valoresFinales.length === 1 ? { saldoFinal: valoresFinales[0], filaSaldoFinal: finales.find(x => x.valor === valoresFinales[0])?.fila } : {}),
    ambiguo
  }
}

function parseFecha(val: any): string {
  const formatear = (dia: number, mes: number, anio: number): string => {
    if (!Number.isInteger(dia) || !Number.isInteger(mes) || !Number.isInteger(anio)) return ''
    if (anio < 1900 || anio > 9999 || mes < 1 || mes > 12 || dia < 1 || dia > 31) return ''
    const fecha = new Date(Date.UTC(anio, mes - 1, dia))
    if (
      fecha.getUTCFullYear() !== anio ||
      fecha.getUTCMonth() !== mes - 1 ||
      fecha.getUTCDate() !== dia
    ) return ''
    return String(dia).padStart(2, '0') + '/' +
      String(mes).padStart(2, '0') + '/' + String(anio)
  }

  if (val === null || val === undefined || val === '') return ''

  if (val instanceof Date) {
    if (!Number.isFinite(val.getTime())) return ''
    // ExcelJS y SheetJS representan las fechas seriales de Excel como instantes UTC.
    // Usar getters locales puede desplazar el día en equipos con zona horaria negativa.
    return formatear(val.getUTCDate(), val.getUTCMonth() + 1, val.getUTCFullYear())
  }

  if (typeof val === 'number' && Number.isFinite(val) && val > 0 && val < 100000) {
    const fecha = new Date(Date.UTC(1899, 11, 30) + Math.floor(val) * 86400000)
    if (!Number.isFinite(fecha.getTime())) return ''
    return formatear(fecha.getUTCDate(), fecha.getUTCMonth() + 1, fecha.getUTCFullYear())
  }

  const s = String(val).trim()
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:T.*)?$/)
  if (iso) {
    return formatear(Number(iso[3]), Number(iso[2]), Number(iso[1]))
  }

  const local = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/)
  if (local) {
    const year = local[3].length === 2 ? Number('20' + local[3]) : Number(local[3])
    return formatear(Number(local[1]), Number(local[2]), year)
  }

  // Conservar formatos de texto no reconocidos para que queden visibles
  // como movimiento sin fecha conciliable, en vez de inventar una fecha.
  return s
}

/**
 * Determina el banco emisor por contenido o cabeceras
 */
function detectarBanco(texto: string): string {
  const norm = normalizar(texto)
  if (norm.includes('pichincha')) return 'Banco Pichincha'
  if (norm.includes('guayaquil')) return 'Banco Guayaquil'
  if (norm.includes('produbanco') || norm.includes('promerica')) return 'Produbanco'
  if (norm.includes('pacifico') || norm.includes('pacífico')) return 'Banco del Pacífico'
  if (norm.includes('internacional')) return 'Banco Internacional'
  if (norm.includes('bolivariano')) return 'Banco Bolivariano'
  if (norm.includes('austro')) return 'Banco del Austro'
  if (norm.includes('cooperativa') || norm.includes('coop')) return 'Cooperativa de Ahorro y Crédito'
  return 'Extracto Bancario General'
}

interface PdfTextItem {
  str: string
  x: number
  y: number
  width: number
}

interface PdfTextRow {
  y: number
  items: PdfTextItem[]
}

interface PdfParseDiagnostics {
  filasLeidas: number
  filasProcesadas: number
  filasOmitidas: number
  filasConFechaInvalida: number
  filasConImporteInvalido: number
}

interface PdfColumnAnchors {
  accountCodeX?: number
  debitX?: number
  creditX?: number
  amountX?: number
  balanceX?: number
  libroDebeHaber?: boolean
}

function agruparFilasPDF(items: any[]): PdfTextRow[] {
  const textos: PdfTextItem[] = items
    .filter(item => typeof item?.str === 'string' && item.str.trim() && item.transform && typeof item.transform.length === 'number' && item.transform.length >= 6)
    .map(item => ({
      str: item.str.trim(),
      x: Number(item.transform[4]) || 0,
      y: Number(item.transform[5]) || 0,
      width: Number(item.width) || 0
    }))
    .sort((a, b) => b.y - a.y || a.x - b.x)

  const filas: PdfTextRow[] = []
  for (const item of textos) {
    let fila = filas.find(candidate => Math.abs(candidate.y - item.y) <= 2.5)
    if (!fila) {
      fila = { y: item.y, items: [] }
      filas.push(fila)
    }
    fila.items.push(item)
  }

  return filas
    .map(fila => ({ ...fila, items: fila.items.sort((a, b) => a.x - b.x) }))
    .sort((a, b) => b.y - a.y)
}

function esImportePDF(item: PdfTextItem): boolean {
  const token = item.str.replace(/\s+/g, '')
  if (!token || /^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(token)) return false
  if (/^[$€£]$/.test(token)) return false
  // Admite importes con moneda, signo final y negativos entre paréntesis.
  return /^(?:[$€£])?(?:\([-+]?(?:[$€£])?\d[\d.,]*\)|[-+]?\d[\d.,]*-?)$/.test(token)
}

function esCodigoCuentaPDF(item: PdfTextItem): boolean {
  return /^\d{1,2}(?:\.\d{1,3}){2,5}$/.test(item.str.replace(/\s+/g, ''))
}

function posicionColumnaPDF(row: PdfTextRow, pattern: RegExp): number | undefined {
  const item = row.items.find(part => pattern.test(normalizar(part.str)))
  return item ? item.x + item.width : undefined
}

export function parsearItemsPDF(
  items: any[],
  pageNo = 1,
  sharedAnchors: PdfColumnAnchors = {},
  modo: 'banco' | 'libro' = 'banco',
  diagnostics?: PdfParseDiagnostics
): MovimientoBancarioParsed[] {
  const filas = agruparFilasPDF(items)
  const movimientos: MovimientoBancarioParsed[] = []
  const headerIndex = filas.findIndex(row => {
    const texto = normalizar(row.items.map(item => item.str).join(' '))
    return texto.includes('fecha') &&
      /(retiro|debito|deposito|credito|debe|haber|cargo|abono|monto|importe|valor)/.test(texto)
  })

  if (headerIndex >= 0) {
    const header = filas[headerIndex]
    const headerText = normalizar(header.items.map(item => item.str).join(' '))
    sharedAnchors.accountCodeX = modo === 'libro'
      ? posicionColumnaPDF(header, /(codigo\s+de\s+cuenta|codigo\s+cuenta|cuenta\s+contable|cuenta|account\s+code|account)/)
      : undefined
    sharedAnchors.libroDebeHaber = modo === 'libro' && /\bdebe\b/.test(headerText) && /\bhaber\b/.test(headerText)
    sharedAnchors.debitX = posicionColumnaPDF(header, modo === 'libro' && sharedAnchors.libroDebeHaber
      ? /^debe\b/
      : /(retiro|debito|cargo|egreso|debe)/)
    sharedAnchors.creditX = posicionColumnaPDF(header, modo === 'libro' && sharedAnchors.libroDebeHaber
      ? /^haber\b/
      : /(deposito|abono|credito|ingreso|haber)/)
    sharedAnchors.amountX = posicionColumnaPDF(header, /^(monto|importe|valor|amount)$/)
    sharedAnchors.balanceX = posicionColumnaPDF(header, /(saldo|balance)/)
  }
  const { accountCodeX, debitX, creditX, amountX, balanceX } = sharedAnchors

  const firstDataRow = headerIndex >= 0 ? headerIndex + 1 : 0
  for (let rowIndex = firstDataRow; rowIndex < filas.length; rowIndex++) {
    const row = filas[rowIndex]
    const textoFila = row.items.map(item => item.str).join(' ').replace(/\s+/g, ' ').trim()
    const matchFecha = textoFila.match(/\b(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}[/-]\d{1,2}[/-]\d{1,2})\b/)
    const candidatos = row.items.filter(item => esImportePDF(item) && !esCodigoCuentaPDF(item))
    // Solo contar filas que parecen movimientos: tienen una fecha o un importe.
    if (!matchFecha && candidatos.length === 0) continue
    if (diagnostics) diagnostics.filasLeidas++
    if (!matchFecha) {
      if (diagnostics) { diagnostics.filasOmitidas++; diagnostics.filasConFechaInvalida++ }
      continue
    }
    const fechaMovimiento = parseFecha(matchFecha[0])
    if (!fechaMovimiento) {
      if (diagnostics) { diagnostics.filasOmitidas++; diagnostics.filasConFechaInvalida++ }
      continue
    }
    if (candidatos.length === 0) {
      if (diagnostics) { diagnostics.filasOmitidas++; diagnostics.filasConImporteInvalido++ }
      continue
    }

    const anclasMovimiento = [debitX, creditX, amountX].filter((x): x is number => x !== undefined)
    let elegido: PdfTextItem
    if (anclasMovimiento.length > 0) {
      elegido = [...candidatos].sort((a, b) => {
        const ax = a.x + a.width
        const bx = b.x + b.width
        const da = Math.min(...anclasMovimiento.map(x => Math.abs(ax - x)))
        const db = Math.min(...anclasMovimiento.map(x => Math.abs(bx - x)))
        const balancePenaltyA = balanceX === undefined ? 0 : Math.max(0, 80 - Math.abs(ax - balanceX))
        const balancePenaltyB = balanceX === undefined ? 0 : Math.max(0, 80 - Math.abs(bx - balanceX))
        return (da + balancePenaltyA) - (db + balancePenaltyB)
      })[0]
    } else {
      elegido = candidatos.length > 1 ? candidatos[candidatos.length - 2] : candidatos[0]
    }

    let monto = parseMonto(elegido.str)
    if (!Number.isFinite(monto) || monto === 0) {
      if (diagnostics) { diagnostics.filasOmitidas++; diagnostics.filasConImporteInvalido++ }
      continue
    }

    const columnasDetectadas = debitX !== undefined || creditX !== undefined
    if (columnasDetectadas) {
      const x = elegido.x + elegido.width
      const debitDistance = debitX === undefined ? Infinity : Math.abs(x - debitX)
      const creditDistance = creditX === undefined ? Infinity : Math.abs(x - creditX)
      if (sharedAnchors.libroDebeHaber) {
        if (debitDistance < creditDistance) monto = Math.abs(monto)
        else if (creditDistance < Infinity) monto = -Math.abs(monto)
      } else {
        if (debitDistance < creditDistance) monto = -Math.abs(monto)
        else if (creditDistance < Infinity) monto = Math.abs(monto)
        else if (debitX !== undefined) monto = -Math.abs(monto)
      }
    } else {
      const descripcionNorm = normalizar(textoFila)
      const esDebito = /(retiro|cheque|pago|debito|comision|mantenimiento|cargo|egreso|transferencia enviada|nomina)/.test(descripcionNorm)
      const esCredito = /(deposito|abono|credito|recibida|recibido|cobro|ingreso|venta|transferencia recibida)/.test(descripcionNorm)
      if (esDebito && !esCredito) monto = -Math.abs(monto)
      else if (esCredito) monto = Math.abs(monto)
    }

    const codigoCuentaCandidatos = row.items.filter(esCodigoCuentaPDF)
    const codigoCuentaItem = accountCodeX !== undefined
      ? [...codigoCuentaCandidatos].sort((a, b) => Math.abs((a.x + a.width) - accountCodeX) - Math.abs((b.x + b.width) - accountCodeX))[0]
      : (codigoCuentaCandidatos.length === 1 ? codigoCuentaCandidatos[0] : undefined)
    const cuentaCodigo = codigoCuentaItem && (accountCodeX === undefined || Math.abs((codigoCuentaItem.x + codigoCuentaItem.width) - accountCodeX) <= 100)
      ? codigoCuentaItem.str.trim()
      : undefined

    const sinFecha = textoFila.replace(matchFecha[0], ' ')
    const partesDescripcion = row.items
      .filter(item => (!esImportePDF(item) || (modo === 'banco' && esCodigoCuentaPDF(item))) && !(modo === 'libro' && esCodigoCuentaPDF(item)) && !/^[\s$€£]+$/.test(item.str) && !item.str.includes(matchFecha[0]))
      .map(item => item.str)
    const descripcion = partesDescripcion.join(' ').replace(/\s+/g, ' ').trim() || sinFecha.trim() || 'Movimiento bancario'
    const referenciaMatch = descripcion.match(/\b[A-Z]{2,8}[-/][A-Z0-9][A-Z0-9-]*\b/i)
    const referencia = referenciaMatch ? referenciaMatch[0] : 'BCO-P' + pageNo + '-F' + (rowIndex + 1)
    const descNorm = normalizar(descripcion)
    const esGastoBancario = monto < 0 && PATRONES_GASTO_BANCARIO.some(pattern => descNorm.includes(normalizar(pattern)))

    movimientos.push({
      id: 'pdf-p' + pageNo + '-r' + rowIndex,
      fecha: fechaMovimiento,
      referencia,
      ...(modo === 'libro' && cuentaCodigo ? { cuentaCodigo } : {}),
      descripcion,
      monto: Math.round(monto * 100) / 100,
      esGastoBancario,
      bancoDetectado: 'Extracto Bancario General'
    })
    if (diagnostics) diagnostics.filasProcesadas++
  }
  return movimientos
}

async function parsearMovimientosPDF(file: File, advertencias: string[], modo: 'banco' | 'libro', diagnostics: PdfParseDiagnostics): Promise<MovimientoBancarioParsed[]> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString()

  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer(), useSystemFonts: true }).promise
  const movimientos: MovimientoBancarioParsed[] = []
  let bancoTexto = file.name
  const anclasColumnas: PdfColumnAnchors = {}

  for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
    const page = await pdf.getPage(pageNo)
    const textContent = await page.getTextContent()
    const filas = agruparFilasPDF(textContent.items as any[])
    bancoTexto += ' ' + filas.map(row => row.items.map(item => item.str).join(' ')).join(' ')
    const movimientosPagina = parsearItemsPDF(textContent.items as any[], pageNo, anclasColumnas, modo, diagnostics)
    movimientosPagina.forEach(movimiento => movimientos.push(movimiento))
  }

  if (movimientos.length === 0) {
    advertencias.push('No se detectaron movimientos legibles en el PDF. Si es un escaneo, se necesita OCR; si contiene texto, revisa que la tabla tenga fecha e importe.')
  }

  const banco = detectarBanco(bancoTexto)
  movimientos.forEach(movimiento => { movimiento.bancoDetectado = banco })
  return movimientos
}

/**
 * Parsea un archivo de extracto bancario (CSV, TXT, XLSX o XLS)
 */
export async function parsearEstadoCuentaBancario(
  file: File,
  modo: 'banco' | 'libro' = 'banco'
): Promise<ParseBankStatementResult> {
  const extension = file.name.split('.').pop()?.toLowerCase() || ''
  const advertencias: string[] = []

  let rawRows: any[][] = []
  const origenesFilas: Array<{ hoja?: string; fila: number }> = []
  const rangosHojas: Array<{ nombre: string; inicio: number; fin: number }> = []
  let fullTextHeader = file.name

  if (extension === 'pdf') {
    try {
      const pdfDiagnostics: PdfParseDiagnostics = { filasLeidas: 0, filasProcesadas: 0, filasOmitidas: 0, filasConFechaInvalida: 0, filasConImporteInvalido: 0 }
      const movimientos = await parsearMovimientosPDF(file, advertencias, modo, pdfDiagnostics)
      if (pdfDiagnostics.filasOmitidas > 0) {
        advertencias.push(`Auditoría PDF: ${pdfDiagnostics.filasOmitidas} fila(s) de movimiento omitida(s): ${pdfDiagnostics.filasConFechaInvalida} por fecha ausente/imposible y ${pdfDiagnostics.filasConImporteInvalido} por importe ausente/ilegible.`)
      }
      const banco = movimientos[0]?.bancoDetectado || detectarBanco(file.name)
      const totalDebitos = movimientos.filter(m => m.monto < 0).reduce((sum, m) => sum + Math.abs(m.monto), 0)
      const totalCreditos = movimientos.filter(m => m.monto > 0).reduce((sum, m) => sum + m.monto, 0)
      return {
        ok: movimientos.length > 0,
        banco,
        totalMovimientos: movimientos.length,
        filasLeidas: pdfDiagnostics.filasLeidas,
        filasProcesadas: pdfDiagnostics.filasProcesadas,
        filasOmitidas: pdfDiagnostics.filasOmitidas,
        filasConFechaInvalida: pdfDiagnostics.filasConFechaInvalida,
        filasConImporteInvalido: pdfDiagnostics.filasConImporteInvalido,
        totalDebitos: Math.round(totalDebitos * 100) / 100,
        totalCreditos: Math.round(totalCreditos * 100) / 100,
        movimientos,
        advertencias,
        controlesSaldo: [{
          resultado: verificarIntegridadSaldos(undefined, undefined, movimientos)
        }]
      }
    } catch (error: any) {
      advertencias.push('No se pudo leer el PDF: ' + (error?.message || 'error desconocido'))
      return {
        ok: false,
        banco: detectarBanco(file.name),
        totalMovimientos: 0,
        totalDebitos: 0,
        totalCreditos: 0,
        movimientos: [],
        advertencias
      }
    }
  }

  if (extension === 'xls') {
    // Los XLS binarios heredados no son compatibles con ExcelJS; usar SheetJS.
    const xlsx = await import('xlsx')
    const buffer = await file.arrayBuffer()
    const workbook = xlsx.read(buffer, { type: 'array', cellDates: true })
    if (workbook.SheetNames.length === 0) {
      return { ok: false, banco: 'Desconocido', totalMovimientos: 0, totalDebitos: 0, totalCreditos: 0, movimientos: [], advertencias: ['El archivo XLS está vacío.'] }
    }
    for (const sheetName of workbook.SheetNames) {
      const worksheet = workbook.Sheets[sheetName]
      if (!worksheet) continue
      const rows = xlsx.utils.sheet_to_json(worksheet, { header: 1, raw: true, defval: '', blankrows: true }) as any[][]
      // SheetJS devuelve las filas relativas al inicio de !ref; si la hoja
      // empieza, por ejemplo, en A5, el índice 0 corresponde a la fila física 5.
      const rangoUsado = worksheet['!ref'] ? xlsx.utils.decode_range(worksheet['!ref']) : undefined
      const primeraFilaFisica = rangoUsado?.s.r ?? 0
      if (rows.length > 0) {
        const inicio = rawRows.length
        fullTextHeader += ' ' + sheetName
        rows.forEach(row => rawRows.push(row))
        rangosHojas.push({ nombre: sheetName, inicio, fin: rawRows.length })
        rows.forEach((_, index) => origenesFilas.push({ hoja: sheetName, fila: primeraFilaFisica + index + 1 }))
      }
    }
  } else if (extension === 'xlsx') {
    // Parser XLSX con ExcelJS
    const buffer = await file.arrayBuffer()
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(buffer)
    if (workbook.worksheets.length === 0) {
      return { ok: false, banco: 'Desconocido', totalMovimientos: 0, totalDebitos: 0, totalCreditos: 0, movimientos: [], advertencias: ['El archivo Excel está vacío.'] }
    }

    // Consolidar todas las hojas: algunos bancos separan movimientos por mes,
    // cuenta o tipo de operación. No limitar silenciosamente la importación a la primera.
    for (const worksheet of workbook.worksheets) {
      const filasHoja: any[][] = []
      const numerosFilaHoja: number[] = []
      worksheet.eachRow({ includeEmpty: false }, (row) => {
        const values = (row.values as any[]) || []
        // values[0] suele ser undefined en ExcelJS (1-indexed)
        filasHoja.push(values.slice(1))
        numerosFilaHoja.push(row.number)
      })
      if (filasHoja.length > 0) {
        const inicio = rawRows.length
        fullTextHeader += ' ' + worksheet.name
        filasHoja.forEach(fila => rawRows.push(fila))
        rangosHojas.push({ nombre: worksheet.name, inicio, fin: rawRows.length })
        numerosFilaHoja.forEach(fila => origenesFilas.push({ hoja: worksheet.name, fila }))
      }
    }
  } else {
    // Parser CSV / TXT
    const text = (await file.text()).replace(/^\uFEFF/, '')
    fullTextHeader += ' ' + text.substring(0, 1000)

    // Detectar delimitador (, ; \t |)
    const lineasConNumero = text.split(/\r?\n/)
      .map((linea, indice) => ({ linea, numero: indice + 1 }))
      .filter(item => item.linea.trim().length > 0)
    const lineas = lineasConNumero.map(item => item.linea)
    if (lineas.length === 0) {
      return { ok: false, banco: 'Desconocido', totalMovimientos: 0, totalDebitos: 0, totalCreditos: 0, movimientos: [], advertencias: ['El archivo de texto está vacío.'] }
    }

    // Detectar delimitador contando solo caracteres fuera de comillas.
    // Las comas decimales (1.234,56) no deben competir con el separador CSV.
    const muestras = lineas.slice(0, 10)
    const candidatos = [',', ';', '\t', '|']
    const puntuacion = (delimitador: string): number => {
      const conteos = muestras.map(linea => {
        let comillas = false
        let total = 0
        for (let i = 0; i < linea.length; i++) {
          const caracter = linea[i]
          if (caracter === '"') {
            if (comillas && linea[i + 1] === '"') { i++; continue }
            comillas = !comillas
          } else if (caracter === delimitador && !comillas) {
            total++
          }
        }
        return total
      })
      if (conteos.length === 0 || !conteos.some(total => total > 0)) return 0
      const promedio = conteos.reduce((suma, n) => suma + n, 0) / conteos.length
      const variacion = conteos.reduce((suma, n) => suma + Math.abs(n - promedio), 0) / conteos.length
      return promedio - variacion * 0.5
    }
    const sep = candidatos
      .map(delimitador => ({ delimitador, score: puntuacion(delimitador) }))
      .sort((a, b) => b.score - a.score)[0].delimitador

    rawRows = lineas.map(line => {
      // Split básico respetando comillas
      const cols: string[] = []
      let cur = ''
      let inQuotes = false
      for (let i = 0; i < line.length; i++) {
        const c = line[i]
        if (c === '"') {
          inQuotes = !inQuotes
        } else if (c === sep && !inQuotes) {
          cols.push(cur.trim())
          cur = ''
        } else {
          cur += c
        }
      }
      cols.push(cur.trim())
      return cols
    })
    lineasConNumero.forEach(item => origenesFilas.push({ fila: item.numero }))
  }

  // Capturar los resúmenes antes de normalizar: la normalización conserva
  // movimientos y encabezados, pero descarta deliberadamente filas de título.
  const gruposSaldo = rangosHojas.length > 0
    ? rangosHojas.map(rango => ({ nombre: rango.nombre, inicio: rango.inicio, fin: rango.fin }))
    : [{ nombre: undefined as string | undefined, inicio: 0, fin: rawRows.length }]
  const metadatosSaldo = gruposSaldo.map(grupo => ({
    ...grupo,
    ...detectarSaldosExplicitosEnFilas(rawRows, origenesFilas, grupo.inicio, grupo.fin)
  }))

  // Normalizar cada hoja Excel de forma independiente antes de unirlas.
  // Así cada hoja conserva su propio mapa de columnas, aunque cambien el orden
  // o los nombres equivalentes de encabezado entre meses/cuentas.
  if (rangosHojas.length > 0) {
    const clasificarCabecera = (valor: any): string => {
      const cell = normalizar(String(valor ?? ''))
      if (!cell) return ''
      if (cell.includes('fecha') || cell.includes('date') || cell === 'fec') return 'fecha'
      if (cell.includes('referencia') || cell.includes('comprobante') || cell.includes('documento') || cell.includes('transaccion') || cell.includes('secuencial') || cell === 'ref' || cell === 'num') return 'referencia'
      if (cell.includes('concepto') || cell.includes('descripcion') || cell.includes('detalle') || cell.includes('movimiento') || cell.includes('beneficiario') || cell.includes('motivo')) return 'descripcion'
      if (cell === 'debe') return 'debe'
      if (cell === 'haber') return 'haber'
      if (cell.includes('debito') || cell.includes('cargo') || cell.includes('egreso') || cell.includes('retiro')) return 'debito'
      if (cell.includes('credito') || cell.includes('abono') || cell.includes('ingreso') || cell.includes('deposito')) return 'credito'
      if (cell === 'monto' || cell === 'valor' || cell === 'importe' || cell === 'amount') return 'monto'
      if (cell.includes('saldo') || cell.includes('balance')) return 'saldo'
      if (
        cell === 'cuenta' || cell === 'cuenta codigo' || cell === 'codigo cuenta' ||
        cell === 'codigo de cuenta' || cell === 'cod cuenta' || cell === 'cod. cuenta' ||
        cell === 'cuenta contable' || cell === 'codigo contable' || cell === 'account code' ||
        cell === 'account' || cell === 'codcuenta'
      ) return 'cuentaCodigo'
      if (cell === 'tipo' || cell.includes('tipo movimiento') || cell.includes('naturaleza') || cell === 'operacion') return 'tipo'
      return ''
    }
    const columnasCanonicas = ['Fecha', 'Referencia', 'Código cuenta', 'Descripción', 'Débito', 'Crédito', 'Monto', 'Saldo', 'Tipo']
    const categoriasCanonicas = ['fecha', 'referencia', 'cuentaCodigo', 'descripcion', 'debito', 'credito', 'monto', 'saldo', 'tipo']
    const filasNormalizadas: any[][] = []
    const origenesNormalizados: Array<{ hoja?: string; fila: number }> = []
    const hojasSinCabecera: string[] = []

    for (const rango of rangosHojas) {
      let indiceCabecera = -1
      let mapa: Record<string, number> = {}
      for (let i = rango.inicio; i < Math.min(rango.fin, rango.inicio + 30); i++) {
        const fila = rawRows[i] || []
        const candidato: Record<string, number> = {}
        fila.forEach((valor, indice) => {
          const categoria = clasificarCabecera(valor)
          if (categoria && candidato[categoria] === undefined) candidato[categoria] = indice
        })
        const tieneFecha = candidato.fecha !== undefined
        const tieneImporte = ['debito', 'credito', 'monto', 'debe', 'haber'].some(key => candidato[key] !== undefined)
        if (tieneFecha && tieneImporte) {
          indiceCabecera = i
          mapa = candidato
          break
        }
      }

      if (indiceCabecera < 0) {
        hojasSinCabecera.push(rango.nombre)
        continue
      }

      filasNormalizadas.push(columnasCanonicas)
      origenesNormalizados.push(origenesFilas[indiceCabecera] || { hoja: rango.nombre, fila: indiceCabecera - rango.inicio + 1 })
      for (let i = indiceCabecera + 1; i < rango.fin; i++) {
        const fila = rawRows[i] || []
        // En modo Libro Mayor, Debe aumenta la cuenta bancaria y Haber la reduce.
        // El parser común espera Crédito (+) y Débito (-), respectivamente.
        const mapaEfectivo = { ...mapa }
        if (modo === 'libro' && (mapa.debe !== undefined || mapa.haber !== undefined)) {
          if (mapa.haber !== undefined) mapaEfectivo.debito = mapa.haber
          if (mapa.debe !== undefined) mapaEfectivo.credito = mapa.debe
        }
        const normalizada = categoriasCanonicas.map(categoria =>
          mapaEfectivo[categoria] === undefined ? '' : (fila[mapaEfectivo[categoria]] ?? '')
        )
        filasNormalizadas.push(normalizada)
        origenesNormalizados.push(origenesFilas[i] || { hoja: rango.nombre, fila: i - rango.inicio + 1 })
      }
    }

    if (hojasSinCabecera.length > 0) {
      return {
        ok: false,
        banco: detectarBanco(fullTextHeader),
        totalMovimientos: 0,
        totalDebitos: 0,
        totalCreditos: 0,
        movimientos: [],
        advertencias: [
          'Importación detenida por seguridad: no se encontró en cada hoja una fila de encabezados reconocible con fecha e importe.',
          'Hojas que requieren revisión: ' + hojasSinCabecera.join(', ')
        ]
      }
    }

    rawRows = filasNormalizadas
    origenesFilas.length = 0
    origenesNormalizados.forEach(origen => origenesFilas.push(origen))
  }

  const bancoDetectado = detectarBanco(fullTextHeader)

  // Encontrar fila de encabezados
  let headerIndex = -1
  let colFecha = -1
  let colRef = -1
  let colDesc = -1
  let colDebito = -1
  let colCredito = -1
  let colMonto = -1
  let colSaldo = -1
  let colTipo = -1
  let colCuentaCodigo = -1
  let colDebeMayor = -1
  let colHaberMayor = -1

  for (let r = 0; r < Math.min(rawRows.length, 25); r++) {
    const row = rawRows[r]
    for (let c = 0; c < row.length; c++) {
      const cell = normalizar(String(row[c] || ''))
      if (colFecha === -1 && (cell.includes('fecha') || cell.includes('date') || cell === 'fec')) {
        colFecha = c
      }
      if (colRef === -1 && (cell.includes('referencia') || cell.includes('comprobante') || cell.includes('documento') || cell.includes('transaccion') || cell.includes('secuencial') || cell === 'ref' || cell === 'num')) {
        colRef = c
      }
      if (colDesc === -1 && (cell.includes('concepto') || cell.includes('descripcion') || cell.includes('detalle') || cell.includes('movimiento') || cell.includes('beneficiario') || cell.includes('motivo'))) {
        colDesc = c
      }
      if (colDebito === -1 && (cell.includes('debito') || cell.includes('cargo') || cell.includes('egreso') || cell.includes('retiro') || cell === 'debe')) {
        colDebito = c
      }
      if (colCredito === -1 && (cell.includes('credito') || cell.includes('abono') || cell.includes('ingreso') || cell.includes('deposito') || cell === 'haber')) {
        colCredito = c
      }
      if (colDebeMayor === -1 && cell === 'debe') colDebeMayor = c
      if (colHaberMayor === -1 && cell === 'haber') colHaberMayor = c
      // Aceptar encabezados habituales ampliados, sin confundir saldos con importes.
      const esColumnaMonto = /^(monto|valor|importe|amount)(?:\s|$)/.test(cell) &&
        !/(saldo|balance|anterior|disponible)/.test(cell)
      if (colMonto === -1 && esColumnaMonto) {
        colMonto = c
      }
      if (colSaldo === -1 && (cell.includes('saldo') || cell.includes('balance'))) {
        colSaldo = c
      }
      if (colTipo === -1 && (cell === 'tipo' || cell.includes('tipo movimiento') || cell.includes('naturaleza') || cell === 'operacion' || cell === 'operación')) {
        colTipo = c
      }
      if (colCuentaCodigo === -1 && (
        cell === 'cuenta' || cell === 'cuenta codigo' || cell === 'codigo cuenta' ||
        cell === 'codigo de cuenta' || cell === 'cod cuenta' || cell === 'cod. cuenta' ||
        cell === 'cuenta contable' || cell === 'codigo contable' || cell === 'account code' ||
        cell === 'account' || cell === 'codcuenta'
      )) colCuentaCodigo = c
    }

    const tieneColumnaImporte = modo === 'libro'
      ? (colDebeMayor !== -1 || colHaberMayor !== -1 || colDebito !== -1 || colCredito !== -1 || colMonto !== -1)
      : (colDebito !== -1 || colCredito !== -1 || colMonto !== -1)
    if (colFecha !== -1 && tieneColumnaImporte) {
      headerIndex = r
      break
    }
  }

  // No adivinar posiciones de columnas en extractos contables: una inferencia
  // silenciosa puede convertir una referencia o un saldo en importe y contaminar
  // la conciliación. Exigir encabezados reconocibles y pedir revisión del archivo.
  if (headerIndex === -1) {
    return {
      ok: false,
      banco: bancoDetectado,
      totalMovimientos: 0,
      totalDebitos: 0,
      totalCreditos: 0,
      movimientos: [],
      advertencias: [
        'Importación detenida por seguridad: no se encontró una cabecera con fecha y una columna de importe reconocible (Débito/Crédito o Monto/Valor).',
        'Revisa los encabezados del archivo y vuelve a importarlo; no se inferirán columnas por posición.'
      ]
    }
  }

  const movimientos: MovimientoBancarioParsed[] = []
  const clavesMovimiento = new Set<string>()
  let duplicadosDetectados = 0
  let totalDebitos = 0
  let totalCreditos = 0
  let filasLeidas = 0
  let filasProcesadas = 0
  let filasOmitidas = 0
  let filasPendientes = 0
  let filasConFechaInvalida = 0
  let filasConFechaNoNormalizada = 0
  let filasConImporteInvalido = 0
  let filasAmbiguas = 0
  const saldosConsecutivos: Array<{ hoja?: string; fila: number; saldo: number; monto: number }> = []

  for (let r = headerIndex + 1; r < rawRows.length; r++) {
    const row = rawRows[r]
    if (!row || row.length === 0 || row.every(value => String(value ?? '').trim() === '')) continue

    // Omitir encabezados repetidos de hojas posteriores sin contarlos como
    // movimientos con fecha/importe inválidos.
    const celdasNormalizadas = row.map(value => normalizar(String(value ?? '')))
    const tieneFechaEnEncabezado = celdasNormalizadas.some(value => /^(fecha|date|fec)$/.test(value))
    const tieneColumnaImporteEnEncabezado = celdasNormalizadas.some(value =>
      /^(debito|credito|debe|haber|monto|valor|importe|amount|retiro|deposito|abono|cargo)$/.test(value)
    )
    if (tieneFechaEnEncabezado && tieneColumnaImporteEnEncabezado) continue
    filasLeidas++

    const rawFecha = row[colFecha]
    if (!rawFecha) {
      const columnasImporte = modo === 'libro' && (colDebeMayor !== -1 || colHaberMayor !== -1)
        ? [colDebeMayor, colHaberMayor]
        : (colDebito !== -1 || colCredito !== -1)
          ? [colDebito, colCredito]
          : [colMonto]
      const tieneImporte = columnasImporte.some(columna =>
        columna !== -1 && columna !== undefined &&
        row[columna] !== null && row[columna] !== undefined &&
        String(row[columna]).trim() !== ''
      )
      filasOmitidas++
      if (tieneImporte) {
        filasConFechaInvalida++
        advertencias.push(`Fila ${origenesFilas[r]?.fila ?? r + 1}: contiene un importe, pero no tiene fecha; se omitió y requiere revisión.`)
      }
      continue
    }
    const fecha = parseFecha(rawFecha)
    if (!fecha || fecha.length < 5) {
      filasOmitidas++
      filasConFechaInvalida++
      advertencias.push(`Fila ${origenesFilas[r]?.fila ?? r + 1}: fecha imposible; se omitió el movimiento.`)
      continue
    }
    // Fechas de texto desconocidas se conservan para auditoría, pero no son
    // aptas para cruces automáticos hasta que el usuario las corrija.
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(fecha)) {
      filasPendientes++
      filasConFechaNoNormalizada++
      advertencias.push(`Fila ${origenesFilas[r]?.fila ?? r + 1}: fecha no reconocida ("${String(rawFecha)}"); el movimiento se conserva, pero no se conciliará automáticamente.`)
    }

    const referencia = colRef !== -1 && row[colRef] ? String(row[colRef]).trim() : `BCO-${r}`
    const descripcion = colDesc !== -1 && row[colDesc] ? String(row[colDesc]).trim() : 'Movimiento Bancario'

    let monto = 0

    if (modo === 'libro' && (colDebeMayor !== -1 || colHaberMayor !== -1)) {
      const debe = colDebeMayor !== -1 ? parseMonto(row[colDebeMayor]) : 0
      const haber = colHaberMayor !== -1 ? parseMonto(row[colHaberMayor]) : 0
      if (!Number.isFinite(debe) || !Number.isFinite(haber)) {
        filasOmitidas++
        filasConImporteInvalido++
        advertencias.push(`Fila ${origenesFilas[r]?.fila ?? r + 1}: importe inválido en Debe/Haber; se omitió para evitar alterar los totales.`)
        continue
      }
      if (debe !== 0 && haber !== 0) {
        filasOmitidas++
        filasAmbiguas++
        advertencias.push(`Fila ${origenesFilas[r]?.fila ?? r + 1}: contiene valores simultáneos en Debe y Haber; se omitió por ambigüedad.`)
        continue
      }
      if (debe !== 0) {
        monto = Math.abs(debe)
      } else if (haber !== 0) {
        monto = -Math.abs(haber)
      } else {
        filasOmitidas++
        continue
      }
    } else if (colDebito !== -1 || colCredito !== -1) {
      const d = colDebito !== -1 ? parseMonto(row[colDebito]) : 0
      const c = colCredito !== -1 ? parseMonto(row[colCredito]) : 0
      if (!Number.isFinite(d) || !Number.isFinite(c)) {
        filasOmitidas++
        filasConImporteInvalido++
        advertencias.push(`Fila ${origenesFilas[r]?.fila ?? r + 1}: importe inválido en Débito/Crédito; se omitió para evitar alterar los totales.`)
        continue
      }
      if (d !== 0 && c !== 0) {
        filasOmitidas++
        filasAmbiguas++
        advertencias.push(`Fila ${origenesFilas[r]?.fila ?? r + 1}: contiene valores simultáneos en Débito y Crédito; se omitió por ambigüedad.`)
        continue
      }
      if (d !== 0) {
        monto = -Math.abs(d)
      } else if (c !== 0) {
        monto = Math.abs(c)
      } else {
        filasOmitidas++
        continue
      }
    } else if (colMonto !== -1) {
      monto = parseMonto(row[colMonto])
      if (!Number.isFinite(monto)) {
        filasOmitidas++
        filasConImporteInvalido++
        advertencias.push(`Fila ${origenesFilas[r]?.fila ?? r + 1}: importe inválido en la columna Monto/Valor; se omitió para evitar alterar los totales.`)
        continue
      }
      if (monto === 0) { filasOmitidas++; continue }

      const textoOperacion = normalizar([
        colTipo !== -1 ? String(row[colTipo] || '') : '',
        descripcion
      ].join(' '))
      const esDebito = /(retiro|pago|debito|cargo|cheque|egreso|compra|consumo|comision|mantenimiento|nota de debito|transferencia enviada)/.test(textoOperacion)
      const esCredito = /(deposito|abono|credito|recibido|recibida|cobro|ingreso|acreditacion|transferencia recibida)/.test(textoOperacion)
      if (monto > 0 && esDebito && !esCredito) monto = -Math.abs(monto)
      else if (esCredito) monto = Math.abs(monto)
    } else {
      filasOmitidas++
      continue
    }

    const valorSaldo = colSaldo !== -1 ? row[colSaldo] : undefined
    const saldoParseado = valorSaldo === undefined || String(valorSaldo).trim() === '' ? undefined : parseMonto(valorSaldo)
    const saldo = saldoParseado === undefined || Number.isFinite(saldoParseado) ? saldoParseado : undefined
    if (saldoParseado !== undefined && !Number.isFinite(saldoParseado)) {
      advertencias.push(`Fila ${origenesFilas[r]?.fila ?? r + 1}: saldo inválido; el movimiento se conserva, pero no se usará ese saldo.`)
    } else if (saldo !== undefined) {
      saldosConsecutivos.push({ hoja: origenesFilas[r]?.hoja, fila: origenesFilas[r]?.fila ?? r + 1, saldo, monto })
    }

    // Avisar sobre referencias repetidas con misma fecha e importe, sin borrar
    // automáticamente: pueden existir operaciones legítimas iguales en un extracto.
    if (referencia && !/^BCO-\d+$/.test(referencia)) {
      const clave = `${fecha}| ${normalizar(referencia)}| ${monto.toFixed(2)}`
      if (clavesMovimiento.has(clave)) duplicadosDetectados++
      else clavesMovimiento.add(clave)
    }

    if (monto < 0) totalDebitos += Math.abs(monto)
    else totalCreditos += monto

    // Detectar si es gasto bancario
    const descNorm = normalizar(descripcion)
    const esGastoBancario = monto < 0 && PATRONES_GASTO_BANCARIO.some(p => descNorm.includes(p))

    const origenFila = origenesFilas[r]
    filasProcesadas++
    movimientos.push({
      id: `mov-${r}-${Date.now()}`,
      fecha,
      referencia,
      ...(colCuentaCodigo !== -1 && row[colCuentaCodigo] !== undefined && String(row[colCuentaCodigo]).trim()
        ? { cuentaCodigo: String(row[colCuentaCodigo]).trim() }
        : {}),
      descripcion,
      monto,
      saldo,
      esGastoBancario,
      bancoDetectado,
      archivoOrigen: file.name,
      ...(origenFila?.hoja ? { hojaOrigen: origenFila.hoja } : {}),
      ...(origenFila ? { filaOrigen: origenFila.fila } : {})
    })
  }

  // Comprobar continuidad de saldos sin asumir si el extracto está ordenado
  // ascendente o descendente. Se acepta que el saldo corresponda a la fila
  // anterior o a la actual; nunca se eliminan movimientos por esta validación.
  let inconsistenciasSaldo = 0
  for (let i = 1; i < saldosConsecutivos.length; i++) {
    const anterior = saldosConsecutivos[i - 1]
    const actual = saldosConsecutivos[i]
    // No comparar a través de filas omitidas o saldos inválidos: no son adyacentes.
    if (actual.hoja !== anterior.hoja || actual.fila !== anterior.fila + 1) continue
    const diferencia = Math.round((actual.saldo - anterior.saldo) * 100) / 100
    const errorOrdenAscendente = Math.abs(diferencia - actual.monto)
    const errorOrdenDescendente = Math.abs(-diferencia - anterior.monto)
    if (Math.min(errorOrdenAscendente, errorOrdenDescendente) > 0.02) {
      inconsistenciasSaldo++
      advertencias.push(`Filas ${anterior.fila}-${actual.fila}: los saldos consecutivos varían ${diferencia.toFixed(2)}, pero los movimientos asociados son ${anterior.monto.toFixed(2)} y ${actual.monto.toFixed(2)}. Verifica filas omitidas, saldo inicial/final o columnas; ambos movimientos se conservaron.`)
    }
  }
  if (inconsistenciasSaldo > 0) {
    advertencias.push(`Control de integridad: ${inconsistenciasSaldo} salto(s) de saldo no cuadran con los movimientos contiguos. El archivo requiere revisión antes de considerar completa la importación.`)
  }

  if (filasConFechaInvalida > 0) {
    advertencias.push(`Se omitieron ${filasConFechaInvalida} fila(s) con fechas imposibles o vacías.`)
  }
  if (filasConFechaNoNormalizada > 0) {
    advertencias.push(`${filasConFechaNoNormalizada} movimiento(s) se conservaron con fecha no normalizada; requieren corrección manual y no participan en coincidencias automáticas.`)
  }
  if (duplicadosDetectados > 0) {
    advertencias.push(`Se detectaron ${duplicadosDetectados} posible(s) duplicado(s) por referencia, fecha e importe. Se conservaron para revisión; no se eliminaron automáticamente.`)
  }

  const controlesSaldo = metadatosSaldo.map(grupo => {
    const movimientosGrupo = movimientos.filter(movimiento => grupo.nombre
      ? movimiento.hojaOrigen === grupo.nombre
      : !movimiento.hojaOrigen)
    const resultado = grupo.ambiguo
      ? {
          estado: 'requiere_revision' as const,
          totalCreditos: Math.round(movimientosGrupo.filter(m => m.monto > 0).reduce((s, m) => s + m.monto, 0) * 100) / 100,
          totalDebitos: Math.round(movimientosGrupo.filter(m => m.monto < 0).reduce((s, m) => s + Math.abs(m.monto), 0) * 100) / 100,
          tolerancia: 0.02,
          motivo: 'Las etiquetas de saldo inicial/final están repetidas o tienen valores ambiguos en esta hoja.'
        }
      : verificarIntegridadSaldos(grupo.saldoInicial, grupo.saldoFinal, movimientosGrupo)
    return {
      ...(grupo.nombre ? { hoja: grupo.nombre } : {}),
      ...(grupo.filaSaldoInicial ? { filaSaldoInicial: grupo.filaSaldoInicial } : {}),
      ...(grupo.filaSaldoFinal ? { filaSaldoFinal: grupo.filaSaldoFinal } : {}),
      ...(grupo.saldoInicial !== undefined ? { saldoInicial: grupo.saldoInicial } : {}),
      ...(grupo.saldoFinal !== undefined ? { saldoFinal: grupo.saldoFinal } : {}),
      resultado
    }
  })
  controlesSaldo.forEach(control => {
    if (control.resultado.estado !== 'correcto') {
      advertencias.push(
        (control.hoja ? 'Hoja ' + control.hoja + ': ' : '') +
        'Control saldo inicial/final: ' + control.resultado.estado + '. ' + control.resultado.motivo
      )
    }
  })

  return {
    ok: movimientos.length > 0,
    banco: bancoDetectado,
    totalMovimientos: movimientos.length,
    filasLeidas,
    filasProcesadas,
    filasOmitidas,
    filasPendientes,
    filasConFechaInvalida,
    filasConFechaNoNormalizada,
    filasConImporteInvalido,
    filasAmbiguas,
    totalDebitos: Math.round(totalDebitos * 100) / 100,
    totalCreditos: Math.round(totalCreditos * 100) / 100,
    movimientos,
    advertencias,
    controlesSaldo
  }
}


/**
 * Limita un Libro Mayor general a la cuenta de Bancos y sus subcuentas.
 * Las filas sin código no se asumen bancarias: se excluyen y se contabilizan.
 */
export function detectarCodigosCuentaBancaria(
  cuentas: Array<{ codigo?: string; nombre?: string; tipo?: string }>
): string[] {
  const codigos = cuentas
    .filter(cuenta => {
      const nombre = normalizar(String(cuenta.nombre || ''))
      return cuenta.tipo === 'activo' &&
        (nombre.includes('banc') || nombre.includes('bank'))
    })
    .map(cuenta => String(cuenta.codigo || '').trim().match(/^\d+(?:\.\d+)+/)?.[0] || '')
    .filter(Boolean)
  return [...new Set(codigos)].sort()
}

/**
 * Filtra un Libro Mayor usando los códigos bancarios identificados en el plan
 * contable de la empresa. Acepta también las subcuentas de cada código.
 */
export function filtrarMovimientosCuentaBancaria<T extends { cuentaCodigo?: string; monto?: number }>(
  movimientos: T[],
  codigosCuentaBancaria: string[]
): {
  movimientos: T[]
  excluidos: number
  sinCodigo: number
  cuentas: string[]
  totalDebitos: number
  totalCreditos: number
} {
  const codigosBase = [...new Set(codigosCuentaBancaria
    .map(codigo => String(codigo || '').trim().match(/^\d+(?:\.\d+)+/)?.[0] || '')
    .filter(Boolean))]
  const seleccionados: T[] = []
  let sinCodigo = 0
  let excluidos = 0
  for (const movimiento of movimientos) {
    const codigo = String(movimiento.cuentaCodigo || '').trim().match(/^\d+(?:\.\d+)+/)?.[0] || ''
    if (!codigo) {
      sinCodigo++
      excluidos++
      continue
    }
    if (codigosBase.some(base => codigo === base || codigo.startsWith(base + '.'))) {
      seleccionados.push(movimiento)
    } else {
      excluidos++
    }
  }
  const totalDebitos = seleccionados.reduce((suma, item) => {
    const monto = Number(item.monto)
    return suma + (Number.isFinite(monto) && monto < 0 ? Math.abs(monto) : 0)
  }, 0)
  const totalCreditos = seleccionados.reduce((suma, item) => {
    const monto = Number(item.monto)
    return suma + (Number.isFinite(monto) && monto > 0 ? monto : 0)
  }, 0)
  const cuentas = [...new Set(seleccionados.map(item => String(item.cuentaCodigo || '').trim()).filter(Boolean))]
  return {
    movimientos: seleccionados,
    excluidos,
    sinCodigo,
    cuentas,
    totalDebitos: Math.round(totalDebitos * 100) / 100,
    totalCreditos: Math.round(totalCreditos * 100) / 100
  }
}

/**
 * Detecta si el Libro Mayor mezcla movimientos de una cuenta bancaria padre
 * con los de una o más subcuentas. Se compara el código, no su descripción.
 */
export function detectarCuentaPadreYSubcuentas(cuentas: string[]): boolean {
  const codigos = [...new Set(cuentas.map(cuenta => {
    const coincidencia = String(cuenta || '').replace(/\s+/g, '').match(/^(\d+(?:\.\d+)+)/)
    return coincidencia?.[1] || ''
  }).filter(Boolean))]
  const conjunto = new Set(codigos)
  return codigos.some(cuenta => {
    const prefijo = cuenta + '.'
    for (const otra of conjunto) {
      if (otra !== cuenta && otra.startsWith(prefijo)) return true
    }
    return false
  })
}

/**
 * Verifica que un lote contable corresponda como máximo a una subcuenta bancaria.
 * No intenta adivinar la relación entre extractos y cuentas: si hay más de una,
 * el llamador debe detener la conciliación y solicitar separación/asociación.
 */
export function evaluarCuentaContableUnica<T extends { cuentaCodigo?: string }>(
  movimientos: T[]
): { esUnica: boolean; cuentas: string[] } {
  const cuentas = [...new Set(
    movimientos
      .map(item => String(item.cuentaCodigo || '').trim())
      .filter(Boolean)
  )]
  return { esUnica: cuentas.length <= 1, cuentas }
}

/**
 * Detecta movimientos posiblemente repetidos entre archivos del mismo origen.
 * No elimina filas: dos pagos legítimos pueden coincidir en fecha, referencia e importe.
 */
export function detectarDuplicadosEntreArchivos(
  movimientos: Array<{
    fechaRaw?: string
    comprobante?: string
    montoNum?: number
    archivoOrigen?: string
  }>,
  etiqueta: string
): string[] {
  const archivosPorClave = new Map<string, Set<string>>()

  for (const movimiento of movimientos) {
    const referencia = normalizar(String(movimiento.comprobante || ''))
    const fecha = String(movimiento.fechaRaw || '').trim()
    const monto = Number(movimiento.montoNum)
    const archivo = String(movimiento.archivoOrigen || '').trim()
    if (!archivo || !fecha || !referencia || !Number.isFinite(monto)) continue
    // Referencias generadas por el parser no identifican una operación real.
    if (/^bco-(?:\d+|p\d+-f\d+)$/.test(referencia)) continue

    const clave = `${fecha}|${referencia}|${Math.round(monto * 100)}`
    const archivos = archivosPorClave.get(clave) || new Set<string>()
    archivos.add(archivo)
    archivosPorClave.set(clave, archivos)
  }

  let duplicados = 0
  for (const archivos of archivosPorClave.values()) {
    if (archivos.size > 1) duplicados += archivos.size - 1
  }
  return duplicados > 0
    ? [`${etiqueta}: se detectaron ${duplicados} posible(s) movimiento(s) repetido(s) entre archivos por fecha, referencia e importe. Se conservaron todos; verifica si son extractos solapados.`]
    : []
}
