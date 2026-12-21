/**
 * MakiPartner — Electron Main Process
 * Gestiona la ventana principal, base de datos local SQLite,
 * servidor de chat P2P en LAN y el Puente Digital empresarial.
 */

const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, dialog, protocol, net, powerSaveBlocker, powerMonitor, shell, safeStorage } = require('electron')
const path = require('path')
const fs = require('fs')
const http = require('http')
const { pathToFileURL } = require('url')
const { exec } = require('child_process')

let mainWindow = null

// Evitar que excepciones de ventanas destruidas al cerrar la app muestren diálogos nativos molestos
process.on('uncaughtException', (err) => {
  if (err && err.message && (err.message.includes('Object has been destroyed') || err.message.includes('render process gone'))) {
    return
  }
  console.error('[Main Uncaught]', err)
})

function sendToWindow(channel, ...args) {
  try {
    if (!mainWindow) return
    let isDead = true
    try { isDead = mainWindow.isDestroyed() } catch (_) { return }
    if (isDead) return
    let wc = null
    try { wc = mainWindow.webContents } catch (_) { return }
    if (!wc) return
    try { if (wc.isDestroyed()) return } catch (_) { return }
    wc.send(channel, ...args)
  } catch (e) {
    // Ignorar si la ventana ya fue destruida
  }
}

// ─── Módulos locales ─────────────────────────────────────────────────────────
const db = require('./database.cjs')
const { createSessionRegistry, bindSessionLifecycle, registerMainFrameHandler, registerAuthenticatedMainFrameHandler, registerRoleMainFrameHandler } = require('./authSession.cjs')
const { createRrhhDocumentStore } = require('./rrhhDocumentStore.cjs')
const { registerRrhhDocumentIpc } = require('./rrhhDocumentIpc.cjs')
const { createRrhhOfficeDocumentStore } = require('./rrhhOfficeDocumentStore.cjs')
const { createFiscalDocumentStore } = require('./fiscalDocumentStore.cjs')
const { registerRrhhOfficeDocumentIpc } = require('./rrhhOfficeDocumentIpc.cjs')
const { registerRrhhIdentityIpc } = require('./rrhhIdentityIpc.cjs')
const { assertNoPendingRestoreTransactions } = require('./restoreStartupGuard.cjs')
const { COMPANY_SCOPED_STORES } = require('./sqliteRecordStore.cjs')
const { createRrhhCompanyRecordAccess } = require('./rrhhCompanyRecordAccess.cjs')
const { createInventoryRecordAccess } = require('./inventoryRecordAccess.cjs')
const { createRrhhInternalRecordAccess, RRHH_INTERNAL_STORES } = require('./rrhhInternalRecordAccess.cjs')
const { isAllowedExternalUrl, sanitizeDownloadFileName, saveDownloadedFile } = require('./downloadSecurity.cjs')
const { createFileIndexStore } = require('./fileIndexStore.cjs')

const localSessions = createSessionRegistry()
const rrhhDocumentStore = createRrhhDocumentStore({ app, safeStorage })
const rrhhOfficeDocumentStore = createRrhhOfficeDocumentStore({ app, safeStorage })
const fiscalDocumentStore = createFiscalDocumentStore({ app, safeStorage })
function requireLocalRole(event, allowedRoles) {
  const session = localSessions.requireRole(event?.sender?.id, allowedRoles)
  if (!session) throw new Error('LOCAL_SESSION_REQUIRED')
  return session
}
function requireEmpresaAccess(event, companyId) {
  const session = localSessions.requireSession(event?.sender?.id)
  if (!session) throw new Error('LOCAL_SESSION_REQUIRED')
  if (session.role === 'jefe') return session
  const user = db.getUserById(session.userId)
  const assigned = Array.isArray(user?.empresasAsignadas) ? user.empresasAsignadas.map(String) : []
  if (!assigned.includes(String(companyId))) throw new Error('COMPANY_ACCESS_DENIED')
  return session
}

const inventoryRecordAccess = createInventoryRecordAccess({ requireLocalRole, requireEmpresaAccess })

function establishLocalSession(event, user) {
  const webContents = event?.sender
  if (!webContents || !Number.isInteger(webContents.id)) throw new Error('LOCAL_SESSION_WEB_CONTENTS_INVALID')
  localSessions.establish(webContents.id, user)
  bindSessionLifecycle(webContents, localSessions, webContents.id)
}
const chat = require('./chatServer.cjs')
const p2p = require('./p2pSecureServer.cjs')
const bridge = require('./mqttBridge.cjs')
const { machineIdSync } = require('node-machine-id')
const { assertWalCheckpointComplete } = require('./sqliteBackupSafety.cjs')


// ─── Auto-Update ─────────────────────────────────────────────────────────────
const { autoUpdater } = require('electron-updater')

// User-Agent estándar para permitir Google Sign-In sin bloqueo 403 (disallowed_useragent)
app.userAgentFallback = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'

const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged

// (mainWindow declared at top)
let tray = null

// ─── Power Save Blocker ───────────────────────────────────────────────────────
// Evita que Windows suspenda la red cuando MakiPartner está activo como servidor.
// 'prevent-app-suspension' mantiene CPU y red activos, pero la pantalla puede apagarse.
let powerBlockerId = -1

const startPowerBlocker = () => {
  if (powerBlockerId === -1 || !powerSaveBlocker.isStarted(powerBlockerId)) {
    powerBlockerId = powerSaveBlocker.start('prevent-app-suspension')
    console.log('[Power] Bloqueador de suspensión activado. ID:', powerBlockerId)
  }
}

const stopPowerBlocker = () => {
  if (powerBlockerId !== -1 && powerSaveBlocker.isStarted(powerBlockerId)) {
    powerSaveBlocker.stop(powerBlockerId)
    powerBlockerId = -1
    console.log('[Power] Bloqueador de suspensión desactivado.')
  }
}

// ─── Protección Anti-Hibernación (Windows) ──────────────────────────────────────
// Garantiza que la PC del Jefe NUNCA entre en hibernación ni en suspensión profunda
// mientras MakiPartner esté instalado. La pantalla sí puede apagarse (ahorra energía).
// La aplicación no cambia la configuración global de energía de Windows.
// El bloqueo prevent-app-suspension se activa solo mientras MakiPartner está ejecutándose.
const disableHibernationIPC = () => {
  ipcMain.handle('power:disableHibernation', () => ({
    ok: true,
    msg: 'MakiPartner protege la sesión mientras está abierto sin modificar la suspensión, hibernación ni la configuración de energía de Windows.'
  }))
}

// Registrar esquema 'maki' como estándar y seguro para permitir ES modules
protocol.registerSchemesAsPrivileged([
  { scheme: 'maki', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }
])

/** Carpeta activa del Jefe — se guarda en el proceso principal para servir archivos sin UI */
let activeFolderPath = null

// Raíz autorizada por el diálogo nativo del Organizador Mágico.
let activeOrganizerRoot = null

