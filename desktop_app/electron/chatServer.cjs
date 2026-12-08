/**
 * MakiPartner — Chat Server (WebSocket LAN local)
 * Servidor de chat en tiempo real para la red local del despacho.
 * No requiere internet: funciona con el WiFi/LAN de la oficina.
 */

const { WebSocketServer, WebSocket } = require('ws')
const os = require('os')
const fs = require('fs')
const path = require('path')
const http = require('http')
const crypto = require('crypto')

const CHAT_PORT = 45678
const HTTP_PORT = 8081
/** Límite máximo de tamaño de archivo via WebSocket (100 MB) */
const MAX_FILE_BYTES = 100 * 1024 * 1024

let wss = null
let httpServer = null
let fileTransferToken = null
/** @type {Map<string, {ws: WebSocket, userId: string, userName: string, role: string}>} */
const clients = new Map()
let onMessageCallback = null
let mainWindowRef = null
/** Carpeta del disco del Jefe — el servidor la sirve automáticamente */
let activeFolderPath = null

/**
 * Verifica que una ruta resuelta esté estrictamente dentro del directorio base.
 * Usa normalize+resolve para ser robusto frente a mayusculas y separadores de Windows.
 */
function isPathSafe(resolvedTarget, basePath) {
  const normalBase = path.resolve(basePath).toLowerCase() + path.sep
  const normalTarget = path.resolve(resolvedTarget).toLowerCase()
  return normalTarget.startsWith(normalBase) || normalTarget === path.resolve(basePath).toLowerCase()
}

/**
 * Obtiene la IP local de la computadora en la red LAN
 */
function getLocalIP() {
  const interfaces = os.networkInterfaces()
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address
      }
    }
  }
  return '127.0.0.1'
}

let publicIP = null
let upnpMapped = false
let upnpClient = null

/**
 * Obtiene la IP Pública del router para cruzar ciudades
 */
async function fetchPublicIP() {
  try {
    const res = await fetch('https://api.ipify.org?format=json')
    const data = await res.json()
    return data.ip
  } catch (err) {
    return null
  }
}

/**
 * Intenta abrir el puerto CHAT_PORT en el router via UPnP
 */
async function setupUPnP() {
  try {
    const { default: natUpnp } = await import('nat-upnp-2')
    upnpClient = natUpnp.createClient()

    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        resolve(false)
      }, 8000)

      upnpClient.portMapping({
        public: CHAT_PORT,
        private: CHAT_PORT,
        ttl: 86400,
        description: 'MakiPartner Chat'
      }, (err) => {
        clearTimeout(timeout)
        if (err) {
          upnpMapped = false
          resolve(false)
        } else {
          upnpMapped = true
          resolve(true)
        }
      })
    })
  } catch (err) {
    return false
  }
}

/**
 * Inicia el servidor WebSocket en la computadora del Jefe (host)
 */
