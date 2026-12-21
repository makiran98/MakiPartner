/**
 * formulario103Generator.ts — Mapeador Oficial de Casilleros Formulario 103 SRI Ecuador
 * 
 * Traduce los asientos contables, compras con retención y pagos a terceros del período
 * a la matriz oficial de casilleros del Formulario 103 (Declaración de Retenciones en la
 * Fuente del Impuesto a la Renta) lista para copiar y pegar en "SRI en Línea" o exportar a Excel.
 */

import { db, type EmpresaEntity, type AsientoContableEntity } from '../db/database'
import ExcelJS from 'exceljs'

export interface Casillero103SRI {
  codigoBase: string
  codigoRetenido: string
  concepto: string
  porcentajeRetencion: string
  baseImponible: number
  valorRetenido: number
  editable?: boolean
}

export interface Formulario103Data {
  periodo: string
  mes: number
  anio: number
  ruc: string
  razonSocial: string
  casilleros: Casillero103SRI[]
  totales: {
    totalBaseImponible: number // Casillero 399
    totalImpuestoRetenido: number // Casillero 499
    totalPagar: number // Casillero 899
  }
}

/**
 * Genera la sábana de casilleros oficiales del Formulario 103 para una empresa y período
 */
export async function generarFormulario103(
  empresaId: string | number,
  anio = new Date().getFullYear(),
  mes = new Date().getMonth() + 1
): Promise<Formulario103Data> {
  const eid = String(empresaId)
  const mesPad = String(mes).padStart(2, '0')
  const prefijoPeriodo = `${anio}-${mesPad}`

  const empresas: EmpresaEntity[] = await db.empresas.toArray()
  const emp = empresas.find(e => String(e.id) === eid) || empresas[0]

  let asientos: AsientoContableEntity[] = []
  try {
    asientos = await db.asientosContables
      .where('empresaId')
      .equals(eid)
      .toArray()
  } catch (e) {
    console.warn('[formulario103] Error leyendo asientos:', e)
  }

  const asientosMes = asientos.filter(a => a.fecha && a.fecha.startsWith(prefijoPeriodo))

  // Acumuladores por concepto de retención
  let base302 = 0, ret352 = 0 // Honorarios profesionales (10%)
  let base303 = 0, ret353 = 0 // Servicios donde predomina el intelecto no título (2.75%)
  let base304 = 0, ret354 = 0 // Servicios mano de obra (2%)
  let base307 = 0, ret357 = 0 // Transferencia bienes muebles (1.75%)
  let base308 = 0, ret358 = 0 // Bienes agrícolas / pecuarios (1%)
  let base320 = 0, ret370 = 0 // Arrendamiento bienes inmuebles (8%)
  let base322 = 0, ret372 = 0 // Seguros y reaseguros (1.75%)
  let base340 = 0, ret390 = 0 // Rendimientos financieros / intereses
  let base343 = 0, ret393 = 0 // Otras compras y servicios

  for (const asiento of asientosMes) {
    const descLower = (asiento.descripcion || '').toLowerCase()

    // Buscar si el asiento tiene retenciones en la fuente
    for (const linea of asiento.lineas) {
      const cod = linea.cuentaCodigo || ''
      const nom = (linea.cuentaNombre || '').toLowerCase()

      // Compras / Gastos en el Debe
      if ((cod.startsWith('5.') || cod.startsWith('6.')) && linea.debe > 0) {
        const montoGasto = linea.debe

        if (descLower.includes('honorarios') || nom.includes('honorarios') || descLower.includes('abogado') || descLower.includes('asesor')) {
          base302 += montoGasto
          ret352 += montoGasto * 0.10
        } else if (descLower.includes('arriendo') || descLower.includes('arrendamiento') || nom.includes('arrendamiento')) {
          base320 += montoGasto
          ret370 += montoGasto * 0.08
        } else if (descLower.includes('seguro') || nom.includes('seguro')) {
          base322 += montoGasto
          ret372 += montoGasto * 0.0175
        } else if (descLower.includes('servicio') || nom.includes('servicio') || descLower.includes('mantenimiento')) {
          base303 += montoGasto
          ret353 += montoGasto * 0.0275
        } else if (descLower.includes('interes') || nom.includes('interes')) {
          base340 += montoGasto
          ret390 += montoGasto * 0.02
        } else if (cod.startsWith('5.1') || descLower.includes('bien') || descLower.includes('suministro') || descLower.includes('compra')) {
          base307 += montoGasto
          ret357 += montoGasto * 0.0175
        } else {
          base343 += montoGasto
          ret393 += montoGasto * 0.0175
        }
      }
    }
  }

  // Redondeo exacto a 2 decimales
  const r2 = (n: number) => Math.round(n * 100) / 100

  const casilleros: Casillero103SRI[] = [
    {
      codigoBase: '302',
      codigoRetenido: '352',
      concepto: 'Honorarios profesionales y demás pagos por docencia',
      porcentajeRetencion: '10%',
      baseImponible: r2(base302),
      valorRetenido: r2(ret352)
    },
    {
      codigoBase: '303',
      codigoRetenido: '353',
      concepto: 'Servicios con predominio de intelecto (no profesionales)',
      porcentajeRetencion: '2.75%',
      baseImponible: r2(base303),
      valorRetenido: r2(ret353)
    },
    {
      codigoBase: '304',
      codigoRetenido: '354',
      concepto: 'Servicios con predominio de mano de obra',
      porcentajeRetencion: '2%',
      baseImponible: r2(base304),
      valorRetenido: r2(ret354)
    },
    {
      codigoBase: '307',
      codigoRetenido: '357',
      concepto: 'Transferencia de bienes muebles de naturaleza corporal',
      porcentajeRetencion: '1.75%',
      baseImponible: r2(base307),
      valorRetenido: r2(ret357)
    },
    {
      codigoBase: '308',
      codigoRetenido: '358',
      concepto: 'Compra de bienes de origen agrícola, avícola, pecuario',
      porcentajeRetencion: '1%',
      baseImponible: r2(base308),
      valorRetenido: r2(ret358)
    },
    {
      codigoBase: '320',
      codigoRetenido: '370',
      concepto: 'Arrendamiento de bienes inmuebles',
      porcentajeRetencion: '8%',
      baseImponible: r2(base320),
      valorRetenido: r2(ret370)
    },
    {
      codigoBase: '322',
      codigoRetenido: '372',
      concepto: 'Seguros y reaseguros (primas y cesiones)',
      porcentajeRetencion: '1.75%',
      baseImponible: r2(base322),
      valorRetenido: r2(ret372)
    },
    {
      codigoBase: '340',
      codigoRetenido: '390',
      concepto: 'Rendimientos financieros e intereses',
      porcentajeRetencion: 'Variable',
      baseImponible: r2(base340),
      valorRetenido: r2(ret390)
    },
    {
      codigoBase: '343',
      codigoRetenido: '393',
      concepto: 'Otras compras de bienes y servicios sujetos a retención',
      porcentajeRetencion: '1.75%',
      baseImponible: r2(base343),
      valorRetenido: r2(ret393)
    }
  ]

  const totalBaseImponible = r2(casilleros.reduce((s, c) => s + c.baseImponible, 0))
  const totalImpuestoRetenido = r2(casilleros.reduce((s, c) => s + c.valorRetenido, 0))
  const totalPagar = totalImpuestoRetenido

  const nombreMeses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

  return {
    periodo: `${nombreMeses[mes - 1]} ${anio}`,
    mes,
    anio,
    ruc: emp?.ruc || '0000000000001',
    razonSocial: emp?.nombre || 'Empresa Activa',
    casilleros,
    totales: {
      totalBaseImponible,
      totalImpuestoRetenido,
      totalPagar
    }
  }
}

