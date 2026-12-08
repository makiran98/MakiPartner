/**
 * aiAccountingAgent.ts — Motor Autónomo de Asientos Contables en Partida Doble
 * Genera asientos de diario equilibrados (Debe = Haber exacto) a partir de
 * comprobantes fiscales XML o datos extraídos por OCR.
 */

import { db, type AsientoContableEntity } from '../db/database'
import type { ComprobanteFiscalData } from './xmlFiscalParser'

export interface GeneracionAsientoResultado {
  ok: boolean
  asiento?: AsientoContableEntity
  advertencias: string[]
  esAutomatizado: boolean
  explicacion: string
}

// ─── Cuentas Contables Estándar por Defecto ──────────────────────────────────
const CUENTAS_DEFAULT = {
  // Activo
  CAJA: { codigo: '1.1.01', nombre: 'Caja General', tipo: 'activo' as const },
  BANCOS: { codigo: '1.1.02', nombre: 'Bancos e Instituciones Financieras', tipo: 'activo' as const },
  CLIENTES: { codigo: '1.1.03', nombre: 'Cuentas y Documentos por Cobrar Clientes', tipo: 'activo' as const },
  IVA_COMPRAS: { codigo: '1.1.05', nombre: 'Crédito Tributario IVA (Compras)', tipo: 'activo' as const },
  RET_FUENTE_FAVOR: { codigo: '1.1.07', nombre: 'Retenciones en la Fuente a Favor', tipo: 'activo' as const },
  // Pasivo
  PROVEEDORES: { codigo: '2.1.01', nombre: 'Cuentas y Documentos por Pagar Proveedores', tipo: 'pasivo' as const },
  IVA_VENTAS: { codigo: '2.1.05', nombre: 'Débito Fiscal IVA en Ventas', tipo: 'pasivo' as const },
  RET_FUENTE_PAGAR: { codigo: '2.1.07', nombre: 'Retenciones en la Fuente por Pagar (SRI)', tipo: 'pasivo' as const },
  RET_IVA_PAGAR: { codigo: '2.1.08', nombre: 'Retención de IVA por Pagar (SRI)', tipo: 'pasivo' as const },
  // Ingresos
  VENTAS: { codigo: '4.1.01', nombre: 'Ventas de Bienes y Prestación de Servicios', tipo: 'ingreso' as const },
  // Gastos / Costos
  COSTO_VENTAS: { codigo: '5.1.01', nombre: 'Costo de Ventas e Inventario', tipo: 'costo' as const },
  GASTO_ADMIN: { codigo: '5.2.01', nombre: 'Gastos Administrativos Generales', tipo: 'gasto' as const },
  GASTO_SUMINISTROS: { codigo: '5.2.02', nombre: 'Suministros y Papelería de Oficina', tipo: 'gasto' as const },
  GASTO_SERVICIOS: { codigo: '5.2.03', nombre: 'Servicios Básicos y Telecomunicaciones', tipo: 'gasto' as const },
  GASTO_HONORARIOS: { codigo: '5.2.04', nombre: 'Honorarios Profesionales y Asesorías', tipo: 'gasto' as const },
  GASTO_MANTENIMIENTO: { codigo: '5.2.05', nombre: 'Mantenimiento y Reparaciones', tipo: 'gasto' as const },
  GASTO_COMBUSTIBLE: { codigo: '5.2.06', nombre: 'Combustibles y Lubricantes', tipo: 'gasto' as const },
  GASTO_BANCARIO: { codigo: '5.3.01', nombre: 'Comisiones y Servicios Bancarios', tipo: 'gasto' as const },
}

/**
 * Deduce la cuenta de gasto adecuada según el texto de la descripción o proveedor
 */
