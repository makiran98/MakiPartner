import { useState, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Wifi, WifiOff, Upload, Download, CheckCircle2, AlertCircle, 
  Loader2, Radio, X, FileText, Zap
} from 'lucide-react'
import { useP2P, type P2PRole } from './hooks/useP2P'
import { useNotif } from './context/NotifContext'
import { useT } from './context/i18nContext'
import type { TransferInfo } from './hooks/useP2P'

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

const getStatusConfig = (i: any) => ({
  desconectado:    { color: '#6b7280', label: i.estadoDesconectado,    icon: WifiOff },
  conectando:      { color: '#f59e0b', label: i.estadoConectando,   icon: Loader2 },
  'esperando-peer':{ color: '#8a2be2', label: i.estadoEsperando, icon: Radio },
  conectado:       { color: '#22c55e', label: i.estadoConectado,       icon: Wifi },
  transfiriendo:   { color: '#00e5ff', label: i.estadoTransfiriendo, icon: Loader2 },
  completado:      { color: '#22c55e', label: i.estadoCompletado, icon: CheckCircle2 },
  error:           { color: '#ff003c', label: i.estadoError, icon: AlertCircle },
})

// ─── Componente Principal ─────────────────────────────────────────────────────
export default function P2PPanel() {
  const t = useT()
  const i = t.p2pPanel
  const STATUS_CONFIG = getStatusConfig(i)

  const { addNotif } = useNotif()
  const [open, setOpen] = useState(false)
  const [selectedRole, setSelectedRole] = useState<P2PRole | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const { status, role, peerConnected, transfer, connect, disconnect, sendFile } = useP2P(
    (info: TransferInfo) => {
      // Cuando se recibe un archivo completo → generar descarga + notificación
      if (info.blob) {
        const url = URL.createObjectURL(info.blob)
        const a = document.createElement('a')
        a.href = url
        a.download = info.fileName
        a.click()
        URL.revokeObjectURL(url)
      }
      addNotif({
        type: 'p2p',
        title: i.archivoRecibido,
        message: `${info.fileName} (${formatSize(info.fileSize)}) ${i.fueRecibido}`,
        icon: '📥'
      })
    }
  )

  const cfg = STATUS_CONFIG[status as keyof ReturnType<typeof getStatusConfig>] ?? STATUS_CONFIG.error
  const StatusIcon = cfg.icon

  const handleConnect = () => {
    if (!selectedRole) return
    connect(selectedRole)
  }

  const handleSendFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    addNotif({
      type: 'p2p',
      title: i.enviandoArchivo,
      message: `${file.name} (${formatSize(file.size)}) ${i.enTransito}`,
      icon: '📤'
    })
    await sendFile(file)
    addNotif({
      type: 'p2p',
      title: i.archivoEnviado,
      message: `${file.name} ${i.llegCorrectamente}`,
      icon: '✅'
    })
    e.target.value = ''
  }

  return (
    <>
      {/* ─── Botón flotante de estado P2P ─── */}
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          display: 'flex', alignItems: 'center', gap: 8,
          background: open ? 'rgba(0,229,255,0.15)' : 'rgba(26,29,45,0.9)',
          border: `1px solid ${cfg.color}50`,
          color: cfg.color, padding: '8px 14px', borderRadius: 10,
          cursor: 'pointer', fontSize: 12, fontWeight: 700,
          transition: 'all 0.2s', boxShadow: `0 0 16px ${cfg.color}20`
        }}
      >
        <StatusIcon size={14} style={['conectando','transfiriendo'].includes(status) ? { animation: 'spin 1.2s linear infinite' } : {}} />
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          P2P
          {peerConnected && (
            <span style={{ width: 6, height: 6, borderRadius: 3, background: '#22c55e', boxShadow: '0 0 6px #22c55e' }} />
          )}
        </span>
      </button>

      {/* ─── Panel desplegable ─── */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.97 }}
            style={{
              position: 'absolute', top: 60, right: 0, zIndex: 500,
              width: 360, background: '#0d0f1a',
              border: '1px solid rgba(0,229,255,0.2)',
              borderRadius: 16, overflow: 'hidden',
              boxShadow: '0 24px 80px rgba(0,0,0,0.8)'
            }}
          >
            {/* Header */}
            <div style={{ background: 'rgba(0,229,255,0.05)', padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Zap size={16} color="#00e5ff" />
                  <span style={{ color: '#fff', fontWeight: 800, fontSize: 15 }}>{i.tituloRed}</span>
                </div>
                <div style={{ color: cfg.color, fontSize: 11, fontWeight: 600, marginTop: 3, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <StatusIcon size={10} style={['conectando','transfiriendo'].includes(status) ? { animation: 'spin 1.2s linear infinite' } : {}} />
                  {cfg.label}
                </div>
              </div>
              <button onClick={() => setOpen(false)} style={{ background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer' }}>
                <X size={16} />
              </button>
            </div>

            <div style={{ padding: 20 }}>
              {/* ─── Estado: Desconectado → Selección de rol ─── */}
              {status === 'desconectado' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <p style={{ color: '#9ca3af', fontSize: 12, lineHeight: 1.6, margin: 0 }}>
                    {i.conectaDirectamente}
                  </p>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    {(['jefe', 'empleado'] as P2PRole[]).map(r => (
                      <button
                        key={r}
                        onClick={() => setSelectedRole(r)}
                        style={{
                          padding: '12px 8px', borderRadius: 10, cursor: 'pointer',
                          fontWeight: 700, fontSize: 12, textAlign: 'center',
                          background: selectedRole === r ? 'rgba(0,229,255,0.15)' : 'rgba(255,255,255,0.04)',
                          border: selectedRole === r ? '1px solid #00e5ff' : '1px solid rgba(255,255,255,0.08)',
                          color: selectedRole === r ? '#00e5ff' : '#9ca3af',
                          transition: 'all 0.2s'
                        }}
                      >
                        {r === 'jefe' ? '{i.soyJefe}' : '{i.soyEmpleado}'}
                        <div style={{ fontSize: 10, opacity: 0.7, fontWeight: 400, marginTop: 4 }}>
                          {r === 'jefe' ? '{i.recibeArchivos}' : '{i.enviaArchivos}'}
                        </div>
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={handleConnect}
                    disabled={!selectedRole}
                    style={{
                      width: '100%', padding: '11px', borderRadius: 10, cursor: selectedRole ? 'pointer' : 'not-allowed',
                      background: selectedRole ? 'linear-gradient(90deg, #00e5ff, #8a2be2)' : 'rgba(255,255,255,0.05)',
                      border: 'none', color: selectedRole ? '#000' : '#6b7280',
                      fontWeight: 800, fontSize: 13, transition: 'all 0.2s'
                    }}
                  >
                    {i.conectarServidor}
                  </button>
                  <p style={{ color: '#4b5563', fontSize: 10, textAlign: 'center', margin: 0 }}>
                    {i.requiereNode.split('node')[0]}<code style={{ color: '#6b7280' }}>node signaling-server.cjs</code>{i.requiereNode.split('.cjs')[1]}
                  </p>
                </div>
              )}

              {/* ─── Estado: Esperando / Conectando ─── */}
              {(status === 'esperando-peer' || status === 'conectando') && (
                <div style={{ textAlign: 'center', padding: '20px 0' }}>
                  <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'rgba(138,43,226,0.1)', border: '1px solid rgba(138,43,226,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
                    <Radio size={28} color="#8a2be2" style={{ animation: 'spin 2s linear infinite' }} />
                  </div>
                  <div style={{ color: '#fff', fontWeight: 700, marginBottom: 8 }}>
                    {role === 'jefe' ? i.esperandoEmpleado : i.esperandoJefe}
                  </div>
                  <div style={{ color: '#6b7280', fontSize: 12, marginBottom: 20 }}>
                    {i.otraPcMismoModo}
                  </div>
                  <button onClick={disconnect} style={{ background: 'rgba(255,0,60,0.1)', border: '1px solid rgba(255,0,60,0.3)', color: '#ff003c', padding: '8px 20px', borderRadius: 8, cursor: 'pointer', fontSize: 12 }}>
                    Cancelar
                  </button>
                </div>
              )}

              {/* ─── Estado: Conectado → Panel de transferencia ─── */}
              {(status === 'conectado' || status === 'transfiriendo' || status === 'completado') && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: 10, padding: '10px 14px' }}>
                    <div style={{ width: 8, height: 8, borderRadius: 4, background: '#22c55e', boxShadow: '0 0 10px #22c55e' }} />
                    <span style={{ color: '#22c55e', fontSize: 12, fontWeight: 700 }}>
                      {i.canalActivo}
                    </span>
                  </div>

                  {/* Panel de envío (solo empleado) */}
                  {role === 'empleado' && status !== 'transfiriendo' && (
                    <div>
                      <div style={{ color: '#9ca3af', fontSize: 11, marginBottom: 8, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.1em' }}>{i.enviarJefe}</div>
                      <input ref={fileInputRef} type="file" style={{ display: 'none' }} onChange={handleSendFile} />
                      <button
                        onClick={() => fileInputRef.current?.click()}
                        style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, background: 'rgba(0,229,255,0.08)', border: '2px dashed rgba(0,229,255,0.3)', borderRadius: 10, padding: '16px', color: '#00e5ff', fontWeight: 700, fontSize: 13, cursor: 'pointer', transition: 'all 0.2s' }}
                      >
                        <Upload size={18} />
                        {i.seleccionarArchivo}
                      </button>
                    </div>
                  )}

                  {/* Panel de recepción (solo jefe) */}
                  {role === 'jefe' && !transfer && (
                    <div style={{ textAlign: 'center', padding: '12px 0', color: '#6b7280', fontSize: 12 }}>
                      <Download size={32} style={{ opacity: 0.3, marginBottom: 10 }} />
                      <div>{i.esperandoEnvio}</div>
                    </div>
                  )}

                  {/* Barra de progreso */}
                  {transfer && (
                    <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 16 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                        <FileText size={16} color="#00e5ff" />
                        <div style={{ flex: 1, overflow: 'hidden' }}>
                          <div style={{ color: '#fff', fontSize: 12, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{transfer.fileName}</div>
                          <div style={{ color: '#6b7280', fontSize: 10 }}>
                            {formatSize(transfer.bytesReceived)} / {formatSize(transfer.fileSize)}
                          </div>
                        </div>
                        <div style={{ color: '#00e5ff', fontWeight: 800, fontSize: 14 }}>{transfer.progress}%</div>
                      </div>

                      <div style={{ height: 6, background: 'rgba(255,255,255,0.05)', borderRadius: 3, overflow: 'hidden' }}>
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${transfer.progress}%` }}
                          style={{ height: '100%', background: transfer.progress === 100 ? '#22c55e' : 'linear-gradient(90deg, #00e5ff, #8a2be2)', borderRadius: 3 }}
                        />
                      </div>

                      {transfer.progress === 100 && (
                        <div style={{ color: '#22c55e', fontSize: 11, fontWeight: 700, marginTop: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                          <CheckCircle2 size={12} /> {i.transfCompletada}
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    onClick={disconnect}
                    style={{ background: 'rgba(255,0,60,0.08)', border: '1px solid rgba(255,0,60,0.2)', color: '#ff003c', padding: '8px', borderRadius: 8, cursor: 'pointer', fontSize: 12, fontWeight: 600 }}
                  >
                    {i.cerrarConexion}
                  </button>
                </div>
              )}

              {/* Error */}
              {status === 'error' && (
                <div style={{ textAlign: 'center', padding: '20px 0' }}>
                  <AlertCircle size={40} color="#ff003c" style={{ marginBottom: 12 }} />
                  <div style={{ color: '#ff003c', fontWeight: 700, marginBottom: 8 }}>{i.errorConexion}</div>
                  <div style={{ color: '#6b7280', fontSize: 12, marginBottom: 16 }}>
                    {i.verificaServidor}<br/>
                    <code style={{ color: '#9ca3af' }}>node signaling-server.cjs</code>
                  </div>
                  <button onClick={disconnect} style={{ background: 'rgba(0,229,255,0.1)', border: '1px solid rgba(0,229,255,0.3)', color: '#00e5ff', padding: '8px 20px', borderRadius: 8, cursor: 'pointer', fontSize: 12 }}>
                    Reintentar
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
