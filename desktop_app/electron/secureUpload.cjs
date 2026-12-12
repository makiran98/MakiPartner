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
  const validSegment = value => (typeof value === 'string' || typeof value === 'number') &&
    /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(String(value))
  if (!validSegment(empresaId) || !validSegment(empleadoId)) {
    throw new Error('Ámbito de expediente laboral inválido.')
  }
  return ['RRHH', `empresa-${empresaId}`, `empleado-${empleadoId}`]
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

module.exports = { MAX_UPLOAD_BYTES, validateUploadFileName, normalizeUploadSubPath, validateUploadBuffer, validateRrhhDocumentScope }
