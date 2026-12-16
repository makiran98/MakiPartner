'use strict'

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { validateStagedSqlite } = require('./sqliteRestoreValidation.cjs')

const COMPONENTS = Object.freeze(['sqlite', 'dexie', 'rrhh'])
const MAX_COMPONENT_BYTES = 512 * 1024 * 1024

function sha256(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex')
}

function asBytes(value, name) {
  if (Buffer.isBuffer(value)) return value
  if (value instanceof Uint8Array) return Buffer.from(value)
  throw new TypeError(`Componente ${name} inválido`)
}

function writeDurableFile(filePath, bytes, fsImpl) {
  const fd = fsImpl.openSync(filePath, 'wx', 0o600)
  try {
    fsImpl.writeFileSync(fd, bytes)
    fsImpl.fsyncSync(fd)
  } finally {
    fsImpl.closeSync(fd)
  }
}

/**
 * Writes already-authenticated backup components into a fresh, private staging
 * directory. This function NEVER opens, replaces, or mutates active databases.
 *
 * The caller must pass the decoded object returned by openBackupContainer().
 * This is only the first restore phase; it is not a commit/restore operation.
 */
function prepareRestoreStaging(decodedBackup, userDataPath, options = {}) {
  const fsImpl = options.fs || fs
  if (!decodedBackup || typeof decodedBackup !== 'object' || !decodedBackup.manifest) {
    throw new TypeError('Respaldo previamente validado requerido')
  }
  if (typeof userDataPath !== 'string' || !path.isAbsolute(userDataPath)) {
    throw new TypeError('Directorio userData absoluto requerido')
  }

  const components = {}
  let totalBytes = 0
  for (const name of COMPONENTS) {
    const bytes = asBytes(decodedBackup[name], name)
    if (!bytes.length || bytes.length > MAX_COMPONENT_BYTES) {
      throw new Error(`Tamaño de componente ${name} inválido`)
    }
    totalBytes += bytes.length
    components[name] = bytes
  }
  if (totalBytes > 1024 * 1024 * 1024) throw new Error('El staging supera el límite permitido')

  fsImpl.mkdirSync(userDataPath, { recursive: true, mode: 0o700 })
  const root = fsImpl.realpathSync(userDataPath)
  const stagingName = `.restore-staging-${crypto.randomUUID()}`
  const stagingPath = path.join(root, stagingName)
  fsImpl.mkdirSync(stagingPath, { mode: 0o700 })

  try {
    const componentManifest = {}
    for (const name of COMPONENTS) {
      const fileName = `${name}.stage`
      const filePath = path.join(stagingPath, fileName)
      writeDurableFile(filePath, components[name], fsImpl)
      componentManifest[name] = {
        fileName,
        size: components[name].length,
        sha256: sha256(components[name])
      }
    }

    const stagingManifest = {
      format: 'MakiPartnerRestoreStaging',
      version: 1,
      transactionId: stagingName.slice('.restore-staging-'.length),
      state: 'prepared',
      createdAt: new Date().toISOString(),
      source: {
        format: decodedBackup.manifest.format,
        formatVersion: decodedBackup.manifest.formatVersion,
        createdAt: decodedBackup.manifest.createdAt,
        appVersion: decodedBackup.manifest.appVersion,
        dexieSchemaVersion: decodedBackup.manifest.dexieSchemaVersion
      },
      components: componentManifest
    }
    const manifestPath = path.join(stagingPath, 'staging-manifest.json')
    writeDurableFile(manifestPath, Buffer.from(JSON.stringify(stagingManifest, null, 2)), fsImpl)
    try {
      const dirFd = fsImpl.openSync(stagingPath, 'r')
      try { fsImpl.fsyncSync(dirFd) } finally { fsImpl.closeSync(dirFd) }
    } catch (error) {
      // Some Windows/filesystem combinations do not allow fsync on directories.
      if (process.platform !== 'win32') throw error
    }
    return Object.freeze({ stagingPath, manifestPath, manifest: stagingManifest })
  } catch (error) {
    fsImpl.rmSync(stagingPath, { recursive: true, force: true })
    throw error
  }
}

