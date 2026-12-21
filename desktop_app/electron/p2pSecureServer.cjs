/**
 * MakiPartner — Servidor P2P privado para LAN y WireGuard
 * 
 * Características:
 * - Acceso limitado a redes privadas LAN/WireGuard
 * - Invitaciones criptográficas temporales de un solo uso
 * - Lista blanca de dispositivos (Device Fingerprint)
 * - Permisos por empleado: qué carpetas puede ver/descargar/subir
 * - Cifrado de sesión: cada conexión usa un token de sesión único
 * - Protección anti-fuerza-bruta: bloquea IPs después de 5 intentos fallidos
 */

const { WebSocketServer, WebSocket } = require('ws')
const os = require('os')
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const http = require('http')
const { getConfig, getUserById, getEmpresas } = require('./database.cjs')
const { createInviteToken, isValidSyncMutation, isValidSyncSnapshot, filterSyncSnapshotByCompany, isMutationWithinCompanyPortfolio, normalizeAssignedCompanySubdir, filterAssignedCompanyRootEntries, isPrivateNetworkAddress, isValidDeviceIdentity, isFolderAllowed, isFolderAccessible, isFolderVisible, isSafeFileName, isPathInside: isPathSafelyInside } = require('./p2pPolicy.cjs')

// ─── Constantes ──────────────────────────────────────────────────────────────
const FILE_PORT = 7432
// Puerto del servidor de archivos seguro; la allowlist vive en p2pPolicy.cjs.
const HTTP_FILE_PORT = 8081    // Puerto del micro-servidor HTTP de archivos gigantes
const TOKEN_TTL_MS = 10 * 60 * 1000  // Invitación temporal: 10 minutos
const MAX_FAILED_ATTEMPTS = 5              // Intentos antes de bloqueo
const BLOCK_DURATION_MS = 60 * 60 * 1000  // Bloqueo de 1 hora

// ─── Estado del servidor ─────────────────────────────────────────────────────
let wss = null
let mainWindowRef = null
let activeFolderPath = null
let inviteToken = null       // Token que el Jefe comparte con empleados
let inviteExpires = null     // Timestamp de expiración del token
let httpServer = null        // Servidor HTTP
let activeHttpPort = null
let activeP2PPort = null
const httpTokens = new Map()  // Tokens de descarga vinculados a cada usuario/sesión

/** @type {Map<string, {ws, userId, userName, role, deviceId, sessionToken}>} */
const clients = new Map()

/** @type {Map<string, {count: number, blockedUntil: number}>} Intentos fallidos por IP */
const failedAttempts = new Map()

/** @type {Map<string, {deviceId, userId, userName, lastSeen}>} Dispositivos autorizados */
let authorizedDevices = new Map()
const pendingDevices = new Map()

/** @type {Map<string, {permissions}>} Permisos por usuario (cargados desde DB) */
let userPermissions = new Map()

let onMessageCallback = null

// ─── Utilidades ──────────────────────────────────────────────────────────────

/**
 * Genera un token seguro aleatorio
 * Formato: MAKI-XXXX-XXXX-XXXX (letras y números)
 */
function generateToken(prefix = 'MAKI') {
  return createInviteToken(prefix)
}

/**
 * Genera un ID de sesión corto para la conexión activa
 */
function generateSessionId() {
  return crypto.randomBytes(16).toString('hex')
}

/**
 * Obtiene la IP local en la red LAN
 */
function getNetworkAddresses() {
  const interfaces = os.networkInterfaces()
  const candidates = []
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family !== 'IPv4' || iface.internal) continue
      candidates.push({ name, address: iface.address })
    }
  }
  const vpn = candidates.find(item =>
    item.address.startsWith('10.77.0.') || /wireguard|wg[-_ ]?maki/i.test(item.name)
  )
  const lan = candidates.find(item => item !== vpn)
  return { wireguardIP: vpn?.address || null, lanIP: lan?.address || null }
}

function getLocalIP() {
  const addresses = getNetworkAddresses()
  return addresses.wireguardIP || addresses.lanIP || '127.0.0.1'
}

/**
 * Verifica si una IP está bloqueada por intentos fallidos
 */
function isIPBlocked(ip) {
  const record = failedAttempts.get(ip)
  if (!record) return false
  if (record.blockedUntil && Date.now() < record.blockedUntil) return true
  // Si el bloqueo expiró, limpiar
  if (record.blockedUntil && Date.now() >= record.blockedUntil) {
    failedAttempts.delete(ip)
  }
  return false
}

/**
 * Registra un intento fallido de autenticación
 */
function registerFailedAttempt(ip) {
  const record = failedAttempts.get(ip) || { count: 0, blockedUntil: null }
  record.count++
  if (record.count >= MAX_FAILED_ATTEMPTS) {
    record.blockedUntil = Date.now() + BLOCK_DURATION_MS
    console.warn(`[P2P Seguro] IP bloqueada por ${MAX_FAILED_ATTEMPTS} intentos fallidos: ${ip}`)
  }
  failedAttempts.set(ip, record)
}

/**
 * Limpia el registro de intentos fallidos de una IP (autenticación exitosa)
 */
function clearFailedAttempts(ip) {
  failedAttempts.delete(ip)
}

// ─── Gestión de Tokens ───────────────────────────────────────────────────────

/**
 * Genera un nuevo token de invitación para el Jefe
 * Reemplaza cualquier token anterior
 */
function generateInviteToken() {
  inviteToken = generateToken('MP')
  inviteExpires = Date.now() + TOKEN_TTL_MS
  console.log('[P2P Seguro] Invitación temporal nueva generada (válida 10 minutos)')
  return inviteToken
}

