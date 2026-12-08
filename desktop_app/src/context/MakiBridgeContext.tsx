/**
 * MakiBridgeContext.tsx — Puente Digital Empresarial Unificado
 * ─────────────────────────────────────────────────────────────
 * Contexto React que maneja toda la comunicación Jefe ↔ Empleado.
 * Soporta dos canales simultáneamente:
 *   1. LAN (WebSocket local port 7432) — misma red/oficina, ultra-rápido
 *   2. MQTT Bridge (broker EMQX/HiveMQ) — cualquier ciudad, cualquier red
 *
 * El usuario solo ingresa: Código de Despacho + Usuario + PIN.
 * El sistema detecta automáticamente qué canal usar y cómo conectar.
 */

import { createContext, useContext, useEffect, useRef, useState, useCallback, type ReactNode } from 'react'
import mqtt from 'mqtt'
import CryptoJS from 'crypto-js'
import { useAuth } from './AuthContext'
import { startWebRTCHostListener } from '../services/webrtcTransfer'

// ─── Cifrado Extremo a Extremo (E2EE) para Brokers Públicos ──────────────────
function getE2EEKey(codigo: string) {
  return 'MAKI_E2EE_' + (codigo || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '_') + '_2026_SECURE'
}

function encryptMsg(msg: object, codigo: string): string {
  try {
    const key = getE2EEKey(codigo)
    const cipher = CryptoJS.AES.encrypt(JSON.stringify(msg), key).toString()
    return JSON.stringify({ _maki_e2ee: true, p: cipher })
  } catch (e) {
    return JSON.stringify(msg)
  }
}

function decryptPayload(rawPayload: any, codigo: string): any {
  try {
    const str = typeof rawPayload === 'string' ? rawPayload : rawPayload.toString()
    const parsed = JSON.parse(str)
    if (parsed && parsed._maki_e2ee && parsed.p) {
      const key = getE2EEKey(codigo)
      const bytes = CryptoJS.AES.decrypt(parsed.p, key)
      const decryptedStr = bytes.toString(CryptoJS.enc.Utf8)
      if (decryptedStr) {
        return JSON.parse(decryptedStr)
      }
    }
    return parsed
  } catch (e) {
    try { return JSON.parse(rawPayload.toString()) } catch { return null }
  }
}

// ─── Brokers MQTT públicos (WSS port 8084) ────────────────────────────────────
const MQTT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
]

const TOPIC_PREFIX = 'maki/v1'

// ─── Tipos ────────────────────────────────────────────────────────────────────
interface BridgeContextType {
  // Estado de conexión
  isConnected: boolean
  bridgeMode: 'offline' | 'lan' | 'bridge' | 'connecting'
  codigoConectado: string | null

  // Para el Empleado: conectar al Jefe
  connectToDespacho: (codigo: string, userName: string, pin: string) => Promise<boolean>
  disconnect: () => void

  // Para el Jefe: iniciar el servidor/puente (llamado automáticamente al login)
  startAsHost: (codigoDespacho: string) => void
  stopHost: () => void

  // Enviar mensaje al canal activo (empleado → jefe o jefe → empleado)
  sendMessage: (msg: object) => void
  sendToClient: (clientId: string, msg: object) => void

  // Estado del Jefe (para mostrar en UI)
  connectedEmployees: Array<{ userId: string; userName: string; connectedAt: number }>

  // ID de cliente local
  clientId: string
}

const MakiBridgeContext = createContext<BridgeContextType>({} as BridgeContextType)
export const useMakiBridge = () => useContext(MakiBridgeContext)

// ─── Helpers de topics ────────────────────────────────────────────────────────
function safeCode(codigo: string) {
  return (codigo || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '_')
}

function topics(codigo: string) {
  const c = safeCode(codigo)
  return {
    toHostAll: `${TOPIC_PREFIX}/${c}/to_host/#`,
    toHost:    (clientId: string) => `${TOPIC_PREFIX}/${c}/to_host/${clientId}`,
    toClient:  (clientId: string) => `${TOPIC_PREFIX}/${c}/to_client/${clientId}`,
    fromHost:  (clientId: string) => `${TOPIC_PREFIX}/${c}/to_client/${clientId}`,
  }
}

