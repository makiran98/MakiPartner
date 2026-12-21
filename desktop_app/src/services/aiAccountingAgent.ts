/**
 * aiAccountingAgent.ts — Motor de asientos a partir de comprobantes fiscales.
 * Las cuentas se validan contra el plan real de la empresa antes de guardar.
 */

import { db, type AsientoContableEntity } from '../db/database'
import { asegurarPlanCuentas } from './planCuentasSeeder'
import type { ComprobanteFiscalData } from './xmlFiscalParser'
import { construirLineasAsientoFactura } from './invoiceJournalBuilder'
import { coincideComprobanteFiscal } from './invoiceDocumentIdentity'

export interface GeneracionAsientoResultado {
  ok: boolean
  asiento?: AsientoContableEntity
  advertencias: string[]
  esAutomatizado: boolean
  explicacion: string
}

function normalizarNombre(valor: string): string {
  return (valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

function fallo(explicacion: string, advertencias: string[] = []): GeneracionAsientoResultado {
  return {
    ok: false,
    advertencias,
    esAutomatizado: true,
    explicacion,
  }
}

/**
 * Genera un asiento de factura ecuatoriana.
 *
 * Importante:
 * - Solo admite facturas SRI en USD. Retenciones, notas de crédito y
 *   liquidaciones quedan bloqueadas hasta implementar sus reglas específicas.
 * - No crea asientos si falta una cuenta, si el plan tiene códigos incompatibles,
 *   si el RUC no identifica compra/venta o si los importes no cuadran.
 * - El registro se guarda con ID y se protege contra comprobantes duplicados.
 */
export async function generarAsientoDesdeComprobante(
  comprobante: ComprobanteFiscalData,
  empresaId: string,
  rucEmpresaActiva: string,
  autoAsentar = false
): Promise<GeneracionAsientoResultado> {
  const eid = String(empresaId || '').trim()
  if (!eid) return fallo('No se especificó la empresa a la que pertenece el asiento.')

  const construccion = construirLineasAsientoFactura(comprobante, rucEmpresaActiva)
  if (!construccion.ok || !construccion.tipoOperacion || !construccion.fecha || !construccion.total) {
    return fallo(construccion.error || 'No se pudo construir un asiento válido.', construccion.advertencias)
  }

  try {
    const resultadoPlan = await asegurarPlanCuentas(eid)
    if (!resultadoPlan.totalCuentas) {
      return fallo('No se pudo cargar el plan de cuentas de la empresa. No se guardó el asiento.')
    }

    const cuentasEmpresa = await db.cuentasContables.where('empresaId').equals(eid).toArray()
    const cuentasPorCodigo = new Map(cuentasEmpresa.map(cuenta => [cuenta.codigo, cuenta]))
    const lineas: AsientoContableEntity['lineas'] = []

    for (const sugerida of construccion.lineas) {
      const cuenta = cuentasPorCodigo.get(sugerida.codigo)
      if (!cuenta) {
        return fallo(`Falta la cuenta ${sugerida.codigo} (${sugerida.nombreEsperado}) en el plan de la empresa. No se guardó el asiento.`)
      }
      if (cuenta.tipo !== sugerida.tipo || cuenta.naturaleza !== sugerida.naturaleza) {
        return fallo(`La cuenta ${sugerida.codigo} no tiene el tipo o naturaleza esperados. Revisa el plan de cuentas antes de contabilizar.`)
      }

      const nombreReal = normalizarNombre(cuenta.nombre)
      const nombreValido = sugerida.tokensNombre.every(token => nombreReal.includes(token))
      if (!nombreValido) {
        return fallo(`La cuenta ${sugerida.codigo} está configurada como "${cuenta.nombre}", pero se necesita "${sugerida.nombreEsperado}". El plan podría pertenecer a una versión anterior; no se contabilizó.`)
      }
      if (!cuenta.id) {
        return fallo(`La cuenta ${sugerida.codigo} no tiene identificador interno. Corrige el plan antes de contabilizar.`)
      }

      lineas.push({
        cuentaId: String(cuenta.id),
        cuentaCodigo: cuenta.codigo,
        cuentaNombre: cuenta.nombre,
        debe: sugerida.debe,
        haber: sugerida.haber,
      })
    }

    const sumaDebe = Math.round(lineas.reduce((suma, linea) => suma + linea.debe, 0) * 100) / 100
    const sumaHaber = Math.round(lineas.reduce((suma, linea) => suma + linea.haber, 0) * 100) / 100
    if (sumaDebe !== sumaHaber || sumaDebe <= 0) {
      return fallo(`El asiento no pasó la validación de partida doble: Debe $${sumaDebe.toFixed(2)} / Haber $${sumaHaber.toFixed(2)}. No se guardó.`)
    }

    const numeroDocumento = comprobante.numeroComprobante.trim()
    const nombreTercero = construccion.tipoOperacion === 'compra'
      ? comprobante.emisor.razonSocial
      : comprobante.receptor.razonSocial
    const rucTercero = construccion.tipoOperacion === 'compra'
      ? comprobante.emisor.ruc
      : comprobante.receptor.identificacion
    // FiscalAuditorService consume la referencia como numero|RUC|razón social.
    const documentoRef = `${numeroDocumento}|${(rucTercero || '').replace(/\D/g, '')}|${nombreTercero || ''}`
    const descripcionDetalle = Array.isArray(comprobante.detalles)
      ? comprobante.detalles.map(item => item.descripcion || '').filter(Boolean).slice(0, 3).join(', ')
      : ''
    const nuevoAsiento: AsientoContableEntity = {
      id: `asiento-${eid}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      empresaId: eid,
      fecha: construccion.fecha,
      descripcion: `FACTURA ${construccion.tipoOperacion.toUpperCase()}: ${numeroDocumento} - ${nombreTercero || 'Tercero'}${descripcionDetalle ? ` (${descripcionDetalle})` : ''}`,
      documentoRef,
      lineas,
      total: sumaDebe,
      estado: autoAsentar ? 'asentado' : 'borrador',
    }

    // Verificar duplicados dentro de la misma transacción para evitar carreras.
    const guardado = await db.transaction('rw', db.asientosContables, async () => {
      const duplicado = await db.asientosContables
        .where('empresaId')
        .equals(eid)
        .and(asiento => coincideComprobanteFiscal(asiento.documentoRef, numeroDocumento, rucTercero || ''))
        .first()
      if (duplicado) return false
      await db.asientosContables.add(nuevoAsiento)
      return true
    })

    if (!guardado) {
      return fallo(`La factura ${documentoRef} ya tiene un asiento registrado para esta empresa. No se creó un duplicado.`)
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('maki_db_reload', { detail: { source: 'ai_bookkeeper' } }))
      window.dispatchEvent(new Event('db_synced'))
    }

    const advertencias = [...construccion.advertencias]
    if (!autoAsentar) advertencias.push('El asiento quedó en borrador para revisión y aprobación del contador.')

    return {
      ok: true,
      asiento: nuevoAsiento,
      advertencias,
      esAutomatizado: true,
      explicacion: `Asiento generado y guardado. Debe y Haber cuadran en $${nuevoAsiento.total.toFixed(2)}.`,
    }
  } catch (error) {
    const detalle = error instanceof Error ? error.message : String(error)
    console.error('[aiAccountingAgent] No se pudo guardar el asiento:', error)
    return fallo(`No se guardó el asiento por un error de base de datos: ${detalle}`)
  }
}
