'use strict'

const crypto = require('crypto')

const MAGIC = Buffer.from('MAKIBKP1', 'ascii')
const SALT_BYTES = 16
const IV_BYTES = 12
const TAG_BYTES = 16
const LENGTH_BYTES = 4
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
  const { sqlite, dexie, rrhh = Buffer.from('[]', 'utf8'), rrhhOffice = Buffer.from('[]', 'utf8'), fiscal = Buffer.from('[]', 'utf8'), appVersion = 'unknown', dexieSchemaVersion = 22 } = input
  if (sqlite == null || dexie == null) throw new Error('El respaldo debe incluir SQLite y Dexie')

  const sqliteBytes = asBuffer(sqlite, 'SQLite')
  const dexieBytes = asBuffer(dexie, 'Dexie')
  const rrhhBytes = asBuffer(rrhh, 'RRHH')
  const rrhhOfficeBytes = asBuffer(rrhhOffice, 'RRHH interno')
  const fiscalBytes = asBuffer(fiscal, 'Documentos fiscales')
  if (!sqliteBytes.length || !dexieBytes.length || !rrhhBytes.length || !rrhhOfficeBytes.length || !fiscalBytes.length) throw new Error('El respaldo debe incluir SQLite y Dexie')
  if (sqliteBytes.length > MAX_COMPONENT_BYTES || dexieBytes.length > MAX_COMPONENT_BYTES || rrhhBytes.length > MAX_COMPONENT_BYTES || rrhhOfficeBytes.length > MAX_COMPONENT_BYTES || fiscalBytes.length > MAX_COMPONENT_BYTES) {
    throw new Error('Un componente supera el límite de 512 MiB')
  }
  if (!Number.isSafeInteger(Number(dexieSchemaVersion)) || Number(dexieSchemaVersion) < 1) {
    throw new Error('Versión de esquema Dexie inválida')
  }

  const manifest = {
    format: 'MakiPartnerBackup',
    formatVersion: 1,
    createdAt: new Date().toISOString(),
    appVersion: String(appVersion).slice(0, 64),
    dexieSchemaVersion: Number(dexieSchemaVersion),
    components: {
      sqlite: { size: sqliteBytes.length, sha256: sha256(sqliteBytes) },
      dexie: { size: dexieBytes.length, sha256: sha256(dexieBytes) },
      rrhh: { size: rrhhBytes.length, sha256: sha256(rrhhBytes) },
      rrhhOffice: { size: rrhhOfficeBytes.length, sha256: sha256(rrhhOfficeBytes) },
      fiscal: { size: fiscalBytes.length, sha256: sha256(fiscalBytes) }
    }
  }
  const manifestBytes = Buffer.from(JSON.stringify(manifest), 'utf8')
  const length = Buffer.alloc(LENGTH_BYTES)
  length.writeUInt32BE(manifestBytes.length, 0)
  return Buffer.concat([length, manifestBytes, sqliteBytes, dexieBytes, rrhhBytes, rrhhOfficeBytes, fiscalBytes])
}

function createBackupContainer(input, password) {
  const payload = buildPayload(input)
  if (payload.length > MAX_CONTAINER_BYTES) throw new Error('El respaldo supera el límite permitido')

  const salt = crypto.randomBytes(SALT_BYTES)
  const iv = crypto.randomBytes(IV_BYTES)
  const key = deriveKey(password, salt)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(MAGIC)
  const encrypted = Buffer.concat([cipher.update(payload), cipher.final()])
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), encrypted])
}

function decodeComponent(metadata, bytes, name) {
  if (!metadata || !Number.isSafeInteger(metadata.size) || metadata.size <= 0 ||
      metadata.size > MAX_COMPONENT_BYTES ||
      typeof metadata.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(metadata.sha256)) {
    throw new Error(`Componente ${name} inválido`)
  }
  if (bytes.length !== metadata.size || sha256(bytes) !== metadata.sha256) {
    throw new Error(`La integridad del componente ${name} no coincide`)
  }
  return bytes
}

