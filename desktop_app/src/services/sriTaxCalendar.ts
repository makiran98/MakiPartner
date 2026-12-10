/**
 * Importador estructurado del Calendario de Responsabilidades Tributarias del SRI.
 *
 * La página oficial del SRI publica un archivo con obligación, descripción,
 * forma de presentación, periodicidad, mes de cumplimiento, tipo de contribuyente
 * y base legal. Este módulo conserva esos campos y no deduce fechas desde
 * números sueltos ni activa reglas sin revisión.
 */
import * as XLSX from 'xlsx'
import type { ClientData, TaxEvent, TaxEventType } from '../countries/types'

export const SRI_CALENDAR_SOURCE =
  'https://www.sri.gob.ec/calendario-responsabilidades-tributarias'

export interface SriCalendarRule {
  id: string
  obligation: string
  description: string
  filingMethod: string
  frequency: string
  complianceMonths: string[]
  taxpayerType: string
  legalBasis: string
  regime: string
  sourceYear: number
  sourceFileName: string
  sourceUrl: string
}

export interface SriCalendarImportPreview {
  rules: SriCalendarRule[]
  errors: string[]
  warnings: string[]
  sheetNames: string[]
}

const HEADER_ALIASES: Record<keyof Pick<SriCalendarRule,
  'obligation' | 'description' | 'filingMethod' | 'frequency' |
  'complianceMonths' | 'taxpayerType' | 'legalBasis' | 'regime'>, string[]> = {
  obligation: ['obligacion tributaria', 'obligacion', 'nombre de la obligacion'],
  description: ['descripcion', 'detalle', 'descripcion de la obligacion'],
  filingMethod: ['forma de presentacion', 'forma presentacion', 'medio de presentacion'],
  frequency: ['periodicidad', 'frecuencia'],
  complianceMonths: ['mes de cumplimiento', 'mes cumplimiento', 'mes de presentacion', 'mes'],
  taxpayerType: ['tipo de contribuyente', 'tipo contribuyente', 'contribuyente'],
  legalBasis: ['base legal', 'fundamento legal', 'normativa legal'],
  regime: ['regimen', 'regimen tributario']
}

function normalize(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function findColumn(headers: string[], field: keyof typeof HEADER_ALIASES): number {
  const aliases = HEADER_ALIASES[field].map(normalize)
  return headers.findIndex(header => aliases.includes(normalize(header)))
}

function splitMonths(value: unknown): string[] {
  const raw = String(value ?? '').trim()
  if (!raw) return []
  return [...new Set(raw.split(/[,;|\\/]+/).map(part => part.trim()).filter(Boolean))]
}

function stableId(parts: string[]): string {
  const normalized = parts.map(normalize).join('|')
  let hash = 2166136261
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return `sri-${(hash >>> 0).toString(16)}`
}

/**
 * Lee XLS/XLSX/CSV del SRI y produce una vista previa.
 * Los PDF se conservan como documento de referencia y requieren revisión manual:
 * no se aplican reglas a partir de extracción OCR heurística.
 */
export async function parseSriCalendarFile(
  file: File,
  sourceYear: number
): Promise<SriCalendarImportPreview> {
  const extension = file.name.toLowerCase().split('.').pop()
  if (!['xlsx', 'xls', 'csv'].includes(extension || '')) {
    return {
      rules: [],
      errors: ['Formato no estructurado. Para importar reglas automáticamente utiliza XLSX, XLS o CSV descargado del SRI. El PDF puede conservarse como respaldo, pero requiere transcripción/revisión manual.'],
      warnings: [],
      sheetNames: []
    }
  }

  const bytes = await file.arrayBuffer()
  const workbook = XLSX.read(bytes, { type: 'array', raw: false })
  const rules: SriCalendarRule[] = []
  const errors: string[] = []
  const warnings: string[] = []

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName]
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      raw: false,
      defval: ''
    })
    if (matrix.length < 2) continue

    // Buscar la primera fila que contenga al menos obligación y periodicidad.
    const headerIndex = matrix.findIndex(row => {
      const headers = row.map(value => String(value ?? ''))
      return findColumn(headers, 'obligation') >= 0 &&
        findColumn(headers, 'frequency') >= 0
    })
    if (headerIndex < 0) {
      warnings.push(`Hoja "${sheetName}": no se identificó una fila de encabezados compatible.`)
      continue
    }

    const headers = matrix[headerIndex].map(value => String(value ?? ''))
    const columns = {
      obligation: findColumn(headers, 'obligation'),
      description: findColumn(headers, 'description'),
      filingMethod: findColumn(headers, 'filingMethod'),
      frequency: findColumn(headers, 'frequency'),
      complianceMonths: findColumn(headers, 'complianceMonths'),
      taxpayerType: findColumn(headers, 'taxpayerType'),
      legalBasis: findColumn(headers, 'legalBasis'),
      regime: findColumn(headers, 'regime')
    }

    for (let rowIndex = headerIndex + 1; rowIndex < matrix.length; rowIndex++) {
      const row = matrix[rowIndex]
      const value = (key: keyof typeof columns) =>
        columns[key] >= 0 ? String(row[columns[key]] ?? '').trim() : ''

      const obligation = value('obligation')
      const frequency = value('frequency')
      const taxpayerType = value('taxpayerType')
      const months = splitMonths(value('complianceMonths'))

      // Filas vacías o títulos intermedios no son reglas.
      if (!obligation && !frequency) continue
      if (!obligation || !frequency || !taxpayerType || months.length === 0) {
        warnings.push(`Hoja "${sheetName}", fila ${rowIndex + 1}: fila incompleta; se excluyó de la vista previa.`)
        continue
      }

      const rule: SriCalendarRule = {
        id: stableId([String(sourceYear), obligation, frequency, taxpayerType, months.join(',')]),
        obligation,
        description: value('description'),
        filingMethod: value('filingMethod'),
        frequency,
        complianceMonths: months,
        taxpayerType,
        legalBasis: value('legalBasis'),
        regime: value('regime'),
        sourceYear,
        sourceFileName: file.name,
        sourceUrl: SRI_CALENDAR_SOURCE
      }
      rules.push(rule)
    }
  }

  if (rules.length === 0) {
    errors.push('No se encontraron filas tributarias completas. Verifica que el archivo corresponda al calendario oficial del SRI y que incluya obligación, periodicidad, mes de cumplimiento y tipo de contribuyente.')
  }

  const unique = new Map<string, SriCalendarRule>()
  for (const rule of rules) unique.set(rule.id, rule)

  return {
    rules: [...unique.values()],
    errors,
    warnings,
    sheetNames: workbook.SheetNames
  }
}

