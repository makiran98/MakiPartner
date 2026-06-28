import { useState } from 'react'
import {
  Building2, Search, Plus, ChevronRight,
  FileText, BarChart3, Users,
  Phone, Mail, MapPin, Calendar,
  X,
  ArrowUpDown, ArrowUp, ArrowDown,
  Briefcase, Store, UserCheck, Building,
  Edit3, Trash2
} from 'lucide-react'
import { motion } from 'framer-motion'
import { useEmpresas, type Empresa } from './context/EmpresasContext'
import { useConfig } from './context/ConfigContext'
import { getActiveModule } from './localAnalyzer'
import { useT } from './context/i18nContext'

// ─── Tipos locales de UI ──────────────────────────────────────────────────────
export type CategoriaNegocio = string
export type { Empresa }

// ─── Datos de demo ────────────────────────────────────────────────────────────


// ─── Helpers ──────────────────────────────────────────────────────────────────
const ESTADO_COLOR: Record<string, { color: string; bg: string }> = {
  'Al día':  { color: '#22c55e', bg: 'rgba(34,197,94,0.1)'  },
  'Pendiente':{ color: '#f59e0b', bg: 'rgba(245,158,11,0.1)' },
  'Urgente': { color: '#ff003c', bg: 'rgba(255,0,60,0.1)'    },
  'Inactivo':{ color: '#6b7280', bg: 'rgba(107,114,128,0.1)' },
}

const getCategoryStyle = (cat: string) => {
  const map: Record<string, { color: string, icon: React.ReactNode, sigla: string }> = {
    // Ecuador
    'Contribuyente Especial':      { color: '#f59e0b', icon: <Building size={16} />,  sigla: 'ESP' },
    'Sociedad':                    { color: '#8a2be2', icon: <Briefcase size={16} />, sigla: 'SOC' },
    'Persona Natural Obligada':    { color: '#00e5ff', icon: <Store size={16} />,     sigla: 'PNO' },
    'Persona Natural No Obligada': { color: '#22c55e', icon: <UserCheck size={16} />, sigla: 'PNN' },
    // Peru
    'Persona Natural con Negocio': { color: '#00e5ff', icon: <Store size={16} />, sigla: 'PNN' },
    'Persona Jurídica':            { color: '#8a2be2', icon: <Briefcase size={16} />, sigla: 'JUR' },
    'Principal Contribuyente (PRICO)': { color: '#f59e0b', icon: <Building size={16} />, sigla: 'PRI' },
    // Colombia
    'Gran Contribuyente':          { color: '#f59e0b', icon: <Building size={16} />, sigla: 'GRA' },
    'Régimen Común':               { color: '#8a2be2', icon: <Briefcase size={16} />, sigla: 'COM' },
    'Responsable de IVA':          { color: '#00e5ff', icon: <Store size={16} />, sigla: 'IVA' },
    'No Responsable':              { color: '#22c55e', icon: <UserCheck size={16} />, sigla: 'NOR' },
    // USA
    'Employer (W-2)':              { color: '#8a2be2', icon: <Briefcase size={16} />, sigla: 'EMP' },
    'Independent Contractor (1099)': { color: '#00e5ff', icon: <UserCheck size={16} />, sigla: '1099' },
    'Corporate Entity':            { color: '#f59e0b', icon: <Building size={16} />, sigla: 'COR' },
  }
  return map[cat] || { color: '#a78bfa', icon: <Briefcase size={16} />, sigla: 'CAT' }
}

