'use strict'

/**
 * Sesiones locales vinculadas al WebContents que completó el login.
 * El renderer nunca puede elegir el userId/role de una sesión.
 * Este registro es una base para proteger IPC privado; no sustituye
 * autorización específica por empresa/empleado en cada handler.
 */
function createSessionRegistry() {
  const sessions = new Map()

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
    return session
  }

  function get(webContentsId) {
    return sessions.get(webContentsId) || null
  }

  function requireRole(webContentsId, allowedRoles) {
    const session = get(webContentsId)
    return session && Array.isArray(allowedRoles) && allowedRoles.includes(session.role) ? session : null
  }

  function revoke(webContentsId) {
    return sessions.delete(webContentsId)
  }

  return Object.freeze({ establish, get, requireRole, revoke })
}

module.exports = { createSessionRegistry }