function organizerPathInside(root, candidate) {
  const relative = path.relative(root, candidate)
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`))
}

function organizerAssertInside(candidate) {
  if (!activeOrganizerRoot) throw new Error('Primero selecciona la carpeta raíz del Archivero.')
  if (typeof candidate !== 'string' || !candidate.trim()) throw new Error('Ruta inválida.')
  const root = fs.realpathSync(activeOrganizerRoot)
  const actual = fs.realpathSync(path.resolve(candidate))
  if (!organizerPathInside(root, actual)) throw new Error('Acceso denegado: ruta fuera de la carpeta raíz autorizada.')
  return actual
}

function organizerEnsureDirectoryInside(candidate) {
  if (!activeOrganizerRoot) throw new Error('Primero selecciona la carpeta raíz del Archivero.')
  const root = fs.realpathSync(activeOrganizerRoot)
  const target = path.resolve(candidate)
  if (!organizerPathInside(root, target)) throw new Error('Acceso denegado fuera de la carpeta raíz.')
  const relative = path.relative(root, target)
  let current = root
  for (const segment of relative.split(path.sep).filter(Boolean)) {
    current = path.join(current, segment)
    try {
      const stat = fs.lstatSync(current)
      if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error('La ruta contiene un enlace simbólico o un elemento que no es carpeta.')
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      fs.mkdirSync(current)
    }
  }
  return fs.realpathSync(current)
}

// ─── Auto-Updater ─────────────────────────────────────────────────────────────
autoUpdater.setFeedURL({
  provider: 'github',
  owner: 'makiran98',
  repo: 'makipartner',
  private: false
})
autoUpdater.autoDownload = true
autoUpdater.autoInstallOnAppQuit = false
autoUpdater.logger = null

function setupAutoUpdater() {
  if (isDev) return
  setTimeout(() => { 
    autoUpdater.checkForUpdates().catch(e => console.error(e)) 
  }, 10000)
  setInterval(() => { 
    autoUpdater.checkForUpdates().catch(e => console.error(e)) 
  }, 2 * 60 * 60 * 1000)

  autoUpdater.on('download-progress', (progressObj) => {
    const percent = Math.round(progressObj.percent)
    sendToWindow('update-download-progress', percent)
  })

  autoUpdater.on('update-downloaded', (info) => {
    sendToWindow('update-ready', {
      version: info.version,
      releaseNotes: info.releaseNotes || 'Mejoras de rendimiento y correcciones.'
    })
  })

  ipcMain.on('install-update', () => {
    autoUpdater.quitAndInstall(false, true)
  })

  autoUpdater.on('error', (err) => {
    console.error('[AutoUpdater] Error:', err?.message)
  })
}

function setupDatabaseIPC() {
  registerMainFrameHandler(ipcMain, 'db:unlock', (_event, password) => {
    // Fail closed: never open business data if a previous coordinated restore
    // was interrupted. Recovery adapters must finish rollback before unlock.
    assertNoPendingRestoreTransactions(app.getPath('userData'))
    return db.initDatabase(global._makiApp, password)
  })

  // ── Usuarios ──
  registerMainFrameHandler(ipcMain, 'db:getUsers', event => {
    const session = localSessions.get(event.sender.id)
    if (!session) return []
    if (session.role === 'jefe') return db.getUsers()
    const own = db.getUserById(session.userId)
    return own ? [own] : []
  })
  registerAuthenticatedMainFrameHandler(ipcMain, localSessions, 'db:getUserByEmail', (_event, _session, email) => db.getUserByEmail(email))
  registerMainFrameHandler(ipcMain, 'auth:getLoginRoleByEmail', (_event, email) => db.getUserLoginRoleByEmail(email))
  registerMainFrameHandler(ipcMain, 'auth:loginLocal', (event, credentials) => {
    if (!credentials || typeof credentials !== 'object') return { ok: false, reason: 'INVALID_CREDENTIALS' }
    const result = db.authenticateLocalUser(credentials.email, credentials.secret, credentials.mode)
    if (result?.ok && result.user) establishLocalSession(event, result.user)
    return result
  })
  registerMainFrameHandler(ipcMain, 'auth:logoutLocal', (event) => {
    localSessions.revoke(event.sender.id)
    return true
  })
  registerMainFrameHandler(ipcMain, 'db:getUserById', (event, id) => {
    const session = localSessions.requireSession(event.sender.id)
    if (!session) throw new Error('LOCAL_SESSION_REQUIRED')
    if (session.role !== 'jefe' && String(id) !== session.userId) throw new Error('USER_ACCESS_DENIED')
    return db.getUserById(id)
  })
  registerMainFrameHandler(ipcMain, 'db:addUser', (event, user) => {
    const existingSession = localSessions.get(event.sender.id)
    if (existingSession) requireLocalRole(event, ['jefe'])
    else if (user?.role !== 'jefe' || db.getUsers().length > 0) throw new Error('LOCAL_SESSION_REQUIRED')
    const created = existingSession ? db.addUser(user) : db.registerInitialHost(user)
    // El registro inicial del propietario se crea de forma atómica y establece
    // una sesión ligada a esta ventana.
    if (!existingSession && created?.id) establishLocalSession(event, created)
    return created
  })
  registerMainFrameHandler(ipcMain, 'db:updateUser', (event, id, data) => {
    requireLocalRole(event, ['jefe'])
    return db.updateUser(id, data)
  })
  registerMainFrameHandler(ipcMain, 'db:deleteUser', (event, id) => {
    requireLocalRole(event, ['jefe'])
    return db.deleteUser(id)
  })

  // ── Recursos Humanos: identidad y expedientes privados ──
  registerRrhhIdentityIpc({ ipcMain, db, requireLocalRole, registerMainFrameHandler })
  registerRrhhDocumentIpc({ ipcMain, db, storage: rrhhDocumentStore, requireLocalRole, registerMainFrameHandler })
  registerRrhhOfficeDocumentIpc({ ipcMain, db, storage: rrhhOfficeDocumentStore, requireLocalRole, registerMainFrameHandler })
  registerMainFrameHandler(ipcMain, 'fiscal:saveDocument', (event, input) => {
    requireLocalRole(event, ['jefe'])
    if (!input || typeof input.base64 !== 'string' || input.base64.length > 36 * 1024 * 1024 ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(input.base64)) {
      throw new Error('FISCAL_DOCUMENT_INVALID')
    }
    const buffer = Buffer.from(input.base64, 'base64')
    if (buffer.toString('base64') !== input.base64) throw new Error('FISCAL_DOCUMENT_INVALID')
    return fiscalDocumentStore.save({ ...input, buffer })
  })
  registerMainFrameHandler(ipcMain, 'fiscal:readDocument', (event, id) => {
    requireLocalRole(event, ['jefe'])
    const document = fiscalDocumentStore.read(id)
    return document ? { ...document, base64: document.buffer.toString('base64'), buffer: undefined } : null
  })
  registerMainFrameHandler(ipcMain, 'fiscal:deleteDocument', (event, id) => {
    requireLocalRole(event, ['jefe'])
    return fiscalDocumentStore.remove(id)
  })

  // ── Almacén SQLite común para la migración progresiva desde Dexie ──
  // Todas las llamadas pasan por el proceso principal; las tablas por empresa
  // exigen autorización de cartera antes de leer o escribir.
  // RRHH aplica además permisos por fila: los empleados solo reciben su expediente
  // y sus solicitudes; únicamente la jefatura puede administrar el conjunto completo.
  const rrhhCompanyAccess = createRrhhCompanyRecordAccess({ db })
  const rrhhInternalAccess = createRrhhInternalRecordAccess({ db })
  const requireRecordStoreAccess = (event, store, companyId) => {
    if (inventoryRecordAccess.isInventoryStore(store)) {
      return inventoryRecordAccess.assertAccess(event, store, companyId)
    }
    if (COMPANY_SCOPED_STORES.has(store)) {
      const session = requireEmpresaAccess(event, companyId)
      return rrhhCompanyAccess.resolve(session, store, companyId)
    }
    if (RRHH_INTERNAL_STORES.has(store)) {
      const session = requireLocalRole(event, ['jefe', 'empleado_full', 'empleado_limitado'])
      return { ...rrhhInternalAccess.resolve(session), identity: null }
    }
    return { session: requireLocalRole(event, ['jefe']), identity: null }
  }
  registerMainFrameHandler(ipcMain, 'sqlite:records:list', (event, store, companyId) => {
    const access = requireRecordStoreAccess(event, store, companyId)
    const rows = db.sqliteRecordList(store, companyId)
    if (access.identity) return rrhhCompanyAccess.filterRows(store, rows, access)
    if (access.employeeId != null) return rrhhInternalAccess.filterRows(store, rows, access)
    return rows
  })
  registerMainFrameHandler(ipcMain, 'sqlite:records:get', (event, store, key, companyId) => {
    const access = requireRecordStoreAccess(event, store, companyId)
    const row = db.sqliteRecordGet(store, key, companyId)
    if (access.identity && rrhhCompanyAccess.filterRows(store, row ? [row] : [], access).length === 0) return null
    if (access.employeeId != null && rrhhInternalAccess.filterRows(store, row ? [row] : [], access).length === 0) return null
    return row
  })
  registerMainFrameHandler(ipcMain, 'sqlite:records:addMany', (event, store, records, companyId) => {
    const access = requireRecordStoreAccess(event, store, companyId)
    if (access.identity) throw new Error('RRHH_EMPLOYEE_BATCH_WRITE_DENIED')
    if (access.employeeId != null) throw new Error('RRHH_INTERNAL_EMPLOYEE_BATCH_WRITE_DENIED')
    return db.sqliteRecordAddMany(store, records, companyId)
  })
  registerMainFrameHandler(ipcMain, 'sqlite:records:add', (event, store, record, companyId) => {
    const access = requireRecordStoreAccess(event, store, companyId)
    rrhhCompanyAccess.assertEmployeeWrite(store, record, access)
    rrhhInternalAccess.assertEmployeeWrite(store, record, access)
    if (store === 'personalInterno' && record?.email) {
      const email = String(record.email).trim().toLowerCase()
      const duplicate = db.sqliteRecordList('personalInterno')
        .some(row => String(row.email || '').trim().toLowerCase() === email)
      if (duplicate) throw new Error('RRHH_INTERNAL_EMAIL_DUPLICATE')
    }
    return db.sqliteRecordAdd(store, record, companyId)
  })
  registerMainFrameHandler(ipcMain, 'sqlite:records:put', (event, store, record, companyId) => {
    const access = requireRecordStoreAccess(event, store, companyId)
    if (access.identity) {
      const current = db.sqliteRecordGet(store, record?.id, companyId)
      if (rrhhCompanyAccess.filterRows(store, current ? [current] : [], access).length === 0) throw new Error('RRHH_EMPLOYEE_SCOPE_DENIED')
      throw new Error('RRHH_EMPLOYEE_UPDATE_DENIED')
    }
    if (access.employeeId != null) {
      const current = db.sqliteRecordGet(store, record?.id, companyId)
      if (rrhhInternalAccess.filterRows(store, current ? [current] : [], access).length === 0) throw new Error('RRHH_INTERNAL_EMPLOYEE_SCOPE_DENIED')
      throw new Error('RRHH_INTERNAL_EMPLOYEE_UPDATE_DENIED')
    }
    if (store === 'personalInterno' && record?.email) {
      const email = String(record.email).trim().toLowerCase()
      const duplicate = db.sqliteRecordList('personalInterno')
        .some(row => String(row.id) !== String(record.id) && String(row.email || '').trim().toLowerCase() === email)
      if (duplicate) throw new Error('RRHH_INTERNAL_EMAIL_DUPLICATE')
    }
    return db.sqliteRecordPut(store, record, companyId)
  })
  registerMainFrameHandler(ipcMain, 'sqlite:records:remove', (event, store, key, companyId) => {
    const access = requireRecordStoreAccess(event, store, companyId)
    if (access.identity) throw new Error('RRHH_EMPLOYEE_DELETE_DENIED')
    if (access.employeeId != null) throw new Error('RRHH_INTERNAL_EMPLOYEE_DELETE_DENIED')
    return db.sqliteRecordRemove(store, key, companyId)
  })
  registerMainFrameHandler(ipcMain, 'sqlite:records:applyInventoryBatch', (event, operations, companyId) => {
    inventoryRecordAccess.assertBatchAccess(event, operations, companyId)
    return db.sqliteRecordApplyInventoryBatch(operations, companyId)
  })
  registerMainFrameHandler(ipcMain, 'sqlite:records:replaceStore', (event, store, records, companyId) => {
    const access = requireRecordStoreAccess(event, store, companyId)
    if (access.identity) throw new Error('RRHH_EMPLOYEE_REPLACE_DENIED')
    if (access.employeeId != null) throw new Error('RRHH_INTERNAL_EMPLOYEE_REPLACE_DENIED')
    return db.sqliteRecordReplaceStore(store, records, companyId)
  })

  // ── Mensajes ──
  registerAuthenticatedMainFrameHandler(ipcMain, localSessions, 'db:getMessages', (_, limit) => db.getMessages(limit))
  registerAuthenticatedMainFrameHandler(ipcMain, localSessions, 'db:getMessagesBetween', (_, id1, id2, limit) => db.getMessagesBetween(id1, id2, limit))
  registerAuthenticatedMainFrameHandler(ipcMain, localSessions, 'db:saveMessage', (_, msg) => db.saveMessage(msg))
  registerAuthenticatedMainFrameHandler(ipcMain, localSessions, 'db:markMessageRead', (_, msgId) => db.markMessageRead(msgId))

  // ── Empresas: la cartera del usuario se aplica también en el proceso principal ──
  registerMainFrameHandler(ipcMain, 'db:getEmpresas', event => {
    const session = localSessions.requireSession(event.sender.id)
    if (!session) throw new Error('LOCAL_SESSION_REQUIRED')
    const companies = db.getEmpresas()
    if (session.role === 'jefe') return companies
    const assigned = new Set((db.getUserById(session.userId)?.empresasAsignadas || []).map(String))
    return companies.filter(company => assigned.has(String(company.id)))
  })
  registerMainFrameHandler(ipcMain, 'db:addEmpresa', (event, emp) => {
    requireLocalRole(event, ['jefe'])
    return db.addEmpresa(emp)
  })
  registerMainFrameHandler(ipcMain, 'db:deleteEmpresa', (event, id) => {
    requireLocalRole(event, ['jefe'])
    return db.deleteEmpresa(id)
  })
  registerMainFrameHandler(ipcMain, 'db:updateEmpresa', (event, id, data) => {
    const session = requireEmpresaAccess(event, id)
    if (session.role === 'jefe') return db.updateEmpresa(id, data)
    const employeeFields = new Set([
      'sector', 'responsable', 'email', 'telefono', 'ciudad', 'regimen',
      'categoriaNegocio', 'obligadoContabilidad', 'estado', 'salud',
      'pendientes', 'completados', 'ultimaActividad', 'notas',
      'responsabilidadesTributarias', 'esContribuyenteEspecial', 'esAgenteRetencion',
      'esSectorPublico', 'domicilioGalapagos', 'feriadosLocales',
      'fuenteFeriadosLocales', 'provincia', 'canton'
    ])
    const safeData = Object.fromEntries(Object.entries(data || {}).filter(([key]) => employeeFields.has(key)))
    if (!Object.keys(safeData).length) throw new Error('NO_ALLOWED_COMPANY_FIELDS')
    return db.updateEmpresa(id, safeData)
  })
  registerMainFrameHandler(ipcMain, 'db:bloquearEmpresa', (event, id) => {
    requireLocalRole(event, ['jefe'])
    return db.bloquearEmpresa(id)
  })
  registerMainFrameHandler(ipcMain, 'db:desbloquearEmpresa', (event, id) => {
    requireLocalRole(event, ['jefe'])
    return db.desbloquearEmpresa(id)
  })

  // ── Inventario SQLite legado: restringido por empresa asignada ──
  registerMainFrameHandler(ipcMain, 'db:getInventario', event => {
    const session = localSessions.requireSession(event.sender.id)
    if (!session) throw new Error('LOCAL_SESSION_REQUIRED')
    const rows = db.getInventario()
    if (session.role === 'jefe') return rows
    const assigned = new Set((db.getUserById(session.userId)?.empresasAsignadas || []).map(String))
    return rows.filter(row => assigned.has(String(row.empresa_id ?? row.empresaId ?? '')))
  })
  registerMainFrameHandler(ipcMain, 'db:addInventarioItem', (event, item) => {
    requireEmpresaAccess(event, item?.empresa_id ?? item?.empresaId)
    return db.addInventarioItem(item)
  })
  registerMainFrameHandler(ipcMain, 'db:updateInventarioItem', (event, id, data) => {
    const existing = db.getInventario().find(row => String(row.id) === String(id))
    if (!existing) throw new Error('INVENTORY_ITEM_NOT_FOUND')
    const session = requireEmpresaAccess(event, existing.empresa_id ?? existing.empresaId)
    if (session.role !== 'jefe' && (data?.empresa_id !== undefined || data?.empresaId !== undefined)) {
      throw new Error('COMPANY_TRANSFER_NOT_ALLOWED')
    }
    return db.updateInventarioItem(id, data)
  })

  // ── Documentos genéricos: filtrar por empresa; RRHH usa su almacén privado ──
  registerMainFrameHandler(ipcMain, 'db:getDocumentos', event => {
    const session = localSessions.requireSession(event.sender.id)
    if (!session) throw new Error('LOCAL_SESSION_REQUIRED')
    const rows = db.getDocumentos()
    if (session.role === 'jefe') return rows
    const assigned = new Set((db.getUserById(session.userId)?.empresasAsignadas || []).map(String))
    return rows.filter(doc => assigned.has(String(doc.empresa_id ?? doc.empresaId ?? '')))
  })
  registerMainFrameHandler(ipcMain, 'db:saveDocumento', (event, doc) => {
    requireEmpresaAccess(event, doc?.empresa_id ?? doc?.empresaId)
    return db.saveDocumento(doc)
  })

  // ── Auditoría ──
  registerMainFrameHandler(ipcMain, 'db:logAudit', (event, _userId, _userName, accion, modulo, detalle) => {
    const session = localSessions.requireSession(event.sender.id)
    if (!session) throw new Error('LOCAL_SESSION_REQUIRED')
    return db.logAudit(session.userId, session.name, accion, modulo, detalle)
  })
  registerMainFrameHandler(ipcMain, 'db:getAuditLog', (event, limit) => {
    requireLocalRole(event, ['jefe'])
    return db.getAuditLog(limit)
  })

  // ── Configuración ──
  registerMainFrameHandler(ipcMain, 'db:getConfig', (event, key) => {
    // El código del despacho es necesario para iniciar el flujo de acceso previo a la sesión local.
    if (key === 'codigo_despacho') return db.getConfig(key)
    const session = localSessions.requireSession(event.sender.id)
    if (session.role !== 'jefe') throw new Error('CONFIG_ACCESS_DENIED')
    return db.getConfig(key)
  })
  registerMainFrameHandler(ipcMain, 'db:setConfig', (event, key, value) => {
    requireLocalRole(event, ['jefe'])
    return db.setConfig(key, value)
  })

  // ── Respaldo: exportación/importación completa reservada al propietario ──
  registerMainFrameHandler(ipcMain, 'db:exportBackup', event => { requireLocalRole(event, ['jefe']); return db.exportBackup(null, dialog) })
  registerMainFrameHandler(ipcMain, 'db:importBackup', event => { requireLocalRole(event, ['jefe']); return db.importBackup(null, dialog) })
  registerMainFrameHandler(ipcMain, 'db:exportFullJSON', event => { requireLocalRole(event, ['jefe']); return db.exportFullJSON() })
  registerMainFrameHandler(ipcMain, 'db:createFullBackup', (event, dexieBytes, sqlitePassword, backupPassword) => {
    requireLocalRole(event, ['jefe'])
    return db.createFullBackup(dexieBytes, rrhhDocumentStore.exportAll(), rrhhOfficeDocumentStore.exportAll(), fiscalDocumentStore.exportAll(), sqlitePassword, backupPassword, dialog, app.getVersion())
  })
}

// ─── IPC Handlers — Chat P2P ──────────────────────────────────────────────────

function setupChatIPC() {
  // Iniciar servidor de chat (solo el Jefe/Host lo inicia)
  registerRoleMainFrameHandler(ipcMain, localSessions, 'chat:startServer', ['jefe'], async (_, userId, userName) => {
    // Guardar mensaje en DB cuando llega uno por WebSocket
    chat.setMessageCallback((msg) => {
      try {
        db.saveMessage({
          autorId: msg.autorId,
          autorNombre: msg.autorNombre,
          receptorId: msg.receptorId,
          texto: msg.texto,
          tipo: msg.tipo || 'texto',
        })
      } catch (e) {
        console.error('[Chat] Error guardando mensaje en DB:', e.message)
      }
    })
    
    const ok = await chat.startChatServer(mainWindow)
    return { ok, info: chat.getServerInfo() }

  })

  // El host envía un mensaje desde su renderer
  registerRoleMainFrameHandler(ipcMain, localSessions, 'chat:sendFromHost', ['jefe'], (_, msg, hostUserId, hostUserName) => {
    const packet = chat.sendFromHost(msg, hostUserId, hostUserName)
    try {
      db.saveMessage({
        autorId: packet.autorId,
        autorNombre: packet.autorNombre,
        receptorId: packet.receptorId,
        texto: packet.texto,
        tipo: 'texto',
      })
    } catch (e) {
      console.error('[Chat] Error guardando mensaje host en DB:', e.message)
    }
    return packet
  })

  registerRoleMainFrameHandler(ipcMain, localSessions, 'chat:sendFSAction', ['jefe'], (_, packet) => {
    chat.sendFSActionFromHost(packet)
    return true
  })

  // Info del servidor (IP, puerto, usuarios online)
  registerRoleMainFrameHandler(ipcMain, localSessions, 'chat:getServerInfo', ['jefe'], () => chat.getServerInfo())
  registerRoleMainFrameHandler(ipcMain, localSessions, 'chat:getOnlineUsers', ['jefe'], () => chat.getOnlineUsers())
  registerRoleMainFrameHandler(ipcMain, localSessions, 'chat:getLocalIP', ['jefe'], () => chat.getLocalIP())

  // Parar servidor
  registerRoleMainFrameHandler(ipcMain, localSessions, 'chat:stopServer', ['jefe'], () => {
    chat.stopChatServer()
    return true
  })
}

// ─── IPC Handlers — Puente Digital Empresarial (MQTT Bridge) ─────────────────
function setupP2PIPC() {
  // El P2P se comunica directamente por LAN o por la VPN WireGuard.
  // No iniciar MQTT/Firebase automáticamente: la conectividad local/remota no depende de la nube.
  registerRoleMainFrameHandler(ipcMain, localSessions, 'p2p:startServer', ['jefe'], async () => {
    try {
      return await p2p.startSecureServer(mainWindow)
    } catch (e) {
      try { p2p.stopSecureServer() } catch {}
      console.error('[P2P] startSecureServer error:', e.message)
      throw e
    }
  })

  // Obtener info del puente activo
  registerRoleMainFrameHandler(ipcMain, localSessions, 'p2p:getBridgeInfo', ['jefe'], () => bridge.getBridgeInfo())

  // Detener el servidor y el puente
  registerRoleMainFrameHandler(ipcMain, localSessions, 'p2p:stopServer', ['jefe'], () => {
    p2p.stopSecureServer()
    bridge.stopBridge()
    return true
  })

  registerRoleMainFrameHandler(ipcMain, localSessions, 'p2p:getServerInfo', ['jefe'], () => p2p.getServerInfo())

  // El renderer (Jefe) responde a una solicitud de auth de un empleado
  registerMainFrameHandler(ipcMain, 'p2p:respondToAuth', (event, clientId, success, payload) => { requireLocalRole(event, ['jefe']); bridge.respondToAuth(clientId, success, payload); return true })

  registerMainFrameHandler(ipcMain, 'p2p:rotateToken', event => { requireLocalRole(event, ['jefe']); return p2p.rotateToken() })

  registerMainFrameHandler(ipcMain, 'p2p:authorizeDevice', (event, deviceId) => { requireLocalRole(event, ['jefe']); return p2p.authorizeDevice(deviceId) })

  registerMainFrameHandler(ipcMain, 'p2p:revokeDevice', (event, deviceId) => { requireLocalRole(event, ['jefe']); p2p.revokeDevice(deviceId); return true })

  registerMainFrameHandler(ipcMain, 'p2p:setPermissions', (event, userId, perms) => { requireLocalRole(event, ['jefe']); return p2p.setUserPermissions(userId, perms) })
  registerMainFrameHandler(ipcMain, 'p2p:authorizeFileOperation', (_event, clientId, operation, subdir) => p2p.authorizeFileOperation(clientId, operation, subdir))

  // Responder con BD sincronizada al empleado
  registerMainFrameHandler(ipcMain, 'p2p:sendDbSyncResponse', (_event, clientId, dbDump) => p2p.sendDbSyncResponse(clientId, dbDump))

  // Broadcast de mutación de BD a todos los empleados
  registerMainFrameHandler(ipcMain, 'p2p:broadcastLocalDbMutation', (_event, mutation) => p2p.broadcastLocalDbMutation(mutation))

  // Señalización WebRTC P2P (Jefe -> Empleado)
  registerMainFrameHandler(ipcMain, 'p2p:sendWebRTCSignal', (_event, clientId, signal) => { bridge.sendWebRTCSignal(clientId, signal); return true })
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

// ─── Helper: leer directorio de forma robusta (asíncrono, salta permisos) ───────
async function readDirRobust(targetPath, page = 0) {
  const PAGE_SIZE = 500
  let rawEntries = []
  try {
    rawEntries = await fs.promises.readdir(targetPath, { withFileTypes: true })
  } catch (e) {
    if (e.code === 'EACCES' || e.code === 'EPERM') {
      return { nodes: [], total: 0, page, pages: 0, error: 'Sin permisos para leer esta carpeta.' }
    }
    if (e.code === 'ENOENT') {
      return { nodes: [], total: 0, page, pages: 0, error: 'La carpeta no existe o fue movida.' }
    }
    return { nodes: [], total: 0, page, pages: 0, error: e.message }
  }

  // Nombres de carpetas de sistema Windows que siempre dan errores de permisos
  const SYSTEM_SKIP = new Set([
    'desktop.ini', 'thumbs.db', 'ntuser.dat', '$recycle.bin',
    'system volume information', 'pagefile.sys', 'hiberfil.sys', 'swapfile.sys',
    'recovery', '$windows.~ws', '$windows.~bt', 'msocache'
  ])

  const filtered = rawEntries.filter(e => {
    if (!e || !e.name) return false
    if (e.name.startsWith('.')) return false
    const lower = e.name.toLowerCase()
    if (SYSTEM_SKIP.has(lower)) return false
    return true
  })

  const total = filtered.length
  const pages = Math.ceil(total / PAGE_SIZE)
  const slice = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)

  const nodes = (await Promise.all(slice.map(async e => {
    try {
      const fullPath = path.join(targetPath, e.name)
      if (e.isDirectory() || (e.isSymbolicLink && e.isSymbolicLink())) {
        // Verificar si la carpeta se puede abrir/leer (para detectar junctions como Cookies/Mis documentos)
        try {
          const d = await fs.promises.opendir(fullPath)
          await d.close()
          return { name: e.name, kind: 'directory' }
        } catch (err) {
          // Si es un junction point protegido de Windows (ej: Cookies, Menú Inicio, Plantillas), ignorarlo
          if (e.isSymbolicLink && e.isSymbolicLink()) return null
          // Si es un directorio normal sin permisos, mostrarlo bloqueado
          if (err.code === 'EPERM' || err.code === 'EACCES') {
            return { name: e.name, kind: 'directory', noAccess: true }
          }
          return null
        }
      }
      let size = 0
      try { const st = await fs.promises.stat(fullPath); size = st.size } catch {}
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

  return { nodes, total, page, pages }
}

// ─── IPC Handlers — Carpeta Compartida (File Server Automático) ───────────────
function setupFolderIPC() {
  // El Jefe elige UNA CARPETA o la RAÍZ DE UN DISCO — el diálogo no restringe nada
  registerRoleMainFrameHandler(ipcMain, localSessions, 'folder:pickAndServe', ['jefe'], async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Selecciona carpeta o disco a compartir',
      properties: ['openDirectory'],
    })
    if (result.canceled || !result.filePaths[0]) return { ok: false }
    activeFolderPath = result.filePaths[0]
    chat.setActiveFolderPath(activeFolderPath)
    p2p.setActiveFolderPath(activeFolderPath)
    bridge.setActiveFolderPath(activeFolderPath)
    // Nombre amigable: si es raíz de disco (ej. D:\) usar la letra del disco
    const folderName = path.basename(activeFolderPath) || activeFolderPath.replace(/\\/g, '').replace(/\//g, '') || 'Disco'
    return { ok: true, folderName, folderPath: activeFolderPath }
  })

  // Leer la carpeta activa — soporta paginación para discos con miles de archivos
  registerRoleMainFrameHandler(ipcMain, localSessions, 'folder:getActive', ['jefe'], async (_event, page = 0) => {
    if (!activeFolderPath) return null
    const result = await readDirRobust(activeFolderPath, page)
    const folderName = path.basename(activeFolderPath) || activeFolderPath.replace(/\\/g, '').replace(/\//g, '') || 'Disco'
    return { folderName, folderPath: activeFolderPath, ...result }
  })

  // ─── Leer subcarpeta por ruta relativa — soporta paginación también
  registerRoleMainFrameHandler(ipcMain, localSessions, 'folder:getSubdir', ['jefe'], async (_event, subPath, page = 0) => {
    if (!activeFolderPath) return null
    let parts = (subPath || '').split(/[\/\\]/).filter(Boolean)
    const rootBase = path.basename(activeFolderPath).toLowerCase()
    if (parts.length > 0 && parts[0].toLowerCase() === rootBase) {
      parts.shift()
    }
    const targetPath = parts.length ? path.join(activeFolderPath, ...parts) : activeFolderPath
    // Seguridad anti path-traversal case-insensitive
    if (!isPathInside(activeFolderPath, targetPath)) {
      return { nodes: [], total: 0, page, pages: 0, error: 'Acceso denegado.' }
    }
    const result = await readDirRobust(targetPath, page)
    return result
  })

  // ─── Abrir archivo local con el programa predeterminado de Windows (Jefe) ───
  registerRoleMainFrameHandler(ipcMain, localSessions, 'folder:openFile', ['jefe'], async (_event, subPath, fileName) => {
    if (!activeFolderPath) return { ok: false, error: 'No hay carpeta compartida vinculada.' }
    let parts = (subPath || '').split(/[\/\\]/).filter(Boolean)
    const rootBase = path.basename(activeFolderPath).toLowerCase()
    if (parts.length > 0 && parts[0].toLowerCase() === rootBase) {
      parts.shift()
    }
    const targetPath = parts.length ? path.join(activeFolderPath, ...parts, fileName) : path.join(activeFolderPath, fileName)
    if (!isPathInside(activeFolderPath, targetPath)) {
      return { ok: false, error: 'Acceso denegado.' }
    }
    try {
      await shell.openPath(targetPath)
      return { ok: true }
    } catch (e) {
      return { ok: false, error: e.message }
    }
  })

  // ─── Obtener Data URL para previsualizar imágenes/PDFs locales (Jefe) ─────────
  registerRoleMainFrameHandler(ipcMain, localSessions, 'folder:getPreviewDataUrl', ['jefe'], async (_event, subPath, fileName) => {
    if (!activeFolderPath) return { ok: false, error: 'No hay carpeta compartida vinculada.' }
    let parts = (subPath || '').split(/[\/\\]/).filter(Boolean)
    const rootBase = path.basename(activeFolderPath).toLowerCase()
    if (parts.length > 0 && parts[0].toLowerCase() === rootBase) {
      parts.shift()
    }
    const targetPath = parts.length ? path.join(activeFolderPath, ...parts, fileName) : path.join(activeFolderPath, fileName)
    if (!isPathInside(activeFolderPath, targetPath)) {
      return { ok: false, error: 'Acceso denegado.' }
    }
    try {
      const stat = await fs.promises.stat(targetPath)
      if (stat.size > 25 * 1024 * 1024) {
        return { ok: false, error: 'Archivo demasiado grande para vista previa en vivo.' }
      }
      const buf = await fs.promises.readFile(targetPath)
      const ext = path.extname(fileName).toLowerCase().replace('.', '')
      let mime = 'application/octet-stream'
      if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) {
        mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`
      } else if (ext === 'pdf') {
        mime = 'application/pdf'
      } else if (['txt', 'csv', 'json', 'xml'].includes(ext)) {
        mime = 'text/plain'
      }
      return { ok: true, dataUrl: `data:${mime};base64,${buf.toString('base64')}` }
    } catch (e) {
      return { ok: false, error: e.message }
    }
  })

  // ─── Leer archivo completo como buffer binario (para transferencia P2P / WebRTC) ──
  registerRoleMainFrameHandler(ipcMain, localSessions, 'folder:readFileBuffer', ['jefe'], async (_event, subPath, fileName) => {
    if (!activeFolderPath) return { ok: false, error: 'No hay carpeta compartida vinculada.' }
    if (typeof fileName !== 'string' || !fileName.trim() || fileName.length > 255 ||
        fileName === '.' || fileName === '..' || path.basename(fileName) !== fileName ||
        fileName.includes('/') || fileName.includes('\\') || fileName.includes('\0')) {
      return { ok: false, error: 'Nombre de archivo inválido.' }
    }
    let parts = (subPath || '').split(/[\/\\]/).filter(Boolean)
    const rootBase = path.basename(activeFolderPath).toLowerCase()
    if (parts.length > 0 && parts[0].toLowerCase() === rootBase) {
      parts.shift()
    }
    const targetPath = parts.length ? path.join(activeFolderPath, ...parts, fileName) : path.join(activeFolderPath, fileName)
    if (!isPathInside(activeFolderPath, targetPath)) {
      return { ok: false, error: 'Acceso denegado.' }
    }
    try {
      const buffer = await fs.promises.readFile(targetPath)
      // Extraer el ArrayBuffer subyacente para transferencia limpia
      const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
      return { ok: true, buffer: arrayBuffer, size: buffer.length }
    } catch (e) {
      return { ok: false, error: e.message }
    }
  })

  // ─── Guardar archivo subido por el empleado en la carpeta activa ──────────────
  registerRoleMainFrameHandler(ipcMain, localSessions, 'folder:saveUploadedFile', ['jefe'], async (_event, subPath, fileName, arrayBuffer) => {
    if (!activeFolderPath) return { ok: false, error: 'No hay carpeta compartida vinculada.' }
    const uploadBytes = arrayBuffer instanceof ArrayBuffer ? arrayBuffer.byteLength :
      (ArrayBuffer.isView(arrayBuffer) ? arrayBuffer.byteLength : -1)
    if (typeof fileName !== 'string' || !fileName.trim() || fileName.length > 255 ||
        fileName === '.' || fileName === '..' || path.basename(fileName) !== fileName ||
        fileName.includes('/') || fileName.includes('\\') || fileName.includes('\0')) {
      return { ok: false, error: 'Nombre de archivo inválido.' }
    }
    if (uploadBytes <= 0 || uploadBytes > 15 * 1024 * 1024) {
      return { ok: false, error: 'El archivo debe pesar entre 1 byte y 15 MB.' }
    }
    let parts = (subPath || '').split(/[\/\\]/).filter(Boolean)
    const rootBase = path.basename(activeFolderPath).toLowerCase()
    if (parts.length > 0 && parts[0].toLowerCase() === rootBase) {
      parts.shift()
    }
    const targetDir = parts.length ? path.join(activeFolderPath, ...parts) : activeFolderPath
    const filePath = path.join(targetDir, fileName)
    if (!isPathInside(activeFolderPath, filePath)) {
      return { ok: false, error: 'Acceso denegado.' }
    }
    try {
      if (!fs.existsSync(targetDir)) await fs.promises.mkdir(targetDir, { recursive: true })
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
      await fs.promises.writeFile(finalPath, Buffer.from(arrayBuffer))
      console.log(`[Main P2P] Archivo guardado con éxito: ${path.basename(finalPath)}`)
      return { ok: true, fileName: path.basename(finalPath), path: finalPath }
    } catch (e) {
      return { ok: false, error: e.message }
    }
  })
}

