import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertCircle, ArrowDownLeft, ArrowUpRight, CheckCircle2, CreditCard, RefreshCw, Wallet } from 'lucide-react'
import { db, type AsientoContableEntity, type CobroPagoDocumentoEntity, type CuentaContableEntity } from './db/database'
import { extraerIdentidadComprobanteFiscal } from './services/invoiceDocumentIdentity'
import { calcularSaldoDocumento, type ResultadoSaldoDocumento } from './services/invoiceSettlement'
import { registrarPagoDocumento } from './services/invoicePaymentService'

type FacturaAbierta = {
  asiento: AsientoContableEntity
  documentoRef: string
  numero: string
  ruc: string
  operacion: 'compra' | 'venta'
  saldo: ResultadoSaldoDocumento
  pagos: CobroPagoDocumentoEntity[]
}

function fechaLocal(): string {
  const fecha = new Date()
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`
}

function moneda(centavos: number): string {
  return new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' }).format(centavos / 100)
}

export default function CobrosPagos({ empresaId }: { empresaId: string }) {
  const [facturas, setFacturas] = useState<FacturaAbierta[]>([])
  const [cuentas, setCuentas] = useState<CuentaContableEntity[]>([])
  const [seleccionada, setSeleccionada] = useState<FacturaAbierta | null>(null)
  const [importe, setImporte] = useState('')
  const [fecha, setFecha] = useState(fechaLocal)
  const [metodo, setMetodo] = useState<CobroPagoDocumentoEntity['metodo']>('transferencia')
  const [cuentaCodigo, setCuentaCodigo] = useState('')
  const [referencia, setReferencia] = useState('')
  const [clavePago, setClavePago] = useState(() => `ui-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`)
  const [cargando, setCargando] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const [mensaje, setMensaje] = useState('')

  const cargar = useCallback(async () => {
    if (!empresaId) {
      setFacturas([])
      setCuentas([])
      setSeleccionada(null)
      return
    }
    setCargando(true)
    setError('')
    try {
      const [asientos, pagos, cuentasEmpresa] = await Promise.all([
        db.asientosContables.where('empresaId').equals(empresaId).and(a => a.estado === 'asentado').toArray(),
        db.cobrosPagos.where('empresaId').equals(empresaId).toArray(),
        db.cuentasContables.where('empresaId').equals(empresaId).toArray(),
      ])
      const abiertas = asientos.flatMap(asiento => {
        if (!asiento.documentoRef) return []
        const venta = asiento.lineas.some(linea => linea.cuentaCodigo === '1.1.05')
        const compra = asiento.lineas.some(linea => linea.cuentaCodigo === '2.1.01')
        if (venta === compra) return []
        const identidad = extraerIdentidadComprobanteFiscal(asiento.documentoRef)
        if (!identidad) return []
        const operacion: 'venta' | 'compra' = venta ? 'venta' : 'compra'
        const pagosFactura = pagos.filter(pago => pago.documentoRef === asiento.documentoRef)
        const saldo = calcularSaldoDocumento(asiento.total, pagosFactura.map(pago => pago.importeCentavos / 100))
        if (!saldo.valido) return []
        return [{ asiento, documentoRef: asiento.documentoRef, numero: identidad.numero, ruc: identidad.ruc, operacion, saldo, pagos: pagosFactura }]
      }).sort((a, b) => b.asiento.fecha.localeCompare(a.asiento.fecha))
      setFacturas(abiertas)
      const cuentasCajaBanco = cuentasEmpresa.filter(cuenta =>
        ['1.1.01', '1.1.02', '1.1.03'].includes(cuenta.codigo) &&
        cuenta.tipo === 'activo' && cuenta.naturaleza === 'deudora'
      )
      setCuentas(cuentasCajaBanco)
      setCuentaCodigo(actual => cuentasCajaBanco.some(cuenta => cuenta.codigo === actual) ? actual : '')
      setSeleccionada(actual => actual ? abiertas.find(f => f.documentoRef === actual.documentoRef) || null : null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar las cuentas por cobrar y pagar.')
      setFacturas([])
      setCuentas([])
    } finally {
      setCargando(false)
    }
  }, [empresaId])

  useEffect(() => {
    void cargar()
    const recargar = () => { void cargar() }
    window.addEventListener('maki_db_reload', recargar)
    window.addEventListener('db_synced', recargar)
    return () => {
      window.removeEventListener('maki_db_reload', recargar)
      window.removeEventListener('db_synced', recargar)
    }
  }, [cargar])

  const resumen = useMemo(() => facturas.reduce((acc, factura) => {
    if (factura.operacion === 'venta') acc.cobrar += factura.saldo.pendienteCentavos
    else acc.pagar += factura.saldo.pendienteCentavos
    return acc
  }, { cobrar: 0, pagar: 0 }), [facturas])

  const registrar = async () => {
    if (!seleccionada) return
    setGuardando(true)
    setError('')
    setMensaje('')
    const resultado = await registrarPagoDocumento({
      empresaId,
      documentoRef: seleccionada.documentoRef,
      tipoOperacion: seleccionada.operacion,
      terceroRuc: seleccionada.ruc,
      fecha,
      importe: Number(importe),
      cuentaMovimientoCodigo: cuentaCodigo,
      metodo,
      referencia,
      idempotencyKey: clavePago,
    })
    setGuardando(false)
    if (!resultado.ok) {
      setError(resultado.error || 'No se pudo guardar el movimiento.')
      return
    }
    setMensaje(`${seleccionada.operacion === 'venta' ? 'Cobro' : 'Pago'} registrado. Saldo pendiente: ${moneda(resultado.saldo?.pendienteCentavos || 0)}.`)
    setImporte('')
    setReferencia('')
    setClavePago(`ui-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`)
    await cargar()
  }

  if (!empresaId) {
    return <div style={{ padding: 24, borderRadius: 12, background: '#171b28', color: '#fbbf24' }}>Selecciona una empresa en el contexto superior para consultar sus facturas.</div>
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, color: '#e5e7eb' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, color: '#fff' }}>Cuentas por cobrar y pagar</h1>
          <p style={{ margin: '6px 0 0', color: '#9ca3af', fontSize: 13 }}>Facturas contabilizadas, abonos y saldos pendientes por empresa.</p>
        </div>
        <button onClick={() => void cargar()} disabled={cargando} style={{ display: 'flex', alignItems: 'center', gap: 8, border: '1px solid #334155', background: '#1e293b', color: '#e2e8f0', borderRadius: 8, padding: '9px 13px', cursor: 'pointer' }}>
          <RefreshCw size={14} /> Actualizar
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 12 }}>
        <div style={{ background: '#111827', border: '1px solid #164e63', borderRadius: 12, padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#67e8f9', fontSize: 12 }}><ArrowDownLeft size={16} /> POR COBRAR</div>
          <div style={{ fontSize: 25, fontWeight: 800, color: '#fff', marginTop: 8 }}>{moneda(resumen.cobrar)}</div>
        </div>
        <div style={{ background: '#111827', border: '1px solid #7c2d12', borderRadius: 12, padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#fdba74', fontSize: 12 }}><ArrowUpRight size={16} /> POR PAGAR</div>
          <div style={{ fontSize: 25, fontWeight: 800, color: '#fff', marginTop: 8 }}>{moneda(resumen.pagar)}</div>
        </div>
      </div>

      {error && <div role="alert" style={{ padding: 12, borderRadius: 8, background: 'rgba(127,29,29,.25)', color: '#fca5a5', display: 'flex', gap: 8 }}><AlertCircle size={16} />{error}</div>}
      {mensaje && <div role="status" style={{ padding: 12, borderRadius: 8, background: 'rgba(20,83,45,.25)', color: '#86efac', display: 'flex', gap: 8 }}><CheckCircle2 size={16} />{mensaje}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.4fr) minmax(300px,.9fr)', gap: 16, alignItems: 'start' }}>
        <section style={{ background: '#111827', border: '1px solid #273449', borderRadius: 12, overflow: 'hidden' }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid #273449', fontWeight: 700, color: '#fff' }}>Facturas pendientes y pagadas</div>
          {cargando ? <div style={{ padding: 24, color: '#9ca3af' }}>Cargando facturas...</div> : facturas.length === 0 ? (
            <div style={{ padding: 24, color: '#9ca3af', textAlign: 'center' }}>No hay facturas contabilizadas con referencias fiscales reconocibles para esta empresa.</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead><tr style={{ color: '#94a3b8', textAlign: 'left' }}>
                  <th style={{ padding: 12 }}>Documento</th><th style={{ padding: 12 }}>Tipo</th><th style={{ padding: 12 }}>Total</th><th style={{ padding: 12 }}>Pendiente</th><th style={{ padding: 12 }}>Estado</th>
                </tr></thead>
                <tbody>
                  {facturas.map(f => (
                    <tr key={f.asiento.id || f.documentoRef} onClick={() => { setSeleccionada(f); setError(''); setMensaje('') }} style={{ cursor: 'pointer', background: seleccionada?.documentoRef === f.documentoRef ? 'rgba(8,145,178,.14)' : 'transparent', borderTop: '1px solid #1f2937' }}>
                      <td style={{ padding: 12 }}><div style={{ color: '#fff', fontWeight: 700 }}>{f.numero}</div><div style={{ color: '#64748b', marginTop: 3 }}>{f.ruc}</div></td>
                      <td style={{ padding: 12, color: f.operacion === 'venta' ? '#67e8f9' : '#fdba74' }}>{f.operacion === 'venta' ? 'Cliente' : 'Proveedor'}</td>
                      <td style={{ padding: 12, whiteSpace: 'nowrap' }}>{moneda(f.saldo.totalCentavos)}</td>
                      <td style={{ padding: 12, whiteSpace: 'nowrap', fontWeight: 700 }}>{moneda(f.saldo.pendienteCentavos)}</td>
                      <td style={{ padding: 12 }}><span style={{ color: f.saldo.estado === 'pagado' ? '#86efac' : f.saldo.estado === 'parcial' ? '#fcd34d' : '#cbd5e1' }}>{f.saldo.estado}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section style={{ background: '#111827', border: '1px solid #273449', borderRadius: 12, padding: 16 }}>
          <h2 style={{ margin: '0 0 6px', color: '#fff', fontSize: 15 }}>Registrar movimiento</h2>
          {!seleccionada ? <p style={{ color: '#94a3b8', fontSize: 13 }}>Selecciona una factura de la lista para registrar un cobro o pago.</p> : (
            <>
              <div style={{ padding: 12, borderRadius: 8, background: '#0b1220', marginBottom: 14 }}>
                <div style={{ color: '#fff', fontWeight: 700 }}>{seleccionada.operacion === 'venta' ? 'Cobro a cliente' : 'Pago a proveedor'} · {seleccionada.numero}</div>
                <div style={{ color: '#94a3b8', fontSize: 12, marginTop: 4 }}>RUC {seleccionada.ruc}</div>
                <div style={{ color: '#fbbf24', fontSize: 12, marginTop: 7 }}>Saldo pendiente: {moneda(seleccionada.saldo.pendienteCentavos)}</div>
              </div>
              <label style={{ display: 'block', color: '#cbd5e1', fontSize: 12, marginBottom: 5 }}>Importe (USD)</label>
              <input type="number" min="0.01" max={seleccionada.saldo.pendienteCentavos / 100} step="0.01" value={importe} onChange={e => setImporte(e.target.value)} placeholder="0.00" style={{ width: '100%', boxSizing: 'border-box', background: '#0b1220', border: '1px solid #334155', borderRadius: 7, padding: 10, color: '#fff', marginBottom: 12 }} />
              <label style={{ display: 'block', color: '#cbd5e1', fontSize: 12, marginBottom: 5 }}>Fecha</label>
              <input type="date" value={fecha} onChange={e => setFecha(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', background: '#0b1220', border: '1px solid #334155', borderRadius: 7, padding: 10, color: '#fff', marginBottom: 12 }} />
              <label style={{ display: 'block', color: '#cbd5e1', fontSize: 12, marginBottom: 5 }}>Método</label>
              <select value={metodo} onChange={e => setMetodo(e.target.value as CobroPagoDocumentoEntity['metodo'])} style={{ width: '100%', boxSizing: 'border-box', background: '#0b1220', border: '1px solid #334155', borderRadius: 7, padding: 10, color: '#fff', marginBottom: 12 }}>
                <option value="transferencia">Transferencia</option><option value="efectivo">Efectivo</option><option value="cheque">Cheque</option><option value="tarjeta">Tarjeta</option><option value="otro">Otro</option>
              </select>
              <label style={{ display: 'block', color: '#cbd5e1', fontSize: 12, marginBottom: 5 }}>Cuenta de Caja o Banco</label>
              <select value={cuentaCodigo} onChange={e => setCuentaCodigo(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', background: '#0b1220', border: '1px solid #334155', borderRadius: 7, padding: 10, color: '#fff', marginBottom: 12 }}>
                <option value="">Selecciona cuenta</option>
                {cuentas.map(c => <option key={c.codigo} value={c.codigo}>{c.codigo} · {c.nombre}</option>)}
              </select>
              <label style={{ display: 'block', color: '#cbd5e1', fontSize: 12, marginBottom: 5 }}>Referencia del pago</label>
              <input value={referencia} onChange={e => setReferencia(e.target.value)} placeholder="N.º de transferencia, cheque, etc." style={{ width: '100%', boxSizing: 'border-box', background: '#0b1220', border: '1px solid #334155', borderRadius: 7, padding: 10, color: '#fff', marginBottom: 14 }} />
              <button onClick={() => void registrar()} disabled={guardando || seleccionada.saldo.pendienteCentavos <= 0 || !importe || Number(importe) <= 0 || Number(importe) * 100 > seleccionada.saldo.pendienteCentavos || !cuentaCodigo || !fecha} style={{ width: '100%', border: 0, borderRadius: 8, padding: 11, background: guardando ? '#334155' : 'linear-gradient(90deg,#0891b2,#2563eb)', color: '#fff', fontWeight: 800, cursor: guardando ? 'wait' : 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8 }}>
                <Wallet size={16} /> {guardando ? 'Guardando...' : seleccionada.operacion === 'venta' ? 'Registrar cobro' : 'Registrar pago'}
              </button>
              <p style={{ color: '#64748b', fontSize: 10, lineHeight: 1.5, marginBottom: 0 }}>El movimiento se guarda junto con su asiento en el Diario. No se permiten pagos superiores al saldo pendiente.</p>
            </>
          )}
        </section>
      </div>

      <section style={{ background: '#111827', border: '1px solid #273449', borderRadius: 12, padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#cbd5e1', fontWeight: 700, fontSize: 13 }}><CreditCard size={16} /> Historial de movimientos</div>
        {seleccionada?.pagos.length ? (
          <div style={{ overflowX: 'auto', marginTop: 10 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead><tr style={{ color: '#94a3b8', textAlign: 'left' }}><th style={{ padding: 9 }}>Fecha</th><th style={{ padding: 9 }}>Método</th><th style={{ padding: 9 }}>Referencia</th><th style={{ padding: 9 }}>Importe</th><th style={{ padding: 9 }}>Asiento</th></tr></thead>
              <tbody>{seleccionada.pagos.map(p => <tr key={p.id} style={{ borderTop: '1px solid #1f2937' }}><td style={{ padding: 9 }}>{p.fecha}</td><td style={{ padding: 9 }}>{p.metodo}</td><td style={{ padding: 9 }}>{p.referencia || '—'}</td><td style={{ padding: 9 }}>{moneda(p.importeCentavos)}</td><td style={{ padding: 9, color: '#67e8f9' }}>{p.asientoPagoId}</td></tr>)}</tbody>
            </table>
          </div>
        ) : <p style={{ color: '#64748b', fontSize: 12, marginBottom: 0 }}>Selecciona una factura para consultar sus cobros o pagos registrados.</p>}
      </section>
    </div>
  )
}
