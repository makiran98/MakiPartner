/**
 * atsExporter.ts - Generador del Anexo Transaccional Simplificado (ATS) SRI Ecuador
 * Genera el archivo Excel oficial mensual con compras, ventas y retenciones
 * directamente desde los asientos contables asentados en la base de datos.
 */
import { db } from '../db/database'
import ExcelJS from 'exceljs'
import { asegurarPlanCuentas } from './planCuentasSeeder'

export interface ItemATS {
  fechaEmision: string
  tipoComprobante: string
  numeroComprobante: string
  rucProveedor: string
  razonSocial: string
  baseImponible0: number
  baseImponibleGravada: number
  montoIva: number
  montoRetencion: number
  sustento: string
}

export interface ResultadoATS {
  periodo: string
  empresaRuc: string
  empresaNombre: string
  compras: ItemATS[]
  ventas: ItemATS[]
  totalCompras: number
  totalVentas: number
  totalIvaCompras: number
  totalIvaVentas: number
  totalRetenciones: number
}

export async function generarATS(
  empresaId: string | number,
  anio = new Date().getFullYear(),
  mes = new Date().getMonth() + 1
): Promise<ResultadoATS> {
  const eid = String(empresaId)
  await asegurarPlanCuentas(eid)

  const empresa = await db.empresas.get(Number(eid))
  const mesPad = String(mes).padStart(2, '0')
  const prefijo = `${anio}-${mesPad}`

  const asientos = await db.asientosContables
    .where('empresaId').equals(eid)
    .toArray()

  const asientosMes = asientos.filter(a =>
    a.estado === 'asentado' && a.fecha?.startsWith(prefijo)
  )

  const nombreMeses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']

  const compras: ItemATS[] = []
  const ventas: ItemATS[] = []

  for (const asiento of asientosMes) {
    const esCompra = asiento.lineas.some(l =>
      l.cuentaCodigo?.startsWith('2.1.01') ||
      l.cuentaCodigo?.startsWith('5.') ||
      l.cuentaCodigo?.startsWith('6.')
    )
    const esVenta = asiento.lineas.some(l =>
      l.cuentaCodigo?.startsWith('4.1')
    )

    // Extraer base, iva y retencion del asiento
    let baseGravada = 0, base0 = 0, iva = 0, retencion = 0
    for (const l of asiento.lineas) {
      if (l.cuentaCodigo === '2.1.09' || l.cuentaCodigo === '1.1.07') iva += l.haber + l.debe
      if (l.cuentaCodigo === '2.1.10' || l.cuentaCodigo === '1.1.09') retencion += l.haber + l.debe
      if (l.cuentaCodigo?.startsWith('4.1') || l.cuentaCodigo?.startsWith('5.1') || l.cuentaCodigo?.startsWith('6.')) {
        baseGravada += Math.abs(l.debe - l.haber)
      }
    }

    const ref = asiento.documentoRef || asiento.descripcion.slice(0, 20)
    const partes = ref.split('|')
    const numComp = partes[0] || `SIN-REF-${Date.now()}`
    const rucProv = partes[1] || '9999999999001'
    const razon = partes[2] || asiento.descripcion.slice(0, 40)

    const item: ItemATS = {
      fechaEmision: asiento.fecha,
      tipoComprobante: asiento.descripcion.toLowerCase().includes('retenc') ? '07' : '01',
      numeroComprobante: numComp,
      rucProveedor: rucProv,
      razonSocial: razon,
      baseImponible0: base0,
      baseImponibleGravada: Math.round(baseGravada * 100) / 100,
      montoIva: Math.round(iva * 100) / 100,
      montoRetencion: Math.round(retencion * 100) / 100,
      sustento: '01',
    }

    if (esVenta) ventas.push(item)
    else if (esCompra) compras.push(item)
  }

  return {
    periodo: `${nombreMeses[mes - 1]} ${anio}`,
    empresaRuc: empresa?.ruc || '0000000000001',
    empresaNombre: empresa?.nombre || 'Empresa',
    compras,
    ventas,
    totalCompras: compras.reduce((s, i) => s + i.baseImponibleGravada + i.baseImponible0, 0),
    totalVentas: ventas.reduce((s, i) => s + i.baseImponibleGravada + i.baseImponible0, 0),
    totalIvaCompras: compras.reduce((s, i) => s + i.montoIva, 0),
    totalIvaVentas: ventas.reduce((s, i) => s + i.montoIva, 0),
    totalRetenciones: [...compras, ...ventas].reduce((s, i) => s + i.montoRetencion, 0),
  }
}

export async function exportarATSExcel(resultado: ResultadoATS): Promise<void> {
  const wb = new ExcelJS.Workbook()

  const estiloHeader = (ws: ExcelJS.Worksheet, cols: string[], title: string) => {
    ws.addRow([title])
    ws.getRow(1).font = { bold: true, size: 13 }
    ws.addRow([`Empresa: ${resultado.empresaNombre} | RUC: ${resultado.empresaRuc} | Periodo: ${resultado.periodo}`])
    ws.addRow([])
    const hr = ws.addRow(cols)
    hr.eachCell(c => {
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } }
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A1D2D' } }
      c.alignment = { horizontal: 'center' }
    })
  }

  // Hoja Compras
  const wsC = wb.addWorksheet('COMPRAS')
  estiloHeader(wsC, ['Fecha','Tipo','N. Comprobante','RUC Proveedor','Razon Social','Base 0%','Base Gravada','IVA','Retencion','Sustento'], 'ANEXO TRANSACCIONAL - COMPRAS')
  wsC.columns = [
    {width:14},{width:8},{width:22},{width:16},{width:38},{width:14},{width:14},{width:12},{width:12},{width:12}
  ]
  for (const c of resultado.compras) {
    wsC.addRow([c.fechaEmision, c.tipoComprobante, c.numeroComprobante, c.rucProveedor, c.razonSocial,
      c.baseImponible0, c.baseImponibleGravada, c.montoIva, c.montoRetencion, c.sustento])
  }
  const totC = wsC.addRow(['','','','','TOTALES', resultado.compras.reduce((s,i)=>s+i.baseImponible0,0),
    resultado.totalCompras, resultado.totalIvaCompras, resultado.totalRetenciones, ''])
  totC.font = { bold: true }

  // Hoja Ventas
  const wsV = wb.addWorksheet('VENTAS')
  estiloHeader(wsV, ['Fecha','Tipo','N. Comprobante','RUC Cliente','Razon Social','Base 0%','Base Gravada','IVA Cobrado','','Sustento'], 'ANEXO TRANSACCIONAL - VENTAS')
  wsV.columns = [
    {width:14},{width:8},{width:22},{width:16},{width:38},{width:14},{width:14},{width:12},{width:12},{width:12}
  ]
  for (const v of resultado.ventas) {
    wsV.addRow([v.fechaEmision, v.tipoComprobante, v.numeroComprobante, v.rucProveedor, v.razonSocial,
      v.baseImponible0, v.baseImponibleGravada, v.montoIva, '', v.sustento])
  }
  const totV = wsV.addRow(['','','','','TOTALES', resultado.ventas.reduce((s,i)=>s+i.baseImponible0,0),
    resultado.totalVentas, resultado.totalIvaVentas, '', ''])
  totV.font = { bold: true }

  // Exportar
  const buf = await wb.xlsx.writeBuffer()
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `ATS_${resultado.empresaRuc}_${resultado.periodo.replace(' ','_')}.xlsx`
  a.click()
  URL.revokeObjectURL(url)
}