async function startChatServer(mainWindow) {
  mainWindowRef = mainWindow
  
  if (wss) return true

  try {
    const [upnpResult, publicIPResult] = await Promise.all([
      setupUPnP(),
      fetchPublicIP()
    ])
    publicIP = publicIPResult

    fileTransferToken = crypto.randomBytes(16).toString('hex')

    // ─── SERVIDOR HTTP PARA DESCARGAS +5GB ───
    httpServer = http.createServer((req, res) => {
      // CORS headers
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')

      if (req.method === 'OPTIONS') {
        res.writeHead(200)
        return res.end()
      }

      try {
        const urlObj = new URL(req.url, `http://${req.headers.host}`)
        if (urlObj.pathname === '/download') {
          const token = urlObj.searchParams.get('token')
          if (token !== fileTransferToken) {
            res.writeHead(403, { 'Content-Type': 'application/json' })
            return res.end(JSON.stringify({ error: 'Acceso Denegado' }))
          }

          if (!activeFolderPath) {
            res.writeHead(400, { 'Content-Type': 'application/json' })
            return res.end(JSON.stringify({ error: 'No hay carpeta activa' }))
          }

          const targetFile = urlObj.searchParams.get('path') || ''
          const parts = targetFile.split('/').filter(Boolean)
          const filePath = path.join(activeFolderPath, ...parts)
          
          const resolvedTarget = path.resolve(filePath)
          const resolvedActive = path.resolve(activeFolderPath)

          if (!resolvedTarget.startsWith(resolvedActive)) {
            res.writeHead(403, { 'Content-Type': 'application/json' })
            return res.end(JSON.stringify({ error: 'Ruta inválida' }))
          }

          if (!fs.existsSync(resolvedTarget)) {
            res.writeHead(404, { 'Content-Type': 'application/json' })
            return res.end(JSON.stringify({ error: 'Archivo no encontrado' }))
          }

          const stat = fs.statSync(resolvedTarget)
          const fileSize = stat.size

          res.writeHead(200, {
            'Content-Length': fileSize,
            'Content-Type': 'application/octet-stream',
            'Content-Disposition': `attachment; filename="${encodeURIComponent(path.basename(resolvedTarget))}"`
          })

          const readStream = fs.createReadStream(resolvedTarget)
          readStream.pipe(res)
          return
        }
      } catch (err) {
        console.error('[HTTP] Error procesando req:', err)
      }
      
      res.writeHead(404)
      res.end()
    })

    httpServer.listen(HTTP_PORT, () => {
      console.log(`[HTTP] Servidor de Archivos en puerto ${HTTP_PORT}`)
    })

    wss = new WebSocketServer({ port: CHAT_PORT })
    
    wss.on('listening', () => {
      const ip = getLocalIP()
      console.log(`[Chat] Servidor iniciado en ws://${ip}:${CHAT_PORT}`)
      console.log(`[Chat] IP Pública: ${publicIP || 'No detectada'}`)
      console.log(`[Chat] UPnP: ${upnpMapped ? '✅ Activo' : '❌ No disponible'}`)
      mainWindow?.webContents.send('chat-server-ready', { ip, publicIP, port: CHAT_PORT, upnp: upnpMapped })
    })

    wss.on('connection', (ws, req) => {
      const clientId = 'c' + Date.now()
      console.log(`[Chat] Nueva conexión: ${clientId} desde ${req.socket.remoteAddress}`)

      ws.on('message', (data) => {
        try {
          const msg = JSON.parse(data.toString())
          handleChatMessage(clientId, ws, msg)
        } catch (e) {
          console.error('[Chat] Error al parsear mensaje:', e.message)
        }
      })

      ws.on('close', () => {
        const client = clients.get(clientId)
        if (client) {
          clients.delete(clientId)
          // Notificar a todos que alguien se desconectó
          broadcast({
            type: 'user_offline',
            userId: client.userId,
            userName: client.userName,
          }, clientId)
          console.log(`[Chat] ${client.userName} desconectado`)
        }
      })

      ws.on('error', (err) => {
        console.error('[Chat] Error de socket:', err.message)
      })
    })

    wss.on('error', (err) => {
      console.error('[Chat] Error del servidor:', err.message)
      mainWindow?.webContents.send('chat-server-error', err.message)
    })

    return true
  } catch (err) {
    console.error('[Chat] No se pudo iniciar el servidor:', err.message)
    return false
  }
}

/**
 * Procesa los mensajes entrantes del WebSocket
 */
