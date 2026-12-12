'use strict'

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024

function validateUploadFileName(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 180) {
    throw new Error('Nombre de archivo inválido.')
  }
  if (value !== value.trim() || value === '.' || value === '..' ||
      /[\/\\<>:"|?*\x00-\x1f]/.test(value) ||
      /[. ]$/.test(value) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(value)) {
    throw new Error('El nombre de archivo contiene caracteres o rutas no permitidos.')
  }
  return value
}

function normalizeUploadSubPath(value) {
  if (typeof value !== 'string' || value.length > 1024 || /^[\/\\]/.test(value)) {
    throw new Error('Ruta de destino inválida.')
  }
  if (!value) return []
  const parts = value.split(/[\/\\]+/)
  if (parts.some(part => !part || part === '.' || part === '..' ||
      part.length > 120 || /[<>:"|?*\x00-\x1f]/.test(part))) {
    throw new Error('La ruta contiene segmentos no permitidos.')
  }
  return parts
}

function validateRrhhDocumentScope(empresaId, empleadoId) {
  const validSegment = value => {
    if (typeof value === 'number' && (!Number.isSafeInteger(value) || value < 0)) return false
    if (typeof value !== 'string' && typeof value !== 'number') return false
    const segment = String(value)
    return segment === segment.trim() && /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(segment)
  }
  if (!validSegment(empresaId) || !validSegment(empleadoId)) {
    throw new Error('Ámbito de expediente laboral inválido.')
  }
  return ['RRHH', `empresa-${empresaId}`, `empleado-${empleadoId}`]
}

const RRHH_DOCUMENT_TYPES = Object.freeze({
  '.pdf': new Set(['application/pdf']),
  '.doc': new Set(['application/msword']),
  '.docx': new Set(['application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  '.jpg': new Set(['image/jpeg']),
  '.jpeg': new Set(['image/jpeg']),
  '.png': new Set(['image/png']),
})
const RRHH_DOCUMENT_CATEGORIES = new Set(['contratos', 'certificados', 'documentos', 'identificacion'])

function validateRrhhDocumentMetadata(fileName, category, mimeType) {
  const safeName = validateUploadFileName(fileName)
  if (typeof category !== 'string' || !RRHH_DOCUMENT_CATEGORIES.has(category)) {
    throw new Error('Categoría de documento laboral no permitida.')
  }
  const extension = require('path').extname(safeName).toLowerCase()
  const allowedMimeTypes = RRHH_DOCUMENT_TYPES[extension]
  if (!allowedMimeTypes || typeof mimeType !== 'string' || !allowedMimeTypes.has(mimeType.toLowerCase())) {
    throw new Error('El tipo de archivo no está permitido o no coincide con su extensión.')
  }
  return { fileName: safeName, category, extension, mimeType: mimeType.toLowerCase() }
}

function validateUploadBuffer(value) {
  let buffer
  if (Buffer.isBuffer(value)) buffer = value
  else if (value instanceof ArrayBuffer) buffer = Buffer.from(value)
  else if (ArrayBuffer.isView(value)) buffer = Buffer.from(value.buffer, value.byteOffset, value.byteLength)
  else throw new Error('Contenido binario inválido.')
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('El archivo debe pesar entre 1 byte y ' + (MAX_UPLOAD_BYTES / 1024 / 1024) + ' MB.')
  }
  return buffer
}

module.exports = { MAX_UPLOAD_BYTES, validateUploadFileName, normalizeUploadSubPath, validateUploadBuffer, validateRrhhDocumentScope, validateRrhhDocumentMetadata }
