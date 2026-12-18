'use strict'

const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { validateRrhhDocumentMetadata, validateRrhhDocumentBuffer } = require('./secureUpload.cjs')

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function createRrhhOfficeDocumentStore({ app, safeStorage, fsImpl = fs, cryptoImpl = crypto, rootPath }) {
  if (!app || typeof app.getPath !== 'function' || !safeStorage ||
      typeof safeStorage.isEncryptionAvailable !== 'function' ||
      typeof safeStorage.encryptString !== 'function' || typeof safeStorage.decryptString !== 'function') {
    throw new TypeError('Dependencias del archivo interno RRHH inválidas')
  }
  const root = rootPath || path.join(app.getPath('userData'), 'private', 'rrhh-office-documents')
  if (typeof root !== 'string' || !path.isAbsolute(root)) throw new TypeError('Ruta absoluta de archivo RRHH interno requerida')
  const keyPath = path.join(root, '.key')
  const employeeSegment = id => {
    const n = Number(id)
    if (!Number.isSafeInteger(n) || n <= 0 || String(id) !== String(n)) throw new Error('RRHH_INTERNAL_EMPLOYEE_INVALID')
    return 'empleado-' + n
  }
  function ensureReady() {
    if (!safeStorage.isEncryptionAvailable()) {
      const error = new Error('El cifrado seguro del sistema no está disponible.')
      error.code = 'RRHH_ENCRYPTION_UNAVAILABLE'
      throw error
    }
    fsImpl.mkdirSync(root, { recursive: true, mode: 0o700 })
  }
  function key() {
    ensureReady()
    if (fsImpl.existsSync(keyPath)) {
      const value = Buffer.from(safeStorage.decryptString(fsImpl.readFileSync(keyPath)), 'base64')
      if (value.length !== 32) throw new Error('RRHH_STORAGE_KEY_INVALID')
      return value
    }
    const value = cryptoImpl.randomBytes(32)
    const temp = keyPath + '.' + cryptoImpl.randomUUID() + '.tmp'
    fsImpl.writeFileSync(temp, safeStorage.encryptString(value.toString('base64')), { flag: 'wx', mode: 0o600 })
    fsImpl.renameSync(temp, keyPath)
    return value
  }
  function directory(id) {
    const target = path.join(root, employeeSegment(id))
    fsImpl.mkdirSync(target, { recursive: true, mode: 0o700 })
    const realRoot = fsImpl.realpathSync(root), realTarget = fsImpl.realpathSync(target)
    const relative = path.relative(realRoot, realTarget)
    if (path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep)) throw new Error('RRHH_INTERNAL_PATH_DENIED')
    return realTarget
  }
  function encode(payload, secret) {
    const iv = cryptoImpl.randomBytes(12)
    const cipher = cryptoImpl.createCipheriv('aes-256-gcm', secret, iv)
    const body = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()])
    return JSON.stringify({ version: 1, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), body: body.toString('base64') })
  }
  function decode(file, secret) {
    try {
      const stat = fsImpl.lstatSync(file)
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size <= 0 || stat.size > 100 * 1024 * 1024) {
        throw new Error('RRHH_INTERNAL_DOCUMENT_ENVELOPE_INVALID')
      }
      const envelope = JSON.parse(fsImpl.readFileSync(file, 'utf8'))
      const canonical = value => typeof value === 'string' &&
        /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value) &&
        Buffer.from(value, 'base64').toString('base64') === value
      if (!envelope || envelope.version !== 1 || !canonical(envelope.iv) ||
          !canonical(envelope.tag) || !canonical(envelope.body)) {
        throw new Error('RRHH_INTERNAL_DOCUMENT_ENVELOPE_INVALID')
      }
      const iv = Buffer.from(envelope.iv, 'base64')
      const tag = Buffer.from(envelope.tag, 'base64')
      const body = Buffer.from(envelope.body, 'base64')
      if (iv.length !== 12 || tag.length !== 16 || !body.length) {
        throw new Error('RRHH_INTERNAL_DOCUMENT_ENVELOPE_INVALID')
      }
      const decipher = cryptoImpl.createDecipheriv('aes-256-gcm', secret, iv)
      decipher.setAuthTag(tag)
      const payload = JSON.parse(Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8'))
      if (!payload || !payload.metadata || typeof payload.content !== 'string' || !canonical(payload.content)) {
        throw new Error('RRHH_INTERNAL_DOCUMENT_PAYLOAD_INVALID')
      }
      const content = Buffer.from(payload.content, 'base64')
      const metadata = payload.metadata
      const validated = validateRrhhDocumentMetadata(metadata.fileName, metadata.category, metadata.mimeType)
      validateRrhhDocumentBuffer(content, validated)
      if (!content.length || content.toString('base64') !== payload.content ||
          metadata.scope !== 'despacho-interno' || !UUID.test(metadata.id || '') ||
          !Number.isSafeInteger(metadata.employeeId) || metadata.employeeId <= 0 ||
          metadata.size !== content.length) throw new Error('RRHH_INTERNAL_DOCUMENT_INTEGRITY_ERROR')
      return payload
    } catch (error) {
      if (error && error.message === 'RRHH_INTERNAL_DOCUMENT_VERSION') throw error
      const integrity = new Error('RRHH_INTERNAL_DOCUMENT_INTEGRITY_ERROR')
      integrity.cause = error
      throw integrity
    }
  }
  function save({ employeeId, fileName, category, mimeType, buffer }) {
    const metadata = validateRrhhDocumentMetadata(fileName, category, mimeType)
    const content = validateRrhhDocumentBuffer(buffer, metadata)
    const secret = key(), folder = directory(employeeId), id = cryptoImpl.randomUUID()
    const record = { id, scope: 'despacho-interno', employeeId: Number(employeeId), fileName: metadata.fileName,
      category: metadata.category, mimeType: metadata.mimeType, size: content.length, createdAt: new Date().toISOString() }
    const target = path.join(folder, id + '.rrhhd'), temp = target + '.' + cryptoImpl.randomUUID() + '.tmp'
    fsImpl.writeFileSync(temp, encode({ metadata: record, content: content.toString('base64') }, secret), { flag: 'wx', mode: 0o600 })
    try { fsImpl.renameSync(temp, target) } catch (error) { fsImpl.rmSync(temp, { force: true }); throw error }
    return record
  }
  function list(employeeId) {
    const folder = directory(employeeId), secret = key()
    return fsImpl.readdirSync(folder, { withFileTypes: true }).filter(x => x.isFile() && UUID.test(x.name.slice(0, -6)) && x.name.endsWith('.rrhhd'))
      .map(x => decode(path.join(folder, x.name), secret).metadata)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }
  function read(employeeId, id) {
    employeeSegment(employeeId)
    if (typeof id !== 'string' || !UUID.test(id)) throw new Error('RRHH_INTERNAL_DOCUMENT_NOT_FOUND')
    const target = path.join(directory(employeeId), id + '.rrhhd')
    if (!fsImpl.existsSync(target)) throw new Error('RRHH_INTERNAL_DOCUMENT_NOT_FOUND')
    const payload = decode(target, key())
    if (payload.metadata.id !== id || payload.metadata.employeeId !== Number(employeeId) || payload.metadata.scope !== 'despacho-interno') throw new Error('RRHH_INTERNAL_DOCUMENT_SCOPE_DENIED')
    return { metadata: payload.metadata, buffer: Buffer.from(payload.content, 'base64') }
  }
  function remove(employeeId, id) {
    try { read(employeeId, id) } catch (error) { if (error.message === 'RRHH_INTERNAL_DOCUMENT_NOT_FOUND') return false; throw error }
    fsImpl.unlinkSync(path.join(directory(employeeId), id + '.rrhhd'))
    return true
  }
  function exportAll() {
    // Do not require OS encryption when there is no private office archive.
    if (!fsImpl.existsSync(root)) return []
    ensureReady()
    const secret = key()
    const documents = []
    const walk = directory => {
      for (const entry of fsImpl.readdirSync(directory, { withFileTypes: true })) {
        const candidate = path.join(directory, entry.name)
        if (entry.isDirectory() && !entry.isSymbolicLink()) {
          walk(candidate)
        } else if (entry.isFile() && entry.name.endsWith('.rrhhd')) {
          const payload = decode(candidate, secret)
          const metadata = payload.metadata
          if (!metadata || metadata.scope !== 'despacho-interno' ||
              !Number.isSafeInteger(metadata.employeeId) || metadata.employeeId <= 0 ||
              typeof payload.content !== 'string') {
            throw new Error('RRHH_INTERNAL_BACKUP_DOCUMENT_INVALID')
          }
          const buffer = Buffer.from(payload.content, 'base64')
          if (!buffer.length || buffer.toString('base64') !== payload.content) {
            throw new Error('RRHH_INTERNAL_BACKUP_DOCUMENT_INVALID')
          }
          const validated = validateRrhhDocumentMetadata(metadata.fileName, metadata.category, metadata.mimeType)
          validateRrhhDocumentBuffer(buffer, validated)
          documents.push({
            employeeId: metadata.employeeId,
            fileName: validated.fileName,
            category: validated.category,
            mimeType: validated.mimeType,
            buffer: buffer.toString('base64')
          })
        }
      }
    }
    for (const entry of fsImpl.readdirSync(root, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name.startsWith('empleado-') && !entry.isSymbolicLink()) {
        walk(path.join(root, entry.name))
      }
    }
    return documents
  }

  function importAll(input) {
    if (!Array.isArray(input) || input.length > 10000) throw new Error('RRHH_INTERNAL_BACKUP_INVALID')
    const validated = input.map(item => {
      if (!item || typeof item !== 'object' || Array.isArray(item) ||
          !Number.isSafeInteger(item.employeeId) || item.employeeId <= 0 ||
          typeof item.buffer !== 'string' || item.buffer.length === 0 ||
          item.buffer.length > 70 * 1024 * 1024 ||
          !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(item.buffer)) {
        throw new Error('RRHH_INTERNAL_BACKUP_DOCUMENT_INVALID')
      }
      employeeSegment(item.employeeId)
      const buffer = Buffer.from(item.buffer, 'base64')
      if (!buffer.length || buffer.toString('base64') !== item.buffer) throw new Error('RRHH_INTERNAL_BACKUP_DOCUMENT_INVALID')
      const metadata = validateRrhhDocumentMetadata(item.fileName, item.category, item.mimeType)
      validateRrhhDocumentBuffer(buffer, metadata)
      return { employeeId: item.employeeId, fileName: metadata.fileName,
        category: metadata.category, mimeType: metadata.mimeType, buffer }
    })
    const seen = new Set()
    for (const item of validated) {
      const identity = [item.employeeId, item.fileName, item.category].join('\\u0000')
      if (seen.has(identity)) throw new Error('RRHH_INTERNAL_BACKUP_DUPLICATE_DOCUMENT')
      seen.add(identity)
    }
    const imported = []
    try {
      for (const item of validated) imported.push(save(item))
      return imported
    } catch (error) {
      for (const record of imported.reverse()) {
        try { remove(record.employeeId, record.id) } catch {}
      }
      throw error
    }
  }

  /**
   * Prepara un árbol cifrado completo y lo instala por renombrado de directorio.
   * El rollback cubre errores síncronos del proceso actual; la recuperación tras
   * cierre inesperado sigue dependiendo del journal coordinador de la restauración.
   */
  function replaceAll(input) {
    if (!Array.isArray(input) || input.length > 10000) throw new Error('RRHH_INTERNAL_BACKUP_INVALID')
    const parent = path.dirname(root)
    fsImpl.mkdirSync(parent, { recursive: true, mode: 0o700 })
    const token = cryptoImpl.randomUUID()
    const stagedRoot = path.join(parent, path.basename(root) + '.restore-' + token)
    const previousRoot = path.join(parent, path.basename(root) + '.previous-' + token)
    const stagedStore = createRrhhOfficeDocumentStore({ app, safeStorage, fsImpl, cryptoImpl, rootPath: stagedRoot })
    let movedPrevious = false
    let installedNew = false
    try {
      stagedStore.importAll(input)
      const exported = stagedStore.exportAll()
      const canonical = items => items.map(item => ({
        employeeId: Number(item.employeeId), fileName: item.fileName,
        category: item.category, mimeType: item.mimeType, buffer: item.buffer
      })).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
      if (JSON.stringify(canonical(exported)) !== JSON.stringify(canonical(input))) {
        throw new Error('RRHH_INTERNAL_RESTORE_CONTENT_MISMATCH')
      }
      if (fsImpl.existsSync(root)) {
        fsImpl.renameSync(root, previousRoot)
        movedPrevious = true
      }
      fsImpl.renameSync(stagedRoot, root)
      installedNew = true
      if (movedPrevious) {
        // Cleanup is best-effort after installation; never remove the new tree
        // or roll back from a partially deleted previous snapshot.
        try { fsImpl.rmSync(previousRoot, { recursive: true, force: true }) } catch {}
      }
      return Object.freeze({ ok: true, documentCount: exported.length })
    } catch (error) {
      if (installedNew) {
        try { fsImpl.rmSync(root, { recursive: true, force: true }) } catch {}
      }
      if (movedPrevious && fsImpl.existsSync(previousRoot)) {
        try { fsImpl.renameSync(previousRoot, root) } catch (rollbackError) {
          error.rollbackError = rollbackError
          error.code = 'RRHH_INTERNAL_RESTORE_NEEDS_RECOVERY'
        }
      }
      try { fsImpl.rmSync(stagedRoot, { recursive: true, force: true }) } catch {}
      throw error
    }
  }

  return Object.freeze({ save, list, read, remove, exportAll, importAll, replaceAll })
}
module.exports = { createRrhhOfficeDocumentStore }
