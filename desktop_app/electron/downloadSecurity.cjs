'use strict'

const fs = require('fs')
const path = require('path')
const { URL } = require('url')

const ALLOWED_EXTERNAL_HOSTS = new Set([
  'www.sri.gob.ec',
  'www.dgi.gov.py',
  'www.sat.gob.mx',
  'www.sunat.gob.pe',
  'www.dian.gov.co'
])

function isAllowedExternalUrl(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' &&
      !url.username && !url.password &&
      (url.port === '' || url.port === '443') &&
      ALLOWED_EXTERNAL_HOSTS.has(url.hostname.toLowerCase())
  } catch {
    return false
  }
}

function sanitizeDownloadFileName(value) {
  if (value == null || value === '') return 'archivo_descargado'
  if (typeof value !== 'string') throw new TypeError('Nombre de archivo inválido')
  const name = value.trim()
  if (!name || name.length > 180 || name === '.' || name === '..' ||
      /[\\\/:\x00-\x1f\x7f]/.test(name) || pathHasTraversalSegment(name) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) {
    throw new Error('Nombre de archivo no permitido')
  }
  return name
}

function pathHasTraversalSegment(value) {
  return value.split(/[\\/]/).some(segment => segment === '.' || segment === '..')
}


function saveDownloadedFile(downloadsDir, fileName, data, fsApi = fs) {
  if (!Buffer.isBuffer(data) && !(data instanceof Uint8Array)) throw new TypeError('Contenido descargado inválido')
  const safeName = sanitizeDownloadFileName(fileName)
  const extension = path.extname(safeName)
  const base = path.basename(safeName, extension)

  for (let counter = 0; counter < 1000; counter++) {
    const candidate = counter === 0 ? safeName : `${base} (${counter})${extension}`
    const finalPath = path.join(downloadsDir, candidate)
    let descriptor
    let created = false
    try {
      // O_EXCL prevents overwriting files and following pre-existing symlinks,
      // including a symlink created between a prior existsSync and write.
      descriptor = fsApi.openSync(finalPath, 'wx', 0o600)
      created = true
      fsApi.writeFileSync(descriptor, data)
      fsApi.fsyncSync(descriptor)
      fsApi.closeSync(descriptor)
      descriptor = undefined
      return finalPath
    } catch (error) {
      if (descriptor !== undefined) {
        try { fsApi.closeSync(descriptor) } catch {}
      }
      if (created) {
        try { fsApi.unlinkSync(finalPath) } catch {}
      }
      if (error && error.code === 'EEXIST') continue
      throw error
    }
  }
  throw new Error('No se pudo encontrar un nombre de archivo disponible')
}

module.exports = { isAllowedExternalUrl, sanitizeDownloadFileName, saveDownloadedFile }
