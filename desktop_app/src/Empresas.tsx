// @ts-nocheck
import { useState, useRef, useEffect } from 'react'
import {
  Building2, Search, Plus, ChevronRight,
  FileText, BarChart3, Users,
  Phone, Mail, MapPin, Calendar,
  X, Upload, Sparkles, FolderUp,
  ArrowUpDown, ArrowUp, ArrowDown,
  Briefcase, Store, UserCheck, Building,
  Edit3, Trash2, Lock as LockIcon, Unlock, Check
} from 'lucide-react'
import { motion } from 'framer-motion'
import { useEmpresas, type Empresa } from './context/EmpresasContext'
import { useConfig } from './context/ConfigContext'
import { getActiveModule } from './localAnalyzer'
import { useT } from './context/i18nContext'
import { useAuth } from './context/AuthContext'
import { RESPONSABILIDADES_PENDIENTES } from '../../shared/calendarioFiscalRules'
import { normalizarIdentificadorFiscalDetectado } from './services/empresaImport'
import CatastroSRIImport from './CatastroSRIImport'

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
    'Sociedad':                    { color: '#0055ff', icon: <Briefcase size={16} />, sigla: 'SOC' },
    'Persona Natural Obligada':    { color: '#00aaff', icon: <Store size={16} />,     sigla: 'PNO' },
    'Persona Natural No Obligada': { color: '#22c55e', icon: <UserCheck size={16} />, sigla: 'PNN' },
    // Peru
    'Persona Natural con Negocio': { color: '#00aaff', icon: <Store size={16} />, sigla: 'PNN' },
    'Persona Jurídica':            { color: '#0055ff', icon: <Briefcase size={16} />, sigla: 'JUR' },
    'Principal Contribuyente (PRICO)': { color: '#f59e0b', icon: <Building size={16} />, sigla: 'PRI' },
    // Colombia
    'Gran Contribuyente':          { color: '#f59e0b', icon: <Building size={16} />, sigla: 'GRA' },
    'Régimen Común':               { color: '#0055ff', icon: <Briefcase size={16} />, sigla: 'COM' },
    'Responsable de IVA':          { color: '#00aaff', icon: <Store size={16} />, sigla: 'IVA' },
    'No Responsable':              { color: '#22c55e', icon: <UserCheck size={16} />, sigla: 'NOR' },
    // USA
    'Employer (W-2)':              { color: '#0055ff', icon: <Briefcase size={16} />, sigla: 'EMP' },
    'Independent Contractor (1099)': { color: '#00aaff', icon: <UserCheck size={16} />, sigla: '1099' },
    'Corporate Entity':            { color: '#f59e0b', icon: <Building size={16} />, sigla: 'COR' },
  }
  return map[cat] || { color: '#a78bfa', icon: <Briefcase size={16} />, sigla: 'CAT' }
}

