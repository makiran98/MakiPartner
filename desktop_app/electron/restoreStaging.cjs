'use strict'

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { validateStagedSqlite } = require('./sqliteRestoreValidation.cjs')
const { validateRrhhDocumentMetadata, validateRrhhDocumentBuffer, validateRrhhDocumentScope } = require('./secureUpload.cjs')
const { verifyRestoreTree } = require('./restoreTreeIntegrity.cjs')

const COMPONENTS = Object.freeze(['sqlite', 'dexie', 'rrhh', 'rrhhOffice', 'fiscal'])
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
    if (options.safeStorage) {
      // Opt-in at the main-process boundary: callers pass Electron safeStorage.
      // The seal replaces the staged RRHH JSON with a descriptor and refreshes
      // its manifest hash before this staging transaction is returned.
      const { sealStagedRrhh } = require('./rrhhStagingSeal.cjs')
      sealStagedRrhh(stagingPath, options.safeStorage, options)
    }
    const finalManifest = JSON.parse(fsImpl.readFileSync(manifestPath, 'utf8'))
    return Object.freeze({ stagingPath, manifestPath, manifest: finalManifest })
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
  const rootStat = fsImpl.lstatSync(stagingPath)
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new Error('Directorio de staging inválido')
  const root = fsImpl.realpathSync(stagingPath)
  const manifestPath = path.join(root, 'staging-manifest.json')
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
  if (manifest.rrhhSnapshot !== undefined) {
    const snapshot = manifest.rrhhSnapshot
    if (!snapshot || snapshot.directory !== 'rrhh-encrypted-snapshot' || !Array.isArray(snapshot.files)) {
      throw new Error('Inventario de snapshot RRHH inválido')
    }
    verifyRestoreTree(path.join(root, snapshot.directory), snapshot.files, { fs: fsImpl })
  }
  return Object.freeze({ manifest, components: Object.freeze(verified) })
}

/**
 * Validates the plaintext RRHH export payload after the outer backup container
 * has been authenticated. This is preflight only: it does not create files or
 * access the active RRHH key/document store.
 */
function validateRrhhBackupDocuments(input) {
  if (!Array.isArray(input) || input.length > 10000) {
    throw new Error('RRHH_BACKUP_DOCUMENTS_INVALID')
  }
  let totalBytes = 0
  const seen = new Set()
  for (const item of input) {
    if (!item || typeof item !== 'object' || Array.isArray(item) ||
        typeof item.buffer !== 'string' || item.buffer.length === 0 || item.buffer.length > 70 * 1024 * 1024 ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(item.buffer)) {
      throw new Error('RRHH_BACKUP_DOCUMENT_INVALID')
    }
    const bytes = Buffer.from(item.buffer, 'base64')
    if (!bytes.length || bytes.toString('base64') !== item.buffer) throw new Error('RRHH_BACKUP_DOCUMENT_INVALID')
    const metadata = validateRrhhDocumentMetadata(item.fileName, item.category, item.mimeType)
    validateRrhhDocumentScope(item.companyId, item.employeeId)
    validateRrhhDocumentBuffer(bytes, metadata)
    totalBytes += bytes.length
    if (totalBytes > 512 * 1024 * 1024) throw new Error('RRHH_BACKUP_TOTAL_SIZE_EXCEEDED')
    const identity = [String(item.companyId), String(item.employeeId), metadata.fileName, metadata.category].join('\\u0000')
    if (seen.has(identity)) throw new Error('RRHH_BACKUP_DUPLICATE_DOCUMENT')
    seen.add(identity)
  }
  return Object.freeze({ ok: true, documentCount: input.length, totalBytes })
}