function deducirCuentaGasto(descripcion: string, proveedor: string): { codigo: string; nombre: string } {
  const texto = `${descripcion} ${proveedor}`.toLowerCase()

  if (texto.includes('gasolina') || texto.includes('combustible') || texto.includes('diesel') || texto.includes('primax') || texto.includes('petroecuador')) {
    return CUENTAS_DEFAULT.GASTO_COMBUSTIBLE
  }
  if (texto.includes('honorarios') || texto.includes('abogado') || texto.includes('asesoria') || texto.includes('auditoria') || texto.includes('legal')) {
    return CUENTAS_DEFAULT.GASTO_HONORARIOS
  }
  if (texto.includes('papel') || texto.includes('toner') || texto.includes('suministro') || texto.includes('impresora') || texto.includes('utiles') || texto.includes('computo')) {
    return CUENTAS_DEFAULT.GASTO_SUMINISTROS
  }
  if (texto.includes('luz') || texto.includes('agua') || texto.includes('telefono') || texto.includes('internet') || texto.includes('cnt') || texto.includes('claro') || texto.includes('movistar')) {
    return CUENTAS_DEFAULT.GASTO_SERVICIOS
  }
  if (texto.includes('mantenimiento') || texto.includes('taller') || texto.includes('repuesto') || texto.includes('limpieza') || texto.includes('reparacion')) {
    return CUENTAS_DEFAULT.GASTO_MANTENIMIENTO
  }
  if (texto.includes('comision') || texto.includes('banco') || texto.includes('debito') || texto.includes('chequera') || texto.includes('transferencia')) {
    return CUENTAS_DEFAULT.GASTO_BANCARIO
  }

  return CUENTAS_DEFAULT.GASTO_ADMIN
}

/**
 * Genera y registra un asiento contable automático en partida doble estricta
 */