/**
 * Valida el token de invitación
 */
function validateInviteToken(token) {
  if (!inviteToken || !inviteExpires) return false
  if (token !== inviteToken) return false
  if (Date.now() > inviteExpires) {
    console.log('[P2P Seguro] Token expirado')
    return false
  }
  return true
}

// ─── Gestión de Permisos ─────────────────────────────────────────────────────

/**
 * Obtiene los permisos de un usuario
 * Por defecto: solo puede leer, no subir ni borrar
 */
function authorizeFileOperation(clientId, operation, subdir = '') {
  const client = clients.get(clientId)
  if (!client || !['download', 'upload'].includes(operation) || !activeFolderPath) return false
  const permissions = getUserPermissions(client.userId)
  const allowed = operation === 'download' ? permissions.canDownload : permissions.canUpload
  if (!allowed || !isFolderAllowed(permissions.allowedFolders, subdir) || !isCompanyFolderAllowed(client.userId, subdir, false)) return false
  const target = path.resolve(activeFolderPath, String(subdir || ''))
  return isPathSafelyInside(activeFolderPath, target)
}

function getUserCompanyIds(user) {
  if (user?.role === 'jefe') {
    try { return getEmpresas().map(company => String(company.id)) } catch { return [] }
  }
  return Array.isArray(user?.empresasAsignadas) ? user.empresasAsignadas.map(String) : []
}

function getAssignedCompanyScope(userId) {
  const user = getUserById(userId)
  if (!user || user.error) return { owner: false, companies: [] }
  if (user.role === 'jefe') return { owner: true, companies: [] }
  const assigned = new Set((Array.isArray(user.empresasAsignadas) ? user.empresasAsignadas : []).map(String))
  if (!assigned.size) return { owner: false, companies: [] }
  try {
    return { owner: false, companies: getEmpresas().filter(company => assigned.has(String(company.id))) }
  } catch {
    return { owner: false, companies: [] }
  }
}

function isCompanyFolderAllowed(userId, subdir, allowRoot = true) {
  const scope = getAssignedCompanyScope(userId)
  if (scope.owner) return true
  const normalized = normalizeAssignedCompanySubdir(
    typeof subdir === 'string' ? subdir : '',
    scope.companies,
    activeFolderPath ? path.basename(activeFolderPath) : ''
  )
  return normalized !== null && (allowRoot || normalized.length > 0)
}

function getUserPermissions(userId) {
  return userPermissions.get(userId) || {
    canDownload: false,
    canUpload: false,
    canDelete: false,
    canSyncDatabase: false,
    canModifyData: false,
    allowedFolders: [],   // Sin acceso a carpetas hasta aprobación explícita
  }
}

/**
 * Establece permisos para un usuario
 */
function setUserPermissions(userId, permissions) {
  if (typeof userId !== 'string' || !userId.trim() || !permissions || typeof permissions !== 'object') return false
  const normalized = {
    canDownload: permissions.canDownload === true,
    canUpload: permissions.canUpload === true,
    canDelete: permissions.canDelete === true,
    canSyncDatabase: permissions.canSyncDatabase === true,
    canModifyData: permissions.canSyncDatabase === true && permissions.canModifyData === true,
    allowedFolders: Array.isArray(permissions.allowedFolders)
      ? permissions.allowedFolders.filter(folder => typeof folder === 'string' && folder.trim()).map(folder => folder.trim())
      : null,
  }
  userPermissions.set(userId, normalized)
  try {
    require('./database.cjs').setConfig('p2p_user_permissions', JSON.stringify(Object.fromEntries(userPermissions)))
  } catch (error) {
    console.error('[P2P Seguro] No se pudieron guardar permisos:', error.message)
    return false
  }
  return true
}

// ─── Servidor WebSocket Seguro ───────────────────────────────────────────────

/**
 * Inicia el servidor de archivos P2P seguro
 */
