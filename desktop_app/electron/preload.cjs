/**
 * MakiPartner — Electron Preload Script
 * Puente seguro entre el proceso principal y la app React.
 * Expone la API de base de datos, chat P2P y sistema.
 */

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('makiElectron', {
  // ─── Info del sistema ─────────────────────────────────────────────────────
  isElectron: true,
  platform: process.platform,
  getVersion: () => ipcRenderer.invoke('get-version'),
  setLoginItem: (enabled) => ipcRenderer.invoke('set-login-item', enabled),
  system: {
    getMachineId: () => ipcRenderer.invoke('system:getMachineId'),
    saveDownloadedFile: (data) => ipcRenderer.invoke('system:saveDownloadedFile', data),
  },

  // ─── Licencias (Verificación de anclaje al hardware) ──────────────────────
  license: {
    verifyMachineBinding: () => ipcRenderer.invoke('license:verifyMachineBinding'),
  },

  // ─── Auto-Update ──────────────────────────────────────────────────────────
  onUpdateReady: (callback) => ipcRenderer.on('update-ready', (_e, info) => callback(info)),
  onUpdateProgress: (callback) => ipcRenderer.on('update-download-progress', (_e, pct) => callback(pct)),
  installUpdate: () => ipcRenderer.send('install-update'),
  removeUpdateListeners: () => {
    ipcRenderer.removeAllListeners('update-ready')
    ipcRenderer.removeAllListeners('update-download-progress')
  },

  // ─── Base de Datos (SQLite local) ─────────────────────────────────────────
  db: {
    // Desbloqueo / Cifrado
    unlock: (password) => ipcRenderer.invoke('db:unlock', password),

    // Almacén SQLite común: nuevo destino para migrar módulos desde Dexie.
    records: {
      list: (store, companyId) => ipcRenderer.invoke('sqlite:records:list', store, companyId),
      get: (store, key, companyId) => ipcRenderer.invoke('sqlite:records:get', store, key, companyId),
      add: (store, record, companyId) => ipcRenderer.invoke('sqlite:records:add', store, record, companyId),
      addMany: (store, records, companyId) => ipcRenderer.invoke('sqlite:records:addMany', store, records, companyId),
      put: (store, record, companyId) => ipcRenderer.invoke('sqlite:records:put', store, record, companyId),
      remove: (store, key, companyId) => ipcRenderer.invoke('sqlite:records:remove', store, key, companyId),
      replaceStore: (store, records, companyId) => ipcRenderer.invoke('sqlite:records:replaceStore', store, records, companyId),
      applyInventoryBatch: (operations, companyId) => ipcRenderer.invoke('sqlite:records:applyInventoryBatch', operations, companyId),
    },

    // Usuarios
    getUsers: () => ipcRenderer.invoke('db:getUsers'),
    getUserByEmail: (email) => ipcRenderer.invoke('auth:getLoginRoleByEmail', email),
    authenticateLocal: (credentials) => ipcRenderer.invoke('auth:loginLocal', credentials),
    getUserById: (id) => ipcRenderer.invoke('db:getUserById', id),
    addUser: (user) => ipcRenderer.invoke('db:addUser', user),
    updateUser: (id, data) => ipcRenderer.invoke('db:updateUser', id, data),
    deleteUser: (id) => ipcRenderer.invoke('db:deleteUser', id),

    // Mensajes
    getMessages: (limit) => ipcRenderer.invoke('db:getMessages', limit),
    getMessagesBetween: (id1, id2, limit) => ipcRenderer.invoke('db:getMessagesBetween', id1, id2, limit),
    saveMessage: (msg) => ipcRenderer.invoke('db:saveMessage', msg),
    markMessageRead: (msgId) => ipcRenderer.invoke('db:markMessageRead', msgId),

    // Empresas
    getEmpresas: () => ipcRenderer.invoke('db:getEmpresas'),
    addEmpresa: (emp) => ipcRenderer.invoke('db:addEmpresa', emp),
    updateEmpresa: (id, data) => ipcRenderer.invoke('db:updateEmpresa', id, data),
    deleteEmpresa: (id) => ipcRenderer.invoke('db:deleteEmpresa', id),
    bloquearEmpresa: (id) => ipcRenderer.invoke('db:bloquearEmpresa', id),
    desbloquearEmpresa: (id) => ipcRenderer.invoke('db:desbloquearEmpresa', id),

    // Inventario
    getInventario: () => ipcRenderer.invoke('db:getInventario'),
    addInventarioItem: (item) => ipcRenderer.invoke('db:addInventarioItem', item),
    updateInventarioItem: (id, data) => ipcRenderer.invoke('db:updateInventarioItem', id, data),

    // Documentos
    getDocumentos: () => ipcRenderer.invoke('db:getDocumentos'),
    saveDocumento: (doc) => ipcRenderer.invoke('db:saveDocumento', doc),

    // Auditoría
    logAudit: (userId, userName, accion, modulo, detalle) =>
      ipcRenderer.invoke('db:logAudit', userId, userName, accion, modulo, detalle),
    getAuditLog: (limit) => ipcRenderer.invoke('db:getAuditLog', limit),

    // Configuración
    getConfig: (key) => ipcRenderer.invoke('db:getConfig', key),
    setConfig: (key, value) => ipcRenderer.invoke('db:setConfig', key, value),

    // Respaldo
    exportBackup: () => ipcRenderer.invoke('db:exportBackup'),
    importBackup: () => ipcRenderer.invoke('db:importBackup'),
    exportFullJSON: () => ipcRenderer.invoke('db:exportFullJSON'),
    createFullBackup: (dexieBytes, sqlitePassword, backupPassword) =>
      ipcRenderer.invoke('db:createFullBackup', dexieBytes, sqlitePassword, backupPassword),
  },

  // ─── Chat P2P en LAN ──────────────────────────────────────────────────────
  chat: {
    // Iniciar servidor (solo el Jefe)
    startServer: (userId, userName) => ipcRenderer.invoke('chat:startServer', userId, userName),
    stopServer: () => ipcRenderer.invoke('chat:stopServer'),
    
    // El host envía un mensaje
    sendFromHost: (msg, hostUserId, hostUserName) =>
      ipcRenderer.invoke('chat:sendFromHost', msg, hostUserId, hostUserName),
    
    // Info del servidor
    getServerInfo: () => ipcRenderer.invoke('chat:getServerInfo'),
    getOnlineUsers: () => ipcRenderer.invoke('chat:getOnlineUsers'),
    getLocalIP: () => ipcRenderer.invoke('chat:getLocalIP'),

    // Archivos FS P2P
    sendFSAction: (packet) => ipcRenderer.invoke('chat:sendFSAction', packet),
    onFSAction: (cb) => ipcRenderer.on('chat-fs-action', (_e, packet) => cb(packet)),

    // Eventos del servidor → renderer (para el host)
    onUserJoined: (cb) => ipcRenderer.on('chat-user-joined', (_e, data) => cb(data)),
    onNewMessage: (cb) => ipcRenderer.on('chat-new-message', (_e, msg) => cb(msg)),
    onBroadcast: (cb) => ipcRenderer.on('chat-broadcast', (_e, msg) => cb(msg)),
    onServerReady: (cb) => ipcRenderer.on('chat-server-ready', (_e, info) => cb(info)),
    onServerError: (cb) => ipcRenderer.on('chat-server-error', (_e, err) => cb(err)),
    
    // Limpiar listeners
    removeListeners: () => {
      ipcRenderer.removeAllListeners('chat-user-joined')
      ipcRenderer.removeAllListeners('chat-new-message')
      ipcRenderer.removeAllListeners('chat-broadcast')
      ipcRenderer.removeAllListeners('chat-server-ready')
      ipcRenderer.removeAllListeners('chat-fs-action')
    },
  },

  // ─── Sistema de Archivos Compartidos P2P ───────────────────────────────────────
  folder: {
    // Jefe: abre diálogo nativo y vincula la carpeta al servidor
    pickAndServe: () => ipcRenderer.invoke('folder:pickAndServe'),
    // Jefe: obtiene la lista de archivos de la carpeta activa (para el renderer) — con paginación
    getActive: (page = 0) => ipcRenderer.invoke('folder:getActive', page),
    // Jefe: obtiene el contenido de una subcarpeta por ruta relativa — con paginación
    getSubdir: (subPath, page = 0) => ipcRenderer.invoke('folder:getSubdir', subPath, page),
    // Jefe: abre archivo en Windows con el programa predeterminado
    openFile: (subPath, fileName) => ipcRenderer.invoke('folder:openFile', subPath, fileName),
    // Jefe: obtiene dataUrl para previsualizar localmente
    getPreviewDataUrl: (subPath, fileName) => ipcRenderer.invoke('folder:getPreviewDataUrl', subPath, fileName),
    // Leer buffer binario del archivo local para transferencia P2P / WebRTC
    readFileBuffer: (subPath, fileName) => ipcRenderer.invoke('folder:readFileBuffer', subPath, fileName),
    // Guardar archivo subido por empleado en la carpeta compartida
    saveUploadedFile: (subPath, fileName, arrayBuffer) => ipcRenderer.invoke('folder:saveUploadedFile', subPath, fileName, arrayBuffer),
    // Escuchar notificación cuando un empleado envía un archivo
    onFileReceived: (cb) => ipcRenderer.on('chat-fs-action', (_e, pkt) => {
      if (pkt.action === 'fs_file_received') cb(pkt)
    }),
    onFSError: (cb) => ipcRenderer.on('chat-fs-action', (_e, pkt) => {
      if (pkt.action === 'fs_error') cb(pkt)
    }),
    removeListeners: () => {
      ipcRenderer.removeAllListeners('chat-fs-action')
    },
  },

  // ─── Vigía Fiscal Autónomo (Folder Watcher) ───────────────────────────────
  watcher: {
    selectFolder: () => ipcRenderer.invoke('watcher:selectFolder'),
    start: (folderPath) => ipcRenderer.invoke('watcher:start', folderPath),
    stop: () => ipcRenderer.invoke('watcher:stop'),
    getStatus: () => ipcRenderer.invoke('watcher:getStatus'),
    onFileDetected: (cb) => ipcRenderer.on('watcher:file-detected', (_e, data) => cb(data)),
    removeListeners: () => ipcRenderer.removeAllListeners('watcher:file-detected'),
  },

  // ─── P2P Seguro (UPnP / Internet) + Puente MQTT ───────────────────────────
  p2p: {
    startServer: (codigoDespacho) => ipcRenderer.invoke('p2p:startServer', codigoDespacho),
    stopServer: () => ipcRenderer.invoke('p2p:stopServer'),
    getServerInfo: () => ipcRenderer.invoke('p2p:getServerInfo'),
    rotateToken: () => ipcRenderer.invoke('p2p:rotateToken'),
    authorizeDevice: (deviceId) => ipcRenderer.invoke('p2p:authorizeDevice', deviceId),
    revokeDevice: (deviceId) => ipcRenderer.invoke('p2p:revokeDevice', deviceId),
    setPermissions: (userId, perms) => ipcRenderer.invoke('p2p:setPermissions', userId, perms),
    authorizeFileOperation: (clientId, operation, subdir) => ipcRenderer.invoke('p2p:authorizeFileOperation', clientId, operation, subdir),
    sendDbSyncResponse: (clientId, dbDump) => ipcRenderer.invoke('p2p:sendDbSyncResponse', clientId, dbDump),
    broadcastLocalDbMutation: (mutation) => ipcRenderer.invoke('p2p:broadcastLocalDbMutation', mutation),

    // ── Puente Digital (MQTT Bridge) ──────────────────────────────────────────
    getBridgeInfo:  () => ipcRenderer.invoke('p2p:getBridgeInfo'),
    respondToAuth:  (clientId, success, payload) => ipcRenderer.invoke('p2p:respondToAuth', clientId, success, payload),
    sendWebRTCSignal: (clientId, signal) => ipcRenderer.invoke('p2p:sendWebRTCSignal', clientId, signal),

    // Eventos del Puente Digital
    onBridgeAuthRequest: (cb) => {
      const handler = (_e, data) => cb(data)
      ipcRenderer.on('bridge-auth-request', handler)
      return () => ipcRenderer.removeListener('bridge-auth-request', handler)
    },
    onBridgeStatus: (cb) => {
      const handler = (_e, data) => cb(data)
      ipcRenderer.on('bridge-status', handler)
      return () => ipcRenderer.removeListener('bridge-status', handler)
    },
    onWebRTCSignal: (cb) => {
      const handler = (_e, data) => cb(data)
      ipcRenderer.on('bridge-webrtc-signal', handler)
      return () => ipcRenderer.removeListener('bridge-webrtc-signal', handler)
    },

    // Eventos P2P generales (LAN + Bridge)
    onServerReady: (cb) => ipcRenderer.on('p2p-server-ready', (_e, info) => cb(info)),
    onServerError: (cb) => ipcRenderer.on('p2p-server-error', (_e, err) => cb(err)),
    onUserJoined: (cb) => ipcRenderer.on('p2p-user-joined', (_e, data) => cb(data)),
    onUserLeft: (cb) => ipcRenderer.on('p2p-user-left', (_e, data) => cb(data)),
    onFileReceived: (cb) => ipcRenderer.on('p2p-file-received', (_e, data) => cb(data)),
    onAudit: (cb) => ipcRenderer.on('p2p-audit', (_e, data) => cb(data)),
    onTokenRotated: (cb) => ipcRenderer.on('p2p-token-rotated', (_e, info) => cb(info)),
    onDbSyncRequest: (cb) => ipcRenderer.on('p2p-db-sync-request', (_e, data) => cb(data)),
    onDbMutationReceived: (cb) => ipcRenderer.on('p2p-db-mutation-received', (_e, data) => cb(data)),

    removeAllBridgeListeners: () => {
      ipcRenderer.removeAllListeners('p2p-server-ready')
      ipcRenderer.removeAllListeners('p2p-server-error')
      ipcRenderer.removeAllListeners('p2p-user-joined')
      ipcRenderer.removeAllListeners('p2p-user-left')
      ipcRenderer.removeAllListeners('p2p-file-received')
      ipcRenderer.removeAllListeners('p2p-audit')
      ipcRenderer.removeAllListeners('p2p-token-rotated')
      ipcRenderer.removeAllListeners('p2p-db-sync-request')
      ipcRenderer.removeAllListeners('p2p-db-mutation-received')
      ipcRenderer.removeAllListeners('tunnel-status')
      ipcRenderer.removeAllListeners('bridge-webrtc-signal')
    }
  },


  // ─── Autenticación Externa (Google OAuth en Navegador del Sistema) ────────
  auth: {
    loginWithGoogleExternal: () => ipcRenderer.invoke('auth:loginWithGoogleExternal'),
    logoutLocal: () => ipcRenderer.invoke('auth:logoutLocal'),
  },

  // ─── Recursos Humanos (sesión local autenticada) ───────────────────────────
  rrhh: {
    createEmployeeIdentity: (input) => ipcRenderer.invoke('rrhh:createEmployeeIdentity', input),
    assignIdentity: (input) => ipcRenderer.invoke('rrhh:assignIdentity', input),
    listIdentities: () => ipcRenderer.invoke('rrhh:listIdentities'),
    listEligibleUsers: () => ipcRenderer.invoke('rrhh:listEligibleUsers'),
    getMyIdentity: () => ipcRenderer.invoke('rrhh:getMyIdentity'),
    revokeIdentity: (employeeId) => ipcRenderer.invoke('rrhh:revokeIdentity', employeeId),
    uploadDocument: (input) => ipcRenderer.invoke('rrhh:uploadDocument', input),
    listDocuments: (employeeId) => ipcRenderer.invoke('rrhh:listDocuments', employeeId),
    readDocument: (documentId) => ipcRenderer.invoke('rrhh:readDocument', documentId),
    deleteDocument: (documentId) => ipcRenderer.invoke('rrhh:deleteDocument', documentId),
    uploadOfficeDocument: (input) => ipcRenderer.invoke('rrhh:uploadOfficeDocument', input),
    listOfficeDocuments: (employeeId) => ipcRenderer.invoke('rrhh:listOfficeDocuments', employeeId),
    readOfficeDocument: (input) => ipcRenderer.invoke('rrhh:readOfficeDocument', input),
    deleteOfficeDocument: (input) => ipcRenderer.invoke('rrhh:deleteOfficeDocument', input),
  },

  fiscal: {
    saveDocument: (input) => ipcRenderer.invoke('fiscal:saveDocument', input),
    readDocument: (id) => ipcRenderer.invoke('fiscal:readDocument', id),
    deleteDocument: (id) => ipcRenderer.invoke('fiscal:deleteDocument', id),
  },

  // ─── Shell / Ventana ──────────────────────────────────────────────────────
  shell: {
    openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  },
  window: {
    printToPDF: () => ipcRenderer.invoke('window:printToPDF'),
  },

  // ─── Gestión de energía (Anti-Suspensión) ───────────────────────────────────
  // Permite que el servidor P2P siga activo aunque la pantalla esté apagada o
  // el sistema entre en suspensión ligera. La red permanece activa.
  power: {
    startBlocker:       () => ipcRenderer.invoke('power:startBlocker'),
    stopBlocker:        () => ipcRenderer.invoke('power:stopBlocker'),
    isBlocking:         () => ipcRenderer.invoke('power:isBlocking'),
    disableHibernation: () => ipcRenderer.invoke('power:disableHibernation'),
    // Eventos del sistema
    onSuspend: (cb) => ipcRenderer.on('power:suspend', () => cb()),
    onResume:  (cb) => ipcRenderer.on('power:resume',  () => cb()),
    removeListeners: () => {
      ipcRenderer.removeAllListeners('power:suspend')
      ipcRenderer.removeAllListeners('power:resume')
    }
  },

  // ─── Organizador Mágico: Acceso Nativo al Sistema de Archivos ─────────────
  organizer: {
    selectRootFolder: () => ipcRenderer.invoke('organizer:selectRootFolder'),
    scanDirectory: (rootPath) => ipcRenderer.invoke('organizer:scanDirectory', rootPath),
    readFileText: (filePath) => ipcRenderer.invoke('organizer:readFileText', filePath),
    readFileBuffer: (filePath) => ipcRenderer.invoke('organizer:readFileBuffer', filePath),
    writeFileBuffer: (filePath, buffer) => ipcRenderer.invoke('organizer:writeFileBuffer', filePath, buffer),
    moveFile: (srcPath, destDir, destName) => ipcRenderer.invoke('organizer:moveFile', srcPath, destDir, destName),
    ensureDir:         (dirPath)       => ipcRenderer.invoke('organizer:ensureDir', dirPath),
    openInExplorer:    (folderPath)    => ipcRenderer.invoke('organizer:openInExplorer', folderPath),
  },

  // ─── Escáner e Indexador de Discos Duros ──────────────────────────────────
  scanner: {
    start:    (targetPath) => ipcRenderer.invoke('scanner:start', targetPath),
    stop:     ()           => ipcRenderer.invoke('scanner:stop'),
    search:   (query)      => ipcRenderer.invoke('scanner:search', query),
    getStats: ()           => ipcRenderer.invoke('scanner:getStats'),
    // Eventos de progreso (main → renderer)
    onProgress: (cb) => ipcRenderer.on('scan-progress', (_e, data) => cb(data)),
    removeListeners: () => ipcRenderer.removeAllListeners('scan-progress'),
  },
})