/**
 * Genera el texto formateado de casilleros para copiar al portapapeles y pegar en SRI en Línea
 */
export function formatearCasilleros103ParaPortapapeles(data: Formulario103Data): string {
  const lineas: string[] = [
    `=== FORMULARIO 103 SRI - RETENCIONES EN LA FUENTE ===`,
    `Empresa: ${data.razonSocial} | RUC: ${data.ruc}`,
    `Período: ${data.periodo}`,
    `Generado por Tecont Agente CPA`,
    `-------------------------------------------------------`,
    `CASILLERO BASE | CASILLERO RET | CONCEPTO | BASE IMPONIBLE | VALOR RETENIDO`,
    `-------------------------------------------------------`
  ]

  data.casilleros.forEach(c => {
    if (c.baseImponible > 0 || c.valorRetenido > 0) {
      lineas.push(`[${c.codigoBase}] / [${c.codigoRetenido}] ${c.concepto} (${c.porcentajeRetencion}): Base $${c.baseImponible.toFixed(2)} -> Retenido $${c.valorRetenido.toFixed(2)}`)
    }
  })

  lineas.push(`-------------------------------------------------------`)
  lineas.push(`[399] TOTAL BASE IMPONIBLE: $${data.totales.totalBaseImponible.toFixed(2)}`)
  lineas.push(`[499] TOTAL IMPUESTO RETENIDO: $${data.totales.totalImpuestoRetenido.toFixed(2)}`)
  lineas.push(`[899] TOTAL A PAGAR SRI: $${data.totales.totalPagar.toFixed(2)}`)
  lineas.push(`=======================================================`)

  return lineas.join('\n')
}

