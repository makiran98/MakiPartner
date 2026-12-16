'use strict'

const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

function hashFile(filePath, fsImpl) {
  return crypto.createHash('sha256').update(fsImpl.readFileSync(filePath)).digest('hex')
}

function inventoryRestoreTree(rootPath, options = {}) {
  const fsImpl = options.fs || fs
  const pathImpl = options.path || path
  const rootStat = fsImpl.lstatSync(rootPath)
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
    throw new Error('Directorio de snapshot inválido')
  }
  const root = fsImpl.realpathSync(rootPath)
  const entries = []
  const visit = (directory, relativeDirectory) => {
    for (const entry of fsImpl.readdirSync(directory, { withFileTypes: true })) {
      const absolute = pathImpl.join(directory, entry.name)
      const relative = relativeDirectory ? pathImpl.join(relativeDirectory, entry.name) : entry.name
      const stat = fsImpl.lstatSync(absolute)
      if (stat.isSymbolicLink()) throw new Error('Enlace simbólico no permitido en snapshot')
      if (stat.isDirectory()) {
        visit(absolute, relative)
      } else if (stat.isFile()) {
        const normalized = relative.split(pathImpl.sep).join('/')
        if (!normalized || normalized.startsWith('/') || normalized.split('/').some(part => !part || part === '.' || part === '..')) {
          throw new Error('Ruta de archivo de snapshot inválida')
        }
        entries.push({
          path: normalized,
          size: stat.size,
          sha256: hashFile(absolute, fsImpl)
        })
      } else {
        throw new Error('Tipo de archivo no permitido en snapshot')
      }
    }
  }
  visit(root, '')
  entries.sort((a, b) => a.path.localeCompare(b.path))
  return Object.freeze(entries.map(entry => Object.freeze(entry)))
}

function verifyRestoreTree(rootPath, expectedEntries, options = {}) {
  if (!Array.isArray(expectedEntries)) throw new Error('Inventario de snapshot inválido')
  const actual = inventoryRestoreTree(rootPath, options)
  if (actual.length !== expectedEntries.length) throw new Error('Cantidad de archivos del snapshot no coincide')
  const expected = [...expectedEntries].sort((a, b) => String(a.path).localeCompare(String(b.path)))
  for (let index = 0; index < expected.length; index += 1) {
    const item = expected[index]
    if (!item || typeof item.path !== 'string' || !Number.isSafeInteger(item.size) ||
        item.size < 0 || typeof item.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(item.sha256)) {
      throw new Error('Entrada de inventario de snapshot inválida')
    }
    const found = actual[index]
    if (!found || found.path !== item.path || found.size !== item.size || found.sha256 !== item.sha256) {
      throw new Error('Integridad del snapshot cifrado inválida')
    }
  }
  return Object.freeze({ ok: true, fileCount: actual.length })
}

module.exports = { inventoryRestoreTree, verifyRestoreTree }
