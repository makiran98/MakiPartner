// @ts-nocheck
import { useEffect, useState } from 'react'
import { db } from './db/database'
import { sqliteRecords } from './db/sqliteRecords'
import { filtrarPorEmpresa } from './services/empresaScope'
import PreviewInventario from './PreviewInventario'
import {
  Monitor, Plus, Search, AlertCircle, Laptop, Printer, Package,
  X, ChevronRight, AlertTriangle, Edit3, Trash2, Check,
  DollarSign, Wrench, Tag, FileSpreadsheet
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { useT } from './context/i18nContext'

// ─── Types ─────────────────────────────────────────────────────────────────────
type CategoriaActivo = 'Laptop' | 'Escritorio' | 'Impresora' | 'Software' | 'Mobiliario' | 'Otro'
type EstadoActivo = 'Óptimo' | 'En uso' | 'Mantenimiento' | 'Obsoleto'

interface ActivoEstudio {
  id: string
  empresaId?: number
  nombre: string
  categoria: CategoriaActivo
  marca: string
  modelo: string
  serial: string
  estado: EstadoActivo
  valorCompra: number
  cantidad: number
  vidaUtilAnios: number
  fechaAdquisicion: string
  ultimoMantenimiento: string | null
  proximoMantenimiento: string | null
  descripcion: string
}

// ─── Data inicial eliminada (ahora en inicializarDB de database.ts) ───────────

// ─── Helpers ────────────────────────────────────────────────────────────────
const CAT_ICON: Record<CategoriaActivo, React.ReactNode> = {
  'Laptop': <Laptop size={16} />, 'Escritorio': <Monitor size={16} />, 'Impresora': <Printer size={16} />,
  'Software': <Package size={16} />, 'Mobiliario': <Tag size={16} />, 'Otro': <Package size={16} />,
}
const CAT_COLOR: Record<CategoriaActivo, string> = {
  'Laptop': '#0055ff', 'Escritorio': '#00aaff', 'Impresora': '#f59e0b', 'Software': '#22c55e', 'Mobiliario': '#ff9500', 'Otro': '#9ca3af'
}
const ESTADO_STYLE: Record<EstadoActivo, { color: string; bg: string }> = {
  'Óptimo':       { color: '#22c55e', bg: 'rgba(34,197,94,0.12)'  },
  'En uso':       { color: '#00aaff', bg: 'rgba(0,170,255,0.12)'  },
  'Mantenimiento':{ color: '#f59e0b', bg: 'rgba(245,158,11,0.12)' },
  'Obsoleto':     { color: '#ff003c', bg: 'rgba(255,0,60,0.12)'   },
}

function diasParaMant(fecha: string | null) {
  if (!fecha) return null
  return Math.ceil((new Date(fecha).getTime() - Date.now()) / 86400000)
}
function diasDeVida(adquisicion: string, anios: number) {
  return Math.ceil((new Date(adquisicion).getTime() + anios * 365.25 * 86400000 - Date.now()) / 86400000)
}

// ─── Modal Detalle/Editar ────────────────────────────────────────────────────
function ModalDetalle({ activo, onSave, onClose }: { activo: ActivoEstudio; onSave: (a: ActivoEstudio) => void; onClose: () => void }) {
  const t = useT()
  const i = t.activos.modalDetalle
  const [editMode, setEditMode] = useState(false)
  const [form, setForm] = useState({ ...activo })
  const set = (k: keyof ActivoEstudio, v: any) => setForm(f => ({ ...f, [k]: v }))

  const diasMant = diasParaMant(form.proximoMantenimiento)
  const diasVida = diasDeVida(form.fechaAdquisicion, form.vidaUtilAnios)
  const valorActual = form.valorCompra * Math.max(0, 1 - (diasVida < 0 ? 1 : (form.vidaUtilAnios * 365 - Math.max(0, diasVida)) / (form.vidaUtilAnios * 365)))

  const inputStyle: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '9px 11px', background: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, color: '#fff', fontSize: 13, outline: 'none' }
  const labelStyle: React.CSSProperties = { display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 4 }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(6px)' }}>
      <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }}
        style={{ background: '#1a1d2d', border: '1px solid rgba(0,170,255,0.2)', borderRadius: 16, width: 560, maxHeight: '88vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 40px 80px rgba(0,0,0,0.6)' }}>

        {empresaId && activosSinAsignar > 0 && <div style={{ padding: 12, color: '#fbbf24', background: 'rgba(217,119,6,.12)', borderBottom: '1px solid rgba(217,119,6,.3)', fontSize: 12 }}>{activosSinAsignar} activos heredados no tienen empresa asignada. Se mantienen fuera de esta vista para no mezclar datos entre clientes; requieren migración administrativa.</div>}
        {/* Header */}
        <div style={{ padding: '18px 24px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(0,0,0,0.2)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 38, height: 38, borderRadius: 9, background: `${CAT_COLOR[activo.categoria]}18`, border: `1px solid ${CAT_COLOR[activo.categoria]}40`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: CAT_COLOR[activo.categoria] }}>
              {CAT_ICON[activo.categoria]}
            </div>
            <div>
              {editMode ? (
                <input style={{ ...inputStyle, fontSize: 15, fontWeight: 700, padding: '6px 10px' }} value={form.nombre} onChange={e => set('nombre', e.target.value)} />
              ) : (
                <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700 }}>{activo.nombre}</h3>
              )}
              <div style={{ color: '#6b7280', fontSize: 11, marginTop: 2 }}>{form.categoria} · {form.marca} {form.modelo}</div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => setEditMode(!editMode)} style={{ background: editMode ? 'rgba(0,170,255,0.1)' : 'rgba(255,255,255,0.05)', border: `1px solid ${editMode ? 'rgba(0,170,255,0.3)' : 'rgba(255,255,255,0.1)'}`, color: editMode ? '#00aaff' : '#9ca3af', borderRadius: 7, padding: '7px 14px', cursor: 'pointer', fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Edit3 size={13} /> {editMode ? i.viendo : i.editar}
            </button>
            <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#9ca3af', cursor: 'pointer' }}><X size={18} /></button>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: 24 }}>
          {/* Alertas */}
          {(diasMant !== null && diasMant <= 60) && (
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', background: diasMant < 0 ? 'rgba(255,0,60,0.1)' : 'rgba(245,158,11,0.1)', border: `1px solid ${diasMant < 0 ? '#ff003c' : '#f59e0b'}50`, padding: '10px 14px', borderRadius: 8, marginBottom: 12 }}>
              <AlertCircle size={16} color={diasMant < 0 ? '#ff003c' : '#f59e0b'} />
              <div>
                <div style={{ color: diasMant < 0 ? '#ff003c' : '#f59e0b', fontSize: 11, fontWeight: 700, marginBottom: 1 }}>{i.alertaMant}</div>
                <div style={{ color: '#e0e0e0', fontSize: 12 }}>{diasMant < 0 ? i.alertaMantVencido.replace('{num}', Math.abs(diasMant).toString()) : i.alertaMantVence.replace('{num}', diasMant.toString())}</div>
              </div>
            </div>
          )}
          {diasVida <= 120 && (
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', background: diasVida < 0 ? 'rgba(255,0,60,0.1)' : 'rgba(245,158,11,0.1)', border: `1px solid ${diasVida < 0 ? '#ff003c' : '#f59e0b'}50`, padding: '10px 14px', borderRadius: 8, marginBottom: 16 }}>
              <AlertCircle size={16} color={diasVida < 0 ? '#ff003c' : '#f59e0b'} />
              <div>
                <div style={{ color: diasVida < 0 ? '#ff003c' : '#f59e0b', fontSize: 11, fontWeight: 700, marginBottom: 1 }}>{i.alertaVida}</div>
                <div style={{ color: '#e0e0e0', fontSize: 12 }}>{diasVida < 0 ? i.alertaVidaVencida : i.alertaVidaQuedan.replace('{num}', diasVida.toString())}</div>
              </div>
            </div>
          )}

          {/* KPIs */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 20 }}>
            {[
              { label: i.valorCompra, value: `$${form.valorCompra.toLocaleString()}`, color: '#f59e0b', icon: <DollarSign size={14} /> },
              { label: i.valorActual, value: `$${valorActual.toFixed(0)}`, color: '#22c55e', icon: <DollarSign size={14} /> },
              { label: i.proxMant, value: diasMant === null ? i.noProg : diasMant < 0 ? i.vencido : i.enDias.replace('{num}', diasMant.toString()), color: diasMant !== null && diasMant < 0 ? '#ff003c' : '#00aaff', icon: <Wrench size={14} /> },
            ].map((m, idx) => (
              <div key={idx} style={{ background: 'rgba(15,17,26,0.8)', border: `1px solid ${m.color}20`, borderRadius: 8, padding: '12px 14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: m.color, marginBottom: 6, opacity: 0.8 }}>{m.icon}<span style={{ fontSize: 10 }}>{m.label}</span></div>
                <div style={{ fontSize: 18, fontWeight: 800, color: m.color }}>{m.value}</div>
              </div>
            ))}
          </div>

          {/* Campos */}
          {editMode ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div><label style={labelStyle}>{i.marca}</label><input style={inputStyle} value={form.marca} onChange={e => set('marca', e.target.value)} /></div>
                <div><label style={labelStyle}>{i.modelo}</label><input style={inputStyle} value={form.modelo} onChange={e => set('modelo', e.target.value)} /></div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div><label style={labelStyle}>{i.numSerie}</label><input style={inputStyle} value={form.serial} onChange={e => set('serial', e.target.value)} /></div>
                <div>
                  <label style={labelStyle}>{i.estado}</label>
                  <select style={{ ...inputStyle, cursor: 'pointer' }} value={form.estado} onChange={e => set('estado', e.target.value as EstadoActivo)}>
                    <option value="Óptimo">{t.activos.estados.Optimo || 'Óptimo'}</option><option value="En uso">{t.activos.estados['En uso'] || 'En uso'}</option><option value="Mantenimiento">{t.activos.estados.Mantenimiento || 'Mantenimiento'}</option><option value="Obsoleto">{t.activos.estados.Obsoleto || 'Obsoleto'}</option>
                  </select>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div><label style={labelStyle}>{i.valorCompra} ($)</label><input type="number" style={inputStyle} value={form.valorCompra} onChange={e => set('valorCompra', parseFloat(e.target.value) || 0)} /></div>
                <div><label style={labelStyle}>{i.vidaUtil}</label><input type="number" style={inputStyle} value={form.vidaUtilAnios} onChange={e => set('vidaUtilAnios', parseInt(e.target.value) || 1)} /></div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div><label style={labelStyle}>{i.fechaAdquisicion}</label><input type="date" style={inputStyle} value={form.fechaAdquisicion} onChange={e => set('fechaAdquisicion', e.target.value)} /></div>
                <div><label style={labelStyle}>{i.proxMant}</label><input type="date" style={inputStyle} value={form.proximoMantenimiento || ''} onChange={e => set('proximoMantenimiento', e.target.value)} /></div>
              </div>
              <div><label style={labelStyle}>{t.activos.modalNuevo?.descripcion || 'Descripción'}</label><textarea style={{ ...inputStyle, resize: 'none', minHeight: 72 }} value={form.descripcion} onChange={e => set('descripcion', e.target.value)} /></div>
              <button onClick={() => { onSave(form); setEditMode(false) }} style={{ width: '100%', padding: '12px', background: 'linear-gradient(90deg, #00aaff, #0055ff)', color: '#000', border: 'none', borderRadius: 8, fontSize: 14, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <Check size={16} /> {i.guardarCambios}
              </button>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              {([
                { key: 'marca', label: i.marca, value: activo.marca },
                { key: 'modelo', label: i.modelo, value: activo.modelo },
                { key: 'serial', label: i.numSerie, value: activo.serial },
                { key: 'cat', label: i.categoria, value: activo.categoria === 'Laptop' ? t.activos.categorias.Laptop : activo.categoria === 'Escritorio' ? t.activos.categorias.Escritorio : activo.categoria === 'Impresora' ? t.activos.categorias.Impresora : activo.categoria === 'Software' ? t.activos.categorias.Software : activo.categoria === 'Mobiliario' ? t.activos.categorias.Mobiliario : t.activos.categorias.Otro },
                { key: 'fecha', label: i.fechaAdquisicion, value: new Date(activo.fechaAdquisicion).toLocaleDateString(t.common?.locale || 'es-EC', { day: '2-digit', month: 'long', year: 'numeric' }) },
                { key: 'vida', label: i.vidaEstimada, value: i.anios.replace('{num}', activo.vidaUtilAnios.toString()) },
                { key: 'mant', label: i.ultimoMant, value: activo.ultimoMantenimiento ? new Date(activo.ultimoMantenimiento).toLocaleDateString(t.common?.locale || 'es-EC') : i.sinRegistro },
                { key: 'estado', label: i.estado, value: activo.estado === 'Óptimo' ? (t.activos.estados.Optimo || 'Óptimo') : activo.estado === 'En uso' ? (t.activos.estados['En uso'] || 'En uso') : activo.estado === 'Mantenimiento' ? (t.activos.estados.Mantenimiento || 'Mantenimiento') : activo.estado === 'Obsoleto' ? (t.activos.estados.Obsoleto || 'Obsoleto') : activo.estado },
              ] as {key:string; label:string; value:string}[]).map((f) => (
                <div key={f.key}><div style={{ color: '#6b7280', fontSize: 11, marginBottom: 3 }}>{f.label}</div><div style={{ color: f.key === 'estado' ? ESTADO_STYLE[activo.estado].color : '#e0e0e0', fontSize: 13, fontWeight: f.key === 'estado' ? 700 : 500 }}>{f.value}</div></div>
              ))}
              {activo.descripcion && (
                <div style={{ gridColumn: '1 / -1' }}>
                  <div style={{ color: '#6b7280', fontSize: 11, marginBottom: 3 }}>{i.descTitulo}</div>
                  <div style={{ color: '#9ca3af', fontSize: 12, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 6, padding: '8px 10px', lineHeight: 1.5 }}>{activo.descripcion}</div>
                </div>
              )}
            </div>
          )}
        </div>
      </motion.div>
    </div>
  )
}

// ─── Modal Nuevo Activo ─────────────────────────────────────────────────────
function ModalNuevoActivo({ onSave, onClose }: { onSave: (a: ActivoEstudio) => void; onClose: () => void }) {
  const t = useT()
  const i = t.activos.modalNuevo
  const [form, setForm] = useState<Partial<ActivoEstudio>>({ estado: 'Óptimo', cantidad: 1, valorCompra: 0, vidaUtilAnios: 5, categoria: 'Laptop' })
  const set = (k: keyof ActivoEstudio, v: any) => setForm(f => ({ ...f, [k]: v }))
  const inputStyle: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '9px 11px', background: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, color: '#fff', fontSize: 13, outline: 'none' }
  const labelStyle: React.CSSProperties = { display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 4 }

  const handleSave = () => {
    if (!form.nombre || !form.marca) return
    onSave({
      id: Date.now().toString(),
      nombre: form.nombre!, marca: form.marca!, modelo: form.modelo || '-', serial: form.serial || '-',
      categoria: form.categoria as CategoriaActivo || 'Otro', estado: form.estado as EstadoActivo || 'Óptimo',
      valorCompra: form.valorCompra || 0, cantidad: form.cantidad || 1, vidaUtilAnios: form.vidaUtilAnios || 5,
      fechaAdquisicion: form.fechaAdquisicion || new Date().toISOString().slice(0, 10),
      ultimoMantenimiento: form.ultimoMantenimiento || null, proximoMantenimiento: form.proximoMantenimiento || null,
      descripcion: form.descripcion || ''
    })
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(6px)' }}>
      <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }}
        style={{ background: '#1a1d2d', border: '1px solid rgba(0,170,255,0.2)', borderRadius: 16, width: 520, maxHeight: '88vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 40px 80px rgba(0,0,0,0.6)' }}>
        <div style={{ padding: '18px 24px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(0,0,0,0.2)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 34, height: 34, borderRadius: 8, background: 'rgba(0,170,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#00aaff' }}><Plus size={18} /></div>
            <div>
              <h3 style={{ color: '#fff', fontSize: 15, fontWeight: 700 }}>{i.titulo}</h3>
              <p style={{ color: '#6b7280', fontSize: 11, marginTop: 1 }}>{i.subtitulo}</p>
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#9ca3af', cursor: 'pointer' }}><X size={18} /></button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div><label style={labelStyle}>{i.nombre}</label><input style={inputStyle} placeholder={i.nombrePlaceholder} onChange={e => set('nombre', e.target.value)} /></div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={labelStyle}>{i.categoria}</label>
              <select style={{ ...inputStyle, cursor: 'pointer' }} onChange={e => set('categoria', e.target.value)}>
                <option value="Laptop">{t.activos.categorias.Laptop}</option><option value="Escritorio">{t.activos.categorias.Escritorio}</option>
                <option value="Impresora">{t.activos.categorias.Impresora}</option><option value="Software">{t.activos.categorias.Software}</option>
                <option value="Mobiliario">{t.activos.categorias.Mobiliario}</option><option value="Otro">{t.activos.categorias.Otro}</option>
              </select>
            </div>
            <div>
              <label style={labelStyle}>{i.estado} inicial</label>
              <select style={{ ...inputStyle, cursor: 'pointer' }} onChange={e => set('estado', e.target.value)}>
                <option value="Óptimo">{t.activos.estados.Optimo}</option><option value="En uso">{t.activos.estados["En uso"]}</option>
                <option value="Mantenimiento">{t.activos.estados.Mantenimiento}</option><option value="Obsoleto">{t.activos.estados.Obsoleto}</option>
              </select>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div><label style={labelStyle}>{i.marca} *</label><input style={inputStyle} placeholder={i.marcaPlaceholder} onChange={e => set('marca', e.target.value)} /></div>
            <div><label style={labelStyle}>{i.modelo}</label><input style={inputStyle} placeholder={i.modeloPlaceholder} onChange={e => set('modelo', e.target.value)} /></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div><label style={labelStyle}>{i.numSerie}</label><input style={inputStyle} placeholder={i.numSeriePlaceholder} onChange={e => set('serial', e.target.value)} /></div>
            <div><label style={labelStyle}>{i.cantidad}</label><input type="number" style={inputStyle} defaultValue={1} onChange={e => set('cantidad', parseInt(e.target.value) || 1)} /></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div><label style={labelStyle}>{i.valorCompra} ($)</label><input type="number" style={inputStyle} defaultValue={0} onChange={e => set('valorCompra', parseFloat(e.target.value) || 0)} /></div>
            <div><label style={labelStyle}>{i.vidaUtil}</label><input type="number" style={inputStyle} defaultValue={5} onChange={e => set('vidaUtilAnios', parseInt(e.target.value) || 1)} /></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div><label style={labelStyle}>{i.fechaAdquisicion}</label><input type="date" style={inputStyle} onChange={e => set('fechaAdquisicion', e.target.value)} /></div>
            <div><label style={labelStyle}>{i.proxMant}</label><input type="date" style={inputStyle} onChange={e => set('proximoMantenimiento', e.target.value)} /></div>
          </div>
          <div><label style={labelStyle}>{i.descripcion}</label><textarea style={{ ...inputStyle, resize: 'none', minHeight: 60 }} placeholder={i.descPlaceholder} onChange={e => set('descripcion', e.target.value)} /></div>
          <button onClick={handleSave} style={{ width: '100%', padding: '13px', background: 'linear-gradient(90deg, #00aaff, #0055ff)', color: '#000', border: 'none', borderRadius: 8, fontSize: 14, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <Check size={16} /> {i.registrar}
          </button>
        </div>
      </motion.div>
    </div>
  )
}

// ─── Componente principal ──────────────────────────────────────────────────
export default function ActivosEstudio({ empresaId }: { empresaId?: number } = {}) {
  const t = useT()
  const i = t.activos
  const [activosTodos, setActivosTodos] = useState<ActivoEstudio[]>([])
  const [errorPersistencia, setErrorPersistencia] = useState('')
  const esEscritorio = typeof window !== 'undefined' && !!(window as any).makiElectron?.db?.records

  useEffect(() => {
    let cancelled = false
    const cargar = async () => {
      try {
        setErrorPersistencia('')
        const rows = esEscritorio
          ? (empresaId ? await sqliteRecords.list<ActivoEstudio>('activosEstudio', empresaId) : [])
          : await db.activosEstudio.toArray() as ActivoEstudio[]
        if (!cancelled) setActivosTodos(rows)
      } catch (error) {
        if (!cancelled) {
          setActivosTodos([])
          setErrorPersistencia(error instanceof Error ? error.message : 'No se pudieron cargar los activos.')
        }
      }
    }
    void cargar()
    const reload = () => { void cargar() }
    window.addEventListener('maki_db_reload', reload)
    window.addEventListener('db_synced', reload)
    return () => {
      cancelled = true
      window.removeEventListener('maki_db_reload', reload)
      window.removeEventListener('db_synced', reload)
    }
  }, [empresaId, esEscritorio])
  const activos = filtrarPorEmpresa(activosTodos, empresaId)
  const activosSinAsignar = empresaId ? activosTodos.filter(a => !a.empresaId).length : 0
  const [busqueda, setBusqueda] = useState('')
  const [filtroEstado, setFiltroEstado] = useState<EstadoActivo | 'Todos'>('Todos')
  const [seleccionado, setSeleccionado] = useState<ActivoEstudio | null>(null)
  const [showNuevo, setShowNuevo] = useState(false)
  const [showPreview, setShowPreview] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  const handleSave = async (a: ActivoEstudio) => {
    if (esEscritorio) {
      if (!empresaId || String(a.empresaId ?? '') !== String(empresaId)) throw new Error('COMPANY_SCOPE_REQUIRED')
      await sqliteRecords.put('activosEstudio', a, empresaId)
    } else {
      await db.activosEstudio.put(a)
    }
    setActivosTodos(rows => rows.map(row => row.id === a.id ? a : row))
    setSeleccionado(a)
  }
  const handleNuevo = async (a: ActivoEstudio) => {
    if (!empresaId) return
    const nuevo = { ...a, empresaId }
    if (esEscritorio) await sqliteRecords.put('activosEstudio', nuevo, empresaId)
    else await db.activosEstudio.add(nuevo)
    setActivosTodos(rows => [...rows.filter(row => row.id !== nuevo.id), nuevo])
    setShowNuevo(false)
  }
  const handleDelete = async (id: string) => {
    if (esEscritorio) {
      if (!empresaId) throw new Error('COMPANY_SCOPE_REQUIRED')
      await sqliteRecords.remove('activosEstudio', id, empresaId)
    } else {
      await db.activosEstudio.delete(id)
    }
    setActivosTodos(rows => rows.filter(row => row.id !== id))
    setConfirmDelete(null)
    if (seleccionado?.id === id) setSeleccionado(null)
  }

  const filtrados = activos.filter(a => {
    const matchBusq = a.nombre.toLowerCase().includes(busqueda.toLowerCase()) || a.marca.toLowerCase().includes(busqueda.toLowerCase()) || a.categoria.toLowerCase().includes(busqueda.toLowerCase())
    const matchEstado = filtroEstado === 'Todos' || a.estado === filtroEstado
    return matchBusq && matchEstado
  })

  const totalValor = activos.reduce((s, a) => s + a.valorCompra * a.cantidad, 0)
  const alertasMant = activos.filter(a => { const d = diasParaMant(a.proximoMantenimiento); return d !== null && d <= 60 }).length
  const alertasVida = activos.filter(a => diasDeVida(a.fechaAdquisicion, a.vidaUtilAnios) <= 120).length

  return (
    <>
      <AnimatePresence>
        {seleccionado && <ModalDetalle key="detalle" activo={seleccionado} onSave={handleSave} onClose={() => setSeleccionado(null)} />}
        {showNuevo && <ModalNuevoActivo key="nuevo" onSave={handleNuevo} onClose={() => setShowNuevo(false)} />}
        {showPreview && <PreviewInventario activos={activos} onClose={() => setShowPreview(false)} />}
      </AnimatePresence>

      <div style={{ background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(0,85,255,0.2)', borderRadius: 12, overflow: 'hidden' }}>
        {/* Header */}
        <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(0,85,255,0.1)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <h2 style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}>{i.titulo}</h2>
            <p style={{ color: '#6b7280', fontSize: 11, marginTop: 2 }}>{i.subtitulo}</p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {alertasMant > 0 && <span style={{ fontSize: 10, color: '#f59e0b', background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.3)', padding: '3px 8px', borderRadius: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}><AlertTriangle size={10} />{i.alertasMant.replace('{num}', alertasMant.toString())}</span>}
            {alertasVida > 0 && <span style={{ fontSize: 10, color: '#ff003c', background: 'rgba(255,0,60,0.1)', border: '1px solid rgba(255,0,60,0.25)', padding: '3px 8px', borderRadius: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}><AlertCircle size={10} />{i.alertasVida.replace('{num}', alertasVida.toString())}</span>}
            <span style={{ fontSize: 10, color: '#22c55e', background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.2)', padding: '3px 8px', borderRadius: 12, fontWeight: 700 }}>{i.valorTotal.replace('{num}', totalValor.toLocaleString())}</span>
            <button onClick={() => setShowPreview(true)} disabled={activos.length===0} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(34,197,94,.12)', color: '#22c55e', border: '1px solid rgba(34,197,94,.3)', borderRadius: 7, padding: '7px 14px', cursor: activos.length ? 'pointer' : 'not-allowed', fontSize: 12, fontWeight: 700, flexShrink: 0 }}><FileSpreadsheet size={14}/> Vista previa</button>
            <button onClick={() => setShowNuevo(true)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'linear-gradient(90deg, #00aaff, #0055ff)', color: '#000', border: 'none', borderRadius: 7, padding: '7px 14px', cursor: 'pointer', fontSize: 12, fontWeight: 700, flexShrink: 0 }}>
              <Plus size={14} /> {i.registrarActivo}
            </button>
          </div>
        </div>

        {/* Filtros */}
        <div style={{ padding: '10px 16px', borderBottom: '1px solid rgba(255,255,255,0.04)', display: 'flex', gap: 8, alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
            <input type="text" placeholder={i.buscarPlaceholder} value={busqueda} onChange={e => setBusqueda(e.target.value)}
              style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 6, padding: '7px 12px 7px 30px', color: '#fff', fontSize: 12, outline: 'none' }} />
          </div>
          {(['Todos', 'Óptimo', 'En uso', 'Mantenimiento', 'Obsoleto'] as const).map(e => (
            <button key={e} onClick={() => setFiltroEstado(e)}
              style={{ padding: '5px 12px', borderRadius: 6, border: `1px solid ${filtroEstado === e ? 'rgba(0,170,255,0.4)' : 'rgba(255,255,255,0.08)'}`, background: filtroEstado === e ? 'rgba(0,170,255,0.1)' : 'transparent', color: filtroEstado === e ? '#00aaff' : '#9ca3af', fontSize: 11, fontWeight: filtroEstado === e ? 700 : 500, cursor: 'pointer', whiteSpace: 'nowrap' }}>
              {e === 'Todos' ? i.estados.Todos : e === 'Óptimo' ? i.estados.Optimo : e === 'En uso' ? i.estados['En uso'] : e === 'Mantenimiento' ? i.estados.Mantenimiento : i.estados.Obsoleto}
            </button>
          ))}
        </div>

        {/* Lista */}
        <div>
          {filtrados.length === 0 && (
            <div style={{ padding: 28, textAlign: 'center', color: '#6b7280', fontSize: 13 }}>{i.noEncontrados}</div>
          )}
          {filtrados.map(a => {
            const diasMant = diasParaMant(a.proximoMantenimiento)
            const diasVida = diasDeVida(a.fechaAdquisicion, a.vidaUtilAnios)
            const alertaMant = diasMant !== null && diasMant <= 60
            const alertaVida = diasVida <= 120
            const mantColor = diasMant !== null && diasMant < 0 ? '#ff003c' : diasMant !== null && diasMant <= 30 ? '#f59e0b' : '#22c55e'
            return (
              <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '13px 16px', borderBottom: '1px solid rgba(255,255,255,0.03)', transition: 'background 0.15s', cursor: 'pointer' }}
                onClick={() => setSeleccionado(a)}
                onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,85,255,0.04)'}
                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                <div style={{ width: 36, height: 36, borderRadius: 8, background: `${CAT_COLOR[a.categoria]}18`, border: `1px solid ${CAT_COLOR[a.categoria]}35`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: CAT_COLOR[a.categoria], flexShrink: 0 }}>
                  {CAT_ICON[a.categoria]}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ color: '#fff', fontWeight: 600, fontSize: 13, marginBottom: 2 }}>{a.nombre}</div>
                  <div style={{ color: '#6b7280', fontSize: 11 }}>{a.marca} {a.modelo} · S/N: {a.serial}</div>
                </div>
                <span style={{ ...ESTADO_STYLE[a.estado], padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700, flexShrink: 0 }}>{a.estado === 'Óptimo' ? i.estados.Optimo : a.estado === 'En uso' ? i.estados['En uso'] : a.estado === 'Mantenimiento' ? i.estados.Mantenimiento : i.estados.Obsoleto}</span>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3, minWidth: 130 }}>
                  {diasMant !== null && (
                    <span style={{ fontSize: 11, color: mantColor, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                      {alertaMant && <AlertTriangle size={11} />}
                      {diasMant < 0 ? i.mantVencido.replace('{num}', Math.abs(diasMant).toString()) : i.mantEn.replace('{num}', diasMant.toString())}
                    </span>
                  )}
                  {alertaVida && (
                    <span style={{ fontSize: 10, color: '#f59e0b', display: 'flex', alignItems: 'center', gap: 3 }}>
                      <AlertTriangle size={10} /> {t.activos.modalDetalle?.vidaEstimada || 'Vida útil'}: {diasVida < 0 ? i.vidaUtilVencida : i.vidaUtilDias.replace('{num}', diasVida.toString())}
                    </span>
                  )}
                  {!alertaMant && !alertaVida && diasMant === null && (
                    <span style={{ fontSize: 11, color: '#22c55e', fontWeight: 600 }}>{i.sinAlertas}</span>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6 }} onClick={e => e.stopPropagation()}>
                  <button onClick={() => setSeleccionado(a)} style={{ background: 'rgba(0,170,255,0.06)', border: '1px solid rgba(0,170,255,0.15)', color: '#00aaff', borderRadius: 6, padding: '5px 9px', cursor: 'pointer', fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }}><Edit3 size={12} /></button>
                  {confirmDelete === a.id
                    ? <button onClick={() => handleDelete(a.id)} style={{ background: 'rgba(255,0,60,0.15)', border: '1px solid rgba(255,0,60,0.4)', color: '#ff003c', borderRadius: 6, padding: '5px 9px', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>{i.eliminar}</button>
                    : <button onClick={() => setConfirmDelete(a.id)} style={{ background: 'rgba(255,0,60,0.05)', border: '1px solid rgba(255,0,60,0.12)', color: '#ff003c', borderRadius: 6, padding: '5px 9px', cursor: 'pointer', fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }}><Trash2 size={12} /></button>}
                </div>
                <ChevronRight size={14} style={{ color: '#4b5563', flexShrink: 0 }} />
              </div>
            )
          })}
        </div>
      </div>
    </>
  )
}
