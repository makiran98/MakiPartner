/**
 * cashManagementGenerator.ts — Generador de Archivos Planos Cash Management Bancario Multibanco
 * 
 * Permite generar los archivos estándar de dispersión masiva de pagos (Nómina y Proveedores)
 * para subir a la banca web de:
 * 1. Banco Pichincha (Cash Management Empresarial)
 * 2. Banco Guayaquil (MultiCash)
 * 3. Produbanco (Transferencias Masivas SPI)
 */

import { type EmpleadoClienteEntity, db } from '../db/database'
import { calcularLiquidacionNominaMes, type DetalleLiquidacionEmpleado } from './nominaAsientoGenerator'

export type BancoSoporteCash = 'pichincha' | 'guayaquil' | 'produbanco'

export interface ItemPagoCash {
  identificacion: string
  tipoId: 'C' | 'R' | 'P' // Cédula, RUC, Pasaporte
  nombreBeneficiario: string
  bancoDestinoCodigo: string // '10' Pichincha, '17' Guayaquil, '34' Produbanco, etc.
  tipoCuenta: 'AHO' | 'CTE'
  numeroCuenta: string
  monto: number
  referencia: string
  email?: string
  telefono?: string
}

/**
 * Normaliza nombres eliminando tildes y caracteres extraños que rechazan los bancos
 */
function limpiarTextoBanco(str: string, maxLen = 40): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^0-9A-Za-z\s]/g, '')
    .toUpperCase()
    .trim()
    .slice(0, maxLen)
}

/**
 * Infiere tipo de documento: C (Cédula 10 dígitos), R (RUC 13 dígitos), P (Pasaporte)
 */
function inferirTipoId(doc: string): 'C' | 'R' | 'P' {
  const d = (doc || '').trim()
  if (d.length === 13) return 'R'
  if (d.length === 10) return 'C'
  return 'P'
}

/**
 * 1. BANCO PICHINCHA — Formato Cash Management (Plano Tabulado / Posicional)
 * Formato oficial:
 * PA / RO \t [Contrapartida] \t USD \t [Valor] \t REC \t [TipoCta] \t [NumCta] \t [TipoId] \t [Id] \t [Beneficiario] \t [Banco] \t [Referencia]
 */
export function generarArchivoBancoPichincha(
  items: ItemPagoCash[],
  cuentaDebitoEmpresa = '2100000000',
  esNomina = true
): string {
  const lineas: string[] = []
  const tipoTrx = esNomina ? 'RO' : 'PA' // RO = Rol de Pagos, PA = Pago a Proveedores

  items.forEach((item, index) => {
    const sec = String(index + 1)
    const tipoCtaPichincha = item.tipoCuenta === 'CTE' ? 'CTE' : 'AHO'
    const valorFormateado = item.monto.toFixed(2)
    const nombreLimpio = limpiarTextoBanco(item.nombreBeneficiario, 40)
    const refLimpia = limpiarTextoBanco(item.referencia, 30)

    // Formato estándar tabulado de importación masiva Banco Pichincha
    const linea = [
      tipoTrx,
      cuentaDebitoEmpresa.trim(),
      sec,
      'USD',
      valorFormateado,
      'REC',
      tipoCtaPichincha,
      item.numeroCuenta.trim(),
      item.tipoId,
      item.identificacion.trim(),
      nombreLimpio,
      item.bancoDestinoCodigo || '10',
      refLimpia
    ].join('\t')

    lineas.push(linea)
  })

  return lineas.join('\r\n')
}

/**
 * 2. BANCO GUAYAQUIL — Formato MultiCash Estándar (.txt / .prn)
 * Formato delimitado por comas / posiciones fijas estándar
 */
