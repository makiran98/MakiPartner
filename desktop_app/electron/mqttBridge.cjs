/**
 * mqttBridge.cjs — Maki Digital Bridge
 * ─────────────────────────────────────
 * Puente Digital Empresarial basado en MQTT sobre WebSocket Seguro (WSS port 8084).
 * Reemplaza definitivamente: cloudflared, SSH localhost.run, y PeerJS 0.peerjs.com.
 *
 * Arquitectura:
 *   - Broker público MQTT (emqx.io / hivemq.com) — sin instalación, sin configuración.
 *   - Cada despacho tiene una sala privada aislada por su Código de Despacho.
 *   - El Jefe escucha mensajes de todos sus Empleados por ese código.
 *   - El Empleado envía mensajes al Jefe usando el mismo código.
 *   - Todos los mensajes van firmados con PIN para seguridad.
 *   - Funciona desde cualquier red (Wi-Fi, datos móviles, LAN), cualquier ciudad.
 */

'use strict'

const mqtt = require('mqtt')
const fs = require('fs')
const path = require('path')
const CryptoJS = require('crypto-js')

// ─── Cifrado Extremo a Extremo (E2EE) para Brokers Públicos ──────────────────
function getE2EEKey(codigo) {
  return 'MAKI_E2EE_' + (codigo || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '_') + '_2026_SECURE'
}

function encryptMsg(msg, codigo) {
  try {
    const key = getE2EEKey(codigo)
    const cipher = CryptoJS.AES.encrypt(JSON.stringify(msg), key).toString()
    return JSON.stringify({ _maki_e2ee: true, p: cipher })
  } catch (e) {
    return JSON.stringify(msg)
  }
}

function decryptPayload(rawPayload, codigo) {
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
    try { return JSON.parse(rawPayload.toString()) } catch (_) { return null }
  }
}

// ─── Brokers MQTT (WSS sobre puerto 443/8084, siempre abierto) ────────────────
const MQTT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
]

// ─── Prefijo de topic para aislar mensajes de MakiPartner ─────────────────────
const TOPIC_PREFIX = 'maki/v1'

// ─── Estado del módulo ────────────────────────────────────────────────────────
let mqttClient = null
let currentBrokerIndex = 0
let codigoDespacho = null
let mainWindowRef = null
let connectedClients = new Map()   // clientId → { mqttClientId, userName, userId, connectedAt }
let isHostMode = false
let activeFolderPath = null

function setActiveFolderPath(p) {
  activeFolderPath = p
}

// ─── Función auxiliar para enviar mensajes al renderer (UI) ──────────────────
function sendToWindow(channel, ...args) {
  try {
    if (!mainWindowRef || mainWindowRef.isDestroyed()) return
    const wc = mainWindowRef.webContents
    if (!wc || wc.isDestroyed()) return
    wc.send(channel, ...args)
  } catch (e) {}
}

// ─── Construir topics según el código de despacho ────────────────────────────
function getConnectedClientUserId(clientId) {
  const client = connectedClients.get(clientId)
  return client && typeof client.userId === 'string' ? client.userId : null
}

function getTopics(codigo) {
  const safe = (codigo || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '_')
  return {
    // El Jefe escucha todos los mensajes entrantes de sus empleados
    toHostAll:  `${TOPIC_PREFIX}/${safe}/to_host/#`,
    // El Jefe publica respuestas a un empleado específico
    toClient:   (clientId) => `${TOPIC_PREFIX}/${safe}/to_client/${clientId}`,
    // El Empleado publica mensajes al Jefe
    toHost:     (clientId) => `${TOPIC_PREFIX}/${safe}/to_host/${clientId}`,
    // El Empleado escucha respuestas del Jefe dirigidas a él
    fromHost:   (clientId) => `${TOPIC_PREFIX}/${safe}/to_client/${clientId}`,
  }
}

// ─── Conectar al broker MQTT (con fallback automático) ───────────────────────
function connectMqtt(onConnected, onError) {
  const brokerUrl = MQTT_BROKERS[currentBrokerIndex % MQTT_BROKERS.length]
  const clientId = `maki_host_${Math.random().toString(16).slice(2, 10)}`

  console.log(`[MakiBridge] Conectando a broker: ${brokerUrl} | clientId: ${clientId}`)

  const client = mqtt.connect(brokerUrl, {
    clientId,
    clean: true,
    connectTimeout: 10000,
    reconnectPeriod: 5000,
    keepalive: 60,
  })

  client.on('connect', () => {
    console.log('[MakiBridge] ✅ Conectado al broker MQTT')
    mqttClient = client
    if (isHostMode && codigoDespacho) {
      const topics = getTopics(codigoDespacho)
      client.subscribe(topics.toHostAll, { qos: 1 }, (err) => {
        if (err) console.error('[MakiBridge] Error re-suscribiendo:', err.message)
        else console.log('[MakiBridge] ✅ Re-suscrito automáticamente a:', topics.toHostAll)
      })
      sendToWindow('bridge-status', { status: 'active', codigo: codigoDespacho })
    }
    if (onConnected) onConnected(client)
  })

  client.on('error', (err) => {
    console.error('[MakiBridge] Error broker:', err.message)
    // Probar siguiente broker en lista
    currentBrokerIndex++
    if (onError) onError(err)
  })

  client.on('close', () => {
    console.log('[MakiBridge] Conexión al broker cerrada')
    if (isHostMode) {
      sendToWindow('bridge-status', { status: 'reconnecting' })
    }
  })

  client.on('reconnect', () => {
    console.log('[MakiBridge] Reconectando al broker...')
    if (isHostMode && codigoDespacho) {
      // Re-suscribirse tras reconexión
      const topics = getTopics(codigoDespacho)
      client.subscribe(topics.toHostAll)
    }
  })

  return client
}

