'use strict'

const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { validateRrhhDocumentMetadata, validateRrhhDocumentBuffer } = require('./secureUpload.cjs')

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function createRrhhOfficeDocumentStore({ app, safeStorage, fsImpl = fs, cryptoImpl = crypto }) {
  if (!app || typeof app.getPath !== 'function' || !safeStorage ||
      typeof safeStorage.isEncryptionAvailable !== 'function' ||
      typeof safeStorage.encryptString !== 'function' || typeof safeStorage.decryptString !== 'function') {
    throw new TypeError('Dependencias del archivo interno RRHH inválidas')
  }
  const root = path.join(app.getPath('userData'), 'private', 'rrhh-office-documents')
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
    const envelope = JSON.parse(fsImpl.readFileSync(file, 'utf8'))
    if (envelope.version !== 1) throw new Error('RRHH_INTERNAL_DOCUMENT_VERSION')
    const decipher = cryptoImpl.createDecipheriv('aes-256-gcm', secret, Buffer.from(envelope.iv, 'base64'))
    decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'))
    return JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.body, 'base64')), decipher.final()]).toString('utf8'))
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
    ensureReady()
    if (!fsImpl.existsSync(root)) return []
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

  return Object.freeze({ save, list, read, remove, exportAll })
}
module.exports = { createRrhhOfficeDocumentStore }