async function startSecureServer(mainWindow) {
  mainWindowRef = mainWindow
  
  if (wss) {
    console.log('[P2P Seguro] Servidor ya está corriendo')
    return getServerInfo()
  }

  // Cargar lista blanca persistente; los dispositivos nuevos requieren aprobación.
  try {
    const stored = getConfig('p2p_authorized_devices')
    const parsed = stored ? JSON.parse(stored) : []
    authorizedDevices = new Map(parsed.filter(d => d && d.deviceId && d.userId).map(d => [d.deviceId, d]))
  } catch (error) {
    authorizedDevices = new Map()
    console.error('[P2P Seguro] No se pudo leer la lista blanca local:', error.message)
  }
  try {
    const storedPermissions = getConfig('p2p_user_permissions')
    const parsedPermissions = storedPermissions ? JSON.parse(storedPermissions) : {}
    userPermissions = new Map(Object.entries(parsedPermissions).filter(([userId, perms]) => userId && perms && typeof perms === 'object'))
  } catch (error) {
    userPermissions = new Map()
    console.error('[P2P Seguro] No se pudieron leer permisos locales:', error.message)
  }

  // Invitación temporal. El acceso remoto se realizará por WireGuard, nunca por UPnP.
  generateInviteToken()

  // 4. Iniciar servidor HTTP para archivos grandes
  httpServer = http.createServer((req, res) => {
    const remoteAddress = req.socket.remoteAddress || ''
    if (!isPrivateNetworkAddress(remoteAddress)) {
      res.writeHead(403)
      return res.end('Forbidden')
    }
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')

    if (req.method === 'OPTIONS') {
      res.writeHead(200)
      return res.end()
    }

    try {
      const urlObj = new URL(req.url, `http://${req.headers.host}`)
      if (urlObj.pathname === '/download') {
        if (req.method !== 'GET') {
          res.writeHead(405)
          return res.end('Method Not Allowed')
        }
        const token = urlObj.searchParams.get('token')
        const tokenRecord = httpTokens.get(token)
        if (!tokenRecord || Date.now() > tokenRecord.expiresAt) {
          if (tokenRecord) httpTokens.delete(token)
          res.writeHead(403, { 'Content-Type': 'application/json' })
          return res.end(JSON.stringify({ error: 'Acceso Denegado' }))
        }

        const downloadPermissions = getUserPermissions(tokenRecord.userId)
        if (!downloadPermissions.canDownload) {
          res.writeHead(403, { 'Content-Type': 'application/json' })
          return res.end(JSON.stringify({ error: 'Descarga no autorizada' }))
        }

        if (!activeFolderPath) {
          res.writeHead(400, { 'Content-Type': 'application/json' })
          return res.end(JSON.stringify({ error: 'Carpeta no configurada' }))
        }

        const targetFile = urlObj.searchParams.get('path') || ''
        const parts = targetFile.split('/').filter(Boolean)
        const filePath = path.join(activeFolderPath, ...parts)
        
        const resolvedTarget = path.resolve(filePath)
        const resolvedActive = path.resolve(activeFolderPath)

        const relativeFolder = path.dirname(path.relative(resolvedActive, resolvedTarget))
        if (!isFolderAllowed(downloadPermissions.allowedFolders, relativeFolder === '.' ? '' : relativeFolder) ||
            !isCompanyFolderAllowed(tokenRecord.userId, relativeFolder === '.' ? '' : relativeFolder, false) ||
            !isPathInside(resolvedActive, resolvedTarget)) {
          res.writeHead(403, { 'Content-Type': 'application/json' })
          return res.end(JSON.stringify({ error: 'Path Traversal bloqueado' }))
        }

        if (!fs.existsSync(resolvedTarget)) {
          res.writeHead(404, { 'Content-Type': 'application/json' })
          return res.end(JSON.stringify({ error: 'Archivo no encontrado' }))
        }

        const stat = fs.statSync(resolvedTarget)
        res.writeHead(200, {
          'Content-Length': stat.size,
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': `attachment; filename="${encodeURIComponent(path.basename(resolvedTarget))}"`
        })

        const readStream = fs.createReadStream(resolvedTarget)
        readStream.pipe(res)
        return
      }
    } catch (err) {
      console.error('[HTTP] Error:', err)
    }
    res.writeHead(404)
    res.end()
  })

  // Helper para encontrar puerto libre intentando hasta 10 veces
  function tryListen(server, startPort, label) {
    return new Promise((resolve, reject) => {
      const attempt = (port) => {
        const onError = (err) => {
          server.removeListener('listening', onListening)
          if (err.code === 'EADDRINUSE' && port < startPort + 10) {
            console.warn(`[P2P Seguro] Puerto ${port} ocupado, intentando ${port + 1}...`)
            attempt(port + 1)
          } else {
            console.error(`[P2P Seguro] Error en ${label}:`, err.message)
            reject(err)
          }
        }
        const onListening = () => {
          server.removeListener('error', onError)
          const actual = server.address()?.port || port
          console.log(`[P2P Seguro] ${label} activo en puerto ${actual}`)
          resolve(actual)
        }
        server.once('error', onError)
        server.once('listening', onListening)
        server.listen(port, '0.0.0.0')
      }
      attempt(startPort)
    })
  }

  activeHttpPort = await tryListen(httpServer, HTTP_FILE_PORT, 'Servidor HTTP de descargas')

  // 5. Iniciar servidor WebSocket con límite de reintentos.
  await new Promise((resolve, reject) => {
    const tryWss = (port) => {
      const server = new WebSocketServer({ port, host: '0.0.0.0', maxPayload: 24 * 1024 * 1024, perMessageDeflate: false })
      server.once('error', (err) => {
        if (err.code === 'EADDRINUSE' && port < FILE_PORT + 10) {
          console.warn(`[P2P Seguro] Puerto WS ${port} ocupado, intentando ${port + 1}...`)
          tryWss(port + 1)
        } else {
          console.error('[P2P Seguro] Error WebSocket:', err.message)
          reject(err)
        }
      })
      server.once('listening', () => {
        wss = server
        activeP2PPort = server.address()?.port || port
        const localIP = getLocalIP()
        console.log(`[P2P Seguro] Servidor WebSocket iniciado en puerto ${activeP2PPort}`)
        console.log(`[P2P Seguro] IP de acceso local/VPN: ${localIP}`)
        mainWindow?.webContents.send('p2p-server-ready', getServerInfo())
        resolve()
      })
    }
    tryWss(FILE_PORT)
  })

  wss.on('connection', (ws, req) => {
    const clientIP = req.socket.remoteAddress?.replace('::ffff:', '') || 'unknown'
    if (!isPrivateNetworkAddress(clientIP)) {
      ws.close(1008, 'Conexión permitida solo desde LAN o WireGuard')
      console.warn(`[P2P Seguro] Conexión pública rechazada: ${clientIP}`)
      return
    }
    
    // ── Verificar bloqueo por IP ──
    if (isIPBlocked(clientIP)) {
      ws.close(1008, 'IP bloqueada temporalmente por seguridad')
      console.warn(`[P2P Seguro] Conexión rechazada (IP bloqueada): ${clientIP}`)
      return
    }

    console.log(`[P2P Seguro] Nueva conexión desde: ${clientIP}`)

    // El cliente debe autenticarse en los primeros 10 segundos
    const authTimeout = setTimeout(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.close(1008, 'Tiempo de autenticación agotado')
        console.warn(`[P2P Seguro] Conexión sin autenticar cerrada: ${clientIP}`)
      }
    }, 10000)

    let messageWindowStart = Date.now()
    let messageCount = 0
    ws.on('message', (data) => {
      const now = Date.now()
      if (now - messageWindowStart >= 10000) { messageWindowStart = now; messageCount = 0 }
      messageCount += 1
      if (messageCount > 120) {
        ws.close(1008, 'Límite de mensajes excedido')
        registerFailedAttempt(clientIP)
        return
      }
      try {
        const msg = JSON.parse(data.toString())
        handleSecureMessage(ws, msg, clientIP, authTimeout)
      } catch (e) {
        console.error('[P2P Seguro] Error parseando mensaje:', e.message)
        ws.close(1003, 'Mensaje inválido')
      }
    })

    ws.on('close', () => {
      // Buscar y eliminar el cliente
      for (const [id, client] of clients) {
        if (client.ws === ws) {
          clients.delete(id)
          if (client.httpToken) httpTokens.delete(client.httpToken)
          console.log(`[P2P Seguro] ${client.userName} desconectado`)
          mainWindowRef?.webContents.send('p2p-user-left', {
            userId: client.userId,
            userName: client.userName,
          })
          break
        }
      }
    })

    ws.on('error', (err) => {
      console.error('[P2P Seguro] Error de socket:', err.message)
    })
  })

  wss.on('error', (err) => {
    console.error('[P2P Seguro] Error del servidor:', err.message)
    mainWindow?.webContents.send('p2p-server-error', err.message)
  })

  return getServerInfo()
}

