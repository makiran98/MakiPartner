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
import { calcularLiquidacionNominaMes } from './nominaAsientoGenerator'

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
  cuentaDebitoEmpresa: string,
  esNomina = true
): string {
  validarDatosArchivo(items, cuentaDebitoEmpresa)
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
  cuentaDebitoEmpresa: string
): string {
  validarDatosArchivo(items, cuentaDebitoEmpresa)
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
  cuentaDebitoEmpresa: string
): string {
  validarDatosArchivo(items, cuentaDebitoEmpresa)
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
 * Prepara pagos bancarios con datos reales del beneficiario.
 * Nunca inventa cédulas, banco, cuenta ni cuenta de débito de la empresa.
 */
export async function prepararItemsNominaParaBanco(
  empresaId: string | number,
  mes: number,
  anio: number
): Promise<{ items: ItemPagoCash[]; totalPagar: number }> {
  const calculo = await calcularLiquidacionNominaMes(empresaId, mes, anio)
  const empleados: EmpleadoClienteEntity[] = await db.empleadosCliente.toArray()
  const items: ItemPagoCash[] = []
  const faltantes: string[] = []

  for (const empCalc of calculo.detalles) {
    const empEnt = empleados.find(e => String(e.id) === String(empCalc.empleadoId))
    if (!empEnt) {
      faltantes.push(`${empCalc.nombre}: ficha de empleado no encontrada`)
      continue
    }

    const doc = (empEnt.identificacion || '').replace(/\D/g, '')
    const banco = (empEnt.codigoBanco || '').replace(/\D/g, '')
    const numeroCuenta = (empEnt.numeroCuentaBancaria || '').replace(/\D/g, '')
    const tipoCuenta = empEnt.tipoCuentaBancaria
    const errores: string[] = []
    if (!/^\d{10}$|^\d{13}$/.test(doc)) errores.push('cédula/RUC de pago inválido')
    if (!/^\d{2,4}$/.test(banco)) errores.push('código de banco faltante o inválido')
    if (!/^\d{6,20}$/.test(numeroCuenta)) errores.push('número de cuenta faltante o inválido')
    if (empCalc.sueldoNeto <= 0 || !Number.isFinite(empCalc.sueldoNeto)) errores.push('sueldo neto no pagable')

    if (errores.length || (tipoCuenta !== 'AHO' && tipoCuenta !== 'CTE')) {
      if (tipoCuenta !== 'AHO' && tipoCuenta !== 'CTE') errores.push('tipo de cuenta no seleccionado')
      faltantes.push(`${empCalc.nombre}: ${errores.join(', ')}`)
      continue
    }

    items.push({
      identificacion: doc,
      tipoId: inferirTipoId(doc),
      nombreBeneficiario: empCalc.nombre,
      bancoDestinoCodigo: banco,
      tipoCuenta,
      numeroCuenta,
      monto: Math.round(empCalc.sueldoNeto * 100) / 100,
      referencia: `ROL ${String(mes).padStart(2, '0')}-${anio}`,
      email: empEnt.email,
      telefono: empEnt.telefono,
    })
  }

  if (faltantes.length) {
    throw new Error(
      `No se generó el archivo bancario. Completa los datos reales de pago para: ${faltantes.join('; ')}. No se usaron cuentas ni identificaciones de ejemplo.`
    )
  }
  if (items.length === 0) throw new Error('No hay pagos netos válidos para exportar.')

  const totalPagar = Math.round(items.reduce((total, item) => total + item.monto, 0) * 100) / 100
  return { items, totalPagar }
}

/**
 * Valida que no se creen archivos con cuentas o beneficiarios ficticios.
 */
function validarDatosArchivo(items: ItemPagoCash[], cuentaDebitoEmpresa: string): void {
  const cuentaOrigen = (cuentaDebitoEmpresa || '').replace(/\D/g, '')
  if (!/^\d{6,20}$/.test(cuentaOrigen)) {
    throw new Error('Ingresa el número real de la cuenta de débito de la empresa (6 a 20 dígitos).')
  }
  if (!items.length) throw new Error('No hay beneficiarios que exportar.')
  for (const item of items) {
    if (!/^\d{10}$|^\d{13}$/.test((item.identificacion || '').replace(/\D/g, ''))) {
      throw new Error(`Identificación inválida para ${item.nombreBeneficiario}.`)
    }
    if (!/^\d{2,4}$/.test((item.bancoDestinoCodigo || '').replace(/\D/g, ''))) {
      throw new Error(`Código de banco inválido para ${item.nombreBeneficiario}.`)
    }
    if (!/^\d{6,20}$/.test((item.numeroCuenta || '').replace(/\D/g, ''))) {
      throw new Error(`Número de cuenta inválido para ${item.nombreBeneficiario}.`)
    }
    if (item.tipoCuenta !== 'AHO' && item.tipoCuenta !== 'CTE') {
      throw new Error(`Tipo de cuenta inválido para ${item.nombreBeneficiario}.`)
    }
    if (!Number.isFinite(item.monto) || item.monto <= 0) {
      throw new Error(`Monto no pagable para ${item.nombreBeneficiario}.`)
    }
  }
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
  validarDatosArchivo(items, cuentaDebito)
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
