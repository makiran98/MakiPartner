import { afterEach, describe, expect, it, vi } from 'vitest'
import * as XLSX from 'xlsx'
import { parsearCatastroSRIWorkbook, importarCatastroCSV, obtenerCatastroCompleto, agregarAlCatastro, buscarRegistrosRuc, identificadorRegistroCatastro, combinarRegistrosCatastro } from './catastroSRI'

function workbookBuffer(rows: unknown[][]): ArrayBuffer {
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), 'Catastro')
  return XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
}

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('catastro SRI', () => {
  it('importa el XLS oficial por sus encabezados y conserva resolución, fecha y detalle', () => {
    const rows = parsearCatastroSRIWorkbook(workbookBuffer([
      ['CATASTRO DE EMPRESAS INEXISTENTES'],
      ['NRO_CONTRIBUYENTE', 'NUMERO_RUC', 'RAZON_SOCIAL', 'RESOLUCION_CALIFICACION', 'FECHA_NOTIFICACION_RESOLUCION', 'DETALLE_CALIFICACION'],
      [1, '0993367110001', 'SOCIEDAD DE PRUEBA S.A.', 'DIZ8-DIRACSC-2026-0000002-M', '27/2/2026', 'EMPRESA FANTASMA O SUPUESTA']
    ]))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      ruc: '0993367110001',
      razonSocial: 'SOCIEDAD DE PRUEBA S.A.',
      numeroResolucion: 'DIZ8-DIRACSC-2026-0000002-M',
      fechaPublicacion: '27/2/2026',
      motivo: 'EMPRESA FANTASMA O SUPUESTA',
      fuente: 'SRI'
    })
  })

  it('conserva los campos de estado, vigencia, reactivación e impugnación del XLS oficial', () => {
    const rows = parsearCatastroSRIWorkbook(workbookBuffer([
      ['NRO_CONTRIBUYENTE','NUMERO_RUC','RAZON_SOCIAL','TIPO_CONTRIBUYENTE','ZONA','FECHA_INICIO_CALIFICACION','FECHA_FIN_CALIFICACION','ESTADO_RUC','RESOLUCION_SENTENCIA_BAJA','FECHA_RESOLUCION_SENTENCIA_BAJA','OFICIO_REACTIVACION_RUC','FECHA_NOTIFICACION_REACTIVACION','ACEPTA_RECHAZA','FECHA_REACTIVACION_RUC','INSTANCIA_IMPUGNACION','ESTADO_IMPUGNACION'],
      [7,'0993367110001','SOCIEDAD DE PRUEBA S.A.','SOCIEDAD','8','01/01/2026','31/12/2026','ACTIVO','RES-BAJA-1','10/02/2026','OF-REACT-1','11/02/2026','ACEPTA','12/02/2026','ADMINISTRATIVA','RESUELTA']
    ]))
    expect(rows[0]).toMatchObject({ nroContribuyente:'7', tipoContribuyente:'SOCIEDAD', zona:'8', fechaInicioCalificacion:'01/01/2026', fechaFinCalificacion:'31/12/2026', estadoRuc:'ACTIVO', resolucionSentenciaBaja:'RES-BAJA-1', fechaResolucionSentenciaBaja:'10/02/2026', oficioReactivacionRuc:'OF-REACT-1', fechaNotificacionReactivacion:'11/02/2026', aceptaRechaza:'ACEPTA', fechaReactivacionRuc:'12/02/2026', instanciaImpugnacion:'ADMINISTRATIVA', estadoImpugnacion:'RESUELTA' })
  })

  it('rechaza libros vacíos, sin encabezados oficiales o sin RUC válido', () => {
    expect(() => parsearCatastroSRIWorkbook(new ArrayBuffer(0))).toThrow(/vacío/)
    expect(() => parsearCatastroSRIWorkbook(workbookBuffer([['RUC','NOMBRE'],['123','X']]))).toThrow(/No se reconocieron/)
    expect(() => parsearCatastroSRIWorkbook(workbookBuffer([
      ['NUMERO_RUC','RAZON_SOCIAL'],['123','X']
    ]))).toThrow(/no hay registros RUC válidos/)
  })

  it('no inventa resolución ni fecha en la importación CSV local', () => {
    const csv = ['RUC;RAZON_SOCIAL;RESOLUCION;FECHA;MOTIVO', '0993367110001;SOCIEDAD LOCAL;;;'].join(String.fromCharCode(10))
    const count = importarCatastroCSV(csv)
    expect(count).toBe(1)
    const imported = obtenerCatastroCompleto()[0]
    expect(imported).toMatchObject({
      ruc: '0993367110001',
      fuente: 'local',
      motivo: 'Registro importado localmente'
    })
    // JSON omite propiedades undefined al persistir en localStorage; la lectura
    // debe seguir devolviendo undefined y nunca fabricar resolución o fecha.
    expect(imported.numeroResolucion).toBeUndefined()
    expect(imported.fechaPublicacion).toBeUndefined()
  })

  it('conserva varias resoluciones históricas del mismo RUC y evita duplicados documentales', () => {
    const ruc = '0993367110001'
    const first = { ruc, razonSocial: 'SOCIEDAD PRUEBA S.A.', numeroResolucion: 'RES-001', fechaPublicacion: '01/01/2025', motivo: 'Calificación', fuente: 'SRI' as const }
    const second = { ...first, numeroResolucion: 'RES-002', fechaPublicacion: '01/03/2026', motivo: 'Nueva actuación' }
    expect(agregarAlCatastro([first, second])).toBe(2)
    expect(agregarAlCatastro([first, second])).toBe(0)
    const records = buscarRegistrosRuc(ruc)
    expect(records).toHaveLength(2)
    expect(records.map(record => record.numeroResolucion)).toEqual(['RES-001', 'RES-002'])
  })

  it('identifica cada actuación con todos sus campos fuente y excluye la fecha de importación', () => {
    const base = { ruc: '0993367110001', razonSocial: 'SOCIEDAD PRUEBA S.A.', numeroResolucion: 'RES-001', fechaPublicacion: '01/01/2025', motivo: 'Calificación', fuente: 'SRI' as const }
    const distintoEstado = { ...base, estadoRuc: 'ACTIVO' }
    expect(identificadorRegistroCatastro(base)).not.toBe(identificadorRegistroCatastro(distintoEstado))
    expect(identificadorRegistroCatastro({ ...base, importadoEn: '2026-12-15T00:00:00Z' }))
      .toBe(identificadorRegistroCatastro({ ...base, importadoEn: '2026-12-16T00:00:00Z' }))
  })

  it('combina catastro base y registros importados por documento, sin descartar RUC repetidos', () => {
    const base = [{ ruc: '0993367110001', razonSocial: 'SOCIEDAD PRUEBA S.A.', numeroResolucion: 'RES-001', motivo: 'Calificación', fuente: 'SRI' as const }]
    const extra = [
      { ...base[0], numeroResolucion: 'RES-002', motivo: 'Actuación posterior' },
      { ...base[0] }
    ]
    const merged = combinarRegistrosCatastro(base, extra)
    expect(merged).toHaveLength(2)
    expect(merged.map(item => item.numeroResolucion)).toEqual(['RES-001', 'RES-002'])
  })

})