// ─── Vigía Autónomo de Carpeta Local (Folder Watcher Fiscal) ───────────────────
let vigiaFolderPath = null
let vigiaFsWatcher = null
const vigiaArchivosProcesados = new Set()

function setupWatcherIPC() {
  registerRoleMainFrameHandler(ipcMain, localSessions, 'watcher:selectFolder', ['jefe'], async () => {
    if (!mainWindow) return { ok: false, error: 'No hay ventana activa.' }
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Seleccionar Carpeta para Vigía Fiscal Autónomo',
      properties: ['openDirectory', 'createDirectory']
    })
    if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true }
    return { ok: true, folderPath: res.filePaths[0] }
  })

  registerRoleMainFrameHandler(ipcMain, localSessions, 'watcher:start', ['jefe'], async (_event, folderPath) => {
    try {
      if (!folderPath || !fs.existsSync(folderPath)) {
        return { ok: false, error: 'La carpeta especificada no existe.' }
      }

      if (vigiaFsWatcher) {
        try { vigiaFsWatcher.close() } catch (_) {}
        vigiaFsWatcher = null
      }

      vigiaFolderPath = folderPath

      const procesarArchivo = async (filename) => {
        if (!filename) return
        const ext = path.extname(filename).toLowerCase()
        if (!['.xml', '.pdf', '.png', '.jpg', '.jpeg'].includes(ext)) return

        const fullPath = path.join(vigiaFolderPath, filename)
        try {
          if (!fs.existsSync(fullPath)) return
          const stat = await fs.promises.stat(fullPath)
          if (!stat.isFile() || stat.size === 0) return

          const key = `${filename}_${stat.size}_${Math.floor(stat.mtimeMs / 1000)}`
          if (vigiaArchivosProcesados.has(key)) return
          vigiaArchivosProcesados.add(key)

          // Esperar brevemente para permitir fin de escritura
          await new Promise(r => setTimeout(r, 400))

          let content = ''
          if (ext === '.xml') {
            content = await fs.promises.readFile(fullPath, 'utf8')
          } else {
            const buf = await fs.promises.readFile(fullPath)
            content = buf.toString('base64')
          }

          sendToWindow('watcher:file-detected', {
            fileName: filename,
            content,
            isBinary: ext !== '.xml',
            fullPath
          })
          console.log(`[Vigía Fiscal] Comprobante detectado y procesado: ${filename}`)
        } catch (err) {
          console.warn('[Vigía Fiscal] Error leyendo archivo detectado:', err)
        }
      }

      vigiaFsWatcher = fs.watch(vigiaFolderPath, { recursive: false }, (eventType, filename) => {
        if (filename && (eventType === 'rename' || eventType === 'change')) {
          procesarArchivo(filename)
        }
      })

      // Escaneo de archivos existentes al activar
      const existing = await fs.promises.readdir(vigiaFolderPath)
      for (const file of existing) {
        const ext = path.extname(file).toLowerCase()
        if (['.xml', '.pdf', '.png', '.jpg', '.jpeg'].includes(ext)) {
          procesarArchivo(file)
        }
      }

      console.log(`[Vigía Fiscal] Activo vigilando: ${vigiaFolderPath}`)
      return { ok: true, folderPath: vigiaFolderPath }
    } catch (e) {
      console.error('[Vigía Fiscal] Error al iniciar:', e)
      return { ok: false, error: e.message }
    }
  })

  registerRoleMainFrameHandler(ipcMain, localSessions, 'watcher:stop', ['jefe'], async () => {
    if (vigiaFsWatcher) {
      try { vigiaFsWatcher.close() } catch (_) {}
      vigiaFsWatcher = null
    }
    vigiaFolderPath = null
    return { ok: true }
  })

  registerRoleMainFrameHandler(ipcMain, localSessions, 'watcher:getStatus', ['jefe'], () => {
    return { active: !!vigiaFsWatcher, folderPath: vigiaFolderPath }
  })
}

