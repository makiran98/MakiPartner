'use strict'

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')

function configureEncryptedVerifier(database, password) {
  if (typeof password !== 'string' || password.length === 0 || password.length > 1024) {
    throw new Error('Contraseña SQLite requerida para validar el respaldo')
  }
  database.pragma("cipher = 'chacha20'")
  const safePassword = password.replace(/'/g, "''")
  database.pragma(`key = '${safePassword}'`)
}

function validateStagedSqlite(stagingPath, password, options = {}) {
  const fsImpl = options.fs || fs
  const osImpl = options.os || os
  const pathImpl = options.path || path
  const DatabaseCtor = options.DatabaseCtor
  const configure = options.configure || configureEncryptedVerifier

  if (typeof DatabaseCtor !== 'function') throw new TypeError('Constructor SQLite cifrado requerido')
  if (typeof configure !== 'function') throw new TypeError('Configurador de cifrado requerido')
  if (typeof password !== 'string' || password.length === 0 || password.length > 1024) {
    throw new Error('Contraseña SQLite requerida para validar el respaldo')
  }

  const stageRoot = fsImpl.realpathSync(stagingPath)
  if (!pathImpl.basename(stageRoot).startsWith('.restore-staging-')) {
    throw new Error('Directorio de staging inválido')
  }
  const stagedFile = pathImpl.join(stageRoot, 'sqlite.stage')
  const stagedStat = fsImpl.lstatSync(stagedFile)
  if (!stagedStat.isFile() || stagedStat.isSymbolicLink() || stagedStat.size <= 0 ||
      stagedStat.size > 512 * 1024 * 1024) {
    throw new Error('Archivo SQLite de staging inválido')
  }

  const tempRoot = fsImpl.mkdtempSync(pathImpl.join(osImpl.tmpdir(), 'maki-sqlite-restore-check-'))
  const candidatePath = pathImpl.join(tempRoot, 'candidate.db')
  let candidate
  try {
    // Validate the exact staged bytes in a separate file. Never open the live DB.
    fsImpl.copyFileSync(stagedFile, candidatePath, fs.constants.COPYFILE_EXCL)
    try { fsImpl.chmodSync(candidatePath, 0o600) } catch {}
    candidate = new DatabaseCtor(candidatePath, { readonly: true, fileMustExist: true })
    configure(candidate, password)

    const integrity = candidate.pragma('integrity_check', { simple: true })
    if (integrity !== 'ok') throw new Error('El respaldo SQLite no supera integrity_check')

    const master = candidate.prepare('SELECT count(*) AS count FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'').get()
    if (!master || !Number.isSafeInteger(Number(master.count)) || Number(master.count) < 1) {
      throw new Error('El respaldo SQLite no contiene un catálogo verificable')
    }

    const foreignKeyViolations = candidate.pragma('foreign_key_check')
    if (!Array.isArray(foreignKeyViolations)) {
      throw new Error('SQLite no permitió verificar las relaciones del respaldo')
    }
    if (foreignKeyViolations.length > 0) {
      throw new Error('El respaldo SQLite contiene relaciones foráneas inconsistentes')
    }

    return Object.freeze({
      ok: true,
      integrity: 'ok',
      schemaObjects: Number(master.count),
      foreignKeyViolations: 0
    })
  } catch (error) {
    if (error && /file is not a database|encrypted|not a database|HMAC check failed|decrypt/i.test(String(error.message))) {
      throw new Error('No se pudo descifrar el respaldo SQLite: contraseña incorrecta o archivo incompatible')
    }
    throw error
  } finally {
    try { if (candidate && candidate.open) candidate.close() } finally {
      fsImpl.rmSync(tempRoot, { recursive: true, force: true })
    }
  }
}

module.exports = { configureEncryptedVerifier, validateStagedSqlite }