/**
 * No intenta adivinar el régimen cuando el archivo no lo especifica.
 * Un match automático exige tipo de contribuyente y, si la regla declara
 * régimen, coincidencia exacta con el régimen de Mis Empresas.
 */
export function sriRuleMatchesCompany(
  rule: Pick<SriCalendarRule, 'taxpayerType' | 'regime'>,
  company: { categoriaNegocio?: string; tipo?: string; regimen?: string }
): boolean {
  const companyType = normalize(company.categoriaNegocio || company.tipo)
  const ruleType = normalize(rule.taxpayerType)
  if (!companyType || !ruleType) return false

  const singular = (value: string) => value.replace(/\\bpersonas\\b/g, 'persona').replace(/\\bsociedades\\b/g, 'sociedad').replace(/s$/, '')
  const companyKind = singular(companyType)
  const ruleKind = singular(ruleType)
  const typeMatches = companyKind === ruleKind ||
    (ruleKind.includes('sociedad') && companyKind.includes('sociedad')) ||
    (ruleKind.includes('persona natural') && companyKind.includes('persona natural')) ||
    (ruleKind.includes('contribuyente especial') && companyKind.includes('contribuyente especial')) ||
    (ruleKind.includes('rimpe') && normalize(company.regimen).includes('rimpe'))
  if (!typeMatches) return false

  const ruleRegime = normalize(rule.regime)
  if (!ruleRegime) return true

  const companyRegime = normalize(company.regimen)
  return Boolean(companyRegime && (companyRegime === ruleRegime ||
    companyRegime.includes(ruleRegime) || ruleRegime.includes(companyRegime)))
}

/** Devuelve el noveno dígito sólo si el RUC tiene 13 dígitos numéricos. */
export function getSriNinthRucDigit(ruc: string): number | null {
  const clean = String(ruc ?? '').replace(/\D/g, '')
  if (!/^\d{13}$/.test(clean)) return null
  return Number(clean.charAt(8))
}


const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
]
const DUE_DAYS_BY_NINTH_DIGIT: Record<number, number> = {
  1: 10, 2: 12, 3: 14, 4: 16, 5: 18,
  6: 20, 7: 22, 8: 24, 9: 26, 0: 28
}

function monthsInRule(rule: SriCalendarRule): number[] {
  const raw = normalize(rule.complianceMonths.join(' '))
  return MONTHS.flatMap((month, index) => raw.includes(month) ? [index] : [])
}

