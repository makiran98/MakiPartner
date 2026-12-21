'use strict'

const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const FORMAT = 'MakiPartnerRestoreTransaction'
const VERSION = 1
const COMPONENTS = Object.freeze(['sqlite', 'dexie', 'rrhh', 'rrhhOffice', 'fiscal'])
const TERMINAL = new Set(['committed', 'rolled_back'])
const MANIFEST_RE = /^\.restore-transaction-([a-f0-9-]{36})\.json$/

function isUuid(value) {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

function ensureRoot(rootPath, fsImpl) {
  if (typeof rootPath !== 'string' || !path.isAbsolute(rootPath)) {
    throw new TypeError('Directorio userData absoluto requerido')
  }
  fsImpl.mkdirSync(rootPath, { recursive: true, mode: 0o700 })
  const stat = fsImpl.lstatSync(rootPath)
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw new Error('Directorio de transacciones inválido')
  }
  return fsImpl.realpathSync(rootPath)
}

function manifestPath(root, id) {
  if (!isUuid(id)) throw new Error('Identificador de transacción inválido')
  return path.join(root, '.restore-transaction-' + id + '.json')
}

function validateManifest(value, expectedId) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      value.format !== FORMAT || value.version !== VERSION ||
      !isUuid(value.transactionId) ||
      (expectedId && value.transactionId !== expectedId) ||
      !['snapshots_preparing', 'snapshots_ready', 'swapping', 'committed',
        'rolling_back', 'rolled_back', 'needs_recovery'].includes(value.phase) ||
      !value.snapshots || typeof value.snapshots !== 'object' || Array.isArray(value.snapshots) ||
      !Array.isArray(value.installed) ||
      value.installed.some(name => !COMPONENTS.includes(name)) ||
      typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt)) ||
      typeof value.updatedAt !== 'string' || !Number.isFinite(Date.parse(value.updatedAt))) {
    throw new Error('Manifiesto de transacción de restauración inválido')
  }
  for (const name of Object.keys(value.snapshots)) {
    if (!COMPONENTS.includes(name) || !value.snapshots[name] ||
        typeof value.snapshots[name] !== 'object' || Array.isArray(value.snapshots[name])) {
      throw new Error('Snapshot de transacción inválido')
    }
  }
  // Once snapshot preparation is complete, recovery must have a durable
  // snapshot for every component. Never mark a partial rollback as complete.
  const requiresCompleteSnapshots =
    ['snapshots_ready', 'swapping', 'committed'].includes(value.phase) ||
    value.installed.length > 0
  if (requiresCompleteSnapshots &&
      COMPONENTS.some(name => !Object.prototype.hasOwnProperty.call(value.snapshots, name))) {
    throw new Error('Manifiesto de restauración sin snapshots completos')
  }
  return value
}

function writeAtomic(filePath, value, fsImpl) {
  const directory = path.dirname(filePath)
  const temporaryPath = path.join(directory, '.restore-transaction-tmp-' + crypto.randomUUID())
  const bytes = Buffer.from(JSON.stringify(value, null, 2), 'utf8')
  let fd
  try {
    fd = fsImpl.openSync(temporaryPath, 'wx', 0o600)
    fsImpl.writeFileSync(fd, bytes)
    fsImpl.fsyncSync(fd)
    fsImpl.closeSync(fd)
    fd = undefined
    fsImpl.renameSync(temporaryPath, filePath)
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
    try { fsImpl.rmSync(temporaryPath, { force: true }) } catch {}
    throw error
  }
}

function persist(filePath, manifest, fsImpl) {
  const next = Object.freeze({ ...manifest, revision: (manifest.revision || 0) + 1, updatedAt: new Date().toISOString() })
  writeAtomic(filePath, next, fsImpl)
  return next
}

function readManifest(filePath, options = {}) {
  const fsImpl = options.fs || fs
  if (typeof filePath !== 'string' || !path.isAbsolute(filePath) ||
      !MANIFEST_RE.test(path.basename(filePath))) {
    throw new Error('Ruta de manifiesto de transacción inválida')
  }
  const stat = fsImpl.lstatSync(filePath)
  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw new Error('Archivo de manifiesto de transacción inválido')
  }
  const parsed = JSON.parse(fsImpl.readFileSync(filePath, 'utf8'))
  const id = path.basename(filePath).match(MANIFEST_RE)[1]
  return Object.freeze(validateManifest(parsed, id))
}

function validateAdapters(adapters) {
  if (!adapters || typeof adapters !== 'object') throw new TypeError('Adaptadores de restauración requeridos')
  for (const name of COMPONENTS) {
    const adapter = adapters[name]
    if (!adapter || typeof adapter.createSnapshot !== 'function' ||
        typeof adapter.install !== 'function' ||
        typeof adapter.restore !== 'function' ||
        typeof adapter.verifyActive !== 'function') {
      throw new TypeError('Adaptador incompleto para ' + name)
    }
  }
}

function validateSnapshotDescriptor(snapshot, name) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    throw new Error('El snapshot ' + name + ' no produjo un descriptor recuperable')
  }
  // Force a JSON round trip now: recovery must not depend on in-memory values.
  const encoded = JSON.stringify(snapshot)
  if (typeof encoded !== 'string' || encoded.length > 64 * 1024) {
    throw new Error('El descriptor del snapshot ' + name + ' no es persistible')
  }
  return JSON.parse(encoded)
}

