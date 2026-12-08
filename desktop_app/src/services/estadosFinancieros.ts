/**
 * estadosFinancieros.ts - Motor de Estados Financieros NIIF para Pymes
 * Genera Balance General, Estado de Resultados y Flujo de Efectivo
 */

import { db, type AsientoContableEntity, type CuentaContableEntity } from '../db/database'

export interface LineaEstado {
  codigo: string
  nombre: string
  valor: number
  nivel: number
  esTotal?: boolean
}

export interface BalanceGeneral {
  empresa: string
  ruc: string
  periodo: string
  fecha: string
  activoCorriente: LineaEstado[]
  totalActivoCorriente: number
  activoNoCorriente: LineaEstado[]
  totalActivoNoCorriente: number
  totalActivo: number
  pasivoCorriente: LineaEstado[]
  totalPasivoCorriente: number
  pasivoNoCorriente: LineaEstado[]
  totalPasivoNoCorriente: number
  totalPasivo: number
  patrimonio: LineaEstado[]
  totalPatrimonio: number
  totalPasivoMasPatrimonio: number
  cuadra: boolean
  diferencia: number
}

export interface EstadoResultados {
  empresa: string
  ruc: string
  periodo: string
  fecha: string
  ingresos: LineaEstado[]
  totalIngresos: number
  costos: LineaEstado[]
  totalCostos: number
  utilidadBruta: number
  margenBruto: number
  gastosOperacionales: LineaEstado[]
  totalGastos: number
  utilidadOperativa: number
  margenOperativo: number
  participacionTrabajadores: number
  impuestoRenta: number
  utilidadNeta: number
  margenNeto: number
}

export interface FlujoCaja {
  empresa: string
  ruc: string
  periodo: string
  fecha: string
  cobrosClientes: number
  pagosProveedores: number
  pagosSueldos: number
  pagosImpuestos: number
  flujoOperativo: number
  compraActivosFijos: number
  ventaActivosFijos: number
  flujoInversion: number
  prestamosRecibidos: number
  pagoPrestamos: number
  flujoFinanciamiento: number
  flujoNetoTotal: number
  saldoInicial: number
  saldoFinal: number
}

export interface EstadosFinancierosCompletos {
  balanceGeneral: BalanceGeneral
  estadoResultados: EstadoResultados
  flujoCaja: FlujoCaja
  generadoEn: string
}

function inferirTipo(codigo: string): string {
  if (codigo.startsWith('1')) return 'activo'
  if (codigo.startsWith('2')) return 'pasivo'
  if (codigo.startsWith('3')) return 'patrimonio'
  if (codigo.startsWith('4')) return 'ingreso'
  if (codigo.startsWith('5')) return 'costo'
  return 'gasto'
}

const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']