function openBackupContainer(input, password) {
  const container = asBuffer(input, 'Contenedor')
  const headerLength = MAGIC.length + SALT_BYTES + IV_BYTES + TAG_BYTES
  if (container.length <= headerLength || container.length > MAX_CONTAINER_BYTES + headerLength) {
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

  if (plaintext.length < LENGTH_BYTES) throw new Error('Contenido del respaldo inválido')
  const manifestLength = plaintext.readUInt32BE(0)
  if (manifestLength === 0 || manifestLength > 64 * 1024 || LENGTH_BYTES + manifestLength > plaintext.length) {
    throw new Error('Manifiesto de respaldo inválido')
  }

  let manifest
  try {
    manifest = JSON.parse(plaintext.subarray(LENGTH_BYTES, LENGTH_BYTES + manifestLength).toString('utf8'))
  } catch {
    throw new Error('Contenido del respaldo inválido')
  }

  const createdAtIsCanonical = typeof manifest.createdAt === 'string' &&
    Number.isFinite(Date.parse(manifest.createdAt)) &&
    new Date(manifest.createdAt).toISOString() === manifest.createdAt
  if (manifest.format !== 'MakiPartnerBackup' || manifest.formatVersion !== 1 ||
      !Number.isSafeInteger(manifest.dexieSchemaVersion) || manifest.dexieSchemaVersion < 1 ||
      !manifest.components || typeof manifest.components !== 'object' ||
      Array.isArray(manifest.components) || !createdAtIsCanonical ||
      typeof manifest.appVersion !== 'string' || manifest.appVersion.length > 64 ||
      !manifest.components.sqlite || typeof manifest.components.sqlite !== 'object' ||
      !manifest.components.dexie || typeof manifest.components.dexie !== 'object' ||
      (manifest.components.rrhh != null && typeof manifest.components.rrhh !== 'object') ||
      (manifest.components.rrhhOffice != null && typeof manifest.components.rrhhOffice !== 'object') ||
      (manifest.components.fiscal != null && typeof manifest.components.fiscal !== 'object')) {
    throw new Error('Versión o manifiesto de respaldo no compatible')
  }

  const dataOffset = LENGTH_BYTES + manifestLength
  const sqliteSize = manifest.components.sqlite && manifest.components.sqlite.size
  const dexieSize = manifest.components.dexie && manifest.components.dexie.size
  const hasRrhhComponent = Boolean(manifest.components.rrhh)
  const rrhhSize = hasRrhhComponent ? manifest.components.rrhh.size : 0
  const hasOfficeRrhhComponent = Boolean(manifest.components.rrhhOffice)
  const rrhhOfficeSize = hasOfficeRrhhComponent ? manifest.components.rrhhOffice.size : 0
  const hasFiscalComponent = Boolean(manifest.components.fiscal)
  const fiscalSize = hasFiscalComponent ? manifest.components.fiscal.size : 0
  if (!Number.isSafeInteger(sqliteSize) || !Number.isSafeInteger(dexieSize) || !Number.isSafeInteger(rrhhSize) || !Number.isSafeInteger(rrhhOfficeSize) || !Number.isSafeInteger(fiscalSize) ||
      sqliteSize <= 0 || dexieSize <= 0 ||
      sqliteSize > MAX_COMPONENT_BYTES || dexieSize > MAX_COMPONENT_BYTES ||
      rrhhSize > MAX_COMPONENT_BYTES || rrhhOfficeSize > MAX_COMPONENT_BYTES || fiscalSize > MAX_COMPONENT_BYTES ||
      dataOffset + sqliteSize + dexieSize + rrhhSize + rrhhOfficeSize + fiscalSize !== plaintext.length) {
    throw new Error('Tamaño o estructura de componentes inválida')
  }

  const sqliteBytes = plaintext.subarray(dataOffset, dataOffset + sqliteSize)
  const dexieBytes = plaintext.subarray(dataOffset + sqliteSize, dataOffset + sqliteSize + dexieSize)
  const rrhhBytes = hasRrhhComponent
    ? plaintext.subarray(dataOffset + sqliteSize + dexieSize, dataOffset + sqliteSize + dexieSize + rrhhSize)
    : Buffer.from('[]', 'utf8')
  const rrhhOfficeBytes = hasOfficeRrhhComponent
    ? plaintext.subarray(dataOffset + sqliteSize + dexieSize + rrhhSize, dataOffset + sqliteSize + dexieSize + rrhhSize + rrhhOfficeSize)
    : Buffer.from('[]', 'utf8')
  const fiscalBytes = hasFiscalComponent
    ? plaintext.subarray(dataOffset + sqliteSize + dexieSize + rrhhSize + rrhhOfficeSize)
    : Buffer.from('[]', 'utf8')
  return {
    manifest: {
      format: manifest.format,
      formatVersion: manifest.formatVersion,
      createdAt: manifest.createdAt,
      appVersion: manifest.appVersion,
      dexieSchemaVersion: manifest.dexieSchemaVersion
    },
    sqlite: decodeComponent(manifest.components.sqlite, sqliteBytes, 'SQLite'),
    dexie: decodeComponent(manifest.components.dexie, dexieBytes, 'Dexie'),
    rrhh: hasRrhhComponent ? decodeComponent(manifest.components.rrhh, rrhhBytes, 'RRHH') : rrhhBytes,
    rrhhOffice: hasOfficeRrhhComponent ? decodeComponent(manifest.components.rrhhOffice, rrhhOfficeBytes, 'RRHH interno') : rrhhOfficeBytes,
    fiscal: hasFiscalComponent ? decodeComponent(manifest.components.fiscal, fiscalBytes, 'Documentos fiscales') : fiscalBytes
  }
}

module.exports = { createBackupContainer, openBackupContainer }
