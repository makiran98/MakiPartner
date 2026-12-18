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
    const metadata = {
      version: 2, id: item.id, pais: item.pais, anio: item.anio,
      kind: item.kind || null, fileName: item.fileName
    }
    // Authenticate routing metadata as well as file bytes.
    const aad = Buffer.from(JSON.stringify(metadata), 'utf8')
    const cipher = cryptoImpl.createCipheriv('aes-256-gcm', encryptionKey, iv)
    cipher.setAAD(aad)
    const encrypted = Buffer.concat([cipher.update(item.buffer), cipher.final()])
    const envelope = Buffer.from(JSON.stringify({
      ...metadata, iv: iv.toString('base64'),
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
    const stat = fsImpl.lstatSync(file)
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('FISCAL_DOCUMENT_INTEGRITY_ERROR')
    const envelope = JSON.parse(fsImpl.readFileSync(file, 'utf8'))
    const match = id.match(/^([a-z0-9_-]{2,20})-(\d{4})(?:-(pdf|source))?$/i)
    const pais = match?.[1]
    const anio = Number(match?.[2])
    const kind = match?.[3] || null
    if (![1, 2].includes(envelope.version) || envelope.id !== id ||
        envelope.pais !== pais || envelope.anio !== anio ||
        (envelope.kind || null) !== kind ||
        typeof envelope.fileName !== 'string' ||
        envelope.fileName.length < 1 || envelope.fileName.length > 160 ||
        /[\/\\\0]/.test(envelope.fileName) ||
        !EXTENSIONS.has(path.extname(envelope.fileName).toLowerCase()) ||
        typeof envelope.iv !== 'string' || typeof envelope.tag !== 'string' ||
        typeof envelope.data !== 'string') {
      throw new Error('FISCAL_DOCUMENT_INTEGRITY_ERROR')
    }
    const iv = Buffer.from(envelope.iv, 'base64')
    const tag = Buffer.from(envelope.tag, 'base64')
    const data = Buffer.from(envelope.data, 'base64')
    if (iv.length !== 12 || tag.length !== 16 || !data.length ||
        iv.toString('base64') !== envelope.iv || tag.toString('base64') !== envelope.tag ||
        data.toString('base64') !== envelope.data) throw new Error('FISCAL_DOCUMENT_INTEGRITY_ERROR')
    const decipher = cryptoImpl.createDecipheriv('aes-256-gcm', key(), iv)
    decipher.setAuthTag(tag)
    if (envelope.version === 2) {
      const aad = Buffer.from(JSON.stringify({
        version: 2, id, pais, anio, kind, fileName: envelope.fileName
      }), 'utf8')
      decipher.setAAD(aad)
    }
    let buffer
    try {
      buffer = Buffer.concat([decipher.update(data), decipher.final()])
    } catch {
      throw new Error('FISCAL_DOCUMENT_INTEGRITY_ERROR')
    }
    if (!buffer.length || buffer.length > MAX_BYTES) throw new Error('FISCAL_DOCUMENT_INTEGRITY_ERROR')
    return { id, pais, anio, kind, fileName: envelope.fileName, buffer }
  }

  function exportAll() {
    if (!fsImpl.existsSync(root)) return []
    const names = fsImpl.readdirSync(root, { withFileTypes: true })
      .filter(entry => entry.isFile() && !entry.isSymbolicLink() && entry.name.endsWith('.fiscal'))
      .map(entry => entry.name).sort()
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

  function importAll(input) {
    if (!Array.isArray(input) || input.length > 10000) throw new Error('FISCAL_BACKUP_DOCUMENTS_INVALID')
    const validated = input.map(item => {
      if (!item || typeof item !== 'object' || Array.isArray(item) ||
          typeof item.id !== 'string' || typeof item.pais !== 'string' ||
          !Number.isInteger(item.anio) || ![null, 'pdf', 'source'].includes(item.kind) ||
          typeof item.fileName !== 'string' || typeof item.buffer !== 'string' ||
          item.buffer.length === 0 || item.buffer.length > 36 * 1024 * 1024 ||
          !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(item.buffer)) {
        throw new Error('FISCAL_BACKUP_DOCUMENT_INVALID')
      }
      const buffer = Buffer.from(item.buffer, 'base64')
      if (!buffer.length || buffer.toString('base64') !== item.buffer) throw new Error('FISCAL_BACKUP_DOCUMENT_INVALID')
      const baseId = item.pais + '-' + item.anio
      const expectedId = baseId + (item.kind ? '-' + item.kind : '')
      if (item.id !== expectedId) throw new Error('FISCAL_BACKUP_DOCUMENT_INVALID')
      return { id: baseId, pais: item.pais, anio: item.anio, kind: item.kind || undefined,
        fileName: item.fileName, buffer }
    })
    const seen = new Set()
    let total = 0
    for (const item of validated) {
      const id = item.id + (item.kind ? '-' + item.kind : '')
      if (seen.has(id)) throw new Error('FISCAL_BACKUP_DUPLICATE_DOCUMENT')
      seen.add(id)
      total += item.buffer.length
      if (total > 512 * 1024 * 1024) throw new Error('FISCAL_BACKUP_TOTAL_SIZE_EXCEEDED')
    }
    const imported = []
    try {
      for (const item of validated) {
        const id = item.id + (item.kind ? '-' + item.kind : '')
        if (read(id)) throw new Error('FISCAL_BACKUP_DOCUMENT_ALREADY_EXISTS')
        save(item)
        imported.push(id)
      }
      return Object.freeze({ ok: true, documentCount: imported.length })
    } catch (error) {
      for (const id of imported.reverse()) {
        try { remove(id) } catch {}
      }
      throw error
    }
  }

  function replaceAll(input) {
    if (!Array.isArray(input) || input.length > 10000) throw new Error('FISCAL_BACKUP_DOCUMENTS_INVALID')
    const parent = path.dirname(root)
    fsImpl.mkdirSync(parent, { recursive: true, mode: 0o700 })
    const token = cryptoImpl.randomUUID()
    const stagedRoot = path.join(parent, path.basename(root) + '.restore-' + token)
    const previousRoot = path.join(parent, path.basename(root) + '.previous-' + token)
    const stagedStore = createFiscalDocumentStore({ app, safeStorage, fsImpl, cryptoImpl, rootPath: stagedRoot })
    let movedPrevious = false
    let installedNew = false
    try {
      stagedStore.importAll(input)
      const expected = input.map(item => ({ id: item.id, pais: item.pais, anio: item.anio,
        kind: item.kind || null, fileName: item.fileName, buffer: item.buffer }))
        .sort((a, b) => a.id.localeCompare(b.id))
      const actual = stagedStore.exportAll().sort((a, b) => a.id.localeCompare(b.id))
      if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error('FISCAL_RESTORE_CONTENT_MISMATCH')
      if (fsImpl.existsSync(root)) {
        fsImpl.renameSync(root, previousRoot)
        movedPrevious = true
      }
      fsImpl.renameSync(stagedRoot, root)
      installedNew = true
      if (movedPrevious) {
        try { fsImpl.rmSync(previousRoot, { recursive: true, force: true }) } catch {}
      }
      return Object.freeze({ ok: true, documentCount: actual.length })
    } catch (error) {
      if (installedNew) {
        try { fsImpl.rmSync(root, { recursive: true, force: true }) } catch {}
      }
      if (movedPrevious && fsImpl.existsSync(previousRoot)) {
        try { fsImpl.renameSync(previousRoot, root) } catch (rollbackError) {
          error.rollbackError = rollbackError
          error.code = 'FISCAL_RESTORE_NEEDS_RECOVERY'
        }
      }
      try { fsImpl.rmSync(stagedRoot, { recursive: true, force: true }) } catch {}
      throw error
    }
  }

  function remove(id) {
    if (typeof id !== 'string' || !/^[a-z0-9_-]{2,20}-\d{4}(?:-(?:pdf|source))?$/i.test(id)) throw new Error('FISCAL_DOCUMENT_NOT_FOUND')
    const file = path.join(root, id + '.fiscal')
    if (!fsImpl.existsSync(file)) return false
    fsImpl.unlinkSync(file)
    return true
  }

  return Object.freeze({ save, read, remove, exportAll, importAll, replaceAll })
}

module.exports = { createFiscalDocumentStore, MAX_BYTES }