export async function generarEstadosFinancieros(
  empresaId: string,
  anio = new Date().getFullYear(),
  mes = new Date().getMonth() + 1
): Promise<EstadosFinancierosCompletos> {
  const mesPad = String(mes).padStart(2, '0')
  const prefijoPeriodo = `${anio}-${mesPad}`
  const periodoLabel = `${MESES[mes - 1]} ${anio}`
  const fechaLabel = new Date().toLocaleDateString('es-EC')

  const empresas = await db.empresas.toArray()
  const emp = empresas.find(e => String(e.id) === String(empresaId)) || empresas[0]

  let cuentas: CuentaContableEntity[] = []
  try { cuentas = await db.cuentasContables.where('empresaId').equals(String(empresaId)).toArray() } catch {}

  let todosAsientos: AsientoContableEntity[] = []
  try { todosAsientos = await db.asientosContables.where('empresaId').equals(String(empresaId)).toArray() } catch {}

  const asientosMes = todosAsientos.filter(a => a.estado === 'asentado' && a.fecha?.startsWith(prefijoPeriodo))
  const asientosAcum = todosAsientos.filter(a => a.estado === 'asentado' && a.fecha <= `${anio}-${mesPad}-31`)

  type SaldoEntry = { debe: number; haber: number; tipo: string; nombre: string; codigo: string; nivel: number }
  const saldoAcum = new Map<string, SaldoEntry>()
  for (const c of cuentas) saldoAcum.set(c.codigo, { debe: 0, haber: 0, tipo: c.tipo, nombre: c.nombre, codigo: c.codigo, nivel: c.nivel })
  for (const a of asientosAcum) {
    for (const l of a.lineas) {
      const ex = saldoAcum.get(l.cuentaCodigo)
      if (ex) { ex.debe += l.debe; ex.haber += l.haber }
      else saldoAcum.set(l.cuentaCodigo, { debe: l.debe, haber: l.haber, tipo: inferirTipo(l.cuentaCodigo), nombre: l.cuentaNombre, codigo: l.cuentaCodigo, nivel: l.cuentaCodigo.split('.').length })
    }
  }

  type SaldoMesEntry = { debe: number; haber: number; tipo: string; nombre: string; codigo: string }
  const saldoMes = new Map<string, SaldoMesEntry>()
  for (const a of asientosMes) {
    for (const l of a.lineas) {
      const ex = saldoMes.get(l.cuentaCodigo)
      if (ex) { ex.debe += l.debe; ex.haber += l.haber }
      else saldoMes.set(l.cuentaCodigo, { debe: l.debe, haber: l.haber, tipo: inferirTipo(l.cuentaCodigo), nombre: l.cuentaNombre, codigo: l.cuentaCodigo })
    }
  }

  const nat = (debe: number, haber: number, tipo: string) =>
    ['activo', 'costo', 'gasto'].includes(tipo) ? debe - haber : haber - debe

  const linBal = (pref: string, tipo: string): LineaEstado[] => {
    const arr: LineaEstado[] = []
    saldoAcum.forEach((v, c) => {
      if (c.startsWith(pref) && v.nivel >= 2) {
        const val = nat(v.debe, v.haber, tipo)
        if (Math.abs(val) > 0.001) arr.push({ codigo: c, nombre: v.nombre, valor: val, nivel: v.nivel })
      }
    })
    return arr.sort((a, b) => a.codigo.localeCompare(b.codigo))
  }

  const linER = (pref: string, tipo: string): LineaEstado[] => {
    const arr: LineaEstado[] = []
    saldoMes.forEach((v, c) => {
      if (c.startsWith(pref)) {
        const val = Math.abs(nat(v.debe, v.haber, tipo))
        if (val > 0.001) arr.push({ codigo: c, nombre: v.nombre, valor: val, nivel: c.split('.').length })
      }
    })
    return arr.sort((a, b) => a.codigo.localeCompare(b.codigo))
  }

  const activoCorriente = linBal('1.1', 'activo')
  const activoNoCorriente = linBal('1.2', 'activo')
  const pasivoCorriente = linBal('2.1', 'pasivo')
  const pasivoNoCorriente = linBal('2.2', 'pasivo')
  const patrimonioLineas = linBal('3', 'patrimonio')

  const totalActivoCorriente = activoCorriente.reduce((s, l) => s + l.valor, 0)
  const totalActivoNoCorriente = activoNoCorriente.reduce((s, l) => s + l.valor, 0)
  const totalActivo = totalActivoCorriente + totalActivoNoCorriente
  const totalPasivoCorriente = pasivoCorriente.reduce((s, l) => s + l.valor, 0)
  const totalPasivoNoCorriente = pasivoNoCorriente.reduce((s, l) => s + l.valor, 0)
  const totalPasivo = totalPasivoCorriente + totalPasivoNoCorriente
  const totalPatrimonio = patrimonioLineas.reduce((s, l) => s + l.valor, 0)
  const totalPasivoMasPatrimonio = totalPasivo + totalPatrimonio
  const diferencia = Math.abs(totalActivo - totalPasivoMasPatrimonio)

  const balanceGeneral: BalanceGeneral = {
    empresa: emp?.nombre || 'Empresa', ruc: emp?.ruc || '',
    periodo: periodoLabel, fecha: fechaLabel,
    activoCorriente, totalActivoCorriente, activoNoCorriente, totalActivoNoCorriente, totalActivo,
    pasivoCorriente, totalPasivoCorriente, pasivoNoCorriente, totalPasivoNoCorriente, totalPasivo,
    patrimonio: patrimonioLineas, totalPatrimonio,
    totalPasivoMasPatrimonio, cuadra: diferencia < 0.01, diferencia,
  }

  const ingresos = linER('4', 'ingreso')
  const costos = linER('5', 'costo')
  const gastos = linER('6', 'gasto')
  const totalIngresos = ingresos.reduce((s, l) => s + l.valor, 0)
  const totalCostos = costos.reduce((s, l) => s + l.valor, 0)
  const totalGastos = gastos.reduce((s, l) => s + l.valor, 0)
  const utilidadBruta = totalIngresos - totalCostos
  const utilidadOperativa = utilidadBruta - totalGastos
  const participacionTrabajadores = Math.max(0, utilidadOperativa * 0.15)
  const impuestoRenta = Math.max(0, utilidadOperativa - participacionTrabajadores) * 0.25
  const utilidadNeta = utilidadOperativa - participacionTrabajadores - impuestoRenta

  const estadoResultados: EstadoResultados = {
    empresa: emp?.nombre || 'Empresa', ruc: emp?.ruc || '',
    periodo: periodoLabel, fecha: fechaLabel,
    ingresos, totalIngresos, costos, totalCostos,
    utilidadBruta, margenBruto: totalIngresos > 0 ? (utilidadBruta / totalIngresos) * 100 : 0,
    gastosOperacionales: gastos, totalGastos,
    utilidadOperativa, margenOperativo: totalIngresos > 0 ? (utilidadOperativa / totalIngresos) * 100 : 0,
    participacionTrabajadores, impuestoRenta, utilidadNeta,
    margenNeto: totalIngresos > 0 ? (utilidadNeta / totalIngresos) * 100 : 0,
  }

  const cobrosClientes = totalIngresos
  const pagosProveedores = totalCostos
  const pagosSueldos = gastos.filter(g => /sueldo|salario|nomina|nomina/i.test(g.nombre)).reduce((s, l) => s + l.valor, 0)
  const pagosImpuestos = participacionTrabajadores + impuestoRenta
  const flujoOperativo = cobrosClientes - pagosProveedores - pagosSueldos - pagosImpuestos

  const compraActivosFijos = asientosMes.reduce((sum, a) => { for (const l of a.lineas) if (l.cuentaCodigo.startsWith('1.2') && l.debe > 0) sum += l.debe; return sum }, 0)
  const ventaActivosFijos = asientosMes.reduce((sum, a) => { for (const l of a.lineas) if (l.cuentaCodigo.startsWith('1.2') && l.haber > 0) sum += l.haber; return sum }, 0)
  const flujoInversion = ventaActivosFijos - compraActivosFijos

  const prestamosRecibidos = asientosMes.reduce((sum, a) => { for (const l of a.lineas) if ((l.cuentaCodigo === '2.1.02' || l.cuentaCodigo === '2.2.01') && l.haber > 0) sum += l.haber; return sum }, 0)
  const pagoPrestamos = asientosMes.reduce((sum, a) => { for (const l of a.lineas) if ((l.cuentaCodigo === '2.1.02' || l.cuentaCodigo === '2.2.01') && l.debe > 0) sum += l.debe; return sum }, 0)
  const flujoFinanciamiento = prestamosRecibidos - pagoPrestamos
  const flujoNetoTotal = flujoOperativo + flujoInversion + flujoFinanciamiento

  let saldoInicial = 0
  saldoAcum.forEach((v, c) => { if (c === '1.1.01' || c === '1.1.02' || c === '1.1.03') saldoInicial += v.debe - v.haber })
  saldoInicial = Math.max(0, saldoInicial - flujoNetoTotal)

  const flujoCaja: FlujoCaja = {
    empresa: emp?.nombre || 'Empresa', ruc: emp?.ruc || '',
    periodo: periodoLabel, fecha: fechaLabel,
    cobrosClientes, pagosProveedores, pagosSueldos, pagosImpuestos, flujoOperativo,
    compraActivosFijos, ventaActivosFijos, flujoInversion,
    prestamosRecibidos, pagoPrestamos, flujoFinanciamiento,
    flujoNetoTotal, saldoInicial, saldoFinal: saldoInicial + flujoNetoTotal,
  }

  return { balanceGeneral, estadoResultados, flujoCaja, generadoEn: new Date().toLocaleString('es-EC') }
}

