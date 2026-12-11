import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import {
  buildSriTaxEvents,
  getSriNinthRucDigit,
  parseSriCalendarFile,
  sriRuleMatchesCompany
} from './sriTaxCalendar'

describe('SRI tax calendar importer', () => {
  it('extracts the ninth digit only from a 13-digit RUC', () => {
    expect(getSriNinthRucDigit('1790012345001')).toBe(4)
    expect(getSriNinthRucDigit('1790012345')).toBeNull()
    expect(getSriNinthRucDigit('')).toBeNull()
  })

  it('matches only explicit taxpayer type and regime conditions', () => {
    const rule = { taxpayerType: 'Sociedad', regime: 'Régimen General' }
    expect(sriRuleMatchesCompany(rule, {
      categoriaNegocio: 'Sociedad',
      regimen: 'Régimen General'
    })).toBe(true)
    expect(sriRuleMatchesCompany(rule, {
      categoriaNegocio: 'Persona Natural Obligada',
      regimen: 'Régimen General'
    })).toBe(false)
    expect(sriRuleMatchesCompany(rule, {
      categoriaNegocio: 'Sociedad',
      regimen: 'RIMPE Emprendedor'
    })).toBe(false)
  })

  it('parses official spreadsheet columns and ignores incomplete rows', async () => {
    const worksheet = XLSX.utils.aoa_to_sheet([
      ['Obligación Tributaria', 'Descripción', 'Forma de presentación', 'Periodicidad', 'Mes de cumplimiento', 'Tipo de contribuyente', 'Base legal', 'Régimen'],
      ['IVA', 'Declaración del IVA', 'Formulario web', 'Mensual', 'Mes siguiente', 'Sociedad', 'LRTI art. 67', 'Régimen General'],
      ['Fila incompleta', '', '', '', '', '', '', '']
    ])
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Calendario')
    const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' })
    const file = new File([bytes], 'calendario-sri.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    })

    const preview = await parseSriCalendarFile(file, 2026)
    expect(preview.rules).toHaveLength(1)
    expect(preview.rules[0].obligation).toBe('IVA')
    expect(preview.rules[0].frequency).toBe('Mensual')
    expect(preview.rules[0].taxpayerType).toBe('Sociedad')
    expect(preview.warnings.length).toBeGreaterThan(0)
    expect(preview.errors).toHaveLength(0)
  })

  it('generates a deadline only for a matching company and imported compliance month', () => {
    const rule = {
      id: 'sri-iva-sociedades',
      obligation: 'IVA mensual',
      description: 'Declaración de IVA',
      filingMethod: 'Formulario web',
      frequency: 'Mensual',
      complianceMonths: ['Abril'],
      taxpayerType: 'Sociedades',
      legalBasis: 'LRTI',
      regime: 'Régimen General',
      sourceYear: 2026,
      sourceFileName: 'calendario.xlsx',
      sourceUrl: 'https://www.sri.gob.ec/calendario-responsabilidades-tributarias'
    }
    const company = {
      id: '1',
      nombre: 'Empresa sintética',
      ruc: '1790012345001',
      tipo: 'sociedad' as const,
      categoriaNegocio: 'Sociedad',
      regimen: 'Régimen General'
    }

    const events = buildSriTaxEvents([rule], [company], new Date(2026, 3, 1))
    expect(events).toHaveLength(1)
    expect(events[0].date.getFullYear()).toBe(2026)
    expect(events[0].date.getMonth()).toBe(3)
    expect(events[0].date.getDate()).toBe(16)
    expect(events[0].description).toContain('LRTI')
  })

  it('moves a weekend deadline to the last business day when rollover crosses month', () => {
    const rule = {
      id: 'sri-iva-month-end',
      obligation: 'IVA mensual',
      description: 'Declaración de IVA',
      filingMethod: 'Formulario web',
      frequency: 'Mensual',
      complianceMonths: ['Febrero'],
      taxpayerType: 'Sociedades',
      legalBasis: 'LRTI',
      regime: '',
      sourceYear: 2026,
      sourceFileName: 'calendario.xlsx',
      sourceUrl: 'https://www.sri.gob.ec/calendario-responsabilidades-tributarias'
    }
    const company = {
      id: '3',
      nombre: 'Empresa sintética',
      ruc: '1790012300001',
      tipo: 'sociedad' as const,
      categoriaNegocio: 'Sociedad',
      regimen: 'Régimen General'
    }
    const events = buildSriTaxEvents([rule], [company], new Date(2026, 1, 1))
    expect(events).toHaveLength(1)
    expect(events[0].date.getDate()).toBe(27)
    expect(events[0].date.getMonth()).toBe(1)
  })

  it('uses the special-taxpayer ninth-day deadline for income tax', () => {
    const rule = {
      id: 'sri-ir-especial',
      obligation: 'Impuesto a la Renta',
      description: 'Declaración anual',
      filingMethod: 'Formulario web',
      frequency: 'Anual',
      complianceMonths: ['Abril'],
      taxpayerType: 'Contribuyentes especiales',
      legalBasis: 'LRTI',
      regime: '',
      sourceYear: 2026,
      sourceFileName: 'calendario.xlsx',
      sourceUrl: 'https://www.sri.gob.ec/calendario-responsabilidades-tributarias'
    }
    const company = {
      id: '2',
      nombre: 'Contribuyente especial sintético',
      ruc: '1790012345001',
      tipo: 'sociedad' as const,
      categoriaNegocio: 'Contribuyente Especial',
      regimen: 'Régimen General'
    }
    const events = buildSriTaxEvents([rule], [company], new Date(2026, 3, 1))
    expect(events).toHaveLength(1)
    expect(events[0].date.getDate()).toBe(9)
  })

  it('does not auto-import a PDF through heuristic OCR', async () => {
    const file = new File(['contenido'], 'calendario.pdf', { type: 'application/pdf' })
    const preview = await parseSriCalendarFile(file, 2026)
    expect(preview.rules).toHaveLength(0)
    expect(preview.errors[0]).toContain('requiere transcripción/revisión manual')
  })
})
