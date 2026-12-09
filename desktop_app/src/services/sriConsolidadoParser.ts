/**
 * sriConsolidadoParser.ts — Ingestor Masivo del Consolidado de Comprobantes SRI en Línea
 * 
 * Permite procesar de un solo golpe el archivo mensual consolidado (.txt / .csv)
 * descargado desde el portal oficial "SRI en Línea" (Comprobantes Electrónicos Recibidos/Emitidos),
 * con detección instantánea de duplicados, filtro del Escudo Anti-Empresas Fantasmas y
 * generación masiva de asientos contables en partida doble estricta.
 */

import { db, type AsientoContableEntity, type EmpresaEntity } from '../db/database'
import { verificarRucFantasma } from './catastroSRI'
import { isPilotoAutomatico } from './autonomousBuzon'
import { asegurarPlanCuentas } from './planCuentasSeeder'

export interface ComprobanteConsolidadoSRI {
  tipoComprobante: string
  secuencial: string
  rucEmisor: string
  razonSocialEmisor: string
  rucReceptor: string
  fechaEmision: string
  claveAcceso: string
  total: number
  subtotal: number
  iva: number
  esFantasma: boolean
  esDuplicado: boolean
  asientoId?: string
}

export interface DesgloseTributarioSRI { subtotal: number; iva: number; total: number }

export function validarDesgloseTributarioSRI(subtotal: number, iva: number, total: number): DesgloseTributarioSRI | null {
  if (![subtotal, iva, total].every(Number.isFinite) || subtotal < 0 || iva < 0 || total <= 0) return null
  const diferenciaCentavos = Math.round((subtotal + iva - total) * 100)
  return Math.abs(diferenciaCentavos) <= 2 ? { subtotal, iva, total } : null
}

export interface ResultadoImportacionSRI {
  ok: boolean
  nombreArchivo: string
  totalComprobantes: number
  nuevosAsentados: number
  omitidosDuplicados: number
  omitidosTipoNoSoportado: number
  fantasmasDetectados: number
  montoTotalProcesado: number
  comprobantes: ComprobanteConsolidadoSRI[]
  advertencias: string[]
}

/**
 * Normaliza cadenas para comparaciones limpias
 */
export function esFacturaSRI(tipoComprobante: string): boolean {
  const tipo = normalizar(tipoComprobante).replace(/[._-]+/g, ' ').trim()
  // El consolidado puede informar el código SRI 01 o el nombre del documento.
  // No se infiere factura cuando el tipo está vacío o no se reconoce.
  return /^(?:01(?:\s|$)|factura(?:\s|$))/.test(tipo)
}

function normalizar(str: string): string {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}

/**
 * Limpia números en formato latino o anglosajón
 */
function parseMonto(val: any): number {
  if (typeof val === 'number') return isNaN(val) ? 0 : val
  if (!val) return 0
  let str = String(val).trim().replace(/[$€£\s]/g, '')
  if (str.includes(',') && str.includes('.')) {
    if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
      str = str.replace(/\./g, '').replace(',', '.')
    } else {
      str = str.replace(/,/g, '')
    }
  } else if (str.includes(',')) {
    str = str.replace(',', '.')
  }
  const n = parseFloat(str)
  return isNaN(n) ? 0 : Math.round(n * 100) / 100
}

/**
 * Parsea fechas variadas a formato estándar YYYY-MM-DD
 */
export function parseFechaISO(val: any): string {
  if (!val) return ''
  const str = String(val).trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    const iso = str.substring(0, 10)
    const [year, month, day] = iso.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? iso : ''
  }
  // DD/MM/YYYY o DD-MM-YYYY
  const m = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/)
  if (m) {
    const d = m[1].padStart(2, '0')
    const mo = m[2].padStart(2, '0')
    const y = m[3].length === 2 ? `20${m[3]}` : m[3]
    const iso = `${y}-${mo}-${d}`
    const [year, month, day] = iso.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? iso : ''
  }
  return ''
}

/**
 * Parsea el archivo de texto o CSV consolidado del portal SRI
 */
