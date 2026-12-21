'use strict'

const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const FORMAT = 'MakiPartnerRestoreJournal'
const VERSION = 1
const PHASES = Object.freeze([
  'prepared',
  'snapshots_ready',
  'swapping',
  'sqlite_swapped',
  'dexie_swapped',
  'rrhh_swapped',
  'committed',
  'rolling_back',
  'rolled_back',
  'needs_recovery'
])
const TRANSITIONS = Object.freeze({
  prepared: ['snapshots_ready', 'rolling_back', 'needs_recovery'],
  snapshots_ready: ['swapping', 'rolling_back', 'needs_recovery'],
  swapping: ['sqlite_swapped', 'rolling_back', 'needs_recovery'],
  sqlite_swapped: ['dexie_swapped', 'rolling_back', 'needs_recovery'],
  dexie_swapped: ['rrhh_swapped', 'rolling_back', 'needs_recovery'],
  rrhh_swapped: ['committed', 'rolling_back', 'needs_recovery'],
  committed: [],
  rolling_back: ['rolled_back', 'needs_recovery'],
  rolled_back: [],
  needs_recovery: ['rolling_back']
})
const JOURNAL_RE = /^\.restore-journal-([a-f0-9-]{36})\.json$/

function isUuid(value) {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

function journalPath(root, transactionId) {
  if (!isUuid(transactionId)) throw new Error('Identificador de restauración inválido')
  return path.join(root, `.restore-journal-${transactionId}.json`)
}

function ensureRoot(userDataPath, fsImpl) {
  if (typeof userDataPath !== 'string' || !path.isAbsolute(userDataPath)) {
    throw new TypeError('Directorio userData absoluto requerido')
  }
  fsImpl.mkdirSync(userDataPath, { recursive: true, mode: 0o700 })
  const stat = fsImpl.lstatSync(userDataPath)
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Directorio de journal inválido')
  return fsImpl.realpathSync(userDataPath)
}

function validateJournal(value, expectedId) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      value.format !== FORMAT || value.version !== VERSION ||
      !isUuid(value.transactionId) || (expectedId && value.transactionId !== expectedId) ||
      !PHASES.includes(value.phase) ||
      typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt)) ||
      typeof value.updatedAt !== 'string' || !Number.isFinite(Date.parse(value.updatedAt)) ||
      !Number.isSafeInteger(value.revision) || value.revision < 0 ||
      (value.errorCode !== null && (typeof value.errorCode !== 'string' || !/^[A-Z0-9_]{1,64}$/.test(value.errorCode)))) {
    throw new Error('Journal de restauración inválido')
  }
  return value
}

function writeAtomic(filePath, value, fsImpl) {
  const directory = path.dirname(filePath)
  const tempPath = path.join(directory, `.restore-journal-tmp-${crypto.randomUUID()}`)
  const bytes = Buffer.from(JSON.stringify(value, null, 2), 'utf8')
  let fd
  try {
    fd = fsImpl.openSync(tempPath, 'wx', 0o600)
    fsImpl.writeFileSync(fd, bytes)
    fsImpl.fsyncSync(fd)
    fsImpl.closeSync(fd)
    fd = undefined
    fsImpl.renameSync(tempPath, filePath)
    try {
      const dirFd = fsImpl.openSync(directory, 'r')
      try { fsImpl.fsyncSync(dirFd) } finally { fsImpl.closeSync(dirFd) }
    } catch (error) {
      if (process.platform !== 'win32') throw error
    }
  } catch (error) {
    if (fd !== undefined) {
      try { fsImpl.closeSync(fd) } catch {}
    }
    try { fsImpl.rmSync(tempPath, { force: true }) } catch {}
    throw error
  }
}

function createRestoreJournal(userDataPath, options = {}) {
  const fsImpl = options.fs || fs
  const root = ensureRoot(userDataPath, fsImpl)
  const transactionId = options.transactionId || crypto.randomUUID()
  if (!isUuid(transactionId)) throw new Error('Identificador de restauración inválido')
  const filePath = journalPath(root, transactionId)
  const now = new Date().toISOString()
  const journal = Object.freeze({
    format: FORMAT,
    version: VERSION,
    transactionId,
    phase: 'prepared',
    revision: 0,
    createdAt: now,
    updatedAt: now,
    errorCode: null
  })
  const fd = fsImpl.openSync(filePath, 'wx', 0o600)
  try {
    fsImpl.writeFileSync(fd, Buffer.from(JSON.stringify(journal, null, 2), 'utf8'))
    fsImpl.fsyncSync(fd)
  } finally {
    fsImpl.closeSync(fd)
  }
  try {
    const dirFd = fsImpl.openSync(root, 'r')
    try { fsImpl.fsyncSync(dirFd) } finally { fsImpl.closeSync(dirFd) }
  } catch (error) {
    if (process.platform !== 'win32') throw error
  }
  return Object.freeze({ path: filePath, journal })
}

function readRestoreJournal(filePath, options = {}) {
  const fsImpl = options.fs || fs
  if (typeof filePath !== 'string' || !path.isAbsolute(filePath) ||
      !JOURNAL_RE.test(path.basename(filePath))) throw new Error('Ruta de journal inválida')
  const stat = fsImpl.lstatSync(filePath)
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Archivo de journal inválido')
  const parsed = JSON.parse(fsImpl.readFileSync(filePath, 'utf8'))
  const id = path.basename(filePath).match(JOURNAL_RE)[1]
  return Object.freeze(validateJournal(parsed, id))
}

function advanceRestoreJournal(filePath, nextPhase, options = {}) {
  const fsImpl = options.fs || fs
  if (!PHASES.includes(nextPhase)) throw new Error('Fase de restauración desconocida')
  const current = readRestoreJournal(filePath, { fs: fsImpl })
  if (!TRANSITIONS[current.phase].includes(nextPhase)) {
    throw new Error(`Transición de restauración no permitida: ${current.phase} -> ${nextPhase}`)
  }
  const errorCode = options.errorCode === undefined ? null : options.errorCode
  if (errorCode !== null && (typeof errorCode !== 'string' || !/^[A-Z0-9_]{1,64}$/.test(errorCode))) {
    throw new Error('Código de error de restauración inválido')
  }
  const next = Object.freeze({
    ...current,
    phase: nextPhase,
    revision: current.revision + 1,
    updatedAt: new Date().toISOString(),
    errorCode
  })
  writeAtomic(filePath, next, fsImpl)
  return Object.freeze(next)
}

function findPendingRestoreJournals(userDataPath, options = {}) {
  const fsImpl = options.fs || fs
  const root = ensureRoot(userDataPath, fsImpl)
  return fsImpl.readdirSync(root)
    .filter(name => JOURNAL_RE.test(name))
    .map(name => readRestoreJournal(path.join(root, name), { fs: fsImpl }))
    .filter(journal => !['committed', 'rolled_back'].includes(journal.phase))
}

module.exports = {
  PHASES,
  createRestoreJournal,
  readRestoreJournal,
  advanceRestoreJournal,
  findPendingRestoreJournals
}