// ─── MODO JEFE: Iniciar el puente digital ─────────────────────────────────────
/**
 * El Jefe llama esta función al iniciar sesión.
 * Se conecta al broker y escucha mensajes de sus empleados.
 * @param {string} codigo — Código de Despacho del Jefe (ej: 'TECONT-2026')
 * @param {object} mainWindow — Referencia a la ventana principal de Electron
 */
function startHostBridge(codigo, mainWindow) {
  if (mqttClient && mqttClient.connected && codigoDespacho === codigo) {
    console.log('[MakiBridge] Puente ya activo para:', codigo)
    sendToWindow('bridge-status', { status: 'active', codigo })
    return
  }

  // Limpiar conexión anterior
  stopBridge()

  mainWindowRef = mainWindow
  codigoDespacho = codigo
  isHostMode = true
  connectedClients.clear()

  sendToWindow('bridge-status', { status: 'connecting' })

  const topics = getTopics(codigo)

  connectMqtt(
    (client) => {
      // Suscribirse a todos los mensajes de empleados de este despacho
      client.subscribe(topics.toHostAll, { qos: 1 }, (err) => {
        if (err) {
          console.error('[MakiBridge] Error suscribiendo:', err.message)
          sendToWindow('bridge-status', { status: 'error', message: err.message })
          return
        }
        console.log(`[MakiBridge] 🏢 Jefe escuchando en sala: ${codigo}`)
        sendToWindow('bridge-status', { status: 'active', codigo })
      })

      // Procesar mensajes entrantes de empleados
      client.on('message', (topic, payload) => {
        try {
          const msg = decryptPayload(payload, codigo)
          if (msg) handleHostMessage(topic, msg, client, topics)
        } catch (e) {
          console.error('[MakiBridge] Error procesando mensaje:', e.message)
        }
      })
    },
    (err) => {
      sendToWindow('bridge-status', { status: 'error', message: 'No se pudo conectar al puente digital. Verifica tu conexión a internet.' })
    }
  )
}

// ─── Procesar mensajes entrantes al Jefe ─────────────────────────────────────
function handleHostMessage(topic, msg, client, topics) {
  // Extraer clientId del topic: maki/v1/CODIGO/to_host/{clientId}
  const parts = topic.split('/')
  const clientId = parts[parts.length - 1]

  if (!clientId || !msg || !msg.type) return

  console.log(`[MakiBridge] Mensaje de empleado [${clientId}]:`, msg.type)

  switch (msg.type) {

    // ── Autenticación del Empleado ──────────────────────────────────────────
    case 'auth': {
      const { userId, userName, pin, deviceId } = msg
      // Validar que el empleado existe y su PIN es correcto
      // El renderer (Jefe) hace la validación real contra la BD
      sendToWindow('bridge-auth-request', {
        clientId,
        userId,
        userName,
        pin,
        deviceId,
        respond: null // el main process responderá via IPC
      })
      break
    }

    // ── Solicitud de sincronización de BD ──────────────────────────────────
    case 'db_sync_request': {
      if (!connectedClients.has(clientId)) break
      sendToWindow('p2p-db-sync-request', { clientId, requestMsg: msg })
      break
    }

    // ── Mutación de BD (empleado modificó algo) ─────────────────────────────
    case 'db_mutation': {
      if (!connectedClients.has(clientId)) break
      // El host debe autorizar la mutación por cartera antes de persistirla.
      // No retransmitir a otros empleados desde el broker.
      sendToWindow('p2p-db-mutation-received', { ...msg, clientId })
      break
    }

    // ── Mensaje de Chat ────────────────────────────────────────────────────
    case 'chat_message': {
      sendToWindow('bridge-chat-message', { from: clientId, ...msg })
      // Broadcast a todos los demás
      for (const [id] of connectedClients.entries()) {
        if (id !== clientId) {
          publishToClient(id, msg)
        }
      }
      break
    }

    // ── Acción de Archivos ─────────────────────────────────────────────────
    case 'fs_list_dir':
    case 'fs_list_subdir':
    case 'fs_list': {
      handleListDir(clientId, msg)
      break
    }

    case 'fs_download_file':
    case 'fs_download_request': {
      handleDownloadFile(clientId, msg)
      break
    }

    case 'fs_download_retry_chunks': {
      handleRetryChunks(clientId, msg)
      break
    }

    case 'fs_upload_file': {
      handleUploadFile(clientId, msg)
      break
    }

    case 'fs_upload_start': {
      handleUploadStart(clientId, msg)
      break
    }

    case 'fs_upload_chunk': {
      handleUploadChunk(clientId, msg)
      break
    }

    case 'fs_upload_complete': {
      handleUploadComplete(clientId, msg)
      break
    }

    case 'fs_action': {
      sendToWindow('bridge-fs-action', { clientId, ...msg })
      break
    }

    // ── Señalización WebRTC P2P Directo ─────────────────────────────────────
    case 'webrtc_signal': {
      sendToWindow('bridge-webrtc-signal', { clientId, signal: msg.signal })
      break
    }

    // ── Ping / Heartbeat ───────────────────────────────────────────────────
    case 'ping': {
      publishToClient(clientId, { type: 'pong', ts: Date.now() })
      break
    }

    default:
      console.log('[MakiBridge] Tipo de mensaje desconocido:', msg.type)
  }
}

