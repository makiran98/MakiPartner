import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { parseSriCalendarWorkbook, sugerirResponsabilidadSRI } from './sriCalendarImporter'

function workbookBuffer(rows: unknown[][]): ArrayBuffer {
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), 'Calendario')
  const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
  return bytes
}

describe('importador estructurado del calendario SRI', () => {
  it('reconoce encabezados oficiales con tildes y conserva la base legal', () => {
    const result = parseSriCalendarWorkbook(workbookBuffer([
      ['Calendario de obligaciones tributarias'],
      ['Obligación', 'Descripción', 'Forma de presentación', 'Periodicidad', 'Mes de cumplimiento', 'Tipo de contribuyente', 'Base legal'],
      ['IVA', 'Declaración del IVA', 'Formulario 104', 'Mensual', 'Mes subsiguiente', 'Sociedades', 'Ley de Régimen Tributario Interno']
    ]))
    expect(result.filas).toHaveLength(1)
    expect(result.filas[0].obligacion).toBe('IVA')
    expect(result.filas[0].baseLegal).toContain('Ley')
    expect(result.filas[0].sugerenciaResponsabilidad).toBe('iva')
    expect(result.filas[0].estadoAsociacion).toBe('pendiente_revision')
    expect(result.advertencias.length).toBeGreaterThan(0)
  })

  it('sugiere asociaciones explícitas sin convertirlas en obligaciones confirmadas', () => {
    expect(sugerirResponsabilidadSRI('Anexo Transaccional Simplificado')).toBe('ats')
    expect(sugerirResponsabilidadSRI('Retenciones en la fuente')).toBe('retenciones')
    expect(sugerirResponsabilidadSRI('Impuesto a la Renta')).toBe('impuestoRenta')
    expect(sugerirResponsabilidadSRI('Declaración de impuesto a la renta')).toBe('impuestoRenta')
    expect(sugerirResponsabilidadSRI('Renta de un local comercial')).toBe('sin_asociacion')
    expect(sugerirResponsabilidadSRI('Arrendamiento con renta mensual')).toBe('sin_asociacion')
    expect(sugerirResponsabilidadSRI('Obligación no identificada')).toBe('sin_asociacion')
  })

  it('reconoce ICE como sugerencia de responsabilidad sin activarla', () => {
    expect(sugerirResponsabilidadSRI('Impuesto a los Consumos Especiales - Formulario 105')).toBe('ice')
    const result = parseSriCalendarWorkbook(workbookBuffer([
      ['Obligación', 'Periodicidad', 'Mes de cumplimiento', 'Tipo de contribuyente'],
      ['ICE Formulario 105', 'Mensual', 'Mes siguiente', 'Sociedades']
    ]))
    expect(result.filas[0].sugerenciaResponsabilidad).toBe('ice')
    expect(result.filas[0].estadoAsociacion).toBe('pendiente_revision')
  })

  it('advierte cuando omite filas tributarias incompletas en una hoja reconocida', () => {
    const result = parseSriCalendarWorkbook(workbookBuffer([
      ['Obligación', 'Periodicidad', 'Mes de cumplimiento', 'Tipo de contribuyente'],
      ['IVA', 'Mensual', 'Mes subsiguiente', 'Sociedades'],
      ['Retenciones', '', 'Mes siguiente', 'Sociedades'],
      ['ATS', 'Mensual', 'Mes subsiguiente', '']
    ]))
    expect(result.filas).toHaveLength(1)
    expect(result.advertencias.some(item => item.includes('Se omitieron 2 filas'))).toBe(true)
  })

  it('rechaza hojas que no tienen los campos mínimos para identificar vencimientos', () => {
    expect(() => parseSriCalendarWorkbook(workbookBuffer([
      ['Obligación', 'Periodicidad'],
      ['IVA', 'Mensual']
    ]))).toThrow(/No se reconoció la estructura oficial/)
  })

  it('rechaza archivos vacíos y mayores al límite', () => {
    expect(() => parseSriCalendarWorkbook(new ArrayBuffer(0))).toThrow(/vacío/)
    expect(() => parseSriCalendarWorkbook(new ArrayBuffer(15 * 1024 * 1024 + 1))).toThrow(/15 MB/)
  })
})
