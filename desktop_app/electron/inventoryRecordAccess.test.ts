import { describe, expect, it, vi } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { createInventoryRecordAccess, INVENTORY_STORES } = require('./inventoryRecordAccess.cjs')

function setup(role = 'jefe') {
  const requireLocalRole = vi.fn((_event, allowed) => {
    if (!allowed.includes(role)) throw new Error('LOCAL_SESSION_REQUIRED')
    return { userId: 'user-1', role }
  })
  const requireEmpresaAccess = vi.fn((_event, companyId) => {
    if (String(companyId) !== '7') throw new Error('COMPANY_ACCESS_DENIED')
    return { userId: 'user-1', role }
  })
  return {
    access: createInventoryRecordAccess({ requireLocalRole, requireEmpresaAccess }),
    requireLocalRole,
    requireEmpresaAccess
  }
}

describe('Inventory SQLite IPC role and company access', () => {
  it('recognizes only the exact inventory stores', () => {
    const { access } = setup()
    for (const store of INVENTORY_STORES) expect(access.isInventoryStore(store)).toBe(true)
    expect(access.isInventoryStore('inventarioPrivadoNoRegistrado')).toBe(false)
    expect(access.isInventoryStore('asientosContables')).toBe(false)
  })

  it('allows the accountant role only after checking the company scope', () => {
    const { access, requireLocalRole, requireEmpresaAccess } = setup('jefe')
    const event = { sender: { id: 10 } }
    expect(access.assertAccess(event, 'inventarioProductos', 7)).toMatchObject({
      session: { role: 'jefe' },
      identity: null
    })
    expect(requireLocalRole).toHaveBeenCalledWith(event, ['jefe'])
    expect(requireEmpresaAccess).toHaveBeenCalledWith(event, 7)
  })

  it('denies an employee from reading or writing inventory stores', () => {
    const { access, requireEmpresaAccess } = setup('empleado_full')
    expect(() => access.assertAccess({}, 'inventarioProductos', 7)).toThrow('LOCAL_SESSION_REQUIRED')
    expect(requireEmpresaAccess).not.toHaveBeenCalled()
  })

  it('denies an employee from the atomic inventory batch route', () => {
    const { access, requireEmpresaAccess } = setup('empleado_limitado')
    expect(() => access.assertBatchAccess({}, [
      { type: 'add', store: 'inventarioProductos', record: { id: 'p1', empresaId: 7 } }
    ], 7)).toThrow('LOCAL_SESSION_REQUIRED')
    expect(requireEmpresaAccess).not.toHaveBeenCalled()
  })

  it('checks every batch store against the exact inventory allowlist', () => {
    const { access } = setup()
    expect(() => access.assertBatchAccess({}, [
      { type: 'add', store: 'inventarioProductos', record: { id: 'p1', empresaId: 7 } },
      { type: 'add', store: 'inventarioAdminBypass', record: { id: 'x', empresaId: 7 } }
    ], 7)).toThrow('SQLITE_INVENTORY_STORE_NOT_ALLOWED')
  })

  it('rejects a batch for a company outside the authenticated portfolio', () => {
    const { access } = setup()
    expect(() => access.assertBatchAccess({}, [
      { type: 'add', store: 'inventarioProductos', record: { id: 'p1', empresaId: 7 } }
    ], 8)).toThrow('COMPANY_ACCESS_DENIED')
  })
})
