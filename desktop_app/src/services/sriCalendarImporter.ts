import * as XLSX from 'xlsx'

export interface SriCalendarRow {
  obligacion: string
  descripcion: string
  formaPresentacion: string
  periodicidad: string
  mesCumplimiento: string
  tipoContribuyente: string
  baseLegal: string
  valoresOriginales: Record<string, string>
  /** Asociación orientativa; nunca activa obligaciones automáticamente. */
  sugerenciaResponsabilidad: 'iva' | 'retenciones' | 'ice' | 'ats' | 'impuestoRenta' | 'iessPatronal' | 'sin_asociacion'
  estadoAsociacion: 'pendiente_revision'
}

export interface SriCalendarImportResult {
  hoja: string
  encabezados: string[]
  filas: SriCalendarRow[]
  advertencias: string[]
}

const normalizar = (value: unknown) => String(value ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

const ALIASES: Record<keyof Omit<SriCalendarRow, 'valoresOriginales' | 'sugerenciaResponsabilidad' | 'estadoAsociacion'>, string[]> = {
  obligacion: ['obligacion', 'obligacion tributaria', 'impuesto'],
  descripcion: ['descripcion', 'detalle', 'nombre obligacion'],
  formaPresentacion: ['forma de presentacion', 'forma presentacion', 'formulario'],
  periodicidad: ['periodicidad', 'frecuencia'],
  mesCumplimiento: ['mes de cumplimiento', 'mes cumplimiento', 'mes'],
  tipoContribuyente: ['tipo de contribuyente', 'tipo contribuyente', 'contribuyente'],
  baseLegal: ['base legal', 'normativa', 'fundamento legal']
}

const findHeader = (headers: string[], aliases: string[]) =>
  headers.findIndex(header => aliases.includes(normalizar(header)))

/** Clasifica por texto explícito de la obligación, sin inferir responsabilidades. */
export function sugerirResponsabilidadSRI(texto: string): SriCalendarRow['sugerenciaResponsabilidad'] {
  const value = normalizar(texto)
  if (/\bats\b|anexo transaccional simplificado/.test(value)) return 'ats'
  if (/retencion|retenciones/.test(value)) return 'retenciones'
  if (/impuesto a los consumos especiales|\\bice\\b|formulario 105/.test(value)) return 'ice'
  if (/impuesto al valor agregado|\biva\b/.test(value)) return 'iva'
  if (/impuesto a la renta|declaracion de impuesto a la renta|formulario 101|formulario 102/.test(value)) return 'impuestoRenta'
  if (/iess|aporte patronal|seguridad social/.test(value)) return 'iessPatronal'
  return 'sin_asociacion'
}

export function parseSriCalendarWorkbook(buffer: ArrayBuffer): SriCalendarImportResult {
  if (!buffer.byteLength) throw new Error('El archivo está vacío.')
  if (buffer.byteLength > 15 * 1024 * 1024) throw new Error('El archivo supera el límite de 15 MB.')

  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false })
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName]
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', raw: false })
    const headerIndex = matrix.slice(0, 20).findIndex(row => {
      const headers = row.map(v => String(v ?? ''))
      return findHeader(headers, ALIASES.obligacion) >= 0 &&
        findHeader(headers, ALIASES.periodicidad) >= 0 &&
        findHeader(headers, ALIASES.mesCumplimiento) >= 0 &&
        findHeader(headers, ALIASES.tipoContribuyente) >= 0
    })
    if (headerIndex < 0) continue

    const headers = matrix[headerIndex].map(v => String(v ?? '').trim())
    const indexes = Object.fromEntries(
      (Object.keys(ALIASES) as Array<keyof typeof ALIASES>)
        .map(key => [key, findHeader(headers, ALIASES[key])])
    ) as Record<keyof typeof ALIASES, number>
    const filas: SriCalendarRow[] = []
    let filasOmitidas = 0
    for (const row of matrix.slice(headerIndex + 1)) {
      if (!row.some(value => String(value ?? '').trim())) continue
      const get = (key: keyof typeof ALIASES) => indexes[key] < 0 ? '' : String(row[indexes[key]] ?? '').trim()
      const obligacion = get('obligacion')
      const periodicidad = get('periodicidad')
      const mesCumplimiento = get('mesCumplimiento')
      const tipoContribuyente = get('tipoContribuyente')
      if (!obligacion || !periodicidad || !mesCumplimiento || !tipoContribuyente) {
        filasOmitidas++
        continue
      }
      const valoresOriginales: Record<string, string> = {}
      headers.forEach((header, index) => { if (header) valoresOriginales[header] = String(row[index] ?? '').trim() })
      filas.push({
        obligacion,
        descripcion: get('descripcion'),
        formaPresentacion: get('formaPresentacion'),
        periodicidad,
        mesCumplimiento,
        tipoContribuyente,
        baseLegal: get('baseLegal'),
        sugerenciaResponsabilidad: sugerirResponsabilidadSRI([obligacion, get('descripcion')].join(' ')),
        estadoAsociacion: 'pendiente_revision',
        valoresOriginales
      })
    }
    if (!filas.length) throw new Error('Se reconocieron los encabezados, pero no hay filas tributarias completas.')
    if (filas.length > 10000) throw new Error('El calendario contiene más de 10.000 filas; revisa el archivo.')
    return {
      hoja: sheetName,
      encabezados: headers,
      filas,
      advertencias: [
        'Importación estructurada guardada para revisión. Las asociaciones sugeridas son orientativas y no activan vencimientos. Confirma cada obligación y su regla de fecha antes de aplicarla.',
        ...(filasOmitidas > 0 ? [`Se omitieron ${filasOmitidas} filas no vacías por faltar obligación, periodicidad, mes de cumplimiento o tipo de contribuyente. Revisa el archivo original antes de usar este calendario.`] : [])
      ]
    }
  }
  throw new Error('No se reconoció la estructura oficial. Se requieren columnas de obligación, periodicidad, mes de cumplimiento y tipo de contribuyente.')
}