function HpBar({ value, color = '#00aaff' }: { value: number; color?: string }) {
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
function FichaEmpresa({ empresa, idFiscal, onClose, onEdit, onDelete, onToggleLock }: { empresa: Empresa; idFiscal: string; onClose: () => void; onEdit: () => void; onDelete: () => void; onToggleLock: () => void }) {
  const t = useT()
  const e = t.empresas
  const c = t.common
  const { currentUser } = useAuth()
  const isJefe = currentUser ? currentUser.role === 'jefe' : true
  const saludColor = empresa.salud > 70 ? '#22c55e' : empresa.salud > 50 ? '#f59e0b' : '#ff003c'
  const catStyle = getCategoryStyle(empresa.categoriaNegocio)
  const isLocked = empresa.is_locked === 1

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
      <motion.div
        initial={{ scale: 0.96, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        style={{ background: '#1a1d2d', border: '1px solid rgba(0,170,255,0.18)', borderRadius: 16, width: '100%', maxWidth: 680, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 0 80px rgba(0,0,0,0.8)' }}
      >
        {/* Header ficha */}
        <div style={{ padding: '24px 28px 20px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
            <div style={{ width: 54, height: 54, borderRadius: 12, background: `${catStyle.color}15`, border: `1px solid ${catStyle.color}40`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: catStyle.color }}>
              {catStyle.icon}
            </div>
            <div>
              <h2 style={{ color: '#fff', fontWeight: 800, fontSize: 20, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
                {empresa.nombre}
                {isLocked && <LockIcon size={16} color="#ff003c" />}
              </h2>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ color: '#6b7280', fontSize: 12 }}>{idFiscal}: {empresa.ruc}</span>
                <EstadoBadge estado={empresa.estado} />
                <span style={{ color: catStyle.color, fontSize: 11, background: `${catStyle.color}10`, padding: '1px 8px', borderRadius: 4, border: `1px solid ${catStyle.color}30` }}>{empresa.categoriaNegocio}</span>
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            {isJefe && (
              <button onClick={onToggleLock} style={{ background: isLocked ? 'rgba(255,0,60,0.1)' : 'rgba(107,114,128,0.1)', border: `1px solid ${isLocked ? 'rgba(255,0,60,0.3)' : 'rgba(107,114,128,0.3)'}`, color: isLocked ? '#ff003c' : '#9ca3af', cursor: 'pointer', padding: '6px 10px', borderRadius: 6, display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700 }}>
                {isLocked ? <><Unlock size={14} /> Desbloquear</> : <><LockIcon size={14} /> Bloquear</>}
              </button>
            )}
            {!isLocked && <button onClick={onEdit} style={{ background: 'rgba(0,170,255,0.1)', border: '1px solid rgba(0,170,255,0.3)', color: '#00aaff', cursor: 'pointer', padding: '6px 10px', borderRadius: 6, display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700 }}><Edit3 size={14} /> {c.editar}</button>}
            {!isLocked && isJefe && <button onClick={onDelete} style={{ background: 'rgba(255,0,60,0.1)', border: '1px solid rgba(255,0,60,0.3)', color: '#ff003c', cursor: 'pointer', padding: '6px 10px', borderRadius: 6, display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700 }}><Trash2 size={14} /> {c.eliminar}</button>}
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
                { label: e.obligadoContabilidad || t.empresasExtra?.obligadoContabilidad || 'Obligado a llevar contabilidad', value: empresa.obligadoContabilidad ? (t.common?.si || 'Sí') : (t.common?.no || 'No') },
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
  const [form, setForm] = useState(empEdit ? { ...empEdit, responsabilidadesTributarias: empEdit.responsabilidadesTributarias || RESPONSABILIDADES_PENDIENTES } : { nombre: '', ruc: '', tipo: tiposEmpresa[0] || 'S.A.', sector: '', categoriaNegocio: tiposContribuyente[0] || 'Sociedad', responsable: '', email: '', ciudad: '', regimen: regimenes[0] || 'Régimen General', responsabilidadesTributarias: RESPONSABILIDADES_PENDIENTES, esContribuyenteEspecial: null, esAgenteRetencion: null, esSectorPublico: null, domicilioGalapagos: null, provincia: '', canton: '', feriadosLocales: [], fuenteFeriadosLocales: '' })
  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }))

  const inputStyle = { width: '100%', boxSizing: 'border-box' as const, background: 'rgba(15,17,26,0.9)', border: '1px solid rgba(0,170,255,0.15)', borderRadius: 8, padding: '9px 12px', color: '#e0e0e0', fontSize: 13, outline: 'none', fontFamily: 'inherit' }
  const selectStyle = { ...inputStyle, cursor: 'pointer' }
  const labelStyle = { display: 'block' as const, color: '#9ca3af', fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase' as const, fontWeight: 700, marginBottom: 6 }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
      <motion.div initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} style={{ background: '#1a1d2d', border: '1px solid rgba(0,170,255,0.18)', borderRadius: 16, width: '100%', maxWidth: 580, boxShadow: '0 0 80px rgba(0,0,0,0.8)', overflow: 'hidden' }}>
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
          <div style={{ border: '1px solid rgba(0,170,255,0.2)', borderRadius: 10, padding: 14 }}>
            <h3 style={{ color: '#00aaff', fontSize: 12, fontWeight: 800, margin: '0 0 8px' }}>RESPONSABILIDADES TRIBUTARIAS (ECUADOR)</h3>
            <p style={{ color: '#9ca3af', fontSize: 11, margin: '0 0 12px' }}>Confirma cada obligación según el RUC y la ficha del SRI. Las opciones pendientes no generan vencimientos automáticamente.</p>
            {(['iva','retenciones','ice','impuestoRenta','ats','iessPatronal','decimos'] as const).map((key) => (
              <div key={key} style={{ display: 'grid', gridTemplateColumns: key === 'iva' ? '1fr 1fr 1fr' : '1fr 1fr', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                <span style={{ color: '#e0e0e0', fontSize: 12 }}>{({ iva: 'IVA', retenciones: 'Retenciones', ice: 'Impuesto a los Consumos Especiales (ICE)', impuestoRenta: 'Impuesto a la Renta', ats: 'ATS', iessPatronal: 'IESS patronal', decimos: 'Décimos' } as any)[key]}</span>
                <select style={selectStyle} value={key === 'iva' ? form.responsabilidadesTributarias?.iva?.estado || 'pendiente' : form.responsabilidadesTributarias?.[key] || 'pendiente'} onChange={ev => setForm(prev => ({ ...prev, responsabilidadesTributarias: { ...(prev.responsabilidadesTributarias || RESPONSABILIDADES_PENDIENTES), [key]: key === 'iva' ? { ...(prev.responsabilidadesTributarias?.iva || RESPONSABILIDADES_PENDIENTES.iva), estado: ev.target.value } : ev.target.value } }))}>
                  <option value="pendiente">Pendiente de confirmar</option><option value="aplica">Sí aplica</option><option value="no_aplica">No aplica</option>
                </select>
                {key === 'iva' && <select style={selectStyle} value={form.responsabilidadesTributarias?.iva?.periodicidad || 'ninguna'} onChange={ev => setForm(prev => ({ ...prev, responsabilidadesTributarias: { ...(prev.responsabilidadesTributarias || RESPONSABILIDADES_PENDIENTES), iva: { ...(prev.responsabilidadesTributarias?.iva || RESPONSABILIDADES_PENDIENTES.iva), periodicidad: ev.target.value } } }))}><option value="ninguna">Periodicidad</option><option value="mensual">Mensual</option><option value="semestral">Semestral</option></select>}
              </div>
            ))}
          </div>
          <div style={{ border: '1px solid rgba(245,158,11,0.25)', borderRadius: 10, padding: 14 }}>
            <h3 style={{ color: '#f59e0b', fontSize: 12, fontWeight: 800, margin: '0 0 8px' }}>DATOS FISCALES ESPECIALES (SRI)</h3>
            <p style={{ color: '#9ca3af', fontSize: 11, margin: '0 0 12px' }}>Son condiciones distintas de la forma jurídica y del régimen. Déjalas en “Sin confirmar” hasta verificarlas en el RUC o catastro oficial del SRI.</p>
            {([
              ['esContribuyenteEspecial', '¿Es contribuyente especial?'],
              ['esAgenteRetencion', '¿Es agente de retención?'],
              ['esSectorPublico', '¿Pertenece al sector público?'],
              ['domicilioGalapagos', '¿Tiene domicilio tributario en Galápagos?']
            ] as const).map(([key, label]) => (
              <div key={key} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                <span style={{ color: '#e0e0e0', fontSize: 12 }}>{label}</span>
                <select style={selectStyle} value={form[key] === true ? 'si' : form[key] === false ? 'no' : 'pendiente'} onChange={ev => setForm(prev => ({ ...prev, [key]: ev.target.value === 'pendiente' ? null : ev.target.value === 'si' }))}>
                  <option value="pendiente">Sin confirmar</option><option value="si">Sí</option><option value="no">No</option>
                </select>
              </div>
            ))}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 12 }}>
              <div><label style={labelStyle}>Provincia</label><input style={inputStyle} value={form.provincia || ''} onChange={ev => set('provincia', ev.target.value)} placeholder="Provincia" /></div>
              <div><label style={labelStyle}>Cantón</label><input style={inputStyle} value={form.canton || ''} onChange={ev => set('canton', ev.target.value)} placeholder="Cantón" /></div>
            </div>
            <div style={{ marginTop: 10 }}>
              <label style={labelStyle}>Feriados locales oficiales (YYYY-MM-DD, separados por coma)</label>
              <input style={inputStyle} value={(form.feriadosLocales || []).join(', ')} onChange={ev => setForm(prev => ({ ...prev, feriadosLocales: ev.target.value.split(',').map(x => x.trim()).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x)) }))} placeholder="Ej.: fechas publicadas por la autoridad competente" />
              <p style={{ color: '#9ca3af', fontSize: 10, marginTop: 5 }}>Ingresa únicamente fechas locales confirmadas en una fuente oficial. Sin fechas registradas, el motor no presume feriados cantonales.</p>
              <label style={{ ...labelStyle, marginTop: 8 }}>Fuente oficial (URL, resolución o comunicado)</label>
              <input style={inputStyle} value={form.fuenteFeriadosLocales || ''} onChange={ev => set('fuenteFeriadosLocales', ev.target.value)} placeholder="Enlace o número de resolución" />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
            <button onClick={onClose} style={{ flex: 1, padding: '11px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.08)', background: 'transparent', color: '#9ca3af', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{e.cancelar}</button>
            <button
              onClick={() => {
                if (form.nombre && form.ruc) {
                  onSave({
                    ...form,
                    tipo: form.tipo as Empresa['tipo'],
                    regimen: form.regimen as Empresa['regimen'],
                    estado: empEdit ? empEdit.estado : (t.empresasExtra?.alDia || 'Al día'),
                    salud: empEdit ? empEdit.salud : 100,
                    pendientes: empEdit ? empEdit.pendientes : 0,
                    completados: empEdit ? empEdit.completados : 0,
                    ultimaActividad: empEdit ? empEdit.ultimaActividad : (t.empresasExtra?.recienRegistrado || 'Recién registrado'),
                    obligadoContabilidad: true,
                    telefono: empEdit ? empEdit.telefono : '',
                    fechaInicio: empEdit ? empEdit.fechaInicio : new Date().toISOString().split('T')[0],
                    email: form.email || ''
                  })
                  onClose()
                }
              }}
              style={{ flex: 2, padding: '11px', borderRadius: 8, border: 'none', background: 'linear-gradient(90deg, #00aaff, #0055ff)', color: '#000', fontSize: 13, fontWeight: 700, cursor: 'pointer', letterSpacing: '0.05em' }}>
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
  const { empresas, addEmpresa, updateEmpresa, removeEmpresa, toggleLock } = useEmpresas()
  const { config } = useConfig()
  const { currentUser } = useAuth()
  const isJefe = currentUser ? currentUser.role === 'jefe' : true // Default fallback for local user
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

  // ─── Subida de archivos y carpetas con IA ────────────────────
  const empresasUploadRef = useRef<HTMLInputElement>(null)
  const empresasFolderRef = useRef<HTMLInputElement>(null)
  const [empresasUploading, setEmpresasUploading] = useState(false)
  const [empresasUploadProgress, setEmpresasUploadProgress] = useState('')
  const [empresasUploadResult, setEmpresasUploadResult] = useState<{
    lista: { nombre: string; ruc: string; sector: string; ciudad: string; responsable: string }[];
    fileName: string;
  } | null>(null)
  const [empresasUploadError, setEmpresasUploadError] = useState<string | null>(null)

  const detectarSector = (txt: string): string => {
    const upper = txt.toUpperCase()
    if (/COMERCIO|FERRETERI|VENTA|TIENDA|MERCADO|DISTRIBUID/i.test(upper)) return 'Comercio'
    if (/MANUFACTUR|PRODUCCI|FÁBRICA|FABRIC|TEXTIL/i.test(upper)) return 'Manufactura'
    if (/CAMARONERA|AGRO|AGRIC|GANADERI|PESQU/i.test(upper)) return 'Agroindustria'
    if (/CONSTRUCCI|OBRA|INMOBIL|ARQUITECT/i.test(upper)) return 'Construcción'
    if (/RESTAURANT|COMIDA|GASTRO|HOTEL|ALIMENTOS/i.test(upper)) return 'Gastronomía'
    if (/SALUD|CLÍNICA|MEDIC|FARMACIA|DENTAL/i.test(upper)) return 'Salud'
    if (/EDUCACI|COLEGIO|INSTITUTO|ACADEMIA|UNIVERS/i.test(upper)) return 'Educación'
    if (/LOGISTIC|TRANSPORTE|CARGA|ENVIO/i.test(upper)) return 'Transporte'
    return 'Servicios'
  }

  const handleEmpresasFiles = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return
    setEmpresasUploading(true)
    setEmpresasUploadResult(null)
    setEmpresasUploadError(null)
    setEmpresasUploadProgress('Iniciando análisis con IA...')

    try {
      const { extraerTexto } = await import('./localAnalyzer')
      const empresasEncontradas: { nombre: string; ruc: string; sector: string; ciudad: string; responsable: string }[] = []
      const rucsVistos = new Set<string>()

      for (let fIdx = 0; fIdx < files.length; fIdx++) {
        const file = files[fIdx]
        setEmpresasUploadProgress(`Analizando archivo ${fIdx + 1} de ${files.length}: «${file.name}»...`)
        const texto = await extraerTexto(file)
        const lineas = texto.split('\n').map(l => l.trim()).filter(l => l.length > 3)

        // 1. Intentar detectar múltiples filas (por ejemplo en un Excel o CSV con varias empresas)
        let multiRowMatches = 0
        for (const linea of lineas) {
          const rMatch = linea.match(/\b(\d{10}|\d{13})\b/)
          if (rMatch) {
            const ruc = normalizarIdentificadorFiscalDetectado(rMatch[1])
            if (ruc && !rucsVistos.has(ruc)) {
              const partes = linea.split(/[,;\t|]/).map(p => p.trim()).filter(p => p.length > 0)
              let nombre = ''
              let ciudad = 'Quito'
              let responsable = ''
              if (partes.length > 1) {
                nombre = partes.find(p => p !== ruc && !/^\d+$/.test(p) && p.length > 3) || ''
              }
              if (!nombre) {
                nombre = linea.replace(ruc, '').replace(/[,;\t|]/g, ' ').replace(/\s+/g, ' ').trim()
              }
              if (nombre.length > 3 && !/^\d+$/.test(nombre)) {
                rucsVistos.add(ruc)
                empresasEncontradas.push({
                  nombre: nombre.substring(0, 70),
                  ruc,
                  sector: detectarSector(linea),
                  ciudad,
                  responsable
                })
                multiRowMatches++
              }
            }
          }
        }

        // 2. Si no se detectaron filas tabulares, extraer como documento único (PDF/Word/etc.)
        if (multiRowMatches === 0) {
          const rucMatch = texto.match(/\b(\d{10}|\d{13})\b/)
          const ruc = rucMatch ? normalizarIdentificadorFiscalDetectado(rucMatch[1]) : null
          const lineasValidas = lineas.filter(l => l.length > 5 && !/^\d+$/.test(l))
          const nombre = lineasValidas[0] || file.name.replace(/\.[^.]+$/, '')
          // No crear empresas con un RUC ficticio cuando el documento no permite identificarla.
          if (ruc && nombre && nombre.length > 3 && !rucsVistos.has(ruc)) {
            rucsVistos.add(ruc)
            empresasEncontradas.push({
                nombre: nombre.substring(0, 70),
                ruc,
                sector: detectarSector(texto),
                ciudad: 'Quito',
                responsable: ''
              })
            }
          }
        }

      if (empresasEncontradas.length === 0) {
        setEmpresasUploadError('No se detectaron empresas con un identificador fiscal numérico de 10 o 13 dígitos y un nombre reconocible. No se crearán RUC ficticios.')
      } else {
        const displayFileName = files.length === 1 ? files[0].name : `${files.length} archivos analizados`
        setEmpresasUploadResult({
          lista: empresasEncontradas,
          fileName: displayFileName
        })
      }
    } catch (e: any) {
      setEmpresasUploadError(`Error en el análisis de archivos: ${e.message || e}`)
    } finally {
      setEmpresasUploading(false)
      setEmpresasUploadProgress('')
      if (empresasUploadRef.current) empresasUploadRef.current.value = ''
      if (empresasFolderRef.current) empresasFolderRef.current.value = ''
    }
  }

  const handleImportarTodasEmpresas = async () => {
    if (!empresasUploadResult || empresasUploadResult.lista.length === 0) return
    for (const item of empresasUploadResult.lista) {
      const nueva: Empresa = {
        id: Date.now() + Math.floor(Math.random() * 100000),
        nombre: item.nombre,
        ruc: item.ruc,
        sector: item.sector,
        tipo: 'S.A.',
        regimen: 'Régimen General',
        categoriaNegocio: 'Sociedad',
        responsable: item.responsable || '',
        email: '',
        telefono: '',
        ciudad: item.ciudad || 'Quito',
        estado: 'Al día',
        salud: 100,
        pendientes: 0,
        completados: 0,
        ultimaActividad: 'Recién registrado',
        obligadoContabilidad: true,
        fechaInicio: new Date().toISOString().split('T')[0]
      }
      await addEmpresa(nueva)
    }
    setEmpresasUploadResult(null)
  }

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

  const handleDelete = async (id: number) => {
    try {
      await removeEmpresa(id)
      setSelected(null)
    } catch (error: any) {
      alert(error?.message || 'No se pudo eliminar la empresa.')
    }
  }

  const estados = ['Todos', 'Al día', 'Pendiente', 'Urgente']
  
  const getTradEstado = (st: string) => {
    switch (st) {
      case 'Al día': return eTrans.estadosData.alDia
      case 'Pendiente': return eTrans.estadosData.pendiente
      case 'Urgente': return eTrans.estadosData.urgente
      case 'Recién registrado': return eTrans.estadosData.recienRegistrado
      case 'Ahora': return eTrans.estadosData.ahora
      case 'Todos': return t.empresasExtra?.todos || t.common?.todos || 'Todos'
      default: return st
    }
  }

  // Render header con sort
  const SortHeader = ({ label, sortKey, align = 'left' }: { label: string, sortKey: keyof Empresa, align?: 'left' | 'center' | 'right' }) => (
    <div onClick={() => handleSort(sortKey)} style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', justifyContent: align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start', userSelect: 'none' }}>
      <span>{label}</span>
      {sortConfig?.key === sortKey ? (
        sortConfig.direction === 'asc' ? <ArrowUp size={12} style={{ color: '#00aaff' }} /> : <ArrowDown size={12} style={{ color: '#00aaff' }} />
      ) : (
        <ArrowUpDown size={12} style={{ color: '#4b5563', opacity: 0.5 }} />
      )}
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <style>{`
        .empresa-row { transition: background 0.12s; }
        .empresa-row:hover { background-color: rgba(0,170,255,0.025); }
        .empresa-row .estado-view { display: flex; align-items: center; gap: 8px; opacity: 1; pointer-events: auto; transition: opacity 0.15s ease; position: absolute; right: 0; }
        .empresa-row:hover .estado-view { opacity: 0; pointer-events: none; }
        .empresa-row .botones-view { display: flex; gap: 6px; opacity: 0; pointer-events: none; transition: opacity 0.15s ease; position: absolute; right: 0; }
        .empresa-row:hover .botones-view { opacity: 1; pointer-events: auto; }
      `}</style>
      {/* Encabezado + acciones */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {/* Búsqueda */}
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(0,170,255,0.15)', borderRadius: 8, padding: '9px 14px' }}>
            <Search size={18} color="#6b7280" />
            <input type="text" placeholder={eTrans.buscar} value={busqueda} onChange={e => setBusqueda(e.target.value)} style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: 13, outline: 'none', width: 220, marginLeft: 10 }} />
          </div>
          {/* Filtros de estado */}
          <div style={{ display: 'flex', gap: 5 }}>
            {estados.map(est => {
              const s = est === 'Todos' ? { color: '#00aaff' } : { color: ESTADO_COLOR[est]?.color ?? '#9ca3af' }
              return (
                <button key={est} onClick={() => setFiltroEstado(est)} style={{ fontSize: 11, fontWeight: 700, padding: '6px 12px', borderRadius: 6, border: `1px solid ${filtroEstado === est ? s.color : 'rgba(255,255,255,0.07)'}`, background: filtroEstado === est ? `${s.color}15` : 'rgba(26,29,45,0.9)', color: filtroEstado === est ? s.color : '#6b7280', cursor: 'pointer', transition: 'all 0.12s' }}>
                  {getTradEstado(est)}
                </button>
              )
            })}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {/* Subir Archivo IA */}
          <input
            ref={empresasUploadRef}
            type="file"
            multiple
            accept=".pdf,.xlsx,.xls,.csv,.docx,.doc"
            style={{ display: 'none' }}
            onChange={e => { if (e.target.files) handleEmpresasFiles(e.target.files) }}
          />
          {/* Subir Carpeta IA */}
          <input
            ref={empresasFolderRef}
            type="file"
            // @ts-ignore
            webkitdirectory=""
            // @ts-ignore
            directory=""
            style={{ display: 'none' }}
            onChange={e => { if (e.target.files) handleEmpresasFiles(e.target.files) }}
          />
          <button
            onClick={() => empresasUploadRef.current?.click()}
            disabled={empresasUploading}
            style={{ display: 'flex', alignItems: 'center', gap: 8, background: empresasUploading ? 'rgba(139,92,246,0.15)' : 'rgba(139,92,246,0.1)', border: '1px solid rgba(139,92,246,0.35)', color: '#a78bfa', fontWeight: 700, fontSize: 13, padding: '10px 18px', borderRadius: 9, cursor: empresasUploading ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap' }}
          >
            {empresasUploading
              ? <><motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: 'linear' }} style={{ display: 'inline-flex' }}><Sparkles size={15} /></motion.div> {empresasUploadProgress || 'Analizando...'}</>
              : <><Upload size={15} /> Subir Archivo IA</>}
          </button>
          <button
            onClick={() => empresasFolderRef.current?.click()}
            disabled={empresasUploading}
            style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(0,170,255,0.08)', border: '1px solid rgba(0,170,255,0.25)', color: '#00aaff', fontWeight: 700, fontSize: 13, padding: '10px 16px', borderRadius: 9, cursor: empresasUploading ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap' }}
            title="Analizar una carpeta entera con documentos de empresas"
          >
            <FolderUp size={15} /> Subir Carpeta IA
          </button>
          <button onClick={() => setShowNueva(true)} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'linear-gradient(90deg, #00aaff, #0055ff)', border: 'none', color: '#000', fontWeight: 700, fontSize: 13, padding: '10px 20px', borderRadius: 9, cursor: 'pointer', letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
            <Plus size={15} /> {eTrans.nueva}
          </button>
        </div>
      </div>

      {/* Panel resultado de importación IA */}
      {empresasUploadError && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
          style={{ background: 'rgba(255,0,60,0.08)', border: '1px solid rgba(255,0,60,0.3)', borderRadius: 10, padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <span style={{ color: '#ff4d4f', fontSize: 13 }}>{empresasUploadError}</span>
          <button onClick={() => setEmpresasUploadError(null)} style={{ background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer' }}><X size={14} /></button>
        </motion.div>
      )}
      {empresasUploadResult && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
          style={{ background: 'rgba(139,92,246,0.06)', border: '1px solid rgba(139,92,246,0.25)', borderRadius: 12, padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Sparkles size={16} style={{ color: '#a78bfa' }} />
              <span style={{ color: '#a78bfa', fontWeight: 800, fontSize: 14 }}>
                ✨ Se detectaron {empresasUploadResult.lista.length} empresa(s) con IA en «{empresasUploadResult.fileName}»
              </span>
            </div>
            <button onClick={() => setEmpresasUploadResult(null)} style={{ background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer' }}><X size={16} /></button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 220, overflowY: 'auto', marginBottom: 14 }}>
            {empresasUploadResult.lista.map((item, idx) => (
              <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(0,0,0,0.2)', borderRadius: 8, padding: '10px 14px' }}>
                <div>
                  <div style={{ color: '#fff', fontWeight: 700, fontSize: 13 }}>{item.nombre}</div>
                  <div style={{ color: '#9ca3af', fontSize: 11 }}>{activeModule.getIdentificadorFiscalNombre()}: {item.ruc} · {item.sector} · {item.ciudad}</div>
                </div>
                <Badge color="#22c55e">Listo</Badge>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={handleImportarTodasEmpresas}
              style={{ flex: 1, padding: '11px', background: 'linear-gradient(90deg, #a78bfa, #0055ff)', border: 'none', borderRadius: 8, color: '#fff', fontWeight: 800, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <Check size={16} /> Registrar {empresasUploadResult.lista.length} empresa(s) en Tecont
            </button>
            <button onClick={() => setEmpresasUploadResult(null)}
              style={{ padding: '11px 18px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#9ca3af', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>
              Cancelar
            </button>
          </div>
        </motion.div>
      )}

      {/* Contador */}
      <div style={{ color: '#6b7280', fontSize: 12 }}>
        {t.common.de.replace('de', 'Mostrando')} <strong style={{ color: '#e0e0e0' }}>{sorted.length}</strong> {t.common.de} {empresas.length}
      </div>

      {/* Tabla de empresas */}
      <div style={{ background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(0,170,255,0.1)', borderRadius: 12, overflow: 'hidden' }}>
        {/* Encabezado tabla */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.8fr 1fr 0.8fr 140px 80px 80px 140px', gap: 12, padding: '12px 20px', borderBottom: '1px solid rgba(255,255,255,0.05)', fontSize: 10, color: '#9ca3af', letterSpacing: '0.15em', textTransform: 'uppercase', fontWeight: 700 }}>
          <SortHeader label="Empresa" sortKey="nombre" />
          <SortHeader label={eTrans.representante} sortKey="responsable" />
          <SortHeader label={eTrans.ciudad} sortKey="ciudad" />
          <SortHeader label={eTrans.salud} sortKey="salud" />
          <SortHeader label={eTrans.pendCorto} sortKey="pendientes" align="center" />
          <SortHeader label={eTrans.okCorto} sortKey="completados" align="center" />
          <div style={{ textAlign: 'right' }}>{eTrans.estadoAccion || t.empresasExtra?.estadoAccion || 'Estado / Acción'}</div>
        </div>

        {/* Filas */}
        {sorted.length === 0 ? (
          <div style={{ padding: 48, textAlign: 'center' }}>
            <div style={{ width: 56, height: 56, borderRadius: 16, background: 'rgba(0,170,255,0.08)', border: '1px solid rgba(0,170,255,0.2)', margin: '0 auto 16px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#00aaff' }}>
              <Building2 size={28} />
            </div>
            <div style={{ fontSize: 16, color: '#fff', fontWeight: 700, marginBottom: 6 }}>{eTrans.sinEmpresas}</div>
            <p style={{ color: '#6b7280', fontSize: 13, maxWidth: 440, margin: '0 auto 20px' }}>
              Puedes registrar tu primera empresa manualmente o subir un archivo (Excel, PDF, Word) con IA para auto-rellenar.
            </p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
              <button
                onClick={() => setShowNueva(true)}
                style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'linear-gradient(90deg, #00aaff, #0055ff)', border: 'none', borderRadius: 8, padding: '10px 20px', color: '#000', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
              >
                <Plus size={15} /> {eTrans.nueva}
              </button>
              <button
                onClick={() => empresasUploadRef.current?.click()}
                style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(139,92,246,0.12)', border: '1px solid rgba(139,92,246,0.35)', borderRadius: 8, padding: '10px 18px', color: '#a78bfa', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
              >
                <Sparkles size={15} /> Subir Archivo IA
              </button>
            </div>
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
                  <div style={{ color: '#fff', fontWeight: 700, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 6 }}>
                    {e.nombre}
                    {e.is_locked === 1 && <LockIcon size={12} color="#ff003c" />}
                  </div>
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
                    <button onClick={() => onNavigate('conciliacion')} title={t.empresasExtra?.irConciliacion || "Ir a Conciliación"} style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(0,170,255,0.1)', border: '1px solid rgba(0,170,255,0.3)', color: '#00aaff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'background 0.1s' }} onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,170,255,0.2)'} onMouseLeave={e => e.currentTarget.style.background = 'rgba(0,170,255,0.1)'}>
                      <BarChart3 size={16} />
                    </button>
                  )}
                  {onNavigate && (
                    <button onClick={() => onNavigate('documentos')} title="Ir a Archivos" style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(0,85,255,0.1)', border: '1px solid rgba(0,85,255,0.3)', color: '#0055ff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'background 0.1s' }} onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,85,255,0.2)'} onMouseLeave={e => e.currentTarget.style.background = 'rgba(0,85,255,0.1)'}>
                      <FileText size={16} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <CatastroSRIImport />

      {/* Modal ficha */}
      {selected && <FichaEmpresa empresa={selected} idFiscal={idFiscal} onClose={() => setSelected(null)} onEdit={() => { setEditando(selected); setSelected(null) }} onDelete={() => handleDelete(selected.id)} onToggleLock={() => { toggleLock(selected.id); setSelected({...selected, is_locked: selected.is_locked === 1 ? 0 : 1}) }} />}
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