function handleChatMessage(clientId, ws, msg) {
  switch (msg.type) {
    // Un empleado se conecta al servidor del Jefe
    case 'join': {
      clients.set(clientId, {
        ws,
        userId: msg.userId,
        userName: msg.userName,
        role: msg.role || 'empleado_full',
      })
      
      // Enviar lista de usuarios online al que se acaba de conectar
      const onlineUsers = Array.from(clients.values()).map(c => ({
        userId: c.userId,
        userName: c.userName,
        role: c.role,
      }))
      ws.send(JSON.stringify({ 
        type: 'online_users', 
        users: onlineUsers,
        fileToken: fileTransferToken,
        httpPort: HTTP_PORT
      }))
      
      // Notificar a los demás que alguien se conectó
      broadcast({
        type: 'user_online',
        userId: msg.userId,
        userName: msg.userName,
        role: msg.role,
      }, clientId)
      
      // Notificar al renderer del host
      mainWindowRef?.webContents.send('chat-user-joined', {
        userId: msg.userId,
        userName: msg.userName,
      })
      
      console.log(`[Chat] ${msg.userName} se unió`)
      break
    }
    
    // Mensaje de chat (texto)
    case 'message': {
      const client = clients.get(clientId)
      if (!client) return
      
      const packet = {
        type: 'message',
        id: 'msg' + Date.now() + Math.random().toString(36).substr(2, 4),
        autorId: client.userId,
        autorNombre: client.userName,
        texto: msg.texto,
        hora: new Date().toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' }),
        receptorId: msg.receptorId || null, // null = broadcast a todos
      }
      
      // Guardar en DB (via callback al main)
      if (onMessageCallback) onMessageCallback(packet)
      
      // Enviar a todos o al destinatario específico
      if (msg.receptorId) {
        // Mensaje privado: enviar solo al destinatario y al emisor
        const target = Array.from(clients.values()).find(c => c.userId === msg.receptorId)
        target?.ws.send(JSON.stringify(packet))
        ws.send(JSON.stringify(packet)) // eco al emisor
      } else {
        // Broadcast: a todos
        broadcast(packet, null)
      }
      
      // Notificar al renderer del host si no es él quien envía
      if (client.role !== 'jefe') {
        mainWindowRef?.webContents.send('chat-new-message', packet)
      }
      break
    }

    // Notificación de "escribiendo..."
    case 'typing': {
      const client = clients.get(clientId)
      if (!client) return
      broadcast({
        type: 'typing',
        userId: client.userId,
        userName: client.userName,
      }, clientId)
      break
    }

    // Transferencia de archivo (metadata primero, luego chunks)
    case 'file_start': {
      const client = clients.get(clientId)
      if (!client) return
      const packet = {
        type: 'file_start',
        transferId: msg.transferId,
        autorId: client.userId,
        autorNombre: client.userName,
        fileName: msg.fileName,
        fileSize: msg.fileSize,
        fileType: msg.fileType,
        receptorId: msg.receptorId || null,
      }
      if (msg.receptorId) {
        const target = Array.from(clients.values()).find(c => c.userId === msg.receptorId)
        target?.ws.send(JSON.stringify(packet))
      } else {
        broadcast(packet, clientId)
      }
      mainWindowRef?.webContents.send('chat-new-message', {
        ...packet,
        type: 'message',
        texto: `📎 ${client.userName} está enviando: ${msg.fileName}`,
        hora: new Date().toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' }),
      })
      break
    }

    // ── Listar directorio con subdir + paginación + manejo robusto de permisos ──
    case 'fs_list_dir': {
      const client = clients.get(clientId)
      if (!client) return
      if (!activeFolderPath) {
        ws.send(JSON.stringify({ type: 'fs_error', message: 'El jefe no ha vinculado ninguna carpeta aún.' }))
        return
      }
      const subdir = msg.subdir || ''
      const page = typeof msg.page === 'number' ? msg.page : 0
      const PAGE_SIZE = 500
      let parts = subdir ? subdir.split(/[\/\\]/).filter(Boolean) : []
      const rootBase = path.basename(activeFolderPath).toLowerCase()
      if (parts.length > 0 && parts[0].toLowerCase() === rootBase) {
        parts.shift()
      }
      const targetPath = parts.length ? path.join(activeFolderPath, ...parts) : activeFolderPath
      // Seguridad: no salir de la carpeta activa
      const resolved = path.resolve(targetPath)
      if (!isPathSafe(resolved, activeFolderPath)) {
        ws.send(JSON.stringify({ type: 'fs_error', message: 'Acceso denegado.' }))
        return
      }
      // Lectura asíncrona para no bloquear el servidor
      fs.promises.readdir(resolved, { withFileTypes: true })
        .then(async rawEntries => {
          const filtered = rawEntries.filter(e => !e.name.startsWith('.'))
          const total = filtered.length
          const pages = Math.ceil(total / PAGE_SIZE)
          const slice = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
          const nodes = await Promise.all(slice.map(async e => {
            if (e.isDirectory()) return { name: e.name, kind: 'directory' }
            let size = 0
            try { const st = await fs.promises.stat(path.join(resolved, e.name)); size = st.size } catch {}
            const ext = e.name.includes('.') ? e.name.split('.').pop().toLowerCase() : ''
            const lower = e.name.toLowerCase()
            let smartTag = null
            if (lower.includes('factura')) smartTag = 'factura'
            else if (lower.includes('retencion') || lower.includes('retención')) smartTag = 'retencion'
            else if (lower.includes('comprobante')) smartTag = 'comprobante'
            else if (lower.includes('balance')) smartTag = 'balance'
            else if (lower.includes('conciliacion') || lower.includes('conciliación')) smartTag = 'conciliacion'
            return { name: e.name, kind: 'file', size, extension: ext, smartTag }
          }))
          nodes.sort((a, b) => {
            if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1
            return a.name.localeCompare(b.name)
          })
          ws.send(JSON.stringify({ type: 'fs_dir_result', nodes, subdir: subdir || null, page, pages, total, canUpload: true, canDownload: true }))
        })
        .catch(e => {
          const errMsg = (e.code === 'EACCES' || e.code === 'EPERM')
            ? 'Sin permisos para leer esta carpeta.'
            : e.code === 'ENOENT'
            ? 'La carpeta no existe o fue movida.'
            : e.message
          ws.send(JSON.stringify({ type: 'fs_error', message: errMsg }))
        })
      break
    }

    // ── Nuevo: Descargar archivo (usado por FileManager.tsx) ──
    case 'fs_download_file': {
      const client = clients.get(clientId)
      if (!client) return
      if (!activeFolderPath) return
      const dlSubdir = msg.subdir || ''
      let filePath = ''
      if (dlSubdir) {
        let parts = dlSubdir.split(/[\/\\]/).filter(Boolean)
        const rootBase = path.basename(activeFolderPath).toLowerCase()
        if (parts.length > 0 && parts[0].toLowerCase() === rootBase) {
          parts.shift()
        }
        filePath = parts.length ? path.join(activeFolderPath, ...parts, msg.fileName) : path.join(activeFolderPath, msg.fileName)
      } else {
        filePath = path.join(activeFolderPath, msg.fileName)
      }
      
      const resolvedTarget = path.resolve(filePath)
      const resolvedActive = path.resolve(activeFolderPath)
      
      if (!resolvedTarget.startsWith(resolvedActive)) {
        ws.send(JSON.stringify({ type: 'fs_download_error', message: 'Acceso denegado.' }))
        return
      }
      try {
        const stat = fs.statSync(resolvedTarget)
        const CHUNK_SIZE = 256 * 1024
        if (stat.size > CHUNK_SIZE) {
          // Archivo grande: enviar en chunks
          const fd = fs.openSync(filePath, 'r')
          const totalChunks = Math.ceil(stat.size / CHUNK_SIZE)
          const transferId = msg.transferId || ('t' + Date.now())
          ws.send(JSON.stringify({ type: 'fs_download_start', fileName: msg.fileName, totalChunks, transferId }))
          for (let i = 0; i < totalChunks; i++) {
            const buf = Buffer.alloc(Math.min(CHUNK_SIZE, stat.size - i * CHUNK_SIZE))
            fs.readSync(fd, buf, 0, buf.length, i * CHUNK_SIZE)
            ws.send(JSON.stringify({ type: 'fs_download_chunk', transferId, chunkIndex: i, data: buf.toString('base64') }))
          }
          fs.closeSync(fd)
          ws.send(JSON.stringify({ type: 'fs_download_complete', transferId }))
        } else {
          // Archivo pequeño: un solo mensaje
          const buffer = fs.readFileSync(filePath)
          ws.send(JSON.stringify({ type: 'fs_download_data', fileName: msg.fileName, fileData: buffer.toString('base64') }))
        }
      } catch (e) {
        console.error('[Chat FS] Error descargando archivo:', e.message)
        ws.send(JSON.stringify({ type: 'fs_download_error', message: `No se pudo leer: ${msg.fileName} (${e.code || e.message})` }))
      }
      break
    }

    // ── Nuevo: Subir archivo (usado por FileManager.tsx) ──
    case 'fs_upload_file': {
      const client = clients.get(clientId)
      if (!client) return
      if (!activeFolderPath) return
      const upSubdir = msg.subdir || ''
      const parts = upSubdir ? upSubdir.split(/[\/\\]/).filter(Boolean) : []
      const targetDir = parts.length ? path.join(activeFolderPath, ...parts) : activeFolderPath
      const filePath = path.join(targetDir, msg.fileName)
      // Seguridad: evitar path traversal (normalizado, robusto en Windows)
      if (!isPathSafe(filePath, activeFolderPath)) {
        ws.send(JSON.stringify({ type: 'fs_error', message: 'Acceso denegado para subir archivo.' }))
        return
      }
      try {
        const buffer = Buffer.from(msg.fileData, 'base64')
        // ── Cuota de 100 MB por archivo ──────────────────────────────────────
        if (buffer.length > MAX_FILE_BYTES) {
          ws.send(JSON.stringify({ type: 'fs_error', message: `Archivo demasiado grande. Máximo: 100 MB.` }))
          return
        }
        // ── Anti-sobreescritura: sufijo numérico si ya existe ─────────────────────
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
        if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true })
        fs.writeFileSync(finalPath, buffer)
        console.log(`[Chat FS] Archivo recibido de ${client.userName}: ${path.basename(finalPath)} (${buffer.length} bytes) en ${upSubdir || 'raíz'}`)
        // Notificar al Jefe que llegó un archivo nuevo
        if (mainWindowRef) {
          mainWindowRef.webContents.send('chat-fs-action', {
            action: 'fs_file_received',
            fileName: path.basename(finalPath),
            autorNombre: client.userName,
          })
        }
        ws.send(JSON.stringify({ type: 'fs_upload_ok', fileName: path.basename(finalPath) }))
      } catch (e) {
        console.error('[Chat FS] Error guardando archivo:', e.message)
        ws.send(JSON.stringify({ type: 'fs_error', message: `No se pudo guardar: ${msg.fileName}` }))
      }
      break
    }

    // Comandos P2P del sistema de archivos — manejados en Node.js directamente (formato legado)
    case 'fs_action': {
      const client = clients.get(clientId)
      if (!client) return

      const action = msg.action

      // ── Listar directorio (legado) ──
      if (action === 'fs_request_dir') {
        if (!activeFolderPath) {
          ws.send(JSON.stringify({ type: 'fs_action', action: 'fs_error', message: 'El jefe no ha vinculado ninguna carpeta aún.' }))
          return
        }
        try {
          const entries = fs.readdirSync(activeFolderPath, { withFileTypes: true })
          const nodes = entries
            .filter(e => !e.name.startsWith('.'))
            .map(e => {
              if (e.isDirectory()) return { name: e.name, kind: 'directory' }
              let size = 0
              try { size = fs.statSync(path.join(activeFolderPath, e.name)).size } catch {}
              const ext = e.name.includes('.') ? e.name.split('.').pop().toLowerCase() : ''
              let smartTag = null
              const lower = e.name.toLowerCase()
              if (lower.includes('factura')) smartTag = 'factura'
              else if (lower.includes('retencion') || lower.includes('retención')) smartTag = 'retencion'
              else if (lower.includes('comprobante')) smartTag = 'comprobante'
              return { name: e.name, kind: 'file', size, extension: ext, smartTag }
            })
          nodes.sort((a, b) => {
            if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1
            return a.name.localeCompare(b.name)
          })
          ws.send(JSON.stringify({
            type: 'fs_action',
            action: 'fs_response_dir',
            nodes,
            pathName: path.basename(activeFolderPath),
          }))
        } catch (e) {
          console.error('[Chat FS] Error listando directorio:', e.message)
          ws.send(JSON.stringify({ type: 'fs_action', action: 'fs_error', message: e.message }))
        }
      }

      // ── Enviar archivo al empleado ──
      else if (action === 'fs_request_file') {
        if (!activeFolderPath) return
        const filePath = path.join(activeFolderPath, msg.fileName)
        // Seguridad: evitar path traversal (normalizado, robusto en Windows)
        if (!isPathSafe(filePath, activeFolderPath)) {
          ws.send(JSON.stringify({ type: 'fs_action', action: 'fs_error', message: 'Acceso denegado.' }))
          return
        }
        try {
          const buffer = fs.readFileSync(filePath)
          const base64 = buffer.toString('base64')
          ws.send(JSON.stringify({
            type: 'fs_action',
            action: 'fs_response_file',
            fileName: msg.fileName,
            fileData: base64,
          }))
          console.log(`[Chat FS] Archivo enviado: ${msg.fileName} (${buffer.length} bytes) a ${client.userName}`)
        } catch (e) {
          console.error('[Chat FS] Error leyendo archivo:', e.message)
          ws.send(JSON.stringify({ type: 'fs_action', action: 'fs_error', message: `No se pudo leer: ${msg.fileName}` }))
        }
      }

      // ── Recibir archivo del empleado y guardarlo en disco ──
      else if (action === 'fs_upload_file') {
        if (!activeFolderPath) return
        const filePath = path.join(activeFolderPath, msg.fileName)
        if (!filePath.startsWith(activeFolderPath)) {
          ws.send(JSON.stringify({ type: 'fs_action', action: 'fs_error', message: 'Acceso denegado.' }))
          return
        }
        try {
          const buffer = Buffer.from(msg.fileData, 'base64')
          fs.writeFileSync(filePath, buffer)
          console.log(`[Chat FS] Archivo recibido de ${client.userName}: ${msg.fileName} (${buffer.length} bytes)`)
          // Notificar al Jefe que llegó un archivo nuevo
          mainWindowRef?.webContents.send('chat-fs-action', {
            action: 'fs_file_received',
            fileName: msg.fileName,
            autorNombre: client.userName,
          })
          ws.send(JSON.stringify({ type: 'fs_action', action: 'fs_upload_ok', fileName: msg.fileName }))
        } catch (e) {
          console.error('[Chat FS] Error guardando archivo:', e.message)
          ws.send(JSON.stringify({ type: 'fs_action', action: 'fs_error', message: `No se pudo guardar: ${msg.fileName}` }))
        }
      }
      break
    }
  }
}

