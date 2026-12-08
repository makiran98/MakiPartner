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
  return /^(?:01(?:\\s|$)|factura(?:\\s|$))/.test(tipo)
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
function parseFechaISO(val: any): string {
  if (!val) return new Date().toISOString().split('T')[0]
  const str = String(val).trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.substring(0, 10)
  }
  // DD/MM/YYYY o DD-MM-YYYY
  const m = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/)
  if (m) {
    const d = m[1].padStart(2, '0')
    const mo = m[2].padStart(2, '0')
    const y = m[3].length === 2 ? `20${m[3]}` : m[3]
    return `${y}-${mo}-${d}`
  }
  return new Date().toISOString().split('T')[0]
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
  const empActual = empresas.find(e => String(e.id) === eid) || empresas[0]
  const rucEmpresa = (empActual?.ruc || '').trim()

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
      if (colTotal === -1 && (col.includes('total') || col.includes('importe') || col.includes('valor'))) colTotal = i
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
    if (!rucEmisor || rucEmisor.length < 10) continue

    const razonSocialEmisor = colRazonEmisor !== -1 ? rawCols[colRazonEmisor] : 'PROVEEDOR SRI'
    const tipoComp = colTipo !== -1 ? rawCols[colTipo] : 'Factura'
    const secuencial = colSec !== -1 ? rawCols[colSec] : `SRI-${r}`
    const claveAcceso = colClave !== -1 ? rawCols[colClave] : ''
    const fechaEmision = colFecha !== -1 ? parseFechaISO(rawCols[colFecha]) : new Date().toISOString().split('T')[0]
    const rucReceptor = colRucReceptor !== -1 ? rawCols[colRucReceptor] : rucEmpresa
    const total = colTotal !== -1 ? parseMonto(rawCols[colTotal]) : 0

    // Nunca aplicar el asiento de factura a retenciones, notas de crédito,
    // liquidaciones u otros tipos. Se omiten hasta disponer de reglas propias.
    if (!esFacturaSRI(tipoComp)) {
      omitidosTipoNoSoportado++
      advertencias.push('Fila ' + (r + 1) + ': comprobante "' + (tipoComp || 'sin tipo') + '" omitido; no tiene reglas contables verificadas.')
      continue
    }

    if (total <= 0) continue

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
        subtotal: Math.round((total / 1.15) * 100) / 100,
        iva: Math.round((total - (total / 1.15)) * 100) / 100,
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

    // Cálculos tributarios estándar Ecuador (Tarifa IVA 15%)
    const subtotal = Math.round((total / 1.15) * 100) / 100
    const iva = Math.round((total - subtotal) * 100) / 100
    montoTotalProcesado += total

    // Determinar si es Venta o Compra
    const esVenta = rucEmisor.toLowerCase() === rucEmpresa.toLowerCase()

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
