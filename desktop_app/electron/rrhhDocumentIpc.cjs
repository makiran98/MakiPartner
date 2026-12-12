'use strict'

const { validateUploadBuffer, validateRrhhDocumentMetadata } = require('./secureUpload.cjs')

function registerRrhhDocumentIpc({ ipcMain, db, storage, requireLocalRole, registerMainFrameHandler }) {
  if (!db || !storage || typeof requireLocalRole !== 'function' ||
      typeof registerMainFrameHandler !== 'function') {
    throw new TypeError('Dependencias IPC de documentos RRHH inválidas')
  }

  function resolveTarget(event, employeeId, allowInactive = false) {
    const session = requireLocalRole(event, ['jefe', 'empleado_full'])
    if (session.role === 'empleado_full') {
      const identity = db.getMyRrhhIdentity(session.userId)
      if (!identity || identity.status !== 'active') throw new Error('RRHH_IDENTITY_REQUIRED')
      if (employeeId && employeeId !== identity.employee_id) throw new Error('RRHH_DOCUMENT_SCOPE_DENIED')
      return { companyId: identity.company_id, employeeId: identity.employee_id, actor: session }
    }
    if (typeof employeeId !== 'string' || !employeeId) throw new Error('RRHH_EMPLOYEE_REQUIRED')
    const identity = db.getRrhhIdentities().find(item =>
      item.employee_id === employeeId && (allowInactive || item.status === 'active'))
    if (!identity) throw new Error('RRHH_IDENTITY_NOT_FOUND')
    return { companyId: identity.company_id, employeeId: identity.employee_id, actor: session }
  }

  function authorizeDocument(event, documentId) {
    const record = storage.read(documentId)
    const target = resolveTarget(event, record.metadata.employeeId, true)
    if (String(target.companyId) !== String(record.metadata.companyId) ||
        target.employeeId !== record.metadata.employeeId) {
      throw new Error('RRHH_DOCUMENT_SCOPE_DENIED')
    }
    return { record, target }
  }

  registerMainFrameHandler(ipcMain, 'rrhh:uploadDocument', (event, input) => {
    if (!input || typeof input !== 'object') throw new Error('RRHH_DOCUMENT_INPUT_INVALID')
    const target = resolveTarget(event, input.employeeId)
    validateRrhhDocumentMetadata(input.fileName, input.category, input.mimeType)
    const buffer = validateUploadBuffer(input.buffer)
    const metadata = storage.save({
      companyId: target.companyId,
      employeeId: target.employeeId,
      fileName: input.fileName,
      category: input.category,
      mimeType: input.mimeType,
      buffer
    })
    db.logAudit(target.actor.userId, target.actor.name, 'subir_documento_laboral', 'Recursos Humanos',
      JSON.stringify({ documentId: metadata.id, employeeId: target.employeeId, companyId: target.companyId, category: metadata.category }))
    return metadata
  })

  registerMainFrameHandler(ipcMain, 'rrhh:listDocuments', (event, employeeId) => {
    const target = resolveTarget(event, employeeId, true)
    return storage.list({ companyId: target.companyId, employeeId: target.employeeId })
  })

  registerMainFrameHandler(ipcMain, 'rrhh:readDocument', (event, documentId) => {
    const { record } = authorizeDocument(event, documentId)
    return {
      metadata: record.metadata,
      buffer: Uint8Array.from(record.buffer)
    }
  })

  registerMainFrameHandler(ipcMain, 'rrhh:deleteDocument', (event, documentId) => {
    const actor = requireLocalRole(event, ['jefe'])
    const { record } = authorizeDocument(event, documentId)
    const removed = storage.remove(documentId)
    if (removed) db.logAudit(actor.userId, actor.name, 'eliminar_documento_laboral', 'Recursos Humanos',
      JSON.stringify({ documentId, employeeId: record.metadata.employeeId, companyId: record.metadata.companyId }))
    return removed
  })
}

module.exports = { registerRrhhDocumentIpc }