function nextBusinessDay(date: Date): Date {
  const adjusted = new Date(date)
  const dueMonth = adjusted.getMonth()
  while (adjusted.getDay() === 0 || adjusted.getDay() === 6) {
    adjusted.setDate(adjusted.getDate() + 1)
    // El SRI establece que, si el traslado cae en el mes siguiente,
    // el vencimiento pasa al último día hábil del mes de cumplimiento.
    if (adjusted.getMonth() !== dueMonth) {
      adjusted.setDate(0)
      while (adjusted.getDay() === 0 || adjusted.getDay() === 6) {
        adjusted.setDate(adjusted.getDate() - 1)
      }
      break
    }
  }
  return adjusted
}

function previousBusinessDay(date: Date): Date {
  const adjusted = new Date(date)
  while (adjusted.getDay() === 0 || adjusted.getDay() === 6) {
    adjusted.setDate(adjusted.getDate() - 1)
  }
  return adjusted
}

function eventTypeForRule(rule: SriCalendarRule): TaxEventType {
  const text = normalize(`${rule.obligation} ${rule.description}`)
  if (text.includes('iess') || text.includes('seguridad social')) return 'social'
  if (text.includes('nomina') || text.includes('decimo')) return 'payroll'
  if (text.includes('ats') || text.includes('anexo') || text.includes('reporte')) return 'reporting'
  if (text.includes('renta') || text.includes('impuesto a la renta')) return 'income'
  return 'principal'
}

/**
 * Construye los vencimientos del mes visible usando exclusivamente reglas
 * importadas. No infiere obligaciones para empresas cuyo tipo/régimen no
 * coincide. El ajuste de fines de semana sigue la regla general del SRI;
 * feriados locales y prórrogas extraordinarias requieren calendario oficial
 * específico o revisión del contador.
 */
export function buildSriTaxEvents(
  rules: SriCalendarRule[],
  companies: Array<ClientData & { categoriaNegocio?: string; regimen?: string }>,
  currentMonth: Date,
  doneEvents: string[] = []
): TaxEvent[] {
  const year = currentMonth.getFullYear()
  const month = currentMonth.getMonth()
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const events: TaxEvent[] = []

  for (const company of companies) {
    const ninthDigit = getSriNinthRucDigit(company.ruc)
    if (ninthDigit === null) continue

    for (const rule of rules) {
      if (!sriRuleMatchesCompany(rule, company)) continue

      const frequency = normalize(rule.frequency)
      const rawMonths = normalize(rule.complianceMonths.join(' '))
      const isUnambiguousMonthly = frequency.includes('mensual') &&
        !frequency.includes('semestral') && !frequency.includes('trimestral')
      const isMonthlyFollowingMonth = isUnambiguousMonthly && rawMonths.includes('mes siguiente')
      const ruleMonths = monthsInRule(rule)
      const appliesThisMonth = isMonthlyFollowingMonth || ruleMonths.includes(month)
      if (!appliesThisMonth) continue

      const isSpecialIncomeReturn =
        normalize(company.categoriaNegocio || '').includes('contribuyente especial') &&
        normalize(rule.obligation).includes('renta')
      const day = isSpecialIncomeReturn ? 9 : DUE_DAYS_BY_NINTH_DIGIT[ninthDigit]
      const baseDueDate = new Date(year, month, day)
      const dueDate = isSpecialIncomeReturn
        ? previousBusinessDay(baseDueDate)
        : nextBusinessDay(baseDueDate)
      const daysLeft = Math.ceil((dueDate.getTime() - today.getTime()) / 86400000)
      const id = `sri-${company.id}-${rule.id}-${year}-${String(month + 1).padStart(2, '0')}`
      const status: TaxEvent['status'] = doneEvents.includes(id)
        ? 'done'
        : daysLeft < 0 ? 'overdue' : daysLeft <= 7 ? 'due_soon' : 'pending'

      const period = isMonthlyFollowingMonth
        ? `Período anterior: ${MONTHS[(month + 11) % 12]} ${month === 0 ? year - 1 : year}`
        : `Cumplimiento: ${MONTHS[month]} ${year}`
      const specialNote = dueDate.getDate() !== day
        ? ' Fecha ajustada por fin de semana; verificar también feriados locales y resoluciones de prórroga.'
        : ' Verificar feriados locales y resoluciones de prórroga antes de presentar.'
      const description = [
        rule.description,
        `Periodicidad: ${rule.frequency}.`,
        `Forma de presentación: ${rule.filingMethod || 'No especificada'}.`,
        `Base legal: ${rule.legalBasis || 'No especificada'}.`,
        period + '.',
        `Vencimiento calculado con noveno dígito ${ninthDigit} del RUC.`,
        specialNote
      ].filter(Boolean).join(' ')

      events.push({
        id,
        client: company,
        type: eventTypeForRule(rule),
        title: rule.obligation,
        date: dueDate,
        status,
        daysLeft,
        description
      })
    }
  }

  return events.sort((a, b) => a.date.getTime() - b.date.getTime())
}
