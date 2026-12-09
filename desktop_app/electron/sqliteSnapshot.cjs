'use strict'

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

function createSqliteSnapshot(database, DatabaseCtor, configureVerifier) {
  if (!database || database.open !== true || typeof database.pragma !== 'function') {
    throw new Error('La conexión SQLite no está abierta o no permite snapshot')
  }
  if (typeof DatabaseCtor !== 'function') {
    throw new TypeError('Se requiere el constructor SQLite para verificar el snapshot')
  }
  if (typeof configureVerifier !== 'function') {
    throw new TypeError('Se requiere configurar el cifrado del verificador SQLite')
  }

  const sourcePath = database.name
  if (typeof sourcePath !== 'string' || !sourcePath || sourcePath === ':memory:') {
    throw new Error('El snapshot cifrado requiere una base SQLite respaldada por archivo')
  }
  if (database.inTransaction) {
    throw new Error('No se puede crear el snapshot dentro de una transacción activa')
  }

  const sourceIntegrity = database.pragma('integrity_check', { simple: true })
  if (sourceIntegrity !== 'ok') {
    throw new Error('La base SQLite de origen no supera integrity_check')
  }

  // Consolidar WAL antes de leer el archivo principal cifrado.
  const checkpoint = database.pragma('wal_checkpoint(TRUNCATE)')[0]
  if (checkpoint && checkpoint.busy !== 0) {
    throw new Error('No se pudo completar el checkpoint WAL antes del snapshot')
  }

  // Reservar escritura impide que otra conexión modifique la base durante la copia.
  database.exec('BEGIN IMMEDIATE')
  let snapshot
  try {
    snapshot = fs.readFileSync(sourcePath)
  } finally {
    database.exec('ROLLBACK')
  }

  if (!Buffer.isBuffer(snapshot) || snapshot.length === 0) {
    throw new Error('SQLite no produjo un snapshot binario válido')
  }

  // Verificar los bytes originales cifrados en un archivo temporal protegido.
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
    try {
      if (verifier && verifier.open) verifier.close()
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true })
    }
  }

  return Buffer.from(snapshot)
}

module.exports = { createSqliteSnapshot }
