import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { registerRrhhDocumentIpc } = require('./rrhhDocumentIpc.cjs')

function harness(role = 'empleado_full') {
  const handlers = new Map()
  const audits = []
  const identities = [
    { employee_id: 'employee-a', company_id: 'company-a', status: 'active' },
    { employee_id: 'employee-b', company_id: 'company-b', status: 'active' }
  ]
  const documents = new Map()
  const storage = {
    save: input => {
      const metadata = {
        id: 'doc-' + (documents.size + 1), companyId: String(input.companyId),
        employeeId: input.employeeId, fileName: input.fileName,
        category: input.category, mimeType: input.mimeType, size: input.buffer.length
      }
      documents.set(metadata.id, { metadata, buffer: input.buffer })
      return metadata
    },
    list: scope => [...documents.values()].filter(x =>
      x.metadata.companyId === String(scope.companyId) && x.metadata.employeeId === scope.employeeId
    ).map(x => x.metadata),
    read: id => {
      const record = documents.get(id)
      if (!record) throw new Error('RRHH_DOCUMENT_NOT_FOUND')
      return record
    },
    remove: id => documents.delete(id)
  }
  const db = {
    getMyRrhhIdentity: userId => identities.find(x => x.employee_id === userId) || null,
    getRrhhIdentities: () => identities,
    logAudit: (...args) => audits.push(args)
  }
  registerRrhhDocumentIpc({
    ipcMain: { handle: (channel, handler) => handlers.set(channel, handler) },
    db, storage,
    requireLocalRole: (_event, roles) => {
      if (!roles.includes(role)) throw new Error('UNAUTHORIZED')
      return { userId: role === 'jefe' ? 'boss' : 'employee-a', role, name: 'Test' }
    },
    registerMainFrameHandler: (_ipc, channel, handler) => handlers.set(channel, handler)
  })
  const event = { sender: { id: 1 }, senderFrame: {} }
  return { handlers, audits, storage, event }
}

describe('IPC privado de documentos RRHH', () => {
  it('empleado solo puede subir y listar documentos de su identidad canónica', () => {
    const h = harness()
    const metadata = h.handlers.get('rrhh:uploadDocument')(h.event, {
      fileName: 'contrato.pdf', category: 'contratos', mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7')
    })
    expect(metadata).toMatchObject({ companyId: 'company-a', employeeId: 'employee-a' })
    expect(h.handlers.get('rrhh:listDocuments')(h.event)).toHaveLength(1)
    const read = h.handlers.get('rrhh:readDocument')(h.event, metadata.id)
    expect(Buffer.from(read.buffer).toString()).toBe('%PDF-1.7')
    expect(() => h.handlers.get('rrhh:deleteDocument')(h.event, metadata.id)).toThrow('UNAUTHORIZED')
    expect(() => h.handlers.get('rrhh:listDocuments')(h.event, 'employee-b')).toThrow('RRHH_DOCUMENT_SCOPE_DENIED')
  })

  it('bloquea empleado sin identidad laboral y metadatos de archivo inválidos', () => {
    const h = harness()
    const original = h.handlers.get('rrhh:uploadDocument')
    const brokenDb = { getMyRrhhIdentity: () => null, getRrhhIdentities: () => [], logAudit() {} }
    const handlers = new Map()
    registerRrhhDocumentIpc({
      ipcMain: { handle: (channel, handler) => handlers.set(channel, handler) },
      db: brokenDb, storage: h.storage,
      requireLocalRole: () => ({ userId: 'orphan', role: 'empleado_full', name: 'Orphan' }),
      registerMainFrameHandler: (_ipc, channel, handler) => handlers.set(channel, handler)
    })
    expect(() => handlers.get('rrhh:listDocuments')(h.event)).toThrow('RRHH_IDENTITY_REQUIRED')
    expect(() => original(h.event, { fileName: 'bad.exe', category: 'contratos', mimeType: 'application/pdf', buffer: Buffer.from('x') })).toThrow()
  })

  it('jefatura puede acceder al expediente activo y eliminar con auditoría', () => {
    const h = harness('jefe')
    const saved = h.storage.save({
      companyId: 'company-b', employeeId: 'employee-b', fileName: 'contrato.pdf',
      category: 'contratos', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7')
    })
    const result = h.handlers.get('rrhh:readDocument')(h.event, saved.id)
    expect(result.metadata.employeeId).toBe('employee-b')
    expect(Buffer.from(result.buffer).toString()).toBe('%PDF-1.7')
    expect(h.handlers.get('rrhh:deleteDocument')(h.event, saved.id)).toBe(true)
    expect(h.audits).toHaveLength(1)
  })

  it('rechaza acceso cruzado a empresa al intentar leer', () => {
    const h = harness()
    const foreign = h.storage.save({
      companyId: 'company-b', employeeId: 'employee-b', fileName: 'contrato.pdf',
      category: 'contratos', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7')
    })
    expect(() => h.handlers.get('rrhh:readDocument')(h.event, foreign.id)).toThrow('RRHH_DOCUMENT_SCOPE_DENIED')
  })
})