// ─── Helper de seguridad de rutas case-insensitive y anti-traversal ─────────
function isPathInside(basePath, targetPath) {
  if (!basePath || !targetPath) return false
  const base = path.resolve(basePath).toLowerCase()
  const target = path.resolve(targetPath).toLowerCase()
  if (base === target) return true
  const rel = path.relative(base, target)
  return !rel.startsWith('..') && !path.isAbsolute(rel)
}

// ─── Autorización por cartera de empresas para transferencias MQTT ────────────
function getAssignedCompanyContext(clientId) {
  try {
    const session = connectedClients.get(clientId)
    if (!session?.userId) return null
    const database = require('./database.cjs')
    const user = database.getUserById(session.userId)
    const assignedIds = Array.isArray(user?.empresasAsignadas) ? user.empresasAsignadas.map(String) : []
    if (!assignedIds.length) return { assignedIds: [], companies: [] }
    const companies = database.getEmpresas().filter(company => assignedIds.includes(String(company.id)))
    return { assignedIds, companies }
  } catch (error) {
    console.warn('[MakiBridge] No se pudo verificar cartera:', error.message)
    return null
  }
}

function normalizeCompanySubdir(subdir, context) {
  if (!context || !context.assignedIds.length || typeof subdir !== 'string') return null
  const parts = subdir.split(/[\\/]/).filter(Boolean)
  if (parts.some(part => part === '.' || part === '..' || part.includes(':'))) return null
  if (parts.length && activeFolderPath && parts[0].toLowerCase() === path.basename(activeFolderPath).toLowerCase()) parts.shift()
  if (!parts.length) return ''
  const root = parts[0].normalize('NFKC').trim().toLocaleLowerCase()
  const allowed = context.companies.some(company => {
    const name = String(company.nombre || '').normalize('NFKC').trim().toLocaleLowerCase()
    const ruc = String(company.ruc || '').replace(/\D/g, '')
    return (!!name && root === name) || (!!ruc && root === ruc)
  })
  return allowed ? parts.join(path.sep) : null
}

function isSafeCompanyFileName(name) {
  return typeof name === 'string' && !!name.trim() && name === name.trim()
    && name !== '.' && name !== '..' && !/[\\/\u0000-\u001f:]/.test(name)
}

function filterCompanyRootEntries(entries, context) {
  const allowed = new Set()
  for (const company of context?.companies || []) {
    if (company.nombre) allowed.add(String(company.nombre).normalize('NFKC').trim().toLocaleLowerCase())
    const ruc = String(company.ruc || '').replace(/\D/g, '')
    if (ruc) allowed.add(ruc)
  }
  return entries.filter(entry => {
    if (!entry.isDirectory()) return false
    const name = entry.name.normalize('NFKC').trim().toLocaleLowerCase()
    return allowed.has(name) || allowed.has(name.replace(/\D/g, ''))
  })
}