// ─── Provider ─────────────────────────────────────────────────────────────────
export function MakiBridgeProvider({ children }: { children: ReactNode }) {
  const { currentUser, isHost } = useAuth()

  const [isConnected, setIsConnected] = useState(false)
  const [bridgeMode, setBridgeMode] = useState<BridgeContextType['bridgeMode']>('offline')
  const [codigoConectado, setCodigoConectado] = useState<string | null>(null)
  const [connectedEmployees, setConnectedEmployees] = useState<BridgeContextType['connectedEmployees']>([])

  // WebSocket LAN (empleado cuando está en misma red)
  const wsClientRef = useRef<WebSocket | null>(null)
  // MQTT client (para ambos modos — host y client)
  const mqttClientRef = useRef<ReturnType<typeof mqtt.connect> | null>(null)
  const myClientIdRef = useRef<string>('cli_' + Date.now() + '_' + Math.random().toString(16).slice(2, 6))
  const brokerIndexRef = useRef(0)
  const activeCodigo = useRef<string | null>(null)
  const isConnectingRef = useRef(false)
  const heartbeatIntervalRef = useRef<any>(null)
  const lastPongRef = useRef<number>(Date.now())

  // ─── Control de Heartbeat (Ping/Pong) ────────────────────────────────────────
  const stopHeartbeat = useCallback(() => {
    if (heartbeatIntervalRef.current) {
      clearInterval(heartbeatIntervalRef.current)
      heartbeatIntervalRef.current = null
    }
  }, [])

  // ─── Helper: publicar mensaje MQTT con cifrado E2EE ────────────────────────
  const sendMqttMessage = useCallback((
    client: ReturnType<typeof mqtt.connect>,
    topic: string,
    msg: object
  ) => {
    try {
      const codigo = activeCodigo.current || ''
      client.publish(topic, encryptMsg(msg, codigo), { qos: 1 })
    } catch (e) {
      console.error('[Bridge] Error publicando MQTT:', e)
    }
  }, [])

  const startHeartbeat = useCallback((
    client: ReturnType<typeof mqtt.connect>,
    codigo: string,
    clientId: string
  ) => {
    stopHeartbeat()
    lastPongRef.current = Date.now()
    heartbeatIntervalRef.current = setInterval(() => {
      if (client && client.connected) {
        const t = topics(codigo)
        sendMqttMessage(client, t.toHost(clientId), { type: 'ping', ts: Date.now() })
      }
    }, 10000)
  }, [stopHeartbeat, sendMqttMessage])

  // ─── Detener todo limpiamente ────────────────────────────────────────────────
  const disconnect = useCallback(() => {
    stopHeartbeat()
    isConnectingRef.current = false
    if (wsClientRef.current) {
      try { wsClientRef.current.close() } catch {}
      wsClientRef.current = null
    }
    if (mqttClientRef.current) {
      try { mqttClientRef.current.end(true) } catch {}
      mqttClientRef.current = null
    }
    activeCodigo.current = null
    setIsConnected(false)
    setBridgeMode('offline')
    setCodigoConectado(null)
    setConnectedEmployees([])
  }, [stopHeartbeat])

  const stopWebRTCHostRef = useRef<(() => void) | null>(null)

  // ─── MODO HOST: iniciar puente cuando el Jefe hace login ────────────────────
  const startAsHost = useCallback((codigoDespacho: string) => {
    if (!codigoDespacho) return
    // El servidor WebSocket local (LAN) lo inicia Electron (main.cjs)
    // Aquí solo iniciamos la escucha MQTT para empleados remotos
    const isElectron = !!(window as any).makiElectron?.p2p
    if (isElectron) {
      ;(window as any).makiElectron.p2p.startServer(codigoDespacho)
        .then(() => console.log('[Bridge] Servidor P2P y puente MQTT iniciados'))
        .catch((e: Error) => console.error('[Bridge] Error iniciando servidor:', e))
    }

    // Activar el listener global WebRTC DataChannel para el Jefe
    if (!stopWebRTCHostRef.current) {
      stopWebRTCHostRef.current = startWebRTCHostListener()
    }

    // Escuchar eventos del puente que vienen del proceso Electron (main)
    setupElectronBridgeListeners()
    activeCodigo.current = codigoDespacho
    setCodigoConectado(codigoDespacho)
    setBridgeMode('bridge')
    setIsConnected(true)
  }, [])

  const stopHost = useCallback(() => {
    const isElectron = !!(window as any).makiElectron?.p2p
    if (isElectron) {
      ;(window as any).makiElectron.p2p.stopServer().catch(() => {})
    }
    if (stopWebRTCHostRef.current) {
      stopWebRTCHostRef.current()
      stopWebRTCHostRef.current = null
    }
    removeElectronBridgeListeners()
    disconnect()
  }, [disconnect])

  // ─── Listeners IPC del proceso Electron (para el Jefe) ──────────────────────
  const setupElectronBridgeListeners = () => {
    const p2pApi = (window as any).makiElectron?.p2p
    if (!p2pApi) return

    // Cuando un empleado solicita autenticarse (viene del bridge)
    p2pApi.onBridgeAuthRequest?.((data: any) => {
      handleIncomingAuthRequest(data)
    })

    // Cuando el empleado solicita sincronización de BD
    p2pApi.onDbSyncRequest?.((data: any) => {
      handleDbSyncRequest(data)
    })

    // Cuando el empleado envía una mutación
    p2pApi.onDbMutationReceived?.((msg: any) => {
      window.dispatchEvent(new CustomEvent('p2p-mutation', { detail: msg }))
    })

    // Señalización WebRTC (Empleado -> Jefe)
    p2pApi.onWebRTCSignal?.((data: any) => {
      window.dispatchEvent(new CustomEvent('webrtc-signal-host', { detail: data }))
    })

    // Estado del puente digital
    p2pApi.onBridgeStatus?.((status: any) => {
      console.log('[Bridge] Estado:', status)
      if (status.status === 'active') {
        setBridgeMode('bridge')
        setIsConnected(true)
      } else if (status.status === 'reconnecting') {
        setBridgeMode('connecting')
      }
    })

    // Empleado conectado/desconectado
    p2pApi.onUserJoined?.((data: any) => {
      setConnectedEmployees(prev => {
        const exists = prev.find(e => e.userId === data.userId)
        if (exists) return prev
        return [...prev, { userId: data.userId, userName: data.userName, connectedAt: Date.now() }]
      })
    })
  }

  const removeElectronBridgeListeners = () => {
    const p2pApi = (window as any).makiElectron?.p2p
    if (!p2pApi) return
    p2pApi.removeAllBridgeListeners?.()
  }

  // ─── Validar auth request de empleado (el Jefe tiene la BD) ─────────────────
  const handleIncomingAuthRequest = async (data: any) => {
    const { clientId, userId, userName, pin } = data
    const isElectron = !!(window as any).makiElectron?.p2p

    // Validar el empleado contra la BD local del Jefe
    const electronDB = (window as any).makiElectron?.db
    let authorized = false
    let userPayload: any = null

    if (electronDB) {
      try {
        const user = await electronDB.getUserByEmail(userId)
        if (user && (user.pin === pin || !user.pin)) {
          authorized = true
          userPayload = {
            userId: user.id,
            userName: user.nombre,
            sessionToken: 'sess_' + Math.random().toString(36).slice(2),
            permissions: { canRead: true, canWrite: user.role !== 'visor' },
            hasFolder: true,
            licenseStatus: 'active',
            licenseKey: '',
            licensePlan: 'Pro',
          }
        }
      } catch {
        // Si no existe, permitir si no hay PIN (modo libre / primer acceso)
        authorized = true
        userPayload = {
          userId: userId,
          userName: userName,
          sessionToken: 'sess_' + Math.random().toString(36).slice(2),
          permissions: { canRead: true, canWrite: true },
          hasFolder: true,
          licenseStatus: 'active',
          licenseKey: '',
          licensePlan: 'Pro',
        }
      }
    } else {
      // Sin BD local, aceptar siempre (modo web sin Electron)
      authorized = true
      userPayload = { userId, userName, sessionToken: Date.now().toString(), permissions: { canRead: true, canWrite: true } }
    }

    if (isElectron) {
      ;(window as any).makiElectron.p2p.respondToAuth(clientId, authorized, { ...userPayload, deviceId: data.deviceId })
    }
  }

  // ─── Solicitud de sincronización de BD del Empleado ─────────────────────────
  const handleDbSyncRequest = async (data: any) => {
    // Delegar al hook useDBSync a través de un evento personalizado
    window.dispatchEvent(new CustomEvent('p2p-db-sync-request', { detail: data }))
  }

  // ─── MODO EMPLEADO: conectar al despacho del Jefe ────────────────────────────
  const connectToDespacho = useCallback(async (
    codigo: string,
    userName: string,
    pin: string
  ): Promise<boolean> => {
    if (!codigo || !userName) return false

    // Si ya estamos conectados con un cliente activo al mismo código, no reiniciar conexión
    if (isConnected && mqttClientRef.current?.connected && activeCodigo.current === codigo) {
      console.log('[Bridge] Ya conectado activamente al despacho:', codigo)
      return true
    }

    // Evitar llamadas duplicadas concurrentes
    if (isConnectingRef.current) {
      console.log('[Bridge] Intento de conexión ya en curso, esperando...')
      return false
    }

    isConnectingRef.current = true
    setBridgeMode('connecting')

    // Si hay un cliente anterior, limpiarlo antes de abrir uno nuevo
    if (mqttClientRef.current) {
      try { mqttClientRef.current.end(true) } catch {}
      mqttClientRef.current = null
    }
    stopHeartbeat()

    // Generar un clientId único por sesión para evitar conflicto de desconexión en el broker
    const clientId = 'cli_' + Date.now() + '_' + Math.random().toString(16).slice(2, 6)
    myClientIdRef.current = clientId

    try {
      // ── Estrategia 1: WebSocket LAN (misma red) ─────────────────────────
      const lanResult = await tryLanConnection(codigo, userName, pin, clientId)
      if (lanResult) {
        setIsConnected(true)
        setBridgeMode('lan')
        setCodigoConectado(codigo)
        activeCodigo.current = codigo
        isConnectingRef.current = false
        return true
      }

      // ── Estrategia 2: Puente Digital MQTT (cualquier red/ciudad) ─────────
      const mqttResult = await tryMqttBridge(codigo, userName, pin, clientId)
      if (mqttResult) {
        setIsConnected(true)
        setBridgeMode('bridge')
        setCodigoConectado(codigo)
        activeCodigo.current = codigo
        isConnectingRef.current = false
        return true
      }

      setBridgeMode('offline')
      isConnectingRef.current = false
      return false
    } catch (err) {
      console.error('[Bridge] Error conectando:', err)
      setBridgeMode('offline')
      isConnectingRef.current = false
      return false
    }
  }, [isConnected, stopHeartbeat])

  // ─── Intentar conexión LAN via WebSocket ─────────────────────────────────────
  const tryLanConnection = async (
    codigo: string,
    userName: string,
    pin: string,
    clientId: string
  ): Promise<boolean> => {
    // LAN solo funciona si detectamos la IP del Jefe por mDNS o la conocemos
    // En esta versión usamos el código como IP si parece una IP (192.168.x.x)
    const isIp = /^\d{1,3}\.\d{1,3}/.test(codigo)
    if (!isIp) return false

    return new Promise((resolve) => {
      try {
        const wsUrl = `ws://${codigo}:7432`
        const ws = new WebSocket(wsUrl)
        const timeout = setTimeout(() => { ws.close(); resolve(false) }, 8000)

        ws.onopen = () => {
          ws.send(JSON.stringify({
            type: 'auth',
            token: 'OPEN',
            userId: userName,
            userName,
            role: 'empleado_full',
            deviceId: clientId,
            pin,
          }))
        }

        ws.onmessage = (e) => {
          try {
            const msg = JSON.parse(e.data)
            if (msg.type === 'auth_ok') {
              clearTimeout(timeout)
              wsClientRef.current = ws
              setupWsClientListeners(ws)
              resolve(true)
            } else if (msg.type === 'auth_failed') {
              clearTimeout(timeout)
              ws.close()
              resolve(false)
            }
          } catch {}
        }

        ws.onerror = () => { clearTimeout(timeout); resolve(false) }
        ws.onclose = () => { clearTimeout(timeout) }
      } catch {
        resolve(false)
      }
    })
  }

  // ─── Escuchar eventos del WebSocket LAN (empleado) ───────────────────────────
  const setupWsClientListeners = (ws: WebSocket) => {
    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data)
        handleIncomingClientMessage(msg)
      } catch {}
    }
    ws.onclose = () => {
      console.log('[Bridge] WS LAN cerrado')
      setIsConnected(false)
      setBridgeMode('offline')
    }
  }

  // ─── Intentar conexión MQTT Bridge ───────────────────────────────────────────
  const tryMqttBridge = (
    codigo: string,
    userName: string,
    pin: string,
    clientId: string
  ): Promise<boolean> => {
    return new Promise((resolve) => {
      const brokerUrl = MQTT_BROKERS[brokerIndexRef.current % MQTT_BROKERS.length]
      const t = topics(codigo)
      let resolved = false
      const authTimeout = setTimeout(() => {
        if (!resolved) {
          resolved = true
          try { mqttClientRef.current?.end(true) } catch {}
          mqttClientRef.current = null
          // Probar siguiente broker
          brokerIndexRef.current++
          resolve(false)
        }
      }, 12000)

      const client = mqtt.connect(brokerUrl, {
        clientId: `maki_emp_${clientId}`,
        clean: true,
        connectTimeout: 8000,
        reconnectPeriod: 0, // no reconectar automáticamente aquí (lo manejamos nosotros)
        keepalive: 30,      // Protocol keepalive a 30s
      })

      client.on('connect', () => {
        console.log('[Bridge] Conectado al broker MQTT como empleado')
        // Suscribirse a respuestas del Jefe
        client.subscribe(t.fromHost(clientId), { qos: 1 }, () => {
          // Enviar auth request al Jefe con cifrado E2EE
          client.publish(t.toHost(clientId), encryptMsg({
            type: 'auth',
            userId: userName,
            userName,
            pin,
            deviceId: clientId,
          }, codigo), { qos: 1 })
        })
      })

      client.on('message', (_topic, payload) => {
        try {
          const msg = decryptPayload(payload, codigo)
          if (!msg) return
          if (!resolved) {
            if (msg.type === 'auth_ok') {
              resolved = true
              clearTimeout(authTimeout)
              mqttClientRef.current = client
              client.options.reconnectPeriod = 5000 // activar reconexión desde ahora
              setupMqttClientListeners(client, codigo, clientId, userName, pin)
              // Pedir sincronización de BD
              setTimeout(() => sendMqttMessage(client, t.toHost(clientId), {
                type: 'db_sync_request',
                clientId,
              }), 500)
              resolve(true)
            } else if (msg.type === 'auth_failed') {
              resolved = true
              clearTimeout(authTimeout)
              try { client.end(true) } catch {}
              resolve(false)
            }
          } else {
            // Ya autenticado — procesar mensajes normales
            handleIncomingClientMessage(msg)
          }
        } catch {}
      })

      client.on('error', (err) => {
        console.error('[Bridge] Error MQTT:', err.message)
        if (!resolved) {
          resolved = true
          clearTimeout(authTimeout)
          resolve(false)
        }
      })
    })
  }

  // ─── Escuchar mensajes del Jefe (para el Empleado) ───────────────────────────
  const setupMqttClientListeners = (
    client: ReturnType<typeof mqtt.connect>,
    codigo: string,
    clientId: string,
    userName: string,
    pin: string
  ) => {
    // 🔑 IMPORTANTE: Eliminar los listeners temporales antes de añadir los definitivos
    client.removeAllListeners('message')
    client.removeAllListeners('close')
    client.removeAllListeners('reconnect')
    client.removeAllListeners('connect')

    // Iniciar heartbeat cada 10 segundos
    startHeartbeat(client, codigo, clientId)

    client.on('message', (_topic, payload) => {
      try {
        const msg = decryptPayload(payload, codigo)
        if (msg) handleIncomingClientMessage(msg)
      } catch {}
    })

    client.on('close', () => {
      console.log('[Bridge] MQTT cerrado — esperando reconexión...')
      setIsConnected(false)
      setBridgeMode('connecting')
    })

    client.on('reconnect', () => {
      console.log('[Bridge] Reconectando al broker MQTT...')
      const t = topics(codigo)
      client.subscribe(t.fromHost(clientId))
    })

    client.on('connect', () => {
      console.log('[Bridge] Reconectado al broker MQTT — re-autenticando con Jefe...')
      setIsConnected(true)
      setBridgeMode('bridge')
      const t = topics(codigo)
      client.subscribe(t.fromHost(clientId), { qos: 1 }, () => {
        // Enviar auth de nuevo
        sendMqttMessage(client, t.toHost(clientId), {
          type: 'auth',
          userId: userName,
          userName,
          pin,
          deviceId: clientId,
        })
        // Luego pedir sync
        setTimeout(() => {
          sendMqttMessage(client, t.toHost(clientId), { type: 'db_sync_request', clientId })
        }, 600)
      })
    })
  }

  // ─── Procesar mensajes recibidos por el Empleado ─────────────────────────────
  const handleIncomingClientMessage = (msg: any) => {
    switch (msg.type) {
      case 'db_sync_response':
        window.dispatchEvent(new CustomEvent('bridge-db-sync-response', { detail: msg }))
        break
      case 'db_mutation_broadcast':
        window.dispatchEvent(new CustomEvent('bridge-db-mutation', { detail: msg.mutation }))
        break
      case 'webrtc_signal':
        window.dispatchEvent(new CustomEvent('webrtc-signal-client', { detail: msg.signal }))
        break
      case 'pong':
        lastPongRef.current = Date.now()
        break // heartbeat recibido correctamente
      default:
        window.dispatchEvent(new CustomEvent('bridge-message', { detail: msg }))
    }
  }

  // ─── Enviar mensaje via canal activo ────────────────────────────────────────
  const sendMessage = useCallback((msg: object) => {
    const codigo = activeCodigo.current
    if (!codigo) return
    const clientId = myClientIdRef.current
    // LAN WebSocket
    if (wsClientRef.current?.readyState === WebSocket.OPEN) {
      wsClientRef.current.send(JSON.stringify(msg))
      return
    }
    // MQTT
    if (mqttClientRef.current?.connected) {
      const t = topics(codigo)
      sendMqttMessage(mqttClientRef.current, t.toHost(clientId), msg)
    }
  }, [sendMqttMessage])

  // ─── Jefe envía mensaje a un cliente específico ──────────────────────────────
  const sendToClient = useCallback((clientId: string, msg: object) => {
    const isElectron = !!(window as any).makiElectron?.p2p
    if (isElectron) {
      // El proceso Electron envía directamente via p2p/bridge
      ;(window as any).makiElectron.p2p.respondToAuth?.(clientId, true, msg)
    }
  }, [])

  // ─── Escuchar mutaciones locales generadas por useDBSync y enviarlas al Jefe vía MQTT/LAN ──
  useEffect(() => {
    const handleBridgeSendMutation = (e: any) => {
      const mutation = e.detail
      if (mutation) {
        console.log('[Bridge] Retransmitiendo mutación local al Jefe vía MQTT/LAN:', mutation)
        sendMessage({ type: 'db_mutation', mutation })
      }
    }
    window.addEventListener('bridge-send-mutation', handleBridgeSendMutation)
    return () => window.removeEventListener('bridge-send-mutation', handleBridgeSendMutation)
  }, [sendMessage])

  // ─── Autoiniciar el puente cuando el Jefe hace login o Empleado tiene código ──
  useEffect(() => {
    if (isHost && currentUser?.codigoDespacho) {
      startAsHost(currentUser.codigoDespacho)
    } else if (!isHost && currentUser?.codigoDespacho && !isConnected && !isConnectingRef.current) {
      connectToDespacho(currentUser.codigoDespacho, currentUser.email, currentUser.pin || '')
    } else if (!currentUser) {
      disconnect()
    }
  }, [isHost, currentUser?.codigoDespacho, currentUser?.email, currentUser?.pin, isConnected, connectToDespacho, startAsHost, disconnect])

  return (
    <MakiBridgeContext.Provider value={{
      isConnected,
      bridgeMode,
      codigoConectado,
      connectToDespacho,
      disconnect,
      startAsHost,
      stopHost,
      sendMessage,
      sendToClient,
      connectedEmployees,
      clientId: myClientIdRef.current,
    }}>
      {children}
    </MakiBridgeContext.Provider>
  )
}