/**
 * Exporta el Formulario 103 oficial a una hoja de cálculo Excel profesional con ExcelJS
 */
export async function exportarFormulario103Excel(data: Formulario103Data): Promise<void> {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Formulario 103 SRI')

  ws.views = [{ showGridLines: true }]

  // Título
  ws.mergeCells('A1:F1')
  const titleCell = ws.getCell('A1')
  titleCell.value = `FORMULARIO 103 — DECLARACIÓN DE RETENCIONES EN LA FUENTE DE IMPUESTO A LA RENTA`
  titleCell.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } }
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } }
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' }
  ws.getRow(1).height = 36

  // Subtítulo
  ws.mergeCells('A2:F2')
  const subCell = ws.getCell('A2')
  subCell.value = `${data.razonSocial} | RUC: ${data.ruc} | Período: ${data.periodo}`
  subCell.font = { italic: true, size: 11, color: { argb: 'FF94A3B8' } }
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } }
  subCell.alignment = { horizontal: 'center', vertical: 'middle' }
  ws.getRow(2).height = 24

  // Encabezados
  const headerRow = ws.getRow(4)
  headerRow.values = ['CAS. BASE', 'CAS. RET.', 'CONCEPTO RETENCIÓN SRI', 'TARIFA', 'BASE IMPONIBLE ($)', 'VALOR RETENIDO ($)']
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 }
  headerRow.alignment = { horizontal: 'center', vertical: 'middle' }
  headerRow.height = 28

  for (let c = 1; c <= 6; c++) {
    const cell = headerRow.getCell(c)
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } }
    cell.border = {
      top: { style: 'thin' }, left: { style: 'thin' },
      bottom: { style: 'thin' }, right: { style: 'thin' }
    }
  }

  let rowIdx = 5
  data.casilleros.forEach(c => {
    const r = ws.getRow(rowIdx)
    r.values = [
      c.codigoBase,
      c.codigoRetenido,
      c.concepto,
      c.porcentajeRetencion,
      c.baseImponible,
      c.valorRetenido
    ]
    r.height = 22
    r.getCell(1).alignment = { horizontal: 'center' }
    r.getCell(2).alignment = { horizontal: 'center' }
    r.getCell(4).alignment = { horizontal: 'center' }
    r.getCell(5).numFmt = '$#,##0.00'
    r.getCell(6).numFmt = '$#,##0.00'
    r.getCell(6).font = { bold: c.valorRetenido > 0, color: { argb: c.valorRetenido > 0 ? 'FFDC2626' : 'FF000000' } }
    rowIdx++
  })

  // Fila Total Base Imponible [399]
  const row399 = ws.getRow(rowIdx)
  row399.values = ['399', '', 'TOTAL BASES IMPONIBLES SUJETAS A RETENCIÓN', '', data.totales.totalBaseImponible, '']
  row399.font = { bold: true }
  row399.height = 24
  row399.getCell(5).numFmt = '$#,##0.00'
  row399.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } }
  rowIdx++

  // Fila Total Retenido [499]
  const row499 = ws.getRow(rowIdx)
  row499.values = ['', '499', 'TOTAL IMPUESTO A LA RENTA RETENIDO EN EL PERÍODO', '', '', data.totales.totalImpuestoRetenido]
  row499.font = { bold: true, color: { argb: 'FFDC2626' } }
  row499.height = 26
  row499.getCell(6).numFmt = '$#,##0.00'
  row499.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } }
  rowIdx++

  // Fila Total a Pagar [899]
  const row899 = ws.getRow(rowIdx)
  row899.values = ['', '899', 'TOTAL A PAGAR AL SRI (IMPUESTO A LA RENTA RETENIDO)', '', '', data.totales.totalPagar]
  row899.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } }
  row899.height = 30
  row899.getCell(6).numFmt = '$#,##0.00'
  for (let col = 1; col <= 6; col++) {
    row899.getCell(col).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDC2626' } }
  }

  // Anchos de columna
  ws.getColumn(1).width = 12
  ws.getColumn(2).width = 12
  ws.getColumn(3).width = 52
  ws.getColumn(4).width = 14
  ws.getColumn(5).width = 20
  ws.getColumn(6).width = 22

  const buf = await wb.xlsx.writeBuffer()
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `Formulario_103_${data.ruc}_${data.anio}_${String(data.mes).padStart(2, '0')}.xlsx`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