// ─── Motor de Indexación de Discos Duros ─────────────────────────────────────
// Escanea recursivamente toda una carpeta/disco y guarda los resultados en SQLite
// para permitir búsqueda global instantánea sin necesidad de navegar carpeta por carpeta.

let scanAbortFlag = false

async function scanDirectoryRecursive(dirPath, rootPath, indexStore, scanId, onProgress) {
  if (scanAbortFlag) return
  let entries = []
  try {
    entries = await fs.promises.readdir(dirPath, { withFileTypes: true })
  } catch (error) {
    throw new Error('FILE_INDEX_DIRECTORY_READ_FAILED:' + dirPath + ':' + error.message)
  }

  for (const entry of entries) {
    if (scanAbortFlag) return
    if (entry.name.startsWith('.') || entry.name === '$RECYCLE.BIN' || entry.name === 'System Volume Information') continue
    if (entry.isSymbolicLink()) continue

    const fullPath = path.join(dirPath, entry.name)
    const relativePath = path.relative(rootPath, fullPath).replace(/\\/g, '/')

    if (entry.isDirectory()) {
      onProgress({ type: 'folder', path: relativePath })
      await scanDirectoryRecursive(fullPath, rootPath, indexStore, scanId, onProgress)
    } else {
      let size = 0
      let mtime = 0
      try {
        const st = await fs.promises.lstat(fullPath)
        if (st.isSymbolicLink() || !st.isFile()) continue
        size = st.size
        mtime = st.mtimeMs
      } catch (error) {
        if (error?.code === 'ENOENT') continue
        throw new Error('FILE_INDEX_STAT_FAILED:' + fullPath + ':' + error.message)
      }

      const ext = path.extname(entry.name).slice(1).toLowerCase()
      const lower = entry.name.toLowerCase()
      let smartTag = null
      if (lower.includes('factura')) smartTag = 'factura'
      else if (lower.includes('retencion') || lower.includes('retención')) smartTag = 'retencion'
      else if (lower.includes('comprobante')) smartTag = 'comprobante'

      indexStore.addFile(rootPath, scanId, {
        name: entry.name,
        path: fullPath,
        size,
        extension: ext,
        smartTag,
        modifiedAt: mtime
      })
      onProgress({ type: 'file', path: relativePath, size })
    }
  }
}

