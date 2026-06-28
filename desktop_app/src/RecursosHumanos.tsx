import { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Users, Calendar as CalendarIcon,
  FileText, Search, Plus,
  CheckCircle2, XCircle, ChevronRight, Check, X,
  Edit3, Trash2, UserCheck, UserX, Eye,
  Phone, Mail, MapPin, Briefcase, DollarSign, Upload
} from 'lucide-react'
import { useAuth } from './context/AuthContext'
import { useConfig } from './context/ConfigContext'
import { useT } from './context/i18nContext'

// ─── Types ─────────────────────────────────────────────────────────────────────
type RRHHTab = 'empleados' | 'vacaciones' | 'referencias'

interface Empleado {
  id: number; nombre: string; rol: string; departamento: string
  salario: string; estado: 'Activo' | 'Inactivo' | 'Postulante' | 'Entrevista' | 'Prueba'; avatar: string
  email?: string; telefono?: string; ciudad?: string
  contratoNombre?: string
}

interface Vacacion {
  id: number; empleado: string; fechas: string; dias: number; estado: string
}

interface Referencia {
  id: number; empleado: string; doc: string; estado: string; fecha: string; archNombre?: string
}

// ─── Data ─────────────────────────────────────────────────────────────────────
const EMPLEADOS_INIT: Empleado[] = [
  { id: 1, nombre: 'María Rodríguez', rol: 'Asistente Contable',  departamento: 'Contabilidad', salario: '$850',   estado: 'Activo',   avatar: 'MR', email: 'maria@makipartner.com', telefono: '099 111 2233', ciudad: 'Quito' },
  { id: 2, nombre: 'Carlos Mendoza',  rol: 'Analista Financiero', departamento: 'Finanzas',      salario: '$1,200', estado: 'Activo',   avatar: 'CM', email: 'carlos@makipartner.com', telefono: '099 444 5566', ciudad: 'Quito' },
  { id: 3, nombre: 'Ana Torres',      rol: 'Auxiliar Contable',   departamento: 'Contabilidad',  salario: '$600',   estado: 'Inactivo', avatar: 'AT', email: 'ana@makipartner.com', telefono: '098 777 8899', ciudad: 'Guayaquil' },
  { id: 4, nombre: 'Luis Paredes',    rol: 'Revisor Fiscal',      departamento: 'Auditoría',     salario: '$1,500', estado: 'Activo',   avatar: 'LP', email: 'luis@makipartner.com', telefono: '097 321 6547', ciudad: 'Cuenca' },
  { id: 5, nombre: 'Jorge Silva',     rol: 'Contador Jr.',        departamento: 'Reclutamiento', salario: 'Por definir', estado: 'Postulante', avatar: 'JS', email: 'jsilva@mail.com' },
  { id: 6, nombre: 'Laura Vega',      rol: 'Auditor Sr.',         departamento: 'Reclutamiento', salario: 'Por definir', estado: 'Postulante', avatar: 'LV', email: 'lvega@mail.com' },
  { id: 7, nombre: 'Pedro Gomez',     rol: 'Asist. Administrativo', departamento: 'Reclutamiento', salario: 'Por definir', estado: 'Entrevista', avatar: 'PG', email: 'pgomez@mail.com' },
  { id: 8, nombre: 'Sofia Castro',    rol: 'Analista Tributario', departamento: 'Reclutamiento', salario: 'Por definir', estado: 'Prueba', avatar: 'SC', email: 'scastro@mail.com' },
]



const ESTADO_COLORS: Record<string, { bg: string, text: string, avatarBg: string, avatarText: string }> = {
  Activo: { bg: 'rgba(34,197,94,0.1)', text: '#22c55e', avatarBg: 'rgba(0,229,255,0.12)', avatarText: '#00e5ff' },
  Inactivo: { bg: 'rgba(239,68,68,0.1)', text: '#ef4444', avatarBg: 'rgba(255,255,255,0.06)', avatarText: '#6b7280' },
  Postulante: { bg: 'rgba(107,114,128,0.15)', text: '#9ca3af', avatarBg: 'rgba(255,255,255,0.06)', avatarText: '#9ca3af' },
  Entrevista: { bg: 'rgba(0,229,255,0.1)', text: '#00e5ff', avatarBg: 'rgba(0,229,255,0.12)', avatarText: '#00e5ff' },
  Prueba: { bg: 'rgba(245,158,11,0.1)', text: '#f59e0b', avatarBg: 'rgba(245,158,11,0.15)', avatarText: '#f59e0b' }
}



// ─── Helpers ──────────────────────────────────────────────────────────────────
const IS = { padding: '9px 12px', background: '#111320', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, color: '#fff', fontSize: 13, outline: 'none', width: '100%', boxSizing: 'border-box' as const }
const LS = { display: 'block' as const, color: '#9ca3af', fontSize: 11, marginBottom: 5 }

