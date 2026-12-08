/**
 * bankStatementParser.ts — Parser Universal Heurístico de Estados de Cuenta Bancarios
 * Detecta y procesa extractos de Banco Pichincha, Banco Guayaquil, Produbanco,
 * Banco del Pacífico, Cooperativas y formatos bancarios internacionales (CSV / TXT / Excel).
 */

import ExcelJS from 'exceljs'

export interface MovimientoBancarioParsed {
  id: string
  fecha: string
  referencia: string
  descripcion: string
  monto: number // Positivo = Abono/Depósito, Negativo = Débito/Egreso
  saldo?: number
  esGastoBancario: boolean
  bancoDetectado: string
}

export interface ParseBankStatementResult {
  ok: boolean
  banco: string
  totalMovimientos: number
  totalDebitos: number
  totalCreditos: number
  movimientos: MovimientoBancarioParsed[]
  advertencias: string[]
}

// Palabras clave para detectar gastos y comisiones del banco
const PATRONES_GASTO_BANCARIO = [
  'comision', 'comisión', 'cargo por', 'mantenimiento', 'costo por',
  'transferencia enviada', 'transf interbancaria', 'nota debito', 'nota de debito',
  'nd-', 'tarifa', 'emision cheque', 'emisión chequera', 'retencion iva banco',
  'retencion fuente banco', 'iva comision', 'servicios bancarios', 'spi recibido costo',
  'costo servicio', 'banca web servicio', 'tasa administrativa'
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
  if (typeof val === 'number') return isNaN(val) ? 0 : val
  if (!val) return 0
  let str = String(val).trim()
  // Eliminar signos de moneda o espacios
  str = str.replace(/[$€£\s]/g, '')

  // Si tiene formato latino: 1.250,50 -> reemplazar '.' por '' y ',' por '.'
  if (str.includes(',') && str.includes('.')) {
    if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
      str = str.replace(/\./g, '').replace(',', '.')
    } else {
      str = str.replace(/,/g, '')
    }
  } else if (str.includes(',')) {
    str = str.replace(',', '.')
  }

  const num = parseFloat(str)
  return isNaN(num) ? 0 : Math.round(num * 100) / 100
}

/**
 * Normaliza fechas variadas (DD/MM/YYYY, YYYY-MM-DD, DD-MM-YYYY)
 */
function parseFecha(val: any): string {
  if (!val) return ''
  if (val instanceof Date) {
    const d = String(val.getDate()).padStart(2, '0')
    const m = String(val.getMonth() + 1).padStart(2, '0')
    const y = val.getFullYear()
    return `${d}/${m}/${y}`
  }
  const s = String(val).trim()
  // ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const parts = s.substring(0, 10).split('-')
    return `${parts[2]}/${parts[1]}/${parts[0]}`
  }
  // DD/MM/YYYY o DD-MM-YYYY
  if (/^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}/.test(s)) {
    return s.replace(/-/g, '/')
  }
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

/**
 * Parsea un archivo de extracto bancario (CSV, TXT, XLSX o XLS)
 */