let scannerIndexStore = null
let scannerRunning = false
function getScannerIndexStore() {
  const database = db.__dbInstance
  if (!database || database.open !== true) throw new Error('DATABASE_LOCKED')
  if (!scannerIndexStore) scannerIndexStore = createFileIndexStore(database)
  return scannerIndexStore
}

function setupScannerIPC() {
  registerRoleMainFrameHandler(ipcMain, localSessions, 'scanner:start', ['jefe'], async (_event, targetPath) => {
    const requestedPath = targetPath || activeFolderPath
    if (!requestedPath) return { ok: false, error: 'No hay carpeta activa.' }
    if (scannerRunning) return { ok: false, error: 'Ya existe un escaneo en curso.' }

    let rootPath
    try {
      rootPath = await fs.promises.realpath(requestedPath)
      const rootStat = await fs.promises.stat(rootPath)
      if (!rootStat.isDirectory()) return { ok: false, error: 'La ruta seleccionada no es una carpeta.' }
    } catch {
      return { ok: false, error: 'La carpeta seleccionada no existe o no es accesible.' }
    }

    let indexStore
    try { indexStore = getScannerIndexStore() } catch (error) {
      return { ok: false, error: error.message }
    }
    const scanId = require('crypto').randomUUID()
    indexStore.beginScan(rootPath, scanId)
    scanAbortFlag = false
    scannerRunning = true
    let fileCount = 0
    let totalBytes = 0

    const onProgress = ({ type, path: p, size }) => {
      if (type === 'file') {
        fileCount++
        totalBytes += size || 0
      }
      if (fileCount % 100 === 0 || type === 'folder') {
        sendToWindow('scan-progress', { files: fileCount, bytes: totalBytes, currentPath: p, done: false })
      }
    }

    setImmediate(async () => {
      try {
        await scanDirectoryRecursive(rootPath, rootPath, indexStore, scanId, onProgress)
        if (scanAbortFlag) {
          indexStore.abortScan(rootPath, scanId)
          sendToWindow('scan-progress', { files: fileCount, bytes: totalBytes, currentPath: '', done: true, aborted: true })
          return
        }
        indexStore.commitScan(rootPath, scanId)
        sendToWindow('scan-progress', { files: fileCount, bytes: totalBytes, currentPath: '', done: true })
        console.log(`[Scanner] Indexación completa: ${fileCount} archivos (${(totalBytes / 1073741824).toFixed(2)} GB)`)
      } catch (error) {
        try { indexStore.abortScan(rootPath, scanId) } catch {}
        console.error('[Scanner] Error durante escaneo:', error.message)
        sendToWindow('scan-progress', { files: fileCount, bytes: totalBytes, done: true, error: error.message })
      } finally {
        scannerRunning = false
        scanAbortFlag = false
      }
    })

    return { ok: true, scanId }
  })

  // Detener escaneo
  registerRoleMainFrameHandler(ipcMain, localSessions, 'scanner:stop', ['jefe'], () => {
    scanAbortFlag = true
    return { ok: true }
  })

  // Buscar en el índice (búsqueda global instantánea)
  registerRoleMainFrameHandler(ipcMain, localSessions, 'scanner:search', ['jefe'], (_event, query) => {
    if (typeof query !== 'string' || query.trim().length < 2) return []
    try {
      return getScannerIndexStore().search(query.trim(), 200)
    } catch (error) {
      console.error('[Scanner] Error buscando en índice:', error.message)
      return []
    }
  })

  // Obtener estadísticas del índice
  registerRoleMainFrameHandler(ipcMain, localSessions, 'scanner:getStats', ['jefe'], () => {
    try {
      return getScannerIndexStore().getStats()
    } catch {
      return { total: 0, totalBytes: 0 }
    }
  })
}

// ─── Autenticación Externa (Servidor Loopback en localhost para Google OAuth) ─
let activeOAuthServer = null

