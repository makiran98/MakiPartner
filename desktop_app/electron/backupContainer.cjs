'use strict'

const crypto = require('crypto')

const MAGIC = Buffer.from('MAKIBKP1', 'ascii')
const SALT_BYTES = 16
const IV_BYTES = 12
const TAG_BYTES = 16
const MAX_COMPONENT_BYTES = 512 * 1024 * 1024
const MAX_CONTAINER_BYTES = 1024 * 1024 * 1024
const SCRYPT_OPTIONS = Object.freeze({ N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 })

function asBuffer(value, name) {
  if (Buffer.isBuffer(value)) return value
  if (value instanceof Uint8Array) return Buffer.from(value)
  throw new TypeError(`${name} debe ser un Buffer o Uint8Array`)
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

function deriveKey(password, salt) {
  if (typeof password !== 'string' || password.length < 12) {
    throw new Error('La contraseña del respaldo debe tener al menos 12 caracteres')
  }
  return crypto.scryptSync(password, salt, 32, SCRYPT_OPTIONS)
}

function buildPayload(input = {}) {
  const { sqlite, dexie, appVersion = 'unknown', dexieSchemaVersion = 11 } = input
  if (sqlite == null || dexie == null) {
    throw new Error('El respaldo debe incluir SQLite y Dexie')
  }
  const sqliteBytes = asBuffer(sqlite, 'SQLite')
  const dexieBytes = asBuffer(dexie, 'Dexie')
  if (!sqliteBytes.length || !dexieBytes.length) throw new Error('El respaldo debe incluir SQLite y Dexie')
  if (sqliteBytes.length > MAX_COMPONENT_BYTES || dexieBytes.length > MAX_COMPONENT_BYTES) {
    throw new Error('Un componente supera el límite de 512 MiB')
  }

  const createdAt = new Date().toISOString()
  return {
    format: 'MakiPartnerBackup',
    formatVersion: 1,
    createdAt,
    appVersion: String(appVersion).slice(0, 64),
    dexieSchemaVersion: Number(dexieSchemaVersion),
    components: {
      sqlite: { size: sqliteBytes.length, sha256: sha256(sqliteBytes), data: sqliteBytes.toString('base64') },
      dexie: { size: dexieBytes.length, sha256: sha256(dexieBytes), data: dexieBytes.toString('base64') }
    }
  }
}

function createBackupContainer(input, password) {
  const payload = Buffer.from(JSON.stringify(buildPayload(input)), 'utf8')
  if (payload.length > MAX_CONTAINER_BYTES) throw new Error('El respaldo supera el límite permitido')
  const salt = crypto.randomBytes(SALT_BYTES)
  const iv = crypto.randomBytes(IV_BYTES)
  const key = deriveKey(password, salt)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(MAGIC)
  const encrypted = Buffer.concat([cipher.update(payload), cipher.final()])
  const tag = cipher.getAuthTag()
  return Buffer.concat([MAGIC, salt, iv, tag, encrypted])
}

function decodeComponent(component, name) {
  if (!component || typeof component.data !== 'string' || !Number.isSafeInteger(component.size) ||
      component.size <= 0 || component.size > MAX_COMPONENT_BYTES ||
      typeof component.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(component.sha256)) {
    throw new Error(`Componente ${name} inválido`)
  }
  const bytes = Buffer.from(component.data, 'base64')
  if (bytes.length !== component.size || sha256(bytes) !== component.sha256) {
    throw new Error(`La integridad del componente ${name} no coincide`)
  }
  return bytes
}

function openBackupContainer(input, password) {
  const container = asBuffer(input, 'Contenedor')
  const headerLength = MAGIC.length + SALT_BYTES + IV_BYTES + TAG_BYTES
  if (container.length <= headerLength || container.length > MAX_CONTAINER_BYTES) {
    throw new Error('Tamaño de contenedor inválido')
  }
  if (!container.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Formato de respaldo desconocido')

  let offset = MAGIC.length
  const salt = container.subarray(offset, offset += SALT_BYTES)
  const iv = container.subarray(offset, offset += IV_BYTES)
  const tag = container.subarray(offset, offset += TAG_BYTES)
  const ciphertext = container.subarray(offset)
  const key = deriveKey(password, salt)

  let plaintext
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAAD(MAGIC)
    decipher.setAuthTag(tag)
    plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()])
  } catch {
    throw new Error('Contraseña incorrecta o respaldo alterado')
  }

  let payload
  try { payload = JSON.parse(plaintext.toString('utf8')) } catch {
    throw new Error('Contenido del respaldo inválido')
  }
  if (payload.format !== 'MakiPartnerBackup' || payload.formatVersion !== 1 ||
      !Number.isSafeInteger(payload.dexieSchemaVersion) || payload.dexieSchemaVersion < 1) {
    throw new Error('Versión o manifiesto de respaldo no compatible')
  }

  return {
    manifest: {
      format: payload.format,
      formatVersion: payload.formatVersion,
      createdAt: payload.createdAt,
      appVersion: payload.appVersion,
      dexieSchemaVersion: payload.dexieSchemaVersion
    },
    sqlite: decodeComponent(payload.components && payload.components.sqlite, 'SQLite'),
    dexie: decodeComponent(payload.components && payload.components.dexie, 'Dexie')
  }
}

module.exports = { createBackupContainer, openBackupContainer }
