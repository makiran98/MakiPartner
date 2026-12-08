/**
 * balanceComprobacion.ts — Balance de Comprobación por período.
 * Calcula saldos iniciales, movimientos del mes y saldos finales utilizando
 * exclusivamente asientos asentados de la empresa seleccionada.
 */
import { db } from '../db/database'
import { asegurarPlanCuentas } from './planCuentasSeeder'
import ExcelJS from 'exceljs'
import { construirBalanceComprobacion } from './balanceComprobacionEngine'
import type { LineaBalanceEngine, ResultadoBalanceEngine } from './balanceComprobacionEngine'

export type LineaBalance = LineaBalanceEngine
export type ResultadoBalance = ResultadoBalanceEngine

export async function calcularBalanceComprobacion(
  empresaId: string | number,
  anio = new Date().getFullYear(),
  mes = new Date().getMonth() + 1
): Promise<ResultadoBalance> {
  const eid = String(empresaId || '').trim()
  if (!eid) throw new Error('Selecciona una empresa para calcular el balance de comprobación.')

  await asegurarPlanCuentas(eid)
  const [cuentas, asientos] = await Promise.all([
    db.cuentasContables.where('empresaId').equals(eid).sortBy('codigo'),
    db.asientosContables.where('empresaId').equals(eid).toArray(),
  ])

  return construirBalanceComprobacion(
    cuentas,
    asientos,
    anio,
    mes,
    new Date().toLocaleString('es-EC')
  )
}

export async function exportarBalanceExcel(resultado: ResultadoBalance, nombreEmpresa: string): Promise<void> {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Balance de Comprobacion')

  ws.mergeCells('A1:I1')
  ws.getCell('A1').value = `BALANCE DE COMPROBACION — ${nombreEmpresa}`
  ws.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF00E5FF' } }
  ws.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F111A' } }
  ws.getCell('A1').alignment = { horizontal: 'center' }

  ws.mergeCells('A2:I2')
  ws.getCell('A2').value = `Periodo: ${resultado.periodo} | Generado: ${resultado.generadoEn}`
  ws.getCell('A2').font = { italic: true, size: 11 }
  ws.getCell('A2').alignment = { horizontal: 'center' }

  ws.addRow([])

  const headers = [
    'Cod. Cuenta',
    'Nombre Cuenta',
    'Tipo',
    'Saldo Inicial Deudor',
    'Saldo Inicial Acreedor',
    'Debe Mov.',
    'Haber Mov.',
    'Saldo Final Deudor',
    'Saldo Final Acreedor',
  ]
  const hRow = ws.addRow(headers)
  hRow.eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FF000000' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF00E5FF' } }
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
  })

  ws.columns = [
    { key: 'codigo', width: 14 },
    { key: 'nombre', width: 42 },
    { key: 'tipo', width: 14 },
    { key: 'saldoDeudorInicial', width: 19 },
    { key: 'saldoAcreedorInicial', width: 20 },
    { key: 'debe', width: 16 },
    { key: 'haber', width: 16 },
    { key: 'saldoDeudorFinal', width: 18 },
    { key: 'saldoAcreedorFinal', width: 19 },
  ]

  for (const linea of resultado.lineas) {
    const row = ws.addRow([
      linea.codigo,
      linea.nombre,
      linea.tipo,
      linea.saldoDeudorInicial,
      linea.saldoAcreedor,
      linea.movimientoDebe,
      linea.movimientoHaber,
      linea.saldoDeudorFinal,
      linea.saldoAcreedor2,
    ])
    for (let column = 4; column <= 9; column++) row.getCell(column).numFmt = '"$"#,##0.00'
  }

  ws.addRow([])
  const totales = ws.addRow([
    '',
    'TOTALES',
    '',
    resultado.totalSaldoDeudorInicial,
    resultado.totalSaldoAcreedorInicial,
    resultado.totalDebitos,
    resultado.totalHaberes,
    resultado.totalSaldoDeudorFinal,
    resultado.totalSaldoAcreedorFinal,
  ])
  totales.font = { bold: true, size: 11 }
  for (let column = 4; column <= 9; column++) {
    totales.getCell(column).numFmt = '"$"#,##0.00'
    totales.getCell(column).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF263248' } }
  }

  ws.addRow([])
  ws.addRow([
    '',
    resultado.cuadra ? 'BALANCE CUADRADO' : 'ADVERTENCIA: EXISTE UN DESCUADRE',
    '',
    `Saldo inicial: ${resultado.cuadraSaldoInicial ? 'Cuadra' : 'No cuadra'}`,
    '',
    `Movimientos: ${resultado.cuadraMovimientos ? 'Cuadran' : 'No cuadran'}`,
    '',
    `Saldo final: ${resultado.cuadraSaldoFinal ? 'Cuadra' : 'No cuadra'}`,
  ])
  ws.addRow([
    '',
    `Integridad del plan de cuentas: ${resultado.cuadraIntegridadCuentas ? 'Correcta' : 'REVISAR CUENTAS NO EXISTENTES'}`,
  ])
  if (!resultado.cuadraIntegridadCuentas) {
    ws.addRow(['', `Cuentas no encontradas en el plan: ${resultado.cuentasNoEncontradas.join(', ')}`])
  }
    ws.addRow(['', `Utilidad / Pérdida del periodo: ${resultado.utilidadPerdida.toFixed(2)}`])

  const buf = await wb.xlsx.writeBuffer()
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `Balance_Comprobacion_${resultado.periodo.replace(' ', '_')}.xlsx`
  a.click()
  URL.revokeObjectURL(url)
}