function getOAuthHtmlPage() {
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Tecont — Acceso Seguro con Google</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    * { box-sizing: border-box; }
    body {
      background: #0a0c10;
      color: #f8fafc;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      margin: 0;
      padding: 20px;
    }
    .card {
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 20px;
      padding: 40px 32px;
      text-align: center;
      max-width: 440px;
      width: 100%;
      box-shadow: 0 20px 50px rgba(0,0,0,0.6);
    }
    .badge {
      font-size: 10.5px;
      color: #00e5ff;
      letter-spacing: 0.3em;
      text-transform: uppercase;
      font-weight: 700;
      margin-bottom: 8px;
    }
    h1 {
      font-size: 28px;
      font-weight: 900;
      background: linear-gradient(90deg, #00e5ff, #a855f7);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      margin: 0 0 12px;
    }
    p {
      color: #94a3b8;
      font-size: 14px;
      line-height: 1.5;
      margin: 0 0 24px;
    }
    .btn-google {
      background: #ffffff;
      color: #1e293b;
      border: 1px solid rgba(255,255,255,0.2);
      border-radius: 12px;
      padding: 13px 20px;
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 12px;
      width: 100%;
      box-shadow: 0 4px 14px rgba(0,0,0,0.3);
      transition: all 0.2s;
    }
    .btn-google:hover {
      background: #f1f5f9;
      transform: translateY(-1px);
    }
    .spinner {
      border: 3px solid rgba(255,255,255,0.1);
      border-top: 3px solid #00e5ff;
      border-radius: 50%;
      width: 32px;
      height: 32px;
      animation: spin 0.8s linear infinite;
      margin: 20px auto;
    }
    @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
    .success-box {
      background: rgba(16, 185, 129, 0.1);
      border: 1px solid rgba(16, 185, 129, 0.3);
      color: #34d399;
      border-radius: 12px;
      padding: 18px;
      font-weight: 600;
      font-size: 14.5px;
      margin-top: 16px;
      line-height: 1.6;
    }
    .error-box {
      background: rgba(239, 68, 68, 0.1);
      border: 1px solid rgba(239, 68, 68, 0.3);
      color: #f87171;
      border-radius: 12px;
      padding: 14px;
      font-size: 13px;
      margin-top: 16px;
    }
  </style>
  <script src="https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js"></script>
  <script src="https://www.gstatic.com/firebasejs/10.12.0/firebase-auth-compat.js"></script>
</head>
<body>
  <div class="card">
    <div class="badge">Tecont Desktop</div>
    <h1>Acceso con Google</h1>
    <p id="desc">Autoriza tu cuenta en este navegador para iniciar sesión automáticamente en tu aplicación de escritorio.</p>
    
    <div id="loader" class="spinner"></div>

    <div id="btn-wrap" style="display: none;">
      <button class="btn-google" onclick="iniciarLogin()">
        <svg width="18" height="18" viewBox="0 0 24 24">
          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
        </svg>
        <span>Elegir cuenta de Google</span>
      </button>
    </div>

    <div id="msg"></div>
  </div>

  <script>
    const firebaseConfig = {
      apiKey: "AIzaSyD7rr4OQ_QK0UDG2HQryqm0Lk_0ASfs05I",
      authDomain: "makipartner.firebaseapp.com",
      projectId: "makipartner",
      storageBucket: "makipartner.firebasestorage.app",
      messagingSenderId: "33569784360",
      appId: "1:33569784360:web:f5bb87a2363ad7b2606b1d"
    };
    firebase.initializeApp(firebaseConfig);
    const auth = firebase.auth();
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    provider.addScope('https://www.googleapis.com/auth/calendar.events');
    provider.addScope('https://www.googleapis.com/auth/gmail.send');

    const loader = document.getElementById('loader');
    const btnWrap = document.getElementById('btn-wrap');
    const msg = document.getElementById('msg');
    const desc = document.getElementById('desc');

    let savedUser = null;
    let savedCredential = null;

    function mostrarError(texto, permitirReintento) {
      loader.style.display = 'none';
      btnWrap.style.display = 'block';
      desc.innerText = 'Presiona el botón para elegir tu cuenta:';
      let html = '<div class="error-box">' + texto + '</div>';
      if (permitirReintento && (savedCredential || savedUser)) {
        html += '<button type="button" class="btn-google" style="margin-top: 14px; background: #2563eb; color: #ffffff; justify-content: center; font-weight: 700; border: none; cursor: pointer;" onclick="reintentarEnvio()">🔄 Reintentar conexión con Tecont Desktop</button>';
      }
      msg.innerHTML = html;
    }

    async function reintentarEnvio() {
      if (savedUser || savedCredential) {
        await enviarToken(savedUser, savedCredential);
      } else {
        await iniciarLogin();
      }
    }

    async function enviarToken(user, credential) {
      savedUser = user;
      savedCredential = credential;
      loader.style.display = 'block';
      btnWrap.style.display = 'none';
      msg.innerHTML = '';
      desc.innerText = 'Conectando con Tecont Desktop...';

      try {
        const googleIdToken = credential ? credential.idToken : null;
        const accessToken = credential ? credential.accessToken : null;

        let tokenFinal = googleIdToken;
        if (!tokenFinal && user && typeof user.getIdToken === 'function') {
          tokenFinal = await user.getIdToken();
        }

        if (!tokenFinal) {
          throw new Error('No se pudo obtener el token de autorización de Google. Por favor intenta de nuevo.');
        }

        const payload = JSON.stringify({ 
          idToken: googleIdToken || tokenFinal, 
          accessToken: accessToken || '' 
        });

        // Intentar envío con reintentos automáticos a través de localhost y 127.0.0.1
        let exito = false;
        let errorCapturado = null;
        const port = window.location.port || '80';
        const posiblesUrls = [
          '/token',
          'http://127.0.0.1:' + port + '/token',
          'http://localhost:' + port + '/token'
        ];

        for (let intento = 1; intento <= 5 && !exito; intento++) {
          for (const url of posiblesUrls) {
            try {
              const postResp = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: payload
              });
              if (postResp.ok) {
                exito = true;
                break;
              }
            } catch (fetchErr) {
              errorCapturado = fetchErr;
            }
          }
          if (!exito && intento < 5) {
            await new Promise(r => setTimeout(r, 1000));
          }
        }

        if (!exito) {
          throw new Error('No se pudo comunicar con Tecont Desktop. Verifica que la aplicación continúe abierta y pulsa el botón de reintentar abajo.');
        }

        loader.style.display = 'none';
        desc.style.display = 'none';
        btnWrap.style.display = 'none';
        msg.innerHTML = '<div class="success-box">✨ ¡Inicio de sesión exitoso!<br><br>Tu aplicación Tecont se ha conectado. Ya puedes cerrar esta pestaña.</div>';
        setTimeout(() => { try { window.close(); } catch(_) {} }, 3000);
      } catch(e) {
        mostrarError(e.message || e.toString(), true);
      }
    }

    // ⚠️ CLAVE: signInWithPopup SOLO se llama desde onclick directo del botón.
    // Si se llama desde setTimeout/DOMContentLoaded el navegador lo bloquea.
    async function iniciarLogin() {
      loader.style.display = 'block';
      btnWrap.style.display = 'none';
      msg.innerHTML = '';
      desc.innerText = 'Selecciona tu cuenta de Google en la ventana emergente...';

      try {
        const res = await auth.signInWithPopup(provider);
        await enviarToken(res.user, res.credential);
      } catch (e) {
        if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') {
          loader.style.display = 'none';
          btnWrap.style.display = 'block';
          desc.innerText = 'Presiona el botón para elegir tu cuenta:';
        } else {
          mostrarError(e.message || e.toString(), false);
        }
      }
    }

    // Mostrar botón de inmediato — NO auto-lanzar popup
    window.addEventListener('DOMContentLoaded', () => {
      loader.style.display = 'none';
      btnWrap.style.display = 'block';
      desc.innerText = 'Presiona el botón para elegir tu cuenta:';
    });
  </script>
</body>
</html>`
}

let activeOAuthReject = null

function setupAuthIPC() {
  ipcMain.handle('auth:loginWithGoogleExternal', () => {
    return new Promise((resolve, reject) => {
      if (activeOAuthServer) {
        try { 
          if (activeOAuthReject) activeOAuthReject(new Error('NUEVO_INTENTO'))
          activeOAuthServer.close() 
        } catch (_) {}
        activeOAuthServer = null
        activeOAuthReject = null
      }

      activeOAuthReject = reject
      let timeoutHandle = null

      const server = http.createServer((req, res) => {
        const reqUrl = req.url || '/'

        // Cabeceras CORS universales
        res.setHeader('Access-Control-Allow-Origin', '*')
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')

        if (req.method === 'OPTIONS') {
          res.writeHead(204)
          res.end()
          return
        }

        if (req.method === 'GET' && reqUrl === '/favicon.ico') {
          res.writeHead(204)
          res.end()
          return
        }

        if (req.method === 'GET' && (reqUrl === '/' || reqUrl.startsWith('/?'))) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
          res.end(getOAuthHtmlPage())
          return
        }

        if (req.method === 'POST' && (reqUrl === '/token' || reqUrl.startsWith('/token'))) {
          let body = ''
          req.on('data', chunk => { body += chunk })
          req.on('end', () => {
            try {
              const data = JSON.parse(body)
              res.writeHead(200, { 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ ok: true }))

              if (timeoutHandle) clearTimeout(timeoutHandle)
              activeOAuthReject = null
              setTimeout(() => {
                try { server.close() } catch (_) {}
                if (activeOAuthServer === server) activeOAuthServer = null
              }, 1500)

              if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.show()
                mainWindow.focus()
              }

              resolve(data)
            } catch (err) {
              res.writeHead(400, { 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ error: err.message }))
            }
          })
          return
        }

        res.writeHead(404, { 'Content-Type': 'text/plain' })
        res.end('Not Found')
      })

      // 5 minutos de tiempo de espera para dar margen suficiente a 2FA y selección de cuentas
      timeoutHandle = setTimeout(() => {
        try { server.close() } catch (_) {}
        if (activeOAuthServer === server) activeOAuthServer = null
        activeOAuthReject = null
        reject(new Error('Tiempo de espera agotado al conectar con Google (5 minutos). Intenta de nuevo.'))
      }, 300000)

      // Escuchar sin fijar host para soporte dual-stack IPv4 (127.0.0.1) e IPv6 (::1)
      server.listen(0, () => {
        activeOAuthServer = server
        const port = server.address().port
        console.log(`[Auth] Servidor OAuth listo en http://localhost:${port}`)
        shell.openExternal(`http://localhost:${port}`)
      })

      server.on('error', (err) => {
        if (timeoutHandle) clearTimeout(timeoutHandle)
        if (activeOAuthServer === server) activeOAuthServer = null
        activeOAuthReject = null
        reject(err)
      })
    })
  })
}


// ─── Resolver ruta del icono de la aplicación (Dev y Producción Empaquetado) ────
function resolveAppIconPath(preferIco = true) {
  const candidates = [
    // 1. Packaged dist folder
    path.join(__dirname, '..', 'dist', preferIco ? 'icon.ico' : 'icon.png'),
    path.join(__dirname, '..', 'dist', preferIco ? 'icon.png' : 'icon.ico'),
    // 2. Dev / public folder
    path.join(__dirname, '..', 'public', preferIco ? 'icon.ico' : 'icon.png'),
    path.join(__dirname, '..', 'public', preferIco ? 'icon.png' : 'icon.ico'),
    // 3. Current working directory / root
    path.join(process.cwd(), 'public', preferIco ? 'icon.ico' : 'icon.png'),
    path.join(process.cwd(), 'dist', preferIco ? 'icon.ico' : 'icon.png'),
    path.join(process.cwd(), preferIco ? 'icon.ico' : 'icon.png'),
    // 4. app.getAppPath()
    path.join(app.getAppPath(), 'dist', preferIco ? 'icon.ico' : 'icon.png'),
    path.join(app.getAppPath(), 'public', preferIco ? 'icon.ico' : 'icon.png'),
    // 5. process.resourcesPath (instalador / app empaquetada)
    path.join(process.resourcesPath, 'dist', preferIco ? 'icon.ico' : 'icon.png'),
    path.join(process.resourcesPath, 'public', preferIco ? 'icon.ico' : 'icon.png'),
    path.join(process.resourcesPath, preferIco ? 'icon.ico' : 'icon.png'),
  ]

  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return c
    }
  }
  return null
}

// Icono fallback de Tecont 16x16 / 32x32 nítido con "T" azul/cyan para que NUNCA sea invisible
function createFallbackTrayIcon() {
  const size = 16
  const buf = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4
      if (x === 0 || y === 0 || x === size - 1 || y === size - 1) {
        buf[idx] = 0; buf[idx + 1] = 0; buf[idx + 2] = 0; buf[idx + 3] = 0
        continue
      }
      const isTopBar = (y >= 3 && y <= 4 && x >= 3 && x <= 12)
      const isStem = (y >= 5 && y <= 12 && x >= 7 && x <= 8)
      if (isTopBar || isStem) {
        buf[idx] = 255; buf[idx + 1] = 255; buf[idx + 2] = 255; buf[idx + 3] = 255
      } else {
        buf[idx] = 0; buf[idx + 1] = 170; buf[idx + 2] = 255; buf[idx + 3] = 255
      }
    }
  }
  return nativeImage.createFromBuffer(buf, { width: size, height: size })
}

