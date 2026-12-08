/**
 * balanceComprobacion.ts — Motor de Balance de Comprobacion (Trial Balance)
 * Genera el balance de comprobacion por periodo: saldo inicial, movimientos,
 * saldo final por cada cuenta. Verifica que debitos = creditos.
 */
import { db, type AsientoContableEntity } from '../db/database'
import { asegurarPlanCuentas } from './planCuentasSeeder'
import ExcelJS from 'exceljs'

export interface LineaBalance {
  codigo: string
  nombre: string
  tipo: string
  saldoDeudorInicial: number
  saldoAcreedor: number
  movimientoDebe: number
  movimientoHaber: number
  saldoDeudorFinal: number
  saldoAcreedor2: number
}

export interface ResultadoBalance {
  periodo: string
  lineas: LineaBalance[]
  totalDebitos: number
  totalHaberes: number
  cuadra: boolean
  utilidadPerdida: number
  generadoEn: string
}

export async function calcularBalanceComprobacion(
  empresaId: string | number,
  anio = new Date().getFullYear(),
  mes = new Date().getMonth() + 1
): Promise<ResultadoBalance> {
  const eid = String(empresaId)
  await asegurarPlanCuentas(eid)

  const cuentas = await db.cuentasContables.where('empresaId').equals(eid).sortBy('codigo')
  const asientos: AsientoContableEntity[] = await db.asientosContables.where('empresaId').equals(eid).toArray()

  const mesPad = String(mes).padStart(2, '0')
  const prefijoMes = `${anio}-${mesPad}`
  const asientosMes = asientos.filter(a => a.estado === 'asentado' && a.fecha?.startsWith(prefijoMes))

  // Acumular movimientos por cuenta
  const saldos: Record<string, { debe: number; haber: number }> = {}
  for (const asiento of asientosMes) {
    for (const linea of asiento.lineas) {
      const key = linea.cuentaCodigo || linea.cuentaId
      if (!saldos[key]) saldos[key] = { debe: 0, haber: 0 }
      saldos[key].debe += linea.debe
      saldos[key].haber += linea.haber
    }
  }

  const nombreMeses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']

  let totalDebitos = 0
  let totalHaberes = 0
  let ingresos = 0
  let gastos = 0
  let costos = 0

  const lineas: LineaBalance[] = cuentas
    .filter(c => c.nivel === 3) // Solo cuentas de detalle
    .map(cuenta => {
      const mov = saldos[cuenta.codigo] || { debe: 0, haber: 0 }
      const saldoNeto = mov.debe - mov.haber
      const saldoDeudorFinal = Math.max(0, saldoNeto)
      const saldoAcreedor2 = Math.max(0, -saldoNeto)

      totalDebitos += mov.debe
      totalHaberes += mov.haber
      if (cuenta.tipo === 'ingreso') ingresos += mov.haber - mov.debe
      if (cuenta.tipo === 'gasto') gastos += mov.debe - mov.haber
      if (cuenta.tipo === 'costo') costos += mov.debe - mov.haber

      return {
        codigo: cuenta.codigo,
        nombre: cuenta.nombre,
        tipo: cuenta.tipo,
        saldoDeudorInicial: 0,
        saldoAcreedor: 0,
        movimientoDebe: Math.round(mov.debe * 100) / 100,
        movimientoHaber: Math.round(mov.haber * 100) / 100,
        saldoDeudorFinal: Math.round(saldoDeudorFinal * 100) / 100,
        saldoAcreedor2: Math.round(saldoAcreedor2 * 100) / 100,
      }
    })
    .filter(l => l.movimientoDebe > 0 || l.movimientoHaber > 0)

  const cuadra = Math.abs(totalDebitos - totalHaberes) < 0.01
  const utilidadPerdida = Math.round((ingresos - gastos - costos) * 100) / 100

  return {
    periodo: `${nombreMeses[mes - 1]} ${anio}`,
    lineas,
    totalDebitos: Math.round(totalDebitos * 100) / 100,
    totalHaberes: Math.round(totalHaberes * 100) / 100,
    cuadra,
    utilidadPerdida,
    generadoEn: new Date().toLocaleString('es-EC'),
  }
}

export async function exportarBalanceExcel(resultado: ResultadoBalance, nombreEmpresa: string): Promise<void> {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Balance de Comprobacion')

  // Header
  ws.mergeCells('A1:H1')
  ws.getCell('A1').value = `BALANCE DE COMPROBACION — ${nombreEmpresa}`
  ws.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF00E5FF' } }
  ws.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F111A' } }
  ws.getCell('A1').alignment = { horizontal: 'center' }

  ws.mergeCells('A2:H2')
  ws.getCell('A2').value = `Periodo: ${resultado.periodo} | Generado: ${resultado.generadoEn}`
  ws.getCell('A2').font = { italic: true, size: 11 }
  ws.getCell('A2').alignment = { horizontal: 'center' }

  ws.addRow([])

  const headers = ['Cod. Cuenta', 'Nombre Cuenta', 'Tipo', 'Debe Mov.', 'Haber Mov.', 'Saldo Deudor', 'Saldo Acreedor', '']
  const hRow = ws.addRow(headers)
  hRow.eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FF000000' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF00E5FF' } }
    cell.alignment = { horizontal: 'center' }
  })

  ws.columns = [
    { key: 'codigo', width: 14 }, { key: 'nombre', width: 45 }, { key: 'tipo', width: 14 },
    { key: 'debe', width: 16 }, { key: 'haber', width: 16 }, { key: 'sdor', width: 16 }, { key: 'sacr', width: 16 }, { key: '_', width: 4 }
  ]

  for (const l of resultado.lineas) {
    const row = ws.addRow([l.codigo, l.nombre, l.tipo, l.movimientoDebe, l.movimientoHaber, l.saldoDeudorFinal, l.saldoAcreedor2])
    row.getCell(4).numFmt = '"$"#,##0.00'
    row.getCell(5).numFmt = '"$"#,##0.00'
    row.getCell(6).numFmt = '"$"#,##0.00'
    row.getCell(7).numFmt = '"$"#,##0.00'
  }

  ws.addRow([])
  const totRow = ws.addRow(['', 'TOTALES', '', resultado.totalDebitos, resultado.totalHaberes, '', ''])
  totRow.font = { bold: true, size: 12 }
  totRow.getCell(4).numFmt = '"$"#,##0.00'
  totRow.getCell(5).numFmt = '"$"#,##0.00'
  totRow.getCell(4).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF22C55E' } }
  totRow.getCell(5).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF00AAFF' } }

  ws.addRow(['', resultado.cuadra ? 'BALANCE CUADRA PERFECTAMENTE' : '*** ADVERTENCIA: BALANCE NO CUADRA ***'])
  ws.addRow(['', `Utilidad / Perdida del Periodo: $${resultado.utilidadPerdida.toFixed(2)}`])

  const buf = await wb.xlsx.writeBuffer()
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `Balance_Comprobacion_${resultado.periodo.replace(' ', '_')}.xlsx`
  a.click()
  URL.revokeObjectURL(url)
}
