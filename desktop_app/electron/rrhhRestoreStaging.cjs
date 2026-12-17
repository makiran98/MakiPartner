'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { createRrhhDocumentStore } = require('./rrhhDocumentStore.cjs')
const { validateRrhhBackupDocuments } = require('./restoreStaging.cjs')

function canonicalDocuments(documents) {
  return documents.map(document => ({
    companyId: String(document.companyId),
    employeeId: String(document.employeeId),
    fileName: document.fileName,
    category: document.category,
    mimeType: document.mimeType,
    buffer: Buffer.from(document.buffer, 'base64').toString('base64')
  })).sort((a, b) => {
    const left = [a.companyId, a.employeeId, a.fileName, a.category, a.mimeType, a.buffer].join('\\0')
    const right = [b.companyId, b.employeeId, b.fileName, b.category, b.mimeType, b.buffer].join('\\0')
    return left.localeCompare(right)
  })
}

/**
 * Builds an encrypted RRHH snapshot in a transaction-private directory.
 * It never reads the active RRHH store or changes active files.
 * The plaintext rrhh.stage source remains owned by the outer staging transaction
 * until a journaled commit/cleanup phase is implemented.
 */
function prepareEncryptedRrhhSnapshot(stagingPath, documents, safeStorage, options = {}) {
  const fsImpl = options.fs || fs
  if (typeof stagingPath !== 'string' || !path.isAbsolute(stagingPath)) {
    throw new TypeError('Ruta absoluta de staging requerida')
  }
  const stagingStat = fsImpl.lstatSync(stagingPath)
  if (!stagingStat.isDirectory() || stagingStat.isSymbolicLink()) {
    throw new Error('Directorio de staging RRHH inválido')
  }
  const validation = validateRrhhBackupDocuments(documents)
  if (!validation.ok) throw new Error('Preflight RRHH requerido')
  const snapshotRoot = path.join(stagingPath, 'rrhh-encrypted-snapshot')
  if (fsImpl.existsSync(snapshotRoot)) throw new Error('El snapshot RRHH ya existe')
  fsImpl.mkdirSync(snapshotRoot, { mode: 0o700 })
  try {
    const store = createRrhhDocumentStore({
      app: { getPath: () => snapshotRoot },
      safeStorage,
      fsImpl
    })
    const imported = store.importAll(documents)
    const exported = store.exportAll()
    if (imported.length !== validation.documentCount ||
        JSON.stringify(canonicalDocuments(exported)) !== JSON.stringify(canonicalDocuments(documents))) {
      throw new Error('Verificación del snapshot cifrado RRHH fallida')
    }
    return Object.freeze({
      snapshotRoot,
      documentCount: imported.length,
      totalBytes: validation.totalBytes
    })
  } catch (error) {
    fsImpl.rmSync(snapshotRoot, { recursive: true, force: true })
    throw error
  }
}

module.exports = { prepareEncryptedRrhhSnapshot }
