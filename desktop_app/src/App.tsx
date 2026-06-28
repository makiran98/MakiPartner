import { useState, useEffect } from 'react'
import {
  Search, Settings,
  Monitor, MessageSquare, LayoutDashboard, User,
  Building2, BarChart3, LogOut, HardDrive,
  X, Camera, ClipboardList, Sparkles,
  CheckCircle2, Clock, Database, ChevronRight, Users, Shield, Calendar, Loader2, Globe
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { useT } from './context/i18nContext'
import FileManager from './FileManager'
import Empresas from './Empresas'
import Conciliacion from './Conciliacion'
import Inventario from './Inventario'
import Comunicaciones from './Comunicaciones'
import { NotifProvider, useNotif } from './context/NotifContext'
import NotifPanel from './NotifPanel'
import Configuracion from './Configuracion'
import { ConfigProvider, useConfig } from './context/ConfigContext'

import RecursosHumanos from './RecursosHumanos'
import ActivosEstudio from './ActivosEstudio'
import { AuthProvider, useAuth } from './context/AuthContext'
import { EmpresasProvider, useEmpresas } from './context/EmpresasContext'
import WelcomeScreen from './WelcomeScreen'
import GestionEquipo from './GestionEquipo'
import CalculadoraTributaria from './CalculadoraTributaria'
import CalendarioFiscal from './CalendarioFiscal'
import AnalisisIA from './AnalisisIA'

// ─── Tipos ─────────────────────────────────────────────────────────────────
type TabId = 'dashboard' | 'empresas' | 'calendario' | 'conciliacion' | 'documentos' | 'inventario' | 'comunicaciones' | 'rrhh' | 'equipo' | 'tributaria' | 'ia'

// ─── Datos de demo ──────────────────────────────────────────────────────────
const EMPLEADOS = [
  { id: 1, nombre: 'María Rodríguez', rol: 'Asistente Contable', online: true,  avatar: 'MR', tarea: 'Declaración IVA — Delta' },
  { id: 2, nombre: 'Carlos Mendoza',  rol: 'Analista Financiero', online: true,  avatar: 'CM', tarea: 'Conciliación — Tech Solutions' },
  { id: 3, nombre: 'Ana Torres',      rol: 'Auxiliar Contable',   online: false, avatar: 'AT', tarea: 'Libro Mayor — Inversiones Norte' },
  { id: 4, nombre: 'Luis Paredes',    rol: 'Revisor Fiscal',      online: true,  avatar: 'LP', tarea: 'Auditoría — Andes S.A.' },
]

const TAREAS_RECIENTES = [
  { id: 1, empresa: 'Distribuidora Andes S.A.', tarea: 'Conciliación Bancaria — Junio 2026', prioridad: 'urgente', vence: '2h',   estado: 'pendiente' },
  { id: 2, empresa: 'Importadora Delta Cía.',   tarea: 'Declaración IVA Mensual',             prioridad: 'alta',    vence: '1 día', estado: 'pendiente' },
  { id: 3, empresa: 'Tech Solutions S.A.',      tarea: 'Revisión Libro Mayor Q2',             prioridad: 'media',   vence: '3 días',estado: 'pendiente' },
  { id: 4, empresa: 'Comercial El Prado',       tarea: 'Estados Financieros — Mayo 2026',     prioridad: 'media',   vence: '—',     estado: 'completado' },
  { id: 5, empresa: 'Grupo Inversiones Norte',  tarea: 'Retención en la Fuente — Mayo',       prioridad: 'baja',    vence: '—',     estado: 'completado' },
]

// ─── Helpers ────────────────────────────────────────────────────────────────
const prioridadColor: Record<string, string> = {
  urgente: '#ff003c', alta: '#f59e0b', media: '#00e5ff', baja: '#8a2be2'
}
const estadoEmpresa: Record<string, string> = {
  'Al día': '#22c55e', 'Pendiente': '#f59e0b', 'Urgente': '#ff003c'
}

function StatCard({ icon, label, value, sub, color = '#00e5ff' }: {
  icon: React.ReactNode; label: string; value: string | number; sub?: string; color?: string
}) {
  return (
    <motion.div whileHover={{ y: -3 }} style={{
      background: 'rgba(26,29,45,0.9)', border: `1px solid ${color}25`,
      borderRadius: 12, padding: '20px 24px', position: 'relative', overflow: 'hidden'
    }}>
      <div style={{ position: 'absolute', top: 0, right: 0, width: 64, height: 64, background: `${color}0a`, borderRadius: '0 0 0 100%' }} />
      <div style={{ color, marginBottom: 12, opacity: 0.9 }}>{icon}</div>
      <div style={{ fontSize: 32, fontWeight: 800, color: '#fff', lineHeight: 1, marginBottom: 6 }}>{value}</div>
      <div style={{ fontSize: 12, color: '#9ca3af', fontWeight: 500 }}>{label}</div>
      {sub && <div style={{ fontSize: 11, color, marginTop: 6, opacity: 0.8 }}>{sub}</div>}
    </motion.div>
  )
}

function NeonBar({ value, color = '#00e5ff' }: { value: number; color?: string }) {
  return (
    <div style={{ background: 'rgba(255,255,255,0.05)', height: 5, borderRadius: 99, overflow: 'hidden' }}>
      <div style={{ width: `${value}%`, height: '100%', background: `linear-gradient(90deg, ${color}, #8a2be2)`, borderRadius: 99 }} />
    </div>
  )
}

// ─── Pantalla Dashboard ─────────────────────────────────────────────────────
function Dashboard() {
  const t = useT()
  const d = t.dashboard
  const [busqueda, setBusqueda] = useState('')
  const { empresas } = useEmpresas()
  const totalPendientes = TAREAS_RECIENTES.filter(t => t.estado === 'pendiente').length
  const totalCompletadas = TAREAS_RECIENTES.filter(t => t.estado === 'completado').length
  const empleadosOnline = EMPLEADOS.filter(e => e.online).length

  const tareasFiltradas = TAREAS_RECIENTES.filter(t =>
    t.empresa.toLowerCase().includes(busqueda.toLowerCase()) ||
    t.tarea.toLowerCase().includes(busqueda.toLowerCase())
  )
  const empresasFiltradas = empresas.filter(e =>
    e.nombre.toLowerCase().includes(busqueda.toLowerCase()) ||
    e.ruc.includes(busqueda)
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>

      {/* Barra de búsqueda */}
      <div style={{ position: 'relative' }}>
        <Search size={16} style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', color: '#4b5563' }} />
        <input
          type="text"
          placeholder={d.buscar}
          value={busqueda}
          onChange={e => setBusqueda(e.target.value)}
          style={{
            width: '100%', boxSizing: 'border-box',
            background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(0,229,255,0.18)',
            borderRadius: 10, padding: '13px 16px 13px 44px',
            color: '#e0e0e0', fontSize: 14, outline: 'none',
            transition: 'border-color 0.2s',
          }}
          onFocus={e => e.target.style.borderColor = 'rgba(0,229,255,0.5)'}
          onBlur={e => e.target.style.borderColor = 'rgba(0,229,255,0.18)'}
        />
      </div>

      {/* Tarjetas de resumen */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
        <StatCard icon={<Building2 size={22} />} label={d.empresasCartera} value={empresas.length} sub={`${empresas.filter(e => e.estado === 'Al día').length} ${d.alDia}`} color="#00e5ff" />
        <StatCard icon={<ClipboardList size={22} />} label={d.trabajosPend} value={totalPendientes} sub={d.urgenteHoy} color="#f59e0b" />
        <StatCard icon={<CheckCircle2 size={22} />} label={d.completadosMes} value={totalCompletadas + 38} sub={d.vsMesAnterior} color="#22c55e" />
        <StatCard icon={<Users size={22} />} label={d.empleadosConect} value={`${empleadosOnline}/${EMPLEADOS.length}`} sub={`${EMPLEADOS.length - empleadosOnline} ${d.desconectados}`} color="#8a2be2" />
      </div>

      {/* Fila inferior: Tareas + Empleados */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 20 }}>

        {/* Tabla de trabajos */}
        <div style={{ background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(0,229,255,0.12)', borderRadius: 12, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(0,229,255,0.08)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ color: '#fff', fontWeight: 700, fontSize: 14, letterSpacing: '0.05em' }}>{d.trabajosRecientes}</h2>
            <span style={{ fontSize: 11, color: '#4b5563' }}>{d.encabezado}</span>
          </div>

          {(busqueda ? tareasFiltradas : TAREAS_RECIENTES).map(t => (
            <div key={t.id} style={{
              display: 'flex', alignItems: 'center', gap: 14, padding: '14px 20px',
              borderBottom: '1px solid rgba(255,255,255,0.04)', transition: 'background 0.15s',
              cursor: 'pointer',
            }}
              onMouseEnter={e => (e.currentTarget.style.background = 'rgba(0,229,255,0.03)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
            >
              {/* Icono de estado */}
              {t.estado === 'completado'
                ? <CheckCircle2 size={16} style={{ color: '#22c55e', flexShrink: 0 }} />
                : <Clock size={16} style={{ color: prioridadColor[t.prioridad], flexShrink: 0 }} />
              }

              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: '#fff', fontSize: 13, fontWeight: 600, marginBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.tarea}</div>
                <div style={{ color: '#6b7280', fontSize: 11 }}>{t.empresa}</div>
              </div>

              {t.estado === 'pendiente' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                  <span style={{ color: prioridadColor[t.prioridad], fontSize: 10, fontWeight: 700, border: `1px solid ${prioridadColor[t.prioridad]}40`, padding: '2px 8px', borderRadius: 4, background: `${prioridadColor[t.prioridad]}12`, textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                    {t.prioridad}
                  </span>
                  <span style={{ color: '#6b7280', fontSize: 11 }}>{d.vence} {t.vence}</span>
                </div>
              )}

              {t.estado === 'completado' && (
                <span style={{ color: '#22c55e', fontSize: 11, fontWeight: 600 }}>{d.completado}</span>
              )}
            </div>
          ))}
        </div>

        {/* Panel de empleados */}
        <div style={{ background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(138,43,226,0.18)', borderRadius: 12, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(138,43,226,0.1)' }}>
            <h2 style={{ color: '#fff', fontWeight: 700, fontSize: 14, letterSpacing: '0.05em' }}>{t.dashboard.estadoEquipo}</h2>
          </div>
          {EMPLEADOS.map(emp => (
            <div key={emp.id} style={{ padding: '14px 18px', borderBottom: '1px solid rgba(255,255,255,0.04)', display: 'flex', alignItems: 'center', gap: 12 }}>
              {/* Avatar */}
              <div style={{ position: 'relative', flexShrink: 0 }}>
                <div style={{ width: 38, height: 38, borderRadius: '50%', background: emp.online ? 'rgba(0,229,255,0.12)' : 'rgba(255,255,255,0.05)', border: `2px solid ${emp.online ? '#00e5ff40' : '#ffffff10'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: emp.online ? '#00e5ff' : '#6b7280' }}>
                  {emp.avatar}
                </div>
                <div style={{ position: 'absolute', bottom: 0, right: 0, width: 10, height: 10, borderRadius: '50%', background: emp.online ? '#22c55e' : '#374151', border: '2px solid #1a1d2d', boxShadow: emp.online ? '0 0 6px #22c55e' : 'none' }} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: '#e0e0e0', fontWeight: 600, fontSize: 12 }}>{emp.nombre}</div>
                <div style={{ color: '#6b7280', fontSize: 10, marginBottom: 2 }}>{emp.rol}</div>
                {emp.online && <div style={{ color: '#4b5563', fontSize: 10, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{emp.tarea}</div>}
              </div>
              <div style={{ flexShrink: 0 }}>
                <span style={{ fontSize: 10, fontWeight: 700, color: emp.online ? '#22c55e' : '#6b7280', letterSpacing: '0.1em' }}>
                  {emp.online ? t.dashboard.enLinea : t.dashboard.fuera}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Resumen por empresa */}
      {!busqueda && (
        <div style={{ background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(0,229,255,0.12)', borderRadius: 12, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(0,229,255,0.08)' }}>
            <h2 style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}>{t.dashboard.estadoEmpresa}</h2>
          </div>
          <div style={{ padding: '4px 0' }}>
            {empresas.map(e => (
              <div key={e.id} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '12px 20px', borderBottom: '1px solid rgba(255,255,255,0.03)', cursor: 'pointer', transition: 'background 0.15s' }}
                onMouseEnter={ev => (ev.currentTarget.style.background = 'rgba(0,229,255,0.03)')}
                onMouseLeave={ev => (ev.currentTarget.style.background = 'transparent')}
              >
                <Building2 size={15} style={{ color: '#4b5563', flexShrink: 0 }} />
                <div style={{ flex: 1 }}>
                  <div style={{ color: '#e0e0e0', fontWeight: 600, fontSize: 13 }}>{e.nombre}</div>
                  <div style={{ color: '#6b7280', fontSize: 10 }}>RUC: {e.ruc}</div>
                </div>
                <div style={{ width: 140 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#9ca3af', marginBottom: 4 }}>
                    <span>{t.dashboard.avance}</span><span>{e.salud}%</span>
                  </div>
                  <NeonBar value={e.salud} color={e.salud > 70 ? '#22c55e' : e.salud > 50 ? '#f59e0b' : '#ff003c'} />
                </div>
                <div style={{ textAlign: 'center', minWidth: 70 }}>
                  <div style={{ fontSize: 16, fontWeight: 800, color: '#f59e0b' }}>{e.pendientes}</div>
                  <div style={{ fontSize: 10, color: '#6b7280' }}>{t.dashboard.pendientesLower}</div>
                </div>
                <div style={{ textAlign: 'center', minWidth: 70 }}>
                  <div style={{ fontSize: 16, fontWeight: 800, color: '#22c55e' }}>{e.completados}</div>
                  <div style={{ fontSize: 10, color: '#6b7280' }}>{t.dashboard.completadosLower}</div>
                </div>
                <span style={{ fontSize: 10, fontWeight: 700, color: estadoEmpresa[e.estado], border: `1px solid ${estadoEmpresa[e.estado]}40`, background: `${estadoEmpresa[e.estado]}12`, padding: '3px 10px', borderRadius: 4, letterSpacing: '0.1em', minWidth: 64, textAlign: 'center' }}>
                  {e.estado === 'Al día' ? t.empresas.estadosData.alDia.toUpperCase() : 
                   e.estado === 'Pendiente' ? t.empresas.estadosData.pendiente.toUpperCase() :
                   e.estado === 'Urgente' ? t.empresas.estadosData.urgente.toUpperCase() : e.estado.toUpperCase()}
                </span>
                <ChevronRight size={14} style={{ color: '#4b5563', flexShrink: 0 }} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Resultados de búsqueda de empresa */}
      {busqueda && empresasFiltradas.length > 0 && (
        <div style={{ background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(0,229,255,0.12)', borderRadius: 12, padding: 16 }}>
          <h3 style={{ color: '#9ca3af', fontSize: 11, letterSpacing: '0.2em', textTransform: 'uppercase', marginBottom: 12 }}>{t.dashboard.empresasEncontradas}</h3>
          {empresasFiltradas.map(e => (
            <div key={e.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 8, background: 'rgba(0,229,255,0.05)', marginBottom: 8 }}>
              <Building2 size={15} style={{ color: '#00e5ff' }} />
              <span style={{ color: '#fff', fontWeight: 600, fontSize: 13 }}>{e.nombre}</span>
              <span style={{ color: '#6b7280', fontSize: 11 }}>{e.ruc}</span>
              <span style={{ marginLeft: 'auto', color: estadoEmpresa[e.estado], fontSize: 11, fontWeight: 700 }}>{e.estado}</span>
            </div>
          ))}
        </div>
      )}

      {/* ── Activos del Estudio ─────────────────────── */}
      {!busqueda && <ActivosEstudio />}
    </div>
  )
}

// ─── Componente Layout Principal ─────────────────────────────────────────────
function App() {
  const { logout, currentUser } = useAuth()
  const { config, updateConfig } = useConfig()
  const { addNotif } = useNotif()
  const { empresas, activeEmpresaId, setActiveEmpresaId } = useEmpresas()
  const [activeTab, setActiveTab] = useState<TabId>('dashboard')
  const t = useT()

  // Auto-Update state
  const [updateInfo, setUpdateInfo] = useState<{ version: string; releaseNotes: string } | null>(null)
  const [updateProgress, setUpdateProgress] = useState<number | null>(null)
  const [updateInstalling, setUpdateInstalling] = useState(false)

  // Licensing & Trial State
  const [licensePlan, setLicensePlan] = useState<string>('trial') // trial, basico, pro, beta_lifetime
  const [showTrialModal, setShowTrialModal] = useState(false)
  const [trialEmail, setTrialEmail] = useState('')

  useEffect(() => {
    // 7-day trial logic with Hardware ID simulation
    // En producción (Electron) usaremos: const machineId = await electron.getMachineId()
    const machineId = 'HWID-SIMULATED-12345'
    
    let launchDate = localStorage.getItem(`maki_first_launch_${machineId}`)
    const savedPlan = localStorage.getItem('maki_plan')

    if (!launchDate) {
      launchDate = Date.now().toString()
      localStorage.setItem(`maki_first_launch_${machineId}`, launchDate)
    }

    if (savedPlan) {
      setLicensePlan(savedPlan)
    } else {
      const daysPassed = (Date.now() - parseInt(launchDate)) / (1000 * 60 * 60 * 24)
      if (daysPassed >= 7) {
        setShowTrialModal(true) // Trial expired, force email registration
      }
    }
  }, [])

  const handleRegisterTrial = () => {
    if (!trialEmail.includes('@')) {
      alert('Ingresa un correo válido')
      return
    }
    localStorage.setItem('maki_plan', 'Básico (Gratis)')
    localStorage.setItem('maki_email', trialEmail)
    setLicensePlan('Básico (Gratis)')
    setShowTrialModal(false)
    addNotif({ type: 'sistema', title: 'Registro exitoso', message: 'Ahora usas el plan Básico.', icon: '✅' })
  }

  useEffect(() => {
    const electron = (window as any).makiElectron
    if (!electron) return
    electron.onUpdateProgress((percent: number) => setUpdateProgress(percent))
    electron.onUpdateReady((info: { version: string; releaseNotes: string }) => {
      setUpdateProgress(null)
      setUpdateInfo(info)
    })
    return () => { electron.removeUpdateListeners?.() }
  }, [])

  // Aplicar Modo Discreto y Tema global
  useEffect(() => {
    document.body.className = `${config.tema === 'hc' ? 'theme-hc' : ''} ${config.modoDiscreto ? 'modo-discreto' : ''}`
  }, [config.tema, config.modoDiscreto])

  // Inyectar alertas de inventario al iniciar
  useEffect(() => {
    const ACTIVOS = [
      { nombre: 'Laptop del Director', proximoMantenimiento: new Date(Date.now() + 15 * 86400000).toISOString(), fechaAdquisicion: '2022-03-15', vidaUtilAnios: 5 },
      { nombre: 'Impresora Multifunción', proximoMantenimiento: new Date(Date.now() - 5 * 86400000).toISOString(), fechaAdquisicion: '2023-01-08', vidaUtilAnios: 5 },
      { nombre: 'Computadora Contable', proximoMantenimiento: new Date(Date.now() + 45 * 86400000).toISOString(), fechaAdquisicion: new Date(Date.now() - (4.9 * 365.25 * 86400000)).toISOString(), vidaUtilAnios: 5 },
    ]
    ACTIVOS.forEach(a => {
      if (a.proximoMantenimiento) {
        const diasMant = Math.ceil((new Date(a.proximoMantenimiento).getTime() - Date.now()) / 86400000)
        if (diasMant <= 60) {
          addNotif({
            type: 'inventario',
            title: `Mantenimiento: ${a.nombre}`,
            message: diasMant < 0 ? `¡VENCIDO! Riesgo de fallos.` : diasMant === 0 ? `Vence hoy.` : `En ${diasMant} días. Actúa antes de que sea tarde.`,
            icon: diasMant < 0 ? '🔴' : diasMant <= 30 ? '⚠️' : '🔔',
          })
        }
      }
      const diasVida = Math.ceil((new Date(a.fechaAdquisicion).getTime() + a.vidaUtilAnios * 365.25 * 86400000 - Date.now()) / 86400000)
      if (diasVida <= 120) {
        addNotif({
          type: 'inventario',
          title: `Renovación sugerida: ${a.nombre}`,
          message: diasVida < 0 ? 'Vida útil vencida. El equipo puede presentar fallos.' : `Quedan ${diasVida} días de vida útil.`,
          icon: diasVida < 0 ? '🚨' : '🔁',
        })
      }
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const [notifOpen, setNotifOpen] = useState(false)
  const [showConfigModal, setShowConfigModal] = useState(false)
  const [showProfileModal, setShowProfileModal] = useState(false)
  const [userProfile, setUserProfile] = useState({
    nombre: 'Daniel Maki',
    cargo: 'Contador Principal',
    email: 'daniel@makipartner.com',
    avatarUrl: ''
  })

  const activeUser = currentUser || { id: 'local', nombre: 'Despacho Local', email: 'No conectado', role: 'jefe', pin: '' }
  const isJefe = activeUser.role === 'jefe'

  // Tabs visibles según el rol del usuario
  const nt = useT().nav
  const allTabs: { id: TabId; label: string; icon: React.ReactNode; roles: string[] }[] = [
    { id: 'dashboard',      label: nt.dashboard,      icon: <LayoutDashboard size={17} />, roles: ['jefe', 'empleado_full', 'empleado_limitado', 'empleado_inventario', 'empleado_finanzas', 'empleado_rrhh'] },
    { id: 'empresas',       label: nt.empresas,       icon: <Building2 size={17} />,       roles: ['jefe', 'empleado_full', 'empleado_limitado', 'empleado_finanzas'] },
    { id: 'calendario',     label: nt.calendario,     icon: <Calendar size={17} />,        roles: ['jefe', 'empleado_full', 'empleado_finanzas'] },
    { id: 'conciliacion',   label: nt.conciliacion,   icon: <BarChart3 size={17} />,       roles: ['jefe', 'empleado_full', 'empleado_finanzas'] },
    { id: 'documentos',     label: nt.documentos,     icon: <HardDrive size={17} />,       roles: ['jefe', 'empleado_full', 'empleado_finanzas'] },
    { id: 'inventario',     label: nt.inventario,     icon: <Monitor size={17} />,         roles: ['jefe', 'empleado_full', 'empleado_inventario'] },
    { id: 'comunicaciones', label: nt.comunicaciones, icon: <MessageSquare size={17} />,   roles: ['jefe', 'empleado_full', 'empleado_limitado'] },
    { id: 'ia',             label: nt.ia,             icon: <Sparkles size={17} />,        roles: ['jefe', 'empleado_full', 'empleado_finanzas'] },
    { id: 'rrhh',           label: nt.rrhh,           icon: <Users size={17} />,           roles: ['jefe', 'empleado_full', 'empleado_rrhh'] },
    // { id: 'tributaria',     label: 'Tributaria',       icon: <Calculator size={17} />,      roles: ['jefe', 'empleado_full', 'empleado_finanzas'] },
  ]
  
  let tabs = allTabs.filter(t => t.roles.includes(activeUser.role as any))
  
  // Restrict modules based on plan
  if (licensePlan === 'Básico (Gratis)') {
    const allowed = ['dashboard', 'empresas', 'calendario', 'documentos', 'comunicaciones']
    tabs = tabs.filter(t => allowed.includes(t.id))
  }

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard':      return <Dashboard />
      case 'empresas':       return <Empresas onNavigate={setActiveTab} />
      case 'calendario':     return <CalendarioFiscal />
      case 'conciliacion':   return <Conciliacion />
      case 'documentos':     return <FileManager />
      case 'inventario':     return <Inventario />
      case 'comunicaciones': return <Comunicaciones />
      case 'ia':             return <AnalisisIA />
      case 'rrhh':           return <RecursosHumanos />
      case 'tributaria':     return <CalculadoraTributaria />
    }
  }

  return (
    <div style={{
      height: '100vh', width: '100%', display: 'flex',
      background: '#0f111a', color: '#e0e0e0',
      fontFamily: "'Inter', system-ui, sans-serif", overflow: 'hidden'
    }}>
      {/* Fondo decorativo sutil */}
      <div style={{ position: 'fixed', inset: 0, background: 'radial-gradient(ellipse at 15% 50%, rgba(0,229,255,0.03) 0%, transparent 55%), radial-gradient(ellipse at 85% 20%, rgba(138,43,226,0.04) 0%, transparent 55%)', pointerEvents: 'none' }} />

      {/* Sidebar */}
      <aside style={{
        width: 230, background: 'rgba(10,12,16,0.98)',
        borderRight: '1px solid rgba(0,229,255,0.1)',
        display: 'flex', flexDirection: 'column', flexShrink: 0, zIndex: 10
      }}>
        {/* Logo */}
        <div style={{ padding: '22px 20px 18px', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
          <div style={{ fontSize: 10, color: '#00e5ff', letterSpacing: '0.4em', textTransform: 'uppercase', marginBottom: 3, opacity: 0.7 }}>{nt.plataforma}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <img src="/icon.png" alt="Maki Logo" style={{ height: 32, objectFit: 'contain' }} />
            <div style={{ fontSize: 22, fontWeight: 900, background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>MakiPartner</div>
          </div>
          <div style={{ fontSize: 10, color: '#374151', letterSpacing: '0.15em', marginTop: 3 }}>{nt.subtitulo}</div>
        </div>

        {/* Usuario */}
        <button onClick={() => setShowProfileModal(true)} style={{ padding: '16px 18px', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', gap: 10, background: 'transparent', border: 'none', width: '100%', textAlign: 'left', cursor: 'pointer', transition: 'background 0.2s' }} onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.03)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
          <div style={{ width: 36, height: 36, borderRadius: '50%', background: isJefe ? 'rgba(0,229,255,0.1)' : 'rgba(138,43,226,0.1)', border: `2px solid ${isJefe ? 'rgba(0,229,255,0.3)' : 'rgba(138,43,226,0.3)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' }}>
            {isJefe ? <Shield size={16} style={{ color: '#00e5ff' }} /> : <User size={16} style={{ color: '#8a2be2' }} />}
          </div>
          <div>
            <div style={{ color: '#e0e0e0', fontWeight: 700, fontSize: 13 }}>{activeUser.nombre}</div>
            <div style={{ color: '#6b7280', fontSize: 10 }}>{isJefe ? nt.jefe : nt.empleado}</div>
          </div>
        </button>

        {/* Navegación */}
        <nav style={{ flex: 1, padding: '10px 10px', display: 'flex', flexDirection: 'column', gap: 2, overflowY: 'auto' }}>
          {tabs.map(tab => {
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px',
                  borderRadius: 8, border: 'none',
                  background: active ? 'rgba(0,229,255,0.08)' : 'transparent',
                  color: active ? '#00e5ff' : '#9ca3af',
                  cursor: 'pointer', transition: 'all 0.18s',
                  fontSize: 13, fontWeight: active ? 700 : 500,
                  textAlign: 'left', outline: 'none',
                  boxShadow: active ? 'inset 0 0 0 1px rgba(0,229,255,0.2)' : 'none',
                }}
                onMouseEnter={e => { if (!active) e.currentTarget.style.background = 'rgba(255,255,255,0.04)' }}
                onMouseLeave={e => { if (!active) e.currentTarget.style.background = 'transparent' }}
              >
                <span style={{ opacity: active ? 1 : 0.5, transition: 'opacity 0.18s' }}>{tab.icon}</span>
                {tab.label}
              </button>
            )
          })}
        </nav>

        {/* Footer sidebar */}
        <div style={{ padding: '12px 12px 16px', borderTop: '1px solid rgba(255,255,255,0.05)', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', background: 'rgba(34,197,94,0.06)', border: '1px solid rgba(34,197,94,0.15)', borderRadius: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Database size={12} style={{ color: '#22c55e' }} />
              <span style={{ fontSize: 11, color: '#9ca3af' }}>{nt.sincronizado}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#22c55e', boxShadow: '0 0 5px #22c55e' }} />
              <span style={{ fontSize: 10, color: '#22c55e', fontWeight: 700 }}>{nt.activo}</span>
            </div>
          </div>
          <button onClick={logout} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', background: 'transparent', border: 'none', color: '#4b5563', fontSize: 12, cursor: 'pointer', borderRadius: 6, width: '100%', outline: 'none' }}
            onMouseEnter={e => e.currentTarget.style.color = '#ff003c'}
            onMouseLeave={e => e.currentTarget.style.color = '#4b5563'}
          >
            <LogOut size={13} /> {nt.cerrarSesion}
          </button>
        </div>
      </aside>

      {/* Main */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', zIndex: 1 }}>
        {/* Topbar */}
        {/* Banner de Actualización disponible */}
        {updateInfo && !updateInstalling && (
          <motion.div
            initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
            style={{ background: 'linear-gradient(90deg, rgba(0,229,255,0.08), rgba(138,43,226,0.08))', borderBottom: '1px solid rgba(0,229,255,0.2)', padding: '10px 28px', display: 'flex', alignItems: 'center', gap: 16, flexShrink: 0, zIndex: 200 }}
          >
            <Sparkles size={16} style={{ color: '#00e5ff', flexShrink: 0 }} />
            <div style={{ flex: 1 }}>
              <span style={{ color: '#fff', fontWeight: 700, fontSize: 13 }}>Nueva versión {updateInfo.version} lista para instalar</span>
              <span style={{ color: '#9ca3af', fontSize: 12, marginLeft: 10 }}>{String(updateInfo.releaseNotes).slice(0, 80)}{String(updateInfo.releaseNotes).length > 80 ? '...' : ''}</span>
            </div>
            <button
              onClick={() => { setUpdateInstalling(true); (window as any).makiElectron?.installUpdate() }}
              style={{ background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', border: 'none', borderRadius: 8, padding: '7px 18px', color: '#000', fontWeight: 800, fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap' }}
            >
              ⚡ Instalar y Reiniciar
            </button>
            <button onClick={() => setUpdateInfo(null)} style={{ background: 'transparent', border: 'none', color: '#6b7280', cursor: 'pointer', padding: 4 }}>
              <X size={15} />
            </button>
          </motion.div>
        )}
        {updateInstalling && (
          <div style={{ background: 'rgba(0,229,255,0.05)', borderBottom: '1px solid rgba(0,229,255,0.15)', padding: '10px 28px', display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
            <Loader2 size={15} style={{ color: '#00e5ff' }} className="animate-spin" />
            <span style={{ color: '#9ca3af', fontSize: 13 }}>Instalando actualización... La app se reiniciará en segundos.</span>
          </div>
        )}
        {updateProgress !== null && !updateInfo && (
          <div style={{ background: 'rgba(138,43,226,0.04)', borderBottom: '1px solid rgba(138,43,226,0.1)', padding: '8px 28px', display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
            <div style={{ flex: 1, height: 4, background: 'rgba(255,255,255,0.05)', borderRadius: 99, overflow: 'hidden' }}>
              <div style={{ width: `${updateProgress}%`, height: '100%', background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', transition: 'width 0.5s', borderRadius: 99 }} />
            </div>
            <span style={{ color: '#6b7280', fontSize: 11, whiteSpace: 'nowrap' }}>Descargando actualización {updateProgress}%</span>
          </div>
        )}

        <header style={{ position: 'relative', zIndex: 100, height: 58, background: 'rgba(10,12,16,0.8)', borderBottom: '1px solid rgba(0,229,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 28px', flexShrink: 0, backdropFilter: 'blur(8px)' }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <span style={{ color: '#fff', fontWeight: 700, fontSize: 15 }}>
              {tabs.find(t => t.id === activeTab)?.label}
            </span>
            <span style={{ color: '#4b5563', fontSize: 12, marginLeft: 12, marginRight: 24, paddingRight: 24, borderRight: '1px solid rgba(255,255,255,0.1)' }}>
              {new Date().toLocaleDateString(config.pais === 'usa' ? 'en-US' : 'es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </span>
            {/* Global Company Selector */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Globe size={14} color="#9ca3af" />
                <select 
                  value={config.pais} 
                  onChange={e => updateConfig({ pais: e.target.value as any })}
                  style={{ 
                    background: 'transparent', border: 'none', 
                    color: '#d1d5db', fontSize: 13, outline: 'none', cursor: 'pointer' 
                  }}
                >
                  <option value="ecuador" style={{ background: '#1a1d2d' }}>🇪🇨 Ecuador</option>
                  <option value="peru" style={{ background: '#1a1d2d' }}>🇵🇪 Perú</option>
                  <option value="colombia" style={{ background: '#1a1d2d' }}>🇨🇴 Colombia</option>
                  <option value="usa" style={{ background: '#1a1d2d' }}>🇺🇸 USA</option>
                  <option value="mexico" style={{ background: '#1a1d2d' }}>🇲🇽 México</option>
                </select>
              </div>

              <div style={{ width: 1, height: 16, background: 'rgba(255,255,255,0.1)' }} />

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ color: '#9ca3af', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Contexto:</span>
                <select 
                  value={activeEmpresaId || ''} 
                  onChange={e => setActiveEmpresaId(Number(e.target.value))} 
                  style={{ 
                    background: 'rgba(0,229,255,0.05)', border: '1px solid rgba(0,229,255,0.2)', 
                    color: '#fff', fontSize: 13, fontWeight: 600, outline: 'none', cursor: 'pointer', 
                    padding: '4px 8px', borderRadius: 6
                  }}
                >
                  {empresas.map(e => (
                    <option key={e.id} value={e.id} style={{ background: '#1a1d2d' }}>
                      {e.nombre}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, position: 'relative' }}>
            <div style={{ position: 'relative' }}>
              <NotifPanel open={notifOpen} onClose={() => setNotifOpen(o => !o)} />
            </div>
            <button onClick={() => setShowConfigModal(true)} style={{ width: 34, height: 34, borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', color: '#6b7280', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
              <Settings size={15} />
            </button>
          </div>
        </header>

        {/* Contenido */}
        <div style={{ 
          flex: 1, 
          overflowY: ['comunicaciones', 'rrhh', 'calendario'].includes(activeTab) ? 'hidden' : 'auto', 
          padding: ['comunicaciones', 'rrhh'].includes(activeTab) ? 0 : '28px 32px',
          display: 'flex', 
          flexDirection: 'column',
          minHeight: 0
        }}>
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}
            >
              {renderContent()}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      {/* Modal Perfil de Usuario */}
      {showProfileModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} style={{ background: '#1a1d2d', borderRadius: 16, border: '1px solid rgba(0,229,255,0.2)', width: '100%', maxWidth: (isJefe && currentUser) ? 900 : 400, overflow: 'hidden', boxShadow: '0 0 50px rgba(0,0,0,0.5)', display: 'flex', flexDirection: 'column', maxHeight: '90vh' }}>
            <div style={{ padding: '20px 24px', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ color: '#fff', fontSize: 16, fontWeight: 700, margin: 0 }}>{t.app.perfilUsuario}</h2>
              <button onClick={() => setShowProfileModal(false)} style={{ background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            
            {!currentUser ? (
              <div style={{ position: 'relative', overflowY: 'auto' }}>
                <WelcomeScreen inModal onConnect={() => setShowProfileModal(false)} />
              </div>
            ) : (
            <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
              {/* Columna Izquierda: Perfil y Suscripción */}
              <div style={{ width: (isJefe && currentUser) ? 320 : '100%', padding: 24, display: 'flex', flexDirection: 'column', gap: 16, borderRight: (isJefe && currentUser) ? '1px solid rgba(255,255,255,0.05)' : 'none', overflowY: 'auto' }}>
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}>
                  <div style={{ position: 'relative' }}>
                    <div style={{ width: 80, height: 80, borderRadius: '50%', background: 'rgba(0,229,255,0.1)', border: '2px solid rgba(0,229,255,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                      {userProfile.avatarUrl ? <img src={userProfile.avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (isJefe ? <Shield size={40} style={{ color: '#00e5ff' }} /> : <User size={40} style={{ color: '#8a2be2' }} />)}
                    </div>
                    <label style={{ position: 'absolute', bottom: 0, right: -4, background: '#00e5ff', width: 28, height: 28, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#000', cursor: 'pointer', boxShadow: '0 2px 5px rgba(0,0,0,0.5)' }}>
                      <Camera size={14} />
                      <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          const url = URL.createObjectURL(e.target.files[0])
                          setUserProfile(p => ({ ...p, avatarUrl: url }))
                        }
                      }} />
                    </label>
                  </div>
                </div>
                
                <div>
                  <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, fontWeight: 600, marginBottom: 6 }}>{t.app.nombres}</label>
                  <input type="text" value={activeUser.nombre} readOnly style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(15,17,26,0.9)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '10px 12px', color: '#fff', fontSize: 13, outline: 'none' }} />
                </div>
                <div>
                  <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, fontWeight: 600, marginBottom: 6 }}>{t.app.rol}</label>
                  <input type="text" value={activeUser.role.replace('_', ' ').toUpperCase()} readOnly style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(15,17,26,0.9)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '10px 12px', color: '#fff', fontSize: 13, outline: 'none' }} />
                </div>
                <div>
                  <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, fontWeight: 600, marginBottom: 6 }}>{t.app.correo}</label>
                  <input type="email" value={activeUser.email} readOnly style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(15,17,26,0.9)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: 8, padding: '10px 12px', color: '#6b7280', fontSize: 13, outline: 'none', cursor: 'not-allowed' }} />
                </div>

                {isJefe && (
                  <div style={{ marginTop: 8, padding: 16, borderRadius: 12, background: 'linear-gradient(135deg, rgba(0,229,255,0.05), rgba(138,43,226,0.05))', border: '1px solid rgba(0,229,255,0.2)' }}>
                    <h3 style={{ margin: '0 0 12px 0', fontSize: 12, color: '#00e5ff', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t.app.suscripcion}</h3>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                      <span style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}>{t.app.plan}</span>
                      <span style={{ fontSize: 11, background: 'rgba(34,197,94,0.15)', color: '#22c55e', padding: '2px 8px', borderRadius: 4, fontWeight: 700 }}>{t.app.activo}</span>
                    </div>
                    <div style={{ fontSize: 11, color: '#9ca3af' }}>{t.app.venceEl} 24 Nov 2026</div>
                  </div>
                )}
                
                <div style={{ marginTop: 'auto' }}>
                  <button onClick={() => { logout(); setShowProfileModal(false) }} style={{ width: '100%', padding: 12, background: 'rgba(255,0,60,0.1)', border: '1px solid rgba(255,0,60,0.3)', borderRadius: 8, color: '#ff003c', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
                    {t.app.desconectar}
                  </button>
                </div>
              </div>

              {/* Columna Derecha: Equipo (Solo para el Jefe) */}
              {isJefe && currentUser && (
                <div style={{ flex: 1, overflowY: 'auto', background: 'rgba(10,12,16,0.5)', padding: 20 }}>
                  <GestionEquipo />
                </div>
              )}
            </div>
            )}
          </motion.div>
        </div>
      )}

      {/* Modal Configuración */}
      <AnimatePresence>
        {showConfigModal && (
          <Configuracion onClose={() => setShowConfigModal(false)} />
        )}
      </AnimatePresence>

      {/* Modal Fin de Prueba 7 Días */}
      <AnimatePresence>
        {showTrialModal && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(10px)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <motion.div initial={{ scale: 0.95 }} animate={{ scale: 1 }} style={{ background: '#18181b', padding: 40, borderRadius: 16, border: '1px solid #27272a', maxWidth: 450, width: '100%', textAlign: 'center' }}>
              <div style={{ fontSize: 40, marginBottom: 16 }}>⏳</div>
              <h2 style={{ fontSize: 24, fontWeight: 800, marginBottom: 12, color: '#fff' }}>{t.app.pruebaFinalizo}</h2>
              <p style={{ color: '#a1a1aa', fontSize: 14, marginBottom: 24, lineHeight: 1.5 }} dangerouslySetInnerHTML={{ __html: t.app.pruebaDesc }} />
              
              <div style={{ marginBottom: 24, textAlign: 'left' }}>
                <label style={{ display: 'block', marginBottom: 8, fontSize: 13, color: '#a1a1aa' }}>{t.app.correo}</label>
                <input 
                  type="email" 
                  value={trialEmail}
                  onChange={e => setTrialEmail(e.target.value)}
                  placeholder="tu@correo.com"
                  style={{ width: '100%', padding: 12, background: '#09090b', border: '1px solid #27272a', borderRadius: 8, color: '#fff', outline: 'none' }}
                />
              </div>

              <button 
                onClick={handleRegisterTrial}
                style={{ width: '100%', padding: 14, background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', color: '#000', fontWeight: 800, border: 'none', borderRadius: 8, cursor: 'pointer' }}
              >
                {t.app.continuarGratis}
              </button>
              
              <div style={{ marginTop: 16, fontSize: 12, color: '#6b7280' }}>
                {t.app.quieresFunciones}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  )
}

// ─── Root con Providers ──────────────────────────────────────────
export function AppRoot() {
  return (
    <EmpresasProvider>
      <AuthProvider>
        <ConfigProvider>
          <NotifProvider>
            <App />
          </NotifProvider>
        </ConfigProvider>
      </AuthProvider>
    </EmpresasProvider>
  )
}
