import { useState, useEffect, useRef } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  Search, Settings,
  Monitor, LayoutDashboard, User,
  Building2, BarChart3, LogOut,
  X, Camera, ClipboardList, Sparkles, Smartphone,
  CheckCircle2, Database, ChevronRight, Users, Shield, Calendar, Loader2, Globe, RefreshCw,
  Copy, Check, Eye, EyeOff, Save, CreditCard
} from 'lucide-react'
import { copyToClipboard } from './utils/clipboard'
import { motion, AnimatePresence } from 'framer-motion'
import { useT } from './context/i18nContext'
import Empresas from './Empresas'
import Conciliacion from './Conciliacion'
import ArchivosHub from './ArchivosHub'
import InventarioIntegral from './InventarioIntegral'
import CobrosPagos from './CobrosPagos'

import { NotifProvider, useNotif } from './context/NotifContext'
import NotifPanel from './NotifPanel'
import Configuracion from './Configuracion'
import { ConfigProvider, useConfig } from './context/ConfigContext'

import RecursosHumanos from './RecursosHumanos'
import ActivosEstudio from './ActivosEstudio'
import { AuthProvider, useAuth } from './context/AuthContext'
import { MakiBridgeProvider } from './context/MakiBridgeContext'
import { LanP2PProvider, useLanP2P } from './context/LanP2PContext'
import { EmpresasProvider, useEmpresas } from './context/EmpresasContext'
import { FilesProvider } from './context/FilesContext'
import WelcomeScreen from './WelcomeScreen'
import GestionEquipo from './GestionEquipo'
import GeminiCopilot from './GeminiCopilot'
import CalculadoraTributaria from './CalculadoraTributaria'
import CalendarioFiscal from './CalendarioFiscal'
import { syncEmpresasToCloud, syncDeadlinesToCloud, listenToMobileScans, listenToMobileLotes, listenToMobileEmpresas, listenToMobileVencimientos, markMobileVencimientoProcessed, markMobileEmpresaProcessed, markScanProcessed, type MobileScanItem, type MobileLoteItem } from './services/mobileRelay'
import MobilePairingModal from './components/MobilePairingModal'
import { listenToRemoteConciliaciones, type RemoteConciliacionItem } from './services/remoteConciliator'
import { ErrorBoundary } from './components/ErrorBoundary'
import SeniorAgentPanel from './components/SeniorAgentPanel'
import { iniciarScheduler } from './services/agentScheduler'
import { db } from './db/database'
import { registrarBorradorEscaneoMovil } from './services/mobileInvoiceAccounting'

// ─── Tipos ─────────────────────────────────────────────────────────────────
type TabId = 'dashboard' | 'empresas' | 'calendario' | 'conciliacion' | 'archivos' | 'archivero' | 'documentos' | 'inventario' | 'comunicaciones' | 'rrhh' | 'equipo' | 'tributaria' | 'agente' | 'cobros'

// ─── Mock data eliminado — todos los datos vienen de la BD ─────────────────