function validateRrhhOfficeBackupDocuments(input) {
  if (!Array.isArray(input) || input.length > 10000) throw new Error('RRHH_INTERNAL_BACKUP_INVALID')
  let totalBytes = 0
  const seen = new Set()
  for (const item of input) {
    if (!item || typeof item !== 'object' || Array.isArray(item) ||
        !Number.isSafeInteger(item.employeeId) || item.employeeId <= 0 ||
        typeof item.buffer !== 'string' || item.buffer.length === 0 || item.buffer.length > 70 * 1024 * 1024 ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(item.buffer)) {
      throw new Error('RRHH_INTERNAL_BACKUP_DOCUMENT_INVALID')
    }
    const bytes = Buffer.from(item.buffer, 'base64')
    if (!bytes.length || bytes.toString('base64') !== item.buffer) throw new Error('RRHH_INTERNAL_BACKUP_DOCUMENT_INVALID')
    const metadata = validateRrhhDocumentMetadata(item.fileName, item.category, item.mimeType)
    validateRrhhDocumentBuffer(bytes, metadata)
    totalBytes += bytes.length
    if (totalBytes > 512 * 1024 * 1024) throw new Error('RRHH_INTERNAL_BACKUP_TOTAL_SIZE_EXCEEDED')
    const identity = [item.employeeId, metadata.fileName, metadata.category].join('\\u0000')
    if (seen.has(identity)) throw new Error('RRHH_INTERNAL_BACKUP_DUPLICATE_DOCUMENT')
    seen.add(identity)
  }
  return Object.freeze({ ok: true, documentCount: input.length, totalBytes })
}

function validateFiscalBackupDocuments(input) {
  if (!Array.isArray(input) || input.length > 10000) throw new Error('FISCAL_BACKUP_DOCUMENTS_INVALID')
  let totalBytes = 0
  const seen = new Set()
  for (const item of input) {
    if (!item || typeof item !== 'object' || Array.isArray(item) ||
        typeof item.id !== 'string' || typeof item.pais !== 'string' ||
        !Number.isInteger(item.anio) || !['pdf', 'source', null].includes(item.kind) ||
        typeof item.fileName !== 'string' || item.fileName.length > 160 || typeof item.buffer !== 'string' ||
        item.buffer.length === 0 || item.buffer.length > 36 * 1024 * 1024 ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(item.buffer)) throw new Error('FISCAL_BACKUP_DOCUMENT_INVALID')
    const bytes = Buffer.from(item.buffer, 'base64')
    const extension = path.extname(item.fileName).toLowerCase()
    if (!bytes.length || bytes.toString('base64') !== item.buffer || bytes.length > 25 * 1024 * 1024 ||
        !/^[a-z0-9_-]{2,20}$/i.test(item.pais) || item.anio < 2000 || item.anio > 2200 ||
        item.id !== item.pais + '-' + item.anio + (item.kind ? '-' + item.kind : '') ||
        path.basename(item.fileName) !== item.fileName || item.fileName.includes('\\') || item.fileName.includes('\0') ||
        !['.pdf', '.xlsx', '.xls', '.csv'].includes(extension)) throw new Error('FISCAL_BACKUP_DOCUMENT_INVALID')
    totalBytes += bytes.length
    if (totalBytes > 512 * 1024 * 1024) throw new Error('FISCAL_BACKUP_TOTAL_SIZE_EXCEEDED')
    if (seen.has(item.id)) throw new Error('FISCAL_BACKUP_DUPLICATE_DOCUMENT')
    seen.add(item.id)
  }
  return Object.freeze({ ok: true, documentCount: input.length, totalBytes })
}

function validateStagedFiscal(stagingPath, options = {}) {
  const fsImpl = options.fs || fs
  const pathImpl = options.path || path
  const root = fsImpl.realpathSync(stagingPath)
  if (!pathImpl.basename(root).startsWith('.restore-staging-')) throw new Error('Directorio de staging inválido')
  const filePath = pathImpl.join(root, 'fiscal.stage')
  const stat = fsImpl.lstatSync(filePath)
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size <= 0 || stat.size > MAX_COMPONENT_BYTES) throw new Error('Archivo fiscal de staging inválido')
  let documents
  try { documents = JSON.parse(fsImpl.readFileSync(filePath, 'utf8')) } catch { throw new Error('El componente fiscal no contiene un JSON válido') }
  return validateFiscalBackupDocuments(documents)
}