export async function procesarConsolidadoSRI(
  archivo: File,
  empresaId: string | number
): Promise<ResultadoImportacionSRI> {
  const eid = String(empresaId)
  await asegurarPlanCuentas(eid)

  const empresas: EmpresaEntity[] = await db.empresas.toArray()
  const empActual = empresas.find(e => String(e.id) === eid)
  const rucEmpresa = (empActual?.ruc || '').trim()
  if (!empActual || !/^\\d{13}$/.test(rucEmpresa.replace(/\\D/g, ''))) {
    return {
      ok: false, nombreArchivo: archivo.name, totalComprobantes: 0, nuevosAsentados: 0,
      omitidosDuplicados: 0, omitidosTipoNoSoportado: 0, fantasmasDetectados: 0,
      montoTotalProcesado: 0, comprobantes: [],
      advertencias: ['No se encontró la empresa seleccionada o su RUC no tiene 13 dígitos. No se importó ningún comprobante.']
    }
  }

  const texto = await archivo.text()
  const lineas = texto.split(/\r?\n/).filter(l => l.trim().length > 0)

  if (lineas.length === 0) {
    return {
      ok: false,
      nombreArchivo: archivo.name,
      totalComprobantes: 0,
      nuevosAsentados: 0,
      omitidosDuplicados: 0,
      omitidosTipoNoSoportado: 0,
      fantasmasDetectados: 0,
      montoTotalProcesado: 0,
      comprobantes: [],
      advertencias: ['El archivo seleccionado está vacío.']
    }
  }

  // Detectar delimitador (\t, ;, ,)
  const firstSample = lineas.slice(0, 5).join('\n')
  let sep = '\t'
  if ((firstSample.match(/;/g) || []).length > (firstSample.match(/\t/g) || []).length) sep = ';'
  else if ((firstSample.match(/,/g) || []).length > (firstSample.match(/\t/g) || []).length) sep = ','

  // Encontrar fila de encabezados
  let headerIndex = -1
  let colTipo = -1
  let colSec = -1
  let colRucEmisor = -1
  let colRazonEmisor = -1
  let colRucReceptor = -1
  let colFecha = -1
  let colClave = -1
  let colTotal = -1
  let colSubtotal = -1
  let colIva = -1

  for (let r = 0; r < Math.min(lineas.length, 10); r++) {
    const cols = lineas[r].split(sep).map(c => normalizar(c.replace(/["']/g, '')))
    cols.forEach((col, i) => {
      if (colTipo === -1 && (col.includes('comprobante') || col.includes('tipo'))) colTipo = i
      if (colSec === -1 && (col.includes('serie') || col.includes('secuencial') || col.includes('numero') || col === 'num')) colSec = i
      if (colRucEmisor === -1 && (col.includes('ruc') || col.includes('emisor')) && !col.includes('social')) colRucEmisor = i
      if (colRazonEmisor === -1 && (col.includes('razon') || col.includes('social') || col.includes('nombre'))) colRazonEmisor = i
      if (colRucReceptor === -1 && (col.includes('receptor') || col.includes('cliente'))) colRucReceptor = i
      if (colFecha === -1 && (col.includes('fecha') || col.includes('emision'))) colFecha = i
      if (colClave === -1 && (col.includes('clave') || col.includes('autorizacion'))) colClave = i
      if (colSubtotal === -1 && (col.startsWith('subtotal') || col.includes('base imponible'))) colSubtotal = i
      if (colIva === -1 && (col === 'iva' || col.includes('valor iva') || col.includes('iva total'))) colIva = i
      if (colTotal === -1 && (col === 'total' || col.includes('importe total') || col.includes('total comprobante'))) colTotal = i
    })

    if (colRucEmisor !== -1 && (colTotal !== -1 || colSec !== -1)) {
      headerIndex = r
      break
    }
  }

  // Si no se encontró fila formal, asignar índices típicos del reporte oficial SRI TXT
  if (headerIndex === -1) {
    headerIndex = 0
    colRucEmisor = 0
    colRazonEmisor = 1
    colTipo = 2
    colSec = 3
    colClave = 4
    colFecha = 5
    colTotal = 6
  }

  // Cargar asientos existentes para verificación O(1) de duplicados
  const asientosExistentes = await db.asientosContables
    .where('empresaId')
    .equals(eid)
    .toArray()
  const refsExistentes = new Set(asientosExistentes.map(a => a.documentoRef).filter(Boolean))

  const comprobantesProcesados: ComprobanteConsolidadoSRI[] = []
  let nuevosAsentados = 0
  let omitidosDuplicados = 0
  let omitidosTipoNoSoportado = 0
  let fantasmasDetectados = 0
  let montoTotalProcesado = 0
  const advertencias: string[] = []

  const piloto = isPilotoAutomatico()

  for (let r = headerIndex + 1; r < lineas.length; r++) {
    const rawCols = lineas[r].split(sep).map(c => c.trim().replace(/^["']|["']$/g, ''))
    if (rawCols.length < 3) continue

    const rucEmisor = colRucEmisor !== -1 ? rawCols[colRucEmisor] : ''
    if (!/^\\d{13}$/.test(rucEmisor.replace(/\\D/g, ''))) {
      advertencias.push('Fila ' + (r + 1) + ': RUC emisor inválido; comprobante omitido.')
      continue
    }

    const razonSocialEmisor = colRazonEmisor !== -1 ? rawCols[colRazonEmisor] : 'PROVEEDOR SRI'
    const tipoComp = colTipo !== -1 ? (rawCols[colTipo] || '') : ''
    const secuencial = colSec !== -1 ? rawCols[colSec] : `SRI-${r}`
    const claveAcceso = colClave !== -1 ? rawCols[colClave] : ''
    const fechaEmision = colFecha !== -1 ? parseFechaISO(rawCols[colFecha]) : ''
    const rucReceptor = colRucReceptor !== -1 ? rawCols[colRucReceptor] : rucEmpresa
    const total = colTotal !== -1 ? parseMonto(rawCols[colTotal]) : 0
    const subtotal = colSubtotal !== -1 ? parseMonto(rawCols[colSubtotal]) : NaN
    const iva = colIva !== -1 ? parseMonto(rawCols[colIva]) : NaN

    // Nunca aplicar el asiento de factura a retenciones, notas de crédito,
    // liquidaciones u otros tipos. Se omiten hasta disponer de reglas propias.
    if (!esFacturaSRI(tipoComp)) {
      omitidosTipoNoSoportado++
      advertencias.push('Fila ' + (r + 1) + ': comprobante "' + (tipoComp || 'sin tipo') + '" omitido; no tiene reglas contables verificadas.')
      continue
    }

    if (total <= 0) continue
    if (!fechaEmision) {
      omitidosTipoNoSoportado++
      advertencias.push('Fila ' + (r + 1) + ': fecha de emisión ausente o inválida; comprobante omitido.')
      continue
    }
    if (!Number.isFinite(subtotal) || !Number.isFinite(iva)) {
      omitidosTipoNoSoportado++
      advertencias.push('Fila ' + (r + 1) + ': faltan subtotal e IVA explícitos; no se aplica una tarifa supuesta y el comprobante queda omitido.')
      continue
    }
    if (!validarDesgloseTributarioSRI(subtotal, iva, total)) {
      omitidosTipoNoSoportado++
      advertencias.push('Fila ' + (r + 1) + ': subtotal + IVA no coincide con el total; comprobante omitido para revisión.')
      continue
    }

    // 1. Detección de duplicados
    const esDuplicado = refsExistentes.has(secuencial) || (claveAcceso && refsExistentes.has(claveAcceso))
    if (esDuplicado) {
      omitidosDuplicados++
      comprobantesProcesados.push({
        tipoComprobante: tipoComp,
        secuencial,
        rucEmisor,
        razonSocialEmisor,
        rucReceptor,
        fechaEmision,
        claveAcceso,
        total,
        subtotal,
        iva,
        esFantasma: false,
        esDuplicado: true
      })
      continue
    }

    // 2. Escudo Anti-Empresas Fantasmas SRI
    const fantasma = verificarRucFantasma(rucEmisor)
    const esFantasma = fantasma !== null
    if (esFantasma) {
      fantasmasDetectados++
      advertencias.push(`🚨 ALERTA ROJA SRI: Proveedor ${razonSocialEmisor} (RUC: ${rucEmisor}) figura en Catastro de Empresas Fantasmas.`)
    }

    montoTotalProcesado += total

    // Determinar si es Venta o Compra
    const rucEmisorNormalizado = rucEmisor.replace(/\\D/g, '')
    const rucReceptorNormalizado = rucReceptor.replace(/\\D/g, '')
    const rucEmpresaNormalizado = rucEmpresa.replace(/\\D/g, '')
    const esVenta = rucEmisorNormalizado === rucEmpresaNormalizado
    const esCompra = rucReceptorNormalizado === rucEmpresaNormalizado
    if (esVenta === esCompra) {
      advertencias.push('Fila ' + (r + 1) + ': los RUC de emisor y receptor no identifican una compra o venta de la empresa seleccionada; comprobante omitido.')
      continue
    }

    const lineasAsiento: AsientoContableEntity['lineas'] = []

    if (esVenta) {
      // ── VENTA ──
      lineasAsiento.push({
        cuentaId: `${eid}-1.1.03`,
        cuentaCodigo: '1.1.03',
        cuentaNombre: 'Cuentas y Documentos por Cobrar Clientes',
        debe: total,
        haber: 0
      })
      lineasAsiento.push({
        cuentaId: `${eid}-4.1.01`,
        cuentaCodigo: '4.1.01',
        cuentaNombre: 'Ventas de Bienes y Servicios Tarifa 15%',
        debe: 0,
        haber: subtotal
      })
      if (iva > 0) {
        lineasAsiento.push({
          cuentaId: `${eid}-2.1.09`,
          cuentaCodigo: '2.1.09',
          cuentaNombre: 'Débito Fiscal IVA en Ventas',
          debe: 0,
          haber: iva
        })
      }
    } else {
      // ── COMPRA ──
      lineasAsiento.push({
        cuentaId: `${eid}-6.1.12`,
        cuentaCodigo: '6.1.12',
        cuentaNombre: `Compras y Suministros - ${razonSocialEmisor.slice(0, 30)}`,
        debe: subtotal,
        haber: 0
      })
      if (iva > 0) {
        lineasAsiento.push({
          cuentaId: `${eid}-1.1.05`,
          cuentaCodigo: '1.1.05',
          cuentaNombre: 'Crédito Tributario IVA en Compras',
          debe: iva,
          haber: 0
        })
      }
      lineasAsiento.push({
        cuentaId: `${eid}-2.1.01`,
        cuentaCodigo: '2.1.01',
        cuentaNombre: `Cuentas por Pagar Proveedores - ${razonSocialEmisor.slice(0, 30)}`,
        debe: 0,
        haber: total
      })
    }

    const autoAsentar = piloto && !esFantasma
    const asientoId = `asiento-sri-${eid}-${Date.now()}-${r}`

    const nuevoAsiento: AsientoContableEntity = {
      id: asientoId,
      empresaId: eid,
      fecha: fechaEmision,
      descripcion: `${tipoComp.toUpperCase()}: ${secuencial} - ${razonSocialEmisor} ${esFantasma ? '(🚨 NO DEDUCIBLE - FANTASMA SRI)' : ''}`,
      documentoRef: secuencial,
      lineas: lineasAsiento,
      total,
      estado: autoAsentar ? 'asentado' : 'borrador'
    }

    await db.asientosContables.add(nuevoAsiento)
    refsExistentes.add(secuencial)
    if (claveAcceso) refsExistentes.add(claveAcceso)
    nuevosAsentados++

    comprobantesProcesados.push({
      tipoComprobante: tipoComp,
      secuencial,
      rucEmisor,
      razonSocialEmisor,
      rucReceptor,
      fechaEmision,
      claveAcceso,
      total,
      subtotal,
      iva,
      esFantasma,
      esDuplicado: false,
      asientoId
    })
  }

  window.dispatchEvent(new CustomEvent('maki_db_reload', { detail: { source: 'sri_consolidado' } }))

  return {
    ok: true,
    nombreArchivo: archivo.name,
    totalComprobantes: comprobantesProcesados.length,
    nuevosAsentados,
    omitidosDuplicados,
    omitidosTipoNoSoportado,
    fantasmasDetectados,
    montoTotalProcesado: Math.round(montoTotalProcesado * 100) / 100,
    comprobantes: comprobantesProcesados,
    advertencias
  }
}
