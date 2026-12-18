import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { db, type AsientoContableEntity, type CuentaContableEntity } from './db/database'
import { sqliteRecords } from './db/sqliteRecords'

const usaSQLiteEscritorio = () => typeof window !== 'undefined' && !!(window as any).makiElectron?.db?.records
import { useEmpresas } from './context/EmpresasContext'
import {
  BookOpen, Calendar, Search, CheckCircle2, Hash, FileText,
  List, Landmark, AlertTriangle
} from 'lucide-react'

const fmt = (n: number) => `$${n.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const fmtSaldo = (saldo: number) => saldo >= 0 ? `${fmt(saldo)} Deudor` : `${fmt(Math.abs(saldo))} Acreedor`

interface MovimientoMayor {
  id: string
  fecha: string
  documentoRef: string
  descripcion: string
  cuentaCodigo: string
  cuentaNombre: string
  debe: number
  haber: number
  estado: string
}

export default function LibroMayor() {
  const { activeEmpresaId } = useEmpresas()
  const [asientos, setAsientos] = useState<AsientoContableEntity[]>([])
  const [cuentas, setCuentas] = useState<CuentaContableEntity[]>([])
  const [busqueda, setBusqueda] = useState('')
  const [vista, setVista] = useState<'diario' | 'mayor'>('diario')
  const [cuentaSeleccionada, setCuentaSeleccionada] = useState('')
  const [fechaDesde, setFechaDesde] = useState('')
  const [fechaHasta, setFechaHasta] = useState('')

  useEffect(() => {
    if (!activeEmpresaId) {
      setAsientos([])
      setCuentas([])
      setCuentaSeleccionada('')
      return
    }

    let activo = true
    const loadData = async () => {
      try {
        const eid = activeEmpresaId.toString()
        const [_asientos, _cuentas] = usaSQLiteEscritorio()
          ? await Promise.all([
              sqliteRecords.list<AsientoContableEntity>('asientosContables', eid),
              sqliteRecords.list<CuentaContableEntity>('cuentasContables', eid),
            ])
          : await Promise.all([
              db.asientosContables.where('empresaId').equals(eid).toArray(),
              db.cuentasContables.where('empresaId').equals(eid).sortBy('codigo'),
            ])
        _cuentas.sort((a, b) => String(a.codigo || '').localeCompare(String(b.codigo || '')))
        if (!activo) return
        setAsientos(_asientos.sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '')).reverse())
        const detalle = _cuentas.filter(cuenta => cuenta.nivel === 3)
        setCuentas(detalle)
        setCuentaSeleccionada(actual =>
          detalle.some(cuenta => cuenta.codigo === actual) ? actual : (detalle[0]?.codigo || '')
        )
      } catch (error) {
        console.error('[LibroMayor] Error cargando libros:', error)
        if (activo) {
          setAsientos([])
          setCuentas([])
        }
      }
    }

    const recargar = () => { void loadData() }
    void loadData()
    window.addEventListener('maki_db_reload', recargar)
    window.addEventListener('db_synced', recargar)
    return () => {
      activo = false
      window.removeEventListener('maki_db_reload', recargar)
      window.removeEventListener('db_synced', recargar)
    }
  }, [activeEmpresaId])

  const textoBusqueda = busqueda.trim().toLowerCase()
  const asientosFiltrados = asientos.filter(asiento =>
    (asiento.descripcion || '').toLowerCase().includes(textoBusqueda) ||
    (asiento.documentoRef || '').toLowerCase().includes(textoBusqueda) ||
    (asiento.lineas || []).some(linea =>
      (linea.cuentaNombre || '').toLowerCase().includes(textoBusqueda) ||
      (linea.cuentaCodigo || '').toLowerCase().includes(textoBusqueda)
    )
  )

  // Los totales del Diario se calculan sobre sus líneas reales, no se presumen iguales.
  const debeTotal = asientosFiltrados.reduce(
    (sum, asiento) => sum + (asiento.lineas || []).reduce((s, linea) => s + (Number(linea.debe) || 0), 0), 0
  )
  const haberTotal = asientosFiltrados.reduce(
    (sum, asiento) => sum + (asiento.lineas || []).reduce((s, linea) => s + (Number(linea.haber) || 0), 0), 0
  )
  const diferenciaGlobal = Math.round((debeTotal - haberTotal) * 100) / 100

  const movimientosBrutos: MovimientoMayor[] = asientos
    .filter(asiento => asiento.estado === 'asentado')
    .flatMap(asiento => (asiento.lineas || [])
      .filter(linea => linea.cuentaCodigo === cuentaSeleccionada)
      .map((linea, indice) => ({
        id: `${asiento.id}-${indice}`,
        fecha: asiento.fecha || '',
        documentoRef: asiento.documentoRef || '',
        descripcion: asiento.descripcion || '',
        cuentaCodigo: linea.cuentaCodigo || '',
        cuentaNombre: linea.cuentaNombre || '',
        debe: Number(linea.debe) || 0,
        haber: Number(linea.haber) || 0,
        estado: asiento.estado,
      })))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.documentoRef.localeCompare(b.documentoRef))

  const saldoAnterior = movimientosBrutos
    .filter(mov => fechaDesde && mov.fecha < fechaDesde)
    .reduce((saldo, mov) => saldo + mov.debe - mov.haber, 0)

  const movimientosEnRango = movimientosBrutos.filter(mov =>
    (!fechaDesde || mov.fecha >= fechaDesde) &&
    (!fechaHasta || mov.fecha <= fechaHasta)
  )

  let saldoAcumulado = saldoAnterior
  const movimientosConSaldo = movimientosEnRango.map(movimiento => {
    saldoAcumulado = Math.round((saldoAcumulado + movimiento.debe - movimiento.haber) * 100) / 100
    return { ...movimiento, saldo: saldoAcumulado }
  })
  const movimientosVisibles = movimientosConSaldo.filter(mov =>
    !textoBusqueda ||
    mov.descripcion.toLowerCase().includes(textoBusqueda) ||
    mov.documentoRef.toLowerCase().includes(textoBusqueda)
  )
  const debeCuenta = movimientosEnRango.reduce((sum, mov) => sum + mov.debe, 0)
  const haberCuenta = movimientosEnRango.reduce((sum, mov) => sum + mov.haber, 0)
  const cuentaInfo = cuentas.find(cuenta => cuenta.codigo === cuentaSeleccionada)
  const cuadreGlobal = Math.abs(diferenciaGlobal) < 0.01

  if (!activeEmpresaId) {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#0a0c10' }}>
        <BookOpen size={48} style={{ color: '#4b5563', marginBottom: 16 }} />
        <h2 style={{ color: '#fff', margin: 0 }}>Libro Mayor Contable</h2>
        <p style={{ color: '#9ca3af' }}>Selecciona una empresa para visualizar el Diario General y el Libro Mayor.</p>
      </div>
    )
  }

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#0a0c10', height: '100%', overflow: 'hidden' }}>
      <header style={{ padding: '24px 28px', borderBottom: '1px solid rgba(255,255,255,0.05)', background: 'rgba(26,29,45,0.3)', flexShrink: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 18 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: '#fff', display: 'flex', alignItems: 'center', gap: 10 }}>
              <BookOpen style={{ color: '#00aaff' }} /> Libro Mayor y Diario General
            </h1>
            <p style={{ margin: '6px 0 0', color: '#9ca3af', fontSize: 13 }}>
              Diario por asiento y movimientos cronológicos por cuenta contable.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <div style={{ background: 'rgba(0,170,255,0.08)', border: '1px solid rgba(0,170,255,0.2)', padding: '9px 13px', borderRadius: 8 }}>
              <div style={{ color: '#38bdf8', fontSize: 10, fontWeight: 700, textTransform: 'uppercase' }}>Debe real</div>
              <div style={{ color: '#fff', fontSize: 17, fontWeight: 800 }}>{fmt(debeTotal)}</div>
            </div>
            <div style={{ background: 'rgba(0,170,255,0.08)', border: '1px solid rgba(0,170,255,0.2)', padding: '9px 13px', borderRadius: 8 }}>
              <div style={{ color: '#38bdf8', fontSize: 10, fontWeight: 700, textTransform: 'uppercase' }}>Haber real</div>
              <div style={{ color: '#fff', fontSize: 17, fontWeight: 800 }}>{fmt(haberTotal)}</div>
            </div>
            <div style={{ background: cuadreGlobal ? 'rgba(34,197,94,0.08)' : 'rgba(239,68,68,0.1)', border: `1px solid ${cuadreGlobal ? 'rgba(34,197,94,0.2)' : 'rgba(239,68,68,0.3)'}`, padding: '9px 13px', borderRadius: 8 }}>
              <div style={{ color: cuadreGlobal ? '#22c55e' : '#f87171', fontSize: 10, fontWeight: 700, textTransform: 'uppercase' }}>Diferencia</div>
              <div style={{ color: '#fff', fontSize: 17, fontWeight: 800 }}>{fmt(diferenciaGlobal)}</div>
            </div>
          </div>
        </div>

        <div style={{ marginTop: 18, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 6, padding: 4, background: 'rgba(255,255,255,0.04)', borderRadius: 9 }}>
            <button onClick={() => setVista('diario')} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '8px 13px', borderRadius: 7, border: 'none', cursor: 'pointer', background: vista === 'diario' ? 'rgba(0,170,255,0.17)' : 'transparent', color: vista === 'diario' ? '#38bdf8' : '#9ca3af', fontWeight: 700, fontSize: 12 }}>
              <List size={14} /> Diario General
            </button>
            <button onClick={() => setVista('mayor')} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '8px 13px', borderRadius: 7, border: 'none', cursor: 'pointer', background: vista === 'mayor' ? 'rgba(0,170,255,0.17)' : 'transparent', color: vista === 'mayor' ? '#38bdf8' : '#9ca3af', fontWeight: 700, fontSize: 12 }}>
              <Landmark size={14} /> Mayor por cuenta
            </button>
          </div>

          <div style={{ position: 'relative', flex: 1, minWidth: 210, maxWidth: 400 }}>
            <Search size={16} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
            <input
              type="text"
              placeholder={vista === 'diario' ? 'Buscar asiento, documento o cuenta...' : 'Buscar movimiento o documento...'}
              value={busqueda}
              onChange={event => setBusqueda(event.target.value)}
              style={{ width: '100%', boxSizing: 'border-box', padding: '10px 14px 10px 38px', background: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#fff', fontSize: 13, outline: 'none' }}
            />
          </div>
        </div>

        {vista === 'mayor' && (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
            <select value={cuentaSeleccionada} onChange={event => setCuentaSeleccionada(event.target.value)} style={{ flex: 1, minWidth: 250, padding: '9px 12px', background: '#141a27', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, color: '#fff' }}>
              <option value="">Selecciona una cuenta</option>
              {cuentas.map(cuenta => <option key={cuenta.codigo} value={cuenta.codigo}>{cuenta.codigo} — {cuenta.nombre}</option>)}
            </select>
            <label style={{ display: 'flex', alignItems: 'center', gap: 7, color: '#9ca3af', fontSize: 11 }}>
              Desde
              <input type="date" value={fechaDesde} onChange={event => setFechaDesde(event.target.value)} style={{ padding: '8px', background: '#141a27', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 7, color: '#fff' }} />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 7, color: '#9ca3af', fontSize: 11 }}>
              Hasta
              <input type="date" value={fechaHasta} onChange={event => setFechaHasta(event.target.value)} style={{ padding: '8px', background: '#141a27', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 7, color: '#fff' }} />
            </label>
            <button onClick={() => { setFechaDesde(''); setFechaHasta(''); setBusqueda('') }} style={{ padding: '8px 11px', borderRadius: 7, border: '1px solid rgba(255,255,255,0.1)', background: 'transparent', color: '#9ca3af', cursor: 'pointer' }}>Limpiar filtros</button>
          </div>
        )}
      </header>

      <div style={{ flex: 1, overflowY: 'auto', padding: 28, display: 'flex', flexDirection: 'column', gap: 24 }}>
        {vista === 'diario' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <h3 style={{ color: '#fff', fontSize: 16, margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Calendar size={18} style={{ color: '#f59e0b' }} /> Asientos ({asientosFiltrados.length})
            </h3>

            {asientosFiltrados.length === 0 ? (
              <div style={{ background: 'rgba(26,29,45,0.5)', border: '1px dashed rgba(255,255,255,0.1)', borderRadius: 12, padding: 40, textAlign: 'center' }}>
                <p style={{ color: '#9ca3af', margin: 0 }}>No hay asientos que coincidan con la búsqueda.</p>
              </div>
            ) : asientosFiltrados.map(asiento => {
              const lineasAsiento = asiento.lineas || []
              const debeAsiento = lineasAsiento.reduce((sum, linea) => sum + (Number(linea.debe) || 0), 0)
              const haberAsiento = lineasAsiento.reduce((sum, linea) => sum + (Number(linea.haber) || 0), 0)
              const balanceado = Math.abs(debeAsiento - haberAsiento) < 0.01
              return (
                <motion.div key={asiento.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, overflow: 'hidden' }}>
                  <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(0,0,0,0.15)', gap: 12 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <div style={{ color: '#fff', fontWeight: 600, fontSize: 14 }}>{asiento.descripcion}</div>
                        {asiento.estado === 'asentado' && <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(34,197,94,0.1)', color: '#22c55e', padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 700 }}><CheckCircle2 size={12} /> Asentado</div>}
                        {asiento.estado === 'borrador' && <div style={{ background: 'rgba(245,158,11,0.1)', color: '#fbbf24', padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 700 }}>Borrador</div>}
                        {!balanceado && <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(239,68,68,0.1)', color: '#f87171', padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 700 }}><AlertTriangle size={12} /> Descuadrado</div>}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 6, color: '#9ca3af', fontSize: 12, flexWrap: 'wrap' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Calendar size={13} /> {asiento.fecha}</span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><FileText size={13} /> Ref: {asiento.documentoRef}</span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Hash size={13} /> ID: {String(asiento.id || '').slice(-10)}</span>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{ color: '#00aaff', fontSize: 17, fontWeight: 800 }}>{fmt(debeAsiento)}</div>
                      <div style={{ color: '#9ca3af', fontSize: 10 }}>Debe / Haber: {fmt(debeAsiento)} / {fmt(haberAsiento)}</div>
                    </div>
                  </div>
                  <div style={{ padding: 0, overflowX: 'auto' }}>
                    <table style={{ width: '100%', minWidth: 680, borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
                      <thead>
                        <tr style={{ background: 'rgba(255,255,255,0.02)', color: '#9ca3af' }}>
                          <th style={{ padding: '10px 20px', fontWeight: 600, width: 120 }}>Código</th>
                          <th style={{ padding: '10px 20px', fontWeight: 600 }}>Cuenta Contable</th>
                          <th style={{ padding: '10px 20px', fontWeight: 600, textAlign: 'right', width: 140 }}>Debe</th>
                          <th style={{ padding: '10px 20px', fontWeight: 600, textAlign: 'right', width: 140 }}>Haber</th>
                        </tr>
                      </thead>
                      <tbody>
                        {lineasAsiento.map((linea, idx) => (
                          <tr key={idx} style={{ borderBottom: idx === lineasAsiento.length - 1 ? 'none' : '1px solid rgba(255,255,255,0.03)' }}>
                            <td style={{ padding: '12px 20px', color: '#6b7280', fontFamily: 'monospace' }}>{linea.cuentaCodigo}</td>
                            <td style={{ padding: '12px 20px', color: '#d1d5db' }}>{linea.cuentaNombre}</td>
                            <td style={{ padding: '12px 20px', textAlign: 'right', color: linea.debe > 0 ? '#fff' : '#4b5563', fontWeight: linea.debe > 0 ? 600 : 400 }}>{linea.debe > 0 ? fmt(linea.debe) : '-'}</td>
                            <td style={{ padding: '12px 20px', textAlign: 'right', color: linea.haber > 0 ? '#fff' : '#4b5563', fontWeight: linea.haber > 0 ? 600 : 400 }}>{linea.haber > 0 ? fmt(linea.haber) : '-'}</td>
                          </tr>
                        ))}
                        <tr style={{ background: 'rgba(255,255,255,0.02)' }}>
                          <td colSpan={2} style={{ padding: '12px 20px', textAlign: 'right', color: '#9ca3af', fontWeight: 700, fontSize: 12, textTransform: 'uppercase' }}>Sumas reales del asiento</td>
                          <td style={{ padding: '12px 20px', textAlign: 'right', color: '#22c55e', fontWeight: 800 }}>{fmt(debeAsiento)}</td>
                          <td style={{ padding: '12px 20px', textAlign: 'right', color: balanceado ? '#22c55e' : '#f87171', fontWeight: 800 }}>{fmt(haberAsiento)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </motion.div>
              )
            })}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ background: 'rgba(26,29,45,0.65)', border: '1px solid rgba(56,189,248,0.18)', borderRadius: 12, padding: 16, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <div style={{ color: '#38bdf8', fontSize: 11, fontWeight: 700 }}>CUENTA SELECCIONADA</div>
                <div style={{ color: '#fff', fontSize: 16, fontWeight: 800, marginTop: 3 }}>{cuentaInfo ? `${cuentaInfo.codigo} — ${cuentaInfo.nombre}` : 'Selecciona una cuenta contable'}</div>
                <div style={{ color: '#64748b', fontSize: 11, marginTop: 4 }}>Solo se muestran movimientos de asientos asentados.</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ color: '#9ca3af', fontSize: 10, fontWeight: 700 }}>SALDO AL CORTE</div>
                <div style={{ color: saldoAcumulado >= 0 ? '#34d399' : '#fbbf24', fontSize: 20, fontWeight: 800 }}>{cuentaSeleccionada ? fmtSaldo(saldoAcumulado) : '—'}</div>
              </div>
            </div>

            {!cuentaSeleccionada ? (
              <div style={{ border: '1px dashed rgba(255,255,255,0.1)', borderRadius: 12, padding: 35, textAlign: 'center', color: '#9ca3af' }}>No hay cuentas de detalle disponibles para esta empresa.</div>
            ) : movimientosVisibles.length === 0 ? (
              <div style={{ border: '1px dashed rgba(255,255,255,0.1)', borderRadius: 12, padding: 35, textAlign: 'center', color: '#9ca3af' }}>No hay movimientos asentados de esta cuenta en el rango seleccionado.</div>
            ) : (
              <div style={{ overflowX: 'auto', background: 'rgba(26,29,45,0.65)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12 }}>
                <table style={{ width: '100%', minWidth: 900, borderCollapse: 'collapse', textAlign: 'left', fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: 'rgba(255,255,255,0.04)', color: '#9ca3af' }}>
                      {['Fecha','Documento','Descripción','Debe','Haber','Saldo Deudor','Saldo Acreedor'].map(header => <th key={header} style={{ padding: '12px 14px', textAlign: ['Debe','Haber','Saldo Deudor','Saldo Acreedor'].includes(header) ? 'right' : 'left' }}>{header}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {movimientosVisibles.map(mov => (
                      <tr key={mov.id} style={{ borderTop: '1px solid rgba(255,255,255,0.04)' }}>
                        <td style={{ padding: '11px 14px', color: '#9ca3af' }}>{mov.fecha}</td>
                        <td style={{ padding: '11px 14px', color: '#d1d5db' }}>{mov.documentoRef || '—'}</td>
                        <td style={{ padding: '11px 14px', color: '#d1d5db', maxWidth: 280 }}>{mov.descripcion}</td>
                        <td style={{ padding: '11px 14px', textAlign: 'right', color: mov.debe > 0 ? '#fff' : '#64748b' }}>{mov.debe > 0 ? fmt(mov.debe) : '—'}</td>
                        <td style={{ padding: '11px 14px', textAlign: 'right', color: mov.haber > 0 ? '#fff' : '#64748b' }}>{mov.haber > 0 ? fmt(mov.haber) : '—'}</td>
                        <td style={{ padding: '11px 14px', textAlign: 'right', color: mov.saldo > 0 ? '#34d399' : '#64748b' }}>{mov.saldo > 0 ? fmt(mov.saldo) : '—'}</td>
                        <td style={{ padding: '11px 14px', textAlign: 'right', color: mov.saldo < 0 ? '#fbbf24' : '#64748b' }}>{mov.saldo < 0 ? fmt(Math.abs(mov.saldo)) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: 'rgba(255,255,255,0.04)', fontWeight: 800, color: '#fff' }}>
                      <td colSpan={3} style={{ padding: 12 }}>Totales del rango</td>
                      <td style={{ padding: 12, textAlign: 'right' }}>{fmt(debeCuenta)}</td>
                      <td style={{ padding: 12, textAlign: 'right' }}>{fmt(haberCuenta)}</td>
                      <td colSpan={2} style={{ padding: 12, textAlign: 'right', color: saldoAcumulado >= 0 ? '#34d399' : '#fbbf24' }}>{fmtSaldo(saldoAcumulado)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            {fechaDesde && (
              <div style={{ color: '#64748b', fontSize: 11 }}>
                Saldo anterior al {fechaDesde}: {fmtSaldo(saldoAnterior)}. El saldo progresivo incluye todos los movimientos del rango, aunque el buscador oculte algunas filas.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