function HpBar({ value, color = '#00e5ff' }: { value: number; color?: string }) {
  // Simular barra de vida (HP) en 5 segmentos
  return (
    <div style={{ display: 'flex', gap: 2, height: 6, width: '100%' }}>
      {[0,1,2,3,4].map(i => {
        const threshold = i * 20
        const fill = Math.max(0, Math.min(100, value - threshold)) / 20
        return (
          <div key={i} style={{ flex: 1, background: 'rgba(255,255,255,0.05)', borderRadius: 1, overflow: 'hidden' }}>
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${fill * 100}%` }}
              transition={{ duration: 0.5, delay: i * 0.1 }}
              style={{ height: '100%', background: color, boxShadow: fill > 0 ? `0 0 6px ${color}80` : 'none' }}
            />
          </div>
        )
      })}
    </div>
  )
}

function EstadoBadge({ estado }: { estado: string }) {
  const t = useT()
  const e = t.empresas
  const s = ESTADO_COLOR[estado] ?? ESTADO_COLOR['Inactivo']
  const isUrgente = estado === 'Urgente'
  const label = estado === 'Al día' ? e.estadosData.alDia : 
                estado === 'Pendiente' ? e.estadosData.pendiente :
                estado === 'Urgente' ? e.estadosData.urgente : estado
  return (
    <motion.span 
      animate={isUrgente ? { opacity: [1, 0.7, 1], boxShadow: [`0 0 0px ${s.color}`, `0 0 8px ${s.color}`, `0 0 0px ${s.color}`] } : {}}
      transition={isUrgente ? { repeat: Infinity, duration: 1.5 } : {}}
      style={{ fontSize: 10, fontWeight: 800, color: s.color, background: s.bg, border: `1px solid ${s.color}40`, padding: '3px 10px', borderRadius: 6, letterSpacing: '0.08em', whiteSpace: 'nowrap', display: 'inline-block' }}
    >
      {label.toUpperCase()}
    </motion.span>
  )
}

// ─── Ficha de empresa (modal detalle) ────────────────────────────────────────
function FichaEmpresa({ empresa, idFiscal, onClose, onEdit, onDelete }: { empresa: Empresa; idFiscal: string; onClose: () => void; onEdit: () => void; onDelete: () => void }) {
  const t = useT()
  const e = t.empresas
  const c = t.common
  const saludColor = empresa.salud > 70 ? '#22c55e' : empresa.salud > 50 ? '#f59e0b' : '#ff003c'
  const catStyle = getCategoryStyle(empresa.categoriaNegocio)

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
      <motion.div
        initial={{ scale: 0.96, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        style={{ background: '#1a1d2d', border: '1px solid rgba(0,229,255,0.18)', borderRadius: 16, width: '100%', maxWidth: 680, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 0 80px rgba(0,0,0,0.8)' }}
      >
        {/* Header ficha */}
        <div style={{ padding: '24px 28px 20px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
            <div style={{ width: 54, height: 54, borderRadius: 12, background: `${catStyle.color}15`, border: `1px solid ${catStyle.color}40`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: catStyle.color }}>
              {catStyle.icon}
            </div>
            <div>
              <h2 style={{ color: '#fff', fontWeight: 800, fontSize: 20, marginBottom: 4 }}>{empresa.nombre}</h2>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ color: '#6b7280', fontSize: 12 }}>{idFiscal}: {empresa.ruc}</span>
                <EstadoBadge estado={empresa.estado} />
                <span style={{ color: catStyle.color, fontSize: 11, background: `${catStyle.color}10`, padding: '1px 8px', borderRadius: 4, border: `1px solid ${catStyle.color}30` }}>{empresa.categoriaNegocio}</span>
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <button onClick={onEdit} style={{ background: 'rgba(0,229,255,0.1)', border: '1px solid rgba(0,229,255,0.3)', color: '#00e5ff', cursor: 'pointer', padding: '6px 10px', borderRadius: 6, display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700 }}><Edit3 size={14} /> {c.editar}</button>
            <button onClick={onDelete} style={{ background: 'rgba(255,0,60,0.1)', border: '1px solid rgba(255,0,60,0.3)', color: '#ff003c', cursor: 'pointer', padding: '6px 10px', borderRadius: 6, display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700 }}><Trash2 size={14} /> {c.eliminar}</button>
            <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer', padding: 4, flexShrink: 0, marginLeft: 8 }}><X size={20} /></button>
          </div>
        </div>

        {/* Métricas rápidas */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, padding: '20px 28px', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
          {[
            { label: e.salud, value: `${empresa.salud}%`, color: saludColor, sub: <HpBar value={empresa.salud} color={saludColor} /> },
            { label: e.pendientes, value: empresa.pendientes, color: '#f59e0b', sub: <span style={{ fontSize: 11, color: '#4b5563' }}>{e.enProceso}</span> },
            { label: e.completadas, value: empresa.completados, color: '#22c55e', sub: <span style={{ fontSize: 11, color: '#4b5563' }}>{e.estePeriodo}</span> },
          ].map((m, i) => (
            <div key={i} style={{ background: 'rgba(15,17,26,0.8)', border: `1px solid ${m.color}20`, borderRadius: 10, padding: '14px 16px' }}>
              <div style={{ fontSize: 11, color: '#6b7280', marginBottom: 6 }}>{m.label}</div>
              <div style={{ fontSize: 26, fontWeight: 800, color: m.color, marginBottom: 8 }}>{m.value}</div>
              {m.sub}
            </div>
          ))}
        </div>

        {/* Datos de la empresa */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, padding: '20px 28px' }}>
          <div>
            <h3 style={{ color: '#9ca3af', fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase', fontWeight: 700, marginBottom: 14 }}>{e.infoGeneral}</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {[
                { icon: <Users size={13} />,    label: e.representante,    value: empresa.responsable },
                { icon: <Mail size={13} />,     label: e.email,           value: empresa.email },
                { icon: <Phone size={13} />,    label: e.telefono,         value: empresa.telefono },
                { icon: <MapPin size={13} />,   label: e.ciudad,           value: empresa.ciudad },
                { icon: <Calendar size={13} />, label: e.fechaInicio,    value: new Date(empresa.fechaInicio).toLocaleDateString(t.common?.locale || 'es-EC', { day:'2-digit', month:'long', year:'numeric' }) },
              ].map((row, i) => (
                <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <span style={{ color: '#4b5563', marginTop: 1, flexShrink: 0 }}>{row.icon}</span>
                  <div>
                    <div style={{ color: '#6b7280', fontSize: 10, marginBottom: 2 }}>{row.label}</div>
                    <div style={{ color: '#e0e0e0', fontSize: 13 }}>{row.value}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 style={{ color: '#9ca3af', fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase', fontWeight: 700, marginBottom: 14 }}>{e.datosTrib}</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {[
                { label: e.actividad,               value: empresa.sector },
                { label: e.regimen,                 value: empresa.regimen },
                { label: e.obligadoContabilidad || 'Obligado a llevar contabilidad', value: empresa.obligadoContabilidad ? (t.common?.si || 'Sí') : (t.common?.no || 'No') },
                { label: e.ultimaActividad,         value: empresa.ultimaActividad },
              ].map((row, i) => (
                <div key={i}>
                  <div style={{ color: '#6b7280', fontSize: 10, marginBottom: 2 }}>{row.label}</div>
                  <div style={{ color: '#e0e0e0', fontSize: 13, fontWeight: row.label.includes('Régimen') ? 600 : 400 }}>{row.value}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  )
}

// ─── Modal nueva/editar empresa ───────────────────────────────────────────────
function FormularioEmpresaModal({ 
  onClose, onSave, empEdit, idFiscal, entidad,
  tiposContribuyente, tiposEmpresa, regimenes 
}: { 
  onClose: () => void; onSave: (e: Partial<Empresa>) => void; empEdit?: Empresa; 
  idFiscal: string; entidad: string;
  tiposContribuyente: string[]; tiposEmpresa: string[]; regimenes: string[]
}) {
    const t = useT()
    const e = t.empresas
  const [form, setForm] = useState(empEdit ? { ...empEdit } : { nombre: '', ruc: '', tipo: tiposEmpresa[0] || 'S.A.', sector: '', categoriaNegocio: tiposContribuyente[0] || 'Sociedad', responsable: '', email: '', ciudad: '', regimen: regimenes[0] || 'Régimen General' })
  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }))

  const inputStyle = { width: '100%', boxSizing: 'border-box' as const, background: 'rgba(15,17,26,0.9)', border: '1px solid rgba(0,229,255,0.15)', borderRadius: 8, padding: '9px 12px', color: '#e0e0e0', fontSize: 13, outline: 'none', fontFamily: 'inherit' }
  const selectStyle = { ...inputStyle, cursor: 'pointer' }
  const labelStyle = { display: 'block' as const, color: '#9ca3af', fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase' as const, fontWeight: 700, marginBottom: 6 }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
      <motion.div initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} style={{ background: '#1a1d2d', border: '1px solid rgba(0,229,255,0.18)', borderRadius: 16, width: '100%', maxWidth: 580, boxShadow: '0 0 80px rgba(0,0,0,0.8)', overflow: 'hidden' }}>
        <div style={{ padding: '22px 26px 18px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ color: '#fff', fontWeight: 700, fontSize: 17 }}>{empEdit ? e.editar : e.registrar}</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer' }}><X size={18} /></button>
        </div>
        <div style={{ padding: '22px 26px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div style={{ gridColumn: '1/-1' }}><label style={labelStyle}>{e.nombreCompleto}</label><input style={inputStyle} placeholder={e.placeholderNombre} value={form.nombre} onChange={ev => set('nombre', ev.target.value)} /></div>
            <div><label style={labelStyle}>{idFiscal}</label><input style={inputStyle} placeholder={e.placeholder} value={form.ruc} onChange={ev => set('ruc', ev.target.value)} maxLength={13} /></div>
            <div><label style={labelStyle}>{e.contribuyente} ({entidad})</label>
              <select style={selectStyle} value={form.categoriaNegocio} onChange={ev => set('categoriaNegocio', ev.target.value)}>
                {tiposContribuyente.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div><label style={labelStyle}>{e.tipoLegal}</label>
              <select style={selectStyle} value={form.tipo} onChange={ev => set('tipo', ev.target.value)}>
                {tiposEmpresa.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div><label style={labelStyle}>{e.regimen}</label>
              <select style={selectStyle} value={form.regimen} onChange={ev => set('regimen', ev.target.value)}>
                {regimenes.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div><label style={labelStyle}>{e.actividad}</label><input style={inputStyle} placeholder={e.placeholderActividad} value={form.sector} onChange={ev => set('sector', ev.target.value)} /></div>
            <div><label style={labelStyle}>{e.representante}</label><input style={inputStyle} placeholder={e.placeholderRepresentante} value={form.responsable} onChange={ev => set('responsable', ev.target.value)} /></div>
            <div><label style={labelStyle}>{e.ciudad}</label><input style={inputStyle} placeholder={e.placeholderCiudad} value={form.ciudad} onChange={ev => set('ciudad', ev.target.value)} /></div>
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
            <button onClick={onClose} style={{ flex: 1, padding: '11px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.08)', background: 'transparent', color: '#9ca3af', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{e.cancelar}</button>
            <button
              onClick={() => { if (form.nombre && form.ruc) { onSave({ ...form, tipo: form.tipo as Empresa['tipo'], regimen: form.regimen as Empresa['regimen'], estado: empEdit ? empEdit.estado : 'Al día', salud: empEdit ? empEdit.salud : 100, pendientes: empEdit ? empEdit.pendientes : 0, completados: empEdit ? empEdit.completados : 0, ultimaActividad: empEdit ? empEdit.ultimaActividad : 'Recién registrado', obligadoContabilidad: true }); onClose() } }}
              style={{ flex: 2, padding: '11px', borderRadius: 8, border: 'none', background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', color: '#000', fontSize: 13, fontWeight: 700, cursor: 'pointer', letterSpacing: '0.05em' }}>
              {empEdit ? e.guardarCambios : e.registrar}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  )
}

// ─── Pantalla principal de Empresas ──────────────────────────────────────────
export default function Empresas({ onNavigate }: { onNavigate?: (page: any) => void }) {
  const t = useT()
  const eTrans = t.empresas
  const { empresas, addEmpresa, updateEmpresa, removeEmpresa } = useEmpresas()
  const { config } = useConfig()
  const activeModule = getActiveModule(config.pais)
  const idFiscal = activeModule.getIdentificadorFiscalNombre()
  const entidad = activeModule.getEntidadTributaria()

  const [busqueda, setBusqueda] = useState('')
  const [filtroEstado, setFiltroEstado] = useState<string>('Todos')
  const [selected, setSelected] = useState<Empresa | null>(null)
  const [showNueva, setShowNueva] = useState(false)
  const [editando, setEditando] = useState<Empresa | null>(null)
  
  // Sorting state
  const [sortConfig, setSortConfig] = useState<{ key: keyof Empresa, direction: 'asc' | 'desc' } | null>(null)

  // Filtering
  const filtered = empresas.filter(e => {
    const ms = busqueda ? e.nombre.toLowerCase().includes(busqueda.toLowerCase()) || e.ruc.includes(busqueda) || e.responsable.toLowerCase().includes(busqueda.toLowerCase()) : true
    const mf = filtroEstado === 'Todos' ? true : e.estado === filtroEstado
    return ms && mf
  })

  // Sorting
  const sorted = [...filtered]
  if (sortConfig !== null) {
    sorted.sort((a, b) => {
      if (a[sortConfig.key] < b[sortConfig.key]) return sortConfig.direction === 'asc' ? -1 : 1
      if (a[sortConfig.key] > b[sortConfig.key]) return sortConfig.direction === 'asc' ? 1 : -1
      return 0
    })
  }

  const handleSort = (key: keyof Empresa) => {
    let direction: 'asc' | 'desc' = 'asc'
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc'
    }
    setSortConfig({ key, direction })
  }

  const handleSave = (data: Partial<Empresa>) => {
    if (editando) {
      const updated = { ...editando, ...data } as Empresa
      updateEmpresa(updated)
      if (selected?.id === editando.id) setSelected(updated)
    } else {
      const nueva: Empresa = { id: Date.now(), fechaInicio: new Date().toISOString().split('T')[0], tipo: 'S.A.', sector: '', responsable: '', email: '', telefono: '', ciudad: '', regimen: 'Régimen General', categoriaNegocio: 'Sociedad', obligadoContabilidad: false, estado: 'Al día', salud: 100, pendientes: 0, completados: 0, ultimaActividad: 'Ahora', ...data } as Empresa
      addEmpresa(nueva)
    }
  }

  const handleDelete = (id: number) => {
    removeEmpresa(id)
    setSelected(null)
  }

  const estados = ['Todos', 'Al día', 'Pendiente', 'Urgente']
  
  const getTradEstado = (st: string) => {
    switch (st) {
      case 'Al día': return eTrans.estadosData.alDia
      case 'Pendiente': return eTrans.estadosData.pendiente
      case 'Urgente': return eTrans.estadosData.urgente
      case 'Recién registrado': return eTrans.estadosData.recienRegistrado
      case 'Ahora': return eTrans.estadosData.ahora
      case 'Todos': return t.common.todos || 'Todos'
      default: return st
    }
  }

  // Render header con sort
  const SortHeader = ({ label, sortKey, align = 'left' }: { label: string, sortKey: keyof Empresa, align?: 'left' | 'center' | 'right' }) => (
    <div onClick={() => handleSort(sortKey)} style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', justifyContent: align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start', userSelect: 'none' }}>
      <span>{label}</span>
      {sortConfig?.key === sortKey ? (
        sortConfig.direction === 'asc' ? <ArrowUp size={12} style={{ color: '#00e5ff' }} /> : <ArrowDown size={12} style={{ color: '#00e5ff' }} />
      ) : (
        <ArrowUpDown size={12} style={{ color: '#4b5563', opacity: 0.5 }} />
      )}
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <style>{`
        .empresa-row { transition: background 0.12s; }
        .empresa-row:hover { background-color: rgba(0,229,255,0.025); }
        .empresa-row .estado-view { display: flex; align-items: center; gap: 8px; opacity: 1; pointer-events: auto; transition: opacity 0.15s ease; position: absolute; right: 0; }
        .empresa-row:hover .estado-view { opacity: 0; pointer-events: none; }
        .empresa-row .botones-view { display: flex; gap: 6px; opacity: 0; pointer-events: none; transition: opacity 0.15s ease; position: absolute; right: 0; }
        .empresa-row:hover .botones-view { opacity: 1; pointer-events: auto; }
      `}</style>
      {/* Encabezado + acciones */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {/* Búsqueda */}
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(0,229,255,0.15)', borderRadius: 8, padding: '9px 14px' }}>
            <Search size={18} color="#6b7280" />
            <input type="text" placeholder={eTrans.buscar} value={busqueda} onChange={e => setBusqueda(e.target.value)} style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: 13, outline: 'none', width: 220, marginLeft: 10 }} />
          </div>
          {/* Filtros de estado */}
          <div style={{ display: 'flex', gap: 5 }}>
            {estados.map(est => {
              const s = est === 'Todos' ? { color: '#00e5ff' } : { color: ESTADO_COLOR[est]?.color ?? '#9ca3af' }
              return (
                <button key={est} onClick={() => setFiltroEstado(est)} style={{ fontSize: 11, fontWeight: 700, padding: '6px 12px', borderRadius: 6, border: `1px solid ${filtroEstado === est ? s.color : 'rgba(255,255,255,0.07)'}`, background: filtroEstado === est ? `${s.color}15` : 'rgba(26,29,45,0.9)', color: filtroEstado === est ? s.color : '#6b7280', cursor: 'pointer', transition: 'all 0.12s' }}>
                  {getTradEstado(est)}
                </button>
              )
            })}
          </div>
        </div>

        <button onClick={() => setShowNueva(true)} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', border: 'none', color: '#000', fontWeight: 700, fontSize: 13, padding: '10px 20px', borderRadius: 9, cursor: 'pointer', letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
          <Plus size={15} /> {eTrans.nueva}
        </button>
      </div>

      {/* Contador */}
      <div style={{ color: '#6b7280', fontSize: 12 }}>
        {t.common.de.replace('de', 'Mostrando')} <strong style={{ color: '#e0e0e0' }}>{sorted.length}</strong> {t.common.de} {empresas.length}
      </div>

      {/* Tabla de empresas */}
      <div style={{ background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(0,229,255,0.1)', borderRadius: 12, overflow: 'hidden' }}>
        {/* Encabezado tabla */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.8fr 1fr 0.8fr 140px 80px 80px 140px', gap: 12, padding: '12px 20px', borderBottom: '1px solid rgba(255,255,255,0.05)', fontSize: 10, color: '#9ca3af', letterSpacing: '0.15em', textTransform: 'uppercase', fontWeight: 700 }}>
          <SortHeader label="Empresa" sortKey="nombre" />
          <SortHeader label={eTrans.representante} sortKey="responsable" />
          <SortHeader label={eTrans.ciudad} sortKey="ciudad" />
          <SortHeader label={eTrans.salud} sortKey="salud" />
          <SortHeader label={eTrans.pendCorto} sortKey="pendientes" align="center" />
          <SortHeader label={eTrans.okCorto} sortKey="completados" align="center" />
          <div style={{ textAlign: 'right' }}>{eTrans.estadoAccion || 'Estado / Acción'}</div>
        </div>

        {/* Filas */}
        {sorted.length === 0 ? (
          <div style={{ padding: 48, textAlign: 'center', color: '#4b5563' }}>
            <Building2 size={36} style={{ marginBottom: 12, opacity: 0.3 }} />
            <div style={{ fontSize: 14 }}>{eTrans.sinEmpresas}</div>
          </div>
        ) : sorted.map(e => {
          const saludColor = e.salud > 70 ? '#22c55e' : e.salud > 50 ? '#f59e0b' : '#ff003c'
          const catStyle = getCategoryStyle(e.categoriaNegocio)

          return (
            <div
              key={e.id}
              className="empresa-row"
              onClick={() => setSelected(e)}
              style={{ display: 'grid', gridTemplateColumns: '1.8fr 1fr 0.8fr 140px 80px 80px 140px', gap: 12, padding: '0 20px', height: 72, boxSizing: 'border-box', borderBottom: '1px solid rgba(255,255,255,0.03)', alignItems: 'center', cursor: 'pointer', overflow: 'hidden' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, overflow: 'hidden' }}>
                <div style={{ width: 40, height: 40, borderRadius: 10, background: `${catStyle.color}15`, border: `1px solid ${catStyle.color}40`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: catStyle.color }}>
                  {catStyle.icon}
                </div>
                <div style={{ overflow: 'hidden' }}>
                  <div style={{ color: '#fff', fontWeight: 700, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.nombre}</div>
                  <div style={{ color: catStyle.color, fontSize: 10, opacity: 0.8, marginTop: 2 }}>[{catStyle.sigla}] {idFiscal}: {e.ruc}</div>
                </div>
              </div>

              <div>
                <div style={{ color: '#9ca3af', fontSize: 12 }}>{e.responsable}</div>
                <div style={{ color: '#4b5563', fontSize: 10 }}>{e.sector}</div>
              </div>

              <div style={{ color: '#9ca3af', fontSize: 12 }}>{e.ciudad}</div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#6b7280', marginBottom: 5 }}>
                  <span>{t.dashboard.avance}</span><span style={{ color: saludColor, fontWeight: 700 }}>{e.salud}%</span>
                </div>
                <HpBar value={e.salud} color={saludColor} />
              </div>

              <div style={{ textAlign: 'center' }}>
                <span style={{ fontSize: 16, fontWeight: 800, color: e.pendientes > 20 ? '#ff003c' : e.pendientes > 5 ? '#f59e0b' : '#22c55e' }}>{e.pendientes}</span>
              </div>

              <div style={{ textAlign: 'center' }}>
                <span style={{ fontSize: 16, fontWeight: 800, color: '#22c55e' }}>{e.completados}</span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', position: 'relative', height: 32, width: '100%' }}>
                {/* Estado (Visible cuando NO hay hover) */}
                <div className="estado-view">
                  <EstadoBadge estado={e.estado} />
                  <ChevronRight size={14} style={{ color: '#374151', flexShrink: 0 }} />
                </div>
                
                {/* Acciones (Visibles con hover) */}
                <div className="botones-view" onClick={evt => evt.stopPropagation()}>
                  {onNavigate && (
                    <button onClick={() => onNavigate('conciliacion')} title="Ir a Conciliación" style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(0,229,255,0.1)', border: '1px solid rgba(0,229,255,0.3)', color: '#00e5ff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'background 0.1s' }} onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,229,255,0.2)'} onMouseLeave={e => e.currentTarget.style.background = 'rgba(0,229,255,0.1)'}>
                      <BarChart3 size={16} />
                    </button>
                  )}
                  {onNavigate && (
                    <button onClick={() => onNavigate('documentos')} title="Ir a Archivos" style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(138,43,226,0.1)', border: '1px solid rgba(138,43,226,0.3)', color: '#8a2be2', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'background 0.1s' }} onMouseEnter={e => e.currentTarget.style.background = 'rgba(138,43,226,0.2)'} onMouseLeave={e => e.currentTarget.style.background = 'rgba(138,43,226,0.1)'}>
                      <FileText size={16} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Modal ficha */}
      {selected && <FichaEmpresa empresa={selected} idFiscal={idFiscal} onClose={() => setSelected(null)} onEdit={() => { setEditando(selected); setSelected(null) }} onDelete={() => handleDelete(selected.id)} />}
      {(showNueva || editando) && (
        <FormularioEmpresaModal 
          onClose={() => { setShowNueva(false); setEditando(null) }} 
          onSave={handleSave} 
          empEdit={editando || undefined} 
          idFiscal={idFiscal} 
          entidad={entidad} 
          tiposContribuyente={activeModule.getTiposContribuyente()}
          tiposEmpresa={activeModule.getTiposEmpresa()}
          regimenes={activeModule.getRegimenesTributarios()}
        />
      )}
    </div>
  )
}