/**
 * Procesa los mensajes entrantes con autenticación y autorización
 */
function handleSecureMessage(ws, msg, clientIP, authTimeout) {
  const clientId = getClientIdByWs(ws)
  
  // ── AUTENTICACIÓN (primer mensaje) ──
  if (msg.type === 'auth') {
    handleAuth(ws, msg, clientIP, authTimeout)
    return
  }

  // ── TODOS LOS DEMÁS MENSAJES requieren estar autenticado ──
  if (!clientId) {
    ws.send(JSON.stringify({ type: 'error', message: 'No autenticado. Envía auth primero.' }))
    return
  }

  const client = clients.get(clientId)
  if (!client) return

  switch (msg.type) {
    case 'fs_list_dir':
      handleListDir(ws, msg, client)
      break
    case 'fs_download_file':
      handleDownloadFile(ws, msg, client)
      break
    case 'fs_upload_file':
      handleUploadFile(ws, msg, client)
      break
    case 'fs_list_subdir':
      handleListSubdir(ws, msg, client)
      break
    case 'ping':
      ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }))
      break
    case 'db_sync_request':
      if (!getUserPermissions(client.userId).canSyncDatabase) {
        ws.send(JSON.stringify({ type: 'error', code: 'SYNC_NOT_ALLOWED', message: 'El administrador aún no autorizó la sincronización de datos para este usuario.' }))
        break
      }
      const syncUser = getUserById(client.userId)
      if (!syncUser || getUserCompanyIds(syncUser).length === 0) {
        ws.send(JSON.stringify({ type: 'error', code: 'COMPANY_SCOPE_REQUIRED', message: 'El administrador debe asignarte al menos una empresa antes de sincronizar.' }))
        break
      }
      if (mainWindowRef) {
        mainWindowRef.webContents.send('p2p-db-sync-request', { clientId, requestMsg: msg })
      }
      break
    case 'db_mutation': {
      if (!getUserPermissions(client.userId).canModifyData) {
        ws.send(JSON.stringify({ type: 'error', code: 'MUTATION_NOT_ALLOWED', message: 'El administrador no autorizó modificaciones de datos para este usuario.' }))
        break
      }
      const mutation = msg.mutation
      const mutationUser = getUserById(client.userId)
      if ((mutation.table === 'empresas' && mutation.action === 'delete' && mutationUser?.role !== 'jefe') ||
          !isMutationWithinCompanyPortfolio(mutation, getUserCompanyIds(mutationUser))) {
        ws.send(JSON.stringify({ type: 'error', code: 'MUTATION_OUTSIDE_COMPANY_SCOPE', message: 'La mutación no pertenece a una empresa asignada a este usuario.' }))
        break
      }
      // Un cliente (o el Jefe local) hizo una mutación.
      // Si vino de un empleado, se la mandamos al Jefe para que actualice su BD local,
      // y también la retransmitimos a TODOS los demás empleados (excepto al que la envió).
      if (mainWindowRef) {
        mainWindowRef.webContents.send('p2p-db-mutation-received', msg)
      }
      
      // Retransmitir a los demás clientes
      for (const [id, c] of clients.entries()) {
        if (id === clientId || !getUserPermissions(c.userId).canSyncDatabase) continue
        const recipient = getUserById(c.userId)
        if (!isMutationWithinCompanyPortfolio(msg.mutation, getUserCompanyIds(recipient))) continue
        c.ws.send(JSON.stringify({ type: 'db_mutation_broadcast', mutation: msg.mutation }))
      }
      break
    }
    default:
      // Mensaje desconocido — ignorar silenciosamente
      break
  }
}

/**
 * Maneja la autenticación de un nuevo cliente.
 * Soporta dos modos:
 *   - Token de invitación (LAN): token = 'MP-XXXX-XXXX-XXXX'
 *   - PIN abierto (túnel externo): token = 'OPEN' o 'ANY' — valida el PIN del empleado
 */
