import { db, type AsientoContableEntity } from '../db/database'
import { asegurarPlanCuentas } from './planCuentasSeeder'
import { construirLineasAsientoMovil } from './invoiceJournalBuilder'
import { coincideComprobanteFiscal } from './invoiceDocumentIdentity'
import type { MobileScanItem } from './mobileRelay'

export interface ResultadoAsientoMovil {
  ok: boolean
  asientoId?: string
  duplicado?: boolean
  mensaje: string
  advertencias: string[]
}

function normalizarNombre(valor: string): string {
  return (valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

function error(mensaje: string): ResultadoAsientoMovil {
  return { ok: false, mensaje, advertencias: [] }
}

/**
 * Registra un escaneo móvil como asiento borrador.
 * Nunca auto-asienta: primero exige datos coherentes, empresa existente,
 * cuentas del plan real y partida doble exacta.
 */
export async function registrarBorradorEscaneoMovil(scan: MobileScanItem): Promise<ResultadoAsientoMovil> {
  const empresaId = String(scan.empresaId ?? '').trim()
  if (!empresaId || empresaId === 'general') {
    return error('El escaneo no tiene una empresa contable asignada. Selecciona una empresa en el móvil y vuelve a enviarlo.')
  }

  try {
    const empresas = await db.empresas.toArray()
    const empresa = empresas.find(item => String(item.id) === empresaId)
    if (!empresa) {
      return error('La empresa del escaneo no existe en la base local del Desktop. Sincroniza el catálogo de empresas antes de contabilizar.')
    }
    if (!empresa.ruc) return error('La empresa seleccionada no tiene RUC en el catálogo local.')

    const construido = construirLineasAsientoMovil({
      tipoComprobante: scan.tipoComprobante || '',
      numeroComprobante: scan.numeroComprobante || '',
      fechaEmision: scan.fechaEmision || scan.fecha || '',
      emisorRuc: scan.emisorRuc || '',
      subtotal: Number(scan.subtotal),
      iva: Number(scan.iva),
      total: Number(scan.total),
      notas: scan.notas || '',
    }, empresa.ruc)

    if (!construido.ok || !construido.tipoOperacion || !construido.fecha || !construido.total) {
      return error(construido.error || 'El comprobante móvil no pasó las validaciones contables.')
    }

    const resultadoPlan = await asegurarPlanCuentas(empresaId)
    if (!resultadoPlan.totalCuentas) {
      return error('No se pudo cargar el plan de cuentas de esta empresa.')
    }

    const cuentas = await db.cuentasContables.where('empresaId').equals(empresaId).toArray()
    const cuentasPorCodigo = new Map(cuentas.map(cuenta => [cuenta.codigo, cuenta]))
    const lineas: AsientoContableEntity['lineas'] = []

    for (const sugerida of construido.lineas) {
      const cuenta = cuentasPorCodigo.get(sugerida.codigo)
      if (!cuenta) {
        return error(`Falta la cuenta ${sugerida.codigo} (${sugerida.nombreEsperado}) en el plan de ${empresa.nombre}. No se guardó el asiento.`)
      }
      if (cuenta.tipo !== sugerida.tipo || cuenta.naturaleza !== sugerida.naturaleza) {
        return error(`La cuenta ${sugerida.codigo} tiene tipo o naturaleza incorrectos en el plan de ${empresa.nombre}. No se guardó el asiento.`)
      }
      const nombreReal = normalizarNombre(cuenta.nombre)
      if (!sugerida.tokensNombre.every(token => nombreReal.includes(token))) {
        return error(`La cuenta ${sugerida.codigo} está configurada como "${cuenta.nombre}" y no coincide con "${sugerida.nombreEsperado}". Actualiza o revisa el plan antes de contabilizar.`)
      }
      if (!cuenta.id) return error(`La cuenta ${sugerida.codigo} no tiene ID interno.`)

      lineas.push({
        cuentaId: String(cuenta.id),
        cuentaCodigo: cuenta.codigo,
        cuentaNombre: cuenta.nombre,
        debe: sugerida.debe,
        haber: sugerida.haber,
      })
    }

    const debe = Math.round(lineas.reduce((suma, linea) => suma + linea.debe, 0) * 100) / 100
    const haber = Math.round(lineas.reduce((suma, linea) => suma + linea.haber, 0) * 100) / 100
    if (debe <= 0 || debe !== haber) {
      return error(`El asiento móvil no está balanceado: Debe $${debe.toFixed(2)} / Haber $${haber.toFixed(2)}.`)
    }

    const numero = (scan.numeroComprobante || '').trim()
    const emisorRuc = (scan.emisorRuc || '').replace(/\D/g, '')
    const tercero = (scan.emisorNombre || '').trim()
    // El formato con separadores conserva proveedor/RUC para la auditoría fiscal.
    const documentoRef = `${numero}|${emisorRuc}|${tercero}`
    const asientoId = `mob_${String(scan.id || Date.now()).replace(/[^A-Za-z0-9_-]/g, '_')}`
    const nombreTipo = construido.tipoOperacion === 'compra' ? 'COMPRA' : 'VENTA'
    const asiento: AsientoContableEntity = {
      id: asientoId,
      empresaId,
      fecha: construido.fecha,
      descripcion: `[Móvil] FACTURA ${nombreTipo} ${numero} — ${tercero || 'Tercero pendiente de identificar'}`,
      documentoRef,
      lineas,
      total: debe,
      estado: 'borrador',
    }

    const guardado = await db.transaction('rw', db.asientosContables, async () => {
      const existente = await db.asientosContables
        .where('empresaId')
        .equals(empresaId)
        .and(item => coincideComprobanteFiscal(item.documentoRef, numero, emisorRuc))
        .first()

      if (existente) {
        return { duplicado: true, id: String(existente.id || asientoId) }
      }
      await db.asientosContables.add(asiento)
      return { duplicado: false, id: asientoId }
    })

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('maki_db_reload', { detail: { source: 'mobile_accounting' } }))
      window.dispatchEvent(new Event('db_synced'))
    }

    return {
      ok: true,
      asientoId: guardado.id,
      duplicado: guardado.duplicado,
      mensaje: guardado.duplicado
        ? `El comprobante ${numero} ya tenía un asiento en esta empresa; no se duplicó.`
        : `Asiento borrador creado para ${empresa.nombre}. Debe y Haber cuadran en $${debe.toFixed(2)}.`,
      advertencias: construido.advertencias,
    }
  } catch (err) {
    const detalle = err instanceof Error ? err.message : String(err)
    console.error('[mobileInvoiceAccounting] Error al guardar escaneo:', err)
    return error(`No se guardó el comprobante móvil: ${detalle}`)
  }
}
