import { useState, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  X, Settings as SettingsIcon, Bell,
  Network, Info, Globe, Calendar, Key,
  Volume2, Database, HardDrive, Cpu, ShieldCheck,
  Lock, EyeOff, FileText, Monitor, Fingerprint, Archive, MessageSquareWarning,
  Building2, Palette, Upload, CheckCircle2
} from 'lucide-react'
import { useConfig } from './context/ConfigContext'
import { useT } from './context/i18nContext'

// ─── Tipos ─────────────────────────────────────────────────────────────────
type ConfigTab = 'general' | 'seguridad' | 'notificaciones' | 'p2p' | 'marca' | 'acerca'

interface ConfiguracionProps {
  onClose: () => void
}

export default function Configuracion({ onClose }: ConfiguracionProps) {
  const [activeTab, setActiveTab] = useState<ConfigTab>('general')
  const { config, updateConfig } = useConfig()
  const t = useT()
  const i = t.configuracion

  // White Label / Marca Empresarial
  const [brandName, setBrandName] = useState(localStorage.getItem('brand_name') || '')
  const [brandTagline, setBrandTagline] = useState(localStorage.getItem('brand_tagline') || '')
  const [brandColor, setBrandColor] = useState(localStorage.getItem('brand_color') || '#00e5ff')
  const [brandLogo, setBrandLogo] = useState<string | null>(localStorage.getItem('brand_logo') || null)
  const [brandSaved, setBrandSaved] = useState(false)
  const logoRef = useRef<HTMLInputElement>(null)

  const saveBrand = () => {
    localStorage.setItem('brand_name', brandName)
    localStorage.setItem('brand_tagline', brandTagline)
    localStorage.setItem('brand_color', brandColor)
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

  const TABS: { id: ConfigTab; label: string; icon: React.ReactNode }[] = [
    { id: 'general', label: i.tabs.general, icon: <SettingsIcon size={16} /> },
    { id: 'seguridad', label: i.tabs.seguridad, icon: <ShieldCheck size={16} /> },
    { id: 'notificaciones', label: i.tabs.notificaciones, icon: <Bell size={16} /> },
    { id: 'p2p', label: i.tabs.p2p, icon: <Network size={16} /> },
    { id: 'marca', label: i.tabs.marca, icon: <Building2 size={16} /> },
    { id: 'acerca', label: i.tabs.acerca, icon: <Info size={16} /> },
  ]

  // Componente de Toggle (Switch) reutilizable
  const Toggle = ({ active, onChange }: { active: boolean, onChange: () => void }) => (
    <div onClick={onChange} style={{ width: 44, height: 24, borderRadius: 12, background: active ? '#00e5ff' : '#374151', cursor: 'pointer', position: 'relative', transition: 'background 0.3s' }}>
      <div style={{ width: 20, height: 20, borderRadius: '50%', background: '#fff', position: 'absolute', top: 2, left: active ? 22 : 2, transition: 'left 0.3s', boxShadow: '0 2px 4px rgba(0,0,0,0.2)' }} />
    </div>
  )

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 30, backdropFilter: 'blur(10px)' }}>
      <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} transition={{ duration: 0.2 }}
        style={{
          width: '100%', maxWidth: 1000, height: '85vh', background: '#0a0c10',
          borderRadius: 20, border: '1px solid rgba(0,229,255,0.15)', overflow: 'hidden',
          display: 'flex', flexDirection: 'column', boxShadow: '0 30px 80px rgba(0,229,255,0.08)'
        }}>
        
        {/* Header Modal */}
        <div style={{ padding: '20px 30px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(26,29,45,0.6)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: 'linear-gradient(135deg, rgba(0,229,255,0.15), rgba(138,43,226,0.15))', border: '1px solid rgba(0,229,255,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#00e5ff' }}>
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
                  background: active ? 'linear-gradient(90deg, rgba(0,229,255,0.1), transparent)' : 'transparent',
                  border: `1px solid ${active ? 'rgba(0,229,255,0.2)' : 'transparent'}`,
                  color: active ? '#00e5ff' : '#9ca3af', fontWeight: active ? 700 : 500, fontSize: 13,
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
                      <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><Monitor size={18} style={{ color: '#00e5ff' }} /> {i.general.interfazSistema}</h3>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, background: 'rgba(255,255,255,0.02)', padding: 24, borderRadius: 16, border: '1px solid rgba(255,255,255,0.05)' }}>
                        <div>
                          <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 8, fontWeight: 600, textTransform: 'uppercase' }}>{i.general.temaVisual}</label>
                          <select value={config.tema} onChange={e => updateConfig({ tema: e.target.value })} style={{ width: '100%', background: '#1a1d2d', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', padding: '10px 14px', borderRadius: 8, fontSize: 13, outline: 'none' }}>
                            <option value="dark">{i.general.temaOscuro}</option>
                            <option value="light">{i.general.temaClaro}</option>
                            <option value="hc">{i.general.temaHC}</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 8, fontWeight: 600, textTransform: 'uppercase' }}>{i.general.inicioSistema}</label>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0' }}>
                            <span style={{ color: '#e0e0e0', fontSize: 13 }}>{i.general.ejecutarWindows}</span>
                            <Toggle active={config.arranqueAuto} onChange={() => updateConfig({ arranqueAuto: !config.arranqueAuto })} />
                          </div>
                        </div>
                      </div>
                    </div>

                    <div>
                      <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><Globe size={18} style={{ color: '#00e5ff' }} /> {i.general.idiomaIdentidad}</h3>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, background: 'rgba(255,255,255,0.02)', padding: 24, borderRadius: 16, border: '1px solid rgba(255,255,255,0.05)' }}>
                        <div>
                          <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 8, fontWeight: 600, textTransform: 'uppercase' }}>{i.general.idiomaApp}</label>
                          <select value={config.idioma} onChange={e => updateConfig({ idioma: e.target.value })} style={{ width: '100%', background: '#1a1d2d', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', padding: '10px 14px', borderRadius: 8, fontSize: 13, outline: 'none' }}>
                            <option value="es">{i.general.es}</option>
                            <option value="en">{i.general.en}</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ color: '#9ca3af', fontSize: 11, marginBottom: 8, fontWeight: 600, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6 }}><Key size={14} /> {i.general.clavePro}</label>
                          <div style={{ display: 'flex', gap: 8 }}>
                            <input type="password" placeholder="XXXX-XXXX-XXXX-XXXX" value={config.productKey} onChange={e => updateConfig({ productKey: e.target.value })} style={{ flex: 1, background: '#1a1d2d', border: '1px solid rgba(255,255,255,0.1)', color: '#00e5ff', padding: '10px 14px', borderRadius: 8, fontSize: 13, outline: 'none', letterSpacing: '2px', fontWeight: 700 }} />
                            <button 
                              onClick={() => window.open('../landing_page/checkout.html#register', '_blank')}
                              style={{ background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', color: '#000', border: 'none', padding: '0 16px', borderRadius: 8, fontWeight: 700, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' }}
                            >
                              {i.general.comprar}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div>
                      <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><Calendar size={18} style={{ color: '#00e5ff' }} /> {i.general.formatoFechaExport}</h3>
                      <div style={{ background: 'rgba(255,255,255,0.02)', padding: 24, borderRadius: 16, border: '1px solid rgba(255,255,255,0.05)' }}>
                        <div style={{ display: 'flex', gap: 16 }}>
                          {(['DD/MM/AAAA', 'MM/DD/AAAA', 'AAAA-MM-DD'] as const).map(f => (
                            <button key={f} onClick={() => updateConfig({ formatoFecha: f })} style={{ flex: 1, padding: '12px', background: config.formatoFecha === f ? 'rgba(0,229,255,0.1)' : '#1a1d2d', border: `1px solid ${config.formatoFecha === f ? '#00e5ff' : 'rgba(255,255,255,0.1)'}`, borderRadius: 8, color: config.formatoFecha === f ? '#00e5ff' : '#9ca3af', cursor: 'pointer', fontWeight: 600, fontSize: 13, transition: 'all 0.2s' }}>
                              {f}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* ─── PESTAÑA SEGURIDAD & PRIVACIDAD ─── */}
                {activeTab === 'seguridad' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
                    
                    <div>
                      <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><EyeOff size={18} style={{ color: '#00e5ff' }} /> {i.seguridad.controlVisibilidad}</h3>
                      <div style={{ background: 'rgba(255,255,255,0.02)', padding: '20px 24px', borderRadius: 16, border: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ color: '#fff', fontWeight: 600, fontSize: 13 }}>{i.seguridad.modoDiscreto}</div>
                          <div style={{ color: '#6b7280', fontSize: 11, marginTop: 4 }}>{i.seguridad.modoDiscretoDesc}</div>
                        </div>
                        <Toggle active={config.modoDiscreto} onChange={() => updateConfig({ modoDiscreto: !config.modoDiscreto })} />
                      </div>
                    </div>

                    <div>
                      <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><Lock size={18} style={{ color: '#00e5ff' }} /> {i.seguridad.accesoSistema}</h3>
                      <div style={{ background: 'rgba(255,255,255,0.02)', padding: 24, borderRadius: 16, border: '1px solid rgba(255,255,255,0.05)', display: 'flex', flexDirection: 'column', gap: 24 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <div style={{ color: '#fff', fontWeight: 600, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}><Fingerprint size={14} style={{ color: '#f59e0b' }} /> {i.seguridad.dosfa}</div>
                            <div style={{ color: '#6b7280', fontSize: 11, marginTop: 4 }}>{i.seguridad.dosfaDesc}</div>
                          </div>
                          <Toggle active={config.dosPasos} onChange={() => updateConfig({ dosPasos: !config.dosPasos })} />
                        </div>
                        <div style={{ height: 1, background: 'rgba(255,255,255,0.06)' }} />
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
                      <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><FileText size={18} style={{ color: '#00e5ff' }} /> {i.seguridad.auditoria}</h3>
                      <div style={{ background: 'rgba(255,255,255,0.02)', padding: '20px 24px', borderRadius: 16, border: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ color: '#fff', fontWeight: 600, fontSize: 13 }}>{i.seguridad.registroActividad}</div>
                          <div style={{ color: '#6b7280', fontSize: 11, marginTop: 4 }}>{i.seguridad.registroActividadDesc}</div>
                        </div>
                        <button style={{ background: 'rgba(0,229,255,0.1)', border: '1px solid rgba(0,229,255,0.2)', color: '#00e5ff', padding: '8px 16px', borderRadius: 8, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>{i.seguridad.exportarLog}</button>
                      </div>
                    </div>

                  </div>
                )}

                {/* ─── PESTAÑA NOTIFICACIONES ─── */}
                {activeTab === 'notificaciones' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
                    
                    <div>
                      <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><Volume2 size={18} style={{ color: '#00e5ff' }} /> {i.notificaciones.comportamiento}</h3>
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
                      <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><MessageSquareWarning size={18} style={{ color: '#00e5ff' }} /> {i.notificaciones.alertasContables}</h3>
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
                      <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><Network size={18} style={{ color: '#00e5ff' }} /> {i.p2p.sincronizacion}</h3>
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
                      <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}><HardDrive size={18} style={{ color: '#00e5ff' }} /> {i.p2p.almacenamientoOptimizacion}</h3>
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
                            <button style={{ background: 'rgba(0,229,255,0.1)', border: '1px solid rgba(0,229,255,0.2)', color: '#00e5ff', padding: '0 20px', borderRadius: 8, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>{i.p2p.explorar}</button>
                          </div>
                          <div style={{ color: '#6b7280', fontSize: 11, marginTop: 8 }}>{i.p2p.dirRespaldoDesc}</div>
                        </div>
                      </div>
                    </div>

                  </div>
                )}

                {/* ─── PESTAÑA ACERCA DE ─── */}
                {activeTab === 'acerca' && (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', paddingTop: 40 }}>
                    <div style={{ width: 80, height: 80, borderRadius: 20, background: 'linear-gradient(135deg, #00e5ff, #8a2be2)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 20, boxShadow: '0 10px 40px rgba(0,229,255,0.3)' }}>
                      <Database size={40} style={{ color: '#000' }} />
                    </div>
                    <h2 style={{ color: '#fff', fontSize: 24, fontWeight: 900, marginBottom: 4, letterSpacing: '-0.5px' }}>MakiPartner</h2>
                    <div style={{ color: '#00e5ff', fontSize: 13, fontWeight: 700, marginBottom: 30, letterSpacing: '0.2em' }}>ENTERPRISE EDITION</div>
                    
                    <div style={{ width: '100%', maxWidth: 500, background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: 16, overflow: 'hidden' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '16px 24px', borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                        <span style={{ color: '#9ca3af', fontSize: 13 }}>{i.acerca.versionCore}</span>
                        <span style={{ color: '#e0e0e0', fontSize: 13, fontWeight: 600 }}>v2.4.0 (Build 9081)</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '16px 24px', borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                        <span style={{ color: '#9ca3af', fontSize: 13 }}>{i.acerca.licenciadoA}</span>
                        <span style={{ color: '#e0e0e0', fontSize: 13, fontWeight: 600 }}>Contador: Daniel Maki</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '16px 24px', borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                        <span style={{ color: '#9ca3af', fontSize: 13 }}>{i.acerca.idDispositivo}</span>
                        <span style={{ color: '#6b7280', fontSize: 13, fontFamily: 'monospace' }}>MP-DESK-93A8B2</span>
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
                  </div>
                )}

                {/* ─── PESTAÑA MARCA EMPRESARIAL ─── */}
                {activeTab === 'marca' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
                    
                    <div>
                      <h2 style={{ color: '#fff', fontSize: 20, fontWeight: 800, margin: '0 0 6px' }}>
                        <Building2 size={20} style={{ color: '#8a2be2', verticalAlign: 'middle', marginRight: 8 }} />
                        {i.marca.personalizacion}
                      </h2>
                      <p style={{ color: '#6b7280', fontSize: 13, margin: 0, lineHeight: 1.6 }}>
                        {i.marca.personalizacionDesc}
                      </p>
                      <div style={{ background: 'rgba(138,43,226,0.06)', borderLeft: '3px solid #8a2be2', padding: '10px 14px', borderRadius: '0 8px 8px 0', marginTop: 12 }}>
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
                          onClick={() => logoRef.current?.click()}
                          style={{
                            height: 140, background: brandLogo ? 'rgba(0,0,0,0.4)' : 'rgba(26,29,45,0.8)',
                            border: `2px dashed ${brandLogo ? '#22c55e' : 'rgba(255,255,255,0.1)'}`,
                            borderRadius: 12, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                            cursor: 'pointer', transition: 'all 0.2s', gap: 10
                          }}
                          onMouseEnter={e => e.currentTarget.style.borderColor = '#8a2be2'}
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
                          <button onClick={() => setBrandLogo(null)} style={{ marginTop: 8, background: 'transparent', border: 'none', color: '#ff003c', fontSize: 12, cursor: 'pointer', padding: 0 }}>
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
                            <div style={{ fontSize: 10, color: brandColor, letterSpacing: '0.4em', textTransform: 'uppercase', marginBottom: 3, opacity: 0.7 }}>{i.marca.plataforma}</div>
                          )}
                          <div style={{ fontSize: 18, fontWeight: 900, background: `linear-gradient(90deg, ${brandColor}, #8a2be2)`, WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                            {brandName || 'MakiPartner'}
                          </div>
                          <div style={{ fontSize: 10, color: '#374151', letterSpacing: '0.15em', marginTop: 2 }}>
                            {brandTagline || 'CONTABILIDAD PROFESIONAL'}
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
                        <span style={{ color: '#4b5563', fontSize: 11, marginTop: 4, display: 'block' }}>Reemplaza "MakiPartner" en el sidebar y la pantalla de inicio</span>
                      </div>
                      <div>
                        <label style={{ color: '#9ca3af', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 8 }}>{i.marca.eslogan}</label>
                        <input
                          value={brandTagline}
                          onChange={e => setBrandTagline(e.target.value)}
                          placeholder={i.marca.ejFirma}
                          style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '11px 14px', color: '#fff', fontSize: 14, outline: 'none' }}
                        />
                        <span style={{ color: '#4b5563', fontSize: 11, marginTop: 4, display: 'block' }}>Reemplaza "CONTABILIDAD PROFESIONAL" bajo el logo</span>
                      </div>
                    </div>

                    {/* Color principal */}
                    <div>
                      <label style={{ color: '#9ca3af', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 12 }}>
                        <Palette size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} /> {i.marca.colorPrincipal}
                      </label>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                        <input type="color" value={brandColor} onChange={e => setBrandColor(e.target.value)}
                          style={{ width: 50, height: 50, border: 'none', borderRadius: 8, cursor: 'pointer', background: 'transparent', padding: 0 }} />
                        <div style={{ display: 'flex', gap: 10 }}>
                          {['#00e5ff', '#8a2be2', '#22c55e', '#f59e0b', '#ff003c', '#3b82f6', '#ec4899'].map(c => (
                            <button key={c} onClick={() => setBrandColor(c)}
                              style={{ width: 30, height: 30, borderRadius: '50%', background: c, border: brandColor === c ? '3px solid #fff' : '2px solid transparent', cursor: 'pointer', transition: 'all 0.15s' }} />
                          ))}
                        </div>
                        <code style={{ color: '#9ca3af', fontSize: 12, background: 'rgba(0,0,0,0.3)', padding: '4px 10px', borderRadius: 6 }}>{brandColor}</code>
                      </div>
                    </div>

                    {/* Botón guardar */}
                    <button onClick={saveBrand}
                      style={{ padding: '14px', background: 'linear-gradient(90deg, #8a2be2, #00e5ff)', border: 'none', borderRadius: 12, color: '#000', fontWeight: 800, fontSize: 14, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}
                    >
                      {brandSaved ? <><CheckCircle2 size={18} /> {i.marca.guardadaCorectamente}</> : <><Building2 size={18} /> Aplicar {i.marca.personalizacion}</>}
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
    </div>
  )
}