function handleAuth(ws, msg, clientIP, authTimeout) {
  const { token, userId, userName, deviceId } = msg

  if (token === 'OPEN' || token === 'ANY') {
    registerFailedAttempt(clientIP)
    ws.send(JSON.stringify({ type: 'auth_failed', reason: 'OPEN_AUTH_DISABLED' }))
    ws.close(1008, 'Autenticación abierta deshabilitada; use invitación temporal')
    return
  }
  if (!validateInviteToken(token)) {
    registerFailedAttempt(clientIP)
    ws.send(JSON.stringify({ type: 'auth_failed', reason: 'TOKEN_INVALID' }))
    ws.close(1008, 'Token inválido o expirado')
    return
  }

  // ── Verificar identidad y aprobación explícita del dispositivo ──
  if (!isValidDeviceIdentity(deviceId, userId, userName)) {
    registerFailedAttempt(clientIP)
    ws.send(JSON.stringify({ type: 'auth_failed', reason: 'IDENTITY_INVALID' }))
    ws.close(1008, 'Identidad de dispositivo inválida')
    return
  }

  // Verificar que el usuario existe y está activo en la base local de esta computadora.
  const account = getUserById(userId)
  if (!account || account.error || !account.id) {
    registerFailedAttempt(clientIP)
    ws.send(JSON.stringify({ type: 'auth_failed', reason: account?.error === 'locked' ? 'AUTH_DB_LOCKED' : 'USER_NOT_FOUND' }))
    ws.close(1008, 'Usuario local inexistente, inactivo o base bloqueada')
    return
  }
  const normalizedUserId = String(account.id)
  const trustedUserName = String(account.nombre || account.email || 'Usuario MakiPartner')
  const trustedRole = String(account.role || 'empleado_lectura')
  const knownDevice = authorizedDevices.get(deviceId)
  if (!knownDevice) {
    const pending = { deviceId, userId: normalizedUserId, userName: trustedUserName, role: trustedRole, requestedAt: new Date().toISOString(), ip: clientIP }
    pendingDevices.set(deviceId, pending)
    mainWindowRef?.webContents.send('p2p-device-approval-request', pending)
    ws.send(JSON.stringify({ type: 'auth_failed', reason: 'DEVICE_PENDING_APPROVAL' }))
    ws.close(1008, 'Dispositivo pendiente de aprobación')
    return
  }
  if (String(knownDevice.userId) !== normalizedUserId) {
    // El deviceId pertenece a otro usuario — rechazar
    registerFailedAttempt(clientIP)
    ws.send(JSON.stringify({ type: 'auth_failed', reason: 'DEVICE_MISMATCH' }))
    ws.close(1008, 'Dispositivo no autorizado')
    return
  }

  // ── Autenticación exitosa ──
  clearFailedAttempts(clientIP)
  clearTimeout(authTimeout)

  const sessionToken = generateSessionId()
  const clientHttpToken = crypto.randomBytes(32).toString('hex')
  const clientEntry = {
    ws,
    userId: normalizedUserId,
    userName: trustedUserName,
    role: trustedRole || knownDevice.role || 'empleado_lectura',
    deviceId,
    sessionToken,
    httpToken: clientHttpToken,
    ip: clientIP,
    connectedAt: Date.now(),
  }
  
  const clientId = 'p2p-' + crypto.randomUUID()
  clients.set(clientId, clientEntry)
  httpTokens.set(clientHttpToken, { userId: normalizedUserId, expiresAt: Date.now() + 60 * 60 * 1000 })

  // Actualizar actividad de un dispositivo previamente aprobado.
  authorizedDevices.set(deviceId, { ...knownDevice, lastSeen: new Date().toISOString() })
  persistAuthorizedDevices()

  // La invitación se consume tras autenticar un dispositivo ya aprobado.
  inviteToken = null
  inviteExpires = null
  mainWindowRef?.webContents.send('p2p-token-rotated', getServerInfo())

  console.log(`[P2P Seguro] ✅ ${trustedUserName} autenticado desde ${clientIP} (invitación temporal de un solo uso)`)
  
  // Notificar al Jefe
  try {
    mainWindowRef?.webContents.send('p2p-user-joined', {
      userId: normalizedUserId,
      userName: trustedUserName,
      deviceId,
      ip: clientIP,
    })
  } catch (e) {}

  // Responder al empleado con éxito
  ws.send(JSON.stringify({
    type: 'auth_ok',
    sessionToken,
    serverName: 'Jefe Despacho',
    permissions: getUserPermissions(normalizedUserId),
    hasFolder: !!activeFolderPath,
    licenseStatus: 'active',
    licensePlan: 'Pro (Vitalicio)',
    httpToken: clientEntry.httpToken,
    httpPort: activeHttpPort || HTTP_FILE_PORT
  }))
}


// ─── Helper de seguridad de rutas case-insensitive y anti-traversal ─────────
function isPathInside(basePath, targetPath) {
  return isPathSafelyInside(basePath, targetPath)
}

/**
 * Lista el directorio raíz del Jefe (con permisos)
 */
