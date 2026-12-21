// @ts-nocheck
import { useState, useRef, useEffect, useCallback } from 'react'
import { db } from './db/database'
import {
  Send, Search,
  Users, MessageSquare, Wifi, WifiOff,
  Circle, Check, CheckCheck, Server, UserCheck
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { useAuth } from './context/AuthContext'
import { useT } from './context/i18nContext'

// ─── Tipos ────────────────────────────────────────────────────────────────────
interface Mensaje {
  id: string
  autorId: string
  autorNombre: string
  texto: string
  hora: string
  leido: boolean
  tipo: 'texto' | 'sistema' | 'archivo'
  receptorId?: string | null
}

interface UsuarioOnline {
  userId: string
  userName: string
  role: string
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function initials(nombre: string) {
  return nombre.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase()
}

function rolLabel(role: string) {
  const roleTranslations: Record<string, string> = {
    jefe: 'Director', empleado_full: 'Empleado'
  }
  return roleTranslations[role] || role
}

const AVATAR_COLORS = ['#0055ff', '#00aaff', '#7c3aed', '#059669', '#dc2626', '#d97706']
function avatarColor(id: string) {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = id.charCodeAt(i) + ((hash << 5) - hash)
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}

// ─── Acceso a las APIs de Electron ───────────────────────────────────────────
const isElectron = typeof window !== 'undefined' && !!(window as any).makiElectron?.db
const electronDB = isElectron ? (window as any).makiElectron.db : null
const electronChat = isElectron ? (window as any).makiElectron.chat : null

// ─── COMPONENTE PRINCIPAL ─────────────────────────────────────────────────────
export default function Comunicaciones() {
  const { currentUser, isHost, team } = useAuth()
  const co = useT().comunicaciones

  // Estado del chat
  const [mensajes, setMensajes] = useState<Mensaje[]>([])
  const [texto, setTexto] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [receptorId, setReceptorId] = useState<string | null>(null) // null = todos

  // Estado de conexión P2P
  const [serverInfo, setServerInfo] = useState<{ ip: string; port: number } | null>(null)
  const [onlineUsers, setOnlineUsers] = useState<UsuarioOnline[]>([])
  const [wsClient, setWsClient] = useState<WebSocket | null>(null)
  const [conectado, setConectado] = useState(false)
  const [serverIP, setServerIP] = useState('')
  const [showConnectPanel, setShowConnectPanel] = useState(false)

  const endRef = useRef<HTMLDivElement>(null)
  const inputIPRef = useRef<HTMLInputElement>(null)

  // ── Auto-scroll ────────────────────────────────────────────────────────────
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [mensajes])

  // ── Inicializar: cargar mensajes de la DB y configurar eventos ─────────────
  useEffect(() => {
    if (!currentUser) return

    // Cargar historial de mensajes desde SQLite (Electron) o Dexie (navegador)
    const loadMessages = async () => {
      if (electronDB) {
        try {
          const msgs = await electronDB.getMessages(150) as any[]
          setMensajes(msgs.map(m => ({
            id: m.id,
            autorId: m.autor_id,
            autorNombre: m.autor_nombre,
            texto: m.texto,
            hora: m.hora ? new Date(m.hora).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' }) : '--:--',
            leido: !!m.leido,
            tipo: m.tipo || 'texto',
            receptorId: m.receptor_id,
          })))
        } catch (e) {
          console.error('[Chat] Error cargando mensajes:', e)
        }
      } else {
        // Modo navegador: cargar desde Dexie
        try {
          const msgs = await db.mensajesChat.orderBy('hora').limit(150).toArray()
          setMensajes(msgs.map(m => ({
            id: m.id!,
            autorId: m.autorId,
            autorNombre: m.autorNombre,
            texto: m.texto,
            hora: new Date(m.hora).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' }),
            leido: m.leido,
            tipo: m.tipo,
            receptorId: m.receptorId,
          })))
        } catch (e) {
          console.error('[Chat] Error cargando mensajes desde Dexie:', e)
        }
      }
    }

    loadMessages()

    if (isHost && electronChat) {
      // El Jefe: escucha mensajes entrantes de los empleados
      electronChat.onNewMessage((msg: any) => {
        const newMsg: Mensaje = {
          id: msg.id || 'msg' + Date.now(),
          autorId: msg.autorId,
          autorNombre: msg.autorNombre,
          texto: msg.texto,
          hora: msg.hora || '--:--',
          leido: false,
          tipo: 'texto',
          receptorId: msg.receptorId,
        }
        setMensajes(prev => [...prev, newMsg])
      })

      electronChat.onBroadcast((msg: any) => {
        setMensajes(prev => {
          // Evitar duplicados
          if (prev.find(m => m.id === msg.id)) return prev
          return [...prev, {
            id: msg.id,
            autorId: msg.autorId,
            autorNombre: msg.autorNombre,
            texto: msg.texto,
            hora: msg.hora || '--:--',
            leido: false,
            tipo: 'texto',
            receptorId: msg.receptorId,
          }]
        })
      })

      electronChat.onUserJoined((data: any) => {
        setMensajes(prev => [...prev, {
          id: 'sys' + Date.now(),
          autorId: 'sistema',
          autorNombre: 'Sistema',
          texto: `✅ ${data.userName} ${co.seUnio}`,
          hora: new Date().toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' }),
          leido: true,
          tipo: 'sistema',
        }])
        refreshOnlineUsers()
      })

      electronChat.onServerReady((info: { ip: string; port: number }) => {
        setServerInfo(info)
        setConectado(true)
      })

      refreshOnlineUsers()
    }

    return () => {
      if (isHost && electronChat) {
        electronChat.removeListeners()
      }
    }
  }, [currentUser, isHost])

  const refreshOnlineUsers = async () => {
    if (isHost && electronChat) {
      try {
        const users = await electronChat.getOnlineUsers() as UsuarioOnline[]
        const info = await electronChat.getServerInfo()
        setOnlineUsers(users)
        if (info?.running) { setServerInfo({ ip: info.ip, port: info.port }); setConectado(true) }
      } catch (e) {
        console.error('[Chat] Error obteniendo usuarios:', e)
      }
    }
  }

  // ── Empleado conectarse al servidor del Jefe por WebSocket ─────────────────
  const conectarAlServidor = useCallback(() => {
    if (!serverIP.trim() || !currentUser) return

    const wsUrl = `ws://${serverIP.trim()}:45678`
    const ws = new WebSocket(wsUrl)

    ws.onopen = () => {
      // Enviar mensaje de "join" para identificarse
      ws.send(JSON.stringify({
        type: 'join',
        userId: currentUser.id,
        userName: currentUser.nombre,
        role: currentUser.role,
      }))
      setConectado(true)
      setShowConnectPanel(false)
      setMensajes(prev => [...prev, {
        id: 'sys' + Date.now(),
        autorId: 'sistema',
        autorNombre: 'Sistema',
        texto: `✅ ${co.conectadoA} ${serverIP}`,
        hora: new Date().toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' }),
        leido: true,
        tipo: 'sistema',
      }])
    }

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data)

        if (msg.type === 'online_users') {
          setOnlineUsers(msg.users)
        } else if (msg.type === 'user_online') {
          setOnlineUsers(prev => {
            if (prev.find(u => u.userId === msg.userId)) return prev
            return [...prev, { userId: msg.userId, userName: msg.userName, role: msg.role }]
          })
        } else if (msg.type === 'user_offline') {
          setOnlineUsers(prev => prev.filter(u => u.userId !== msg.userId))
        } else if (msg.type === 'message') {
          const newMsg: Mensaje = {
            id: msg.id || 'msg' + Date.now(),
            autorId: msg.autorId,
            autorNombre: msg.autorNombre,
            texto: msg.texto,
            hora: msg.hora || '--:--',
            leido: false,
            tipo: 'texto',
            receptorId: msg.receptorId,
          }
          setMensajes(prev => {
            if (prev.find(m => m.id === msg.id)) return prev
            return [...prev, newMsg]
          })
          // Guardar en DB local
          if (electronDB) {
            electronDB.saveMessage({
              autorId: msg.autorId,
              autorNombre: msg.autorNombre,
              receptorId: msg.receptorId,
              texto: msg.texto,
              tipo: 'texto',
            }).catch(() => {})
          }
        }
      } catch (e) {
        console.error('[Chat WS] Error parseando mensaje:', e)
      }
    }

    ws.onclose = () => {
      setConectado(false)
      setWsClient(null)
      setMensajes(prev => [...prev, {
        id: 'sys' + Date.now(),
        autorId: 'sistema',
        autorNombre: 'Sistema',
        texto: co.reconecta,
        hora: new Date().toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' }),
        leido: true,
        tipo: 'sistema',
      }])
    }

    ws.onerror = () => {
      setMensajes(prev => [...prev, {
        id: 'sys' + Date.now(),
        autorId: 'sistema',
        autorNombre: 'Sistema',
        texto: co.errorConectar.replace('{ip}', serverIP),
        hora: new Date().toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' }),
        leido: true,
        tipo: 'sistema',
      }])
    }

    setWsClient(ws)
  }, [serverIP, currentUser])

  // ── Enviar mensaje ─────────────────────────────────────────────────────────
  const enviarMensaje = async () => {
    if (!texto.trim() || !currentUser) return
    const ahora = new Date().toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' })

    if (isHost && electronChat) {
      // El Jefe envía por IPC → chatServer → broadcast WebSocket
      const packet = await electronChat.sendFromHost(
        { texto: texto.trim(), receptorId },
        currentUser.id,
        currentUser.nombre
      )
      const newMsg: Mensaje = {
        id: packet.id,
        autorId: packet.autorId,
        autorNombre: packet.autorNombre,
        texto: packet.texto,
        hora: packet.hora,
        leido: true,
        tipo: 'texto',
        receptorId: packet.receptorId,
      }
      setMensajes(prev => {
        if (prev.find(m => m.id === packet.id)) return prev
        return [...prev, newMsg]
      })
    } else if (wsClient && wsClient.readyState === WebSocket.OPEN) {
      // El Empleado envía por WebSocket directo al servidor del Jefe
      wsClient.send(JSON.stringify({
        type: 'message',
        texto: texto.trim(),
        receptorId,
      }))
      // Agregar mensaje al estado local (eco)
      setMensajes(prev => [...prev, {
        id: 'local' + Date.now(),
        autorId: currentUser.id,
        autorNombre: currentUser.nombre,
        texto: texto.trim(),
        hora: ahora,
        leido: true,
        tipo: 'texto',
        receptorId,
      }])
      // Guardar en DB local
      if (electronDB) {
        electronDB.saveMessage({
          autorId: currentUser.id,
          autorNombre: currentUser.nombre,
          receptorId,
          texto: texto.trim(),
          tipo: 'texto',
        }).catch(() => {})
      }
    }

    // Guardar en DB local (Electron o Dexie)
    if (isHost && electronChat) {
      // nada extra
    } else if (wsClient && wsClient.readyState === WebSocket.OPEN) {
      // guardado ya hecho arriba
    } else if (!isHost && !electronChat) {
      // Modo navegador sin servidor: guardar localmente en Dexie
      if (!electronDB) {
        const newMsg: Mensaje = {
          id: 'local' + Date.now(),
          autorId: currentUser.id,
          autorNombre: currentUser.nombre,
          texto: texto.trim(),
          hora: ahora,
          leido: true,
          tipo: 'texto',
          receptorId,
        }
        setMensajes(prev => [...prev, newMsg])
        await db.mensajesChat.add({
          id: newMsg.id,
          autorId: newMsg.autorId,
          autorNombre: newMsg.autorNombre,
          texto: newMsg.texto,
          hora: new Date().toISOString(),
          leido: newMsg.leido,
          tipo: newMsg.tipo,
          receptorId: newMsg.receptorId,
        })
      }
    }

    setTexto('')
  }

  // ── Filtrar mensajes por receptor ─────────────────────────────────────────
  const mensajesFiltrados = mensajes.filter(m => {
    if (busqueda) return m.texto.toLowerCase().includes(busqueda.toLowerCase())
    if (!receptorId) return true // Todos los mensajes
    return (
      (m.autorId === currentUser?.id && m.receptorId === receptorId) ||
      (m.autorId === receptorId && (m.receptorId === currentUser?.id || !m.receptorId)) ||
      m.receptorId === null || !m.receptorId
    )
  })

  // ─── Todos los miembros del equipo (excluyendo al usuario actual) para sidebar ─
  const contactos = team.filter(u => u.id !== currentUser?.id)

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div style={{ display: 'flex', height: '100%', background: '#0f111a', borderRadius: 16, overflow: 'hidden' }}>

      {/* ── Sidebar de contactos ─────────────────────────────────────────── */}
      <div style={{ width: 260, background: 'rgba(10,12,18,0.98)', borderRight: '1px solid rgba(255,255,255,0.06)', display: 'flex', flexDirection: 'column' }}>

        {/* Estado del servidor / conexión */}
        <div style={{ padding: '20px 16px 12px', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <span style={{ color: '#fff', fontWeight: 800, fontSize: 15 }}>{co.chatDespacho}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Circle size={8} fill={conectado ? '#22c55e' : '#ef4444'} color={conectado ? '#22c55e' : '#ef4444'} />
              <span style={{ color: conectado ? '#22c55e' : '#ef4444', fontSize: 11, fontWeight: 600 }}>
                {conectado ? co.enLinea2 : co.desconectado}
              </span>
            </div>
          </div>

          {/* Info del servidor (para el Jefe) */}
          {isHost && serverInfo && (
            <div style={{ background: 'rgba(0,170,255,0.07)', border: '1px solid rgba(0,170,255,0.15)', borderRadius: 8, padding: '8px 10px', marginBottom: 8 }}>
              <div style={{ color: '#9ca3af', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', marginBottom: 4 }}>{co.tuIp}</div>
              <div style={{ color: '#00aaff', fontSize: 13, fontWeight: 700, fontFamily: 'monospace' }}>{serverInfo.ip}</div>
              <div style={{ color: '#4b5563', fontSize: 10 }}>{co.puerto} {serverInfo.port}</div>
            </div>
          )}

          {/* Botón conectar (para empleados) */}
          {!isHost && !conectado && (
            <button
              onClick={() => setShowConnectPanel(p => !p)}
              style={{ width: '100%', background: 'linear-gradient(90deg, #0055ff, #00aaff)', border: 'none', borderRadius: 8, padding: '8px 12px', color: '#000', fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            >
              <Wifi size={14} /> {co.conectarJefe}
            </button>
          )}

          {/* Panel de conexión */}
          <AnimatePresence>
            {showConnectPanel && !isHost && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
                <div style={{ marginTop: 8 }}>
                  <div style={{ color: '#9ca3af', fontSize: 10, marginBottom: 4 }}>{co.ipJefe}</div>
                  <input
                    ref={inputIPRef}
                    value={serverIP}
                    onChange={e => setServerIP(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && conectarAlServidor()}
                    placeholder="ej: 192.168.1.100"
                    style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, padding: '7px 10px', color: '#fff', fontSize: 12, outline: 'none', marginBottom: 6 }}
                  />
                  <button
                    onClick={conectarAlServidor}
                    style={{ width: '100%', background: '#22c55e', border: 'none', borderRadius: 6, padding: '7px', color: '#000', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                  >
                    {co.conectar}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Búsqueda */}
        <div style={{ padding: '12px 16px' }}>
          <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px' }}>
            <Search size={14} style={{ color: '#6b7280', flexShrink: 0 }} />
            <input value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar mensajes..."
              style={{ background: 'none', border: 'none', color: '#fff', fontSize: 12, outline: 'none', width: '100%' }} />
          </div>
        </div>

        {/* Lista de contactos */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '0 8px' }}>
          {/* "Todos" */}
          <button
            onClick={() => setReceptorId(null)}
            style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 8px', borderRadius: 10, border: 'none', background: receptorId === null ? 'rgba(0,170,255,0.1)' : 'transparent', cursor: 'pointer', marginBottom: 2 }}
          >
            <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'rgba(0,170,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Users size={16} style={{ color: '#00aaff' }} />
            </div>
            <div style={{ textAlign: 'left' }}>
              <div style={{ color: '#fff', fontSize: 13, fontWeight: 700 }}>{co.general}</div>
              <div style={{ color: '#4b5563', fontSize: 11 }}>{onlineUsers.length} {co.conectados}</div>
            </div>
          </button>

          {/* Contactos del equipo */}
          {contactos.map(u => {
            const online = onlineUsers.find(o => o.userId === u.id)
            return (
              <button
                key={u.id}
                onClick={() => setReceptorId(u.id)}
                style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 8px', borderRadius: 10, border: 'none', background: receptorId === u.id ? 'rgba(0,170,255,0.1)' : 'transparent', cursor: 'pointer', marginBottom: 2 }}
              >
                <div style={{ position: 'relative', flexShrink: 0 }}>
                  <div style={{ width: 36, height: 36, borderRadius: '50%', background: avatarColor(u.id), display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 800, color: '#fff' }}>
                    {initials(u.nombre)}
                  </div>
                  {online && (
                    <div style={{ position: 'absolute', bottom: 0, right: 0, width: 10, height: 10, borderRadius: '50%', background: '#22c55e', border: '2px solid #0a0c10' }} />
                  )}
                </div>
                <div style={{ textAlign: 'left', overflow: 'hidden' }}>
                  <div style={{ color: '#fff', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{u.nombre}</div>
                  <div style={{ color: online ? '#22c55e' : '#4b5563', fontSize: 10 }}>{online ? co.enLinea2 : rolLabel(u.role)}</div>
                </div>
              </button>
            )
          })}
        </div>

        {/* Usuarios online (total) */}
        <div style={{ padding: '12px 16px', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
          <div style={{ color: '#6b7280', fontSize: 10, fontWeight: 600, textTransform: 'uppercase', marginBottom: 4 }}>
            <UserCheck size={11} style={{ display: 'inline', marginRight: 4 }} />
            {onlineUsers.length} {co.conectados}
          </div>
        </div>
      </div>

      {/* ── Panel principal de chat ──────────────────────────────────────── */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>

        {/* Header */}
        <div style={{ padding: '16px 24px', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', gap: 12 }}>
          {receptorId ? (
            <>
              <div style={{ width: 36, height: 36, borderRadius: '50%', background: avatarColor(receptorId), display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 800, color: '#fff' }}>
                {initials(team.find(u => u.id === receptorId)?.nombre || '??')}
              </div>
              <div>
                <div style={{ color: '#fff', fontWeight: 700, fontSize: 15 }}>{team.find(u => u.id === receptorId)?.nombre || co.desconocido}</div>
                <div style={{ color: '#6b7280', fontSize: 11 }}>{co.chatPrivado}</div>
              </div>
            </>
          ) : (
            <>
              <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'rgba(0,170,255,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <MessageSquare size={16} style={{ color: '#00aaff' }} />
              </div>
              <div>
                <div style={{ color: '#fff', fontWeight: 700, fontSize: 15 }}>{co.chatGeneral}</div>
                <div style={{ color: '#6b7280', fontSize: 11 }}>
                  {isHost
                    ? `${co.servidorActivoBadge} · ${onlineUsers.length} ${co.conectados}`
                    : conectado ? co.conectadoRT : co.desconectadoServidor
                  }
                </div>
              </div>
            </>
          )}
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
            {isHost ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: 20, padding: '4px 10px' }}>
                <Server size={12} style={{ color: '#22c55e' }} />
                <span style={{ color: '#22c55e', fontSize: 11, fontWeight: 700 }}>{co.servidorActivoBadge}</span>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: conectado ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)', border: `1px solid ${conectado ? 'rgba(34,197,94,0.2)' : 'rgba(239,68,68,0.2)'}`, borderRadius: 20, padding: '4px 10px' }}>
                {conectado ? <Wifi size={12} style={{ color: '#22c55e' }} /> : <WifiOff size={12} style={{ color: '#ef4444' }} />}
                <span style={{ color: conectado ? '#22c55e' : '#ef4444', fontSize: 11, fontWeight: 700 }}>
                  {conectado ? co.conectadoBadge : co.sinConexion}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Lista de mensajes */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {mensajesFiltrados.length === 0 && (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#374151' }}>
              <MessageSquare size={48} style={{ marginBottom: 16, opacity: 0.3 }} />
              <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>{co.sinMensajesAun}</p>
              <p style={{ margin: '4px 0 0', fontSize: 12 }}>
                {isHost ? co.esperaEmpleados : co.conectaChat}
              </p>
            </div>
          )}

          {mensajesFiltrados.map((msg) => {
            const esMio = msg.autorId === currentUser?.id
            const esSistema = msg.tipo === 'sistema' || msg.autorId === 'sistema'

            if (esSistema) {
              return (
                <div key={msg.id} style={{ textAlign: 'center' }}>
                  <span style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 20, padding: '4px 14px', color: '#6b7280', fontSize: 11 }}>
                    {msg.texto}
                  </span>
                </div>
              )
            }

            return (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                style={{ display: 'flex', justifyContent: esMio ? 'flex-end' : 'flex-start', gap: 10 }}
              >
                {!esMio && (
                  <div style={{ width: 32, height: 32, borderRadius: '50%', background: avatarColor(msg.autorId), display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 800, color: '#fff', flexShrink: 0, alignSelf: 'flex-end' }}>
                    {initials(msg.autorNombre)}
                  </div>
                )}
                <div style={{ maxWidth: '65%' }}>
                  {!esMio && (
                    <div style={{ color: '#9ca3af', fontSize: 11, marginBottom: 4, marginLeft: 4, fontWeight: 600 }}>
                      {msg.autorNombre}
                    </div>
                  )}
                  <div style={{
                    background: esMio ? 'linear-gradient(135deg, #0055ff, #0088ff)' : 'rgba(255,255,255,0.06)',
                    border: esMio ? 'none' : '1px solid rgba(255,255,255,0.08)',
                    borderRadius: esMio ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
                    padding: '10px 14px',
                    color: '#fff',
                    fontSize: 13,
                    lineHeight: 1.5,
                    wordBreak: 'break-word',
                  }}>
                    {msg.texto}
                  </div>
                  <div style={{ color: '#374151', fontSize: 10, marginTop: 4, textAlign: esMio ? 'right' : 'left', display: 'flex', alignItems: 'center', gap: 4, justifyContent: esMio ? 'flex-end' : 'flex-start' }}>
                    {msg.hora}
                    {esMio && (msg.leido ? <CheckCheck size={12} style={{ color: '#00aaff' }} /> : <Check size={12} />)}
                  </div>
                </div>
              </motion.div>
            )
          })}
          <div ref={endRef} />
        </div>

        {/* Input de mensaje */}
        <div style={{ padding: '16px 24px', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
          {!isHost && !conectado && (
            <div style={{ textAlign: 'center', color: '#6b7280', fontSize: 12, marginBottom: 12 }}>
              {co.conectaEnviar}
              <button onClick={() => setShowConnectPanel(true)} style={{ marginLeft: 8, color: '#00aaff', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, fontSize: 12 }}>
                {co.conectar}
              </button>
            </div>
          )}
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end' }}>
            <div style={{ flex: 1, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: '12px 16px', display: 'flex', alignItems: 'center' }}>
              <input
                value={texto}
                onChange={e => setTexto(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && !e.shiftKey && enviarMensaje()}
                placeholder={
                  !isHost && !conectado
                    ? co.conectateChatear
                    : receptorId
                      ? `${co.mensajePrivado.replace('{nombre}', team.find(u => u.id === receptorId)?.nombre || '')}`
                      : co.mensajeDespacho
                }
                disabled={!isHost && !conectado}
                style={{ width: '100%', background: 'none', border: 'none', color: '#fff', fontSize: 13, outline: 'none' }}
              />
            </div>
            <button
              onClick={enviarMensaje}
              disabled={!texto.trim() || (!isHost && !conectado)}
              style={{
                width: 44, height: 44, borderRadius: 12, border: 'none',
                background: texto.trim() ? 'linear-gradient(135deg, #0055ff, #0088ff)' : 'rgba(255,255,255,0.05)',
                color: texto.trim() ? '#fff' : '#374151',
                cursor: texto.trim() ? 'pointer' : 'default',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                flexShrink: 0, transition: 'all 0.2s',
              }}
            >
              <Send size={18} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
