'use strict'

/**
 * Sesiones locales vinculadas al WebContents que completó el login.
 * El renderer nunca puede elegir el userId/role de una sesión.
 * La expiración absoluta limita sesiones abandonadas; la revocación sigue
 * ocurriendo al cerrar la ventana, navegar o cerrar sesión.
 */
function createSessionRegistry(options = {}) {
  const sessions = new Map()
  const expirations = new Map()
  const ttlMs = Number.isSafeInteger(options.ttlMs) && options.ttlMs > 0
    ? options.ttlMs
    : 12 * 60 * 60 * 1000
  const now = typeof options.now === 'function' ? options.now : Date.now

  function establish(webContentsId, user) {
    if (!Number.isInteger(webContentsId) || webContentsId <= 0) throw new TypeError('WebContents inválido')
    if (!user || typeof user.id !== 'string' || !user.id || typeof user.role !== 'string' || !user.role) {
      throw new TypeError('Identidad autenticada inválida')
    }
    const session = Object.freeze({
      userId: user.id,
      role: user.role,
      name: typeof user.nombre === 'string' ? user.nombre : '',
      email: typeof user.email === 'string' ? user.email : ''
    })
    sessions.set(webContentsId, session)
    expirations.set(webContentsId, now() + ttlMs)
    return session
  }

  function get(webContentsId) {
    const session = sessions.get(webContentsId)
    if (!session) return null
    if (now() >= expirations.get(webContentsId)) {
      sessions.delete(webContentsId)
      expirations.delete(webContentsId)
      return null
    }
    return session
  }

  function requireSession(webContentsId) {
    return get(webContentsId)
  }

  function requireRole(webContentsId, allowedRoles) {
    const session = requireSession(webContentsId)
    return session && Array.isArray(allowedRoles) && allowedRoles.includes(session.role) ? session : null
  }

  function revoke(webContentsId) {
    expirations.delete(webContentsId)
    return sessions.delete(webContentsId)
  }

  return Object.freeze({ establish, get, requireSession, requireRole, revoke })
}

/**
 * Evita registrar listeners duplicados cuando el usuario vuelve a autenticarse
 * en el mismo WebContents sin navegar.
 */
const sessionLifecycleBindings = new WeakMap()

/**
 * Revoca la sesión cuando navega el frame principal o se destruye la ventana.
 * Las navegaciones de subframes no consumen el listener de navegación principal.
 */
function bindSessionLifecycle(webContents, sessions, webContentsId) {
  if (!webContents || typeof webContents.on !== 'function' ||
      typeof webContents.once !== 'function' || typeof webContents.removeListener !== 'function' ||
      !sessions || typeof sessions.revoke !== 'function') {
    throw new TypeError('Dependencias de ciclo de vida inválidas')
  }

  const previousCleanup = sessionLifecycleBindings.get(webContents)
  if (previousCleanup) previousCleanup(false)

  let active = true
  const cleanup = (revokeSession = true) => {
    if (!active) return
    active = false
    webContents.removeListener('did-start-navigation', onMainFrameNavigation)
    webContents.removeListener('destroyed', onDestroyed)
    if (sessionLifecycleBindings.get(webContents) === cleanup) {
      sessionLifecycleBindings.delete(webContents)
    }
    if (revokeSession) sessions.revoke(webContentsId)
  }
  const onMainFrameNavigation = (_event, _url, _isInPlace, isMainFrame) => {
    if (isMainFrame) cleanup()
  }
  const onDestroyed = () => cleanup()

  webContents.on('did-start-navigation', onMainFrameNavigation)
  webContents.once('destroyed', onDestroyed)
  sessionLifecycleBindings.set(webContents, cleanup)
  return cleanup
}

/**
 * Registra un IPC que solo acepta invocaciones del frame principal.
 * No sustituye la autenticación ni la autorización por rol/empresa.
 */
function registerMainFrameHandler(ipcMain, channel, handler) {
  if (!ipcMain || typeof ipcMain.handle !== 'function' ||
      typeof channel !== 'string' || !channel ||
      typeof handler !== 'function') {
    throw new TypeError('Registro IPC inválido')
  }
  ipcMain.handle(channel, (event, ...args) => {
    if (!event?.sender || !event.senderFrame ||
        event.senderFrame !== event.sender.mainFrame) {
      throw new Error('UNTRUSTED_FRAME')
    }
    return handler(event, ...args)
  })
}


/**
 * Registers an IPC endpoint that requires a live local session from the
 * invoking WebContents. The renderer cannot supply or select its identity.
 */
function registerAuthenticatedMainFrameHandler(ipcMain, sessions, channel, handler) {
  if (!sessions || typeof sessions.requireSession !== 'function') {
    throw new TypeError('Registro de sesiones inválido')
  }
  if (typeof handler !== 'function') throw new TypeError('Handler IPC inválido')
  registerMainFrameHandler(ipcMain, channel, (event, ...args) => {
    const session = sessions.requireSession(event.sender.id)
    if (!session) throw new Error('LOCAL_SESSION_REQUIRED')
    return handler(event, session, ...args)
  })
}

/**
 * Registers an IPC endpoint that requires a live session with an allowed role.
 */
function registerRoleMainFrameHandler(ipcMain, sessions, channel, allowedRoles, handler) {
  if (!sessions || typeof sessions.requireRole !== 'function') {
    throw new TypeError('Registro de sesiones inválido')
  }
  if (!Array.isArray(allowedRoles) || allowedRoles.length === 0) {
    throw new TypeError('Se requieren roles autorizados')
  }
  if (typeof handler !== 'function') throw new TypeError('Handler IPC inválido')
  registerMainFrameHandler(ipcMain, channel, (event, ...args) => {
    const session = sessions.requireRole(event.sender.id, allowedRoles)
    if (!session) throw new Error('LOCAL_SESSION_REQUIRED')
    return handler(event, session, ...args)
  })
}

module.exports = { createSessionRegistry, bindSessionLifecycle, registerMainFrameHandler, registerAuthenticatedMainFrameHandler, registerRoleMainFrameHandler }

