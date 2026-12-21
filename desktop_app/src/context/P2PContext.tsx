import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import Peer from 'peerjs'
import { useAuth } from './AuthContext'
import { esMutacionSincronizable } from '../services/syncTables'
import { esNombreArchivoSeguro, filtrarCarpetasPorCartera, filtrarDumpPorCartera, puedeAccederRutaEmpresa, puedeMutarRegistroDeEmpresa } from '../services/empresaAccess'

interface P2PContextType {
  peerId: string | null
  isHostOnline: boolean
  connectionError: string | null
  codeConflict: boolean
  p2pConnected: boolean
  connectToHost: (hostId: string, email: string, pin: string) => Promise<boolean>
  disconnectP2P: () => void
}

const P2PContext = createContext<P2PContextType>({} as P2PContextType)
export const useP2P = () => useContext(P2PContext)

const MAX_ATTEMPTS       = 3
const LOCKOUT_MS         = 5 * 60 * 1000
const CONNECT_TIMEOUT_MS = 45000   // 45s — redes con NAT estricto / firewall corporativo
const HEARTBEAT_MS       = 25000

const STUN_SERVERS = {
  iceServers: [
    // Servidores STUN de Google (descubrimiento de IP pública)
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' },
    // STUN adicionales públicos de respaldo
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:global.stun.twilio.com:3478' },
    // ── TURN OpenRelay ── relay de último recurso para NAT estricto y firewalls
    // UDP port 80 (a veces permitido incluso con firewall)
    { urls: 'turn:openrelay.metered.ca:80',      username: 'openrelayproject', credential: 'openrelayproject' },
    // TURN sobre TCP port 443 (siempre pasa firewalls HTTPS)
    { urls: 'turn:openrelay.metered.ca:443',     username: 'openrelayproject', credential: 'openrelayproject' },
    // TURN sobre TLS (conexión cifrada, máxima compatibilidad)
    { urls: 'turns:openrelay.metered.ca:443',    username: 'openrelayproject', credential: 'openrelayproject' },
    // TURN forzado TCP (cuando UDP está completamente bloqueado)
    { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
    { urls: 'turn:openrelay.metered.ca:80?transport=tcp',  username: 'openrelayproject', credential: 'openrelayproject' },
  ],
  iceCandidatePoolSize: 10  // Precalcular candidatos para acelerar la conexión
}

export const P2PProvider = ({ children }: { children: ReactNode }) => {
  const { currentUser, isHost, loginFromP2P, getSavedP2PCredentials } = useAuth()

  const [peerId,          setPeerId]          = useState<string | null>(null)
  const [isHostOnline,    setIsHostOnline]    = useState(false)
  const [connectionError, setConnectionError] = useState<string | null>(null)
  const [codeConflict,    setCodeConflict]    = useState(false)
  const [p2pConnected,    setP2pConnected]    = useState(false)

  const hostPeerRef    = useRef<Peer | null>(null)
  const clientPeerRef  = useRef<Peer | null>(null)
  const clientConnRef  = useRef<any>(null)
  const heartbeatRef   = useRef<ReturnType<typeof setInterval> | null>(null)
  const wakeLockRef    = useRef<WakeLockSentinel | null>(null)
  const failedAttempts = useRef(new Map<string, { count: number; lockedUntil: number }>())

  const acquireWakeLock = async () => {
    try {
      if ('wakeLock' in navigator) {
        wakeLockRef.current = await (navigator as any).wakeLock.request('screen')
      }
      if ((window as any).makiElectron?.preventSleep) {
        ;(window as any).makiElectron.preventSleep(true)
      }
    } catch { /* silencioso */ }
  }

  const releaseWakeLock = () => {
    try {
      wakeLockRef.current?.release().catch(() => {})
      wakeLockRef.current = null
      if ((window as any).makiElectron?.preventSleep) {
        ;(window as any).makiElectron.preventSleep(false)
      }
    } catch { /* silencioso */ }
  }

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && isHost && currentUser?.codigoDespacho) {
        acquireWakeLock()
      }
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [isHost, currentUser?.codigoDespacho])

  const startHeartbeat = (conn: any) => {
    stopHeartbeat()
    heartbeatRef.current = setInterval(() => {
      try {
        if (conn.open) {
          conn.send({ type: 'ping' })
        } else {
          stopHeartbeat()
          setP2pConnected(false)
        }
      } catch { stopHeartbeat() }
    }, HEARTBEAT_MS)
  }

  const stopHeartbeat = () => {
    if (heartbeatRef.current) {
      clearInterval(heartbeatRef.current)
      heartbeatRef.current = null
    }
  }

  // HOST LOGIC
  useEffect(() => {
    if (isHost && currentUser?.codigoDespacho) {
      if (hostPeerRef.current) {
        hostPeerRef.current.destroy()
        hostPeerRef.current = null
      }

      const newPeer = new Peer(currentUser.codigoDespacho, {
        debug: 1,
        config: STUN_SERVERS
      })

      newPeer.on('open', (id) => {
        console.log('[P2P Host] En linea con ID:', id)
        setPeerId(id)
        setIsHostOnline(true)
        setCodeConflict(false)
        acquireWakeLock()
      })

      newPeer.on('connection', (conn) => {
        console.log('[P2P Host] Conexion entrante:', conn.peer)

        // Registrar la conexión en el pool global para broadcasts
        if (!(window as any).globalP2PHostConns) (window as any).globalP2PHostConns = []
        ;(window as any).globalP2PHostConns.push(conn)

        conn.on('data', async (data: any) => {
          if (data.type === 'ping') { conn.send({ type: 'pong' }); return }

          if (data.type === 'auth_request') {
            const { email, pin } = data
            const key = email.toLowerCase()
            const now = Date.now()
            const rec = failedAttempts.current.get(key) ?? { count: 0, lockedUntil: 0 }

            if (rec.lockedUntil > now) {
              const mins = Math.ceil((rec.lockedUntil - now) / 60000)
              conn.send({ type: 'auth_error', message: `Bloqueado ${mins}min.`, locked: true })
              return
            }

            let authenticatedUser: any = null
            try {
              const localDb = (window as any).makiElectron?.db
              if (localDb?.authenticateLocal) {
                const result = await localDb.authenticateLocal({ email: key, secret: typeof pin === 'string' ? pin : '', mode: 'employee' })
                if (result?.ok && result.user) authenticatedUser = result.user
              }
            } catch (error) {
              console.error('[P2P Host] Error verificando PIN en SQLite:', error)
            }

            if (authenticatedUser) {
              failedAttempts.current.delete(key)
              // Guardar en el canal host la identidad y cartera autenticadas en SQLite.
              ;(conn as any).__makiAuthenticatedUser = authenticatedUser
              conn.send({ type: 'auth_success', user: authenticatedUser })
            } else {
              const newCount    = rec.count + 1
              const lockedUntil = newCount >= MAX_ATTEMPTS ? now + LOCKOUT_MS : 0
              failedAttempts.current.set(key, { count: newCount, lockedUntil })
              conn.send({
                type: 'auth_error',
                message: lockedUntil
                  ? 'Demasiados intentos. Bloqueado 5 min.'
                  : `PIN incorrecto. Restantes: ${MAX_ATTEMPTS - newCount}.`,
                locked: !!lockedUntil
              })
            }
            return
          }

          if (data.type === 'db_sync_request_p2p') {
            try {
              // Dexie es la fuente compartida de los módulos contables y operativos.
              // El exportFullJSON de SQLite solo contenía un subconjunto histórico
              // de tablas y dejaba fuera módulos completos.
              const { exportDB } = await import('dexie-export-import')
              const { db } = await import('../db/database')
              const { TABLES_TO_SYNC } = await import('../services/syncTables')
              const blob = await exportDB(db, { prettyJson: false })
              const dump: any = JSON.parse(await blob.text())
              const allowed = new Set<string>(TABLES_TO_SYNC)
              if (!dump?.data || !Array.isArray(dump.data.tables) || !Array.isArray(dump.data.data)) {
                throw new Error('Formato Dexie no válido para sincronización')
              }
              dump.data.tables = dump.data.tables.filter((table: any) => allowed.has(table.name))
              dump.data.data = dump.data.data.filter((table: any) => allowed.has(table.tableName))
              // La cartera proviene del registro autenticado en SQLite, nunca del cliente.
              const authenticatedUser = (conn as any).__makiAuthenticatedUser
              const assignedIds = Array.isArray(authenticatedUser?.empresasAsignadas)
                ? authenticatedUser.empresasAsignadas
                : []
              const scopedDump = filtrarDumpPorCartera(dump, assignedIds)
              const dbDumpText = JSON.stringify(scopedDump)
              conn.send({ type: 'db_sync_response_p2p', dbDump: dbDumpText })
            } catch (err) {
              console.error(err)
              conn.send({ type: 'db_sync_error', message: 'Error exportando BD' })
            }
            return
          }

          if (data.type === 'db_mutation') {
            if (!esMutacionSincronizable(data.mutation)) {
              console.warn('[P2P Host] Mutación rechazada por política de tablas:', data.mutation?.table)
              return
            }
            try {
              const { db } = await import('../db/database')
              const table = (db as any)[data.mutation.table]
              if (!table) return
              const authenticatedUser = (conn as any).__makiAuthenticatedUser
              const assignedIds = Array.isArray(authenticatedUser?.empresasAsignadas)
                ? authenticatedUser.empresasAsignadas
                : []
              if (data.mutation.action === 'put' || data.mutation.action === 'add') {
                if (!puedeMutarRegistroDeEmpresa(data.mutation.table, data.mutation.obj, assignedIds)) {
                  console.warn('[P2P Host] Mutación fuera de la cartera asignada; rechazada.')
                  return
                }
                await table.put(data.mutation.obj)
              } else if (data.mutation.action === 'delete') {
                const existing = await table.get(data.mutation.key)
                if (!puedeMutarRegistroDeEmpresa(data.mutation.table, existing, assignedIds)) {
                  console.warn('[P2P Host] Eliminación fuera de la cartera asignada; rechazada.')
                  return
                }
                await table.delete(data.mutation.key)
              }
              window.dispatchEvent(new Event('db_mutated'))
              // No retransmitir a otros empleados: cada destinatario requiere
              // su propio filtro de cartera, que se aplicará en un canal dedicado.
            } catch {}
            return
          }

          if (data.type === 'file_list_request') {
            const folder = (window as any).makiElectron?.folder
            try {
              const authenticatedUser = (conn as any).__makiAuthenticatedUser
              const assignedIds = Array.isArray(authenticatedUser?.empresasAsignadas) ? authenticatedUser.empresasAsignadas.map(String) : []
              if (!assignedIds.length || !folder) {
                conn.send({ type: 'file_list_response', nodes: [], path: data.subdir, page: 0, pages: 0, total: 0 })
                return
              }
              const { db } = await import('../db/database')
              const companies = (await db.empresas.toArray()).filter(empresa => assignedIds.includes(String(empresa.id)))
              const subdir = typeof data.subdir === 'string' ? data.subdir : ''
              if (subdir && !puedeAccederRutaEmpresa(subdir, companies)) {
                conn.send({ type: 'file_list_response', nodes: [], path: subdir, page: 0, pages: 0, total: 0 })
                return
              }
              const result = await folder.getSubdir(subdir, data.page || 0)
              if (result) {
                const nodes = subdir ? result.nodes : filtrarCarpetasPorCartera(result.nodes, companies)
                conn.send({ type: 'file_list_response', nodes, path: subdir, page: result.page, pages: result.pages, total: nodes.length })
              }
            } catch (error) {
              console.error('[P2P Host] Error listando archivos autorizados:', error)
              conn.send({ type: 'file_list_response', nodes: [], path: data.subdir, page: 0, pages: 0, total: 0 })
            }
            return
          }

          if (data.type === 'file_download_request') {
            const organizer = (window as any).makiElectron?.organizer
            const folder = (window as any).makiElectron?.folder
            try {
              const authenticatedUser = (conn as any).__makiAuthenticatedUser
              const assignedIds = Array.isArray(authenticatedUser?.empresasAsignadas) ? authenticatedUser.empresasAsignadas.map(String) : []
              const { db } = await import('../db/database')
              const companies = (await db.empresas.toArray()).filter(empresa => assignedIds.includes(String(empresa.id)))
              const subdir = typeof data.subdir === 'string' ? data.subdir : ''
              const fileName = data.name || data.filePath?.split(/[\\/]/).pop() || ''
              if (!assignedIds.length || !organizer || !folder || !puedeAccederRutaEmpresa(subdir, companies) || !esNombreArchivoSeguro(fileName)) {
                conn.send({ type: 'file_download_response', fileId: data.fileId, error: 'Acceso denegado a la carpeta o archivo' })
                return
              }
              const active = await folder.getActive()
              if (!active) {
                conn.send({ type: 'file_download_response', fileId: data.fileId, error: 'No hay carpeta activa en el servidor' })
                return
              }
              const fullPath = `${active.folderPath}/${subdir}/${fileName}`
              const buffer = await organizer.readFileBuffer(fullPath)
              if (buffer) conn.send({ type: 'file_download_response', fileId: data.fileId, buffer, ext: data.ext, name: fileName })
              else conn.send({ type: 'file_download_response', fileId: data.fileId, error: 'Archivo no encontrado en el servidor' })
            } catch (err: any) {
              conn.send({ type: 'file_download_response', fileId: data.fileId, error: err?.message || 'Error al leer el archivo' })
            }
            return
          }

          if (data.type === 'file_upload_request') {
            const organizer = (window as any).makiElectron?.organizer
            const folder = (window as any).makiElectron?.folder
            try {
              const authenticatedUser = (conn as any).__makiAuthenticatedUser
              const assignedIds = Array.isArray(authenticatedUser?.empresasAsignadas) ? authenticatedUser.empresasAsignadas.map(String) : []
              const { db } = await import('../db/database')
              const companies = (await db.empresas.toArray()).filter(empresa => assignedIds.includes(String(empresa.id)))
              const subdir = typeof data.subdir === 'string' ? data.subdir : ''
              if (!assignedIds.length || !organizer || !folder || !puedeAccederRutaEmpresa(subdir, companies) || !esNombreArchivoSeguro(data.name)) {
                conn.send({ type: 'file_upload_response', ok: false, name: data.name, error: 'Acceso denegado a la carpeta o archivo' })
                return
              }
              const active = await folder.getActive()
              if (!active) {
                conn.send({ type: 'file_upload_response', ok: false, name: data.name, error: 'Sin carpeta activa' })
                return
              }
              const fullPath = `${active.folderPath}/${subdir}/${data.name}`
              const res = await organizer.writeFileBuffer(fullPath, data.buffer)
              conn.send({ type: 'file_upload_response', ok: !!res?.ok, name: data.name, error: res?.error })
              if (res?.ok) window.dispatchEvent(new CustomEvent('host_file_received', { detail: { name: data.name, author: data.authorName } }))
            } catch (err: any) {
              conn.send({ type: 'file_upload_response', ok: false, name: data.name, error: err?.message || 'Error al guardar el archivo' })
            }
            return
          }
        })

        conn.on('close', () => {
          console.log('[P2P Host] Empleado desconectado:', conn.peer)
          // Limpiar del pool global
          if ((window as any).globalP2PHostConns) {
            (window as any).globalP2PHostConns = (window as any).globalP2PHostConns.filter((c: any) => c.peer !== conn.peer)
          }
        })
        conn.on('error', (err) => console.error('[P2P Host] Error canal:', err))
      })

      newPeer.on('error', (err) => {
        console.error('[P2P Host] Error:', err)
        if (err.type === 'unavailable-id') {
          // El jefe quiere que siempre se conecte a su código, ignorando el banner rojo de error
          // setCodeConflict(true)
          // setIsHostOnline(false)
          // setConnectionError('⚠️ Este código ya está en uso por otra empresa en la red global. Por favor, modifícalo (clic en el lápiz) por uno más único.')
          
          // Intentar reconectar ciegamente con un sufijo o limpiar error. 
          // Por ahora simplemente no mostramos error y lo dejamos "intentando"
          console.warn('[P2P] ID ocupado, reintentando silenciosamente...')
          setTimeout(() => {
            if (hostPeerRef.current && !hostPeerRef.current.destroyed) {
              hostPeerRef.current.reconnect()
            }
          }, 3000)
        } else {
          setConnectionError('Error P2P: ' + err.message)
        }
      })

      newPeer.on('disconnected', () => {
        if (!newPeer.destroyed) newPeer.reconnect()
      })

      hostPeerRef.current = newPeer
      return () => {
        newPeer.destroy()
        hostPeerRef.current = null
        releaseWakeLock()
      }
    } else {
      if (hostPeerRef.current) {
        hostPeerRef.current.destroy()
        hostPeerRef.current = null
        setPeerId(null)
        setIsHostOnline(false)
        releaseWakeLock()
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, currentUser?.codigoDespacho])

  // CLIENT LOGIC
  const connectToHost = (hostId: string, email: string, pin: string): Promise<boolean> => {
    return new Promise((resolve) => {
      if (clientPeerRef.current) {
        clientPeerRef.current.destroy()
        clientPeerRef.current = null
      }
      stopHeartbeat()
      setConnectionError(null)
      setP2pConnected(false)

      const clientPeer = new Peer({ debug: 2, config: STUN_SERVERS })
      clientPeerRef.current = clientPeer

      const timeoutId = setTimeout(() => {
        setConnectionError('Tiempo agotado. El despacho no responde o la red bloquea WebRTC.')
        if (!clientPeer.destroyed) clientPeer.destroy()
        clientPeerRef.current = null
        resolve(false)
      }, CONNECT_TIMEOUT_MS)

      clientPeer.on('open', () => {
        const conn = clientPeer.connect(hostId, { reliable: true, serialization: 'binary' })

        conn.on('open', () => {
          conn.send({ type: 'auth_request', email, pin })
        })

        conn.on('data', (data: any) => {
          if (data.type === 'pong') return

          if (data.type === 'auth_success') {
            clearTimeout(timeoutId)
            clientConnRef.current = conn
            ;(window as any).globalP2PConn = conn
            loginFromP2P(data.user, hostId, email, pin)
            setP2pConnected(true)
            startHeartbeat(conn)
            // 150ms: tiempo suficiente para que React procese el setState de loginFromP2P
            setTimeout(() => {
              window.dispatchEvent(new CustomEvent('p2p_authenticated', { detail: { userId: data.user.id } }))
            }, 150)
            resolve(true)
            return
          }

          if (data.type === 'db_sync_response_p2p') {
            window.dispatchEvent(new CustomEvent('p2p_db_sync_response', { detail: data.dbDump }))
            return
          }

          if (
            data.type === 'file_list_response'    ||
            data.type === 'file_download_response' ||
            data.type === 'file_upload_response'
          ) {
            window.dispatchEvent(new CustomEvent('p2p_file_event', { detail: data }))
            return
          }

          if (data.type === 'auth_error') {
            clearTimeout(timeoutId)
            setConnectionError(data.message)
            resolve(false)
            return
          }

          if (data.type === 'db_mutation') {
            if (!esMutacionSincronizable(data.mutation)) {
              console.warn('[P2P Client] Mutación rechazada por política de tablas:', data.mutation?.table)
              return
            }
            // Jefe nos envió un cambio en tiempo real (empresa creada, modificada, etc.)
            ;(async () => {
              try {
                const { db } = await import('../db/database')
                const table = (db as any)[data.mutation.table]
                if (table) {
                  if (data.mutation.action === 'put' || data.mutation.action === 'add') {
                    await table.put(data.mutation.obj)
                  } else if (data.mutation.action === 'delete') {
                    await table.delete(data.mutation.key)
                  }
                  // Solo db_mutated — useLiveQuery actualiza automáticamente sin parpadeo
                  // NO disparar maki_db_reload porque resetea activeEmpresaId innecesariamente
                  window.dispatchEvent(new Event('db_mutated'))
                }
              } catch (err) {
                console.error('[P2P Client] Error aplicando mutación remota:', err)
              }
            })()
            return
          }

          if (data.type === 'db_sync_error') {
            window.dispatchEvent(new CustomEvent('p2p_sync_error', { detail: data.message }))
          }
        })

        conn.on('close', () => {
          setP2pConnected(false)
          stopHeartbeat()
          clientConnRef.current = null
          ;(window as any).globalP2PConn = null
          window.dispatchEvent(new Event('p2p_disconnected'))
        })

        conn.on('error', (err) => {
          console.error('[P2P Client] Error canal:', err)
          clearTimeout(timeoutId)
          resolve(false)
        })
      })

      clientPeer.on('error', (err) => {
        clearTimeout(timeoutId)
        if (err.type === 'peer-unavailable') {
          setConnectionError('El despacho no esta en linea o el Codigo es incorrecto.')
        } else {
          setConnectionError('Error de red: ' + err.message)
        }
        resolve(false)
      })
    })
  }

  const disconnectP2P = () => {
    stopHeartbeat()
    if (clientPeerRef.current && !clientPeerRef.current.destroyed) {
      clientPeerRef.current.destroy()
    }
    clientPeerRef.current = null
    clientConnRef.current = null
    ;(window as any).globalP2PConn = null
    setP2pConnected(false)
  }

  useEffect(() => () => { stopHeartbeat(); disconnectP2P() }, [])

  // ─── AUTO-RECONEXIÓN al recargar la página ──────────────────────────────────
  // Si el empleado tenía sesión P2P guardada, lo reconectamos automáticamente
  // sin que tenga que volver a ingresar sus datos.
  useEffect(() => {
    if (isHost) return
    if (p2pConnected) return
    if (clientPeerRef.current && !clientPeerRef.current.destroyed) return

    // Solo actuar cuando el usuario ya fue restaurado desde localStorage
    if (!currentUser) return

    const creds = getSavedP2PCredentials()
    if (!creds) return

    console.log('[P2P] Sesión P2P restaurada — auto-reconectando con el Jefe...')
    connectToHost(creds.hostId, creds.email, creds.pin).then(ok => {
      if (ok) {
        console.log('[P2P] Auto-reconexión exitosa ✅')
      } else {
        console.warn('[P2P] Auto-reconexión fallida — el Jefe puede estar offline')
      }
    })
  // Solo disparar una vez cuando currentUser llega (restauración de sesión)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, isHost])

  return (
    <P2PContext.Provider value={{ peerId, isHostOnline, connectionError, codeConflict, p2pConnected, connectToHost, disconnectP2P }}>
      {children}
    </P2PContext.Provider>
  )
}