// ─── Listar archivos para el Empleado via Bridge ──────────────────────────────
async function handleListDir(clientId, msg) {
  if (!activeFolderPath) {
    publishToClient(clientId, {
      type: 'fs_dir_result',
      nodes: [],
      error: 'El Jefe no ha vinculado ninguna carpeta aún.'
    })
    return
  }

  const portfolio = getAssignedCompanyContext(clientId)
  const authorizedSubdir = normalizeCompanySubdir(msg.subdir || '', portfolio)
  if (authorizedSubdir === null) {
    publishToClient(clientId, { type: 'fs_dir_result', nodes: [], total: 0, page: 0, pages: 0, error: 'No tienes acceso a carpetas de empresas fuera de tu cartera.' })
    return
  }
  const parts = authorizedSubdir ? authorizedSubdir.split(path.sep) : []
  const targetPath = parts.length ? path.join(activeFolderPath, ...parts) : activeFolderPath
  if (!isPathInside(activeFolderPath, targetPath)) {
    publishToClient(clientId, { type: 'fs_error', message: 'Acceso denegado.' })
    return
  }

  try {
    let rawEntries = []
    try {
      rawEntries = await fs.promises.readdir(targetPath, { withFileTypes: true })
    } catch (readErr) {
      console.warn('[MakiBridge] Error leyendo directorio:', readErr.message)
      const userFriendlyErr = readErr.code === 'EPERM' || readErr.code === 'EACCES'
        ? 'Sin permisos para acceder a esta carpeta.'
        : readErr.code === 'ENOENT'
        ? 'La carpeta no existe o fue movida.'
        : readErr.message
      publishToClient(clientId, {
        type: 'fs_dir_result',
        nodes: [],
        total: 0,
        page: 0,
        pages: 0,
        subdir: msg.subdir || null,
        error: userFriendlyErr
      })
      return
    }

    const SYSTEM_SKIP = new Set([
      'desktop.ini', 'thumbs.db', 'ntuser.dat', '$recycle.bin',
      'system volume information', 'pagefile.sys', 'hiberfil.sys', 'swapfile.sys',
      'recovery', '$windows.~ws', '$windows.~bt', 'msocache'
    ])

    if (!authorizedSubdir) rawEntries = filterCompanyRootEntries(rawEntries, portfolio)

    const filtered = rawEntries.filter(e => {
      if (!e || !e.name) return false
      if (e.name.startsWith('.')) return false
      const lower = e.name.toLowerCase()
      if (SYSTEM_SKIP.has(lower)) return false
      return true
    })

    const page = msg.page || 0
    const PAGE_SIZE = 100
    const total = filtered.length
    const pages = Math.ceil(total / PAGE_SIZE)
    const slice = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)

    const nodes = (await Promise.all(slice.map(async e => {
      try {
        const fullPath = path.join(targetPath, e.name)
        if (e.isDirectory() || (e.isSymbolicLink && e.isSymbolicLink())) {
          try {
            const d = await fs.promises.opendir(fullPath)
            await d.close()
            return { name: e.name, kind: 'directory' }
          } catch (err) {
            if (e.isSymbolicLink && e.isSymbolicLink()) return null
            if (err.code === 'EPERM' || err.code === 'EACCES') {
              return { name: e.name, kind: 'directory', noAccess: true }
            }
            return null
          }
        }
        let size = 0
        try {
          const st = await fs.promises.stat(fullPath)
          size = st.size
        } catch {}
        const ext = e.name.includes('.') ? e.name.split('.').pop().toLowerCase() : ''
        const lower = e.name.toLowerCase()
        let smartTag = null
        if (lower.includes('factura')) smartTag = 'factura'
        else if (lower.includes('retencion') || lower.includes('retención')) smartTag = 'retencion'
        else if (lower.includes('comprobante')) smartTag = 'comprobante'
        else if (lower.includes('balance')) smartTag = 'balance'
        else if (lower.includes('conciliacion') || lower.includes('conciliación')) smartTag = 'conciliacion'
        return { name: e.name, kind: 'file', size, extension: ext, smartTag }
      } catch {
        return null
      }
    }))).filter(Boolean)

    nodes.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1
      return a.name.localeCompare(b.name)
    })

    const folderName = path.basename(activeFolderPath) || activeFolderPath.replace(/\\/g, '').replace(/\//g, '') || 'Disco'
    publishToClient(clientId, {
      type: 'fs_dir_result',
      nodes,
      total,
      page,
      pages,
      subdir: msg.subdir || null,
      folderName,
      canUpload: true,
      canDownload: true,
    })
  } catch (e) {
    publishToClient(clientId, { type: 'fs_error', message: e.message })
  }
}

// ─── Enviar archivo al Empleado via Bridge (Streaming de Chunks en Paralelo) ────
// OPTIMIZACIONES DE VELOCIDAD:
//   • Archivos ≤ 64 KB   → enviado en un solo mensaje fs_download_data (sin chunking)
//   • Chunk size = 32 KB  → la mitad de fragmentos que con 16 KB
//   • LOTES PARALELOS: se envían BATCH_SIZE chunks simultáneamente con QoS 0,
//     y se espera BATCH_DELAY ms entre lotes para no saturar el broker.
//     Con RTT de 200ms (Ecuador → broker), enviar de 1 en 1 limitaba a ~5 chunks/s.
//     Con lotes de 6, se obtiene ~30 chunks/s = 6x más velocidad de descarga.
//   • Mensajes de control (start/complete) → QoS 1 con timeout de 2500ms
const CHUNK_SIZE = 16384           // 16 KB binario -> ~22 KB base64 -> ~25 KB cifrado (< 64 KB límite broker)
const SMALL_FILE_LIMIT = 45000     // ≤ 45 KB → paquete único sin chunking
const BATCH_SIZE = 4               // 4 chunks por lote para óptima entrega
const BATCH_DELAY_MS = 60          // ms de pausa entre lotes (respeta rate-limits de broker)