export async function exportarEstadosFinancierosExcel(estados: EstadosFinancierosCompletos): Promise<void> {
  try {
    const XLSX = await import('xlsx')
    const wb = XLSX.utils.book_new()
    const { balanceGeneral: bg, estadoResultados: er, flujoCaja: fc } = estados

    const wsBG = XLSX.utils.aoa_to_sheet([
      [`BALANCE GENERAL � ${bg.empresa}`], [`RUC: ${bg.ruc} | Per�odo: ${bg.periodo} | Fecha: ${bg.fecha}`], [],
      ['ACTIVO CORRIENTE', 'USD', 'PASIVO CORRIENTE', 'USD'],
      ...bg.activoCorriente.map((l, i) => [l.nombre, l.valor.toFixed(2), bg.pasivoCorriente[i]?.nombre || '', (bg.pasivoCorriente[i]?.valor || 0).toFixed(2)]),
      ['TOTAL ACTIVO CORRIENTE', bg.totalActivoCorriente.toFixed(2), 'TOTAL PASIVO CORRIENTE', bg.totalPasivoCorriente.toFixed(2)], [],
      ['ACTIVO NO CORRIENTE', '', 'PASIVO NO CORRIENTE', ''],
      ...bg.activoNoCorriente.map((l, i) => [l.nombre, l.valor.toFixed(2), bg.pasivoNoCorriente[i]?.nombre || '', (bg.pasivoNoCorriente[i]?.valor || 0).toFixed(2)]),
      ['TOTAL ACTIVO NO CORRIENTE', bg.totalActivoNoCorriente.toFixed(2), 'TOTAL PASIVO NO CORRIENTE', bg.totalPasivoNoCorriente.toFixed(2)], [],
      ['', '', 'PATRIMONIO', ''], ...bg.patrimonio.map(l => ['', '', l.nombre, l.valor.toFixed(2)]), [],
      ['TOTAL ACTIVO', bg.totalActivo.toFixed(2), 'TOTAL PASIVO+PATRIMONIO', bg.totalPasivoMasPatrimonio.toFixed(2)],
      [`CUADRA: ${bg.cuadra ? 'SI' : 'NO'} | Dif: $${bg.diferencia.toFixed(2)}`, '', '', ''],
    ])
    XLSX.utils.book_append_sheet(wb, wsBG, 'Balance General')

    const wsER = XLSX.utils.aoa_to_sheet([
      [`ESTADO DE RESULTADOS � ${er.empresa}`], [`Per�odo: ${er.periodo}`], [],
      ['INGRESOS OPERACIONALES', 'USD'], ...er.ingresos.map(l => [l.nombre, l.valor.toFixed(2)]),
      ['TOTAL INGRESOS', er.totalIngresos.toFixed(2)], [],
      ['(-) COSTO DE VENTAS', ''], ...er.costos.map(l => [l.nombre, l.valor.toFixed(2)]),
      ['TOTAL COSTOS', er.totalCostos.toFixed(2)], [],
      ['UTILIDAD BRUTA', er.utilidadBruta.toFixed(2)], [`Margen Bruto: ${er.margenBruto.toFixed(1)}%`, ''], [],
      ['(-) GASTOS OPERACIONALES', ''], ...er.gastosOperacionales.map(l => [l.nombre, l.valor.toFixed(2)]),
      ['TOTAL GASTOS', er.totalGastos.toFixed(2)], [],
      ['UTILIDAD OPERATIVA', er.utilidadOperativa.toFixed(2)],
      ['(-) 15% Participacion Trabajadores', er.participacionTrabajadores.toFixed(2)],
      ['(-) 25% Impuesto a la Renta', er.impuestoRenta.toFixed(2)], [],
      ['UTILIDAD NETA', er.utilidadNeta.toFixed(2)], [`Margen Neto: ${er.margenNeto.toFixed(1)}%`, ''],
    ])
    XLSX.utils.book_append_sheet(wb, wsER, 'Estado de Resultados')

    const wsFC = XLSX.utils.aoa_to_sheet([
      [`FLUJO DE EFECTIVO � ${fc.empresa}`], [`Per�odo: ${fc.periodo} | M�todo: Directo`], [],
      ['ACTIVIDADES OPERATIVAS', 'USD'],
      ['(+) Cobros Clientes', fc.cobrosClientes.toFixed(2)], ['(-) Pagos Proveedores', fc.pagosProveedores.toFixed(2)],
      ['(-) Pagos Sueldos', fc.pagosSueldos.toFixed(2)], ['(-) Pago Impuestos', fc.pagosImpuestos.toFixed(2)],
      ['FLUJO OPERATIVO', fc.flujoOperativo.toFixed(2)], [],
      ['ACTIVIDADES DE INVERSION', ''],
      ['(-) Compra Activos Fijos', fc.compraActivosFijos.toFixed(2)], ['(+) Venta Activos Fijos', fc.ventaActivosFijos.toFixed(2)],
      ['FLUJO DE INVERSION', fc.flujoInversion.toFixed(2)], [],
      ['ACTIVIDADES DE FINANCIAMIENTO', ''],
      ['(+) Prestamos Recibidos', fc.prestamosRecibidos.toFixed(2)], ['(-) Pago Prestamos', fc.pagoPrestamos.toFixed(2)],
      ['FLUJO FINANCIAMIENTO', fc.flujoFinanciamiento.toFixed(2)], [],
      ['VARIACION NETA EFECTIVO', fc.flujoNetoTotal.toFixed(2)],
      ['(+) Saldo Inicial', fc.saldoInicial.toFixed(2)],
      ['SALDO FINAL DE CAJA', fc.saldoFinal.toFixed(2)],
    ])
    XLSX.utils.book_append_sheet(wb, wsFC, 'Flujo de Efectivo')

    XLSX.writeFile(wb, `EstadosFinancieros_${er.empresa.replace(/\s+/g, '_')}_${er.periodo.replace(/\s+/g, '_')}.xlsx`)
  } catch (e) {
    console.error('[estadosFinancieros] Error Excel:', e)
  }
}
