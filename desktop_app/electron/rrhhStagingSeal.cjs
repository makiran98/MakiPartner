'use strict'

const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { verifyRestoreStaging, validateRrhhBackupDocuments } = require('./restoreStaging.cjs')
const { prepareEncryptedRrhhSnapshot } = require('./rrhhRestoreStaging.cjs')
const { createRrhhDocumentStore } = require('./rrhhDocumentStore.cjs')
const { inventoryRestoreTree, verifyRestoreTree } = require('./restoreTreeIntegrity.cjs')

const DESCRIPTOR = 'MakiPartnerEncryptedRrhhStage'

function sha256(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex')
}

function writeAtomic(filePath, bytes, fsImpl) {
  const temporary = filePath + '.' + crypto.randomUUID() + '.tmp'
  let fd
  try {
    fd = fsImpl.openSync(temporary, 'wx', 0o600)
    fsImpl.writeFileSync(fd, bytes)
    fsImpl.fsyncSync(fd)
    fsImpl.closeSync(fd)
    fd = undefined
    fsImpl.renameSync(temporary, filePath)
  } catch (error) {
    if (fd !== undefined) {
      try { fsImpl.closeSync(fd) } catch {}
    }
    try { fsImpl.rmSync(temporary, { force: true }) } catch {}
    throw error
  }
}

function sealStagedRrhh(stagingPath, safeStorage, options = {}) {
  const fsImpl = options.fs || fs
  const pathImpl = options.path || path
  const verified = verifyRestoreStaging(stagingPath, { fs: fsImpl })
  const root = fsImpl.realpathSync(stagingPath)
  const sourcePath = pathImpl.join(root, 'rrhh.stage')
  const documents = JSON.parse(fsImpl.readFileSync(sourcePath, 'utf8'))
  const validation = validateRrhhBackupDocuments(documents)
  const snapshot = prepareEncryptedRrhhSnapshot(root, documents, safeStorage, { fs: fsImpl })
  let descriptorCommitted = false
  try {
    const snapshotFiles = inventoryRestoreTree(snapshot.snapshotRoot, { fs: fsImpl, path: pathImpl })
    const descriptor = {
      format: DESCRIPTOR,
      version: 1,
      snapshotDirectory: 'rrhh-encrypted-snapshot',
      documentCount: validation.documentCount,
      totalBytes: validation.totalBytes,
      files: snapshotFiles
    }
    const descriptorBytes = Buffer.from(JSON.stringify(descriptor), 'utf8')
    writeAtomic(sourcePath, descriptorBytes, fsImpl)
    descriptorCommitted = true
    const manifest = {
      ...verified.manifest,
      components: {
        ...verified.manifest.components,
        rrhh: {
          fileName: 'rrhh.stage',
          size: descriptorBytes.length,
          sha256: sha256(descriptorBytes)
        }
      },
      rrhhSnapshot: {
        directory: 'rrhh-encrypted-snapshot',
        files: snapshotFiles
      }
    }
    const manifestPath = pathImpl.join(root, 'staging-manifest.json')
    writeAtomic(manifestPath, Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'), fsImpl)
    verifyRestoreStaging(stagingPath, { fs: fsImpl })
    return Object.freeze({ descriptor: Object.freeze(descriptor), snapshot })
  } catch (error) {
    // Before descriptor replacement, remove a partial snapshot. Afterwards keep
    // it: the descriptor may already reference it and recovery must fail closed.
    if (!descriptorCommitted) {
      try { fsImpl.rmSync(snapshot.snapshotRoot, { recursive: true, force: true }) } catch {}
    }
    throw error
  }
}

function validateSealedStagedRrhh(stagingPath, safeStorage, options = {}) {
  const fsImpl = options.fs || fs
  const pathImpl = options.path || path
  const verified = verifyRestoreStaging(stagingPath, { fs: fsImpl })
  const root = fsImpl.realpathSync(stagingPath)
  const descriptor = JSON.parse(fsImpl.readFileSync(pathImpl.join(root, 'rrhh.stage'), 'utf8'))
  if (!descriptor || descriptor.format !== DESCRIPTOR || descriptor.version !== 1 ||
      descriptor.snapshotDirectory !== 'rrhh-encrypted-snapshot' || !Array.isArray(descriptor.files) ||
      !Number.isSafeInteger(descriptor.documentCount) || descriptor.documentCount < 0 ||
      !Number.isSafeInteger(descriptor.totalBytes) || descriptor.totalBytes < 0) {
    throw new Error('Descriptor de snapshot cifrado RRHH inválido')
  }
  const snapshotRoot = pathImpl.join(root, descriptor.snapshotDirectory)
  const manifestInventory = verified.manifest.rrhhSnapshot
  if (!manifestInventory || manifestInventory.directory !== descriptor.snapshotDirectory ||
      JSON.stringify(manifestInventory.files) !== JSON.stringify(descriptor.files)) {
    throw new Error('Inventario de snapshot RRHH no coincide con el manifiesto')
  }
  verifyRestoreTree(snapshotRoot, descriptor.files, { fs: fsImpl, path: pathImpl })
  const stat = fsImpl.lstatSync(snapshotRoot)
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Snapshot cifrado RRHH inválido')
  const store = createRrhhDocumentStore({
    app: { getPath: () => snapshotRoot },
    safeStorage,
    fsImpl
  })
  const documents = store.exportAll()
  const validation = validateRrhhBackupDocuments(documents)
  if (validation.documentCount !== descriptor.documentCount ||
      validation.totalBytes !== descriptor.totalBytes) {
    throw new Error('Integridad del snapshot cifrado RRHH inválida')
  }
  return Object.freeze({ ok: true, ...validation, encrypted: true, staging: verified.manifest })
}

module.exports = { sealStagedRrhh, validateSealedStagedRrhh }
