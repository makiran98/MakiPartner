import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { db, type AsientoContableEntity, type CuentaContableEntity } from './db/database'
import { useEmpresas } from './context/EmpresasContext'
import { BookOpen, Calendar, Search, CheckCircle2, Hash, FileText, AlertTriangle } from 'lucide-react'
import { validarAsientoContable } from './services/accountingValidation'
import { construirLibroMayor } from './services/generalLedger'

const fmt = (n: number) => `$${n.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export default function LibroMayor() {
  const { activeEmpresaId } = useEmpresas()
  
  const [asientos, setAsientos] = useState<AsientoContableEntity[]>([])\n  const [cuentas, setCuentas] = useState<CuentaContableEntity[]>([])\n  const [vista, setVista] = useState<'diario' | 'mayor'>('diario')\n  const [cuentaSeleccionada, setCuentaSeleccionada] = useState('')\n  const [busqueda, setBusqueda] = useState('')

  useEffect(() => {
    if (!activeEmpresaId) {
      setAsientos([])
      setCuentas([])
      setCuentaSeleccionada('')
      return
    }

    const loadData = async () => {
      const eid = activeEmpresaId.toString()
      const [_asientos, _cuentas] = await Promise.all([
        db.asientosContables.where('empresaId').equals(eid).toArray(),
        db.cuentasContables.where('empresaId').equals(eid).toArray(),
      ])
      setAsientos(_asientos.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()))
      const cuentasOrdenadas = _cuentas.sort((a, b) => a.codigo.localeCompare(b.codigo))
      setCuentas(cuentasOrdenadas)
      setCuentaSeleccionada(actual =>
        cuentasOrdenadas.some(cuenta => cuenta.codigo === actual)
          ? actual
          : cuentasOrdenadas[0]?.codigo || ''
      )
    }
    loadData()
  }, [activeEmpresaId])

  const asientosFiltrados = asientos.filter(a => 
    a.descripcion.toLowerCase().includes(busqueda.toLowerCase()) || 
    a.documentoRef?.toLowerCase().includes(busqueda.toLowerCase()) ||
    a.lineas.some(l => l.cuentaNombre.toLowerCase().includes(busqueda.toLowerCase()))
  )
  const cuentaActiva = cuentas.find(cuenta => cuenta.codigo === cuentaSeleccionada) || null
  const movimientosMayorCompletos = cuentaActiva
    ? construirLibroMayor(cuentaActiva, asientos)
    : []
  const movimientosMayor = movimientosMayorCompletos.filter(movimiento => {
    const texto = [
      movimiento.fecha,
      movimiento.documentoRef,
      movimiento.descripcion,
      movimiento.cuentaCodigo,
    ].join(' ').toLowerCase()
    return texto.includes(busqueda.toLowerCase())
  })
  const debeCuentaCentavos = movimientosMayorCompletos.reduce((sum, movimiento) =>
    sum + Math.round(movimiento.debe * 100), 0)
  const haberCuentaCentavos = movimientosMayorCompletos.reduce((sum, movimiento) =>
    sum + Math.round(movimiento.haber * 100), 0)
  const ultimoMovimientoMayor = movimientosMayorCompletos[movimientosMayorCompletos.length - 1] || null

  const sumarCentavos = (valor: unknown) => {
    const numero = Number(valor)
    return Number.isFinite(numero) ? Math.round(numero * 100) : 0
  }
  const asientosAsentados = asientosFiltrados.filter(asiento => asiento.estado === 'asentado')
  const asientosBorrador = asientosFiltrados.filter(asiento => asiento.estado === 'borrador')
  const debeTotalCentavos = asientosAsentados.reduce(
    (sum, asiento) => sum + asiento.lineas.reduce((subtotal, linea) => subtotal + sumarCentavos(linea.debe), 0),
    0,
  )
  const haberTotalCentavos = asientosAsentados.reduce(
    (sum, asiento) => sum + asiento.lineas.reduce((subtotal, linea) => subtotal + sumarCentavos(linea.haber), 0),
    0,
  )
  const debeTotal = debeTotalCentavos / 100
  const haberTotal = haberTotalCentavos / 100
  const asientosConObservaciones = asientosAsentados.filter(
    asiento => !validarAsientoContable(asiento).valido,
  )
  const diferenciaGlobal = (debeTotalCentavos - haberTotalCentavos) / 100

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
      
      {/* Header */}
      <header style={{ padding: '24px 28px', borderBottom: '1px solid rgba(255,255,255,0.05)', background: 'rgba(26,29,45,0.3)', flexShrink: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: '#fff', display: 'flex', alignItems: 'center', gap: 10 }}>
              <BookOpen style={{ color: '#00aaff' }} /> Libro Mayor y Diario General
            </h1>
            <p style={{ margin: '6px 0 0', color: '#9ca3af', fontSize: 13 }}>
              Consulta de asientos asentados y movimientos por cuenta, con saldos acumulados calculados desde las partidas.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', padding: '10px 16px', borderRadius: 8 }}>
              <div style={{ color: '#fca5a5', fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }} >Asientos con errores</div>
              <div style={{ color: '#fff', fontSize: 18, fontWeight: 800 }}>{asientosConObservaciones.length}</div>
            </div>
            <div style={{ background: 'rgba(34, 197, 94, 0.1)', border: '1px solid rgba(34, 197, 94, 0.2)', padding: '10px 16px', borderRadius: 8 }}>
              <div style={{ color: '#22c55e', fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>Debe Total</div>
              <div style={{ color: '#fff', fontSize: 18, fontWeight: 800 }}>{fmt(debeTotal)}</div>
            </div>
            <div style={{ background: 'rgba(34, 197, 94, 0.1)', border: '1px solid rgba(34, 197, 94, 0.2)', padding: '10px 16px', borderRadius: 8 }}>
              <div style={{ color: '#22c55e', fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>Haber Total</div>
              <div style={{ color: '#fff', fontSize: 18, fontWeight: 800 }}>{fmt(haberTotal)}</div>
            </div>
            <div style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.2)', padding: '10px 16px', borderRadius: 8 }}>
              <div style={{ color: '#fbbf24', fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>Borradores</div>
              <div style={{ color: '#fff', fontSize: 18, fontWeight: 800 }}>{asientosBorrador.length}</div>
            </div>
            <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.12)', padding: '10px 16px', borderRadius: 8 }}>
              <div style={{ color: '#9ca3af', fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>Diferencia Debe - Haber</div>
              <div style={{ color: diferenciaGlobal === 0 ? '#22c55e' : '#fca5a5', fontSize: 18, fontWeight: 800 }}>{fmt(diferenciaGlobal)}</div>
            </div>
          </div>
        </div>

        <div style={{ marginTop: 18, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            onClick={() => setVista('diario')}
            style={{ background: vista === 'diario' ? 'rgba(0,170,255,0.15)' : 'rgba(255,255,255,0.04)', border: `1px solid ${vista === 'diario' ? 'rgba(0,170,255,0.4)' : 'rgba(255,255,255,0.1)'}`, color: vista === 'diario' ? '#7dd3fc' : '#d1d5db', padding: '9px 14px', borderRadius: 8, cursor: 'pointer', fontSize: 12, fontWeight: 700 }}
          >
            Diario General
          </button>
          <button
            onClick={() => setVista('mayor')}
            style={{ background: vista === 'mayor' ? 'rgba(0,170,255,0.15)' : 'rgba(255,255,255,0.04)', border: `1px solid ${vista === 'mayor' ? 'rgba(0,170,255,0.4)' : 'rgba(255,255,255,0.1)'}`, color: vista === 'mayor' ? '#7dd3fc' : '#d1d5db', padding: '9px 14px', borderRadius: 8, cursor: 'pointer', fontSize: 12, fontWeight: 700 }}
          >
            Libro Mayor por cuenta
          </button>
          {vista === 'mayor' && (
            <select
              value={cuentaSeleccionada}
              onChange={event => setCuentaSeleccionada(event.target.value)}
              style={{ minWidth: 260, maxWidth: '100%', background: '#111827', color: '#e5e7eb', border: '1px solid rgba(255,255,255,0.14)', borderRadius: 8, padding: '9px 12px', fontSize: 12 }}
            >
              <option value="">Seleccionar cuenta contable...</option>
              {cuentas.map(cuenta => (
                <option key={cuenta.codigo} value={cuenta.codigo}>
                  {cuenta.codigo} · {cuenta.nombre}
                </option>
              ))}
            </select>
          )}
        </div>

        <div style={{ marginTop: 14, display: 'flex', gap: 12 }}>
          <div style={{ position: 'relative', flex: 1, maxWidth: 400 }}>
            <Search size={16} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
            <input 
              type="text" 
              placeholder="Buscar por descripción, documento o cuenta..." 
              value={busqueda}
              onChange={e => setBusqueda(e.target.value)}
              style={{ width: '100%', boxSizing: 'border-box', padding: '10px 14px 10px 38px', background: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#fff', fontSize: 13, outline: 'none' }}
            />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 28, display: 'flex', flexDirection: 'column', gap: 24 }}>
        
        {vista === 'diario' ? (\n        {/* Lista de Asientos */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h3 style={{ color: '#fff', fontSize: 16, margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Calendar size={18} style={{ color: '#f59e0b' }} /> Transacciones Recientes ({asientosFiltrados.length})
          </h3>
          
          {asientosFiltrados.length === 0 ? (
            <div style={{ background: 'rgba(26,29,45,0.5)', border: '1px dashed rgba(255,255,255,0.1)', borderRadius: 12, padding: 40, textAlign: 'center' }}>
              <p style={{ color: '#9ca3af', margin: 0 }}>No hay transacciones registradas. Importa una factura XML para ver la magia.</p>
            </div>
          ) : (
            asientosFiltrados.map((asiento) => {
              const validacion = validarAsientoContable(asiento)
              const sumaDebeReal = validacion.sumaDebeCentavos / 100
              const sumaHaberReal = validacion.sumaHaberCentavos / 100
              const diferenciaAsiento = validacion.diferenciaCentavos / 100
              return (
              <motion.div 
                key={asiento.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, overflow: 'hidden' }}
              >
                {/* Header Asiento */}
                <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(0,0,0,0.15)' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ color: '#fff', fontWeight: 600, fontSize: 14 }}>{asiento.descripcion}</div>
                      {asiento.estado === 'asentado' && validacion.valido ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(34,197,94,0.1)', color: '#22c55e', padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 700 }}>
                          <CheckCircle2 size={12} /> Asentado · Cuadrado
                        </div>
                      ) : asiento.estado === 'asentado' ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(239,68,68,0.12)', color: '#fca5a5', padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 800 }}>
                          <AlertTriangle size={12} /> Asiento descuadrado
                        </div>
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(245,158,11,0.1)', color: '#fbbf24', padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 700 }}>
                          Borrador
                        </div>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 6, color: '#9ca3af', fontSize: 12 }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Calendar size={13} /> {asiento.fecha}</span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><FileText size={13} /> Ref: {asiento.documentoRef}</span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Hash size={13} /> ID: {asiento.id?.split('_')[2]}</span>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ color: '#00aaff', fontSize: 18, fontWeight: 800 }}>{fmt(sumaDebeReal)}</div>
                    <div style={{ color: '#9ca3af', fontSize: 10 }}>Debe real del asiento</div>
                  </div>
                </div>

                {/* Lineas Asiento */}
                <div style={{ padding: '0' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
                    <thead>
                      <tr style={{ background: 'rgba(255,255,255,0.02)', color: '#9ca3af' }}>
                        <th style={{ padding: '10px 20px', fontWeight: 600, width: '120px' }}>Código</th>
                        <th style={{ padding: '10px 20px', fontWeight: 600 }}>Cuenta Contable</th>
                        <th style={{ padding: '10px 20px', fontWeight: 600, textAlign: 'right', width: '140px' }}>Debe</th>
                        <th style={{ padding: '10px 20px', fontWeight: 600, textAlign: 'right', width: '140px' }}>Haber</th>
                      </tr>
                    </thead>
                    <tbody>
                      {asiento.lineas.map((linea, idx) => (
                        <tr key={idx} style={{ borderBottom: idx === asiento.lineas.length - 1 ? 'none' : '1px solid rgba(255,255,255,0.03)' }}>
                          <td style={{ padding: '12px 20px', color: '#6b7280', fontFamily: 'monospace' }}>{linea.cuentaCodigo}</td>
                          <td style={{ padding: '12px 20px', color: '#d1d5db', display: 'flex', alignItems: 'center', gap: 8 }}>
                            {linea.haber > 0 ? <span style={{ paddingLeft: 20 }}>{linea.cuentaNombre}</span> : <span>{linea.cuentaNombre}</span>}
                          </td>
                          <td style={{ padding: '12px 20px', textAlign: 'right', color: linea.debe > 0 ? '#fff' : '#4b5563', fontWeight: linea.debe > 0 ? 600 : 400 }}>
                            {linea.debe > 0 ? fmt(linea.debe) : '-'}
                          </td>
                          <td style={{ padding: '12px 20px', textAlign: 'right', color: linea.haber > 0 ? '#fff' : '#4b5563', fontWeight: linea.haber > 0 ? 600 : 400 }}>
                            {linea.haber > 0 ? fmt(linea.haber) : '-'}
                          </td>
                        </tr>
                      ))}
                      <tr style={{ background: 'rgba(255,255,255,0.02)' }}>
                        <td colSpan={2} style={{ padding: '12px 20px', textAlign: 'right', color: '#9ca3af', fontWeight: 700, fontSize: 12, textTransform: 'uppercase' }}>Totales reales del asiento</td>
                        <td style={{ padding: '12px 20px', textAlign: 'right', color: validacion.valido ? '#22c55e' : '#fca5a5', fontWeight: 800 }}>{fmt(sumaDebeReal)}</td>
                        <td style={{ padding: '12px 20px', textAlign: 'right', color: validacion.valido ? '#22c55e' : '#fca5a5', fontWeight: 800 }}>{fmt(sumaHaberReal)}</td>
                      </tr>
                      {!validacion.valido && (
                        <tr>
                          <td colSpan={4} style={{ padding: '10px 20px', color: '#fca5a5', background: 'rgba(127,29,29,0.15)', fontSize: 11 }}>
                            {validacion.errores.join(' ')} Diferencia real Debe - Haber: {fmt(diferenciaAsiento)}.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </motion.div>
              )
            })
          )}
        </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {!cuentaActiva ? (
              <div style={{ padding: 32, border: '1px dashed rgba(255,255,255,0.15)', borderRadius: 12, color: '#9ca3af', textAlign: 'center' }}>
                {cuentas.length === 0
                  ? 'La empresa no tiene un plan de cuentas registrado. Carga o crea las cuentas contables antes de consultar el mayor.'
                  : 'Selecciona una cuenta contable para consultar sus movimientos.'}
              </div>
            ) : (
              <>
                <div style={{ background: 'rgba(26,29,45,0.75)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 12, padding: 18, display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
                  <div>
                    <h3 style={{ color: '#fff', margin: 0, fontSize: 16 }}>{cuentaActiva.codigo} · {cuentaActiva.nombre}</h3>
                    <p style={{ color: '#9ca3af', margin: '6px 0 0', fontSize: 11 }}>
                      Naturaleza {cuentaActiva.naturaleza} · {movimientosMayorCompletos.length} movimientos asentados
                    </p>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ color: '#9ca3af', fontSize: 10, textTransform: 'uppercase' }}>Saldo acumulado registrado</div>
                    <div style={{ color: '#fff', fontSize: 20, fontWeight: 800 }}>
                      {ultimoMovimientoMayor ? fmt(ultimoMovimientoMayor.saldoAcumulado) : fmt(0)}
                    </div>
                    <div style={{ color: ultimoMovimientoMayor?.saldoTipo === 'acreedor' ? '#fbbf24' : '#86efac', fontSize: 11, fontWeight: 700 }}>
                      {ultimoMovimientoMayor?.saldoTipo === 'cero' || !ultimoMovimientoMayor ? 'Saldo cero' : `Saldo ${ultimoMovimientoMayor.saldoTipo}`}
                    </div>
                  </div>
                </div>

                <div style={{ background: 'rgba(26,29,45,0.6)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 10, padding: 14, display: 'flex', gap: 28, flexWrap: 'wrap' }}>
                  <div><div style={{ color: '#9ca3af', fontSize: 10, textTransform: 'uppercase' }}>Debe de la cuenta</div><div style={{ color: '#86efac', fontSize: 16, fontWeight: 800 }}>{fmt(debeCuentaCentavos / 100)}</div></div>
                  <div><div style={{ color: '#9ca3af', fontSize: 10, textTransform: 'uppercase' }}>Haber de la cuenta</div><div style={{ color: '#fbbf24', fontSize: 16, fontWeight: 800 }}>{fmt(haberCuentaCentavos / 100)}</div></div>
                  <div><div style={{ color: '#9ca3af', fontSize: 10, textTransform: 'uppercase' }}>Mostrando</div><div style={{ color: '#fff', fontSize: 16, fontWeight: 800 }}>{movimientosMayor.length} / {movimientosMayorCompletos.length}</div></div>
                  <p style={{ width: '100%', margin: 0, color: '#9ca3af', fontSize: 10 }}>
                    El saldo parte de los asientos asentados disponibles; no incluye saldos de apertura que no estén registrados como asiento.
                  </p>
                </div>

                <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, overflow: 'hidden' }}>
                  {movimientosMayor.length === 0 ? (
                    <div style={{ padding: 26, textAlign: 'center', color: '#9ca3af' }}>No hay movimientos de esta cuenta que coincidan con la búsqueda.</div>
                  ) : (
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 12, minWidth: 900 }}>
                        <thead>
                          <tr style={{ color: '#9ca3af', background: 'rgba(255,255,255,0.02)' }}>
                            <th style={{ padding: 12 }}>Fecha</th>
                            <th style={{ padding: 12 }}>Documento</th>
                            <th style={{ padding: 12 }}>Descripción</th>
                            <th style={{ padding: 12, textAlign: 'right' }}>Debe</th>
                            <th style={{ padding: 12, textAlign: 'right' }}>Haber</th>
                            <th style={{ padding: 12, textAlign: 'right' }}>Saldo acumulado</th>
                            <th style={{ padding: 12 }}>Control</th>
                          </tr>
                        </thead>
                        <tbody>
                          {movimientosMayor.map(movimiento => (
                            <tr key={movimiento.id} style={{ borderTop: '1px solid rgba(255,255,255,0.04)' }}>
                              <td style={{ padding: 12, color: '#cbd5e1' }}>{movimiento.fecha}</td>
                              <td style={{ padding: 12, color: '#cbd5e1' }}>{movimiento.documentoRef || '—'}</td>
                              <td style={{ padding: 12, color: '#cbd5e1' }}>{movimiento.descripcion}</td>
                              <td style={{ padding: 12, color: '#86efac', textAlign: 'right' }}>{movimiento.debe ? fmt(movimiento.debe) : '—'}</td>
                              <td style={{ padding: 12, color: '#fbbf24', textAlign: 'right' }}>{movimiento.haber ? fmt(movimiento.haber) : '—'}</td>
                              <td style={{ padding: 12, color: '#fff', textAlign: 'right', fontWeight: 700 }}>
                                {fmt(movimiento.saldoAcumulado)} <span style={{ color: '#9ca3af', fontSize: 10 }}>{movimiento.saldoTipo}</span>
                              </td>
                              <td style={{ padding: 12, color: movimiento.asientoValido ? '#86efac' : '#fca5a5' }}>
                                {movimiento.asientoValido ? 'Cuadrado' : 'Asiento con errores'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