export async function generarAsientoDesdeComprobante(
  comprobante: ComprobanteFiscalData,
  empresaId: string,
  rucEmpresaActiva: string,
  autoAsentar = false
): Promise<GeneracionAsientoResultado> {
  const advertencias: string[] = []

  // 1. Determinar si es Compra o Venta comparando RUC
  const rucLimpioEmpresa = (rucEmpresaActiva || '').trim().toLowerCase()
  const rucEmisor = (comprobante.emisor.ruc || '').trim().toLowerCase()
  const rucReceptor = (comprobante.receptor.identificacion || '').trim().toLowerCase()

  const esVenta = rucEmisor === rucLimpioEmpresa
  const esCompra = !esVenta && (rucReceptor === rucLimpioEmpresa || !rucReceptor)

  const lineas: AsientoContableEntity['lineas'] = []
  const subtotal = Math.round((comprobante.totales.subtotalSinImpuestos || comprobante.totales.importeTotal) * 100) / 100
  const iva = Math.round((comprobante.totales.ivaTotal || 0) * 100) / 100
  const total = Math.round((comprobante.totales.importeTotal || (subtotal + iva)) * 100) / 100

  // Descripción base de los ítems
  const itemsDesc = comprobante.detalles.length > 0
    ? comprobante.detalles.map(d => d.descripcion).slice(0, 3).join(', ')
    : comprobante.tipoDoc.toUpperCase()

  // ─── CASO 1: FACTURA DE COMPRA (EGRESO / GASTO) ───────────────────────────
  if (esCompra || comprobante.tipoDoc === 'factura' && !esVenta) {
    const cuentaGasto = deducirCuentaGasto(itemsDesc, comprobante.emisor.razonSocial)

    // Línea 1: Gasto / Costo (DEBE)
    lineas.push({
      cuentaId: cuentaGasto.codigo,
      cuentaCodigo: cuentaGasto.codigo,
      cuentaNombre: cuentaGasto.nombre,
      debe: subtotal,
      haber: 0,
    })

    // Línea 2: Crédito Tributario IVA 15% (DEBE)
    if (iva > 0) {
      lineas.push({
        cuentaId: CUENTAS_DEFAULT.IVA_COMPRAS.codigo,
        cuentaCodigo: CUENTAS_DEFAULT.IVA_COMPRAS.codigo,
        cuentaNombre: CUENTAS_DEFAULT.IVA_COMPRAS.nombre,
        debe: iva,
        haber: 0,
      })
    }

    // Línea 3: Cuentas por Pagar Proveedores (HABER)
    lineas.push({
      cuentaId: CUENTAS_DEFAULT.PROVEEDORES.codigo,
      cuentaCodigo: CUENTAS_DEFAULT.PROVEEDORES.codigo,
      cuentaNombre: `${CUENTAS_DEFAULT.PROVEEDORES.nombre} - ${comprobante.emisor.razonSocial.slice(0, 30)}`,
      debe: 0,
      haber: total,
    })
  }

  // ─── CASO 2: FACTURA DE VENTA (INGRESO) ───────────────────────────────────
  else if (esVenta) {
    // Línea 1: Cuentas por Cobrar Clientes (DEBE)
    lineas.push({
      cuentaId: CUENTAS_DEFAULT.CLIENTES.codigo,
      cuentaCodigo: CUENTAS_DEFAULT.CLIENTES.codigo,
      cuentaNombre: `${CUENTAS_DEFAULT.CLIENTES.nombre} - ${comprobante.receptor.razonSocial.slice(0, 30)}`,
      debe: total,
      haber: 0,
    })

    // Línea 2: Ingresos por Ventas (HABER)
    lineas.push({
      cuentaId: CUENTAS_DEFAULT.VENTAS.codigo,
      cuentaCodigo: CUENTAS_DEFAULT.VENTAS.codigo,
      cuentaNombre: CUENTAS_DEFAULT.VENTAS.nombre,
      debe: 0,
      haber: subtotal,
    })

    // Línea 3: IVA en Ventas / Débito Fiscal (HABER)
    if (iva > 0) {
      lineas.push({
        cuentaId: CUENTAS_DEFAULT.IVA_VENTAS.codigo,
        cuentaCodigo: CUENTAS_DEFAULT.IVA_VENTAS.codigo,
        cuentaNombre: CUENTAS_DEFAULT.IVA_VENTAS.nombre,
        debe: 0,
        haber: iva,
      })
    }
  }

  // ─── CASO 3: RETENCIÓN RECIBIDA O EMITIDA ─────────────────────────────────
  else if (comprobante.tipoDoc === 'retencion') {
    const totalRet = Math.round((comprobante.totales.importeTotal || 0) * 100) / 100
    lineas.push({
      cuentaId: CUENTAS_DEFAULT.RET_FUENTE_FAVOR.codigo,
      cuentaCodigo: CUENTAS_DEFAULT.RET_FUENTE_FAVOR.codigo,
      cuentaNombre: CUENTAS_DEFAULT.RET_FUENTE_FAVOR.nombre,
      debe: totalRet,
      haber: 0,
    })
    lineas.push({
      cuentaId: CUENTAS_DEFAULT.CLIENTES.codigo,
      cuentaCodigo: CUENTAS_DEFAULT.CLIENTES.codigo,
      cuentaNombre: CUENTAS_DEFAULT.CLIENTES.nombre,
      debe: 0,
      haber: totalRet,
    })
  }

  // ─── VALIDACIÓN ESTRICTA DE PARTIDA DOBLE (DEBE === HABER) ────────────────
  const sumaDebe = Math.round(lineas.reduce((s, l) => s + l.debe, 0) * 100) / 100
  const sumaHaber = Math.round(lineas.reduce((s, l) => s + l.haber, 0) * 100) / 100
  const diferencia = Math.round((sumaDebe - sumaHaber) * 100) / 100

  if (Math.abs(diferencia) > 0.001) {
    if (Math.abs(diferencia) <= 0.05) {
      // Ajuste automático por redondeo de centavos
      lineas[0].debe = Math.round((lineas[0].debe - diferencia) * 100) / 100
      advertencias.push(`Ajuste de centavos por redondeo aplicado ($${diferencia.toFixed(2)})`)
    } else {
      advertencias.push(`Descuadre en partida doble: Debe ($${sumaDebe}) ≠ Haber ($${sumaHaber})`)
      return {
        ok: false,
        advertencias,
        esAutomatizado: true,
        explicacion: `El comprobante no pudo balancearse automáticamente. Diferencia: $${diferencia}`,
      }
    }
  }

  // Alerta de bancarización obligatoria (SRI: compras > $1,000)
  if (total >= 1000) {
    advertencias.push('Monto ≥ $1,000. Requiere respaldo bancario (transferencia/cheque) para deducibilidad del SRI.')
  }

  const nuevoAsiento: AsientoContableEntity = {
    empresaId,
    fecha: comprobante.fechaEmision || new Date().toISOString().split('T')[0],
    descripcion: `${comprobante.tipoDoc.toUpperCase()}: ${comprobante.numeroComprobante} - ${comprobante.emisor.razonSocial || comprobante.receptor.razonSocial} (${itemsDesc})`,
    documentoRef: comprobante.numeroComprobante,
    lineas,
    total: Math.round(lineas.reduce((s, l) => s + l.debe, 0) * 100) / 100,
    estado: autoAsentar ? 'asentado' : 'borrador',
  }

  // Guardar en la base de datos Dexie
  try {
    await db.asientosContables.add(nuevoAsiento)
    window.dispatchEvent(new CustomEvent('maki_db_reload', { detail: { source: 'ai_bookkeeper' } }))
    window.dispatchEvent(new Event('db_synced'))
  } catch (dbErr) {
    console.warn('[aiAccountingAgent] Error guardando asiento en Dexie:', dbErr)
  }

  return {
    ok: true,
    asiento: nuevoAsiento,
    advertencias,
    esAutomatizado: true,
    explicacion: `Asiento generado exitosamente con partida doble balanceada ($${nuevoAsiento.total}).`,
  }
}
