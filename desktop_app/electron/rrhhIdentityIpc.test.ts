import { describe, expect, it, vi } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { registerRrhhIdentityIpc } = require('./rrhhIdentityIpc.cjs')
const { registerMainFrameHandler } = require('./authSession.cjs')

function setup(role = 'jefe', userId = 'boss-1') {
  const handlers = new Map()
  const ipcMain = { handle: (channel, handler) => handlers.set(channel, handler) }
  const calls = []
  const db = {
    assignRrhhIdentity: vi.fn(() => ({ employee_id: 'emp-uuid', company_id: 'co-1', user_id: 'user-2' })),
    getRrhhIdentities: vi.fn(() => [{ employee_id: 'emp-uuid' }]),
    getEligibleRrhhUsers: vi.fn(() => [{ id: 'user-3' }]),
    getMyRrhhIdentity: vi.fn(id => ({ user_id: id })),
    revokeRrhhIdentity: vi.fn(() => true),
    logAudit: vi.fn((...args) => calls.push(args)),
  }
  const requireLocalRole = vi.fn((_event, allowed) => {
    if (!allowed.includes(role)) throw new Error('UNAUTHORIZED')
    return { userId, name: 'Jefatura', role }
  })
  registerRrhhIdentityIpc({ ipcMain, db, requireLocalRole, registerMainFrameHandler })
  const mainFrame = {}
  const event = { sender: { id: 5, mainFrame }, senderFrame: mainFrame }
  return { handlers, db, calls, requireLocalRole, invoke: (channel, ...args) => handlers.get(channel)(event, ...args) }
}

describe('IPC de identidad laboral RRHH', () => {
  it('restringe asignación, listados y revocación a jefatura', () => {
    for (const channel of ['rrhh:assignIdentity', 'rrhh:listIdentities', 'rrhh:listEligibleUsers', 'rrhh:revokeIdentity']) {
      const ctx = setup('empleado_full')
      expect(() => ctx.invoke(channel, {})).toThrow('UNAUTHORIZED')
    }
  })

  it('permite a empleado consultar solo la identidad de su sesión', () => {
    const ctx = setup('empleado_full', 'employee-9')
    expect(ctx.invoke('rrhh:getMyIdentity')).toEqual({ user_id: 'employee-9' })
    expect(ctx.db.getMyRrhhIdentity).toHaveBeenCalledWith('employee-9')
  })

  it('no expone identidad a jefatura en el canal de consulta propia', () => {
    const ctx = setup('jefe')
    expect(ctx.invoke('rrhh:getMyIdentity')).toBeNull()
    expect(ctx.db.getMyRrhhIdentity).not.toHaveBeenCalled()
  })

  it('registra asignación y revocación con actor de sesión, no con datos del renderer', () => {
    const ctx = setup('jefe', 'boss-7')
    const identity = ctx.invoke('rrhh:assignIdentity', { userId: 'renderer-forged' })
    expect(identity.employee_id).toBe('emp-uuid')
    expect(ctx.db.assignRrhhIdentity).toHaveBeenCalledWith({ userId: 'renderer-forged' }, 'boss-7')
    expect(ctx.calls[0]).toEqual([
      'boss-7', 'Jefatura', 'asignar_identidad_empleado', 'Recursos Humanos',
      JSON.stringify({ employeeId: 'emp-uuid', companyId: 'co-1', userId: 'user-2' })
    ])
    expect(ctx.invoke('rrhh:revokeIdentity', 'emp-uuid')).toBe(true)
    expect(ctx.calls[1][0]).toBe('boss-7')
    expect(ctx.calls[1][2]).toBe('revocar_identidad_empleado')
  })

  it('no registra auditoría de revocación cuando no hubo cambio', () => {
    const ctx = setup()
    ctx.db.revokeRrhhIdentity.mockReturnValue(false)
    expect(ctx.invoke('rrhh:revokeIdentity', 'missing')).toBe(false)
    expect(ctx.db.logAudit).not.toHaveBeenCalled()
  })

  it('rechaza llamadas desde iframes antes de ejecutar operaciones RRHH', () => {
    const ctx = setup()
    const event = { sender: { id: 5, mainFrame: {} }, senderFrame: {} }
    expect(() => ctx.handlers.get('rrhh:listIdentities')(event)).toThrow('UNTRUSTED_FRAME')
    expect(ctx.db.getRrhhIdentities).not.toHaveBeenCalled()
  })
})
