'use strict'

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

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

  // Serializar una base en WAL sin consolidar el WAL puede omitir cambios recientes.
  const checkpoint = database.pragma('wal_checkpoint(TRUNCATE)')[0]
  if (checkpoint && checkpoint.busy !== 0) {
    throw new Error('No se pudo completar el checkpoint WAL antes del snapshot')
  }

  const snapshot = database.serialize()
  if (!Buffer.isBuffer(snapshot) || snapshot.length === 0) {
    throw new Error('SQLite no produjo un snapshot binario válido')
  }

  // SQLite3 Multiple Ciphers no cifra bases :memory:. Se verifica en un archivo
  // temporal protegido, conservando los bytes cifrados del archivo original.
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'makipartner-sqlite-'))
  const snapshotPath = path.join(tempDir, 'snapshot.db')
  let verifier

  try {
    fs.writeFileSync(snapshotPath, snapshot, { mode: 0o600, flag: 'wx' })
    verifier = new DatabaseCtor(snapshotPath)
    configureVerifier(verifier)

    const integrity = verifier.pragma('integrity_check', { simple: true })
    if (integrity !== 'ok') {
      throw new Error('El snapshot SQLite no supera integrity_check')
    }
    verifier.prepare('SELECT count(*) AS count FROM sqlite_master').get()
  } finally {
    if (verifier && verifier.open) verifier.close()
    fs.rmSync(tempDir, { recursive: true, force: true })
  }

  return Buffer.from(snapshot)
}

module.exports = { createSqliteSnapshot }