// ─── Crear la ventana principal ───────────────────────────────────────────────
function createWindow() {
  const winIconPath = resolveAppIconPath(false) || resolveAppIconPath(true)
  let winIcon = null
  try {
    if (winIconPath) winIcon = nativeImage.createFromPath(winIconPath)
  } catch (_) {}

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#0f111a',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#0a0c10',
      symbolColor: '#00e5ff',
      height: 40
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
    show: false,
    icon: (winIcon && !winIcon.isEmpty()) ? winIcon : (winIconPath || undefined),
  })

  // Manejar descargas nativas hacia la carpeta Descargas de Windows
  mainWindow.webContents.session.on('will-download', (event, item) => {
    const downloadsDir = app.getPath('downloads')
    const fileName = item.getFilename()
    let finalPath = path.join(downloadsDir, fileName)
    let counter = 1
    const ext = path.extname(fileName)
    const base = path.basename(fileName, ext)
    while (fs.existsSync(finalPath)) {
      finalPath = path.join(downloadsDir, `${base} (${counter})${ext}`)
      counter++
    }
    item.setSavePath(finalPath)
    item.once('done', (_e, state) => {
      if (state === 'completed') {
        try { shell.showItemInFolder(finalPath) } catch {}
      }
    })
  })

  // Soporte para popups de autenticación (Google OAuth y Firebase)
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const isAuthUrl = !url ||
      url === 'about:blank' ||
      url.startsWith('about:') ||
      url.startsWith('https://accounts.google.com') ||
      url.includes('firebaseapp.com') ||
      url.includes('google.com')

    if (isAuthUrl) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          autoHideMenuBar: true,
          modal: false,
          alwaysOnTop: true,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
          }
        }
      }
    }
    // Abrir links externos en el navegador del sistema
    shell.openExternal(url)
    return { action: 'deny' }
  })

  // Asegurar que las ventanas de autenticación tengan un User-Agent limpio de Chrome
  // para evitar el bloqueo 'disallowed_useragent' de Google OAuth
  mainWindow.webContents.on('did-create-window', (childWindow) => {
    childWindow.webContents.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
    )
    // Tras 1 segundo desactivar alwaysOnTop para que no moleste
    setTimeout(() => {
      try {
        if (!childWindow.isDestroyed()) childWindow.setAlwaysOnTop(false)
      } catch (_) {}
    }, 1500)
  })

  if (isDev) {
    // En desarrollo: usar servidor Vite
    mainWindow.loadURL('http://localhost:5173')
  } else {
    // En producción: usar protocolo custom para evitar problemas de CORS y ESM en file://
    mainWindow.loadURL('maki://app/index.html')
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show()
    mainWindow.focus()
    if (isDev) mainWindow.webContents.openDevTools()
  })
  
  // LOG TODO EN TERMINAL PARA DEBUGGEAR
  mainWindow.webContents.on('console-message', (event, level, message, line, sourceId) => {
    console.log(`[Renderer] ${message} (line ${line})`)
  })

  // Fallback: si ready-to-show no dispara en 5s, mostrar de todas formas
  setTimeout(() => {
    if (mainWindow && !mainWindow.isVisible()) {
      mainWindow.show()
      mainWindow.focus()
    }
  }, 5000)

  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
    console.error('[Window] Error cargando página:', errorCode, errorDescription)
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

// ─── Bandeja del sistema (System Tray) ───────────────────────────────────────
function createTray() {
  const iconPath = resolveAppIconPath(true) || resolveAppIconPath(false)
  let trayIcon = null

  if (iconPath) {
    try {
      trayIcon = nativeImage.createFromPath(iconPath)
      if (trayIcon.isEmpty()) {
        console.warn('[Tray] Icon cargado desde', iconPath, 'está vacío. Probando fallback PNG...')
        const pngPath = resolveAppIconPath(false)
        if (pngPath) trayIcon = nativeImage.createFromPath(pngPath)
      }
      if (!trayIcon.isEmpty()) {
        if (process.platform === 'win32') {
          if (iconPath.endsWith('.png')) {
            trayIcon = trayIcon.resize({ width: 16, height: 16 })
          }
        } else {
          trayIcon = trayIcon.resize({ width: 16, height: 16 })
        }
      }
    } catch (e) {
      console.warn('[Tray] Error cargando icono desde ruta:', e.message)
      trayIcon = null
    }
  }

  // Si no se encontró ningún archivo o sigue vacío, usar el icono de contingencia garantizado
  if (!trayIcon || trayIcon.isEmpty()) {
    console.log('[Tray] Generando icono Tecont nítido en memoria (16x16) para la bandeja...')
    trayIcon = createFallbackTrayIcon()
  }

  try {
    tray = new Tray(trayIcon)
  } catch (e) {
    console.error('[Tray] No se pudo crear la bandeja del sistema:', e.message)
    return
  }

  const buildMenu = () => Menu.buildFromTemplate([
    {
      label: 'Abrir Tecont',
      click: () => {
        if (mainWindow) {
          mainWindow.show()
          mainWindow.focus()
          if (mainWindow.isMinimized()) mainWindow.restore()
        }
      }
    },
    { type: 'separator' },
    { label: '✅ Tecont — Pro Vitalicio', enabled: false },
    { label: 'Tu contabilidad, tu mejor defensa', enabled: false },
    { type: 'separator' },
    {
      label: 'Cerrar Tecont',
      click: () => {
        app.isQuiting = true
        app.quit()
      }
    },
  ])

  tray.setToolTip('Tecont — Tu contabilidad, tu mejor defensa')
  tray.setContextMenu(buildMenu())
  tray.on('double-click', () => {
    if (mainWindow) {
      mainWindow.show()
      mainWindow.focus()
      if (mainWindow.isMinimized()) mainWindow.restore()
    }
  })
  tray.on('click', () => {
    if (mainWindow) {
      mainWindow.show()
      mainWindow.focus()
      if (mainWindow.isMinimized()) mainWindow.restore()
    }
  })
  console.log('[Tray] Bandeja del sistema creada correctamente')
}