function handleListDir(ws, msg, client) {
  if (!activeFolderPath) {
    ws.send(JSON.stringify({ type: 'fs_error', message: 'El Jefe no ha vinculado ninguna carpeta aún.' }))
    return
  }

  const permissions = getUserPermissions(client.userId)
  if (!permissions.canDownload && !permissions.canUpload) {
    ws.send(JSON.stringify({ type: 'fs_error', message: 'No tienes permiso para acceder a archivos.' }))
    return
  }
  let parts = (msg.subdir || '').split(/[\/\\]/).filter(Boolean)
  const rootBase = path.basename(activeFolderPath).toLowerCase()
  if (parts.length > 0 && parts[0].toLowerCase() === rootBase) {
    parts.shift()
  }
  const targetPath = parts.length ? path.join(activeFolderPath, ...parts) : activeFolderPath

  // Seguridad: verificar que la ruta no salga de la carpeta activa
  if (!isPathInside(activeFolderPath, targetPath)) {
    ws.send(JSON.stringify({ type: 'fs_error', message: 'Acceso denegado.' }))
    return
  }

  // La cartera asignada es una segunda barrera, independiente de permisos de carpeta.
  const companyScope = getAssignedCompanyScope(client.userId)
  if (!companyScope.owner && !isCompanyFolderAllowed(client.userId, parts.join(path.sep), true)) {
    ws.send(JSON.stringify({ type: 'fs_error', message: 'No tienes empresas asignadas para acceder a esta carpeta.' }))
    return
  }

  // Verificar permisos de carpeta con límites de segmento.
  if (!isFolderAccessible(permissions.allowedFolders, parts.join(path.sep))) {
    ws.send(JSON.stringify({ type: 'fs_error', message: 'No tienes acceso a esta carpeta.' }))
    return
  }

  try {
    const entries = fs.readdirSync(targetPath, { withFileTypes: true })
    const visibleEntries = !companyScope.owner && parts.length === 0
      ? filterAssignedCompanyRootEntries(entries, companyScope.companies)
      : entries
    const nodes = visibleEntries
      .filter(e => !e.name.startsWith('.') && isFolderVisible(permissions.allowedFolders, parts.join(path.sep), e.name))
      .map(e => {
        if (e.isDirectory()) return { name: e.name, kind: 'directory' }
        let size = 0
        try { size = fs.statSync(path.join(targetPath, e.name)).size } catch {}
        const ext = e.name.includes('.') ? e.name.split('.').pop().toLowerCase() : ''
        const lower = e.name.toLowerCase()
        let smartTag = null
        if (lower.includes('factura')) smartTag = 'factura'
        else if (lower.includes('retencion') || lower.includes('retención')) smartTag = 'retencion'
        else if (lower.includes('comprobante')) smartTag = 'comprobante'
        else if (lower.includes('balance')) smartTag = 'balance'
        else if (lower.includes('conciliacion') || lower.includes('conciliación')) smartTag = 'conciliacion'
        return { name: e.name, kind: 'file', size, extension: ext, smartTag }
      })
    nodes.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1
      return a.name.localeCompare(b.name)
    })

    ws.send(JSON.stringify({
      type: 'fs_dir_result',
      nodes,
      subdir: msg.subdir || null,
      canUpload: permissions.canUpload,
      canDownload: permissions.canDownload,
    }))
  } catch (e) {
    ws.send(JSON.stringify({ type: 'fs_error', message: e.message }))
  }
}

/**
 * Alias para listar subdirectorios
 */
function handleListSubdir(ws, msg, client) {
  handleListDir(ws, { ...msg }, client)
}

/**
 * Envía un archivo al empleado (con permisos)
 */
function handleDownloadFile(ws, msg, client) {
  const permissions = getUserPermissions(client.userId)
  if (!permissions.canDownload) {
    ws.send(JSON.stringify({ type: 'fs_error', message: 'No tienes permisos para descargar archivos.' }))
    return
  }
  if (!activeFolderPath) return
  if (!isSafeFileName(msg.fileName)) {
    ws.send(JSON.stringify({ type: 'fs_error', message: 'Nombre de archivo inválido.' }))
    return
  }

  const parts = (msg.subdir || '').split(/[\/\\]/).filter(Boolean)
  const rootBase = path.basename(activeFolderPath).toLowerCase()
  if (parts.length > 0 && parts[0].toLowerCase() === rootBase) parts.shift()
  if (!isCompanyFolderAllowed(client.userId, parts.join(path.sep), false)) {
    ws.send(JSON.stringify({ type: 'fs_error', message: 'El archivo no pertenece a una empresa asignada.' }))
    return
  }
  const filePath = parts.length ? path.join(activeFolderPath, ...parts, msg.fileName) : path.join(activeFolderPath, msg.fileName)

  try {
    const realRoot = fs.realpathSync(activeFolderPath)
    const realFile = fs.realpathSync(filePath)
    if (!isFolderAllowed(permissions.allowedFolders, parts.join(path.sep)) ||
        !isPathInside(realRoot, realFile)) {
      ws.send(JSON.stringify({ type: 'fs_error', message: 'Acceso denegado.' }))
      return
    }
    const stat = fs.statSync(realFile)
    if (!stat.isFile()) {
      ws.send(JSON.stringify({ type: 'fs_error', message: 'El destino no es un archivo regular.' }))
      return
    }
    const CHUNK_SIZE = 256 * 1024
    const transferId = msg.transferId || ('t' + Date.now())
    if (stat.size > CHUNK_SIZE) {
      const fd = fs.openSync(realFile, 'r')
      try {
        const totalChunks = Math.ceil(stat.size / CHUNK_SIZE)
        ws.send(JSON.stringify({ type: 'fs_download_start', fileName: msg.fileName, fileSize: stat.size, totalChunks, transferId }))
        for (let i = 0; i < totalChunks; i++) {
          const buf = Buffer.alloc(CHUNK_SIZE)
          const bytesRead = fs.readSync(fd, buf, 0, CHUNK_SIZE, i * CHUNK_SIZE)
          ws.send(JSON.stringify({ type: 'fs_download_chunk', transferId, chunkIndex: i, totalChunks, data: buf.slice(0, bytesRead).toString('base64') }))
        }
      } finally {
        fs.closeSync(fd)
      }
      ws.send(JSON.stringify({ type: 'fs_download_complete', fileName: msg.fileName, transferId }))
    } else {
      const buffer = fs.readFileSync(realFile)
      ws.send(JSON.stringify({ type: 'fs_download_data', fileName: msg.fileName, fileSize: stat.size, fileData: buffer.toString('base64'), transferId }))
    }
    console.log(`[P2P Seguro] 📥 Archivo descargado por ${client.userName}: ${msg.fileName} (${stat.size} bytes)`)
    mainWindowRef?.webContents.send('p2p-audit', {
      action: 'download', userName: client.userName, fileName: msg.fileName,
      fileSize: stat.size, ts: new Date().toISOString(),
    })
  } catch (e) {
    ws.send(JSON.stringify({ type: 'fs_error', message: 'No se pudo leer el archivo solicitado.' }))
  }
}
/**
 * Recibe un archivo del empleado y lo guarda en el disco del Jefe
 */
