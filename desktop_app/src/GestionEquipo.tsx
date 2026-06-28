import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Users, Plus, Trash2, Shield, Package, UserCheck, BarChart3, Copy, CheckCircle2, X, Key } from 'lucide-react'
import { useAuth, type User, type RoleType } from './context/AuthContext'
import { useT } from './context/i18nContext'

const getRoles = (i: any): { id: RoleType; label: string; desc: string; color: string; icon: React.ReactNode; permisos: string[] }[] => [
  {
    id: 'empleado_full',
    label: i.roles.asistente,
    desc: i.roles.asistenteDesc,
    color: '#00e5ff',
    icon: <UserCheck size={18} />,
    permisos: ['Empresas', 'Conciliación', 'Archivos', 'Inventario', 'RRHH', 'Comunicaciones']
  },
  {
    id: 'empleado_inventario',
    label: i.roles.inventario,
    desc: i.roles.inventarioDesc,
    color: '#f59e0b',
    icon: <Package size={18} />,
    permisos: ['Inventario']
  },
  {
    id: 'empleado_rrhh',
    label: i.roles.rrhh,
    desc: i.roles.rrhhDesc,
    color: '#8a2be2',
    icon: <Users size={18} />,
    permisos: ['RRHH', 'Comunicaciones']
  },
  {
    id: 'empleado_finanzas',
    label: i.roles.conciliador,
    desc: i.roles.conciliadorDesc,
    color: '#22c55e',
    icon: <BarChart3 size={18} />,
    permisos: ['Empresas', 'Conciliación', 'Archivos']
  },
]

const CODIGO_DESPACHO = 'MAKI-890' // En producción esto sería generado y único

function ModalNuevoEmpleado({ onSave, onClose }: { onSave: (u: User) => void; onClose: () => void }) {
  const t = useT()
  const i = t.equipo
  const ROLES = getRoles(i)
  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<RoleType>('empleado_inventario')
  const [pin, setPin] = useState('')

  const handleSave = () => {
    if (!nombre.trim() || !email.trim() || !pin.trim()) return
    onSave({ id: crypto.randomUUID(), nombre: nombre.trim(), email: email.trim().toLowerCase(), role, pin: pin.trim() })
    onClose()
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(5px)' }}>
      <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        style={{ background: '#1a1d2d', border: '1px solid rgba(0,229,255,0.15)', borderRadius: 16, padding: 28, width: 440, boxShadow: '0 30px 60px rgba(0,0,0,0.6)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 }}>
          <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700 }}>{i.modal.titulo}</h3>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#6b7280', cursor: 'pointer' }}><X size={18} /></button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 5, textTransform: 'uppercase' }}>{i.modal.nombre}</label>
            <input
              value={nombre} onChange={e => setNombre(e.target.value)} placeholder={i.modal.nombrePlaceholder}
              style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#fff', fontSize: 13, outline: 'none' }}
              autoFocus
            />
          </div>

          <div>
            <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 5, textTransform: 'uppercase' }}>{i.modal.correo}</label>
            <input
              type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder={i.modal.correoPlaceholder}
              style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#fff', fontSize: 13, outline: 'none' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 8, textTransform: 'uppercase' }}>{i.modal.rol}</label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {ROLES.map(r => (
                <button key={r.id} onClick={() => setRole(r.id)}
                  style={{
                    background: role === r.id ? `${r.color}15` : 'rgba(0,0,0,0.2)',
                    border: `1px solid ${role === r.id ? r.color + '40' : 'rgba(255,255,255,0.07)'}`,
                    borderRadius: 8, padding: '10px 12px', cursor: 'pointer', textAlign: 'left',
                    display: 'flex', alignItems: 'flex-start', gap: 8, transition: 'all 0.15s'
                  }}>
                  <span style={{ color: role === r.id ? r.color : '#6b7280', marginTop: 1 }}>{r.icon}</span>
                  <div>
                    <div style={{ color: role === r.id ? '#fff' : '#9ca3af', fontSize: 12, fontWeight: 700 }}>{r.label}</div>
                    <div style={{ color: '#4b5563', fontSize: 10, marginTop: 2 }}>{r.desc}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 5, textTransform: 'uppercase' }}>
              <Key size={11} style={{ display: 'inline', marginRight: 4 }} />
              {i.modal.pin}
            </label>
            <input
              type="password" value={pin} onChange={e => setPin(e.target.value)} maxLength={6} placeholder={i.modal.pinPlaceholder}
              style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#fff', fontSize: 15, fontWeight: 800, outline: 'none', textAlign: 'center', letterSpacing: '4px' }}
            />
          </div>

          <button onClick={handleSave} disabled={!nombre.trim() || !email.trim() || !pin.trim()}
            style={{ width: '100%', padding: '12px', background: (!nombre.trim() || !email.trim() || !pin.trim()) ? 'rgba(0,229,255,0.2)' : 'linear-gradient(90deg, #00e5ff, #8a2be2)', color: '#000', border: 'none', borderRadius: 8, fontSize: 14, fontWeight: 800, cursor: (!nombre.trim() || !email.trim() || !pin.trim()) ? 'not-allowed' : 'pointer' }}>
            {i.modal.crear}
          </button>
        </div>
      </motion.div>
    </div>
  )
}

