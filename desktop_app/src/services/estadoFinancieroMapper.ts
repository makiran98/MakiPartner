import type { LineaBalanceEngine } from './balanceComprobacionEngine'

export type CategoriaEstadoFinanciero =
  | 'activo_corriente' | 'activo_no_corriente'
  | 'pasivo_corriente' | 'pasivo_no_corriente'
  | 'patrimonio' | 'ingresos' | 'costos' | 'gastos' | 'sin_mapear'

export interface CuentaEstadoFinancieroMapeada {
  id: string
  nombre: string
  saldoActual: number
  saldoAnterior: number
  categoria: CategoriaEstadoFinanciero
}

/**
 * Convierte saldos deudores/acreedores a saldo natural sin perder el signo.
 * Las cuentas correctoras (p. ej. depreciación acumulada) deben reducir su
 * rubro; por eso no se aplica Math.abs(). El saldo inicial representa el
 * cierre inmediatamente anterior al mes consultado.
 */
export function mapearLineaEstadoFinanciero(linea: LineaBalanceEngine): CuentaEstadoFinancieroMapeada {
  const codigo = linea.codigo || ''
  let categoria: CategoriaEstadoFinanciero = 'sin_mapear'
  if (codigo.startsWith('1.1')) categoria = 'activo_corriente'
  else if (codigo.startsWith('1.2') || codigo.startsWith('1')) categoria = 'activo_no_corriente'
  else if (codigo.startsWith('2.1')) categoria = 'pasivo_corriente'
  else if (codigo.startsWith('2.2') || codigo.startsWith('2')) categoria = 'pasivo_no_corriente'
  else if (codigo.startsWith('3')) categoria = 'patrimonio'
  else if (codigo.startsWith('4')) categoria = 'ingresos'
  else if (codigo.startsWith('5.1') || linea.tipo === 'costo') categoria = 'costos'
  else if (codigo.startsWith('5.2') || codigo.startsWith('5') || linea.tipo === 'gasto') categoria = 'gastos'

  const naturalezaDeudora = ['activo_corriente', 'activo_no_corriente', 'costos', 'gastos'].includes(categoria)
    || (categoria === 'sin_mapear' && ['activo', 'costo', 'gasto'].includes(linea.tipo))
  const saldoNatural = (deudor: number, acreedor: number) =>
    naturalezaDeudora ? deudor - acreedor : acreedor - deudor

  return {
    id: linea.codigo,
    nombre: linea.nombre,
    saldoActual: saldoNatural(linea.saldoDeudorFinal, linea.saldoAcreedor2),
    saldoAnterior: saldoNatural(linea.saldoDeudorInicial, linea.saldoAcreedor),
    categoria,
  }
}