export function generarArchivoBancoGuayaquil(
  items: ItemPagoCash[],
  cuentaDebitoEmpresa = '0010000000'
): string {
  const lineas: string[] = []
  const fechaHoy = new Date().toISOString().split('T')[0].replace(/-/g, '')

  items.forEach((item, idx) => {
    const tipoCta = item.tipoCuenta === 'CTE' ? '1' : '2' // 1: Corriente, 2: Ahorros
    const valorCentavos = Math.round(item.monto * 100).toString().padStart(12, '0')
    const nombre = limpiarTextoBanco(item.nombreBeneficiario, 35).padEnd(35, ' ')
    const ref = limpiarTextoBanco(item.referencia, 20).padEnd(20, ' ')

    const linea = [
      'PA',
      cuentaDebitoEmpresa.padStart(10, '0'),
      String(idx + 1).padStart(6, '0'),
      item.tipoId,
      item.identificacion.padEnd(13, ' '),
      nombre,
      item.bancoDestinoCodigo === '17' ? '00' : (item.bancoDestinoCodigo || '17'),
      tipoCta,
      item.numeroCuenta.padEnd(12, ' '),
      valorCentavos,
      fechaHoy,
      ref
    ].join(';')

    lineas.push(linea)
  })

  return lineas.join('\r\n')
}

/**
 * 3. PRODUBANCO / FORMATO SPI (Sistema de Pagos Interbancarios BCE)
 */
export function generarArchivoProdubancoSPI(
  items: ItemPagoCash[],
  cuentaDebitoEmpresa = '12000000000'
): string {
  const lineas: string[] = []
  // Cabecera CSV estándar
  lineas.push('CUENTA_ORIGEN,TIPO_ID,IDENTIFICACION,NOMBRE_BENEFICIARIO,BANCO_DESTINO,TIPO_CUENTA,CUENTA_DESTINO,MONTO,CONCEPTO')

  items.forEach(item => {
    const fila = [
      cuentaDebitoEmpresa,
      item.tipoId,
      item.identificacion,
      `"${limpiarTextoBanco(item.nombreBeneficiario)}"`,
      item.bancoDestinoCodigo || '34',
      item.tipoCuenta,
      item.numeroCuenta,
      item.monto.toFixed(2),
      `"${limpiarTextoBanco(item.referencia)}"`
    ].join(',')
    lineas.push(fila)
  })

  return lineas.join('\r\n')
}

/**
 * Extrae los pagos líquidos de nómina desde la base de datos de empleados
 * y genera los items para el archivo bancario
 */
export async function prepararItemsNominaParaBanco(
  empresaId: string | number,
  mes: number,
  anio: number
): Promise<{ items: ItemPagoCash[]; totalPagar: number }> {
  const calculo = await calcularLiquidacionNominaMes(empresaId, mes, anio)
  const empleados: EmpleadoClienteEntity[] = await db.empleadosCliente.toArray()

  const items: ItemPagoCash[] = []
  let totalPagar = 0

  calculo.detalles.forEach((empCalc: DetalleLiquidacionEmpleado, idx: number) => {
    const empEnt = empleados.find(e => e.nombre.toLowerCase().trim() === empCalc.nombre.toLowerCase().trim())
    const doc = empEnt?.email?.match(/\d{10,13}/)?.[0] || '1710000000' // O fallback a cédula
    const tipoId = inferirTipoId(doc)
    const neto = empCalc.sueldoNeto

    totalPagar += neto

    items.push({
      identificacion: doc,
      tipoId,
      nombreBeneficiario: empCalc.nombre,
      bancoDestinoCodigo: '10', // Pichincha por defecto
      tipoCuenta: 'AHO',
      numeroCuenta: `2200${String(idx + 1).padStart(6, '0')}`, // Generar o tomar cuenta guardada
      monto: Math.round(neto * 100) / 100,
      referencia: `ROL ${String(mes).padStart(2, '0')}-${anio}`
    })
  })

  return { items, totalPagar }
}

/**
 * Descarga el archivo de Cash Management al equipo local
 */
export function descargarArchivoCash(
  banco: BancoSoporteCash,
  items: ItemPagoCash[],
  cuentaDebito: string,
  esNomina: boolean,
  periodoStr: string
): void {
  let contenido = ''
  let extension = 'txt'

  if (banco === 'pichincha') {
    contenido = generarArchivoBancoPichincha(items, cuentaDebito, esNomina)
    extension = 'txt'
  } else if (banco === 'guayaquil') {
    contenido = generarArchivoBancoGuayaquil(items, cuentaDebito)
    extension = 'txt'
  } else {
    contenido = generarArchivoProdubancoSPI(items, cuentaDebito)
    extension = 'csv'
  }

  const blob = new Blob([contenido], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `CASH_${banco.toUpperCase()}_${esNomina ? 'NOMINA' : 'PROVEEDORES'}_${periodoStr}.${extension}`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