function handleUploadFile(ws, msg, client) {
  const permissions = getUserPermissions(client.userId)
  if (!permissions.canUpload) {
    ws.send(JSON.stringify({ type: 'fs_error', message: 'No tienes permisos para subir archivos.' }))
    return
  }
  if (!activeFolderPath) return

  const subdir = typeof msg.subdir === 'string' ? msg.subdir : ''
  if (!isSafeFileName(msg.fileName) || typeof msg.fileData !== 'string') {
    ws.send(JSON.stringify({ type: 'fs_error', message: 'Nombre o contenido de archivo inválido.' }))
    return
  }
  const parts = subdir.split(/[\/\\]/).filter(Boolean)
  const rootBase = path.basename(activeFolderPath).toLowerCase()
  if (parts.length > 0 && parts[0].toLowerCase() === rootBase) parts.shift()
  if (!isCompanyFolderAllowed(client.userId, parts.join(path.sep), false)) {
    ws.send(JSON.stringify({ type: 'fs_error', message: 'La carpeta no pertenece a una empresa asignada.' }))
    return
  }
  const targetDir = parts.length ? path.join(activeFolderPath, ...parts) : activeFolderPath
  const filePath = path.join(targetDir, msg.fileName)

  try {
    const realRoot = fs.realpathSync(activeFolderPath)
    const realDir = fs.realpathSync(targetDir)
    if (!isFolderAllowed(permissions.allowedFolders, parts.join(path.sep)) ||
        !isPathInside(realRoot, realDir) || !isPathInside(realRoot, filePath)) {
      ws.send(JSON.stringify({ type: 'fs_error', message: 'Acceso denegado.' }))
      return
    }
    if (fs.existsSync(filePath) && fs.lstatSync(filePath).isSymbolicLink()) {
      ws.send(JSON.stringify({ type: 'fs_error', message: 'No se permite reemplazar enlaces simbólicos.' }))
      return
    }
    const buffer = Buffer.from(msg.fileData, 'base64')
    const canonicalBase64 = buffer.toString('base64').replace(/=+$/, '')
    if (canonicalBase64 !== msg.fileData.replace(/=+$/, '') || buffer.length <= 0 || buffer.length > 15 * 1024 * 1024) {
      ws.send(JSON.stringify({ type: 'fs_error', message: 'Contenido inválido o archivo fuera del límite de 1 byte a 15 MB.' }))
      return
    }
    if (fs.existsSync(filePath) && !permissions.canDelete) {
      ws.send(JSON.stringify({ type: 'fs_error', message: 'No tienes permiso para reemplazar archivos existentes.' }))
      return
    }
    fs.writeFileSync(filePath, buffer, { flag: permissions.canDelete ? 'w' : 'wx' })
    console.log(`[P2P Seguro] 📤 Archivo recibido de ${client.userName}: ${msg.fileName} (${buffer.length} bytes)`)
    mainWindowRef?.webContents.send('p2p-file-received', {
      fileName: msg.fileName, autorNombre: client.userName,
      fileSize: buffer.length, ts: new Date().toISOString(),
    })
    ws.send(JSON.stringify({ type: 'fs_upload_ok', fileName: msg.fileName }))
  } catch (e) {
    ws.send(JSON.stringify({ type: 'fs_error', message: 'No se pudo guardar el archivo solicitado.' }))
  }
}
// ─── Utilidades Internas ─────────────────────────────────────────────────────

function getClientIdByWs(ws) {
  for (const [id, client] of clients) {
    if (client.ws === ws) return id
  }
  return null
}

// ─── API Pública ─────────────────────────────────────────────────────────────

function setActiveFolderPath(folderPath) {
  activeFolderPath = folderPath
  console.log(`[P2P Seguro] Carpeta activa: ${folderPath}`)
}

function getServerInfo() {
  const localIP = getLocalIP()
  const timeRemaining = inviteExpires ? Math.max(0, inviteExpires - Date.now()) : 0
  const daysRemaining = Math.floor(timeRemaining / (1000 * 60 * 60 * 24))
  const hoursRemaining = Math.floor((timeRemaining % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))
  const minutesRemaining = Math.floor((timeRemaining % (1000 * 60 * 60)) / (1000 * 60))
  const expiresInStr = daysRemaining > 0
    ? `${daysRemaining}d ${hoursRemaining}h`
    : `${hoursRemaining}h ${minutesRemaining}m`

  return {
    running: wss !== null,
    localIP,
    wireguardIP: getNetworkAddresses().wireguardIP,
    lanIP: getNetworkAddresses().lanIP,
    port: activeP2PPort || FILE_PORT,
    httpPort: activeHttpPort || HTTP_FILE_PORT,
    upnpActive: false,
    inviteToken: inviteToken || null,
    tokenExpiresIn: expiresInStr,
    tokenExpired: Date.now() > (inviteExpires || 0),
    clientCount: clients.size,
    authorizedDevices: Array.from(authorizedDevices.values()),
    pendingDevices: Array.from(pendingDevices.values()),
    userPermissions: Object.fromEntries(userPermissions),
    onlineUsers: Array.from(clients.values()).map(c => ({
      userId: c.userId,
      userName: c.userName,
      role: c.role,
      ip: c.ip,
    })),
  }
}

