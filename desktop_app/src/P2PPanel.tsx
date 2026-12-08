import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Wifi, WifiOff, X, Server, Shield, RefreshCw, Loader2
} from 'lucide-react'
import { useSecureP2P } from './hooks/useSecureP2P'
import { useAuth } from './context/AuthContext'
import { useT } from './context/i18nContext'

export default function P2PPanel() {
  const { currentUser } = useAuth()
  const t = useT().archivos
  const { info, error, loading, startServer, stopServer, rotateToken, authorizeDevice, revokeDevice, setPermissions, isAvailable } = useSecureP2P()

  const [open, setOpen] = useState(false)
  const isJefe = currentUser?.role === 'jefe'

  // Si no está en electron, no mostramos el panel
  if (!isAvailable) return null

  const isRunning = info?.running

  return (
    <>
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          display: 'flex', alignItems: 'center', gap: 8,
          background: open ? 'rgba(0,170,255,0.15)' : 'rgba(26,29,45,0.9)',
          border: `1px solid ${isRunning ? '#22c55e' : '#6b7280'}50`,
          color: isRunning ? '#22c55e' : '#6b7280', padding: '8px 14px', borderRadius: 10,
          cursor: 'pointer', fontSize: 12, fontWeight: 700,
          transition: 'all 0.2s', boxShadow: `0 0 16px ${isRunning ? '#22c55e' : '#6b7280'}20`
        }}
      >
        {isRunning ? <Wifi size={14} /> : <WifiOff size={14} />}
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          MakiP2P
          {isRunning && (
            <span style={{ width: 6, height: 6, borderRadius: 3, background: '#22c55e', boxShadow: '0 0 6px #22c55e' }} />
          )}
        </span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.97 }}
            style={{
              position: 'absolute', top: 60, right: 0, zIndex: 500,
              width: 380, background: '#0d0f1a',
              border: '1px solid rgba(0,170,255,0.2)',
              borderRadius: 16, overflow: 'hidden',
              boxShadow: '0 24px 80px rgba(0,0,0,0.8)'
            }}
          >
            {/* Header */}
            <div style={{ background: 'rgba(0,170,255,0.05)', padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Shield size={16} color="#00aaff" />
                  <span style={{ color: '#fff', fontWeight: 800, fontSize: 15 }}>{t.p2p?.servidorP2P || 'Servidor P2P Seguro'}</span>
                </div>
                <div style={{ color: isRunning ? '#22c55e' : '#6b7280', fontSize: 11, fontWeight: 600, marginTop: 3, display: 'flex', alignItems: 'center', gap: 6 }}>
                  {isRunning ? (t.p2p?.activoSeguro || 'Active & Secured') : (t.p2p?.desconectado || 'Disconnected')}
                </div>
              </div>
              <button onClick={() => setOpen(false)} style={{ background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer' }}>
                <X size={16} />
              </button>
            </div>

            <div style={{ padding: 20 }}>
              {isJefe ? (
                // ─── VISTA JEFE ───
                isRunning ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div style={{ background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', padding: 12, borderRadius: 8 }}>
                      <div style={{ fontSize: 11, color: '#9ca3af', marginBottom: 4 }}>Conectividad privada</div>
                      <div style={{ color: info.upnpActive ? '#22c55e' : '#f59e0b', fontWeight: 'bold', fontSize: 13 }}>
                        {info.upnpActive ? 'UPnP activo (no recomendado)' : 'LAN / WireGuard · sin abrir puertos P2P'}
                      </div>
                    </div>

                    <div style={{ background: 'rgba(255,255,255,0.05)', padding: 12, borderRadius: 8 }}>
                      <div style={{ fontSize: 11, color: '#9ca3af', marginBottom: 4 }}>{t.p2p?.comparteEmpleados || 'Share this with your employees:'}</div>
                      
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10 }}>
                        <span style={{ color: '#6b7280', fontSize: 12 }}>{t.p2p?.ipServidor || 'Server IP:'}</span>
                        <strong style={{ color: '#00aaff', fontSize: 13 }}>{info.wireguardIP || info.lanIP || info.localIP}</strong>
                      </div>
                      {info.wireguardIP && info.lanIP && (
                        <div style={{ color: '#9ca3af', fontSize: 10, textAlign: 'right', marginTop: 4 }}>LAN: {info.lanIP}</div>
                      )}
                      <div style={{ color: '#9ca3af', fontSize: 10, textAlign: 'right', marginTop: 4 }}>Puerto P2P: {info.port}</div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, alignItems: 'center' }}>
                      </div>
                      
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, alignItems: 'center' }}>
                        <span style={{ color: '#6b7280', fontSize: 12 }}>{t.p2p?.tokenAcceso || 'Access Token:'}</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <strong style={{ color: '#fff', fontSize: 13, letterSpacing: '1px' }}>{info.inviteToken}</strong>
                          <button onClick={rotateToken} title={t.p2p?.generarToken || "Generar nuevo token"} style={{ background: 'none', border: 'none', color: '#9ca3af', cursor: 'pointer' }}>
                            <RefreshCw size={14} />
                          </button>
                        </div>
                      </div>
                      <div style={{ fontSize: 10, color: '#f59e0b', marginTop: 8, textAlign: 'right' }}>
                        {t.p2p?.expiraEn || 'Expires in:'} {info.tokenExpiresIn}
                      </div>
                    </div>

                    {!!info.pendingDevices?.length && (
                      <div style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.3)', padding: 12, borderRadius: 8 }}>
                        <div style={{ color: '#f59e0b', fontWeight: 800, fontSize: 12, marginBottom: 8 }}>
                          Dispositivos pendientes de aprobación ({info.pendingDevices.length})
                        </div>
                        {info.pendingDevices.map((device: any) => (
                          <div key={device.deviceId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '7px 0', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ color: '#fff', fontSize: 12, fontWeight: 700 }}>{device.userName}</div>
                              <div style={{ color: '#9ca3af', fontSize: 10, overflowWrap: 'anywhere' }}>{device.deviceId}</div>
                            </div>
                            <button onClick={() => authorizeDevice(device.deviceId)} style={{ background: '#16a34a', color: '#fff', border: 0, borderRadius: 6, padding: '7px 9px', cursor: 'pointer', fontSize: 11, fontWeight: 800 }}>
                              Aprobar
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {!!info.authorizedDevices?.length && (
                      <div style={{ background: 'rgba(0,170,255,0.06)', border: '1px solid rgba(0,170,255,0.2)', padding: 12, borderRadius: 8 }}>
                        <div style={{ color: '#7dd3fc', fontWeight: 800, fontSize: 12, marginBottom: 8 }}>
                          Dispositivos autorizados ({info.authorizedDevices.length})
                        </div>
                        {info.authorizedDevices.map((device: any) => {
                          const perms = info.userPermissions?.[device.userId] || {}
                          const syncEnabled = perms.canSyncDatabase === true
                          const writeEnabled = perms.canModifyData === true
                          const downloadEnabled = perms.canDownload === true
                          const uploadEnabled = perms.canUpload === true
                          const applyPermissions = (patch: Record<string, any>) => {
                            const next = { canDownload: false, canUpload: false, canDelete: false, canSyncDatabase: false, canModifyData: false, allowedFolders: [], ...perms, ...patch }
                            if (!next.canSyncDatabase) next.canModifyData = false
                            if (patch.canDownload !== undefined || patch.canUpload !== undefined) {
                              if (next.canDownload || next.canUpload) {
                                if (!Array.isArray(next.allowedFolders) || next.allowedFolders.length === 0) next.allowedFolders = null
                              } else {
                                next.allowedFolders = []
                              }
                            }
                            setPermissions(device.userId, next)
                          }
                          return (
                            <div key={device.deviceId} style={{ padding: '8px 0', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ color: '#fff', fontSize: 12, fontWeight: 700 }}>{device.userName}</div>
                                  <div style={{ color: '#9ca3af', fontSize: 10, overflowWrap: 'anywhere' }}>{device.deviceId}</div>
                                </div>
                                <button onClick={() => revokeDevice(device.deviceId)} style={{ background: 'rgba(255,0,60,0.12)', color: '#fb7185', border: '1px solid rgba(255,0,60,0.25)', borderRadius: 6, padding: '6px 8px', cursor: 'pointer', fontSize: 10 }}>
                                  Revocar
                                </button>
                              </div>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                                <button onClick={() => applyPermissions({ canDownload: !downloadEnabled })} style={{ background: downloadEnabled ? 'rgba(34,197,94,0.16)' : 'rgba(255,255,255,0.08)', color: downloadEnabled ? '#4ade80' : '#d1d5db', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 6, padding: '6px 8px', cursor: 'pointer', fontSize: 10 }}>
                                  Descargar {downloadEnabled ? 'permitido' : 'bloqueado'}
                                </button>
                                <button onClick={() => applyPermissions({ canUpload: !uploadEnabled })} style={{ background: uploadEnabled ? 'rgba(34,197,94,0.16)' : 'rgba(255,255,255,0.08)', color: uploadEnabled ? '#4ade80' : '#d1d5db', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 6, padding: '6px 8px', cursor: 'pointer', fontSize: 10 }}>
                                  Subir {uploadEnabled ? 'permitido' : 'bloqueado'}
                                </button>
                                <button onClick={() => applyPermissions({ canSyncDatabase: !syncEnabled })} style={{ background: syncEnabled ? 'rgba(34,197,94,0.16)' : 'rgba(255,255,255,0.08)', color: syncEnabled ? '#4ade80' : '#d1d5db', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 6, padding: '6px 8px', cursor: 'pointer', fontSize: 10 }}>
                                  Sincronización {syncEnabled ? 'activada' : 'desactivada'}
                                </button>
                                <button disabled={!syncEnabled} onClick={() => applyPermissions({ canModifyData: !writeEnabled })} style={{ background: writeEnabled ? 'rgba(245,158,11,0.16)' : 'rgba(255,255,255,0.08)', color: writeEnabled ? '#fbbf24' : '#d1d5db', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 6, padding: '6px 8px', cursor: syncEnabled ? 'pointer' : 'not-allowed', opacity: syncEnabled ? 1 : 0.45, fontSize: 10 }}>
                                  Modificación {writeEnabled ? 'permitida' : 'bloqueada'}
                                </button>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}

                    <div style={{ fontSize: 12, color: '#9ca3af' }}>
                      {t.p2p?.usuariosConectados || 'Connected users:'} <strong style={{ color: '#fff' }}>{info.clientCount}</strong>
                    </div>

                    <button
                      onClick={stopServer}
                      style={{ background: 'rgba(255,0,60,0.1)', border: '1px solid rgba(255,0,60,0.3)', color: '#ff003c', padding: '10px', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 700 }}
                    >
                      {t.p2p?.detenerServidor || 'Stop P2P Server'}
                    </button>
                  </div>
                ) : (
                  <div style={{ textAlign: 'center' }}>
                    <Server size={40} color="#00aaff" style={{ marginBottom: 16 }} />
                    <h4 style={{ color: '#fff', margin: '0 0 8px 0' }}>{t.p2p?.activaDespacho || 'Activate Your Office'}</h4>
                    <p style={{ color: '#9ca3af', fontSize: 12, lineHeight: 1.5, marginBottom: 20 }}>
                      {t.p2p?.permiteContadores || 'Conecta equipos autorizados por la red local o por WireGuard. El servidor no abre puertos P2P automáticamente.'}
                    </p>
                    
                    {error && (
                      <div style={{ background: 'rgba(255,0,60,0.1)', border: '1px solid rgba(255,0,60,0.3)', color: '#ff003c', padding: 8, borderRadius: 6, fontSize: 12, marginBottom: 16 }}>
                        {error}
                      </div>
                    )}

                    <button
                      onClick={startServer}
                      disabled={loading}
                      style={{
                        width: '100%', padding: '12px', borderRadius: 10, cursor: loading ? 'wait' : 'pointer',
                        background: 'linear-gradient(90deg, #00aaff, #0055ff)',
                        border: 'none', color: '#fff', fontWeight: 800, fontSize: 14
                      }}
                    >
                      {loading ? <Loader2 size={18} className="spin" style={{ margin: 'auto' }} /> : (t.p2p?.iniciarServidor || 'Start P2P Server')}
                    </button>
                  </div>
                )
              ) : (
                // ─── VISTA EMPLEADO ───
                <div style={{ textAlign: 'center' }}>
                  <p style={{ color: '#9ca3af', fontSize: 12, marginBottom: 20 }}>
                    {t.p2p?.veSeccionArchivos || 'Go to the Files section to connect to your boss\'s office and enter the security token.'}
                  </p>
                  <button onClick={() => setOpen(false)} style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: 8, cursor: 'pointer' }}>
                    {t.p2p?.cerrar || 'Close'}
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
