'use strict'
const { validateUploadBuffer, validateRrhhDocumentMetadata } = require('./secureUpload.cjs')

function registerRrhhOfficeDocumentIpc({ ipcMain, db, storage, requireLocalRole, registerMainFrameHandler }) {
  if (!db || typeof db.logAudit !== 'function' || !storage || typeof requireLocalRole !== 'function' || typeof registerMainFrameHandler !== 'function') throw new TypeError('Dependencias IPC de documentos internos inválidas')
  const authorize = (event, employeeId) => {
    requireLocalRole(event, ['jefe'])
    const id = Number(employeeId)
    if (!Number.isSafeInteger(id) || id <= 0 || String(employeeId) !== String(id)) throw new Error('RRHH_INTERNAL_EMPLOYEE_INVALID')
    return id
  }
  registerMainFrameHandler(ipcMain, 'rrhh:uploadOfficeDocument', (event, input) => {
    if (!input || typeof input !== 'object') throw new Error('RRHH_INTERNAL_DOCUMENT_INPUT_INVALID')
    const employeeId = authorize(event, input.employeeId)
    validateRrhhDocumentMetadata(input.fileName, input.category, input.mimeType)
    const saved = storage.save({ employeeId, fileName: input.fileName, category: input.category, mimeType: input.mimeType, buffer: validateUploadBuffer(input.buffer) })
    const actor = requireLocalRole(event, ['jefe'])
    db.logAudit(actor.userId, actor.name, 'subir_documento_personal_interno', 'RRHH interno', JSON.stringify({ employeeId, documentId: saved.id, category: saved.category }))
    return saved
  })
  registerMainFrameHandler(ipcMain, 'rrhh:listOfficeDocuments', (event, employeeId) => storage.list(authorize(event, employeeId)))
  registerMainFrameHandler(ipcMain, 'rrhh:readOfficeDocument', (event, input) => {
    if (!input || typeof input !== 'object') throw new Error('RRHH_INTERNAL_DOCUMENT_INPUT_INVALID')
    const result = storage.read(authorize(event, input.employeeId), input.documentId)
    return { metadata: result.metadata, buffer: Uint8Array.from(result.buffer) }
  })
  registerMainFrameHandler(ipcMain, 'rrhh:deleteOfficeDocument', (event, input) => {
    if (!input || typeof input !== 'object') throw new Error('RRHH_INTERNAL_DOCUMENT_INPUT_INVALID')
    const employeeId = authorize(event, input.employeeId)
    const actor = requireLocalRole(event, ['jefe'])
    const removed = storage.remove(employeeId, input.documentId)
    if (removed) db.logAudit(actor.userId, actor.name, 'eliminar_documento_personal_interno', 'RRHH interno', JSON.stringify({ employeeId, documentId: input.documentId }))
    return removed
  })
}
module.exports = { registerRrhhOfficeDocumentIpc }