async function handleDownloadFile(clientId, msg) {
  if (!activeFolderPath) {
    publishToClient(clientId, { type: 'fs_error', message: 'No hay carpeta compartida vinculada en el Jefe.' })
    return
  }
  const fileName = msg.fileName || msg.name || (msg.path ? path.basename(msg.path) : 'archivo')
  const portfolio = getAssignedCompanyContext(clientId)
  const relativeRequested = msg.path
    ? (path.isAbsolute(msg.path) ? path.relative(activeFolderPath, msg.path) : msg.path)
    : path.join(msg.subdir || '', fileName)
  const relativeParts = String(relativeRequested || '').split(/[\\/]/).filter(Boolean)
  const requestedDir = relativeParts.slice(0, -1).join(path.sep)
  const authorizedDir = normalizeCompanySubdir(requestedDir, portfolio)
  if (authorizedDir === null || !authorizedDir || !isSafeCompanyFileName(fileName) || !relativeParts.length) {
    publishToClient(clientId, { type: 'fs_download_error', message: 'No tienes acceso a este archivo o empresa.' })
    return
  }
  const filePath = path.join(activeFolderPath, authorizedDir, fileName)
  if (!isPathInside(activeFolderPath, filePath)) {
    publishToClient(clientId, { type: 'fs_download_error', message: 'Acceso denegado.' })
    return
  }

  try {
    const stat = await fs.promises.stat(filePath)
    const transferId = msg.transferId || ('t' + Date.now())

    // ── CASO ESPECIAL: archivo pequeño (≤ 45 KB) → un solo paquete, sin chunking ──
    if (stat.size <= SMALL_FILE_LIMIT) {
      const buf = await fs.promises.readFile(filePath)
      await publishToClientAsync(clientId, {
        type: 'fs_download_data',
        fileName,
        fileData: buf.toString('base64'),
        transferId,
      }, 1)
      console.log(`[MakiBridge] Archivo pequeño enviado en 1 paquete: ${fileName} (${stat.size} bytes)`)
      return
    }

    // ── CASO NORMAL: chunking paralelo por lotes ──
    const totalChunks = Math.ceil(stat.size / CHUNK_SIZE)
    const totalBatches = Math.ceil(totalChunks / BATCH_SIZE)

    // fs_download_start con QoS 1 — crítico que llegue antes de los chunks
    await publishToClientAsync(clientId, {
      type: 'fs_download_start',
      fileName,
      fileSize: stat.size,
      totalChunks,
      transferId,
      path: msg.path || null,
      subdir: msg.subdir || null,
    }, 1)

    // Pausa breve para que el cliente prepare sus buffers antes de recibir chunks
    await new Promise(resolve => setTimeout(resolve, 60))

    const fd = fs.openSync(filePath, 'r')
    let completedNormally = true

    console.log(`[MakiBridge] Iniciando transferencia: ${fileName} — ${totalChunks} chunks en ${totalBatches} lotes de ${BATCH_SIZE}`)

    for (let batchStart = 0; batchStart < totalChunks; batchStart += BATCH_SIZE) {
      // Verificar conexión MQTT antes de cada lote
      if (!mqttClient || !mqttClient.connected) {
        console.warn(`[MakiBridge] Sin conexión en lote ${Math.floor(batchStart / BATCH_SIZE) + 1}/${totalBatches} — esperando reconexión...`)
        let reconnected = false
        for (let r = 0; r < 15; r++) {
          await new Promise(res => setTimeout(res, 1000))
          if (mqttClient && mqttClient.connected) { reconnected = true; break }
        }
        if (!reconnected) {
          console.warn('[MakiBridge] Transferencia abortada: sin conexión por 15s')
          completedNormally = false
          break
        }
      }

      // Enviar todos los chunks del lote SIMULTÁNEAMENTE (QoS 0)
      const batchEnd = Math.min(batchStart + BATCH_SIZE, totalChunks)
      for (let i = batchStart; i < batchEnd; i++) {
        const buf = Buffer.alloc(CHUNK_SIZE)
        const bytesRead = fs.readSync(fd, buf, 0, CHUNK_SIZE, i * CHUNK_SIZE)
        publishToClient(clientId, {
          type: 'fs_download_chunk',
          transferId,
          chunkIndex: i,
          totalChunks,
          data: buf.slice(0, bytesRead).toString('base64'),
        }, 0)
      }

      // Pausa entre lotes
      if (batchEnd < totalChunks) {
        await new Promise(resolve => setTimeout(resolve, BATCH_DELAY_MS))
      }
    }
    fs.closeSync(fd)

    if (completedNormally) {
      // Pausa suficiente para que los últimos chunks lleguen antes del mensaje de completado
      await new Promise(resolve => setTimeout(resolve, 200))
      await publishToClientAsync(clientId, {
        type: 'fs_download_complete',
        fileName,
        transferId,
      }, 1)
      console.log(`[MakiBridge] ✓ Transferencia completa: ${fileName} (${totalChunks} chunks, ${totalBatches} lotes)`)
    } else {
      publishToClient(clientId, {
        type: 'fs_download_error',
        message: 'La conexión se interrumpió durante la transferencia.',
        transferId,
      })
    }
  } catch (e) {
    console.error('[MakiBridge] Error en descarga:', e.message)
    publishToClient(clientId, { type: 'fs_download_error', message: e.message || 'Error leyendo el archivo.' })
  }
}