// ─── Dropdown Menu (acciones de fila) ─────────────────────────────────────────
function ActionMenu({ onView, onEdit, onToggle, onDelete, estado }: { onView: () => void; onEdit: () => void; onToggle: () => void; onDelete: () => void; estado: string }) {
  const t = useT()
  const r = t.rrhh
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h) }, [])
  const Item = ({ icon, label, color = '#e0e0e0', onClick }: any) => (
    <button onClick={() => { onClick(); setOpen(false) }} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 14px', width: '100%', background: 'transparent', border: 'none', color, fontSize: 13, cursor: 'pointer', textAlign: 'left' }}
      onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.05)'}
      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>{icon}{label}</button>
  )
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button onClick={() => setOpen(o => !o)} style={{ background: open ? 'rgba(255,255,255,0.08)' : 'transparent', border: `1px solid ${open ? 'rgba(255,255,255,0.15)' : 'transparent'}`, color: '#9ca3af', borderRadius: 6, padding: '5px 8px', cursor: 'pointer', fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }}>
        <span>··· {r.acciones}</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
            style={{ position: 'absolute', right: 0, top: '110%', background: '#1e2235', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, overflow: 'hidden', zIndex: 100, minWidth: 180, boxShadow: '0 10px 30px rgba(0,0,0,0.5)' }}>
            <Item icon={<Eye size={14} />} label={r.verPerfil} onClick={onView} />
            <Item icon={<Edit3 size={14} />} label={t.common.editar} onClick={onEdit} />
            <Item icon={estado === 'Activo' ? <UserX size={14} /> : <UserCheck size={14} />} label={estado === 'Activo' ? r.desactivar : r.activar} color={estado === 'Activo' ? '#f59e0b' : '#22c55e'} onClick={onToggle} />
            <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', margin: '4px 0' }} />
            <Item icon={<Trash2 size={14} />} label={t.common.eliminar} color="#ff003c" onClick={onDelete} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ─── Modal Perfil Empleado ─────────────────────────────────────────────────────
function ModalPerfil({ emp, onClose, onEdit }: { emp: Empleado; onClose: () => void; onEdit: () => void }) {
  const t = useT()
  const r = t.rrhh
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(5px)' }}>
      <motion.div initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.96, opacity: 0 }}
        style={{ background: '#1a1d2d', border: '1px solid rgba(0,229,255,0.2)', borderRadius: 16, width: 480, overflow: 'hidden', boxShadow: '0 40px 80px rgba(0,0,0,0.6)' }}>
        {/* Banner */}
        <div style={{ height: 80, background: 'linear-gradient(135deg, rgba(0,229,255,0.15), rgba(138,43,226,0.25))', position: 'relative' }}>
          <button onClick={onClose} style={{ position: 'absolute', top: 12, right: 12, background: 'rgba(0,0,0,0.3)', border: 'none', color: '#fff', borderRadius: '50%', width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><X size={15} /></button>
        </div>
        <div style={{ padding: '0 28px 28px', marginTop: -32, position: 'relative' }}>
          <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'rgba(0,229,255,0.15)', border: '3px solid #1a1d2d', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 800, color: '#00e5ff', marginBottom: 12 }}>{emp.avatar}</div>
          <h2 style={{ color: '#fff', fontSize: 20, fontWeight: 800, marginBottom: 4 }}>{emp.nombre}</h2>
          <p style={{ color: '#00e5ff', fontSize: 13, marginBottom: 20 }}><span>{emp.rol}</span> · <span>{emp.departamento}</span></p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 20 }}>
            {[
              { icon: <Mail size={13} />, label: r.email, val: emp.email || '—' },
              { icon: <Phone size={13} />, label: r.telefono, val: emp.telefono || '—' },
              { icon: <MapPin size={13} />, label: r.ciudad, val: emp.ciudad || '—' },
              { icon: <DollarSign size={13} />, label: r.salario, val: emp.salario },
              { icon: <Briefcase size={13} />, label: r.contrato, val: emp.contratoNombre || r.sinArchivo },
              { icon: <UserCheck size={13} />, label: r.estado, val: emp.estado },
            ].map((f, i) => (
              <div key={i}>
                <div style={{ color: '#6b7280', fontSize: 11, display: 'flex', alignItems: 'center', gap: 5, marginBottom: 3 }}>{f.icon} {f.label}</div>
                <div style={{ color: f.label === r.estado ? (ESTADO_COLORS[emp.estado]?.text || '#f59e0b') : '#e0e0e0', fontSize: 13, fontWeight: 500 }}><span>{f.val}</span></div>
              </div>
            ))}
          </div>
          <button onClick={onEdit} style={{ width: '100%', padding: '11px', background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', color: '#000', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
            <Edit3 size={14} style={{ display: 'inline', marginRight: 6 }} />{r.editarEmpleado}
          </button>
        </div>
      </motion.div>
    </div>
  )
}