/**
 * Envía un mensaje a todos los clientes conectados
 */
function broadcast(data, exceptClientId) {
  const json = JSON.stringify(data)
  for (const [id, client] of clients) {
    if (id !== exceptClientId && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(json)
    }
  }
  // También enviar al renderer del host (él también recibe sus propios mensajes)
  if (data.type === 'message') {
    mainWindowRef?.webContents.send('chat-broadcast', data)
  }
}

/**
 * El host envía un mensaje desde su renderer
 */
function sendFromHost(msg, hostUserId, hostUserName) {
  const packet = {
    type: 'message',
    id: 'msg' + Date.now() + Math.random().toString(36).substr(2, 4),
    autorId: hostUserId,
    autorNombre: hostUserName,
    texto: msg.texto,
    hora: new Date().toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' }),
    receptorId: msg.receptorId || null,
  }
  
  if (msg.receptorId) {
    const target = Array.from(clients.values()).find(c => c.userId === msg.receptorId)
    target?.ws.send(JSON.stringify(packet))
  } else {
    broadcast(packet, null)
  }
  
  if (onMessageCallback) onMessageCallback(packet)
  return packet
}

/**
 * El host envía un paquete del sistema de archivos a un cliente
 */
function sendFSActionFromHost(packet) {
  if (packet.receptorId) {
    const target = Array.from(clients.values()).find(c => c.userId === packet.receptorId)
    target?.ws.send(JSON.stringify(packet))
  } else {
    broadcast(packet, null)
  }
}

function getOnlineUsers() {
  return Array.from(clients.values()).map(c => ({
    userId: c.userId,
    userName: c.userName,
    role: c.role,
  }))
}

function setMessageCallback(cb) {
  onMessageCallback = cb
}

/** Registra la carpeta activa del Jefe para servirla sin UI */
function setActiveFolderPath(folderPath) {
  activeFolderPath = folderPath
  console.log(`[Chat FS] Carpeta activa: ${folderPath}`)
}

function stopChatServer() {
  if (wss) {
    wss.close()
    wss = null
  }
  clients.clear()
  if (upnpClient && upnpMapped) {
    try {
      upnpClient.portUnmapping({ public: CHAT_PORT }, () => {})
    } catch {}
  }
  console.log('[Chat] Servidor detenido')
}

function getServerInfo() {
  return {
    ip: getLocalIP(),
    port: CHAT_PORT,
    running: wss !== null,
    clientCount: clients.size,
  }
}

module.exports = {
  startChatServer,
  stopChatServer,
  sendFromHost,
  sendFSActionFromHost,
  getOnlineUsers,
  getServerInfo,
  getLocalIP,
  setMessageCallback,
  setActiveFolderPath,
  CHAT_PORT,
}