function rotateToken() {
  generateInviteToken()
  mainWindowRef?.webContents.send('p2p-token-rotated', getServerInfo())
  return inviteToken
}

function persistAuthorizedDevices() {
  try { require('./database.cjs').setConfig('p2p_authorized_devices', JSON.stringify(Array.from(authorizedDevices.values()))) }
  catch (error) { console.error('[P2P Seguro] No se pudo guardar la lista blanca:', error.message) }
}

function authorizeDevice(deviceId) {
  const pending = pendingDevices.get(deviceId)
  if (!pending) return { ok: false, error: 'DISPOSITIVO_NO_PENDIENTE' }
  authorizedDevices.set(deviceId, { ...pending, approvedAt: new Date().toISOString(), lastSeen: null, role: pending.role || 'empleado_lectura' })
  pendingDevices.delete(deviceId)
  persistAuthorizedDevices()
  mainWindowRef?.webContents.send('p2p-device-approved', { deviceId })
  return { ok: true }
}

function revokeDevice(deviceId) {
  authorizedDevices.delete(deviceId)
  pendingDevices.delete(deviceId)
  persistAuthorizedDevices()
  // Desconectar si está activo
  for (const [id, client] of clients) {
    if (client.deviceId === deviceId) {
      client.ws.close(1008, 'Acceso revocado por el administrador')
      if (client.httpToken) httpTokens.delete(client.httpToken)
      clients.delete(id)
    }
  }
  console.log(`[P2P Seguro] Dispositivo revocado: ${deviceId}`)
}

function stopSecureServer() {
  if (wss) {
    // Notificar a todos los clientes antes de cerrar
    for (const [, client] of clients) {
      try {
        client.ws.send(JSON.stringify({ type: 'server_shutdown', message: 'El servidor se está apagando.' }))
        client.ws.close()
      } catch {}
    }
    clients.clear()
    wss.close()
    wss = null
  }
  if (httpServer) { try { httpServer.close() } catch {} httpServer = null }
  activeP2PPort = null
  activeHttpPort = null
  httpTokens.clear()
  inviteToken = null
  inviteExpires = null
  pendingDevices.clear()
  console.log('[P2P Seguro] Servidor detenido')
}

function setMessageCallback(cb) {
  onMessageCallback = cb
}

/**
 * Enviar un volcado de BD a un cliente específico (Llamado desde el main process vía IPC)
 */
function sendDbSyncResponse(clientId, dbDump) {
  const client = clients.get(clientId)
  if (!client || !getUserPermissions(client.userId).canSyncDatabase) return false
  // El servidor valida el snapshot en el proceso principal; no confía en la
  // allowlist aplicada por el renderer. Expedientes RRHH/Archivero quedan fuera.
  const user = getUserById(client.userId)
  const scopedDump = filterSyncSnapshotByCompany(dbDump, getUserCompanyIds(user))
  if (!scopedDump || !isValidSyncSnapshot(scopedDump)) {
    try { client.ws.send(JSON.stringify({ type: 'error', code: 'SYNC_SNAPSHOT_REJECTED', message: 'El snapshot no es válido o no puede limitarse a la cartera asignada.' })) } catch {}
    return false
  }
  dbDump = scopedDump
  const chunkSize = 256 * 1024
  const total = Math.ceil(dbDump.length / chunkSize)
  if (total < 1 || total > 512) {
    client.ws.send(JSON.stringify({ type: 'error', code: 'SYNC_SNAPSHOT_TOO_LARGE', message: 'El snapshot supera el límite de sincronización configurado.' }))
    return false
  }
  const syncId = crypto.randomUUID()
  let index = 0
  const sendNext = () => {
    if (client.ws.readyState !== WebSocket.OPEN) return
    if (index >= total) {
      client.ws.send(JSON.stringify({ type: 'db_sync_complete', syncId, total }))
      return
    }
    const payload = JSON.stringify({ type: 'db_sync_chunk', syncId, index, total, data: dbDump.slice(index * chunkSize, (index + 1) * chunkSize) })
    client.ws.send(payload, (error) => {
      if (error) {
        console.error('[P2P Seguro] Error enviando chunk de sincronización:', error.message)
        return
      }
      index += 1
      sendNext()
    })
  }
  sendNext()
  return true
}

/**
 * Retransmitir una mutación iniciada localmente por el Jefe a todos los clientes
 */
function broadcastLocalDbMutation(mutation) {
  // Rechazar mutaciones fuera de la allowlist y filtrar por cartera de cada destino.
  if (!isValidSyncMutation(mutation)) return false
  for (const [id, c] of clients.entries()) {
    if (!getUserPermissions(c.userId).canSyncDatabase) continue
    const recipient = getUserById(c.userId)
    if (!isMutationWithinCompanyPortfolio(mutation, getUserCompanyIds(recipient))) continue
    c.ws.send(JSON.stringify({ type: 'db_mutation_broadcast', mutation }))
  }
  return true
}

module.exports = {
  startSecureServer,
  stopSecureServer,
  setActiveFolderPath,
  setUserPermissions,
  getUserPermissions,
  authorizeFileOperation,
  getServerInfo,
  rotateToken,
  authorizeDevice,
  revokeDevice,
  setMessageCallback,
  sendDbSyncResponse,
  broadcastLocalDbMutation,
  FILE_PORT,
}