function validateStagedRrhhOffice(stagingPath, options = {}) {
  const fsImpl = options.fs || fs
  const pathImpl = options.path || path
  const root = fsImpl.realpathSync(stagingPath)
  if (!pathImpl.basename(root).startsWith('.restore-staging-')) throw new Error('Directorio de staging inválido')
  const filePath = pathImpl.join(root, 'rrhhOffice.stage')
  const stat = fsImpl.lstatSync(filePath)
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size <= 0 || stat.size > MAX_COMPONENT_BYTES) {
    throw new Error('Archivo RRHH interno de staging inválido')
  }
  let documents
  try { documents = JSON.parse(fsImpl.readFileSync(filePath, 'utf8')) } catch {
    throw new Error('El componente RRHH interno no contiene un JSON válido')
  }
  return validateRrhhOfficeBackupDocuments(documents)
}

function validateStagedRrhh(stagingPath, options = {}) {
  const fsImpl = options.fs || fs
  const pathImpl = options.path || path
  const root = fsImpl.realpathSync(stagingPath)
  if (!pathImpl.basename(root).startsWith('.restore-staging-')) throw new Error('Directorio de staging inválido')
  const filePath = pathImpl.join(root, 'rrhh.stage')
  const stat = fsImpl.lstatSync(filePath)
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size <= 0 || stat.size > MAX_COMPONENT_BYTES) {
    throw new Error('Archivo RRHH de staging inválido')
  }
  let documents
  try { documents = JSON.parse(fsImpl.readFileSync(filePath, 'utf8')) } catch {
    throw new Error('El componente RRHH no contiene un JSON válido')
  }
  return validateRrhhBackupDocuments(documents)
}

function validatePreparedRestore(stagingPath, sqlitePassword, options = {}) {
  const verified = verifyRestoreStaging(stagingPath, options)
  const DatabaseCtor = options.DatabaseCtor || require('better-sqlite3-multiple-ciphers')
  const rrhhFile = path.join(fs.realpathSync(stagingPath), 'rrhh.stage')
  let rrhh
  let rrhhDescriptor
  try { rrhhDescriptor = JSON.parse(fs.readFileSync(rrhhFile, 'utf8')) } catch {}
  if (rrhhDescriptor && rrhhDescriptor.format === 'MakiPartnerEncryptedRrhhStage') {
    if (!options.safeStorage) throw new Error('safeStorage requerido para validar snapshot RRHH cifrado')
    const { validateSealedStagedRrhh } = require('./rrhhStagingSeal.cjs')
    rrhh = validateSealedStagedRrhh(stagingPath, options.safeStorage, options)
  } else {
    rrhh = validateStagedRrhh(stagingPath, options)
  }
  const sqlite = validateStagedSqlite(stagingPath, sqlitePassword, {
    fs: options.fs,
    os: options.os,
    path: options.path,
    DatabaseCtor,
    configure: options.configureSqlite
  })
  const rrhhOffice = validateStagedRrhhOffice(stagingPath, options)
  const fiscal = validateStagedFiscal(stagingPath, options)
  return Object.freeze({ ok: true, staging: verified.manifest, sqlite, rrhh, rrhhOffice, fiscal })
}

function discardRestoreStaging(stagingPath, options = {}) {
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

module.exports = { prepareRestoreStaging, verifyRestoreStaging, validateRrhhBackupDocuments, validateRrhhOfficeBackupDocuments, validateStagedRrhh, validateStagedRrhhOffice, validateFiscalBackupDocuments, validateStagedFiscal, validatePreparedRestore, discardRestoreStaging }