export default function GestionEquipo() {
  const t = useT()
  const i = t.equipo
  const ROLES = getRoles(i)
  const { team, addTeamMember, removeTeamMember } = useAuth()
  const [showModal, setShowModal] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  const empleados = team.filter(u => u.role !== 'jefe')
  const jefe = team.find(u => u.role === 'jefe')

  const handleCopyCodigo = () => {
    navigator.clipboard.writeText(CODIGO_DESPACHO)
    setCopiado(true)
    setTimeout(() => setCopiado(false), 2000)
  }

  const getRoleInfo = (role: RoleType) => ROLES.find(r => r.id === role) ?? ROLES[0]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ color: '#fff', fontSize: 24, fontWeight: 800, margin: 0 }}>{i.titulo}</h1>
          <p style={{ color: '#6b7280', fontSize: 13, margin: '6px 0 0' }}>
            {i.subtitulo}
          </p>
        </div>
        <button onClick={() => setShowModal(true)}
          style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', color: '#000', border: 'none', borderRadius: 10, padding: '11px 18px', fontSize: 13, fontWeight: 800, cursor: 'pointer' }}>
          <Plus size={15} /> <span>{i.agregarEmpleado}</span>
        </button>
      </div>

      {/* Código de Despacho */}
      <div style={{ background: 'rgba(0,229,255,0.04)', border: '1px solid rgba(0,229,255,0.15)', borderRadius: 14, padding: '20px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <div style={{ color: '#9ca3af', fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 6 }}>
            {i.codigoDespacho}
          </div>
          <div style={{ color: '#00e5ff', fontSize: 28, fontWeight: 900, letterSpacing: '4px', fontFamily: 'monospace' }}>{CODIGO_DESPACHO}</div>
          <div style={{ color: '#6b7280', fontSize: 11, marginTop: 4 }}>{i.codigoDesc}</div>
        </div>
        <motion.button onClick={handleCopyCodigo} whileTap={{ scale: 0.95 }}
          style={{ display: 'flex', alignItems: 'center', gap: 8, background: copiado ? 'rgba(34,197,94,0.1)' : 'rgba(0,229,255,0.08)', border: `1px solid ${copiado ? 'rgba(34,197,94,0.3)' : 'rgba(0,229,255,0.2)'}`, borderRadius: 8, padding: '10px 16px', color: copiado ? '#22c55e' : '#00e5ff', cursor: 'pointer', fontSize: 13, fontWeight: 600, transition: 'all 0.2s' }}>
          {copiado ? <CheckCircle2 size={15} /> : <Copy size={15} />}
          <span>{copiado ? i.copiado : i.copiarCodigo}</span>
        </motion.button>
      </div>

      {/* Jefe Card */}
      <div>
        <div style={{ color: '#6b7280', fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 10 }}>{i.admin}</div>
        <div style={{ background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(0,229,255,0.15)', borderRadius: 12, padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, background: 'rgba(0,229,255,0.1)', border: '1px solid rgba(0,229,255,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Shield size={22} style={{ color: '#00e5ff' }} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}>{jefe?.nombre ?? i.jefeDespacho}</div>
            <div style={{ color: '#6b7280', fontSize: 11, marginTop: 2 }}>{i.accesoTotal}</div>
          </div>
          <div style={{ background: 'rgba(0,229,255,0.08)', border: '1px solid rgba(0,229,255,0.2)', borderRadius: 6, padding: '4px 10px', color: '#00e5ff', fontSize: 11, fontWeight: 700 }}>{i.admin}</div>
        </div>
      </div>

      {/* Empleados */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <div style={{ color: '#6b7280', fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
            {i.empleados} ({empleados.length})
          </div>
        </div>

        {empleados.length === 0 ? (
          <div style={{ background: 'rgba(26,29,45,0.5)', border: '1px dashed rgba(255,255,255,0.07)', borderRadius: 12, padding: 40, textAlign: 'center', color: '#4b5563' }}>
            <Users size={36} style={{ opacity: 0.3, marginBottom: 12, display: 'block', margin: '0 auto 12px' }} />
            {i.noEmpleados}<br />
            <span style={{ fontSize: 12 }}>Haz clic en "Agregar Empleado" para crear el primero.</span>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <AnimatePresence>
              {empleados.map(emp => {
                const info = getRoleInfo(emp.role)
                return (
                  <motion.div key={emp.id}
                    initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -20 }}
                    style={{ background: 'rgba(26,29,45,0.9)', border: `1px solid rgba(255,255,255,0.06)`, borderRadius: 12, padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div style={{ width: 42, height: 42, borderRadius: 10, background: `${info.color}15`, border: `1px solid ${info.color}30`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: info.color, flexShrink: 0 }}>
                      {info.icon}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}>{emp.nombre}</div>
                      <div style={{ color: '#6b7280', fontSize: 11, marginTop: 2 }}>
                        <span>{emp.email} &middot; {info.label} &middot; {i.permisos} {info.permisos.join(', ')}</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ background: `${info.color}15`, border: `1px solid ${info.color}30`, borderRadius: 6, padding: '4px 10px', color: info.color, fontSize: 11, fontWeight: 700 }}>
                        {info.label.toUpperCase()}
                      </div>
                      {confirmDelete === emp.id ? (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button onClick={() => { removeTeamMember(emp.id); setConfirmDelete(null) }}
                            style={{ background: 'rgba(255,0,60,0.1)', border: '1px solid rgba(255,0,60,0.3)', borderRadius: 6, padding: '5px 10px', color: '#ff003c', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>{i.eliminar}</button>
                          <button onClick={() => setConfirmDelete(null)}
                            style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, padding: '5px 10px', color: '#9ca3af', fontSize: 11, cursor: 'pointer' }}>{i.cancelar}</button>
                        </div>
                      ) : (
                        <button onClick={() => setConfirmDelete(emp.id)}
                          style={{ background: 'transparent', border: 'none', color: '#4b5563', cursor: 'pointer', padding: 4, display: 'flex' }}
                          onMouseEnter={e => e.currentTarget.style.color = '#ff003c'}
                          onMouseLeave={e => e.currentTarget.style.color = '#4b5563'}>
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </motion.div>
                )
              })}
            </AnimatePresence>
          </div>
        )}
      </div>

      {showModal && <ModalNuevoEmpleado onSave={addTeamMember} onClose={() => setShowModal(false)} />}
    </div>
  )
}
