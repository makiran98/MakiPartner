'use strict'

function createSqliteSnapshot(database, DatabaseCtor) {
  if (!database || database.open !== true || typeof database.serialize !== 'function') {
    throw new Error('La conexión SQLite no está abierta o no permite serialización')
  }
  if (typeof DatabaseCtor !== 'function') {
    throw new TypeError('Se requiere el constructor SQLite para verificar el snapshot')
  }

  const sourceIntegrity = database.pragma('integrity_check', { simple: true })
  if (sourceIntegrity !== 'ok') {
    throw new Error('La base SQLite de origen no supera integrity_check')
  }

  const snapshot = database.serialize()
  if (!Buffer.isBuffer(snapshot) || snapshot.length === 0) {
    throw new Error('SQLite no produjo un snapshot binario válido')
  }

  // Verifica el snapshot en memoria. Nunca se escribe un SQLite temporal en claro al disco.
  const verifier = new DatabaseCtor(':memory:')
  verifier.deserialize(snapshot)
  try {
    const integrity = verifier.pragma('integrity_check', { simple: true })
    if (integrity !== 'ok') {
      throw new Error('El snapshot SQLite no supera integrity_check')
    }
    verifier.prepare('SELECT count(*) AS count FROM sqlite_master').get()
  } finally {
    verifier.close()
  }

  return Buffer.from(snapshot)
}

module.exports = { createSqliteSnapshot }