// ─── Ciclo de vida ────────────────────────────────────────────────────────────
app.whenReady().then(() => {
  // Configurar protocolo custom para evitar problemas de ESM en Chromium
  protocol.handle('maki', (request) => {
    try {
      const requestUrl = new URL(request.url)
      if (requestUrl.protocol !== 'maki:' || requestUrl.hostname !== 'app') {
        return new Response('Origen local no permitido.', { status: 403 })
      }

      // Decodificar la ruta una sola vez y rechazar separadores alternativos.
      const decodedPath = decodeURIComponent(requestUrl.pathname || '/')
      if (decodedPath.includes('\\') || decodedPath.includes('\0')) {
        return new Response('Ruta local inválida.', { status: 400 })
      }

      const distRoot = path.resolve(__dirname, '..', 'dist')
      const relativePath = decodedPath.replace(/^\/+/, '') || 'index.html'
      const targetPath = path.resolve(distRoot, relativePath)
      const relativeTarget = path.relative(distRoot, targetPath)
      if (path.isAbsolute(relativeTarget) || relativeTarget === '..' || relativeTarget.startsWith('..' + path.sep)) {
        return new Response('Acceso fuera de los recursos de la aplicación.', { status: 403 })
      }

      // Usar pathToFileURL para manejar barras invertidas de Windows correctamente.
      return net.fetch(pathToFileURL(targetPath).href)
    } catch (error) {
      console.error('[Protocol] Solicitud de recurso local inválida:', error)
      return new Response('No se pudo resolver el recurso local.', { status: 400 })
    }
  })

  // Guardamos la referencia de app para que el handler IPC pueda usarla.
  global._makiApp = app

  // La base cifrada solo se abre tras el desbloqueo explícito (db:unlock).
  // No inicializar SQLite aquí: abrirla sin contraseña puede dejar una conexión
  // en estado incorrecto antes de validar la clave del usuario.

  // Registrar handlers IPC
  setupDatabaseIPC()
  setupChatIPC()
  setupP2PIPC()
  setupFolderIPC()
  setupWatcherIPC()
  setupScannerIPC()
  setupAuthIPC()

  // ─── Shell: Abrir URLs externas en el navegador del sistema ────────────────
  registerMainFrameHandler(ipcMain, 'shell:openExternal', (_event, url) => {
    if (!isAllowedExternalUrl(url)) return { ok: false, error: 'URL no permitida' }
    shell.openExternal(url)
    return { ok: true }
  })

  // ─── Exportar / Imprimir ventana actual a PDF ───────────────────────────────
  registerAuthenticatedMainFrameHandler(ipcMain, localSessions, 'window:printToPDF', async () => {
    try {
      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
        title: 'Exportar Estados Financieros',
        defaultPath: `EstadosFinancieros_${new Date().toISOString().split('T')[0]}.pdf`,
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      })
      if (canceled || !filePath) return { ok: false, reason: 'cancelado' }
      const pdfData = await mainWindow.webContents.printToPDF({
        printBackground: true,
        pageSize: 'A4',
        landscape: false,
      })
      fs.writeFileSync(filePath, pdfData)
      shell.openPath(filePath)
      return { ok: true, path: filePath }
    } catch (e) {
      console.error('[PDF] Error exportando PDF:', e.message)
      return { ok: false, reason: e.message }
    }
  })

  // Sistema
  registerRoleMainFrameHandler(ipcMain, localSessions, 'set-login-item', ['jefe'], (_, startOnLogin) => {
    app.setLoginItemSettings({ openAtLogin: startOnLogin, path: app.getPath('exe') })
  })
  ipcMain.handle('get-version', () => app.getVersion())
  ipcMain.handle('system:getMachineId', () => {
    try { return machineIdSync() } 
    catch(e) { return 'unknown-machine-id-' + Math.random().toString(36).substr(2,9) }
  })
  registerMainFrameHandler(ipcMain, 'system:saveDownloadedFile', async (_event, payload = {}) => {
    try {
      const { base64, buffer } = payload && typeof payload === 'object' ? payload : {}
      const safeFileName = sanitizeDownloadFileName(payload?.fileName)
      const downloadsDir = app.getPath('downloads')
      let data
      if (buffer) {
        if (Buffer.isBuffer(buffer)) {
          data = buffer
        } else if (buffer.buffer instanceof ArrayBuffer) {
          data = Buffer.from(buffer.buffer, buffer.byteOffset, buffer.byteLength)
        } else {
          data = Buffer.from(buffer)
        }
      } else {
        data = Buffer.from(base64, 'base64')
      }
      const finalPath = saveDownloadedFile(downloadsDir, safeFileName, data)
      try { shell.showItemInFolder(finalPath) } catch {}
      return { ok: true, path: finalPath }
    } catch (err) {
      console.error('[Main] Error guardando archivo descargado:', err)
      return { ok: false, error: err.message }
    }
  })

  // ─── Verificación de anclaje de licencia al hardware ─────────────────────────
  // Tecont: Versión libre y eterna (100% desbloqueada sin llaves ni cobros)
  ipcMain.handle('license:verifyMachineBinding', async () => {
    try {
      db.setConfig('license_status', 'active')
      db.setConfig('license_plan', 'Pro (Ilimitado)')
    } catch (_) {}
    return { valid: true, reason: 'unlocked_lifetime' }
  })


  createWindow()
  createTray()
  setupAutoUpdater()

  // ─── Inicio automático con Windows ──────────────────────────────────────────
  // Activar automáticamente en la primera ejecución (instalación limpia)
  if (!app.isPackaged) {
    // En desarrollo no activar inicio automático
    console.log('[AutoStart] Modo desarrollo — inicio automático omitido')
  } else {
    const loginSettings = app.getLoginItemSettings()
    if (!loginSettings.openAtLogin) {
      app.setLoginItemSettings({
        openAtLogin: true,
        openAsHidden: false,
        path: app.getPath('exe')
      })
      console.log('[AutoStart] Inicio automático con Windows activado')
    }
  }

  // ─── Protección de energía no invasiva ──────────────────────────────────────
  // Solo evita la suspensión mientras la aplicación está abierta; no cambia
  // la configuración global de energía, hibernación o tapa de Windows.
  startPowerBlocker()
  disableHibernationIPC()

  // ─── Monitorear eventos de energía del sistema ───────────────────────────────
  powerMonitor.on('suspend', () => {
    console.log('[Power] Sistema entrando en suspensión. El servidor P2P intenta mantenerse activo.')
    sendToWindow('power:suspend')
  })

  powerMonitor.on('resume', () => {
    console.log('[Power] Sistema reanudado.')
    // Re-activar el bloqueador por si acaso
    startPowerBlocker()
    sendToWindow('power:resume')
  })

  // IPC para que el renderer pueda consultar/controlar el bloqueador
  registerRoleMainFrameHandler(ipcMain, localSessions, 'power:startBlocker', ['jefe'], () => { startPowerBlocker(); return true })
  registerRoleMainFrameHandler(ipcMain, localSessions, 'power:stopBlocker', ['jefe'], () => { stopPowerBlocker(); return true })
  registerRoleMainFrameHandler(ipcMain, localSessions, 'power:isBlocking', ['jefe'], () => powerBlockerId !== -1 && powerSaveBlocker.isStarted(powerBlockerId))

  // ─── Auto-Backup Silencioso ──────────────────────────────────────────────────
  const runAutoBackup = () => {
    try {
      const docsPath = app.getPath('documents')
      const backupDir = path.join(docsPath, 'MakiPartner_AutoBackups')
      if (!fs.existsSync(backupDir)) {
        fs.mkdirSync(backupDir, { recursive: true })
      }
      const dbPath = path.join(app.getPath('userData'), 'makipartner.db')
      if (fs.existsSync(dbPath)) {
        const fecha = new Date().toISOString().split('T')[0]
        const backupPath = path.join(backupDir, `MakiPartner_AutoBackup_${fecha}.sqlite`)
        // Solo copiar el archivo principal si el WAL quedó completamente checkpointed.
        // Si SQLite informa busy, páginas pendientes o un error, se cancela el respaldo:
        // copiar únicamente makipartner.db podría omitir transacciones confirmadas.
        const activeDatabase = require('./database.cjs').__dbInstance
        assertWalCheckpointComplete(activeDatabase)
        fs.copyFileSync(dbPath, backupPath)
        console.log('[Backup] Auto-Backup guardado en:', backupPath)
      }
    } catch (e) {
      console.error('[Backup] Error en Auto-Backup:', e)
    }
  }

  // Hacer backup cada 12 horas si la app queda abierta
  setInterval(runAutoBackup, 12 * 60 * 60 * 1000)

  // Exponerlo internamente
  app.runAutoBackup = runAutoBackup

  // ─── ORGANIZADOR MÁGICO: IPC de Sistema de Archivos ──────────────────────────
  // Permite al renderer: seleccionar carpeta, escanear archivos, leerlos y moverlos.

  // 1. Seleccionar y registrar la raíz autorizada del Organizador.
  registerRoleMainFrameHandler(ipcMain, localSessions, 'organizer:selectRootFolder', ['jefe'], async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Selecciona la Carpeta Raíz del Contador',
      properties: ['openDirectory'],
      buttonLabel: 'Vincular Carpeta'
    })
    if (result.canceled || result.filePaths.length === 0) return null
    try {
      activeOrganizerRoot = fs.realpathSync(result.filePaths[0])
      return activeOrganizerRoot
    } catch (e) {
      activeOrganizerRoot = null
      console.error('[Organizer] No se pudo validar la raíz:', e)
      return null
    }
  })

  // 2. Escaneo de solo lectura, limitado a la raíz elegida y sin seguir symlinks.
  registerRoleMainFrameHandler(ipcMain, localSessions, 'organizer:scanDirectory', ['jefe'], async (_e, rootPath) => {
    const found = []
    const MAX_FILES = 5000
    try {
      const requestedRoot = organizerAssertInside(rootPath)
      const authorizedRoot = fs.realpathSync(activeOrganizerRoot)
      if (requestedRoot !== authorizedRoot) throw new Error('La carpeta solicitada no coincide con la raíz autorizada.')
      const recurse = (dir, depth) => {
        if (found.length >= MAX_FILES || depth > 10) return
        let entries
        try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
        for (const entry of entries) {
          if (found.length >= MAX_FILES) break
          const fullPath = path.join(dir, entry.name)
          if (entry.isSymbolicLink()) continue
          if (entry.isDirectory()) {
            if (['.git', 'node_modules', '__MACOSX', '$RECYCLE.BIN'].includes(entry.name)) continue
            recurse(fullPath, depth + 1)
          } else if (entry.isFile()) {
            const ext = path.extname(entry.name).toLowerCase()
            if (['.xml', '.pdf', '.xlsx', '.xls', '.csv'].includes(ext)) {
              found.push({ name: entry.name, fullPath, ext, size: entry.size || 0, relativePath: path.relative(authorizedRoot, fullPath) })
            }
          }
        }
      }
      recurse(authorizedRoot, 0)
      return found
    } catch (e) {
      console.warn('[Organizer] Escaneo bloqueado:', e.message)
      return []
    }
  })

  // 3. Lecturas solo de archivos existentes dentro de la raíz autorizada.
  registerRoleMainFrameHandler(ipcMain, localSessions, 'organizer:readFileText', ['jefe'], async (_e, filePath) => {
    try {
      const safePath = organizerAssertInside(filePath)
      if (!fs.statSync(safePath).isFile()) return null
      return fs.readFileSync(safePath, 'utf-8')
    } catch (e) {
      console.warn('[Organizer] Lectura de texto bloqueada:', e.message)
      return null
    }
  })

  registerRoleMainFrameHandler(ipcMain, localSessions, 'organizer:readFileBuffer', ['jefe'], async (_e, filePath) => {
    try {
      const safePath = organizerAssertInside(filePath)
      if (!fs.statSync(safePath).isFile()) return null
      const buf = fs.readFileSync(safePath)
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
    } catch (e) {
      console.warn('[Organizer] Lectura binaria bloqueada:', e.message)
      return null
    }
  })

  // 4. Guardar buffer únicamente en una carpeta existente dentro de la raíz.
  registerRoleMainFrameHandler(ipcMain, localSessions, 'organizer:writeFileBuffer', ['jefe'], async (_e, filePath, buffer) => {
    try {
      if (!Buffer.isBuffer(buffer) && !(buffer instanceof ArrayBuffer) && !ArrayBuffer.isView(buffer)) {
        return { ok: false, error: 'Contenido binario inválido.' }
      }
      if (typeof filePath !== 'string' || !filePath.trim()) return { ok: false, error: 'Ruta inválida.' }
      const requested = path.resolve(filePath)
      const safeParent = organizerAssertInside(path.dirname(requested))
      const safePath = path.join(safeParent, path.basename(requested))
      if (!organizerPathInside(fs.realpathSync(activeOrganizerRoot), safePath)) {
        return { ok: false, error: 'Acceso denegado fuera de la carpeta raíz.' }
      }
      // Crear de forma exclusiva: 'wx' evita seguir un symlink o sobrescribir
      // un archivo que aparezca entre la validación de ruta y la escritura (TOCTOU).
      // La operación falla de forma segura si el destino ya existe.
      let fileDescriptor
      let created = false
      try {
        fileDescriptor = fs.openSync(safePath, 'wx', 0o600)
        created = true
        fs.writeFileSync(fileDescriptor, Buffer.from(buffer))
        return { ok: true }
      } catch (writeError) {
        if (fileDescriptor !== undefined) {
          try {
            fs.closeSync(fileDescriptor)
            fileDescriptor = undefined
          } catch (closeError) {
            // No reintentar el cierre en finally: tras un close fallido el estado
            // del descriptor no es fiable y un segundo cierre puede afectar otro FD.
            fileDescriptor = undefined
            return { ok: false, error: `Falló la escritura y no se pudo cerrar el archivo: ${writeError.message}. Cierre: ${closeError.message}` }
          }
        }
        if (created) {
          try { fs.unlinkSync(safePath) } catch (cleanupError) {
            return { ok: false, error: `Falló la escritura y no se pudo limpiar el archivo incompleto: ${writeError.message}. Limpieza: ${cleanupError.message}` }
          }
        }
        throw writeError
      } finally {
        if (fileDescriptor !== undefined) fs.closeSync(fileDescriptor)
      }
    } catch (e) {
      console.warn('[Organizer] Escritura bloqueada:', e.message)
      return { ok: false, error: e.message }
    }
  })

  // 5. Mover sin sobrescribir, sin salir de la raíz y sin atravesar symlinks.
  registerRoleMainFrameHandler(ipcMain, localSessions, 'organizer:moveFile', ['jefe'], async (_e, srcPath, destDir, destName) => {
    let finalDest = null
    try {
      if (typeof destName !== 'string' || !destName.trim() || destName !== path.basename(destName) || destName === '.' || destName === '..') {
        throw new Error('Nombre de destino inválido.')
      }
      const safeSource = organizerAssertInside(srcPath)
      if (!fs.statSync(safeSource).isFile()) throw new Error('El origen no es un archivo.')
      const requestedDir = path.resolve(destDir)
      const safeDestDir = organizerEnsureDirectoryInside(requestedDir)
      if (!fs.statSync(safeDestDir).isDirectory()) throw new Error('El destino no es una carpeta.')
      finalDest = path.join(safeDestDir, destName)
      if (!organizerPathInside(fs.realpathSync(activeOrganizerRoot), finalDest)) throw new Error('Destino fuera de la raíz autorizada.')
      let counter = 1
      while (fs.existsSync(finalDest)) {
        const ext = path.extname(destName)
        const base = path.basename(destName, ext)
        finalDest = path.join(safeDestDir, `${base}_${counter}${ext}`)
        counter++
      }
      // Copiar con COPYFILE_EXCL y borrar el origen solo después de verificar
      // que la copia terminó. Evita que renameSync sobrescriba un destino creado
      // entre existsSync() y renameSync() (TOCTOU en plataformas POSIX).
      let copied = false
      try {
        fs.copyFileSync(safeSource, finalDest, fs.constants.COPYFILE_EXCL)
        copied = true
        fs.unlinkSync(safeSource)
        return { ok: true, destPath: finalDest }
      } catch (moveError) {
        if (copied) {
          try { fs.unlinkSync(finalDest) } catch (rollbackError) {
            return { ok: false, error: `No se pudo borrar el origen ni revertir la copia. Origen: ${safeSource}. Destino: ${finalDest}. Error: ${moveError.message}. Reversión: ${rollbackError.message}` }
          }
        }
        return { ok: false, error: moveError.message }
      }
    } catch (e) {
      return { ok: false, error: e.message }
    }
  })

  // 6. Crear carpetas dentro de la raíz; luego verificar su destino real.
  registerRoleMainFrameHandler(ipcMain, localSessions, 'organizer:ensureDir', ['jefe'], async (_e, dirPath) => {
    try {
      if (!activeOrganizerRoot) throw new Error('Primero selecciona la carpeta raíz del Archivero.')
      const root = fs.realpathSync(activeOrganizerRoot)
      const requested = path.resolve(dirPath)
      if (!organizerPathInside(root, requested)) throw new Error('Acceso denegado fuera de la carpeta raíz.')
      const safeDir = organizerEnsureDirectoryInside(requested)
      if (!fs.statSync(safeDir).isDirectory()) throw new Error('La ruta no es una carpeta.')
      return { ok: true }
    } catch (e) {
      return { ok: false, error: e.message }
    }
  })

  // 7. Abrir solo rutas validadas dentro de la raíz autorizada.
  registerRoleMainFrameHandler(ipcMain, localSessions, 'organizer:openInExplorer', ['jefe'], async (_e, folderPath) => {
    try {
      const safePath = organizerAssertInside(folderPath)
      shell.showItemInFolder(safePath)
      return true
    } catch (e) {
      console.warn('[Organizer] Apertura bloqueada:', e.message)
      return false
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})

app.on('before-quit', () => {
  if (app.runAutoBackup) app.runAutoBackup()
  app.isQuiting = true
  chat.stopChatServer()
  p2p.stopSecureServer()
  stopCloudflareTunnel() // Detener el túnel al cerrar la app
})