function verifyRestoreStaging(stagingPath, options = {}) {
  const fsImpl = options.fs || fs
  if (typeof stagingPath !== 'string' || !path.isAbsolute(stagingPath) ||
      path.basename(stagingPath).startsWith('.restore-staging-') === false) {
    throw new Error('Ruta de staging inválida')
  }
  const rootStat = fsImpl.lstatSync(stagingPath)\n  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new Error('Directorio de staging inválido')\n  const root = fsImpl.realpathSync(stagingPath)\n  const manifestPath = path.join(root, 'staging-manifest.json')
  const manifestStat = fsImpl.lstatSync(manifestPath)
  if (!manifestStat.isFile() || manifestStat.isSymbolicLink()) throw new Error('Manifiesto de staging inválido')
  const manifest = JSON.parse(fsImpl.readFileSync(manifestPath, 'utf8'))
  if (manifest.format !== 'MakiPartnerRestoreStaging' || manifest.version !== 1 ||
      manifest.state !== 'prepared' || !manifest.components) {
    throw new Error('Manifiesto de staging inválido')
  }
  const verified = {}
  let totalBytes = 0
  for (const name of COMPONENTS) {
    const item = manifest.components[name]
    if (!item || item.fileName !== `${name}.stage` ||
        !Number.isSafeInteger(item.size) || item.size <= 0 || item.size > MAX_COMPONENT_BYTES ||
        typeof item.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(item.sha256)) {
      throw new Error(`Metadatos de staging ${name} inválidos`)
    }
    const filePath = path.join(root, item.fileName)
    const stat = fsImpl.lstatSync(filePath)
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== item.size) {
      throw new Error(`Archivo de staging ${name} inválido`)
    }
    const bytes = fsImpl.readFileSync(filePath)
    totalBytes += bytes.length
    if (totalBytes > 1024 * 1024 * 1024) throw new Error('El staging supera el límite permitido')
    if (sha256(bytes) !== item.sha256) throw new Error(`Integridad de staging ${name} inválida`)
    verified[name] = bytes
  }
  return Object.freeze({ manifest, components: Object.freeze(verified) })
}

function validatePreparedRestore(stagingPath, sqlitePassword, options = {}) {\n  const verified = verifyRestoreStaging(stagingPath, options)\n  const DatabaseCtor = options.DatabaseCtor || require('better-sqlite3-multiple-ciphers')\n  const sqlite = validateStagedSqlite(stagingPath, sqlitePassword, {\n    fs: options.fs,\n    os: options.os,\n    path: options.path,\n    DatabaseCtor,\n    configure: options.configureSqlite\n  })\n  return Object.freeze({ ok: true, staging: verified.manifest, sqlite })\n}\n\nfunction discardRestoreStaging(stagingPath, options = {}) {
  const fsImpl = options.fs || fs
  if (typeof stagingPath !== 'string' || !path.isAbsolute(stagingPath) ||
      !path.basename(stagingPath).startsWith('.restore-staging-')) {
    throw new Error('Solo se permite eliminar un directorio de staging de restauración')
  }
  const originalStat = fsImpl.lstatSync(stagingPath)
  if (!originalStat.isDirectory() || originalStat.isSymbolicLink()) throw new Error('Ruta de staging no canónica')
  const root = fsImpl.realpathSync(stagingPath)
  if (path.basename(root) !== path.basename(stagingPath)) throw new Error('Ruta de staging no canónica')
  fsImpl.rmSync(root, { recursive: true, force: true })
  return true
}

module.exports = { prepareRestoreStaging, verifyRestoreStaging, validatePreparedRestore, discardRestoreStaging }
