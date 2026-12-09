'use strict'

function loadEncryptedSqliteDriver(loader = require) {
  let Database
  try {
    Database = loader('better-sqlite3-multiple-ciphers')
  } catch (cause) {
    const error = new Error('No está disponible el controlador SQLite con cifrado; se bloquea la apertura para no degradar a SQLite sin protección.')
    error.code = 'SQLITE_ENCRYPTION_DRIVER_UNAVAILABLE'
    error.cause = cause
    throw error
  }

  if (typeof Database !== 'function') {
    const error = new Error('El controlador SQLite con cifrado no tiene una interfaz válida.')
    error.code = 'SQLITE_ENCRYPTION_DRIVER_INVALID'
    throw error
  }

  return Database
}

module.exports = { loadEncryptedSqliteDriver }
