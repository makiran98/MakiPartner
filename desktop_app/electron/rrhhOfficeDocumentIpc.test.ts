import { describe, expect, it, vi } from 'vitest'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { registerRrhhOfficeDocumentIpc } = require('./rrhhOfficeDocumentIpc.cjs')

describe('IPC de documentos del despacho', () => {
  const setup = (role = 'jefe') => {
    const handlers = new Map<string, Function>()
    const storage = { save: vi.fn(input => ({ id: 'doc-1', employeeId: input.employeeId, category: input.category })), list: vi.fn(() => []), read: vi.fn(() => ({ metadata: { id: 'doc-1' }, buffer: Buffer.from('x') })), remove: vi.fn(() => true) }
    const db = { logAudit: vi.fn() }
    const requireLocalRole = vi.fn(() => {
      if (role !== 'jefe') throw new Error('LOCAL_ROLE_DENIED')
      return { userId: 'owner-1', name: 'Jefatura', role }
    })
    registerRrhhOfficeDocumentIpc({ ipcMain: {}, db, storage, requireLocalRole, registerMainFrameHandler: (_ipc: unknown, channel: string, handler: Function) => handlers.set(channel, handler) })
    return { handlers, storage, db, requireLocalRole }
  }
  it('solo permite a jefatura cargar documentos y audita sin datos personales', () => {
    const { handlers, storage, db } = setup()
    const pdf = Buffer.from('%PDF-1.7 test')
    const result = handlers.get('rrhh:uploadOfficeDocument')!({}, { employeeId: 7, fileName: 'contrato.pdf', category: 'documentos', mimeType: 'application/pdf', buffer: pdf })
    expect(result).toMatchObject({ employeeId: 7 })
    expect(storage.save).toHaveBeenCalledWith(expect.objectContaining({ employeeId: 7 }))
    expect(db.logAudit).toHaveBeenCalledWith('owner-1', 'Jefatura', 'subir_documento_personal_interno', 'RRHH interno', expect.stringContaining('"employeeId":7'))
  })
  it('bloquea roles distintos de jefe antes de acceder al almacenamiento', () => {
    const { handlers, storage } = setup('empleado_full')
    expect(() => handlers.get('rrhh:listOfficeDocuments')!({}, 7)).toThrow('LOCAL_ROLE_DENIED')
    expect(storage.list).not.toHaveBeenCalled()
  })
  it('rechaza identificadores de empleado no numéricos', () => {
    const { handlers, storage } = setup()
    expect(() => handlers.get('rrhh:listOfficeDocuments')!({}, '../empresa')).toThrow('RRHH_INTERNAL_EMPLOYEE_INVALID')
    expect(storage.list).not.toHaveBeenCalled()
  })
})
