'use strict'

const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { validateRrhhDocumentMetadata, validateRrhhDocumentBuffer, validateRrhhDocumentScope } = require('./secureUpload.cjs')

const DOCUMENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function createRrhhDocumentStore({ app, safeStorage, fsImpl = fs, cryptoImpl = crypto, rootPath }) {
  if (!app || typeof app.getPath !== 'function' || !safeStorage ||
      typeof safeStorage.isEncryptionAvailable !== 'function' ||
      typeof safeStorage.encryptString !== 'function' ||
      typeof safeStorage.decryptString !== 'function') {
    throw new TypeError('Dependencias de almacenamiento RRHH inválidas')
  }

  const root = rootPath || path.join(app.getPath('userData'), 'private', 'rrhh-documents')
  if (typeof root !== 'string' || !path.isAbsolute(root)) throw new TypeError('Ruta absoluta de almacenamiento RRHH requerida')
  const keyPath = path.join(root, '.key')

  function ensureReady() {
    if (!safeStorage.isEncryptionAvailable()) {
      const error = new Error('El cifrado seguro del sistema no está disponible; se bloquea el almacenamiento RRHH.')
      error.code = 'RRHH_ENCRYPTION_UNAVAILABLE'
      throw error
    }
    fsImpl.mkdirSync(root, { recursive: true, mode: 0o700 })
  }

  function loadKey() {
    ensureReady()
    if (fsImpl.existsSync(keyPath)) {
      const encrypted = fsImpl.readFileSync(keyPath)
      const key = Buffer.from(safeStorage.decryptString(encrypted), 'base64')
      if (key.length !== 32) throw new Error('RRHH_STORAGE_KEY_INVALID')
      return key
    }
    const key = cryptoImpl.randomBytes(32)
    const encrypted = safeStorage.encryptString(key.toString('base64'))
    const temp = keyPath + '.' + cryptoImpl.randomUUID() + '.tmp'
    fsImpl.writeFileSync(temp, encrypted, { flag: 'wx', mode: 0o600 })
    try { fsImpl.renameSync(temp, keyPath) } catch (error) {
      try { fsImpl.rmSync(temp, { force: true }) } catch {}
      if (!fsImpl.existsSync(keyPath)) throw error
      return loadKey()
    }
    return key
  }

  function directoryFor(companyId, employeeId) {
    const [rrhh, company, employee] = validateRrhhDocumentScope(companyId, employeeId)
    const directory = path.join(root, rrhh, company, employee)
    fsImpl.mkdirSync(directory, { recursive: true, mode: 0o700 })
    const realRoot = fsImpl.realpathSync(root)
    const realDirectory = fsImpl.realpathSync(directory)
    const relative = path.relative(realRoot, realDirectory)
    if (path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep)) {
      throw new Error('RRHH_STORAGE_PATH_DENIED')
    }
    return realDirectory
  }

  function encryptDocument(document, key) {
    const iv = cryptoImpl.randomBytes(12)
    const cipher = cryptoImpl.createCipheriv('aes-256-gcm', key, iv)
    const plaintext = Buffer.from(JSON.stringify({
      version: 1,
      metadata: document.metadata,
      content: document.buffer.toString('base64')
    }), 'utf8')
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()])
    return Buffer.from(JSON.stringify({
      version: 1,
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      ciphertext: ciphertext.toString('base64')
    }), 'utf8')
  }

  function decryptDocument(filePath, key) {
    try {
      const stat = fsImpl.lstatSync(filePath)
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size <= 0 || stat.size > 100 * 1024 * 1024) {
        throw new Error('RRHH_DOCUMENT_ENVELOPE_INVALID')
      }
      const envelope = JSON.parse(fsImpl.readFileSync(filePath, 'utf8'))
      const canonical = value => typeof value === 'string' &&
        /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value) &&
        Buffer.from(value, 'base64').toString('base64') === value
      if (!envelope || envelope.version !== 1 || !canonical(envelope.iv) ||
          !canonical(envelope.tag) || !canonical(envelope.ciphertext)) {
        throw new Error('RRHH_DOCUMENT_ENVELOPE_INVALID')
      }
      const iv = Buffer.from(envelope.iv, 'base64')
      const tag = Buffer.from(envelope.tag, 'base64')
      const ciphertext = Buffer.from(envelope.ciphertext, 'base64')
      if (iv.length !== 12 || tag.length !== 16 || !ciphertext.length) {
        throw new Error('RRHH_DOCUMENT_ENVELOPE_INVALID')
      }
      const decipher = cryptoImpl.createDecipheriv('aes-256-gcm', key, iv)
      decipher.setAuthTag(tag)
      const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()])
      const payload = JSON.parse(plaintext.toString('utf8'))
      if (!payload || payload.version !== 1 || !payload.metadata || typeof payload.content !== 'string' ||
          !canonical(payload.content)) throw new Error('RRHH_DOCUMENT_PAYLOAD_INVALID')
      const buffer = Buffer.from(payload.content, 'base64')
      if (!buffer.length || buffer.toString('base64') !== payload.content) throw new Error('RRHH_DOCUMENT_PAYLOAD_INVALID')
      const metadata = payload.metadata
      const validated = validateRrhhDocumentMetadata(metadata.fileName, metadata.category, metadata.mimeType)
      validateRrhhDocumentScope(metadata.companyId, metadata.employeeId)
      validateRrhhDocumentBuffer(buffer, validated)
      if (metadata.size !== buffer.length || !DOCUMENT_ID.test(metadata.id || '')) {
        throw new Error('RRHH_DOCUMENT_INTEGRITY_ERROR')
      }
      return { metadata, buffer }
    } catch (error) {
      if (error && error.message === 'RRHH_DOCUMENT_VERSION_UNSUPPORTED') throw error
      const integrity = new Error('RRHH_DOCUMENT_INTEGRITY_ERROR')
      integrity.cause = error
      throw integrity
    }
  }

  function save({ companyId, employeeId, fileName, category, mimeType, buffer }) {
    const metadata = validateRrhhDocumentMetadata(fileName, category, mimeType)
    const content = validateRrhhDocumentBuffer(buffer, metadata)
    const key = loadKey()
    const directory = directoryFor(companyId, employeeId)
    const id = cryptoImpl.randomUUID()
    const createdAt = new Date().toISOString()
    const record = {
      id, companyId: String(companyId), employeeId: String(employeeId),
      fileName: metadata.fileName, category: metadata.category,
      mimeType: metadata.mimeType, size: content.length, createdAt
    }
    const filePath = path.join(directory, id + '.rrhhd')
    const temporaryPath = filePath + '.' + cryptoImpl.randomUUID() + '.tmp'
    fsImpl.writeFileSync(temporaryPath, encryptDocument({ metadata: record, buffer: content }, key), {
      flag: 'wx', mode: 0o600
    })
    try { fsImpl.renameSync(temporaryPath, filePath) } catch (error) {
      try { fsImpl.rmSync(temporaryPath, { force: true }) } catch {}
      throw error
    }
    return record
  }

  function findRecord(documentId) {
    if (typeof documentId !== 'string' || !DOCUMENT_ID.test(documentId)) throw new Error('RRHH_DOCUMENT_NOT_FOUND')
    const key = loadKey()
    const scan = directory => {
      if (!fsImpl.existsSync(directory)) return null
      for (const entry of fsImpl.readdirSync(directory, { withFileTypes: true })) {
        const candidate = path.join(directory, entry.name)
        if (entry.isDirectory() && !entry.isSymbolicLink()) {
          const found = scan(candidate)
          if (found) return found
        } else if (entry.isFile() && entry.name === documentId + '.rrhhd') {
          const document = decryptDocument(candidate, key)
          if (document.metadata.id !== documentId) throw new Error('RRHH_DOCUMENT_INTEGRITY_ERROR')
          return { ...document, filePath: candidate }
        }
      }
      return null
    }
    return scan(root)
  }

  function list({ companyId, employeeId }) {
    const directory = directoryFor(companyId, employeeId)
    if (!fsImpl.existsSync(directory)) return []
    const key = loadKey()
    return fsImpl.readdirSync(directory, { withFileTypes: true })
      .filter(entry => entry.isFile() && entry.name.endsWith('.rrhhd'))
      .map(entry => decryptDocument(path.join(directory, entry.name), key).metadata)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  function read(documentId) {
    const record = findRecord(documentId)
    if (!record) throw new Error('RRHH_DOCUMENT_NOT_FOUND')
    return record
  }

  function exportAll() {
    // An empty store needs neither a key nor an available OS keyring.
    if (!fsImpl.existsSync(root)) return []
    const key = loadKey()
    const documents = []
    const walk = directory => {
      if (!fsImpl.existsSync(directory)) return
      for (const entry of fsImpl.readdirSync(directory, { withFileTypes: true })) {
        const candidate = path.join(directory, entry.name)
        if (entry.isDirectory() && !entry.isSymbolicLink()) {
          walk(candidate)
        } else if (entry.isFile() && entry.name.endsWith('.rrhhd')) {
          const document = decryptDocument(candidate, key)
          documents.push({
            companyId: String(document.metadata.companyId),
            employeeId: String(document.metadata.employeeId),
            fileName: document.metadata.fileName,
            category: document.metadata.category,
            mimeType: document.metadata.mimeType,
            buffer: document.buffer.toString('base64')
          })
        }
      }
    }
    walk(root)
    return documents
  }

  function importAll(input) {
    if (!Array.isArray(input) || input.length > 10000) throw new Error('RRHH_BACKUP_DOCUMENTS_INVALID')
    const validated = input.map(item => {
      if (!item || typeof item !== 'object' || Array.isArray(item) ||
          typeof item.buffer !== 'string' || item.buffer.length === 0 ||
          item.buffer.length > 70 * 1024 * 1024 ||
          !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(item.buffer)) {
        throw new Error('RRHH_BACKUP_DOCUMENT_INVALID')
      }
      const buffer = Buffer.from(item.buffer, 'base64')
      if (!buffer.length || buffer.toString('base64') !== item.buffer) {
        throw new Error('RRHH_BACKUP_DOCUMENT_INVALID')
      }
      const metadata = validateRrhhDocumentMetadata(item.fileName, item.category, item.mimeType)
      validateRrhhDocumentScope(item.companyId, item.employeeId)
      validateRrhhDocumentBuffer(buffer, metadata)
      return {
        companyId: String(item.companyId),
        employeeId: String(item.employeeId),
        fileName: metadata.fileName,
        category: metadata.category,
        mimeType: metadata.mimeType,
        buffer
      }
    })

    const imported = []
    try {
      for (const document of validated) imported.push(save(document))
      return imported
    } catch (error) {
      for (const record of imported.reverse()) {
        try { remove(record.id) } catch {}
      }
      throw error
    }
  }

  /**
   * Reemplaza el conjunto completo de documentos usando un almacén temporal
   * cifrado y rollback síncrono ante errores del proceso actual.
   *
   * Esto NO sustituye al journal de recuperación tras caída de proceso:
   * el coordinador de restauración debe conservar su snapshot durable hasta
   * confirmar el resto de componentes (SQLite y Dexie).
   */
  function replaceAll(input) {
    // Validar y construir el almacén nuevo antes de tocar el directorio activo.
    if (!Array.isArray(input) || input.length > 10000) throw new Error('RRHH_BACKUP_DOCUMENTS_INVALID')
    const parent = path.dirname(root)
    fsImpl.mkdirSync(parent, { recursive: true, mode: 0o700 })
    const token = cryptoImpl.randomUUID()
    const stagedRoot = path.join(parent, path.basename(root) + '.restore-' + token)
    const previousRoot = path.join(parent, path.basename(root) + '.previous-' + token)
    const stagedStore = createRrhhDocumentStore({
      app,
      safeStorage,
      fsImpl,
      cryptoImpl,
      rootPath: stagedRoot
    })
    let movedPrevious = false
    let installedNew = false
    try {
      stagedStore.importAll(input)
      const stagedExport = stagedStore.exportAll()
      if (stagedExport.length !== input.length) throw new Error('RRHH_RESTORE_COUNT_MISMATCH')
      // Revalidar el contenido cifrado recién escrito antes de reemplazar el activo.
      const expected = input.map(item => ({
        companyId: String(item.companyId),
        employeeId: String(item.employeeId),
        fileName: item.fileName,
        category: item.category,
        mimeType: item.mimeType,
        buffer: item.buffer
      })).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
      const actual = stagedExport.map(item => ({
        companyId: String(item.companyId),
        employeeId: String(item.employeeId),
        fileName: item.fileName,
        category: item.category,
        mimeType: item.mimeType,
        buffer: item.buffer
      })).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw new Error('RRHH_RESTORE_CONTENT_MISMATCH')
      }

      if (fsImpl.existsSync(root)) {
        fsImpl.renameSync(root, previousRoot)
        movedPrevious = true
      }
      fsImpl.renameSync(stagedRoot, root)
      installedNew = true
      // Cleanup is best-effort after commit. A cleanup error must never delete
      // the newly installed tree or attempt to roll back from a partial snapshot.
      if (movedPrevious) {
        try { fsImpl.rmSync(previousRoot, { recursive: true, force: true }) } catch {}
      }
      return Object.freeze({ ok: true, documentCount: stagedExport.length })
    } catch (error) {
      if (installedNew) {
        try { fsImpl.rmSync(root, { recursive: true, force: true }) } catch {}
      }
      if (movedPrevious && fsImpl.existsSync(previousRoot)) {
        try { fsImpl.renameSync(previousRoot, root) } catch (rollbackError) {
          error.rollbackError = rollbackError
          error.code = 'RRHH_RESTORE_NEEDS_RECOVERY'
        }
      }
      try { fsImpl.rmSync(stagedRoot, { recursive: true, force: true }) } catch {}
      throw error
    }
  }

  function remove(documentId) {
    const record = findRecord(documentId)
    if (!record) return false
    fsImpl.unlinkSync(record.filePath)
    return true
  }

  return Object.freeze({ save, list, read, remove, exportAll, importAll, replaceAll })
}

module.exports = { createRrhhDocumentStore }