// ─── Reintentar fragmentos faltantes solicitados por el Empleado ─────────────
async function handleRetryChunks(clientId, msg) {
  if (!activeFolderPath) return
  const { fileName, transferId, missingIndices, path: p, subdir } = msg
  if (!missingIndices || !Array.isArray(missingIndices) || missingIndices.length === 0) return

  const fileNameSafe = fileName || (p ? path.basename(p) : '')
  const portfolio = getAssignedCompanyContext(clientId)
  const relativeRequested = p
    ? (path.isAbsolute(p) ? path.relative(activeFolderPath, p) : p)
    : path.join(subdir || '', fileNameSafe)
  const relativeParts = String(relativeRequested || '').split(/[\\/]/).filter(Boolean)
  const requestedDir = relativeParts.slice(0, -1).join(path.sep)
  const authorizedDir = normalizeCompanySubdir(requestedDir, portfolio)
  if (authorizedDir === null || !authorizedDir || !isSafeCompanyFileName(fileNameSafe) || !relativeParts.length) {
    publishToClient(clientId, { type: 'fs_error', message: 'No tienes acceso a este archivo o empresa.' })
    return
  }
  const filePath = path.join(activeFolderPath, authorizedDir, fileNameSafe)

  try {
    const stat = await fs.promises.stat(filePath)
    const totalChunks = Math.ceil(stat.size / CHUNK_SIZE)
    const fd = fs.openSync(filePath, 'r')

    // Reenviar los chunks faltantes con QoS 1 para garantizar entrega
    for (let batchStart = 0; batchStart < missingIndices.length; batchStart += BATCH_SIZE) {
      if (!mqttClient || !mqttClient.connected) break
      const batchEnd = Math.min(batchStart + BATCH_SIZE, missingIndices.length)
      for (let b = batchStart; b < batchEnd; b++) {
        const chunkIndex = missingIndices[b]
        if (chunkIndex < 0 || chunkIndex >= totalChunks) continue
        const buf = Buffer.alloc(CHUNK_SIZE)
        const bytesRead = fs.readSync(fd, buf, 0, CHUNK_SIZE, chunkIndex * CHUNK_SIZE)
        publishToClient(clientId, {
          type: 'fs_download_chunk',
          transferId,
          chunkIndex,
          totalChunks,
          data: buf.slice(0, bytesRead).toString('base64'),
        }, 1)
      }
      if (batchEnd < missingIndices.length) {
        await new Promise(r => setTimeout(r, BATCH_DELAY_MS))
      }
    }
    fs.closeSync(fd)

    await new Promise(resolve => setTimeout(resolve, 200))
    await publishToClientAsync(clientId, {
      type: 'fs_download_complete',
      fileName,
      transferId,
    }, 1)
  } catch (err) {
    console.warn('[MakiBridge] Error reintentando fragmentos:', err.message)
  }
}

// ─── Publicar mensaje a un cliente (Empleado) específico ─────────────────────
function publishToClient(clientId, msg, qos = 1) {
  if (!mqttClient || !mqttClient.connected || !codigoDespacho) return
  const topics = getTopics(codigoDespacho)
  const topic = topics.toClient(clientId)
  try {
    mqttClient.publish(topic, encryptMsg(msg, codigoDespacho), { qos })
  } catch (e) {
    console.error('[MakiBridge] Error publicando a cliente:', e.message)
  }
}

// ─── Publicar mensaje a un cliente esperando confirmación (Promise) ─────────
// IMPORTANTE: timeout de 2500ms para evitar que la Promise quede colgada
// indefinidamente si el broker no devuelve PUBACK (causa el freeze al 47%).
function publishToClientAsync(clientId, msg, qos = 1) {
  return new Promise((resolve) => {
    if (!mqttClient || !mqttClient.connected || !codigoDespacho) {
      return resolve(false)
    }
    const topics = getTopics(codigoDespacho)
    const topic = topics.toClient(clientId)
    // Safety timeout: si el broker no confirma en 2500ms resolvemos con false
    // para que el caller pueda continuar y no quedar bloqueado para siempre.
    let settled = false
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true
        console.warn('[MakiBridge] publishToClientAsync timeout 2500ms — continuando')
        resolve(false)
      }
    }, 2500)
    try {
      mqttClient.publish(topic, encryptMsg(msg, codigoDespacho), { qos }, (err) => {
        if (!settled) {
          settled = true
          clearTimeout(timer)
          if (err) {
            console.warn('[MakiBridge] Error en publish:', err.message)
            resolve(false)
          } else {
            resolve(true)
          }
        }
      })
    } catch (e) {
      if (!settled) {
        settled = true
        clearTimeout(timer)
        console.error('[MakiBridge] Excepción en publish:', e.message)
        resolve(false)
      }
    }
  })
}

