import { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  X, Settings as SettingsIcon, Bell,
  Network, Info, Globe, Key,
  Volume2, Database, HardDrive, Cpu, ShieldCheck,
  LockIcon, EyeOff, FileText, Archive, MessageSquareWarning,
  Building2, Upload, CheckCircle2, Activity
} from 'lucide-react'
import { exportDB, importInto } from "dexie-export-import"
import { useVirtualizer } from '@tanstack/react-virtual'
import { db } from './db/database'
import { useConfig } from './context/ConfigContext'
import { useT } from './context/i18nContext'
import { useAuth } from './context/AuthContext'
import Activacion from './Activacion'

// ─── Tipos ─────────────────────────────────────────────────────────────────
type ConfigTab = 'general' | 'seguridad' | 'notificaciones' | 'p2p' | 'marca' | 'acerca' | 'auditoria'

interface ConfiguracionProps {
  onClose: () => void
}

export default function Configuracion({ onClose }: ConfiguracionProps) {
  const [activeTab, setActiveTab] = useState<ConfigTab>('general')
  const { config, updateConfig } = useConfig()
  const { currentUser } = useAuth()
  const isJefe = currentUser?.role === 'jefe'
  const t = useT()
  const i = t.configuracion

  const [showPrivacy, setShowPrivacy] = useState(false)
  const [showSecurity, setShowSecurity] = useState(false)
  const [showTerms, setShowTerms] = useState(false)
  
  const [showActivacion, setShowActivacion] = useState(false)

  // White Label / Marca Empresarial
  const [brandName, setBrandName] = useState(localStorage.getItem('brand_name') || '')
  const [brandTagline, setBrandTagline] = useState(localStorage.getItem('brand_tagline') || '')
  const [brandLogo, setBrandLogo] = useState<string | null>(localStorage.getItem('brand_logo') || null)
  const [brandSaved, setBrandSaved] = useState(false)
  const logoRef = useRef<HTMLInputElement>(null)

  const saveBrand = () => {
    localStorage.setItem('brand_name', brandName)
    localStorage.setItem('brand_tagline', brandTagline)
    if (brandLogo) localStorage.setItem('brand_logo', brandLogo)
    setBrandSaved(true)
    setTimeout(() => setBrandSaved(false), 3000)
  }

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => setBrandLogo(ev.target?.result as string)
    reader.readAsDataURL(file)
  }

  const [auditLogs, setAuditLogs] = useState<any[]>([])
  const parentRef = useRef<HTMLDivElement>(null)

  const rowVirtualizer = useVirtualizer({
    count: auditLogs.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 55, // Estimated row height
  })

  useEffect(() => {
    if (activeTab === 'auditoria') {
      const electron = (window as any).makiElectron
      if (electron) {
        electron.db.getAuditLog(10000).then(setAuditLogs).catch(console.error)
      }
    }
  }, [activeTab])

  const handleExportLog = () => {
    let content = "Fecha,Usuario,Accion,Modulo,Detalle\n"
    if (auditLogs.length > 0) {
      auditLogs.forEach(log => {
        content += `${log.fecha},${log.user_name},${log.accion},${log.modulo},${log.detalle || ''}\n`
      })
    } else {
      content += `${new Date().toLocaleDateString('es')} 08:00,${currentUser?.nombre || 'Usuario'},Inicio de Sesion,Sistema,\n`
    }
    
    const blob = new Blob([content], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `auditoria_makipartner_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
  }

  const handleCreateBackup = async () => {
    try {
      const blob = await exportDB(db, { prettyJson: true });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `makipartner_backup_${new Date().toISOString().split('T')[0]}.json`;
      a.click();
    } catch (error) {
      console.error("Error exporting DB", error);
      alert("Error al crear backup.");
    }
  }

  const handleRestoreBackup = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json';
    input.onchange = async (e: any) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (confirm('⚠️ ATENCIÓN: Esto reemplazará toda tu base de datos actual con la del backup seleccionado. Los datos más recientes se perderán. ¿Deseas continuar?')) {
        try {
          await importInto(db, file, { clearTablesBeforeImport: true });
          alert('¡Base de datos restaurada con éxito! La aplicación se reiniciará.');
          window.location.reload();
        } catch (error) {
          console.error("Error importing DB", error);
          alert("El archivo de backup es inválido o está corrupto.");
        }
      }
    };
    input.click();
  }

  const allTabs: { id: ConfigTab; label: string; icon: React.ReactNode }[] = [
    { id: 'general', label: i.tabs.general, icon: <SettingsIcon size={16} /> },
    { id: 'seguridad', label: i.tabs.seguridad, icon: <ShieldCheck size={16} /> },
    { id: 'notificaciones', label: i.tabs.notificaciones, icon: <Bell size={16} /> },
    { id: 'p2p', label: i.tabs.p2p, icon: <Network size={16} /> },
    { id: 'marca', label: i.tabs.marca, icon: <Building2 size={16} /> },
    { id: 'auditoria', label: 'Auditoría', icon: <FileText size={16} /> },
    { id: 'acerca', label: i.tabs.acerca, icon: <Info size={16} /> },
  ]
  const TABS = allTabs.filter(t => isJefe ? true : (t.id !== 'auditoria' && t.id !== 'marca'))

  // Componente de Toggle (Switch) reutilizable
  const Toggle = ({ active, onChange }: { active: boolean, onChange: () => void }) => (
    <div onClick={onChange} style={{ width: 44, height: 24, borderRadius: 12, background: active ? '#00aaff' : '#374151', cursor: 'pointer', position: 'relative', transition: 'background 0.3s' }}>
      <div style={{ width: 20, height: 20, borderRadius: '50%', background: '#fff', position: 'absolute', top: 2, left: active ? 22 : 2, transition: 'left 0.3s', boxShadow: '0 2px 4px rgba(0,0,0,0.2)' }} />
    </div>
  )

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', zIndex: 1000, backdropFilter: 'blur(10px)' }}>
      {/* Configuracion Modal Container */}
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} transition={{ duration: 0.2 }}
          style={{
            width: '100%', maxWidth: 1000, height: '85vh', background: '#0a0c10',
            borderRadius: 20, border: '1px solid rgba(0,170,255,0.15)', overflow: 'hidden',
            display: 'flex', flexDirection: 'column', boxShadow: '0 30px 80px rgba(0,170,255,0.08)'
          }}>
        
        {/* Header Modal */}
        <div style={{ padding: '20px 30px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(26,29,45,0.6)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: 'linear-gradient(135deg, rgba(0,170,255,0.15), rgba(0,85,255,0.15))', border: '1px solid rgba(0,170,255,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#00aaff' }}>
              <SettingsIcon size={20} />
            </div>
            <div>
              <h2 style={{ color: '#fff', fontSize: 18, fontWeight: 800, margin: 0, letterSpacing: '-0.3px' }}>{i.titulo}</h2>
              <div style={{ color: '#6b7280', fontSize: 12 }}>{i.subtitulo}</div>
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#9ca3af', width: 36, height: 36, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'all 0.2s' }} onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,0,60,0.1)'; e.currentTarget.style.color = '#ff003c'; e.currentTarget.style.borderColor = 'rgba(255,0,60,0.2)' }} onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; e.currentTarget.style.color = '#9ca3af'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)' }}>
            <X size={18} />
          </button>
        </div>

        {/* Body (Sidebar + Content) */}
        <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
          
          {/* Sidebar Tabs */}
          <div style={{ width: 280, borderRight: '1px solid rgba(255,255,255,0.06)', background: 'rgba(10,12,16,0.5)', padding: '24px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {TABS.map(tab => {
              const active = activeTab === tab.id
              return (
                <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{
                  display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 12,
                  background: active ? 'linear-gradient(90deg, rgba(0,170,255,0.1), transparent)' : 'transparent',
                  border: `1px solid ${active ? 'rgba(0,170,255,0.2)' : 'transparent'}`,
                  color: active ? '#00aaff' : '#9ca3af', fontWeight: active ? 700 : 500, fontSize: 13,
                  textAlign: 'left', cursor: 'pointer', transition: 'all 0.2s'
                }}>
                  {tab.icon}
                  {tab.label}
                </button>
              )
            })}
          </div>

          {/* Content Area */}
          <div style={{ flex: 1, padding: '32px 48px', overflowY: 'auto', background: '#0a0c10' }}>
            <AnimatePresence mode="wait">
              <motion.div key={activeTab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.2 }}>
                
                {/* ─── PESTAÑA GENERAL ─── */}
                {activeTab === 'general' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
                    


                    <div>
                      <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><Globe size={18} style={{ color: '#00aaff' }} /> {i.general.idiomaIdentidad}</h3>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, background: 'rgba(255,255,255,0.02)', padding: 24, borderRadius: 16, border: '1px solid rgba(255,255,255,0.05)' }}>
                        <div>
                          <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 8, fontWeight: 600, textTransform: 'uppercase' }}>{i.general.idiomaApp}</label>
                          <select value={config.idioma} onChange={e => updateConfig({ idioma: e.target.value })} style={{ width: '100%', height: 42, boxSizing: 'border-box', background: '#1a1d2d', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', padding: '0 14px', borderRadius: 8, fontSize: 13, outline: 'none' }}>
                            <option value="es">{i.general.es}</option>
                            <option value="en">{i.general.en}</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ color: '#9ca3af', fontSize: 11, marginBottom: 8, fontWeight: 600, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6 }}><Key size={14} /> {i.general.suscripcionActual}</label>
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center', height: 42 }}>
                            <div style={{ flex: 1, height: '100%', boxSizing: 'border-box', background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', color: '#22c55e', padding: '0 14px', borderRadius: 8, fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              🏆 Plan Pro Ilimitado (Vitalicio — Libre)
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div>
                      <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><Cpu size={18} style={{ color: '#00aaff' }} /> Inicio con Windows</h3>
                      <div style={{ background: 'rgba(255,255,255,0.02)', padding: '20px 24px', borderRadius: 16, border: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ color: '#fff', fontWeight: 600, fontSize: 13 }}>Iniciar Tecont automáticamente al encender la PC</div>
                          <div style={{ color: '#6b7280', fontSize: 11, marginTop: 4 }}>Abre la aplicación en segundo plano al iniciar sesión en Windows para mantener el calendario tributario y las alertas activas.</div>
                        </div>
                        <Toggle active={!!config.arranqueAuto} onChange={() => updateConfig({ arranqueAuto: !config.arranqueAuto })} />
                      </div>
                    </div>
                  </div>
                )}

                {/* ─── PESTAÑA SEGURIDAD & PRIVACIDAD ─── */}
                {activeTab === 'seguridad' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
                    
                    <div>
                      <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><EyeOff size={18} style={{ color: '#00aaff' }} /> {i.seguridad.controlVisibilidad}</h3>
                      <div style={{ background: 'rgba(255,255,255,0.02)', padding: '20px 24px', borderRadius: 16, border: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ color: '#fff', fontWeight: 600, fontSize: 13 }}>{i.seguridad.modoDiscreto}</div>
                          <div style={{ color: '#6b7280', fontSize: 11, marginTop: 4 }}>{i.seguridad.modoDiscretoDesc}</div>
                        </div>
                        <Toggle active={config.modoDiscreto} onChange={() => updateConfig({ modoDiscreto: !config.modoDiscreto })} />
                      </div>
                    </div>

                    <div>
                      <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><LockIcon size={18} style={{ color: '#00aaff' }} /> {i.seguridad.accesoSistema}</h3>
                      <div style={{ background: 'rgba(255,255,255,0.02)', padding: 24, borderRadius: 16, border: '1px solid rgba(255,255,255,0.05)', display: 'flex', flexDirection: 'column', gap: 24 }}>

                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                            <label style={{ color: '#fff', fontSize: 13, fontWeight: 600 }}>{i.seguridad.cerrarSesion}</label>
                          </div>
                          <select value={config.inactividadMinutos} onChange={e => updateConfig({ inactividadMinutos: e.target.value })} style={{ width: '100%', background: '#1a1d2d', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', padding: '10px 14px', borderRadius: 8, fontSize: 13, outline: 'none' }}>
                            <option value="5">{i.seguridad.min5}</option>
                            <option value="15">1{i.seguridad.min5}</option>
                            <option value="30">{i.seguridad.min30}</option>
                            <option value="60">{i.seguridad.hora1}</option>
                            <option value="never">{i.seguridad.nunca}</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    <div>
                      <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><FileText size={18} style={{ color: '#00aaff' }} /> {i.seguridad.auditoria}</h3>
                      <div style={{ background: 'rgba(255,255,255,0.02)', padding: '20px 24px', borderRadius: 16, border: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ color: '#fff', fontWeight: 600, fontSize: 13 }}>{i.seguridad.registroActividad}</div>
                          <div style={{ color: '#6b7280', fontSize: 11, marginTop: 4 }}>{i.seguridad.registroActividadDesc}</div>
                        </div>
                        <button onClick={handleExportLog} style={{ background: 'rgba(0,170,255,0.1)', border: '1px solid rgba(0,170,255,0.2)', color: '#00aaff', padding: '8px 16px', borderRadius: 8, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>{i.seguridad.exportarLog}</button>
                      </div>
                    </div>

                    <div>
                      <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><HardDrive size={18} style={{ color: '#00aaff' }} /> Gestión de Backups (Rollback)</h3>
                      <div style={{ background: 'rgba(255,255,255,0.02)', padding: '20px 24px', borderRadius: 16, border: '1px solid rgba(255,255,255,0.05)', display: 'flex', flexDirection: 'column', gap: 24 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <div style={{ color: '#fff', fontWeight: 600, fontSize: 13 }}>Exportar Base de Datos</div>
                            <div style={{ color: '#6b7280', fontSize: 11, marginTop: 4 }}>Descarga una copia completa de toda la información (JSON).</div>
                          </div>
                          <button onClick={handleCreateBackup} style={{ background: 'rgba(0,170,255,0.1)', border: '1px solid rgba(0,170,255,0.2)', color: '#00aaff', padding: '8px 16px', borderRadius: 8, fontWeight: 600, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}><Upload size={14} /> Respaldar Ahora</button>
                        </div>
                        <div style={{ height: 1, background: 'rgba(255,255,255,0.06)' }} />
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <div style={{ color: '#ff3366', fontWeight: 600, fontSize: 13 }}>Restaurar desde Backup</div>
                            <div style={{ color: '#6b7280', fontSize: 11, marginTop: 4 }}>Reemplaza tu base de datos actual con un archivo de respaldo.</div>
                          </div>
                          <button onClick={handleRestoreBackup} style={{ background: 'rgba(255,51,102,0.1)', border: '1px solid rgba(255,51,102,0.2)', color: '#ff3366', padding: '8px 16px', borderRadius: 8, fontWeight: 600, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}><Activity size={14} /> Restaurar Backup</button>
                        </div>
                      </div>
                    </div>

                  </div>
                )}

                {/* ─── PESTAÑA NOTIFICACIONES ─── */}
                {activeTab === 'notificaciones' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
                    
                    <div>
                      <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><Volume2 size={18} style={{ color: '#00aaff' }} /> {i.notificaciones.comportamiento}</h3>
                      <div style={{ background: 'rgba(255,255,255,0.02)', padding: 24, borderRadius: 16, border: '1px solid rgba(255,255,255,0.05)', display: 'flex', flexDirection: 'column', gap: 24 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <div style={{ color: '#fff', fontWeight: 600, fontSize: 13 }}>{i.notificaciones.sonido}</div>
                            <div style={{ color: '#6b7280', fontSize: 11, marginTop: 4 }}>{i.notificaciones.sonidoDesc}</div>
                          </div>
                          <Toggle active={config.alertaSonido} onChange={() => updateConfig({ alertaSonido: !config.alertaSonido })} />
                        </div>
                        <div style={{ height: 1, background: 'rgba(255,255,255,0.06)' }} />
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <div style={{ color: '#fff', fontWeight: 600, fontSize: 13 }}>{i.notificaciones.pushWin}</div>
                            <div style={{ color: '#6b7280', fontSize: 11, marginTop: 4 }}>{i.notificaciones.pushWinDesc}</div>
                          </div>
                          <Toggle active={config.pushDesktop} onChange={() => updateConfig({ pushDesktop: !config.pushDesktop })} />
                        </div>
                      </div>
                    </div>

                    <div>
                      <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><MessageSquareWarning size={18} style={{ color: '#00aaff' }} /> {i.notificaciones.alertasContables}</h3>
                      <div style={{ background: 'rgba(255,255,255,0.02)', padding: 24, borderRadius: 16, border: '1px solid rgba(255,255,255,0.05)', display: 'flex', flexDirection: 'column', gap: 24 }}>
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                            <label style={{ color: '#fff', fontSize: 13, fontWeight: 600 }}>{i.notificaciones.avisoImpuestos}</label>
                          </div>
                          <select value={config.alertaImpuestosDias} onChange={e => updateConfig({ alertaImpuestosDias: e.target.value })} style={{ width: '100%', background: '#1a1d2d', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', padding: '10px 14px', borderRadius: 8, fontSize: 13, outline: 'none' }}>
                            <option value="3">{i.notificaciones.dias3}</option>
                            <option value="5">{i.notificaciones.dias5}</option>
                            <option value="7">{i.notificaciones.dias7}</option>
                            <option value="0">{i.notificaciones.diaMismo}</option>
                          </select>
                        </div>
                        <div style={{ height: 1, background: 'rgba(255,255,255,0.06)' }} />
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <div style={{ color: '#fff', fontWeight: 600, fontSize: 13 }}>{i.notificaciones.alertaDescuadre}</div>
                            <div style={{ color: '#6b7280', fontSize: 11, marginTop: 4 }}>{i.notificaciones.alertaDescuadreDesc}</div>
                          </div>
                          <Toggle active={config.alertaConciliacion} onChange={() => updateConfig({ alertaConciliacion: !config.alertaConciliacion })} />
                        </div>
                      </div>
                    </div>

                  </div>
                )}

                {/* ─── PESTAÑA RED P2P ─── */}
                {activeTab === 'p2p' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
                    
                    <div>
                      <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><Network size={18} style={{ color: '#00aaff' }} /> {i.p2p.sincronizacion}</h3>
                      <div style={{ background: 'rgba(255,255,255,0.02)', padding: 24, borderRadius: 16, border: '1px solid rgba(255,255,255,0.05)', display: 'flex', flexDirection: 'column', gap: 24 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <div style={{ color: '#fff', fontWeight: 600, fontSize: 13 }}>{i.p2p.autoAceptar}</div>
                            <div style={{ color: '#6b7280', fontSize: 11, marginTop: 4 }}>{i.p2p.autoAceptarDesc}</div>
                          </div>
                          <Toggle active={config.autoAceptarP2P} onChange={() => updateConfig({ autoAceptarP2P: !config.autoAceptarP2P })} />
                        </div>
                        <div style={{ height: 1, background: 'rgba(255,255,255,0.06)' }} />
                        <div>
                          <label style={{ display: 'block', color: '#fff', fontSize: 13, marginBottom: 8, fontWeight: 600 }}>{i.p2p.limiteTransferencia}</label>
                          <select value={config.limiteP2P} onChange={e => updateConfig({ limiteP2P: e.target.value })} style={{ width: '100%', background: '#1a1d2d', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', padding: '10px 14px', borderRadius: 8, fontSize: 13, outline: 'none' }}>
                            <option value="50">{i.p2p.limite50}</option>
                            <option value="100">{i.p2p.limite100}</option>
                            <option value="unlimited">{i.p2p.limiteUnl}</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    <div>
                      <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><HardDrive size={18} style={{ color: '#00aaff' }} /> {i.p2p.almacenamientoOptimizacion}</h3>
                      <div style={{ background: 'rgba(255,255,255,0.02)', padding: 24, borderRadius: 16, border: '1px solid rgba(255,255,255,0.05)', display: 'flex', flexDirection: 'column', gap: 24 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <div style={{ color: '#fff', fontWeight: 600, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}><Archive size={14} style={{ color: '#22c55e' }}/> {i.p2p.comprimirPdf}</div>
                            <div style={{ color: '#6b7280', fontSize: 11, marginTop: 4 }}>{i.p2p.comprimirPdfDesc}</div>
                          </div>
                          <Toggle active={config.comprimirPDF} onChange={() => updateConfig({ comprimirPDF: !config.comprimirPDF })} />
                        </div>
                        <div style={{ height: 1, background: 'rgba(255,255,255,0.06)' }} />
                        <div>
                          <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 8, fontWeight: 600, textTransform: 'uppercase' }}>{i.p2p.dirRespaldo}</label>
                          <div style={{ display: 'flex', gap: 12 }}>
                            <input type="text" value={config.directorioBackup} onChange={e => updateConfig({ directorioBackup: e.target.value })} style={{ flex: 1, background: '#1a1d2d', border: '1px solid rgba(255,255,255,0.1)', color: '#9ca3af', padding: '10px 14px', borderRadius: 8, fontSize: 13, outline: 'none' }} />
                            <button style={{ background: 'rgba(0,170,255,0.1)', border: '1px solid rgba(0,170,255,0.2)', color: '#00aaff', padding: '0 20px', borderRadius: 8, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>{i.p2p.explorar}</button>
                          </div>
                          <div style={{ color: '#6b7280', fontSize: 11, marginTop: 8 }}>{i.p2p.dirRespaldoDesc}</div>
                        </div>
                      </div>
                    </div>

                    {/* ─── RESPALDO DE DATOS ─── */}
                    <div>
                      <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Database size={18} style={{ color: '#22c55e' }} /> Respaldo de Datos
                      </h3>
                    {isJefe && (
                      <div>
                        <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><HardDrive size={18} style={{ color: '#00aaff' }} /> {(i.general as any).respaldoDatos || "Respaldo de Datos"}</h3>
                        <div style={{ background: 'rgba(255,255,255,0.02)', padding: 24, borderRadius: 16, border: '1px solid rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                          <button 
                            onClick={async () => {
                              try {
                                const blob = await exportDB(db);
                                const url = URL.createObjectURL(blob);
                                const a = document.createElement('a');
                                a.href = url;
                                a.download = `makipartner_backup_${new Date().toISOString().split('T')[0]}.json`;
                                a.click();
                                URL.revokeObjectURL(url);
                                alert('✅ Respaldo de datos exportado correctamente.');
                              } catch (e: any) {
                                alert('❌ Error al exportar: ' + e.message)
                              }
                            }}
                            style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'linear-gradient(90deg, rgba(34,197,94,0.15), rgba(34,197,94,0.08))', border: '1px solid rgba(34,197,94,0.3)', color: '#22c55e', padding: '12px 24px', borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
                          >
                            <HardDrive size={16} /> Exportar Respaldo
                          </button>
                          <input type="file" id="import-backup-file" accept=".json" style={{ display: 'none' }} onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            try {
                              await db.delete(); // Borramos la bd actual
                              await db.open(); // Creamos de nuevo
                              await importInto(db, file);
                              alert('✅ Datos restaurados con éxito. La app se recargará.');
                              window.location.reload();
                            } catch (err: any) {
                              alert('❌ Error importando datos: ' + err.message);
                            }
                            e.target.value = '';
                          }} />
                          <button
                            onClick={() => document.getElementById('import-backup-file')?.click()}
                            style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.1)', color: '#9ca3af', padding: '12px 24px', borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
                          >
                            <Upload size={16} /> Importar Respaldo
                          </button>
                          <div style={{ color: '#4b5563', fontSize: 11, flex: 1, minWidth: 200 }}>
                            ⚠️ Importar un respaldo <strong style={{ color: '#6b7280' }}>reemplazará todos los datos actuales</strong>. Exporta primero si tienes información reciente.
                          </div>
                        </div>
                      </div>
                    )}
                    </div>

                  </div>
                )}

                {/* ─── PESTAÑA AUDITORÍA ─── */}
                {activeTab === 'auditoria' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                        <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                          <FileText size={18} style={{ color: '#00aaff' }} /> Pista de Auditoría (Audit Trail)
                        </h3>
                        <div style={{ display: 'flex', gap: 12 }}>
                          <button onClick={() => {
                            const worker = new Worker(new URL('./workers/dataWorker.ts', import.meta.url), { type: 'module' });
                            worker.onmessage = (e) => {
                              if (e.data.type === 'PROCESS_COMPLETE') {
                                alert(`Cruce Maestro completado en ${e.data.result.timeTakenMs}ms en segundo plano. La app nunca se congeló.`);
                                worker.terminate();
                              }
                            };
                            worker.postMessage({ type: 'PROCESS_BIG_DATA', payload: { iterations: 50_000_000 } });
                          }} style={{ background: 'rgba(255,170,0,0.1)', border: '1px solid rgba(255,170,0,0.3)', color: '#ffaa00', padding: '8px 16px', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
                            Simular Cruce Masivo (Multithreading)
                          </button>
                          <button onClick={handleExportLog} style={{ background: 'rgba(0,170,255,0.1)', border: '1px solid rgba(0,170,255,0.3)', color: '#00aaff', padding: '8px 16px', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
                            Exportar CSV
                          </button>
                        </div>
                      </div>
                      
                      <div style={{ background: 'rgba(255,255,255,0.02)', borderRadius: 16, border: '1px solid rgba(255,255,255,0.05)', overflow: 'hidden' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '150px 150px 120px 1.5fr', gap: 12, padding: '12px 20px', borderBottom: '1px solid rgba(255,255,255,0.05)', fontSize: 10, color: '#9ca3af', letterSpacing: '0.1em', textTransform: 'uppercase', fontWeight: 700, background: 'rgba(0,0,0,0.2)' }}>
                          <div>Fecha</div>
                          <div>Usuario</div>
                          <div>Módulo</div>
                          <div>Acción / Detalle</div>
                        </div>
                        {auditLogs.length === 0 ? (
                          <div style={{ padding: 40, textAlign: 'center', color: '#4b5563', fontSize: 13 }}>No hay registros de auditoría recientes.</div>
                        ) : (
                          <div ref={parentRef} style={{ height: 400, overflowY: 'auto' }}>
                            <div style={{ height: `${rowVirtualizer.getTotalSize()}px`, width: '100%', position: 'relative' }}>
                              {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                                const log = auditLogs[virtualRow.index]
                                return (
                                  <div
                                    key={virtualRow.index}
                                    style={{
                                      position: 'absolute',
                                      top: 0,
                                      left: 0,
                                      width: '100%',
                                      height: `${virtualRow.size}px`,
                                      transform: `translateY(${virtualRow.start}px)`,
                                      display: 'grid', gridTemplateColumns: '150px 150px 120px 1.5fr', gap: 12, padding: '0 20px',
                                      borderBottom: '1px solid rgba(255,255,255,0.03)', fontSize: 12, color: '#d1d5db', alignItems: 'center'
                                    }}
                                  >
                                    <div style={{ color: '#9ca3af', fontSize: 11 }}>{new Date(log.fecha).toLocaleString()}</div>
                                    <div style={{ fontWeight: 600, color: '#e5e7eb' }}>{log.user_name}</div>
                                    <div><span style={{ background: 'rgba(255,255,255,0.05)', padding: '2px 8px', borderRadius: 4, fontSize: 10 }}>{log.modulo}</span></div>
                                    <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                                      <div style={{ fontWeight: 600, color: '#00aaff', lineHeight: 1.2 }}>{log.accion}</div>
                                      {log.detalle && <div style={{ fontSize: 11, color: '#6b7280', marginTop: 2, lineHeight: 1.2 }}>{log.detalle}</div>}
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* ─── PESTAÑA ACERCA DE ─── */}
                {activeTab === 'acerca' && (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', paddingTop: 40 }}>
                    <div style={{ width: 80, height: 80, borderRadius: 20, background: 'linear-gradient(135deg, #00aaff, #0055ff)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 20, boxShadow: '0 10px 40px rgba(0,170,255,0.3)' }}>
                      <Database size={40} style={{ color: '#000' }} />
                    </div>
                    <h2 style={{ color: '#fff', fontSize: 24, fontWeight: 900, marginBottom: 4, letterSpacing: '-0.5px' }}>MakiPartner</h2>
                    <div style={{ color: '#00aaff', fontSize: 13, fontWeight: 700, marginBottom: 30, letterSpacing: '0.2em' }}>ENTERPRISE EDITION</div>
                    
                    <div style={{ width: '100%', maxWidth: 500, background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: 16, overflow: 'hidden' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '16px 24px', borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                        <span style={{ color: '#9ca3af', fontSize: 13 }}>{i.acerca.versionCore}</span>
                        <span style={{ color: '#e0e0e0', fontSize: 13, fontWeight: 600 }}>v2.4.0 (Build 9081)</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '16px 24px', borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                        <span style={{ color: '#9ca3af', fontSize: 13 }}>{i.acerca.licenciadoA}</span>
                        <span style={{ color: '#e0e0e0', fontSize: 13, fontWeight: 600 }}>{currentUser?.nombre || 'Administrador'}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '16px 24px', borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                        <span style={{ color: '#9ca3af', fontSize: 13 }}>{i.acerca.idDispositivo}</span>
                        <span style={{ color: '#6b7280', fontSize: 13, fontFamily: 'monospace' }}>MP-DESK-{(currentUser?.id || 'LOCAL').slice(0,8).toUpperCase()}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '16px 24px' }}>
                        <span style={{ color: '#9ca3af', fontSize: 13 }}>{i.acerca.motorBd}</span>
                        <span style={{ color: '#e0e0e0', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}><Cpu size={14} style={{ color: '#22c55e' }}/> {i.acerca.nativoCifrado}</span>
                      </div>
                    </div>

                    <div style={{ marginTop: 40, color: '#4b5563', fontSize: 11, textAlign: 'center' }}>
                      <p>{i.acerca.derechos}</p>
                      <p>{i.acerca.disenado}</p>
                    </div>

                    <div style={{ display: 'flex', gap: 12, marginTop: 30, flexWrap: 'wrap' }}>
                      <button onClick={() => setShowPrivacy(true)} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#9ca3af', padding: '10px 20px', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer', transition: 'all 0.2s' }}
                        onMouseEnter={e => { e.currentTarget.style.color = '#fff'; e.currentTarget.style.background = 'rgba(255,255,255,0.1)' }}
                        onMouseLeave={e => { e.currentTarget.style.color = '#9ca3af'; e.currentTarget.style.background = 'rgba(255,255,255,0.05)' }}>
                        Políticas de Privacidad
                      </button>
                      <button onClick={() => setShowSecurity(true)} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#9ca3af', padding: '10px 20px', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer', transition: 'all 0.2s' }}
                        onMouseEnter={e => { e.currentTarget.style.color = '#fff'; e.currentTarget.style.background = 'rgba(255,255,255,0.1)' }}
                        onMouseLeave={e => { e.currentTarget.style.color = '#9ca3af'; e.currentTarget.style.background = 'rgba(255,255,255,0.05)' }}>
                        Políticas de Seguridad
                      </button>
                      <button onClick={() => setShowTerms(true)} style={{ background: 'rgba(0,170,255,0.08)', border: '1px solid rgba(0,170,255,0.25)', color: '#00aaff', padding: '10px 20px', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer', transition: 'all 0.2s', display: 'flex', alignItems: 'center', gap: 6 }}
                        onMouseEnter={e => { e.currentTarget.style.background = 'rgba(0,170,255,0.18)' }}
                        onMouseLeave={e => { e.currentTarget.style.background = 'rgba(0,170,255,0.08)' }}>
                        <FileText size={14} /> Términos y Condiciones
                      </button>
                    </div>
                  </div>
                )}

                {/* ─── PESTAÑA MARCA EMPRESARIAL ─── */}
                {activeTab === 'marca' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
                    
                    <div>
                      <h2 style={{ color: '#fff', fontSize: 20, fontWeight: 800, margin: '0 0 6px' }}>
                        <Building2 size={20} style={{ color: '#0055ff', verticalAlign: 'middle', marginRight: 8 }} />
                        {i.marca.personalizacion}
                      </h2>
                      <p style={{ color: '#6b7280', fontSize: 13, margin: 0, lineHeight: 1.6 }}>
                        {i.marca.personalizacionDesc}
                      </p>
                      <div style={{ background: 'rgba(0,85,255,0.06)', borderLeft: '3px solid #0055ff', padding: '10px 14px', borderRadius: '0 8px 8px 0', marginTop: 12 }}>
                        <p style={{ color: '#d1d5db', fontSize: 12, margin: 0 }}>
                          💼 <strong>{i.marca.planEmpresarial}</strong> Tus empleados verán el nombre y logo de tu firma en lugar de "MakiPartner". El sistema base sigue siendo el mismo.
                        </p>
                      </div>
                    </div>

                    {/* Logo */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
                      <div>
                        <label style={{ color: '#9ca3af', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 12 }}>{i.marca.logoFirma}</label>
                        <div
                          onDragOver={e => { e.preventDefault(); e.currentTarget.style.background = 'rgba(0,85,255,0.1)' }}
                          onDragLeave={e => { e.currentTarget.style.background = brandLogo ? 'rgba(0,0,0,0.4)' : 'rgba(26,29,45,0.8)' }}
                          onDrop={e => {
                            e.preventDefault()
                            e.currentTarget.style.background = brandLogo ? 'rgba(0,0,0,0.4)' : 'rgba(26,29,45,0.8)'
                            const file = e.dataTransfer.files?.[0]
                            if (file) {
                              const reader = new FileReader()
                              reader.onload = (ev) => setBrandLogo(ev.target?.result as string)
                              reader.readAsDataURL(file)
                            }
                          }}
                          onClick={() => logoRef.current?.click()}
                          style={{
                            height: 140, background: brandLogo ? 'rgba(0,0,0,0.4)' : 'rgba(26,29,45,0.8)',
                            border: `2px dashed ${brandLogo ? '#22c55e' : 'rgba(255,255,255,0.1)'}`,
                            borderRadius: 12, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                            cursor: 'pointer', transition: 'all 0.2s', gap: 10
                          }}
                          onMouseEnter={e => e.currentTarget.style.borderColor = '#0055ff'}
                          onMouseLeave={e => e.currentTarget.style.borderColor = brandLogo ? '#22c55e' : 'rgba(255,255,255,0.1)'}
                        >
                          {brandLogo ? (
                            <>
                              <img src={brandLogo} alt="Logo" style={{ maxHeight: 80, maxWidth: '90%', objectFit: 'contain', borderRadius: 8 }} />
                              <span style={{ color: '#22c55e', fontSize: 11, fontWeight: 700 }}>{i.marca.logoCargado}</span>
                            </>
                          ) : (
                            <>
                              <Upload size={28} style={{ color: '#6b7280' }} />
                              <span style={{ color: '#6b7280', fontSize: 12 }}>{i.marca.subirLogo}</span>
                              <span style={{ color: '#4b5563', fontSize: 11 }}>{i.marca.recomendadoTransparente}</span>
                            </>
                          )}
                        </div>
                        <input ref={logoRef} type="file" accept=".png,.jpg,.jpeg,.svg,.webp" onChange={handleLogoUpload} style={{ display: 'none' }} />
                        {brandLogo && (
                          <button onClick={() => { setBrandLogo(null); localStorage.removeItem('brand_logo') }} style={{ marginTop: 8, background: 'transparent', border: 'none', color: '#ff003c', fontSize: 12, cursor: 'pointer', padding: 0 }}>
                            {i.marca.eliminarLogo}
                          </button>
                        )}
                      </div>

                      {/* Vista Previa */}
                      <div>
                        <label style={{ color: '#9ca3af', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 12 }}>{i.marca.vistaPrevia}</label>
                        <div style={{ background: 'rgba(10,12,16,0.98)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: '18px 16px', height: 140, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                          {brandLogo ? (
                            <img src={brandLogo} alt="Preview" style={{ maxHeight: 40, maxWidth: 140, objectFit: 'contain', marginBottom: 8 }} />
                          ) : (
                            <div style={{ fontSize: 10, color: '#00aaff', letterSpacing: '0.4em', textTransform: 'uppercase', marginBottom: 3, opacity: 0.7 }}>{i.marca.plataforma}</div>
                          )}
                          <div style={{ fontSize: 18, fontWeight: 900, background: 'linear-gradient(90deg, #00aaff, #0055ff)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                            {brandName || 'Tecont'}
                          </div>
                          <div style={{ fontSize: 10, color: '#374151', letterSpacing: '0.15em', marginTop: 2 }}>
                            {brandTagline || 'Tu contabilidad, tu mejor defensa'}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Nombre y Tagline */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
                      <div>
                        <label style={{ color: '#9ca3af', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 8 }}>{i.marca.nombreFirma}</label>
                        <input
                          value={brandName}
                          onChange={e => setBrandName(e.target.value)}
                          placeholder={i.marca.ejPerez}
                          style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '11px 14px', color: '#fff', fontSize: 14, outline: 'none' }}
                        />
                        <span style={{ color: '#4b5563', fontSize: 11, marginTop: 4, display: 'block' }}>{i.marca.reemplazaMaki}</span>
                      </div>
                      <div>
                        <label style={{ color: '#9ca3af', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 8 }}>{i.marca.eslogan}</label>
                        <input
                          value={brandTagline}
                          onChange={e => setBrandTagline(e.target.value)}
                          placeholder={i.marca.ejFirma}
                          style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '11px 14px', color: '#fff', fontSize: 14, outline: 'none' }}
                        />
                        <span style={{ color: '#4b5563', fontSize: 11, marginTop: 4, display: 'block' }}>{i.marca.reemplazaContabilidad}</span>
                      </div>
                    </div>

                    {/* Botón guardar */}
                    <button onClick={saveBrand}
                      style={{ padding: '14px', background: 'linear-gradient(90deg, #0055ff, #00aaff)', border: 'none', borderRadius: 12, color: '#000', fontWeight: 800, fontSize: 14, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}
                    >
                      {brandSaved ? <><CheckCircle2 size={18} /> {i.marca.guardadaCorectamente}</> : <><Building2 size={18} /> {i.marca.aplicarPersonalizacion}</>}
                    </button>

                    <div style={{ background: 'rgba(245,158,11,0.05)', border: '1px solid rgba(245,158,11,0.15)', borderRadius: 10, padding: '12px 16px' }}>
                      <p style={{ color: '#f59e0b', fontSize: 12, margin: 0, lineHeight: 1.6 }}>
                        ⚠️ <strong>{i.marca.nota}</strong> {i.marca.notaDesc}
                      </p>
                    </div>
                  </div>
                )}

              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </motion.div>

      {/* MODAL DE POLÍTICAS DE PRIVACIDAD */}
      <AnimatePresence>
        {showPrivacy && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(10px)', zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <motion.div initial={{ scale: 0.9, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.9, y: 20 }} style={{ width: 600, background: 'rgba(26,29,45,0.95)', border: '1px solid rgba(0,170,255,0.2)', borderRadius: 24, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
              <div style={{ padding: '24px 32px', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(0,170,255,0.05)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <ShieldCheck size={24} style={{ color: '#00aaff' }} />
                  <h2 style={{ margin: 0, color: '#fff', fontSize: 18, fontWeight: 800 }}>{t.privacidad?.titulo || 'Políticas de Privacidad'}</h2>
                </div>
                <button onClick={() => setShowPrivacy(false)} style={{ background: 'rgba(255,255,255,0.05)', border: 'none', color: '#9ca3af', width: 32, height: 32, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><X size={16} /></button>
              </div>
              <div style={{ padding: 32, color: '#d1d5db', fontSize: 14, lineHeight: 1.7, height: 400, overflowY: 'auto' }}>
                <p style={{ marginBottom: 16 }}>{t.privacidad?.intro || 'MakiPartner Software respeta y protege la privacidad...'}</p>
                <p style={{ marginBottom: 16 }}><strong>{t.privacidad?.p1Titulo || '1. Uso Local y Descentralizado:'}</strong> {t.privacidad?.p1Desc}</p>
                <p style={{ marginBottom: 16 }}><strong>{t.privacidad?.p2Titulo || '2. Procesamiento de IA:'}</strong> {t.privacidad?.p2Desc}</p>
                <p style={{ marginBottom: 16 }}><strong>{t.privacidad?.p3Titulo || '3. Responsabilidad del Usuario:'}</strong> {t.privacidad?.p3Desc}</p>
                <p style={{ marginTop: 32, fontSize: 12, color: '#6b7280', textAlign: 'center' }}>{t.privacidad?.actualizacion || 'Última actualización: Noviembre 2026'}</p>
              </div>
              <div style={{ padding: '20px 32px', borderTop: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'flex-end', background: 'rgba(15,17,26,0.5)' }}>
                <button onClick={() => setShowPrivacy(false)} style={{ background: '#00aaff', border: 'none', color: '#000', padding: '10px 24px', borderRadius: 8, fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>{t.privacidad?.entendido || 'Entendido'}</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MODAL DE POLÍTICAS DE SEGURIDAD */}
      <AnimatePresence>
        {showSecurity && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(10px)', zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <motion.div initial={{ scale: 0.9, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.9, y: 20 }} style={{ width: 600, background: 'rgba(26,29,45,0.95)', border: '1px solid rgba(220,38,38,0.3)', borderRadius: 24, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
              <div style={{ padding: '24px 32px', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(220,38,38,0.05)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <LockIcon size={24} style={{ color: '#ef4444' }} />
                  <h2 style={{ margin: 0, color: '#fff', fontSize: 18, fontWeight: 800 }}>{i.seguridad.politicasTitulo}</h2>
                </div>
                <button onClick={() => setShowSecurity(false)} style={{ background: 'rgba(255,255,255,0.05)', border: 'none', color: '#9ca3af', width: 32, height: 32, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><X size={16} /></button>
              </div>
              <div style={{ padding: 32, color: '#d1d5db', fontSize: 14, lineHeight: 1.7, height: 400, overflowY: 'auto' }}>
                <p style={{ marginBottom: 16 }}>{i.seguridad.politicasSub}</p>
                <p style={{ marginBottom: 16 }}><strong>{i.seguridad.p1Titulo}</strong> {i.seguridad.p1Desc}</p>
                <p style={{ marginBottom: 16 }}><strong>{i.seguridad.p2Titulo}</strong> {i.seguridad.p2Desc}</p>
                <p style={{ marginBottom: 16 }}><strong>{i.seguridad.p3Titulo}</strong> {i.seguridad.p3Desc}</p>
                <p style={{ marginBottom: 16 }}><strong>{i.seguridad.p4Titulo}</strong> {i.seguridad.p4Desc}</p>
                <p style={{ marginTop: 32, fontSize: 12, color: '#6b7280', textAlign: 'center' }}>{t.privacidad?.actualizacion || 'Última actualización: Noviembre 2026'}</p>
              </div>
              <div style={{ padding: '20px 32px', borderTop: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'flex-end', background: 'rgba(15,17,26,0.5)' }}>
                <button onClick={() => setShowSecurity(false)} style={{ background: '#ef4444', border: 'none', color: '#fff', padding: '10px 24px', borderRadius: 8, fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>{i.seguridad.entendido}</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MODAL DE TÉRMINOS Y CONDICIONES */}
      <AnimatePresence>
        {showTerms && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(12px)', zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
            <motion.div initial={{ scale: 0.92, y: 24 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.92, y: 24 }}
              style={{ width: '100%', maxWidth: 720, background: 'rgba(15,17,26,0.98)', border: '1px solid rgba(0,170,255,0.25)', borderRadius: 24, overflow: 'hidden', display: 'flex', flexDirection: 'column', maxHeight: '90vh' }}>

              {/* Header */}
              <div style={{ padding: '24px 32px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'linear-gradient(135deg, rgba(0,170,255,0.08) 0%, rgba(0,85,255,0.04) 100%)', flexShrink: 0 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 4 }}>
                    <div style={{ width: 40, height: 40, borderRadius: 10, background: 'linear-gradient(135deg, #00aaff, #0055ff)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <FileText size={20} style={{ color: '#fff' }} />
                    </div>
                    <div>
                      <h2 style={{ margin: 0, color: '#fff', fontSize: 20, fontWeight: 900, letterSpacing: '-0.02em' }}>Términos y Condiciones de Uso</h2>
                      <p style={{ margin: 0, color: '#6b7280', fontSize: 12 }}>MakiPartner Software · Versión 2.4 · Vigente desde Enero 2026</p>
                    </div>
                  </div>
                </div>
                <button onClick={() => setShowTerms(false)} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#9ca3af', width: 36, height: 36, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}><X size={16} /></button>
              </div>

              {/* Body scrollable */}
              <div style={{ padding: '28px 32px', overflowY: 'auto', flex: 1, color: '#d1d5db', fontSize: 13.5, lineHeight: 1.75 }}>

                <p style={{ color: '#9ca3af', fontSize: 12, background: 'rgba(0,170,255,0.05)', border: '1px solid rgba(0,170,255,0.1)', borderRadius: 8, padding: '10px 14px', marginBottom: 24 }}>
                  ⚠ Lea detenidamente este documento antes de utilizar MakiPartner. El uso de la plataforma implica la aceptación total de estos términos. Si no está de acuerdo con alguna cláusula, deberá abstenerse de usar el software.
                </p>

                {/* 1 */}
                <h3 style={{ color: '#00aaff', fontSize: 13, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8, marginTop: 0 }}>1. Definiciones y Objeto</h3>
                <p style={{ marginBottom: 6 }}><strong style={{ color: '#e0e0e0' }}>MakiPartner</strong> es una plataforma de software de gestión contable, tributaria y administrativa desarrollada por <strong style={{ color: '#e0e0e0' }}>MakiPartner Software</strong> («el Desarrollador»), diseñada exclusivamente para firmas contables y consultores tributarios profesionales.</p>
                <p style={{ marginBottom: 20 }}>El presente documento regula la relación contractual entre el Desarrollador y el profesional contable o firma («el Licenciatario») que adquiere y utiliza el software bajo cualquier modalidad de licencia disponible.</p>

                {/* 2 */}
                <h3 style={{ color: '#00aaff', fontSize: 13, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>2. Licencia de Uso</h3>
                <p style={{ marginBottom: 8 }}>El Desarrollador concede al Licenciatario una licencia <strong style={{ color: '#e0e0e0' }}>personal, intransferible, no exclusiva y limitada</strong> para instalar y utilizar MakiPartner en los dispositivos autorizados según el plan contratado:</p>
                <ul style={{ paddingLeft: 20, marginBottom: 8 }}>
                  <li style={{ marginBottom: 4 }}><strong style={{ color: '#e0e0e0' }}>Plan Individual:</strong> 1 dispositivo registrado, para uso exclusivo del titular de la licencia.</li>
                  <li style={{ marginBottom: 4 }}><strong style={{ color: '#e0e0e0' }}>Plan Equipo:</strong> Hasta 5 dispositivos, dentro de la misma firma contable.</li>
                  <li style={{ marginBottom: 4 }}><strong style={{ color: '#e0e0e0' }}>Plan Enterprise:</strong> Dispositivos ilimitados bajo un mismo NIF/RUC empresarial.</li>
                </ul>
                <p style={{ marginBottom: 20 }}>Queda <strong style={{ color: '#ef4444' }}>expresamente prohibido</strong> sublicenciar, vender, transferir, ceder, arrendar o distribuir el software o sus credenciales de activación a terceros.</p>

                {/* 3 */}
                <h3 style={{ color: '#00aaff', fontSize: 13, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>3. Naturaleza Local de los Datos</h3>
                <p style={{ marginBottom: 8 }}>MakiPartner opera bajo arquitectura <strong style={{ color: '#e0e0e0' }}>100% local (offline-first)</strong>. Todos los datos contables, fiscales y de clientes procesados en la plataforma se almacenan exclusivamente en el dispositivo del Licenciatario mediante bases de datos locales cifradas (IndexedDB / OPFS nativo).</p>
                <p style={{ marginBottom: 8 }}>El Desarrollador <strong style={{ color: '#e0e0e0' }}>no accede, no almacena, ni transmite</strong> datos de los clientes del Licenciatario a ningún servidor externo, salvo funciones opcionales explícitamente activadas por el usuario (sincronización P2P, copias de seguridad en la nube propias del usuario).</p>
                <p style={{ marginBottom: 20 }}>El Licenciatario es el único responsable del resguardo, integridad y confidencialidad de los datos que gestiona a través de la plataforma.</p>

                {/* 4 */}
                <h3 style={{ color: '#00aaff', fontSize: 13, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>4. Responsabilidad Profesional y Tributaria</h3>
                <p style={{ marginBottom: 8 }}>MakiPartner es una <strong style={{ color: '#e0e0e0' }}>herramienta de apoyo profesional</strong>. Los cálculos tributarios, calendarios de vencimientos, declaraciones y reportes generados por la plataforma tienen carácter <strong style={{ color: '#e0e0e0' }}>orientativo y de referencia</strong>.</p>
                <p style={{ marginBottom: 8 }}>El Licenciatario, en su calidad de profesional contable o tributario habilitado, asume la <strong style={{ color: '#e0e0e0' }}>plena responsabilidad legal y profesional</strong> sobre:</p>
                <ul style={{ paddingLeft: 20, marginBottom: 8 }}>
                  <li style={{ marginBottom: 4 }}>La correcta verificación de fechas de vencimiento ante los organismos tributarios oficiales (SRI, SAT, SUNAT, DIAN, IRS, AEAT, etc.).</li>
                  <li style={{ marginBottom: 4 }}>La revisión y validación de todos los cálculos antes de cualquier declaración o presentación oficial.</li>
                  <li style={{ marginBottom: 4 }}>La actualización de normativas locales y cambios regulatorios que no hayan sido incorporados aún a la plataforma.</li>
                  <li style={{ marginBottom: 4 }}>Las consecuencias de errores, multas o sanciones derivadas del uso de la información generada.</li>
                </ul>
                <p style={{ marginBottom: 20 }}>El Desarrollador <strong style={{ color: '#ef4444' }}>no será responsable</strong> por pérdidas económicas, sanciones fiscales, multas o daños de cualquier naturaleza derivados del uso o mal uso de los reportes, calendarios o análisis generados por MakiPartner.</p>

                {/* 5 */}
                <h3 style={{ color: '#00aaff', fontSize: 13, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>5. Alcance Territorial y Normativa Aplicable</h3>
                <p style={{ marginBottom: 8 }}>MakiPartner incluye módulos para los siguientes países, cada uno sujeto a la normativa vigente del organismo tributario correspondiente:</p>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
                  {[['🇪🇨 Ecuador','SRI · IESS · Ministerio de Finanzas'],['🇲🇽 México','SAT · IMSS · Infonavit'],['🇨🇴 Colombia','DIAN · UGPP · MinHacienda'],['🇵🇪 Perú','SUNAT · ONP · AFP'],['🇺🇸 Estados Unidos','IRS · SSA · FinCEN'],['🇪🇸 España','AEAT · Seguridad Social']].map(([pais, ent]) => (
                    <div key={pais} style={{ background: 'rgba(0,170,255,0.04)', border: '1px solid rgba(0,170,255,0.1)', borderRadius: 8, padding: '8px 12px' }}>
                      <div style={{ fontWeight: 700, color: '#e0e0e0', fontSize: 12 }}>{pais}</div>
                      <div style={{ color: '#6b7280', fontSize: 11 }}>{ent}</div>
                    </div>
                  ))}
                </div>
                <p style={{ marginBottom: 20 }}>La normativa tributaria varía frecuentemente. El Licenciatario debe confirmar la vigencia de los datos con las fuentes oficiales antes de su aplicación.</p>

                {/* 6 */}
                <h3 style={{ color: '#00aaff', fontSize: 13, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>6. Módulo de Inteligencia Artificial</h3>
                <p style={{ marginBottom: 8 }}>Las funciones de IA de MakiPartner (análisis de documentos, OCR, sugerencias contables, análisis predictivo) operan de forma local mediante modelos embebidos. Cuando el Licenciatario utilice la función de conexión a modelos externos (OpenAI, Google Gemini u otros), aplicarán adicionalmente los términos de uso de dichos proveedores.</p>
                <p style={{ marginBottom: 20 }}>Las sugerencias de la IA no constituyen asesoría fiscal ni legal. Toda decisión basada en las recomendaciones de la IA es responsabilidad exclusiva del Licenciatario.</p>

                {/* 7 */}
                <h3 style={{ color: '#00aaff', fontSize: 13, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>7. Propiedad Intelectual</h3>
                <p style={{ marginBottom: 8 }}>MakiPartner, su código fuente, diseño, marcas, logotipos, algoritmos y documentación son propiedad exclusiva del Desarrollador y están protegidos por leyes de propiedad intelectual aplicables.</p>
                <p style={{ marginBottom: 20 }}>Queda prohibida la ingeniería inversa, descompilación, copia, modificación o distribución del software sin autorización escrita expresa del Desarrollador.</p>

                {/* 8 */}
                <h3 style={{ color: '#00aaff', fontSize: 13, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>8. Actualizaciones y Continuidad del Servicio</h3>
                <p style={{ marginBottom: 8 }}>El Desarrollador se reserva el derecho de modificar, actualizar o discontinuar funcionalidades del software en cualquier momento. Las actualizaciones de normativa tributaria se incorporan con el mejor esfuerzo posible, pero no se garantiza sincronía inmediata con cambios regulatorios.</p>
                <p style={{ marginBottom: 20 }}>Las licencias anuales incluyen actualizaciones durante el período de vigencia. Una vez vencida la licencia, el Licenciatario podrá continuar usando la última versión descargada pero no recibirá nuevas actualizaciones.</p>

                {/* 9 */}
                <h3 style={{ color: '#00aaff', fontSize: 13, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>9. Garantía Limitada y Exclusión de Responsabilidad</h3>
                <p style={{ marginBottom: 8 }}>El software se proporciona <strong style={{ color: '#e0e0e0' }}>«tal como está»</strong> (as-is). El Desarrollador no garantiza que el software sea ininterrumpido, libre de errores o que satisfaga todos los requerimientos específicos del Licenciatario.</p>
                <p style={{ marginBottom: 20 }}>En ningún caso el Desarrollador será responsable por daños directos, indirectos, incidentales, especiales, consecuentes o ejemplares, incluyendo pero no limitado a pérdidas de datos, ingresos o beneficios esperados.</p>

                {/* 10 */}
                <h3 style={{ color: '#00aaff', fontSize: 13, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>10. Ley Aplicable y Jurisdicción</h3>
                <p style={{ marginBottom: 20 }}>Estos Términos y Condiciones se rigen por las leyes de la República del Ecuador. Cualquier controversia se someterá a la jurisdicción de los tribunales competentes de la ciudad de Quito, Ecuador, renunciando las partes a cualquier otro fuero que pudiera corresponderles.</p>

                <div style={{ marginTop: 28, padding: '16px 20px', background: 'rgba(0,170,255,0.04)', border: '1px solid rgba(0,170,255,0.12)', borderRadius: 10, textAlign: 'center' }}>
                  <p style={{ margin: 0, fontSize: 11, color: '#6b7280' }}>© 2026 MakiPartner Software — Todos los derechos reservados.</p>
                  <p style={{ margin: '4px 0 0', fontSize: 11, color: '#6b7280' }}>Última actualización: Enero 2026 · Versión del documento: 2.4.0</p>
                  <p style={{ margin: '4px 0 0', fontSize: 11, color: '#4b5563' }}>Para consultas legales: legal@makipartner.com</p>
                </div>
              </div>

              {/* Footer */}
              <div style={{ padding: '18px 32px', borderTop: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(15,17,26,0.6)', flexShrink: 0 }}>
                <span style={{ color: '#6b7280', fontSize: 12 }}>Al usar MakiPartner aceptas estos términos en su totalidad.</span>
                <button onClick={() => setShowTerms(false)} style={{ background: 'linear-gradient(135deg, #00aaff, #0055ff)', border: 'none', color: '#fff', padding: '10px 28px', borderRadius: 10, fontSize: 14, fontWeight: 800, cursor: 'pointer', letterSpacing: '-0.01em' }}>Acepto los Términos</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showActivacion && (
          <div style={{ position: 'absolute', inset: 0, zIndex: 10001, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ position: 'relative', width: 460 }}>
              <Activacion onSuccess={() => setShowActivacion(false)} />
              <button onClick={() => setShowActivacion(false)} style={{ position: 'absolute', top: 20, right: 20, background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer', zIndex: 10 }}>
                <X size={20} />
              </button>
            </div>
          </div>
        )}
      </AnimatePresence>

      </div>
    </div>
  )
}