// ─── Helpers ────────────────────────────────────────────────────────────────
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
  const { empresas, activeEmpresaId } = useEmpresas()
  const { team } = useAuth()

  // Datos reales: equipo del despacho
  const empleados = team.map(u => ({
    id: u.id,
    nombre: u.nombre,
    rol: u.role === 'jefe' ? 'Jefe del Despacho' : 'Colaborador',
    online: false,
    avatar: (u.nombre || '?').split(' ').map((p: string) => p[0]).join('').slice(0, 2).toUpperCase(),
    tarea: '—'
  }))

  // Tareas y asientos reales desde la base de datos local
  const [totalPendientes, setTotalPendientes] = useState(0)
  const [totalCompletadas, setTotalCompletadas] = useState(0)
  const empleadosOnline = 0

  useEffect(() => {
    async function loadContables() {
      try {
        if (activeEmpresaId === null || activeEmpresaId === undefined || activeEmpresaId === '') {
          setTotalPendientes(0)
          setTotalCompletadas(0)
          return
        }
        const empresaId = String(activeEmpresaId)
        const asientosEmpresa = await db.asientosContables.where('empresaId').equals(empresaId).toArray()
        const p = asientosEmpresa.filter(asiento => asiento.estado === 'borrador').length
        const c = asientosEmpresa.filter(asiento => asiento.estado === 'asentado').length
        setTotalPendientes(p)
        setTotalCompletadas(c)
      } catch (err) {
        console.warn('Error fetching counts:', err)
      }
    }
    loadContables()
    const handleReload = () => loadContables()
    window.addEventListener('maki_db_reload', handleReload)
    window.addEventListener('maki_buzon_procesado', handleReload)
    return () => {
      window.removeEventListener('maki_db_reload', handleReload)
      window.removeEventListener('maki_buzon_procesado', handleReload)
    }
  }, [activeEmpresaId])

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
        <StatCard icon={<CheckCircle2 size={22} />} label={d.completadosMes} value={totalCompletadas} sub={d.vsMesAnterior} color="#22c55e" />
        <StatCard icon={<Users size={22} />} label={d.empleadosConect} value={`${empleadosOnline}/${empleados.length}`} sub={`${empleados.length - empleadosOnline} ${d.desconectados}`} color="#8a2be2" />
      </div>

      {/* Fila inferior: Tareas + Empleados */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 20 }}>

        {/* Tabla de trabajos — vacía hasta que se creen tareas reales */}
        <div style={{ background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(0,229,255,0.12)', borderRadius: 12, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(0,229,255,0.08)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ color: '#fff', fontWeight: 700, fontSize: 14, letterSpacing: '0.05em' }}>{d.trabajosRecientes}</h2>
            <span style={{ fontSize: 11, color: '#4b5563' }}>{d.encabezado}</span>
          </div>
          <div style={{ padding: '40px 20px', textAlign: 'center', color: '#4b5563', fontSize: 13 }}>
            <ClipboardList size={32} style={{ marginBottom: 12, opacity: 0.25 }} />
            <div>Las tareas pendientes aparecerán aquí cuando las crees desde Conciliación o Calendario</div>
          </div>
        </div>

        {/* Panel de equipo real */}
        <div style={{ background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(138,43,226,0.18)', borderRadius: 12, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(138,43,226,0.1)' }}>
            <h2 style={{ color: '#fff', fontWeight: 700, fontSize: 14, letterSpacing: '0.05em' }}>{t.dashboard.estadoEquipo}</h2>
          </div>
          {empleados.length === 0 ? (
            <div style={{ padding: '28px 20px', textAlign: 'center', color: '#4b5563', fontSize: 13 }}>
              <Users size={28} style={{ marginBottom: 10, opacity: 0.3 }} />
              <div>Aún no hay colaboradores registrados</div>
            </div>
          ) : empleados.map(emp => (
            <div key={emp.id} style={{ padding: '14px 18px', borderBottom: '1px solid rgba(255,255,255,0.04)', display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ position: 'relative', flexShrink: 0 }}>
                <div style={{ width: 38, height: 38, borderRadius: '50%', background: 'rgba(255,255,255,0.05)', border: '2px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: '#9ca3af' }}>
                  {emp.avatar}
                </div>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: '#e0e0e0', fontWeight: 600, fontSize: 12 }}>{emp.nombre}</div>
                <div style={{ color: '#6b7280', fontSize: 10 }}>{emp.rol}</div>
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
      {!busqueda && activeEmpresaId !== null && activeEmpresaId !== undefined && activeEmpresaId !== '' && <ActivosEstudio empresaId={Number(activeEmpresaId) || undefined} />}
    </div>
  )
}

// ─── Componente Layout Principal ─────────────────────────────────────────────
function App() {
  const { isConnected: p2pConnected, connectToHost } = useLanP2P()
  const { logout, currentUser, isHost, updateUser } = useAuth()
  const { config, updateConfig } = useConfig()
  const { addNotif } = useNotif()
  const { empresas, activeEmpresaId, setActiveEmpresaId, addEmpresa, updateEmpresa, isLoading: empresasLoading } = useEmpresas()
  const eventosFiscalesActuales = useLiveQuery(() => db.eventosFiscales.toArray(), []) || []
  const addEmpresaRef = useRef(addEmpresa)
  const updateEmpresaRef = useRef(updateEmpresa)
  const processedMobileEmpresaIds = useRef(new Set<string>())
  addEmpresaRef.current = addEmpresa
  updateEmpresaRef.current = updateEmpresa
  const [activeTab, setActiveTab] = useState<TabId>('dashboard')
  const t = useT()

  // Auto-Update state
  const [updateInfo, setUpdateInfo] = useState<{ version: string; releaseNotes: string } | null>(null)
  const [updateProgress, setUpdateProgress] = useState<number | null>(null)
  const [updateInstalling, setUpdateInstalling] = useState(false)

  // Licensing & Trial State — Tecont: Edición Libre y Vitalicia (Sin llaves ni cobros)
  const [licensePlan, setLicensePlan] = useState<string>('Pro (Vitalicio)')
  const [showTrialModal, setShowTrialModal] = useState(false)
  const [trialEmail, setTrialEmail] = useState('')


  useEffect(() => {
    // Tecont: Siempre desbloqueado permanentemente como Pro Vitalicio
    localStorage.setItem('maki_plan', 'Pro (Vitalicio)')
    setLicensePlan('Pro (Vitalicio)')
  }, [])

  // GAP 7 — Agente Proactivo: revision diaria al iniciar la app
  useEffect(() => {
    iniciarScheduler((notif) => {
      addNotif({
        type: (notif.type === 'alerta' ? 'sistema' : notif.type === 'exito' ? 'sistema' : 'sistema') as any,
        title: notif.title,
        message: notif.message,
        icon: notif.icon,
      })
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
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

  // ─── Sincronización con MakiPartner Mobile (Firebase) ────────────────────────
  useEffect(() => {
    if (!currentUser?.codigoDespacho || empresasLoading) return
    const codigo = currentUser.codigoDespacho

    // 1. Sincronizar catálogo ligero de empresas con el móvil
    if (empresas && empresas.length > 0) {
      syncEmpresasToCloud(codigo, empresas)
    }

    // 2. Escuchar comprobantes escaneados individuales desde el celular
    //    → Auto-genera Asiento Contable Borrador en la BD local y marca el escaneo como procesado
    const unsubScans = listenToMobileScans(codigo, async (scan: MobileScanItem) => {
      addNotif({
        type: 'sistema',
        title: '📸 Comprobante Móvil Recibido',
        message: `${scan.tipoComprobante || 'Factura'} - ${scan.empresaNombre || scan.ruc || 'Cliente'} ($${scan.total?.toFixed(2) || '0.00'})`,
        icon: '📱'
      })

      // ── Ingesta contable móvil validada ──
      try {
        const resultado = await registrarBorradorEscaneoMovil(scan)

        if (!resultado.ok || !resultado.asientoId) {
          // Mantener el escaneo pendiente para corregir sus datos en lugar de
          // marcar como procesada una factura que no llegó al Libro Diario.
          addNotif({
            type: 'sistema',
            title: '⚠️ Comprobante pendiente de revisión',
            message: resultado.mensaje,
            icon: '⚠️'
          })
        } else {
          // Solo se marca como procesado cuando hay un asiento guardado
          // o se detecta el comprobante duplicado de forma segura.
          await markScanProcessed(codigo, scan.id, 'procesado', resultado.asientoId)
          addNotif({
            type: 'sistema',
            title: resultado.duplicado ? 'Comprobante ya registrado' : 'Borrador contable creado',
            message: resultado.mensaje,
            icon: resultado.duplicado ? 'ℹ️' : '✅'
          })
        }
      } catch (e) {
        const detalle = e instanceof Error ? e.message : String(e)
        console.warn('[App] Error creando asiento desde escaneo móvil:', e)
        addNotif({
          type: 'sistema',
          title: '⚠️ Comprobante pendiente de revisión',
          message: detalle,
          icon: '⚠️'
        })
      }

      window.dispatchEvent(new CustomEvent('maki_mobile_scan_received', { detail: scan }))
    })

    // 3. Escuchar combos de fotos (Lotes ZIP) empaquetados desde el celular
    const unsubLotes = listenToMobileLotes(codigo, (lote: MobileLoteItem) => {
      const sizeMB = lote.zipSizeBytes ? ` (${(lote.zipSizeBytes / 1_048_576).toFixed(1)} MB)` : ''
      addNotif({
        type: 'sistema',
        title: '📦 Combo de Fotos Móvil Recibido',
        message: `Lote ZIP con ${lote.totalPhotos} fotos${sizeMB} de ${lote.uploadedBy || 'el móvil'}.`,
        icon: '📦'
      })
      window.dispatchEvent(new CustomEvent('maki_mobile_lote_received', { detail: lote }))
    })

    // 4. Escuchar solicitudes de conciliación enviadas desde el celular
    const unsubConcil = listenToRemoteConciliaciones(codigo, (item: RemoteConciliacionItem) => {
      addNotif({
        type: 'sistema',
        title: '⚖️ Conciliación Móvil Procesada',
        message: `Reporte Excel generado para ${item.empresaNombre}. Enviado al celular.`,
        icon: '📊'
      })
      window.dispatchEvent(new CustomEvent('maki_remote_conciliacion_done', { detail: item }))
    })

    // 5. Escuchar empresas nuevas creadas desde el celular
    const unsubEmp = listenToMobileEmpresas(codigo, (empData: any) => {
      void (async () => {
        const mobileId = String(empData.id || '')
        const ruc = String(empData.ruc || '').replace(/\D/g, '')
        if ((ruc.length !== 13 && ruc.length !== 10) || /^0+$/.test(ruc) || ruc === '0000000001') {
          addNotif({ type: 'sistema', title: 'Empresa móvil pendiente', message: 'La empresa recibida no tiene un RUC o cédula fiscal válido; corrige el dato en el móvil antes de incorporarla.', icon: '⚠️' })
          return
        }
        if (!mobileId || processedMobileEmpresaIds.current.has(mobileId)) return
        processedMobileEmpresaIds.current.add(mobileId)
        try {
          const duplicada = empresas.find(empresa => String(empresa.ruc || '').replace(/\D/g, '') === ruc)
          const idMovil = Number(mobileId)
          let idEmpresa = Number.isSafeInteger(idMovil) && idMovil > 0 ? idMovil : Date.now()
          while (empresas.some(empresa => String(empresa.id) === String(idEmpresa))) idEmpresa += 1
          const nuevaEmpresa = {
            id: idEmpresa,
            nombre: empData.razonSocial || empData.nombre || 'Empresa móvil',
            ruc,
            tipo: empData.tipo || 'General',
            sector: empData.sector || '',
            categoriaNegocio: empData.categoriaNegocio || '',
            responsable: empData.responsable || empData.representanteLegal || '',
            email: empData.email || '',
            telefono: empData.telefono || '',
            ciudad: empData.ciudad || '',
            fechaInicio: empData.fechaInicio || new Date().toISOString().slice(0, 10),
            estado: empData.estado || 'Al día',
            salud: 100,
            pendientes: 0,
            completados: 0,
            ultimaActividad: 'Recibida desde móvil',
            regimen: empData.regimen || 'Régimen General',
            obligadoContabilidad: empData.obligadoContabilidad ?? false,
            responsabilidadesTributarias: empData.responsabilidadesTributarias,
            esContribuyenteEspecial: empData.esContribuyenteEspecial ?? null,
            esAgenteRetencion: empData.esAgenteRetencion ?? null,
            esSectorPublico: empData.esSectorPublico ?? null,
            domicilioGalapagos: empData.domicilioGalapagos ?? null,
            feriadosLocales: empData.feriadosLocales || [],
            fuenteFeriadosLocales: empData.fuenteFeriadosLocales || '',
            provincia: empData.provincia || '',
            canton: empData.canton || '',
            is_locked: 0
          }
          if (!duplicada) {
            await addEmpresaRef.current(nuevaEmpresa as any)
          } else {
            await updateEmpresaRef.current({ ...duplicada, ...nuevaEmpresa, id: duplicada.id } as any)
          }
          await markMobileEmpresaProcessed(codigo, mobileId, duplicada?.id)
          addNotif({
            type: 'sistema',
            title: duplicada ? 'Empresa móvil actualizada' : '🏢 Empresa móvil sincronizada',
            message: duplicada
              ? `${duplicada.nombre} se actualizó sin crear una empresa duplicada.`
              : `${nuevaEmpresa.nombre} (RUC: ${ruc}) ya está disponible en Mis Empresas y sus módulos.`,
            icon: '📱'
          })
        } catch (error) {
          processedMobileEmpresaIds.current.delete(mobileId)
          throw error
        }
      })().catch(error => {
        console.warn('[App] No se pudo incorporar empresa móvil:', error)
        addNotif({ type: 'sistema', title: 'Empresa móvil pendiente de sincronización', message: error instanceof Error ? error.message : String(error), icon: '⚠️' })
      })
    })

    // Recibir desde el móvil los cambios de estado y aplicarlos solo a su empresa.
    const unsubVenc = listenToMobileVencimientos(codigo, item => {
      void (async () => {
        const empresaId = String(item.empresaId)
        const empresa = empresas.find(entry => String(entry.id) === empresaId)
        if (!empresa) {
          addNotif({ type: 'sistema', title: 'Cambio fiscal móvil pendiente', message: 'La empresa del vencimiento no existe en el catálogo del escritorio.', icon: '⚠️' })
          return
        }
        if (item.creadoDesdeMovil && !item.eventoId) {
          if (!item.tipoObligacion || !item.fechaLimite) {
            addNotif({ type: 'sistema', title: 'Vencimiento móvil incompleto', message: 'Falta el tipo de obligación o la fecha límite; no se incorporó al calendario.', icon: '⚠️' })
            return
          }
          await db.eventosFiscales.put({
            id: item.id,
            fecha: item.fechaLimite,
            titulo: item.tipoObligacion,
            tipo: 'obligacion',
            descripcion: item.notas || 'Obligación registrada desde móvil',
            clientesIds: [empresaId],
            declaradoPor: { [empresaId]: item.estado === 'declarado' },
            periodo: item.periodo || item.fechaLimite.slice(0, 7),
            obligacion: item.tipoObligacion,
            fuente: 'Móvil'
          })
        } else {
          const evento = item.eventoId ? await db.eventosFiscales.get(item.eventoId) : undefined
          if (!evento) {
            addNotif({ type: 'sistema', title: 'Cambio fiscal móvil pendiente', message: 'No se encontró el vencimiento correspondiente en el escritorio.', icon: '⚠️' })
            return
          }
          const aplicaA = evento.clientesIds || []
          if (!aplicaA.includes('all') && !aplicaA.map(String).includes(empresaId)) {
            addNotif({ type: 'sistema', title: 'Cambio fiscal no aplicado', message: 'El vencimiento recibido no pertenece a la empresa indicada.', icon: '⚠️' })
            return
          }
          await db.eventosFiscales.update(item.eventoId, {
            declaradoPor: { ...(evento.declaradoPor || {}), [empresaId]: item.estado === 'declarado' }
          })
        }
        await markMobileVencimientoProcessed(codigo, item.id, item.eventoId || item.id)
        window.dispatchEvent(new CustomEvent('calendario_fiscal_refresh', { detail: { empresaId } }))
        addNotif({ type: 'sistema', title: 'Calendario fiscal sincronizado', message: `El estado de ${empresaId} se actualizó desde el móvil: ${item.estado}.`, icon: '📱' })
      })().catch(error => {
        console.warn('[App] Error aplicando cambio de vencimiento móvil:', error)
        addNotif({ type: 'sistema', title: 'Cambio fiscal pendiente', message: error instanceof Error ? error.message : String(error), icon: '⚠️' })
      })
    })



    return () => {
      if (unsubScans) unsubScans()
      if (unsubLotes) unsubLotes()
      if (unsubConcil) unsubConcil()
      if (unsubEmp) unsubEmp()
      if (unsubVenc) unsubVenc()
    }
  }, [currentUser?.codigoDespacho, empresas, empresasLoading, addNotif])
  
  // Sincronizar cada cambio del calendario fiscal, no solo al abrir la aplicación.
  useEffect(() => {
    const codigo = currentUser?.codigoDespacho
    if (!codigo || empresasLoading) return
    const syncDeadlines = async () => {
      try {
        const deadlines = eventosFiscalesActuales.flatMap((ev: any) => {
          const ids = (ev.clientesIds || []).map(String)
          const empresasAplicables = ids.includes('all')
            ? empresas
            : empresas.filter(empresa => ids.includes(String(empresa.id)))
          return empresasAplicables.map(empresa => ({
            id: ev.id && ev.fuente === 'Móvil' && (ev.clientesIds || []).length === 1 ? String(ev.id) : `${ev.id || 'venc'}_${empresa.id}`,
            eventoId: String(ev.id || ''),
            empresaId: String(empresa.id),
            empresaNombre: empresa.nombre || '',
            ruc: empresa.ruc || '',
            tipoObligacion: ev.obligacion || ev.titulo || ev.tipo || 'Obligación tributaria',
            periodo: ev.periodo || String(ev.fecha || '').slice(0, 7),
            fechaLimite: ev.fecha || ev.date || '',
            novenoDigito: String(empresa.ruc || '').replace(/\D/g, '').charAt(8) || undefined,
            estado: (ev.declaradoPor?.[String(empresa.id)] ? 'declarado' : 'pendiente') as 'declarado' | 'pendiente',
            notas: ev.descripcion || ''
          }))
        })
        await syncDeadlinesToCloud(codigo, deadlines)
      } catch (error) {
        console.warn('[App] Error sincronizando vencimientos fiscales:', error)
      }
    }
    void syncDeadlines()
  }, [currentUser?.codigoDespacho, empresas, empresasLoading, eventosFiscalesActuales])



  const [showMobilePairing, setShowMobilePairing] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [showConfigModal, setShowConfigModal] = useState(false)
  const [showGeminiCopilot, setShowGeminiCopilot] = useState(false)
  const [showProfileModal, setShowProfileModal] = useState(false)
  const [profileNombre, setProfileNombre] = useState('')
  const [profileCodigo, setProfileCodigo] = useState('')
  const [profilePin, setProfilePin] = useState('')
  const [profileHostIp, setProfileHostIp] = useState('')
  const [profileInviteToken, setProfileInviteToken] = useState('')
  const [showProfilePin, setShowProfilePin] = useState(false)
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null)
  const [copiedHostCode, setCopiedHostCode] = useState(false)
  const [isSavingProfile, setIsSavingProfile] = useState(false)

  const [userProfile, setUserProfile] = useState({
    nombre: 'Daniel Maki',
    cargo: 'Contador Principal',
    email: 'daniel@makipartner.com',
    avatarUrl: ''
  })

  const activeUser = currentUser || { id: 'local', nombre: 'Despacho Local', email: 'No conectado', role: 'jefe', pin: '', codigoDespacho: '' }
  const isJefe = activeUser.role === 'jefe'

  useEffect(() => {
    if (p2pConnected) setProfileInviteToken('')
  }, [p2pConnected])

  useEffect(() => {
    if (currentUser) {
      setProfileNombre(currentUser.nombre || '')
      setProfileCodigo(currentUser.codigoDespacho || '')
      setProfilePin(currentUser.pin || '')
      setProfileHostIp(localStorage.getItem('maki_lan_ip') || '')
      setProfileInviteToken(localStorage.getItem('maki_lan_token') || '')
    }
  }, [currentUser, showProfileModal])

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!currentUser) return
    setIsSavingProfile(true)
    setProfileSavedMsg(null)

    const cleanName = profileNombre.trim() || currentUser.nombre
    const cleanCode = profileCodigo.trim().toUpperCase()
    const cleanPin = profilePin.trim()

    try {
      await updateUser(currentUser.id, {
        nombre: cleanName,
        codigoDespacho: cleanCode,
        pin: cleanPin
      })

      if (!isJefe && profileHostIp.trim() && profileInviteToken.trim()) {
        await connectToHost(profileHostIp.trim(), profileInviteToken.trim())
      }

      setProfileSavedMsg('¡Perfil y configuración guardados correctamente!')
      addNotif({
        type: 'sistema',
        title: 'Perfil actualizado',
        message: cleanCode ? `Vinculado al despacho ${cleanCode}` : 'Datos de perfil guardados',
        icon: '✅'
      })
      setTimeout(() => setProfileSavedMsg(null), 4000)
    } catch (err: any) {
      console.error('Error guardando perfil:', err)
    } finally {
      setIsSavingProfile(false)
    }
  }

  // Tabs visibles según el rol del usuario
  const nt = useT().nav
  const allTabs: { id: TabId; label: string; icon: React.ReactNode; roles: string[] }[] = [
    { id: 'dashboard',    label: nt.dashboard,    icon: <LayoutDashboard size={17} />, roles: ['jefe', 'empleado_full'] },
    { id: 'empresas',     label: nt.empresas,     icon: <Building2 size={17} />,       roles: ['jefe', 'empleado_full'] },
    { id: 'calendario',   label: nt.calendario,   icon: <Calendar size={17} />,        roles: ['jefe', 'empleado_full'] },
    { id: 'conciliacion', label: nt.conciliacion, icon: <BarChart3 size={17} />,       roles: ['jefe', 'empleado_full'] },
    { id: 'cobros',       label: 'Cobros / Pagos', icon: <CreditCard size={17} />,       roles: ['jefe', 'empleado_full'] },
    // Módulo de Archivos ocultado para esta versión de Tecont
    { id: 'inventario',   label: nt.inventario,   icon: <Monitor size={17} />,         roles: ['jefe', 'empleado_full'] },
    { id: 'rrhh',         label: nt.rrhh,         icon: <Users size={17} />,           roles: ['jefe', 'empleado_full'] },
    { id: 'agente',       label: '🤖 Agente',     icon: <Sparkles size={17} />,        roles: ['jefe', 'empleado_full'] },
  ]
  
  let tabs = allTabs.filter(t => t.roles.includes(activeUser.role as any))
  
  // Tecont: Todos los módulos están 100% desbloqueados de forma libre y permanente

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard':    return <Dashboard />
      case 'empresas':     return <Empresas onNavigate={setActiveTab} />
      case 'calendario':   return <CalendarioFiscal />
      case 'conciliacion': return <Conciliacion />
      case 'cobros':       return <CobrosPagos empresaId={String(activeEmpresaId || '')} />
      case 'archivos':
      case 'archivero':
      case 'documentos':   return <ArchivosHub />
      case 'inventario':   return <InventarioIntegral />
      case 'rrhh':         return <RecursosHumanos />
      case 'tributaria':   return <CalculadoraTributaria />
      case 'agente':       return <SeniorAgentPanel />
      default:             return <Dashboard />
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
            <img src="/icon.png" alt="Tecont Logo" style={{ height: 32, width: 32, objectFit: 'contain' }} />
            <div style={{ fontSize: 22, fontWeight: 900, background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', letterSpacing: '-0.02em' }}>Tecont</div>
          </div>
          <div style={{ fontSize: 9.5, color: '#9ca3af', letterSpacing: '0.04em', marginTop: 4, fontWeight: 600, lineHeight: 1.3 }}>{nt.subtitulo}</div>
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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', background: (isHost || p2pConnected) ? 'rgba(34,197,94,0.06)' : 'rgba(239,68,68,0.06)', border: `1px solid ${(isHost || p2pConnected) ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)'}`, borderRadius: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Database size={12} style={{ color: (isHost || p2pConnected) ? '#22c55e' : '#ef4444' }} />
              <span style={{ fontSize: 11, color: '#9ca3af' }}>
                {isHost ? 'Host P2P' : 'Sync Jefe'}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <div style={{ width: 6, height: 6, borderRadius: '50%', background: (isHost || p2pConnected) ? '#22c55e' : '#ef4444', boxShadow: `0 0 5px ${(isHost || p2pConnected) ? '#22c55e' : '#ef4444'}` }} />
              <span style={{ fontSize: 10, color: (isHost || p2pConnected) ? '#22c55e' : '#ef4444', fontWeight: 700 }}>
                {isHost ? 'Activo' : (p2pConnected ? 'Conectado' : 'Desconectado')}
              </span>
            </div>
          </div>

          {/* Puente Digital — solo visible para el Jefe */}
          {isHost && (
            <div style={{ padding: '8px 10px', background: p2pConnected ? 'rgba(34,197,94,0.06)' : 'rgba(0,229,255,0.04)', border: `1px solid ${p2pConnected ? 'rgba(34,197,94,0.2)' : 'rgba(0,229,255,0.2)'}`, borderRadius: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                <span style={{ fontSize: 10, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600 }}>Puente Digital</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <div style={{ width: 6, height: 6, borderRadius: '50%', background: p2pConnected ? '#22c55e' : '#f59e0b', boxShadow: p2pConnected ? '0 0 6px #22c55e' : 'none' }} />
                  <span style={{ fontSize: 10, color: p2pConnected ? '#22c55e' : '#f59e0b', fontWeight: 700 }}>
                    {p2pConnected ? 'En Línea' : 'Conectando'}
                  </span>
                </div>
              </div>
              <div style={{ fontSize: 11, color: '#00e5ff', fontWeight: 800, fontFamily: 'monospace', letterSpacing: '1px' }}>
                {currentUser?.codigoDespacho || 'DESPACHO'}
              </div>
            </div>
          )}

          <button
            onClick={() => window.dispatchEvent(new CustomEvent('maki_db_reload', { detail: { source: 'ui_refresh' } }))}
            style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', background: 'transparent', border: 'none', color: '#4b5563', fontSize: 12, cursor: 'pointer', borderRadius: 6, width: '100%', outline: 'none' }}
            onMouseEnter={e => e.currentTarget.style.color = '#00e5ff'}
            onMouseLeave={e => e.currentTarget.style.color = '#4b5563'}
            title="Recargar la aplicación para refrescar todos los datos"
          >
            <RefreshCw size={13} /> Refrescar
          </button>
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

        <header style={{ position: 'relative', zIndex: 100, height: 58, background: 'rgba(10,12,16,0.8)', borderBottom: '1px solid rgba(0,229,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 28px', flexShrink: 0, backdropFilter: 'blur(8px)', WebkitAppRegion: 'drag' } as any}>
          <div style={{ display: 'flex', alignItems: 'center', WebkitAppRegion: 'no-drag' } as any}>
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, position: 'relative', marginRight: 140, WebkitAppRegion: 'no-drag' } as any}>
            {/* Botón Único del Centro de Inteligencia y Agente IA */}
            {isJefe && (
              <motion.button
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => setActiveTab('agente')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '6px 14px',
                  borderRadius: 8,
                  background: activeTab === 'agente'
                    ? 'linear-gradient(90deg, rgba(0,229,255,0.25), rgba(138,43,226,0.3))'
                    : 'linear-gradient(90deg, rgba(0,229,255,0.1), rgba(138,43,226,0.15))',
                  border: activeTab === 'agente'
                    ? '1px solid rgba(0,229,255,0.7)'
                    : '1px solid rgba(0,229,255,0.35)',
                  color: '#00e5ff',
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: 'pointer',
                  boxShadow: activeTab === 'agente' ? '0 0 16px rgba(0,229,255,0.3)' : '0 0 8px rgba(0,229,255,0.08)'
                }}
                title="Abrir Centro de Inteligencia y Agente Contador"
              >
                <Sparkles size={14} style={{ color: '#00e5ff' }} />
                <span>Agente</span>
              </motion.button>
            )}

            {/* Botón Vincular Móvil */}
            {isJefe && currentUser?.codigoDespacho && (
              <button
                onClick={() => setShowMobilePairing(true)}
                title="Vincular / Monitorear MakiPartner Móvil"
                style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  padding: '5px 12px', borderRadius: 8,
                  background: 'rgba(0,229,255,0.07)',
                  border: '1px solid rgba(0,229,255,0.25)',
                  color: '#00e5ff', fontSize: 12, fontWeight: 700, cursor: 'pointer'
                }}
              >
                <Smartphone size={13} />
                <span>Móvil</span>
              </button>
            )}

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
          {/* Banner para empleados sin código de despacho vinculado */}
          {!isJefe && currentUser && !currentUser.codigoDespacho && (
            <div style={{
              marginBottom: 20,
              background: 'linear-gradient(90deg, rgba(0,229,255,0.08), rgba(138,43,226,0.08))',
              border: '1px solid rgba(0,229,255,0.25)',
              borderRadius: 12,
              padding: '12px 18px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 34, height: 34, borderRadius: 8, background: 'rgba(0,229,255,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Building2 size={18} style={{ color: '#00e5ff' }} />
                </div>
                <div>
                  <div style={{ color: '#fff', fontSize: 13, fontWeight: 700 }}>Vincula tu Despacho Contable</div>
                  <div style={{ color: '#9ca3af', fontSize: 11.5 }}>
                    Ingresa el Código de Despacho y tu PIN desde tu perfil para sincronizarte en tiempo real con el titular.
                  </div>
                </div>
              </div>
              <button
                onClick={() => setShowProfileModal(true)}
                style={{
                  background: 'linear-gradient(90deg, #00e5ff, #00aaff)',
                  color: '#000',
                  border: 'none',
                  borderRadius: 8,
                  padding: '8px 16px',
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: 'pointer',
                  flexShrink: 0
                }}
              >
                Configurar Despacho
              </button>
            </div>
          )}
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}
            >
              <ErrorBoundary key={activeTab}>
                {renderContent()}
              </ErrorBoundary>
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      {/* Modal Perfil de Usuario */}
      {showProfileModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(8px)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} style={{ background: '#0f111a', borderRadius: 20, border: '1px solid rgba(0,229,255,0.15)', width: '100%', maxWidth: !currentUser ? 500 : (isJefe ? 960 : 490), overflow: 'hidden', boxShadow: '0 0 80px rgba(0,0,0,0.7), 0 0 40px rgba(0,229,255,0.05)', display: 'flex', flexDirection: 'column', maxHeight: '92vh' }}>
            {/* Header — solo se muestra cuando hay usuario logueado */}
            {currentUser && (
              <div style={{ padding: '18px 24px', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <h2 style={{ color: '#fff', fontSize: 16, fontWeight: 700, margin: 0 }}>
                    {isJefe ? t.app.perfilUsuario : 'Mi Perfil de Empleado'}
                  </h2>
                  <span style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: 6,
                    background: isJefe ? 'rgba(0,229,255,0.15)' : 'rgba(138,43,226,0.15)',
                    color: isJefe ? '#00e5ff' : '#a855f7'
                  }}>
                    {isJefe ? '👑 TITULAR' : '💼 EMPLEADO'}
                  </span>
                </div>
                <button onClick={() => setShowProfileModal(false)} style={{ background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer' }}><X size={18} /></button>
              </div>
            )}

            {!currentUser ? (
              <div style={{ position: 'relative', overflowY: 'auto' }}>
                {/* Botón cerrar flotante */}
                <button onClick={() => setShowProfileModal(false)} style={{ position: 'absolute', top: 16, right: 16, zIndex: 10, background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.1)', color: '#9ca3af', width: 32, height: 32, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><X size={16} /></button>
                <div style={{ padding: '48px 40px 40px' }}>
                  <WelcomeScreen inModal onConnect={() => setShowProfileModal(false)} />
                </div>
              </div>
            ) : (
            <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
              {/* Columna Izquierda: Perfil y Suscripción */}
              <div style={{ width: (isJefe && currentUser) ? 340 : '100%', padding: 24, display: 'flex', flexDirection: 'column', gap: 16, borderRight: (isJefe && currentUser) ? '1px solid rgba(255,255,255,0.05)' : 'none', overflowY: 'auto' }}>
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 4 }}>
                  <div style={{ position: 'relative' }}>
                    <div style={{ width: 76, height: 76, borderRadius: '50%', background: 'rgba(0,229,255,0.1)', border: '2px solid rgba(0,229,255,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                      {userProfile.avatarUrl ? <img src={userProfile.avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (isJefe ? <Shield size={38} style={{ color: '#00e5ff' }} /> : <User size={38} style={{ color: '#8a2be2' }} />)}
                    </div>
                    <label style={{ position: 'absolute', bottom: 0, right: -4, background: '#00e5ff', width: 26, height: 26, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#000', cursor: 'pointer', boxShadow: '0 2px 5px rgba(0,0,0,0.5)' }}>
                      <Camera size={13} />
                      <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          const url = URL.createObjectURL(e.target.files[0])
                          setUserProfile(p => ({ ...p, avatarUrl: url }))
                        }
                      }} />
                    </label>
                  </div>
                </div>
                
                {/* ─── VISTA PARA EL JEFE (Titular) ─── */}
                {isJefe ? (
                  <>
                    <div>
                      <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, fontWeight: 600, marginBottom: 5 }}>{t.app.nombres}</label>
                      <input type="text" value={activeUser.nombre} readOnly style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(15,17,26,0.9)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '9px 12px', color: '#fff', fontSize: 13, outline: 'none' }} />
                    </div>
                    <div>
                      <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, fontWeight: 600, marginBottom: 5 }}>{t.app.rol}</label>
                      <input type="text" value={activeUser.role.replace('_', ' ').toUpperCase()} readOnly style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(15,17,26,0.9)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '9px 12px', color: '#fff', fontSize: 13, outline: 'none' }} />
                    </div>
                    <div>
                      <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, fontWeight: 600, marginBottom: 5 }}>{t.app.correo}</label>
                      <input type="email" value={activeUser.email} readOnly style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(15,17,26,0.9)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: 8, padding: '9px 12px', color: '#6b7280', fontSize: 13, outline: 'none', cursor: 'not-allowed' }} />
                    </div>

                    {/* Código de Despacho del Jefe */}
                    <div style={{ background: 'rgba(0,229,255,0.05)', border: '1px solid rgba(0,229,255,0.2)', borderRadius: 10, padding: '12px 14px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <span style={{ color: '#9ca3af', fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>Código de tu Despacho</span>
                        <button
                          type="button"
                          onClick={() => {
                            copyToClipboard(activeUser.codigoDespacho || '')
                            setCopiedHostCode(true)
                            setTimeout(() => setCopiedHostCode(false), 2000)
                          }}
                          style={{ background: 'none', border: 'none', color: '#00e5ff', fontSize: 11, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                        >
                          {copiedHostCode ? <><Check size={12} /> Copiado</> : <><Copy size={12} /> Copiar</>}
                        </button>
                      </div>
                      <div style={{ fontFamily: 'monospace', color: '#00e5ff', fontSize: 16, fontWeight: 800, letterSpacing: '0.1em' }}>
                        {activeUser.codigoDespacho || 'MAKI-LOCAL'}
                      </div>
                      <div style={{ color: '#6b7280', fontSize: 10.5, marginTop: 4 }}>
                        Comparte este código con tus empleados para que se vinculen a tu despacho.
                      </div>
                    </div>
                  </>
                ) : (
                  /* ─── VISTA PARA EL EMPLEADO ─── */
                  <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div>
                      <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, fontWeight: 600, marginBottom: 5 }}>Tu Nombre Completo</label>
                      <input
                        type="text"
                        value={profileNombre}
                        onChange={e => setProfileNombre(e.target.value)}
                        placeholder="Ej. Carlos Mendoza"
                        style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(15,17,26,0.9)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, padding: '9px 12px', color: '#fff', fontSize: 13, outline: 'none' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, fontWeight: 600, marginBottom: 5 }}>Tu Correo Electrónico</label>
                      <input
                        type="email"
                        value={activeUser.email}
                        readOnly
                        style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(15,17,26,0.6)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 8, padding: '9px 12px', color: '#9ca3af', fontSize: 13, outline: 'none', cursor: 'not-allowed' }}
                      />
                      <span style={{ color: '#4b5563', fontSize: 10.5, marginTop: 3, display: 'block' }}>Identificador de acceso registrado</span>
                    </div>

                    {/* Tarjeta de Vinculación de Despacho y PIN */}
                    <div style={{ background: 'rgba(0,170,255,0.04)', border: '1px solid rgba(0,170,255,0.18)', borderRadius: 12, padding: '14px 16px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#00aaff', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          <Building2 size={14} />
                          <span>Conexión con Despacho</span>
                        </div>
                        <span style={{
                          fontSize: 10.5,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 6,
                          background: p2pConnected ? 'rgba(34,197,94,0.15)' : (profileCodigo ? 'rgba(0,229,255,0.15)' : 'rgba(245,158,11,0.15)'),
                          color: p2pConnected ? '#22c55e' : (profileCodigo ? '#00e5ff' : '#f59e0b')
                        }}>
                          {p2pConnected ? '🟢 Conectado' : (profileCodigo ? '🔵 Vinculado' : '🟡 Sin Vincular')}
                        </span>
                      </div>

                      {/* Código de Despacho */}
                      <div style={{ marginBottom: 12 }}>
                        <label style={{ display: 'block', color: '#d1d5db', fontSize: 11, fontWeight: 600, marginBottom: 5 }}>
                          Código de Despacho
                        </label>
                        <input
                          type="text"
                          value={profileCodigo}
                          onChange={e => setProfileCodigo(e.target.value.toUpperCase())}
                          placeholder="Ej. MAKI-A1B2"
                          style={{
                            width: '100%', boxSizing: 'border-box',
                            background: 'rgba(0,0,0,0.35)', border: '1px solid rgba(0,229,255,0.25)',
                            borderRadius: 8, padding: '9px 12px', color: '#00e5ff',
                            fontSize: 14, fontWeight: 800, fontFamily: 'monospace', letterSpacing: '1px', outline: 'none'
                          }}
                        />
                        <span style={{ color: '#6b7280', fontSize: 10.5, marginTop: 4, display: 'block' }}>
                          Ingresa el código que te dio el titular para sincronizarte.
                        </span>
                      </div>

                      {/* PIN de Acceso */}
                      <div>
                        <label style={{ display: 'block', color: '#d1d5db', fontSize: 11, fontWeight: 600, marginBottom: 5 }}>
                          PIN de Acceso Personal
                        </label>
                        <div style={{ position: 'relative' }}>
                          <input
                            type={showProfilePin ? 'text' : 'password'}
                            value={profilePin}
                            onChange={e => setProfilePin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            maxLength={6}
                            placeholder="PIN de 4 a 6 dígitos"
                            style={{
                              width: '100%', boxSizing: 'border-box',
                              background: 'rgba(0,0,0,0.35)', border: '1px solid rgba(255,255,255,0.12)',
                              borderRadius: 8, padding: '9px 36px 9px 12px', color: '#fff',
                              fontSize: 14, letterSpacing: '4px', outline: 'none'
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => setShowProfilePin(v => !v)}
                            style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer', padding: 0 }}
                          >
                            {showProfilePin ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                        <span style={{ color: '#6b7280', fontSize: 10.5, marginTop: 4, display: 'block' }}>
                          PIN de seguridad para verificar tu equipo con el despacho.
                        </span>
                      </div>
                      {!isJefe && (
                        <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid rgba(0,170,255,0.15)' }}>
                          <label style={{ display: 'block', color: '#d1d5db', fontSize: 11, fontWeight: 600, marginBottom: 5 }}>
                            IP WireGuard o LAN de la computadora principal
                          </label>
                          <input
                            type="text"
                            value={profileHostIp}
                            onChange={e => setProfileHostIp(e.target.value.trim())}
                            placeholder="10.77.0.1 o 192.168.1.20"
                            style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(0,0,0,0.35)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, padding: '9px 12px', color: '#fff', fontSize: 13, outline: 'none' }}
                          />
                          <label style={{ display: 'block', color: '#d1d5db', fontSize: 11, fontWeight: 600, margin: '10px 0 5px' }}>
                            Invitación temporal del despacho
                          </label>
                          <input
                            type="password"
                            value={profileInviteToken}
                            onChange={e => setProfileInviteToken(e.target.value.trim())}
                            placeholder="MP-..."
                            autoComplete="off"
                            style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(0,0,0,0.35)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, padding: '9px 12px', color: '#fff', fontSize: 13, fontFamily: 'monospace', letterSpacing: '1px', outline: 'none' }}
                          />
                          <span style={{ color: '#6b7280', fontSize: 10.5, marginTop: 5, display: 'block' }}>
                            Usa la IP privada WireGuard para conectarte desde fuera de la oficina o la IP LAN dentro de ella. Cada invitación se usa una sola vez.
                          </span>
                        </div>
                      )}
                    </div>

                    {profileSavedMsg && (
                      <div style={{ background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', color: '#22c55e', fontSize: 11.5, fontWeight: 600, padding: '8px 12px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <CheckCircle2 size={14} />
                        <span>{profileSavedMsg}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isSavingProfile}
                      style={{
                        width: '100%', padding: '11px',
                        background: 'linear-gradient(90deg, #00e5ff, #00aaff)',
                        color: '#000', border: 'none', borderRadius: 8,
                        fontSize: 13, fontWeight: 800, cursor: isSavingProfile ? 'not-allowed' : 'pointer',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                        boxShadow: '0 4px 14px rgba(0,229,255,0.2)'
                      }}
                    >
                      {isSavingProfile ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
                      <span>Guardar y Vincular Despacho</span>
                    </button>
                  </form>
                )}

                <div style={{ marginTop: 8, padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(255,255,255,0.05)', borderRadius: 10, border: '1px solid rgba(255,255,255,0.1)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ background: '#00e5ff', padding: 6, borderRadius: 8 }}>
                      <Shield size={16} color="#000" />
                    </div>
                    <span style={{ color: '#fff', fontWeight: 700, fontSize: 13 }}>Plan {licensePlan}</span>
                  </div>
                  <ChevronRight size={16} color="#9ca3af" />
                </div>

                {isJefe && (
                  <div style={{ marginTop: 8, padding: 16, borderRadius: 12, background: 'linear-gradient(135deg, rgba(0,229,255,0.05), rgba(138,43,226,0.05))', border: '1px solid rgba(0,229,255,0.2)' }}>
                    <h3 style={{ margin: '0 0 12px 0', fontSize: 12, color: '#00e5ff', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t.app.suscripcion || 'Suscripción Activa'}</h3>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}>Plan {licensePlan}</span>
                      <span style={{ fontSize: 11, background: 'rgba(34,197,94,0.15)', color: '#22c55e', padding: '2px 8px', borderRadius: 4, fontWeight: 700 }}>{t.app.activo || 'ACTIVO'}</span>
                    </div>
                    <div style={{ fontSize: 11, color: '#9ca3af' }}>Licencia Libre y Permanente</div>
                  </div>
                )}
                
                <div style={{ marginTop: 'auto', paddingTop: 8 }}>
                  <button onClick={() => { logout(); setShowProfileModal(false) }} style={{ width: '100%', padding: 11, background: 'rgba(255,0,60,0.1)', border: '1px solid rgba(255,0,60,0.3)', borderRadius: 8, color: '#ff003c', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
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

      {/* Modal Copiloto Gemini AI */}
      <AnimatePresence>
        {showGeminiCopilot && (
          <GeminiCopilot onClose={() => setShowGeminiCopilot(false)} />
        )}
      </AnimatePresence>

      {/* Panel Agente Senior Contador IA (pantalla completa inline — ver sidebar tab 'agente') */}

      {/* Modal Fin de Prueba 7 Días — Solo un aviso, no bloquea la app */}
      <AnimatePresence>
        {showTrialModal && (
          <motion.div
            initial={{ opacity: 0, y: -30 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -30 }}
            style={{ position: 'fixed', top: 20, left: '50%', transform: 'translateX(-50%)', zIndex: 9999, maxWidth: 480, width: 'calc(100% - 40px)' }}
          >
            <div style={{ background: '#18181b', padding: '24px 28px', borderRadius: 14, border: '1px solid #3f3f46', boxShadow: '0 20px 60px rgba(0,0,0,0.7)', position: 'relative' }}>
              {/* Botón X para cerrar */}
              <button
                onClick={() => {
                  setShowTrialModal(false)
                  if (!localStorage.getItem('maki_plan')) {
                    localStorage.setItem('maki_plan', 'basico')
                    setLicensePlan('basico')
                  }
                }}
                style={{ position: 'absolute', top: 12, right: 12, background: 'rgba(255,255,255,0.08)', border: 'none', borderRadius: 6, width: 28, height: 28, color: '#9ca3af', cursor: 'pointer', fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >✕</button>

              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
                <span style={{ fontSize: 28 }}>⏳</span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 800, fontSize: 16, color: '#fff', marginBottom: 4 }}>{t.app.pruebaFinalizo}</div>
                  <div style={{ color: '#a1a1aa', fontSize: 13, marginBottom: 16, lineHeight: 1.5 }} dangerouslySetInnerHTML={{ __html: t.app.pruebaDesc }} />

                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      type="email"
                      value={trialEmail}
                      onChange={e => setTrialEmail(e.target.value)}
                      placeholder={t.app.correo + '...'}
                      style={{ flex: 1, minWidth: 180, padding: '8px 12px', background: '#09090b', border: '1px solid #3f3f46', borderRadius: 7, color: '#fff', outline: 'none', fontSize: 13 }}
                    />
                    <button
                      onClick={handleRegisterTrial}
                      style={{ padding: '8px 16px', background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', color: '#000', fontWeight: 700, border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 13, whiteSpace: 'nowrap' }}
                    >
                      {t.app.continuarGratis}
                    </button>
                  </div>

                  <div style={{ marginTop: 10, fontSize: 11, color: '#6b7280' }}>{t.app.quieresFunciones}</div>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal de Vinculación Móvil */}
      {showMobilePairing && (
        <MobilePairingModal
          isOpen={showMobilePairing}
          onClose={() => setShowMobilePairing(false)}
          codigoDespacho={currentUser?.codigoDespacho || ''}
          totalEmpresas={empresas.length}
          scansCount={0}
        />
      )}

    </div>
  )
}

// ─── Root con Providers ──────────────────────────────────────────
export function AppRoot() {
  return (
    <ErrorBoundary fallbackTitle="Error crítico en la aplicación">
      <AuthProvider>
        <EmpresasProvider>
          <MakiBridgeProvider>
            <LanP2PProvider>
              <ConfigProvider>
                <NotifProvider>
                  <FilesProvider>
                    <App />
                  </FilesProvider>
                </NotifProvider>
              </ConfigProvider>
            </LanP2PProvider>
          </MakiBridgeProvider>
        </EmpresasProvider>
      </AuthProvider>
    </ErrorBoundary>
  )
}