async function rollbackManifest(filePath, manifest, adapters, context, fsImpl) {
  let current = manifest
  if (current.phase !== 'rolling_back') {
    current = persist(filePath, { ...current, phase: 'rolling_back' }, fsImpl)
  }
  const errors = []
  for (const name of [...COMPONENTS].reverse()) {
    const snapshot = current.snapshots[name]
    if (!snapshot) continue
    try {
      await adapters[name].restore(snapshot, { ...context, transactionId: current.transactionId, component: name })
      await adapters[name].verifyActive({ ...context, transactionId: current.transactionId, component: name })
    } catch (error) {
      errors.push({ component: name, error })
    }
  }
  if (errors.length) {
    current = persist(filePath, { ...current, phase: 'needs_recovery',
      recoveryErrors: errors.map(item => ({ component: item.component, code: 'RESTORE_ROLLBACK_FAILED' })) }, fsImpl)
    const failure = new Error('La restauración no pudo completar el rollback; la aplicación debe permanecer bloqueada')
    failure.code = 'RESTORE_NEEDS_RECOVERY'
    failure.causes = errors
    throw failure
  }
  current = persist(filePath, { ...current, phase: 'rolled_back', recoveryErrors: [] }, fsImpl)
  return current
}

/**
 * Runs a coordinated restore. Adapters must snapshot the ACTIVE component into
 * durable storage and return a JSON descriptor that can be used after restart.
 * No component is installed until all five snapshots have been persisted.
 */
async function runRestoreTransaction(options) {
  const fsImpl = options.fs || fs
  const root = ensureRoot(options.userDataPath, fsImpl)
  validateAdapters(options.adapters)
  if (typeof options.stagingPath !== 'string' || !path.isAbsolute(options.stagingPath)) {
    throw new TypeError('Ruta absoluta de staging requerida')
  }
  const stagingStat = fsImpl.lstatSync(options.stagingPath)
  if (!stagingStat.isDirectory() || stagingStat.isSymbolicLink() ||
      !path.basename(options.stagingPath).startsWith('.restore-staging-')) {
    throw new Error('Directorio de staging de restauración inválido')
  }
  const stagingRoot = fsImpl.realpathSync(options.stagingPath)
  const relativeStaging = path.relative(root, stagingRoot)
  if (path.isAbsolute(relativeStaging) || relativeStaging === '..' ||
      relativeStaging.startsWith('..' + path.sep)) {
    throw new Error('El staging debe permanecer dentro del directorio userData')
  }
  const transactionId = options.transactionId || crypto.randomUUID()
  const filePath = manifestPath(root, transactionId)
  const now = new Date().toISOString()
  let manifest = {
    format: FORMAT, version: VERSION, transactionId,
    phase: 'snapshots_preparing', revision: 0,
    createdAt: now, updatedAt: now, snapshots: {}, installed: [], recoveryErrors: []
  }
  const fd = fsImpl.openSync(filePath, 'wx', 0o600)
  try {
    fsImpl.writeFileSync(fd, Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'))
    fsImpl.fsyncSync(fd)
  } finally {
    fsImpl.closeSync(fd)
  }
  const context = { userDataPath: root, stagingPath: stagingRoot }
  try {
    for (const name of COMPONENTS) {
      const snapshot = await options.adapters[name].createSnapshot({
        ...context, transactionId, component: name
      })
      manifest = persist(filePath, {
        ...manifest,
        snapshots: { ...manifest.snapshots, [name]: validateSnapshotDescriptor(snapshot, name) }
      }, fsImpl)
    }
    manifest = persist(filePath, { ...manifest, phase: 'snapshots_ready' }, fsImpl)
    manifest = persist(filePath, { ...manifest, phase: 'swapping' }, fsImpl)
    for (const name of COMPONENTS) {
      await options.adapters[name].install(options.stagingPath, manifest.snapshots[name], {
        ...context, transactionId, component: name
      })
      await options.adapters[name].verifyActive({
        ...context, transactionId, component: name
      })
      // Recovery deliberately restores ALL snapshots, not just this list:
      // a crash can occur after install() but before this durable update.
      manifest = persist(filePath, {
        ...manifest, installed: [...manifest.installed, name]
      }, fsImpl)
    }
    manifest = persist(filePath, { ...manifest, phase: 'committed' }, fsImpl)
    return Object.freeze({ transactionId, phase: manifest.phase, manifestPath: filePath })
  } catch (error) {
    try {
      await rollbackManifest(filePath, manifest, options.adapters, context, fsImpl)
    } catch (rollbackError) {
      error.rollbackError = rollbackError
    }
    throw error
  }
}

/**
 * Startup recovery is fail-closed: every non-terminal transaction is rolled
 * back from its durable snapshots before callers unlock/open application data.
 * Adapters must make restore() idempotent.
 */
async function recoverRestoreTransactions(userDataPath, adapters, options = {}) {
  const fsImpl = options.fs || fs
  const root = ensureRoot(userDataPath, fsImpl)
  validateAdapters(adapters)
  const pending = fsImpl.readdirSync(root)
    .filter(name => MANIFEST_RE.test(name))
    .map(name => path.join(root, name))
  const results = []
  for (const filePath of pending) {
    const manifest = readManifest(filePath, { fs: fsImpl })
    if (TERMINAL.has(manifest.phase)) continue
    const recovered = await rollbackManifest(filePath, manifest, adapters, {
      userDataPath: root,
      stagingPath: null
    }, fsImpl)
    results.push({ transactionId: recovered.transactionId, phase: recovered.phase })
  }
  return results
}

module.exports = {
  COMPONENTS,
  readManifest,
  runRestoreTransaction,
  recoverRestoreTransactions
}