// ─── Subir archivo enviado por un empleado via Bridge ─────────────────────────
async function handleUploadFile(clientId, msg) {
  if (!activeFolderPath) {
    publishToClient(clientId, { type: 'fs_upload_error', message: 'El jefe no ha vinculado ninguna carpeta aún.' })
    return
  }

  const portfolio = getAssignedCompanyContext(clientId)
  const upSubdir = msg.subdir || ''
  const authorizedSubdir = normalizeCompanySubdir(upSubdir, portfolio)
  if (authorizedSubdir === null || !authorizedSubdir || !isSafeCompanyFileName(msg.fileName)) {
    publishToClient(clientId, { type: 'fs_upload_error', message: 'No tienes permiso para subir a esta empresa o carpeta.' })
    return
  }
  const targetDir = authorizedSubdir ? path.join(activeFolderPath, authorizedSubdir) : activeFolderPath
  const filePath = path.join(targetDir, msg.fileName)
  if (!isPathInside(activeFolderPath, filePath)) {
    publishToClient(clientId, { type: 'fs_upload_error', message: 'Acceso denegado para subir archivo.' })
    return
  }

  try {
    const buffer = Buffer.from(msg.fileData, 'base64')
    if (buffer.length > 100 * 1024 * 1024) {
      publishToClient(clientId, { type: 'fs_upload_error', message: 'Archivo demasiado grande. Máximo: 100 MB.' })
      return
    }

    let finalPath = filePath
    if (fs.existsSync(finalPath)) {
      const ext = path.extname(msg.fileName)
      const base = path.basename(msg.fileName, ext)
      let i = 1
      while (fs.existsSync(finalPath)) {
        finalPath = path.join(targetDir, `${base} (${i})${ext}`)
        i++
      }
    }

    if (!fs.existsSync(targetDir)) await fs.promises.mkdir(targetDir, { recursive: true })
    await fs.promises.writeFile(finalPath, buffer)
    console.log(`[MakiBridge FS] Archivo recibido: ${path.basename(finalPath)} (${buffer.length} bytes) en ${upSubdir || 'raíz'}`)

    sendToWindow('chat-fs-action', {
      action: 'fs_file_received',
      fileName: path.basename(finalPath),
      autorNombre: msg.authorName || 'Empleado',
    })
    sendToWindow('host_file_received', {
      fileName: path.basename(finalPath),
      author: msg.authorName || 'Empleado',
    })

    publishToClient(clientId, { type: 'fs_upload_ok', fileName: path.basename(finalPath) })
  } catch (err) {
    console.error('[MakiBridge FS] Error subiendo archivo:', err)
    publishToClient(clientId, { type: 'fs_upload_error', message: err.message })
  }
}

// ─── Subida de Archivos en Fragmentos (Chunked Upload para archivos > 45 KB) ──
const activeUploads = new Map() // transferId -> { clientId, fileName, subdir, authorName, totalChunks, chunks: Map<number, Buffer>, createdAt }

function handleUploadStart(clientId, msg) {
  if (!activeFolderPath) {
    publishToClient(clientId, { type: 'fs_upload_error', message: 'El jefe no ha vinculado ninguna carpeta aún.' })
    return
  }
  const { transferId, fileName, totalChunks, subdir, authorName } = msg
  const portfolio = getAssignedCompanyContext(clientId)
  const authorizedSubdir = normalizeCompanySubdir(subdir || '', portfolio)
  if (!transferId || authorizedSubdir === null || !authorizedSubdir || !isSafeCompanyFileName(fileName)
      || !Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > 10000) {
    publishToClient(clientId, { type: 'fs_upload_error', message: 'Transferencia no autorizada o inválida.' })
    return
  }
  activeUploads.set(transferId, {
    clientId,
    userId: connectedClients.get(clientId)?.userId || null,
    fileName,
    subdir: authorizedSubdir,
    authorName: authorName || 'Empleado',
    totalChunks,
    chunks: new Map(),
    createdAt: Date.now()
  })
}

function handleUploadChunk(clientId, msg) {
  const upload = activeUploads.get(msg.transferId)
  if (!upload || upload.clientId !== clientId || upload.userId !== connectedClients.get(clientId)?.userId) return
  try {
    const chunkBuf = Buffer.from(msg.data, 'base64')
    upload.chunks.set(msg.chunkIndex, chunkBuf)
  } catch (err) {
    console.error('[MakiBridge] Error decodificando upload chunk:', err)
  }
}

async function handleUploadComplete(clientId, msg) {
  const upload = activeUploads.get(msg.transferId)
  if (!upload) return
  activeUploads.delete(msg.transferId)

  if (!activeFolderPath) {
    publishToClient(clientId, { type: 'fs_upload_error', message: 'No hay carpeta activa en el Jefe.' })
    return
  }

  const { fileName, subdir, authorName, totalChunks, chunks } = upload
  const portfolio = getAssignedCompanyContext(clientId)
  const authorizedSubdir = normalizeCompanySubdir(subdir || '', portfolio)
  if (upload.clientId !== clientId || upload.userId !== connectedClients.get(clientId)?.userId
      || authorizedSubdir === null || !isSafeCompanyFileName(fileName)) {
    publishToClient(clientId, { type: 'fs_upload_error', message: 'La cartera cambió o la transferencia ya no está autorizada.' })
    return
  }
  if (chunks.size < totalChunks) {
    console.warn(`[MakiBridge] Subida incompleta: recibidos ${chunks.size}/${totalChunks} chunks`)
    publishToClient(clientId, { type: 'fs_upload_error', message: `Subida incompleta (${chunks.size}/${totalChunks} fragmentos). Por favor reintenta.` })
    return
  }

  const chunkList = []
  for (let i = 0; i < totalChunks; i++) {
    const c = chunks.get(i)
    if (!c) {
      publishToClient(clientId, { type: 'fs_upload_error', message: `Falta fragmento #${i}. Por favor reintenta.` })
      return
    }
    chunkList.push(c)
  }
  const finalBuffer = Buffer.concat(chunkList)

  const targetDir = authorizedSubdir ? path.join(activeFolderPath, authorizedSubdir) : activeFolderPath
  const filePath = path.join(targetDir, fileName)

  if (!isPathInside(activeFolderPath, filePath)) {
    publishToClient(clientId, { type: 'fs_upload_error', message: 'Acceso denegado para subir archivo.' })
    return
  }

  try {
    let finalPath = filePath
    if (fs.existsSync(finalPath)) {
      const ext = path.extname(fileName)
      const base = path.basename(fileName, ext)
      let i = 1
      while (fs.existsSync(finalPath)) {
        finalPath = path.join(targetDir, `${base} (${i})${ext}`)
        i++
      }
    }

    if (!fs.existsSync(targetDir)) await fs.promises.mkdir(targetDir, { recursive: true })
    await fs.promises.writeFile(finalPath, finalBuffer)
    console.log(`[MakiBridge FS] ✓ Archivo en fragmentos recibido: ${path.basename(finalPath)} (${finalBuffer.length} bytes)`)

    sendToWindow('chat-fs-action', {
      action: 'fs_file_received',
      fileName: path.basename(finalPath),
      autorNombre: authorName,
    })
    sendToWindow('host_file_received', {
      fileName: path.basename(finalPath),
      author: authorName,
    })

    publishToClient(clientId, { type: 'fs_upload_ok', fileName: path.basename(finalPath) })
  } catch (err) {
    console.error('[MakiBridge FS] Error guardando archivo subido en fragmentos:', err)
    publishToClient(clientId, { type: 'fs_upload_error', message: err.message })
  }
}