// ─── Modal Editar Empleado ─────────────────────────────────────────────────────
function ModalEditarEmpleado({ emp, onSave, onClose }: { emp: Empleado; onSave: (e: Empleado) => void; onClose: () => void }) {
  const t = useT()
  const r = t.rrhh
  const [form, setForm] = useState({ ...emp })
  const set = (k: keyof Empleado, v: any) => setForm(f => ({ ...f, [k]: v }))
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(5px)' }}>
      <motion.div initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.96, opacity: 0 }}
        style={{ background: '#1a1d2d', border: '1px solid rgba(0,229,255,0.2)', borderRadius: 14, width: 480, maxHeight: '88vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 30px 60px rgba(0,0,0,0.6)' }}>
        <div style={{ padding: '18px 24px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ color: '#fff', fontWeight: 700, fontSize: 15 }}>{t.common.editar} — {emp.nombre}</h3>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#9ca3af', cursor: 'pointer' }}><X size={18} /></button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div><label style={LS}>{r.nombre}</label><input style={IS} value={form.nombre} onChange={e => set('nombre', e.target.value)} /></div>
            <div><label style={LS}>{r.rol}</label><input style={IS} value={form.rol} onChange={e => set('rol', e.target.value)} /></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div><label style={LS}>{r.departamento}</label><input style={IS} value={form.departamento} onChange={e => set('departamento', e.target.value)} /></div>
            <div><label style={LS}>{r.salario}</label><input style={IS} value={form.salario} onChange={e => set('salario', e.target.value)} /></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div><label style={LS}>{r.email}</label><input style={IS} value={form.email || ''} onChange={e => set('email', e.target.value)} /></div>
            <div><label style={LS}>{r.telefono}</label><input style={IS} value={form.telefono || ''} onChange={e => set('telefono', e.target.value)} /></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div><label style={LS}>{r.ciudad}</label><input style={IS} value={form.ciudad || ''} onChange={e => set('ciudad', e.target.value)} /></div>
            <div>
              <label style={LS}>{r.estado}</label>
              <select style={{ ...IS, cursor: 'pointer' }} value={form.estado} onChange={e => set('estado', e.target.value as any)}>
                <option value="Activo">{r.activo}</option>
                <option value="Inactivo">{r.inactivo}</option>
                <option value="Postulante">{r.postulante}</option>
                <option value="Entrevista">{r.entrevista}</option>
                <option value="Prueba">{r.prueba}</option>
              </select>
            </div>
          </div>
          <div>
            <label style={LS}>{r.contrato}</label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: 'rgba(0,229,255,0.04)', border: '1px dashed rgba(0,229,255,0.25)', borderRadius: 7, cursor: 'pointer', color: '#9ca3af', fontSize: 12 }}>
              <Upload size={15} style={{ color: '#00e5ff' }} />
              <span>{form.contratoNombre || r.seleccionarArchivo}</span>
              <input type="file" accept=".pdf,.doc,.docx" style={{ display: 'none' }} onChange={e => { if (e.target.files?.[0]) set('contratoNombre', e.target.files[0].name) }} />
            </label>
          </div>
          <button onClick={() => onSave(form)} style={{ width: '100%', padding: '12px', background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', color: '#000', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', marginTop: 4 }}>
            <Check size={15} style={{ display: 'inline', marginRight: 6 }} />{r.guardar}
          </button>
        </div>
      </motion.div>
    </div>
  )
}

