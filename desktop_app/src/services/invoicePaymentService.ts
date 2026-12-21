import { db, type AsientoContableEntity, type CobroPagoDocumentoEntity } from '../db/database'
import { extraerIdentidadComprobanteFiscal } from './invoiceDocumentIdentity'
import { calcularSaldoDocumento, type ResultadoSaldoDocumento } from './invoiceSettlement'

export interface NuevoPagoDocumento {
  empresaId: string
  documentoRef: string
  tipoOperacion: 'compra' | 'venta'
  terceroRuc: string
  fecha: string
  importe: number
  cuentaMovimientoCodigo: string
  metodo: CobroPagoDocumentoEntity['metodo']
  referencia: string
  /** Clave estable del origen (banco/importación/formulario) para impedir reintentos duplicados. */
  idempotencyKey: string
}

export interface ResultadoRegistroPago {
  ok: boolean
  pago?: CobroPagoDocumentoEntity
  saldo?: ResultadoSaldoDocumento
  error?: string
}

export function normalizarFechaPago(valor: string): string | null {
  const match = String(valor || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return null
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? `${match[1]}-${match[2]}-${match[3]}`
    : null
}

export function convertirImporteACentavos(valor: number): number | null {
  if (!Number.isFinite(valor) || valor <= 0) return null
  const centavos = Math.round((valor + Number.EPSILON) * 100)
  return Number.isSafeInteger(centavos) && centavos > 0 ? centavos : null
}

/** Verifica que la línea de clientes/proveedores represente exactamente el total de la factura. */
export function validarLineaControlFactura(
  totalFactura: number,
  tipoOperacion: 'compra' | 'venta',
  linea: { debe: number; haber: number } | undefined
): boolean {
  const totalCentavos = convertirImporteACentavos(totalFactura)
  if (!totalCentavos || !linea) return false
  const debe = Number.isFinite(linea.debe) && linea.debe >= 0 ? Math.round((linea.debe + Number.EPSILON) * 100) : -1
  const haber = Number.isFinite(linea.haber) && linea.haber >= 0 ? Math.round((linea.haber + Number.EPSILON) * 100) : -1
  return tipoOperacion === 'venta'
    ? debe === totalCentavos && haber === 0
    : haber === totalCentavos && debe === 0
}

/** Comprueba partida doble e integridad de la factura antes de aceptar un cobro/pago. */
export function validarAsientoFacturaParaPago(
  factura: Pick<AsientoContableEntity, 'total' | 'lineas'>,
  tipoOperacion: 'compra' | 'venta'
): boolean {
  const totalCentavos = convertirImporteACentavos(factura.total)
  if (!totalCentavos || !Array.isArray(factura.lineas) || factura.lineas.length < 2) return false
  let debeCentavos = 0
  let haberCentavos = 0
  for (const linea of factura.lineas) {
    if (!linea || !Number.isFinite(linea.debe) || !Number.isFinite(linea.haber) ||
        linea.debe < 0 || linea.haber < 0 || (linea.debe > 0 && linea.haber > 0)) return false
    debeCentavos += Math.round((linea.debe + Number.EPSILON) * 100)
    haberCentavos += Math.round((linea.haber + Number.EPSILON) * 100)
  }
  if (!Number.isSafeInteger(debeCentavos) || !Number.isSafeInteger(haberCentavos) ||
      debeCentavos !== totalCentavos || haberCentavos !== totalCentavos) return false
  const cuentaControl = tipoOperacion === 'venta' ? '1.1.05' : '2.1.01'
  const lineasControl = factura.lineas.filter(linea => linea.cuentaCodigo === cuentaControl)
  return lineasControl.length === 1 && validarLineaControlFactura(factura.total, tipoOperacion, lineasControl[0])
}

/**
 * Registra un cobro de cliente o pago a proveedor contra un asiento de factura
 * ya contabilizado. La transacción verifica empresa, identidad fiscal, cuenta
 * de control, saldo disponible e idempotencia antes de persistir el movimiento.
 */
export async function registrarPagoDocumento(datos: NuevoPagoDocumento): Promise<ResultadoRegistroPago> {
  const empresaId = String(datos.empresaId || '').trim()
  const documentoRef = String(datos.documentoRef || '').trim()
  const terceroRuc = String(datos.terceroRuc || '').replace(/\D/g, '')
  const idempotencyKey = String(datos.idempotencyKey || '').trim()
  const referencia = String(datos.referencia || '').trim()
  const importeCentavos = convertirImporteACentavos(datos.importe)

  if (!empresaId) return { ok: false, error: 'Selecciona una empresa válida.' }
  if (!documentoRef || !/^\d{13}$/.test(terceroRuc)) return { ok: false, error: 'La factura y el RUC de 13 dígitos son obligatorios.' }
  if (!idempotencyKey || idempotencyKey.length > 200) return { ok: false, error: 'Se requiere una clave única del pago (máximo 200 caracteres) para impedir duplicados.' }
  if (normalizarFechaPago(datos.fecha) !== datos.fecha) {
    return { ok: false, error: 'La fecha del pago debe ser una fecha real con formato AAAA-MM-DD.' }
  }
  if (!importeCentavos) return { ok: false, error: 'El importe del pago debe ser mayor que cero y válido en centavos.' }
  if (!['efectivo', 'transferencia', 'cheque', 'tarjeta', 'otro'].includes(datos.metodo)) return { ok: false, error: 'El método de pago no es válido.' }
  const identidad = extraerIdentidadComprobanteFiscal(documentoRef)
  if (!identidad || identidad.ruc !== terceroRuc) return { ok: false, error: 'La referencia fiscal no coincide con el RUC del tercero.' }

  try {
    const resultado = await db.transaction('rw', db.asientosContables, db.cobrosPagos, db.cuentasContables, async () => {
      const claveExistente = await db.cobrosPagos
        .where('[empresaId+idempotencyKey]')
        .equals([empresaId, idempotencyKey])
        .first()
      if (claveExistente) return { ok: false as const, error: 'Este pago ya fue registrado; se bloqueó el duplicado.' }

      const candidatos = await db.asientosContables
        .where('empresaId').equals(empresaId)
        .and(asiento => asiento.documentoRef === documentoRef && asiento.estado === 'asentado')
        .toArray()
      if (candidatos.length !== 1) {
        return { ok: false as const, error: candidatos.length === 0
          ? 'No existe una factura contabilizada con esa referencia en la empresa seleccionada.'
          : 'Hay más de un asiento con esa referencia; se requiere revisión antes de aplicar el pago.' }
      }

      const factura = candidatos[0]
      const cuentaControl = datos.tipoOperacion === 'venta' ? '1.1.05' : '2.1.01'
      const lineasControl = factura.lineas.filter(linea => linea.cuentaCodigo === cuentaControl)
      if (!validarAsientoFacturaParaPago(factura, datos.tipoOperacion)) {
        return { ok: false as const, error: 'El asiento de factura no cuadra, tiene líneas inválidas o la cuenta de Clientes/Proveedores no coincide exactamente con el total. Se bloqueó el pago.' }
      }
      const lineaControl = lineasControl[0]

      const cuentaMovimiento = await db.cuentasContables
        .where('empresaId').equals(empresaId)
        .and(cuenta => cuenta.codigo === datos.cuentaMovimientoCodigo)
        .first()
      if (!cuentaMovimiento || !cuentaMovimiento.id || cuentaMovimiento.tipo !== 'activo' ||
          cuentaMovimiento.naturaleza !== 'deudora' ||
          !['1.1.01', '1.1.02', '1.1.03'].includes(cuentaMovimiento.codigo)) {
        return { ok: false as const, error: 'Selecciona una cuenta de Caja, Caja Chica o Bancos válida de esta empresa.' }
      }

      const pagosPrevios = await db.cobrosPagos
        .where('[empresaId+documentoRef]')
        .equals([empresaId, documentoRef])
        .toArray()
      if (pagosPrevios.some(pago => pago.tipoOperacion !== datos.tipoOperacion || pago.terceroRuc !== terceroRuc)) {
        return { ok: false as const, error: 'Los pagos existentes no coinciden con el tipo de operación o RUC de la factura.' }
      }

      const saldo = calcularSaldoDocumento(
        factura.total,
        [...pagosPrevios.map(pago => pago.importeCentavos / 100), importeCentavos / 100]
      )
      if (!saldo.valido) return { ok: false as const, error: saldo.error || 'El pago excede el saldo disponible.' }

      const pagoId = `pago-${empresaId}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
      const asientoPagoId = `asiento-pago-${pagoId}`
      const importe = importeCentavos / 100
      const lineasPago: AsientoContableEntity['lineas'] = datos.tipoOperacion === 'venta'
        ? [
            { cuentaId: String(cuentaMovimiento.id), cuentaCodigo: cuentaMovimiento.codigo, cuentaNombre: cuentaMovimiento.nombre, debe: importe, haber: 0 },
            { cuentaId: lineaControl.cuentaId, cuentaCodigo: lineaControl.cuentaCodigo, cuentaNombre: lineaControl.cuentaNombre, debe: 0, haber: importe },
          ]
        : [
            { cuentaId: lineaControl.cuentaId, cuentaCodigo: lineaControl.cuentaCodigo, cuentaNombre: lineaControl.cuentaNombre, debe: importe, haber: 0 },
            { cuentaId: String(cuentaMovimiento.id), cuentaCodigo: cuentaMovimiento.codigo, cuentaNombre: cuentaMovimiento.nombre, debe: 0, haber: importe },
          ]
      const asientoPago: AsientoContableEntity = {
        id: asientoPagoId,
        empresaId,
        fecha: datos.fecha,
        descripcion: `${datos.tipoOperacion === 'venta' ? 'COBRO' : 'PAGO'} FACTURA ${identidad.numero} - ${terceroRuc} - ${referencia || datos.metodo}`,
        documentoRef: `PAGO|${documentoRef}|${idempotencyKey}`,
        lineas: lineasPago,
        total: importe,
        estado: 'asentado',
      }
      const pago: CobroPagoDocumentoEntity = {
        id: pagoId,
        empresaId,
        documentoRef,
        tipoOperacion: datos.tipoOperacion,
        terceroRuc,
        fecha: datos.fecha,
        importeCentavos,
        metodo: datos.metodo,
        referencia,
        idempotencyKey,
        asientoPagoId,
        cuentaMovimientoCodigo: cuentaMovimiento.codigo,
        creadoEn: new Date().toISOString(),
      }
      await db.asientosContables.add(asientoPago)
      await db.cobrosPagos.add(pago)
      return { ok: true as const, pago, saldo }
    })

    if (resultado.ok && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('maki_db_reload', { detail: { source: 'invoice_payment' } }))
      window.dispatchEvent(new Event('db_synced'))
    }
    return resultado
  } catch (error) {
    const detalle = error instanceof Error ? error.message : String(error)
    return { ok: false, error: `No se pudo registrar el pago: ${detalle}` }
  }
}