export async function parsearEstadoCuentaBancario(file: File): Promise<ParseBankStatementResult> {
  const extension = file.name.split('.').pop()?.toLowerCase() || ''
  const advertencias: string[] = []

  let rawRows: any[][] = []
  let fullTextHeader = file.name

  if (extension === 'xlsx' || extension === 'xls') {
    // Parser Excel con ExcelJS
    const buffer = await file.arrayBuffer()
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(buffer)
    const worksheet = workbook.worksheets[0]
    if (!worksheet) {
      return { ok: false, banco: 'Desconocido', totalMovimientos: 0, totalDebitos: 0, totalCreditos: 0, movimientos: [], advertencias: ['El archivo Excel está vacío.'] }
    }

    worksheet.eachRow({ includeEmpty: false }, (row) => {
      const values = (row.values as any[]) || []
      // values[0] suele ser undefined en ExcelJS (1-indexed)
      rawRows.push(values.slice(1))
    })
  } else {
    // Parser CSV / TXT
    const text = await file.text()
    fullTextHeader += ' ' + text.substring(0, 1000)

    // Detectar delimitador (, ; \t |)
    const lineas = text.split(/\r?\n/).filter(l => l.trim().length > 0)
    if (lineas.length === 0) {
      return { ok: false, banco: 'Desconocido', totalMovimientos: 0, totalDebitos: 0, totalCreditos: 0, movimientos: [], advertencias: ['El archivo de texto está vacío.'] }
    }

    const firstSample = lineas.slice(0, 5).join('\n')
    let sep = ','
    const counts = {
      ';': (firstSample.match(/;/g) || []).length,
      ',': (firstSample.match(/,/g) || []).length,
      '\t': (firstSample.match(/\t/g) || []).length,
      '|': (firstSample.match(/\|/g) || []).length,
    }
    if (counts[';'] > counts[','] && counts[';'] > counts['\t']) sep = ';'
    else if (counts['\t'] > counts[',']) sep = '\t'
    else if (counts['|'] > counts[',']) sep = '|'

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
      if (colMonto === -1 && (cell === 'monto' || cell === 'valor' || cell === 'importe' || cell === 'amount')) {
        colMonto = c
      }
      if (colSaldo === -1 && cell.includes('saldo')) {
        colSaldo = c
      }
    }

    if (colFecha !== -1 && (colDesc !== -1 || colMonto !== -1 || colDebito !== -1)) {
      headerIndex = r
      break
    }
  }

  // Si no se encontró fila de cabecera formal, inferir columnas por posición
  if (headerIndex === -1) {
    headerIndex = 0
    colFecha = 0
    colRef = 1
    colDesc = 2
    colMonto = 3
    advertencias.push('No se detectaron cabeceras explícitas; se usó la distribución estándar.')
  }

  const movimientos: MovimientoBancarioParsed[] = []
  let totalDebitos = 0
  let totalCreditos = 0

  for (let r = headerIndex + 1; r < rawRows.length; r++) {
    const row = rawRows[r]
    if (!row || row.length === 0) continue

    const rawFecha = row[colFecha]
    if (!rawFecha) continue
    const fecha = parseFecha(rawFecha)
    if (!fecha || fecha.length < 5) continue

    const referencia = colRef !== -1 && row[colRef] ? String(row[colRef]).trim() : `BCO-${r}`
    const descripcion = colDesc !== -1 && row[colDesc] ? String(row[colDesc]).trim() : 'Movimiento Bancario'

    let monto = 0

    if (colDebito !== -1 && colCredito !== -1) {
      const d = parseMonto(row[colDebito])
      const c = parseMonto(row[colCredito])
      if (d > 0) {
        monto = -Math.abs(d)
      } else if (c > 0) {
        monto = Math.abs(c)
      } else {
        continue
      }
    } else if (colMonto !== -1) {
      monto = parseMonto(row[colMonto])
      if (monto === 0) continue
    } else {
      continue
    }

    const saldo = colSaldo !== -1 ? parseMonto(row[colSaldo]) : undefined

    if (monto < 0) totalDebitos += Math.abs(monto)
    else totalCreditos += monto

    // Detectar si es gasto bancario
    const descNorm = normalizar(descripcion)
    const esGastoBancario = monto < 0 && PATRONES_GASTO_BANCARIO.some(p => descNorm.includes(p))

    movimientos.push({
      id: `mov-${r}-${Date.now()}`,
      fecha,
      referencia,
      descripcion,
      monto,
      saldo,
      esGastoBancario,
      bancoDetectado
    })
  }

  return {
    ok: movimientos.length > 0,
    banco: bancoDetectado,
    totalMovimientos: movimientos.length,
    totalDebitos: Math.round(totalDebitos * 100) / 100,
    totalCreditos: Math.round(totalCreditos * 100) / 100,
    movimientos,
    advertencias
  }
}