// ─── Modal Nuevo Registro ──────────────────────────────────────────────────────
function ModalNuevo({ tab, empleadosNombres, onSave, onClose }: { tab: RRHHTab; empleadosNombres: string[]; onSave: (data: any) => void; onClose: () => void }) {
  const t = useT()
  const r = t.rrhh
  const [form, setForm] = useState<any>({ estado: 'Faltante', fase: 'postulantes', estado_emp: 'Activo' })
  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }))
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(5px)' }}>
      <motion.div initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.96, opacity: 0 }}
        style={{ background: '#1a1d2d', border: '1px solid rgba(0,229,255,0.2)', borderRadius: 14, width: 460, maxHeight: '88vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 30px 60px rgba(0,0,0,0.6)' }}>
        <div style={{ padding: '18px 24px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ color: '#fff', fontWeight: 700, fontSize: 15 }}>
            <span>+ {r.nuevo} {tab === 'empleados' ? r.tabEmpleados : tab === 'vacaciones' ? r.tabVacaciones : r.tabReferencias}</span>
          </h3>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#9ca3af', cursor: 'pointer' }}><X size={18} /></button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {tab === 'empleados' && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div><label style={LS}>{r.nombre} *</label><input style={IS} placeholder="Juan Pérez" onChange={e => set('nombre', e.target.value)} /></div>
                <div><label style={LS}>{r.rol} *</label><input style={IS} placeholder="Contador Jr." onChange={e => set('rol', e.target.value)} /></div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div><label style={LS}>{r.departamento}</label><input style={IS} placeholder="Contabilidad" onChange={e => set('departamento', e.target.value)} /></div>
                <div><label style={LS}>{r.salario}</label><input style={IS} placeholder="$800" onChange={e => set('salario', e.target.value)} /></div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div><label style={LS}>{r.email}</label><input style={IS} type="email" onChange={e => set('email', e.target.value)} /></div>
                <div><label style={LS}>{r.telefono}</label><input style={IS} onChange={e => set('telefono', e.target.value)} /></div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={LS}>{r.estadoInicial}</label>
                  <select style={{ ...IS, cursor: 'pointer' }} onChange={e => set('estado', e.target.value)}>
                    <option value="Activo">{r.activo}</option>
                    <option value="Inactivo">{r.inactivo}</option>
                    <option value="Postulante">{r.postulante}</option>
                    <option value="Entrevista">{r.entrevista}</option>
                    <option value="Prueba">{r.prueba}</option>
                  </select>
                </div>
                <div>
                  <label style={LS}>{r.contrato}</label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: 'rgba(0,229,255,0.04)', border: '1px dashed rgba(0,229,255,0.25)', borderRadius: 7, cursor: 'pointer', color: '#9ca3af', fontSize: 12 }}>
                    <Upload size={15} style={{ color: '#00e5ff' }} /><span>{form.contratoNombre ? form.contratoNombre.substring(0,10)+'...' : r.seleccionarArchivo}</span>
                    <input type="file" accept=".pdf,.doc,.docx" style={{ display: 'none' }} onChange={e => { if (e.target.files?.[0]) set('contratoNombre', e.target.files[0].name) }} />
                  </label>
                </div>
              </div>

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: 8, cursor: 'pointer', color: '#fff', fontSize: 13, marginTop: 4 }}>
                  <input type="checkbox" checked={form.crearAcceso || false} onChange={e => set('crearAcceso', e.target.checked)} style={{ cursor: 'pointer' }} />
                  <span>{r.acceso}</span>
                </label>
              </div>

              {form.crearAcceso && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, padding: 14, background: 'rgba(0,229,255,0.05)', border: '1px dashed rgba(0,229,255,0.2)', borderRadius: 8 }}>
                  <div>
                    <label style={{ ...LS, color: '#00e5ff' }}>{r.rolPermisos}</label>
                    <select style={{ ...IS, cursor: 'pointer', background: '#111320' }} value={form.roleAcceso || 'empleado_inventario'} onChange={e => set('roleAcceso', e.target.value)}>
                      <option value="empleado_full">{r.rolAsistente || 'Asistente Completo'}</option>
                      <option value="empleado_inventario">{r.rolInventario || 'Inventario'}</option>
                      <option value="empleado_rrhh">{r.rolRRHH || 'Rec. Humanos'}</option>
                      <option value="empleado_finanzas">{r.rolConciliador || 'Conciliador (Finanzas)'}</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ ...LS, color: '#00e5ff' }}>{r.pin}</label>
                    <input style={{ ...IS, background: 'rgba(0,0,0,0.4)', letterSpacing: 2 }} type="password" maxLength={6} placeholder="Ej. 1234" value={form.pinAcceso || ''} onChange={e => set('pinAcceso', e.target.value)} />
                  </div>
                </div>
              )}
            </>
          )}

          {tab === 'vacaciones' && (
            <>
              <div>
                <label style={LS}>{r.empleado} *</label>
                <select style={{ ...IS, cursor: 'pointer' }} onChange={e => set('empleado', e.target.value)}>
                  <option value="">— Seleccionar —</option>
                  {empleadosNombres.map(n => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
              <div><label style={LS}>{r.rangofechas}</label><input style={IS} placeholder="Ej. 15 Sep - 25 Sep 2026" onChange={e => set('fechas', e.target.value)} /></div>
              <div><label style={LS}>{r.totalDias}</label><input type="number" style={IS} min={1} defaultValue={1} onChange={e => set('dias', parseInt(e.target.value) || 1)} /></div>
            </>
          )}

          {tab === 'referencias' && (
            <>
              <div>
                <label style={LS}>{r.empleado} *</label>
                <select style={{ ...IS, cursor: 'pointer' }} onChange={e => set('empleado', e.target.value)}>
                  <option value="">— Seleccionar —</option>
                  {empleadosNombres.map(n => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
              <div><label style={LS}>{r.tipoDoc} *</label><input style={IS} placeholder="Ej. Antecedentes Penales, Título..." onChange={e => set('doc', e.target.value)} /></div>
              <div>
                <label style={LS}>{r.estadoDoc}</label>
                <select style={{ ...IS, cursor: 'pointer' }} onChange={e => set('estado', e.target.value)}>
                  <option value="Faltante">{r.faltante}</option><option value="Verificado">{r.verificado}</option>
                </select>
              </div>
              <div>
                <label style={LS}>{r.subirDocumento}</label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: 'rgba(0,229,255,0.04)', border: '1px dashed rgba(0,229,255,0.25)', borderRadius: 7, cursor: 'pointer', color: '#9ca3af', fontSize: 12 }}>
                  <Upload size={15} style={{ color: '#00e5ff' }} /><span>{form.archNombre || r.seleccionarArchivo}</span>
                  <input type="file" accept=".pdf,image/*" style={{ display: 'none' }} onChange={e => { if (e.target.files?.[0]) set('archNombre', e.target.files[0].name) }} />
                </label>
              </div>
            </>
          )}

          <button onClick={() => onSave(form)} style={{ width: '100%', padding: '12px', background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', color: '#000', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', marginTop: 4 }}>
            <span>{r.guardarRegistro}</span>
          </button>
        </div>
      </motion.div>
    </div>
  )
}

// ─── TabButton ─────────────────────────────────────────────────────────────────
function TabButton({ active, icon, label, onClick }: any) {
  return (
    <button onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px', width: '100%', border: 'none', background: active ? 'rgba(0,229,255,0.1)' : 'transparent', color: active ? '#00e5ff' : '#9ca3af', fontWeight: active ? 700 : 500, borderRadius: 8, cursor: 'pointer', transition: 'all 0.2s', borderLeft: `3px solid ${active ? '#00e5ff' : 'transparent'}`, textAlign: 'left', fontSize: 13 }}>
      {icon}<span>{label}</span>
    </button>
  )
}

// ─── Componente Principal ──────────────────────────────────────────────────────
export default function RecursosHumanos() {
  const { config } = useConfig()
  const t = useT()
  const r = t.rrhh
  const currencySymbol = config.pais === 'peru' ? 'S/' : config.pais === 'colombia' ? 'COP$' : '$'

  const TABS = [
    { id: 'empleados',    label: r.tabEmpleados,     icon: <Users size={17} /> },
    { id: 'vacaciones',   label: r.tabVacaciones,    icon: <CalendarIcon size={17} /> },
    { id: 'referencias',  label: r.tabReferencias,   icon: <FileText size={17} /> },
  ] as const

  const [activeTab, setActiveTab] = useState<RRHHTab>('empleados')
  const [busqueda, setBusqueda] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [perfilEmp, setPerfilEmp] = useState<Empleado | null>(null)
  const [editEmp, setEditEmp] = useState<Empleado | null>(null)

  const { team, addTeamMember } = useAuth()
  const [empleados, setEmpleados] = useState<Empleado[]>(
    EMPLEADOS_INIT.map(emp => ({
      ...emp,
      salario: emp.salario.replace('$', currencySymbol)
    }))
  )

  // Sincronizar usuarios desde "Mi Equipo" hacia RR.HH.
  useEffect(() => {
    setEmpleados(prev => {
      let changed = false
      const copy = [...prev]
      team.forEach(u => {
        if (u.role !== 'jefe' && !copy.some(e => e.email?.toLowerCase() === u.email.toLowerCase())) {
          let newId = parseInt(u.id)
          if (isNaN(newId) || copy.some(e => e.id === newId)) {
            newId = Date.now() + Math.floor(Math.random() * 10000)
          }
          
          copy.push({
            id: newId,
            nombre: u.nombre,
            rol: u.role.replace('empleado_', '').replace('_', ' ').toUpperCase(),
            departamento: 'Por Asignar',
            salario: 'Por definir',
            estado: 'Activo',
            avatar: (u.nombre || 'NN').substring(0, 2).toUpperCase(),
            email: u.email
          })
          changed = true
        }
      })
      return changed ? copy : prev
    })
  }, [team])


  const [vacaciones, setVacaciones] = useState<Vacacion[]>([
    { id: 1, empleado: 'María Rodríguez', fechas: '15 Ago - 22 Ago 2026', dias: 7, estado: 'aprobado' },
    { id: 2, empleado: 'Luis Paredes',    fechas: '01 Sep - 15 Sep 2026', dias: 15, estado: 'pendiente' },
    { id: 3, empleado: 'Ana Torres',      fechas: '10 Jul - 12 Jul 2026', dias: 3,  estado: 'rechazado' },
  ])
  const [referencias, setReferencias] = useState<Referencia[]>([
    { id: 1, empleado: 'Luis Paredes',    doc: 'Antecedentes Penales',  estado: 'Verificado', fecha: '12 Ene 2026' },
    { id: 2, empleado: 'María Rodríguez', doc: 'Contactos de Emergencia', estado: 'Faltante', fecha: '-' },
    { id: 3, empleado: 'Carlos Mendoza',  doc: 'Título Universitario',  estado: 'Verificado', fecha: '05 Mar 2023' },
  ])

  // Handlers
  const handleSave = (data: any) => {
    if (activeTab === 'empleados') {
      const newId = Date.now()
      if (data.crearAcceso) {
        addTeamMember({
          id: String(newId),
          nombre: data.nombre || 'Nuevo',
          email: data.email || `user${newId}@despacho.com`,
          role: data.roleAcceso || 'empleado_inventario',
          pin: data.pinAcceso || '1234'
        })
      }
      setEmpleados(prev => [...prev, { id: newId, nombre: data.nombre || 'Nuevo', rol: data.rol || '-', departamento: data.departamento || '-', salario: (data.salario || '0').replace('$', currencySymbol), estado: data.estado || 'Activo', avatar: (data.nombre || 'NN').substring(0, 2).toUpperCase(), email: data.email || `user${newId}@despacho.com`, telefono: data.telefono, contratoNombre: data.contratoNombre }])
    } else if (activeTab === 'vacaciones') {
      setVacaciones(prev => [...prev, { id: Date.now(), empleado: data.empleado || '-', fechas: data.fechas || '-', dias: parseInt(data.dias) || 1, estado: 'pendiente' }])
    } else if (activeTab === 'referencias') {
      setReferencias(prev => [...prev, { id: Date.now(), empleado: data.empleado || '-', doc: data.doc || '-', estado: data.estado || 'Faltante', fecha: data.estado === 'Verificado' ? new Date().toLocaleDateString('es-EC') : '-', archNombre: data.archNombre }])
    }
    setShowModal(false)
  }

  const handleSaveEdit = (emp: Empleado) => {
    setEmpleados(prev => prev.map(e => e.id === emp.id ? emp : e))
    setEditEmp(null)
    if (perfilEmp?.id === emp.id) setPerfilEmp(emp)
  }

  const handleToggle = (id: number) => setEmpleados(prev => prev.map(e => e.id === id ? { ...e, estado: e.estado === 'Activo' ? 'Inactivo' : 'Activo' } : e))
  const handleDelete = (id: number) => setEmpleados(prev => prev.filter(e => e.id !== id))

  // Filtros
  const b = busqueda.toLowerCase()
  const empFilt = empleados.filter(e => e.nombre.toLowerCase().includes(b) || e.rol.toLowerCase().includes(b) || e.departamento.toLowerCase().includes(b))
  const vacFilt = vacaciones.filter(v => v.empleado.toLowerCase().includes(b))
  const refFilt = referencias.filter(r => r.empleado.toLowerCase().includes(b) || r.doc.toLowerCase().includes(b))

  const empleadosNombres = empleados.map(e => e.nombre)

  return (
    <div style={{ flex: 1, display: 'flex', width: '100%', background: '#0a0c10', position: 'relative', minHeight: 0 }}>
      {/* Modals */}
      <AnimatePresence>
        {showModal && <ModalNuevo key="nuevo" tab={activeTab} empleadosNombres={empleadosNombres} onSave={handleSave} onClose={() => setShowModal(false)} />}
        {perfilEmp && <ModalPerfil key="perfil" emp={perfilEmp} onClose={() => setPerfilEmp(null)} onEdit={() => { setEditEmp(perfilEmp); setPerfilEmp(null) }} />}
        {editEmp && <ModalEditarEmpleado key="editar" emp={editEmp} onSave={handleSaveEdit} onClose={() => setEditEmp(null)} />}
      </AnimatePresence>

      {/* Sidebar RRHH */}
      <div style={{ width: 220, borderRight: '1px solid rgba(255,255,255,0.07)', background: 'rgba(15,17,26,0.5)', padding: '24px 14px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ color: '#9ca3af', fontSize: 11, fontWeight: 700, letterSpacing: '0.15em', marginBottom: 12, paddingLeft: 14 }}>{r.titulo.toUpperCase()}</div>
        {TABS.map(tab => (
          <TabButton key={tab.id} active={activeTab === tab.id} icon={tab.icon} label={tab.label} onClick={() => setActiveTab(tab.id as RRHHTab)} />
        ))}
        {/* Stats */}
        <div style={{ marginTop: 'auto', padding: '14px', background: 'rgba(0,0,0,0.2)', borderRadius: 10, border: '1px solid rgba(255,255,255,0.05)' }}>
          <div style={{ fontSize: 11, color: '#6b7280', marginBottom: 8 }}>{r.resumen}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {[
              { label: r.activos, val: empleados.filter(e => e.estado === 'Activo').length, color: '#22c55e' },
              { label: r.candidatos, val: empleados.filter(e => ['Postulante', 'Entrevista', 'Prueba'].includes(e.estado)).length, color: '#00e5ff' },
              { label: r.vacacionesPendientes, val: vacaciones.filter(v => v.estado === 'pendiente').length, color: '#f59e0b' },
              { label: r.docsFaltantes, val: referencias.filter(x => x.estado === 'Faltante').length, color: '#ff003c' },
            ].map((s, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: '#9ca3af', fontSize: 11 }}>{s.label}</span>
                <span style={{ color: s.color, fontWeight: 700, fontSize: 13 }}>{s.val}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Contenido */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Header */}
        <div style={{ padding: '20px 28px', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(10,12,16,0.8)', backdropFilter: 'blur(8px)', flexShrink: 0 }}>
          <div>
            <h1 style={{ color: '#fff', fontSize: 22, fontWeight: 800 }}>{TABS.find(t => t.id === activeTab)?.label}</h1>
            <p style={{ color: '#6b7280', fontSize: 12, marginTop: 3 }}>{r.gestiona}</p>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <div style={{ position: 'relative' }}>
              <Search size={15} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
              <input type="text" placeholder={r.buscar} value={busqueda} onChange={e => setBusqueda(e.target.value)}
                style={{ background: '#1a1d2d', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, padding: '9px 14px 9px 34px', color: '#fff', fontSize: 13, outline: 'none', width: 200 }} />
            </div>
            <button onClick={() => setShowModal(true)} style={{ background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', color: '#000', border: 'none', borderRadius: 8, padding: '9px 18px', fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
              <Plus size={15} /> {r.nuevo}
            </button>
          </div>
        </div>

        {/* Main scroll */}
        <div style={{ flex: 1, overflowY: 'auto', padding: 28 }}>
          <AnimatePresence mode="wait">
            <motion.div key={activeTab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.18 }}>

              {/* EMPLEADOS */}
              {activeTab === 'empleados' && (
                <div style={{ background: '#1a1d2d', borderRadius: 12, border: '1px solid rgba(255,255,255,0.05)', overflow: 'hidden' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: 'rgba(0,0,0,0.2)', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                        {[r.empleado.toUpperCase(), r.rolDepto.toUpperCase(), r.salario.toUpperCase(), r.contrato.toUpperCase(), r.estado.toUpperCase(), r.acciones.toUpperCase()].map((h, i) => (
                          <th key={i} style={{ padding: '14px 20px', textAlign: 'left', color: '#9ca3af', fontSize: 11, fontWeight: 600, letterSpacing: '0.06em' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {empFilt.length === 0 && <tr><td colSpan={6} style={{ padding: 24, textAlign: 'center', color: '#6b7280' }}>{r.sinResultados}</td></tr>}
                      {empFilt.map(e => (
                        <tr key={e.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.02)', transition: 'background 0.15s' }}
                          onMouseEnter={ev => ev.currentTarget.style.background = 'rgba(0,229,255,0.02)'}
                          onMouseLeave={ev => ev.currentTarget.style.background = 'transparent'}>
                          <td style={{ padding: '14px 20px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                              <div style={{ width: 36, height: 36, borderRadius: '50%', background: ESTADO_COLORS[e.estado]?.avatarBg || 'rgba(255,255,255,0.06)', color: ESTADO_COLORS[e.estado]?.avatarText || '#6b7280', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 12, flexShrink: 0 }}>{e.avatar}</div>
                              <div>
                                <div style={{ color: '#fff', fontWeight: 600, fontSize: 13 }}>{e.nombre}</div>
                                {e.email && <div style={{ color: '#6b7280', fontSize: 10 }}>{e.email}</div>}
                              </div>
                            </div>
                          </td>
                          <td style={{ padding: '14px 20px' }}>
                            <div style={{ color: '#e0e0e0', fontSize: 13 }}>{e.rol}</div>
                            <div style={{ color: '#6b7280', fontSize: 11 }}>{e.departamento}</div>
                          </td>
                          <td style={{ padding: '14px 20px', color: '#00e5ff', fontWeight: 700, fontSize: 13 }} className="monto-discreto">{e.salario}</td>
                          <td style={{ padding: '14px 20px' }}>
                            {e.contratoNombre
                              ? <span style={{ fontSize: 11, color: '#22c55e', background: 'rgba(34,197,94,0.1)', padding: '3px 8px', borderRadius: 10, display: 'flex', alignItems: 'center', gap: 4, width: 'fit-content' }}><Check size={11} />{e.contratoNombre.slice(0, 14)}{e.contratoNombre.length > 14 ? '…' : ''}</span>
                              : <span style={{ fontSize: 11, color: '#f59e0b' }}>{r.sinArchivo}</span>}
                          </td>
                          <td style={{ padding: '14px 20px' }}>
                            <span style={{ background: ESTADO_COLORS[e.estado]?.bg || 'rgba(255,255,255,0.1)', color: ESTADO_COLORS[e.estado]?.text || '#fff', padding: '4px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700 }}>{e.estado}</span>
                          </td>
                          <td style={{ padding: '14px 20px' }}>
                            <ActionMenu
                              estado={e.estado}
                              onView={() => setPerfilEmp(e)}
                              onEdit={() => setEditEmp(e)}
                              onToggle={() => handleToggle(e.id)}
                              onDelete={() => handleDelete(e.id)}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* VACACIONES */}
              {activeTab === 'vacaciones' && (
                <div style={{ background: '#1a1d2d', borderRadius: 12, border: '1px solid rgba(255,255,255,0.05)', overflow: 'hidden' }}>
                  {vacFilt.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: '#6b7280' }}>{r.sinResultados}</div>}
                  {vacFilt.map(v => (
                    <div key={v.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 24px', borderBottom: '1px solid rgba(255,255,255,0.03)', transition: 'background 0.15s' }}
                      onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.02)'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                        <div style={{ width: 38, height: 38, borderRadius: '50%', background: 'rgba(138,43,226,0.1)', color: '#8a2be2', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 12 }}>
                          {v.empleado.substring(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}>{v.empleado}</div>
                          <div style={{ color: '#9ca3af', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, marginTop: 3 }}>
                            <CalendarIcon size={12} /> {v.fechas} · {v.dias} días
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        {v.estado === 'pendiente' ? (
                          <>
                            <button onClick={() => setVacaciones(vacaciones.map(i => i.id === v.id ? { ...i, estado: 'aprobado' } : i))} style={{ background: 'rgba(34,197,94,0.1)', color: '#22c55e', border: '1px solid rgba(34,197,94,0.3)', padding: '8px 16px', borderRadius: 7, fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}><Check size={14} /> {r.aprobar}</button>
                            <button onClick={() => setVacaciones(vacaciones.map(i => i.id === v.id ? { ...i, estado: 'rechazado' } : i))} style={{ background: 'rgba(239,68,68,0.1)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.3)', padding: '8px 16px', borderRadius: 7, fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}><XCircle size={14} /> {r.denegar}</button>
                          </>
                        ) : (
                          <span style={{ color: v.estado === 'aprobado' ? '#22c55e' : '#ef4444', fontSize: 12, fontWeight: 700, background: v.estado === 'aprobado' ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)', padding: '6px 14px', borderRadius: 20, display: 'flex', alignItems: 'center', gap: 6 }}>
                            {v.estado === 'aprobado' ? <CheckCircle2 size={13} /> : <XCircle size={13} />} <span>{v.estado.toUpperCase()}</span>
                          </span>
                        )}
                        <button onClick={() => setVacaciones(vacaciones.filter(i => i.id !== v.id))} style={{ background: 'transparent', border: 'none', color: '#4b5563', cursor: 'pointer', padding: 4 }}><Trash2 size={14} /></button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* REFERENCIAS */}
              {activeTab === 'referencias' && (
                <div style={{ background: '#1a1d2d', borderRadius: 12, border: '1px solid rgba(255,255,255,0.05)', overflow: 'hidden' }}>
                  {refFilt.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: '#6b7280' }}>{r.sinResultados}</div>}
                  {refFilt.map(rItem => (
                    <div key={rItem.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 24px', borderBottom: '1px solid rgba(255,255,255,0.03)', transition: 'background 0.15s' }}
                      onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.02)'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                        <div style={{ width: 38, height: 38, background: rItem.estado === 'Verificado' ? 'rgba(34,197,94,0.1)' : 'rgba(245,158,11,0.1)', borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', color: rItem.estado === 'Verificado' ? '#22c55e' : '#f59e0b' }}>
                          <FileText size={18} />
                        </div>
                        <div>
                          <div style={{ color: '#fff', fontWeight: 600, fontSize: 14 }}>{rItem.doc}</div>
                          <div style={{ color: '#6b7280', fontSize: 12, marginTop: 3 }}>{rItem.empleado}</div>
                          {rItem.archNombre && <div style={{ fontSize: 10, color: '#00e5ff', display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }}><Check size={10} /> {rItem.archNombre}</div>}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                        <span style={{ color: '#9ca3af', fontSize: 12 }}>{rItem.fecha}</span>
                        <span style={{ color: rItem.estado === 'Verificado' ? '#22c55e' : '#f59e0b', fontSize: 12, fontWeight: 700, background: rItem.estado === 'Verificado' ? 'rgba(34,197,94,0.1)' : 'rgba(245,158,11,0.1)', padding: '4px 12px', borderRadius: 20, cursor: 'pointer' }}
                          onClick={() => setReferencias(refs => refs.map(x => x.id === rItem.id ? { ...x, estado: x.estado === 'Verificado' ? 'Faltante' : 'Verificado', fecha: x.estado !== 'Verificado' ? new Date().toLocaleDateString('es-EC') : '-' } : x))}>
                          {rItem.estado === 'Verificado' ? r.verificado : r.faltante}
                        </span>
                        <button onClick={() => setReferencias(refs => refs.filter(x => x.id !== rItem.id))} style={{ background: 'transparent', border: 'none', color: '#4b5563', cursor: 'pointer' }}><Trash2 size={14} /></button>
                        <ChevronRight size={14} style={{ color: '#6b7280' }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}
