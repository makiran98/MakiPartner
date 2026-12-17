'use strict'
const { validateUploadBuffer, validateRrhhDocumentMetadata } = require('./secureUpload.cjs')

function registerRrhhOfficeDocumentIpc({ ipcMain, storage, requireLocalRole, registerMainFrameHandler }) {
  if (!storage || typeof requireLocalRole !== 'function' || typeof registerMainFrameHandler !== 'function') throw new TypeError('Dependencias IPC de documentos internos inválidas')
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
    return storage.save({ employeeId, fileName: input.fileName, category: input.category, mimeType: input.mimeType, buffer: validateUploadBuffer(input.buffer) })
  })
  registerMainFrameHandler(ipcMain, 'rrhh:listOfficeDocuments', (event, employeeId) => storage.list(authorize(event, employeeId)))
  registerMainFrameHandler(ipcMain, 'rrhh:readOfficeDocument', (event, input) => {
    if (!input || typeof input !== 'object') throw new Error('RRHH_INTERNAL_DOCUMENT_INPUT_INVALID')
    const result = storage.read(authorize(event, input.employeeId), input.documentId)
    return { metadata: result.metadata, buffer: Uint8Array.from(result.buffer) }
  })
  registerMainFrameHandler(ipcMain, 'rrhh:deleteOfficeDocument', (event, input) => {
    if (!input || typeof input !== 'object') throw new Error('RRHH_INTERNAL_DOCUMENT_INPUT_INVALID')
    return storage.remove(authorize(event, input.employeeId), input.documentId)
  })
}
module.exports = { registerRrhhOfficeDocumentIpc }