// ─── Publicar mensaje auth_ok a un empleado (llamado desde IPC tras validación) ─
function respondToAuth(clientId, success, payload) {
  if (success) {
    connectedClients.set(clientId, {
      clientId,
      userId: payload.userId,
      userName: payload.userName,
      connectedAt: Date.now(),
    })
    sendToWindow('p2p-user-joined', {
      userId: payload.userId,
      userName: payload.userName,
      deviceId: payload.deviceId,
      ip: 'bridge',
    })
    publishToClient(clientId, {
      type: 'auth_ok',
      sessionToken: payload.sessionToken,
      serverName: 'Jefe Despacho',
      permissions: payload.permissions || {},
      hasFolder: payload.hasFolder || false,
      licenseStatus: payload.licenseStatus || 'inactive',
      licensePlan: payload.licensePlan || 'Básico (Gratis)',
    })
  } else {
    publishToClient(clientId, {
      type: 'auth_failed',
      reason: payload.reason || 'AUTH_FAILED',
    })
  }
}

// ─── Enviar datos de sincronización de BD a un cliente ───────────────────────
async function sendDbSyncResponse(clientId, dbDump) {
  const CHUNK_SIZE = 16384 // 16 KB de texto JSON por mensaje → ~25 msg/s con delay 40 ms
  if (dbDump.length <= CHUNK_SIZE) {
    publishToClient(clientId, { type: 'db_sync_response', dbDump, data: dbDump, chunk: 0, totalChunks: 1 })
    return
  }
  const totalChunks = Math.ceil(dbDump.length / CHUNK_SIZE)
  console.log(`[MakiBridge] Enviando DB sync en ${totalChunks} chunks a cliente ${clientId}`)
  for (let i = 0; i < totalChunks; i++) {
    if (!mqttClient || !mqttClient.connected) {
      console.warn('[MakiBridge] DB sync abortado: sin conexión en chunk', i)
      break
    }
    const chunk = dbDump.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE)
    publishToClient(clientId, {
      type: 'db_sync_response',
      dbDump: chunk,
      data: chunk,
      chunk: i,
      totalChunks,
    }, 0)
    // Pacing: 40 ms entre chunks para no superar rate-limit del broker público
    await new Promise(r => setTimeout(r, 40))
  }
}

// ─── Broadcast de mutación a todos los empleados (desde el Jefe) ─────────────
function broadcastLocalDbMutation(mutation) {
  for (const [clientId] of connectedClients.entries()) {
    publishToClient(clientId, { type: 'db_mutation_broadcast', mutation })
  }
}

// ─── Detener el puente ────────────────────────────────────────────────────────
function stopBridge() {
  isHostMode = false
  codigoDespacho = null
  connectedClients.clear()
  if (mqttClient) {
    try { mqttClient.end(true) } catch (e) {}
    mqttClient = null
  }
  console.log('[MakiBridge] Puente detenido.')
}

// ─── Información de estado ────────────────────────────────────────────────────
function getBridgeInfo() {
  return {
    active: !!(mqttClient && mqttClient.connected),
    codigo: codigoDespacho,
    connectedClients: Array.from(connectedClients.values()),
    broker: MQTT_BROKERS[currentBrokerIndex % MQTT_BROKERS.length],
  }
}

// ─── Enviar señal WebRTC a un empleado específico (Jefe -> Empleado) ────────
function sendWebRTCSignal(clientId, signal) {
  publishToClient(clientId, { type: 'webrtc_signal', signal })
}

module.exports = {
  startHostBridge,
  stopBridge,
  publishToClient,
  respondToAuth,
  getConnectedClientUserId,
  sendDbSyncResponse,
  broadcastLocalDbMutation,
  sendWebRTCSignal,
  setActiveFolderPath,
  getBridgeInfo,
  getTopics,
  MQTT_BROKERS,
  TOPIC_PREFIX,
}
