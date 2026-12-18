'use strict'

const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const MAX_BYTES = 25 * 1024 * 1024
const EXTENSIONS = new Set(['.pdf', '.xlsx', '.xls', '.csv'])

function createFiscalDocumentStore({ app, safeStorage, fsImpl = fs, cryptoImpl = crypto, rootPath }) {
  if (!app || typeof app.getPath !== 'function' || !safeStorage ||
      typeof safeStorage.isEncryptionAvailable !== 'function' ||
      typeof safeStorage.encryptString !== 'function' || typeof safeStorage.decryptString !== 'function') {
    throw new TypeError('Dependencias de almacenamiento fiscal inválidas')
  }
  const root = rootPath || path.join(app.getPath('userData'), 'private', 'fiscal-documents')
  if (!path.isAbsolute(root)) throw new TypeError('Ruta absoluta requerida')
  const keyPath = path.join(root, '.key')

  function ensureReady() {
    if (!safeStorage.isEncryptionAvailable()) {
      const error = new Error('FISCAL_ENCRYPTION_UNAVAILABLE')
      error.code = 'FISCAL_ENCRYPTION_UNAVAILABLE'
      throw error
    }
    fsImpl.mkdirSync(root, { recursive: true, mode: 0o700 })
  }

  function key() {
    ensureReady()
    if (fsImpl.existsSync(keyPath)) {
      const value = Buffer.from(safeStorage.decryptString(fsImpl.readFileSync(keyPath)), 'base64')
      if (value.length !== 32) throw new Error('FISCAL_STORAGE_KEY_INVALID')
      return value
    }
    const value = cryptoImpl.randomBytes(32)
    const temp = keyPath + '.' + cryptoImpl.randomUUID() + '.tmp'
    fsImpl.writeFileSync(temp, safeStorage.encryptString(value.toString('base64')), { flag: 'wx', mode: 0o600 })
    fsImpl.renameSync(temp, keyPath)
    return value
  }

  function validate(input) {
    if (!input || typeof input !== 'object') throw new Error('FISCAL_DOCUMENT_INVALID')
    const id = String(input.id || '')
    const pais = String(input.pais || '')
    const anio = Number(input.anio)
    const fileName = String(input.fileName || '')
    const kind = input.kind === undefined ? '' : String(input.kind)
    const extension = path.extname(fileName).toLowerCase()
    const buffer = Buffer.isBuffer(input.buffer) ? input.buffer : Buffer.from(input.buffer || [])
    if (!/^[a-z0-9_-]{2,20}$/i.test(pais) || !Number.isInteger(anio) || anio < 2000 || anio > 2200 ||
        !/^[^\\/\\0]{1,160}$/.test(fileName) || !EXTENSIONS.has(extension) ||
        !buffer.length || buffer.length > MAX_BYTES || (kind !== '' && !['pdf', 'source'].includes(kind))) throw new Error('FISCAL_DOCUMENT_INVALID')
    if (id !== pais + '-' + anio) throw new Error('FISCAL_DOCUMENT_SCOPE_MISMATCH')
    return { id: kind ? id + '-' + kind : id, pais, anio, kind, fileName, buffer }
  }

  function save(input) {
    const item = validate(input)
    const encryptionKey = key()
    const iv = cryptoImpl.randomBytes(12)
    const cipher = cryptoImpl.createCipheriv('aes-256-gcm', encryptionKey, iv)
    const encrypted = Buffer.concat([cipher.update(item.buffer), cipher.final()])
    const envelope = Buffer.from(JSON.stringify({
      version: 1, id: item.id, pais: item.pais, anio: item.anio, kind: item.kind || null,
      fileName: item.fileName, iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'), data: encrypted.toString('base64')
    }))
    const target = path.join(root, item.id + '.fiscal')
    const temp = target + '.' + cryptoImpl.randomUUID() + '.tmp'
    fsImpl.writeFileSync(temp, envelope, { flag: 'wx', mode: 0o600 })
    try { fsImpl.renameSync(temp, target) } catch (error) {
      try { fsImpl.rmSync(temp, { force: true }) } catch {}
      throw error
    }
    return { id: item.id, fileName: item.fileName, size: item.buffer.length }
  }

  function read(id) {
    if (typeof id !== 'string' || !/^[a-z0-9_-]{2,20}-\d{4}(?:-(?:pdf|source))?$/i.test(id)) throw new Error('FISCAL_DOCUMENT_NOT_FOUND')
    const file = path.join(root, id + '.fiscal')
    if (!fsImpl.existsSync(file)) return null
    const envelope = JSON.parse(fsImpl.readFileSync(file, 'utf8'))
    if (envelope.version !== 1 || envelope.id !== id) throw new Error('FISCAL_DOCUMENT_INTEGRITY_ERROR')
    const decipher = cryptoImpl.createDecipheriv('aes-256-gcm', key(), Buffer.from(envelope.iv, 'base64'))
    decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'))
    const buffer = Buffer.concat([decipher.update(Buffer.from(envelope.data, 'base64')), decipher.final()])
    return { id, pais: envelope.pais, anio: envelope.anio, kind: envelope.kind || null, fileName: envelope.fileName, buffer }
  }

  function exportAll() {
    ensureReady()
    if (!fsImpl.existsSync(root)) return []
    const names = fsImpl.readdirSync(root).filter(name => name.endsWith('.fiscal')).sort()
    if (names.length > 10000) throw new Error('FISCAL_BACKUP_DOCUMENT_LIMIT')
    const exported = []
    let totalBytes = 0
    for (const name of names) {
      const id = name.slice(0, -'.fiscal'.length)
      const document = read(id)
      if (!document) continue
      totalBytes += document.buffer.length
      if (totalBytes > 512 * 1024 * 1024) throw new Error('FISCAL_BACKUP_TOTAL_SIZE_EXCEEDED')
      exported.push({ id: document.id, pais: document.pais, anio: document.anio, kind: document.kind, fileName: document.fileName, buffer: document.buffer.toString('base64') })
    }
    return exported
  }

  function remove(id) {
    if (typeof id !== 'string' || !/^[a-z0-9_-]{2,20}-\d{4}(?:-(?:pdf|source))?$/i.test(id)) throw new Error('FISCAL_DOCUMENT_NOT_FOUND')
    const file = path.join(root, id + '.fiscal')
    if (!fsImpl.existsSync(file)) return false
    fsImpl.unlinkSync(file)
    return true
  }

  return Object.freeze({ save, read, remove, exportAll })
}

module.exports = { createFiscalDocumentStore, MAX_BYTES }
