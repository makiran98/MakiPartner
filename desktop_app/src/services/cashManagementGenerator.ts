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
  bancoDestinoCodigo: string // código de institución financiera del banco destino
  tipoCuenta: 'AHO' | 'CTE'
  numeroCuenta: string
  monto: number
  referencia: string
  email?: string
  telefono?: string
  direccion?: string
  ciudad?: string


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
  if (/^\\d{13}$/.test(d)) return 'R'
  if (/^\\d{10}$/.test(d)) return 'C'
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
 * 3. PRODUBANCO — PAGOS FULL / CASH MANAGEMENT (archivo plano TXT).
 * La guía oficial exige 20 campos separados por TABULADOR.
 * Este archivo corresponde a pagos locales con crédito a cuenta (CTA), no
 * a un mensaje SPI genérico del Banco Central.
 */
export function generarArchivoProdubancoSPI(
  items: ItemPagoCash[],
  cuentaDebitoEmpresa: string
): string {
  validarDatosArchivo(items, cuentaDebitoEmpresa)
  const cuentaEmpresa = (cuentaDebitoEmpresa || '').replace(/\\D/g, '')
  if (!/^\\d{1,11}$/.test(cuentaEmpresa)) {
    throw new Error('Produbanco requiere la cuenta de la empresa con máximo 11 dígitos.')
  }
  const cuentaEmpresaFormato = cuentaEmpresa.padStart(11, '0')

  const lineas = items.map((item, indice) => {
    if (indice + 1 > 9_999_999) {
      throw new Error('La secuencia de pagos excede los 7 dígitos permitidos por Produbanco.')
    }

    const codigoBanco = (item.bancoDestinoCodigo || '').replace(/\\D/g, '').padStart(4, '0')
    if (!/^\\d{4}$/.test(codigoBanco)) {
      throw new Error(`Código de institución financiera inválido para ${item.nombreBeneficiario}.`)
    }

    const numeroCuentaRaw = (item.numeroCuenta || '').replace(/\\D/g, '')
    const esProdubanco = codigoBanco === '0036'
    if (esProdubanco && numeroCuentaRaw.length > 11) {
      throw new Error(`La cuenta Produbanco de ${item.nombreBeneficiario} no puede superar 11 dígitos.`)
    }
    const numeroCuenta = esProdubanco ? numeroCuentaRaw.padStart(11, '0') : numeroCuentaRaw
    const identificacion = (item.identificacion || '').trim().toUpperCase()
    const nombre = limpiarTextoBanco(item.nombreBeneficiario, 40)
    const direccion = limpiarTextoBanco(item.direccion || '', 40)
    const ciudad = limpiarTextoBanco(item.ciudad || '', 20)
    const telefono = (item.telefono || '').replace(/[^0-9+]/g, '').slice(0, 20)
    const referencia = limpiarTextoBanco(item.referencia || '', 200)
    const referenciaAdicional = item.email ? `|${item.email.trim()}` : ''

    if (item.email && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(item.email.trim())) {
      throw new Error(`Correo electrónico inválido para ${item.nombreBeneficiario}.`)
    }

    const valorCentavos = Math.round(item.monto * 100)
    if (!Number.isSafeInteger(valorCentavos) || valorCentavos <= 0 || valorCentavos > 9_999_999_999_999) {
      throw new Error(`El monto de ${item.nombreBeneficiario} supera el formato admitido por Produbanco.`)
    }

    // A-T: Código, Cuenta Empresa, Secuencia, Comprobante, Contrapartida,
    // Moneda, Valor, Forma Pago, Banco, Tipo Cuenta, Cuenta destino,
    // Tipo ID, ID, Beneficiario, Dirección, Ciudad, Teléfono, Localidad,
    // Referencia y Referencia adicional.
    return [
      'PA',
      cuentaEmpresaFormato,
      String(indice + 1),
      '',
      numeroCuenta,
      'USD',
      String(valorCentavos).padStart(13, '0'),
      'CTA',
      codigoBanco,
      item.tipoCuenta,
      numeroCuenta,
      item.tipoId,
      identificacion,
      nombre,
      direccion,
      ciudad,
      telefono,
      '',
      referencia,
      referenciaAdicional,
    ].join('\\t')
  })

  return lineas.join('\\r\\n')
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
      ciudad: empEnt.ciudad,
      direccion: empEnt.direccion,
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
  const cuentaOrigen = (cuentaDebitoEmpresa || '').replace(/\\D/g, '')
  if (!/^\\d{1,20}$/.test(cuentaOrigen)) {
    throw new Error('Ingresa el número real de la cuenta de débito de la empresa (máximo 20 dígitos).')
  }
  if (!items.length) throw new Error('No hay beneficiarios que exportar.')

  for (const item of items) {
    const identificacion = (item.identificacion || '').trim().toUpperCase()
    const identificacionValida =
      (item.tipoId === 'C' && /^\\d{10}$/.test(identificacion)) ||
      (item.tipoId === 'R' && /^\\d{13}$/.test(identificacion)) ||
      (item.tipoId === 'P' && /^[A-Z0-9]{1,13}$/.test(identificacion))
    if (!identificacionValida) {
      throw new Error(`Identificación o tipo de documento inválido para ${item.nombreBeneficiario}.`)
    }
    if (!/^\\d{2,4}$/.test((item.bancoDestinoCodigo || '').replace(/\\D/g, ''))) {
      throw new Error(`Código de banco inválido para ${item.nombreBeneficiario}.`)
    }
    if (!/^\\d{1,30}$/.test((item.numeroCuenta || '').replace(/\\D/g, ''))) {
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
    extension = 'txt'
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
