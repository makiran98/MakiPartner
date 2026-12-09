'use strict'

function createSqliteSnapshot(database, DatabaseCtor, configureVerifier) {
  if (!database || database.open !== true || typeof database.serialize !== 'function') {
    throw new Error('La conexión SQLite no está abierta o no permite serialización')
  }
  if (typeof DatabaseCtor !== 'function') {
    throw new TypeError('Se requiere el constructor SQLite para verificar el snapshot')
  }
  if (typeof configureVerifier !== 'function') {
    throw new TypeError('Se requiere configurar el cifrado del verificador SQLite')
  }

  const sourceIntegrity = database.pragma('integrity_check', { simple: true })
  if (sourceIntegrity !== 'ok') {
    throw new Error('La base SQLite de origen no supera integrity_check')
  }

  const snapshot = database.serialize()
  if (!Buffer.isBuffer(snapshot) || snapshot.length === 0) {
    throw new Error('SQLite no produjo un snapshot binario válido')
  }

  // El verificador se configura antes de cualquier consulta para permitir
  // que el controlador descifre correctamente el snapshot en memoria.
  const verifier = new DatabaseCtor(snapshot)
  try {
    configureVerifier(verifier)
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
