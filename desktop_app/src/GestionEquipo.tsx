import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Users, Plus, Trash2, Shield, UserCheck, Copy, CheckCircle2, X, Key, User, UserPlus, Edit3, Eye, EyeOff } from 'lucide-react'
import { useAuth, type User as UserType, type RoleType } from './context/AuthContext'
import { useMakiBridge } from './context/MakiBridgeContext'
import { useT } from './context/i18nContext'
import { copyToClipboard } from './utils/clipboard'
import { useEmpresas } from './context/EmpresasContext'

const getRoles = (i: any): { id: RoleType; label: string; desc: string; color: string; icon: React.ReactNode; permisos: string[] }[] => [
  {
    id: 'empleado_full',
    label: i.roles?.asistente || 'Asistente Completo',
    desc: i.roles?.asistenteDesc || 'Acceso completo al sistema.',
    color: '#00aaff',
    icon: <UserCheck size={18} />,
    permisos: ['Empresas', 'Conciliación', 'Archivos', 'Inventario', 'RRHH', 'Comunicaciones']
  }
]


const inputStyle: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box',
  padding: '10px 12px 10px 36px',
  background: 'rgba(0,0,0,0.3)',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: 8, color: '#fff', fontSize: 13, outline: 'none'
}

function ModalNuevoEmpleado({ 
  onSave, 
  onClose, 
  saving = false, 
  saveError = null,
  existingEmails = [],
  jefeEmail = ''
}: { 
  onSave: (u: UserType) => Promise<void> | void; 
  onClose: () => void; 
  codigoDespacho?: string;
  saving?: boolean;
  saveError?: string | null;
  existingEmails?: string[];
  jefeEmail?: string;
}) {
  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const role: RoleType = 'empleado_full'
  const [pin, setPin] = useState('')
  const [showPin, setShowPin] = useState(false)

  const cleanEmail = email.trim().toLowerCase()
  const isJefeEmail = Boolean(jefeEmail && cleanEmail === jefeEmail.toLowerCase())
  const isExistingEmployee = existingEmails.includes(cleanEmail)

  const canSave = nombre.trim().length > 0 && email.includes('@') && email.includes('.') && !isJefeEmail

  const handleSave = async () => {
    if (!canSave || saving) return
    await onSave({
      id: crypto.randomUUID(),
      nombre: nombre.trim(),
      email: cleanEmail,
      role,
      pin: pin.trim() || undefined
    })
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(6px)' }}>
      <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        style={{ background: '#12151f', border: '1px solid rgba(0,170,255,0.18)', borderRadius: 18, padding: 28, width: 460, boxShadow: '0 30px 70px rgba(0,0,0,0.7)' }}>

        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 }}>
          <div>
            <h3 style={{ color: '#fff', fontSize: 17, fontWeight: 800, margin: 0 }}>Nuevo Empleado</h3>
            <p style={{ color: '#6b7280', fontSize: 12, margin: '4px 0 0' }}>El empleado entra con su correo. Configura despacho y PIN desde su perfil.</p>
          </div>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#6b7280', cursor: 'pointer' }}><X size={18} /></button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

          {/* Nombre completo */}
          <div>
            <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Nombre del Empleado
            </label>
            <div style={{ position: 'relative' }}>
              <User size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
              <input
                value={nombre} onChange={e => setNombre(e.target.value)}
                placeholder="Ej. María Rodríguez"
                style={inputStyle} autoFocus
              />
            </div>
          </div>

          {/* Correo electrónico */}
          <div>
            <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Correo Electrónico <span style={{ color: '#4b5563', fontWeight: 400, textTransform: 'none' }}>(con el que entrará a la app)</span>
            </label>
            <div style={{ position: 'relative' }}>
              <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#6b7280', fontSize: 13 }}>✉</span>
              <input
                type="email"
                value={email} onChange={e => setEmail(e.target.value.toLowerCase().trim())}
                placeholder="maria@despacho.com"
                style={inputStyle}
              />
            </div>
            {email.length > 0 && !email.includes('@') && (
              <p style={{ color: '#f59e0b', fontSize: 11, margin: '4px 0 0' }}>Ingresa un correo electrónico válido</p>
            )}
            {isJefeEmail && (
              <p style={{ color: '#ff4d6d', fontSize: 11, margin: '4px 0 0' }}>⚠️ Este correo pertenece a la cuenta del Jefe. Usa un correo distinto para el empleado.</p>
            )}
            {isExistingEmployee && !isJefeEmail && (
              <p style={{ color: '#00aaff', fontSize: 11, margin: '4px 0 0' }}>ℹ️ Ya existe un empleado con este correo. Al guardar se actualizarán sus datos de acceso.</p>
            )}
          </div>

          {/* PIN (opcional — el empleado lo puede poner desde su perfil) */}
          <div>
            <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              <Key size={11} style={{ display: 'inline', marginRight: 4 }} />
              PIN de Acceso <span style={{ color: '#4b5563', fontWeight: 400, textTransform: 'none' }}>(opcional — el empleado lo configura en su perfil)</span>
            </label>
            <div style={{ position: 'relative' }}>
              <Key size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
              <input
                type={showPin ? 'text' : 'password'} value={pin}
                onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                maxLength={6} placeholder="1 2 3 4 5 6"
                style={{ ...inputStyle, textAlign: 'center', letterSpacing: '6px', fontWeight: 800, fontSize: 16, paddingRight: 40 }}
              />
              <button type="button" onClick={() => setShowPin(v => !v)}
                style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer', padding: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 6 }}>
                {showPin ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {/* Info: cómo entra este empleado */}
          <div style={{ background: 'rgba(0,170,255,0.04)', border: '1px solid rgba(0,170,255,0.12)', borderRadius: 10, padding: '12px 14px' }}>
            <div style={{ color: '#9ca3af', fontSize: 11, lineHeight: 1.7 }}>
              💡 <strong style={{ color: '#fff' }}>¿Cómo entra este empleado?</strong><br />
              1. Abre MakiPartner → pestaña <strong style={{ color: '#00aaff' }}>"Soy Empleado"</strong><br />
              2. Escribe su correo: <code style={{ background: 'rgba(0,0,0,0.3)', padding: '1px 5px', borderRadius: 4 }}>{email || 'correo@dominio.com'}</code><br />
              3. Dentro de la app configura su <strong style={{ color: '#00aaff' }}>Código de Despacho</strong> y <strong style={{ color: '#00aaff' }}>PIN</strong>
            </div>
          </div>

          {saveError && (
            <div style={{ background: 'rgba(255,0,60,0.1)', border: '1px solid rgba(255,0,60,0.3)', borderRadius: 8, padding: '10px 14px', color: '#ff4d6d', fontSize: 12 }}>
              ⚠️ {saveError}
            </div>
          )}

          <button onClick={handleSave} disabled={!canSave || saving}
            style={{ width: '100%', padding: '13px', background: (canSave && !saving) ? 'linear-gradient(90deg, #00aaff, #0055ff)' : 'rgba(0,170,255,0.15)', color: (canSave && !saving) ? '#000' : '#4b5563', border: 'none', borderRadius: 9, fontSize: 14, fontWeight: 800, cursor: (canSave && !saving) ? 'pointer' : 'not-allowed', transition: 'all 0.2s', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            {saving ? (
              <>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" style={{ animation: 'spin 1s linear infinite' }}>
                  <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
                </svg>
                Guardando empleado...
              </>
            ) : isJefeEmail ? (
              '⚠️ Este correo pertenece al Jefe'
            ) : isExistingEmployee ? (
              'Actualizar Acceso de Empleado'
            ) : !canSave && nombre.trim().length === 0 ? (
              '⚠️ Ingresa el nombre del empleado'
            ) : (
              'Crear Acceso de Empleado'
            )}
          </button>
          <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
        </div>
      </motion.div>
    </div>
  )
}

// ─── Modal Editar Empleado ───────────────────────────────────────────────────
function ModalEditarEmpleado({ emp, empresas, onSave, onClose }: { emp: UserType; empresas: { id?: number; nombre: string; ruc: string }[]; onSave: (id: string, data: Partial<UserType>) => void; onClose: () => void }) {
  const [username, setUsername] = useState(emp.email)
  const [empresasAsignadas, setEmpresasAsignadas] = useState<string[]>(emp.empresasAsignadas || [])
  const [newPin, setNewPin] = useState('')
  const [showPin, setShowPin] = useState(false)

  const handleSave = () => {
    const updates: Partial<UserType> = {}
    if (username.trim() && username.trim() !== emp.email) updates.email = username.trim().toLowerCase()
    if (newPin.trim().length >= 6) updates.pin = newPin.trim()
    const currentAssignments = [...(emp.empresasAsignadas || [])].map(String).sort()
    const nextAssignments = [...empresasAsignadas].map(String).sort()
    if (JSON.stringify(currentAssignments) !== JSON.stringify(nextAssignments)) updates.empresasAsignadas = empresasAsignadas
    if (Object.keys(updates).length === 0) { onClose(); return }
    onSave(emp.id, updates)
    onClose()
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(6px)' }}>
      <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        style={{ background: '#12151f', border: '1px solid rgba(0,170,255,0.18)', borderRadius: 18, padding: 28, width: 420, boxShadow: '0 30px 70px rgba(0,0,0,0.7)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <div>
            <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 800, margin: 0 }}>Editar Acceso: {emp.nombre}</h3>
            <p style={{ color: '#6b7280', fontSize: 11, margin: '4px 0 0' }}>Solo llena los campos que deseas cambiar</p>
          </div>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#6b7280', cursor: 'pointer' }}><X size={18} /></button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Correo */}
          <div>
            <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Correo Electrónico</label>
            <div style={{ position: 'relative' }}>
              <User size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
              <input type="email" value={username} onChange={e => setUsername(e.target.value.toLowerCase().trim())}
                placeholder="nuevo@correo.com" style={inputStyle} autoFocus />
            </div>
            <p style={{ color: '#4b5563', fontSize: 11, margin: '4px 0 0' }}>Cambia el correo con el que el empleado inicia sesión</p>
          </div>

          {/* Cartera de empresas asignadas */}
          <div>
            <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Empresas asignadas al contador
            </label>
            <div style={{ maxHeight: 180, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 7, padding: 10, borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(0,0,0,0.2)' }}>
              {empresas.length === 0 ? (
                <span style={{ color: '#f59e0b', fontSize: 12 }}>Primero registra empresas en Mis Empresas.</span>
              ) : empresas.map(empresa => {
                const id = String(empresa.id)
                const checked = empresasAsignadas.includes(id)
                return (
                  <label key={id} style={{ display: 'flex', alignItems: 'center', gap: 9, color: '#d1d5db', fontSize: 12, cursor: 'pointer' }}>
                    <input type="checkbox" checked={checked}
                      onChange={e => setEmpresasAsignadas(current => e.target.checked ? [...new Set([...current, id])] : current.filter(value => value !== id))} />
                    <span>{empresa.nombre} <span style={{ color: '#6b7280' }}>· {empresa.ruc}</span></span>
                  </label>
                )
              })}
            </div>
            <p style={{ color: '#6b7280', fontSize: 10, margin: '6px 0 0' }}>Sin empresas seleccionadas, el empleado no recibe datos de clientes. Los cambios se aplican al guardar.</p>
          </div>

          {/* Nuevo PIN */}
          <div>
            <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              <Key size={11} style={{ display: 'inline', marginRight: 4 }} />Nuevo PIN (dejar vacío para no cambiar)
            </label>
            <div style={{ position: 'relative' }}>
              <Key size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
              <input type={showPin ? 'text' : 'password'} value={newPin}
                onChange={e => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                maxLength={6} placeholder="Nuevo PIN de 6 dígitos"
                style={{ ...inputStyle, textAlign: 'center', letterSpacing: '6px', fontWeight: 800, fontSize: 16, paddingRight: 40 }} />
              <button type="button" onClick={() => setShowPin(v => !v)}
                style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer', padding: 0, fontSize: 12 }}>
                {showPin ? '🙈' : '👁️'}
              </button>
            </div>
            {newPin.length > 0 && newPin.length < 6 && (
              <p style={{ color: '#f59e0b', fontSize: 11, margin: '4px 0 0' }}>El PIN debe tener 6 dígitos</p>
            )}
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <button onClick={onClose} style={{ flex: 1, padding: '12px', background: 'rgba(255,255,255,0.05)', color: '#9ca3af', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 9, fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>Cancelar</button>
            <button onClick={handleSave} style={{ flex: 2, padding: '12px', background: 'linear-gradient(90deg, #00aaff, #0055ff)', color: '#000', border: 'none', borderRadius: 9, fontSize: 13, fontWeight: 800, cursor: 'pointer' }}>Guardar Cambios</button>
          </div>
        </div>
      </motion.div>
    </div>
  )
}

export default function GestionEquipo() {
  const t = useT()
  const i = t.equipo
  const ROLES = getRoles(i)
  const { team, addTeamMember, removeTeamMember, currentUser, updateCodigoDespacho, updateUser, reloadTeam } = useAuth()
  const { empresas } = useEmpresas()
  const { isConnected, bridgeMode } = useMakiBridge()
  const isOnline = isConnected || bridgeMode === 'bridge' || bridgeMode === 'lan'
  const [showModal, setShowModal] = useState(false)
  const [savingEmployee, setSavingEmployee] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [copiado, setCopiado] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [isEditingCode, setIsEditingCode] = useState(false)
  const [newCode, setNewCode] = useState('')
  const [editingEmpleado, setEditingEmpleado] = useState<UserType | null>(null)

  const empleados = team.filter(u => u.role !== 'jefe')
  const jefe = team.find(u => u.role === 'jefe')
  const CODIGO_DESPACHO = currentUser?.codigoDespacho || jefe?.codigoDespacho || ''

  // Wrapper con manejo de errores y feedback
  const handleAddEmployee = async (u: UserType) => {
    setSavingEmployee(true)
    setSaveError(null)
    try {
      await addTeamMember(u as any)
      await reloadTeam()
      setShowModal(false)
      setSaveError(null)
    } catch (err: any) {
      console.error('[GestionEquipo] Error agregando empleado:', err)
      const rawMsg = err?.message || ''
      let friendlyMsg = 'No se pudo guardar el empleado. Intenta de nuevo.'
      if (rawMsg.includes('UNIQUE constraint failed') || rawMsg.includes('Ya existe')) {
        friendlyMsg = 'Ya existe un usuario registrado con este correo electrónico.'
      } else if (rawMsg.includes('Jefe')) {
        friendlyMsg = 'Este correo pertenece al Jefe del despacho y no puede registrarse como empleado.'
      } else if (rawMsg) {
        friendlyMsg = rawMsg
          .replace(/^Error invoking remote method '[^']+':\s*/i, '')
          .replace(/^SqliteError:\s*/i, '')
          .replace(/^Error:\s*/i, '')
      }
      setSaveError(friendlyMsg)
    } finally {
      setSavingEmployee(false)
    }
  }

  const handleCopyCodigo = () => {
    copyToClipboard(CODIGO_DESPACHO)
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
          <p style={{ color: '#6b7280', fontSize: 13, margin: '6px 0 0' }}>{i.subtitulo}</p>
        </div>
        <button onClick={() => { setSaveError(null); setShowModal(true); }}
          style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'linear-gradient(90deg, #00aaff, #0055ff)', color: '#000', border: 'none', borderRadius: 10, padding: '11px 18px', fontSize: 13, fontWeight: 800, cursor: 'pointer' }}>
          <Plus size={15} /> <span>{i.agregarEmpleado}</span>
        </button>
      </div>

      {/* Código de Despacho */}
      <div style={{ background: 'rgba(0,170,255,0.04)', border: '1px solid rgba(0,170,255,0.15)', borderRadius: 14, padding: '20px 24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div>
            <div style={{ color: '#9ca3af', fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 6 }}>
              {i.codigoDespacho}
            </div>
            {isEditingCode ? (
              <div style={{ display: 'flex', gap: 8, marginTop: 4, marginBottom: 8 }}>
                <input 
                  value={newCode} 
                  onChange={e => setNewCode(e.target.value.toUpperCase().replace(/\s+/g, '-').replace(/[^A-Z0-9-]/g, ''))}
                  placeholder="Ej: ESTUDIO-GOMEZ"
                  style={{ background: 'rgba(0,0,0,0.5)', border: '1px solid #00aaff', color: '#00aaff', fontSize: 24, fontWeight: 900, fontFamily: 'monospace', borderRadius: 6, padding: '4px 8px', width: 220, outline: 'none' }}
                  autoFocus
                  maxLength={15}
                />
                <button onClick={() => { if(newCode.trim()) { updateCodigoDespacho(newCode); setIsEditingCode(false); } }} 
                  disabled={!newCode.trim()}
                  style={{ background: newCode.trim() ? '#00aaff' : 'rgba(0,170,255,0.3)', border: 'none', borderRadius: 6, padding: '0 14px', cursor: newCode.trim() ? 'pointer' : 'not-allowed', color: '#000', fontWeight: 'bold' }}>Guardar</button>
                <button onClick={() => setIsEditingCode(false)} style={{ background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: 6, padding: '0 14px', cursor: 'pointer', color: '#fff' }}>✕</button>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ color: CODIGO_DESPACHO ? '#00aaff' : '#f59e0b', fontSize: CODIGO_DESPACHO ? 28 : 16, fontWeight: 900, letterSpacing: CODIGO_DESPACHO ? '4px' : 'normal', fontFamily: 'monospace' }}>
                  {CODIGO_DESPACHO || '⚠️ Sin código — haz clic en el lápiz para asignarlo'}
                </div>
                {currentUser?.role === 'jefe' && (
                  <button onClick={() => { setNewCode(CODIGO_DESPACHO); setIsEditingCode(true); }} style={{ background: 'transparent', border: 'none', color: '#6b7280', cursor: 'pointer', padding: 4 }}>
                    <Edit3 size={18} />
                  </button>
                )}
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8 }}>
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: isOnline ? '#22c55e' : '#f59e0b', boxShadow: isOnline ? '0 0 8px #22c55e' : 'none', transition: 'all 0.3s' }} />
              <span style={{ color: isOnline ? '#22c55e' : '#f59e0b', fontSize: 11, fontWeight: 600 }}>
                {isOnline ? 'Puente Digital Global EN LÍNEA — Empleados pueden conectarse' : 'Conectando a la red global...'}
              </span>
            </div>
            <div style={{ color: '#6b7280', fontSize: 11, marginTop: 6 }}>
              Comparte este código + el usuario + PIN con tu equipo para que puedan conectarse desde cualquier computadora.
            </div>
          </div>
          <motion.button onClick={handleCopyCodigo} whileTap={{ scale: 0.95 }}
            style={{ display: 'flex', alignItems: 'center', gap: 8, background: copiado ? 'rgba(34,197,94,0.1)' : 'rgba(0,170,255,0.08)', border: `1px solid ${copiado ? 'rgba(34,197,94,0.3)' : 'rgba(0,170,255,0.2)'}`, borderRadius: 8, padding: '10px 16px', color: copiado ? '#22c55e' : '#00aaff', cursor: 'pointer', fontSize: 13, fontWeight: 600, transition: 'all 0.2s' }}>
            {copiado ? <CheckCircle2 size={15} /> : <Copy size={15} />}
            <span>{copiado ? i.copiado : i.copiarCodigo}</span>
          </motion.button>
        </div>

        {/* Instrucciones rápidas */}
        <div style={{ background: 'rgba(0,0,0,0.25)', borderRadius: 8, padding: '10px 14px', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
          {[
            { num: '1', text: 'El empleado abre MakiPartner en su PC' },
            { num: '2', text: 'Va a "Soy Empleado" e ingresa su correo electrónico' },
            { num: '3', text: 'Dentro de la app configura su Código de Despacho y PIN' },
          ].map(step => (
            <div key={step.num} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <div style={{ width: 20, height: 20, borderRadius: '50%', background: 'rgba(0,170,255,0.15)', border: '1px solid rgba(0,170,255,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#00aaff', fontSize: 10, fontWeight: 800, flexShrink: 0 }}>{step.num}</div>
              <span style={{ color: '#6b7280', fontSize: 11, lineHeight: 1.5 }}>{step.text}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Jefe Card */}
      <div>
        <div style={{ color: '#6b7280', fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 10 }}>{i.admin}</div>
        <div style={{ background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(0,170,255,0.15)', borderRadius: 12, padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, background: 'rgba(0,170,255,0.1)', border: '1px solid rgba(0,170,255,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Shield size={22} style={{ color: '#00aaff' }} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}>{jefe?.nombre ?? i.jefeDespacho}</div>
            <div style={{ color: '#6b7280', fontSize: 11, marginTop: 2 }}>@{jefe?.email ?? 'admin'} · {i.accesoTotal}</div>
          </div>
          <div style={{ background: 'rgba(0,170,255,0.08)', border: '1px solid rgba(0,170,255,0.2)', borderRadius: 6, padding: '4px 10px', color: '#00aaff', fontSize: 11, fontWeight: 700 }}>{i.admin}</div>
        </div>
      </div>

      {/* Empleados */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <div style={{ color: '#6b7280', fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
            {i.empleados} ({empleados.length})
          </div>
          <button onClick={() => setShowModal(true)} style={{ background: '#00aaff', border: 'none', borderRadius: 6, color: '#fff', fontSize: 11, fontWeight: 700, padding: '5px 12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
            <UserPlus size={14} />
            Agregar Empleado
          </button>
        </div>

        {empleados.length === 0 ? (
          <div style={{ background: 'rgba(26,29,45,0.5)', border: '1px dashed rgba(255,255,255,0.07)', borderRadius: 12, padding: 40, textAlign: 'center', color: '#4b5563' }}>
            <Users size={36} style={{ opacity: 0.3, marginBottom: 12, display: 'block', margin: '0 auto 12px' }} />
            {i.noEmpleados}<br />
            <span style={{ fontSize: 12 }}>{i.hazClic || 'Haz clic en "Agregar Empleado" para crear el primero.'}</span>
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
                        @{emp.email} · {info.label} · {i.permisos} {info.permisos.join(', ')}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ background: `${info.color}15`, border: `1px solid ${info.color}30`, borderRadius: 6, padding: '4px 10px', color: info.color, fontSize: 11, fontWeight: 700 }}>
                        {info.label.toUpperCase()}
                      </div>
                      {/* Botón Editar */}
                      {confirmDelete !== emp.id && (
                        <button onClick={() => setEditingEmpleado(emp)}
                          style={{ background: 'transparent', border: 'none', color: '#4b5563', cursor: 'pointer', padding: 4, display: 'flex' }}
                          title="Editar usuario o PIN"
                          onMouseEnter={e => e.currentTarget.style.color = '#00aaff'}
                          onMouseLeave={e => e.currentTarget.style.color = '#4b5563'}>
                          <Edit3 size={15} />
                        </button>
                      )}
                      {confirmDelete === emp.id ? (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button onClick={() => { removeTeamMember(emp.id); setConfirmDelete(null) }}
                            style={{ background: 'rgba(255,0,60,0.1)', border: '1px solid rgba(255,0,60,0.3)', borderRadius: 6, padding: '5px 10px', color: '#ff003c', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>{t.common?.eliminar || i.eliminar || 'Eliminar'}</button>
                          <button onClick={() => setConfirmDelete(null)}
                            style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, padding: '5px 10px', color: '#9ca3af', fontSize: 11, cursor: 'pointer' }}>{t.common?.cancelar || i.cancelar || 'Cancelar'}</button>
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

      {showModal && <ModalNuevoEmpleado 
        onSave={handleAddEmployee} 
        onClose={() => { if (!savingEmployee) { setShowModal(false); setSaveError(null); } }} 
        codigoDespacho={CODIGO_DESPACHO}
        saving={savingEmployee}
        saveError={saveError}
        existingEmails={empleados.map(e => e.email.toLowerCase())}
        jefeEmail={jefe?.email || currentUser?.email || ''}
      />}
      {editingEmpleado && <ModalEditarEmpleado emp={editingEmpleado} empresas={empresas} onSave={updateUser} onClose={() => setEditingEmpleado(null)} />}
    </div>
  )
}
