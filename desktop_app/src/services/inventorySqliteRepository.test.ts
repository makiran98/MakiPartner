import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  sqliteInventoryCommit,
  sqliteInventoryGet,
  sqliteInventoryList,
  sqliteInventoryPut
} from './inventorySqliteRepository'

describe('inventory SQLite repository boundary', () => {
  afterEach(() => vi.unstubAllGlobals())

  function installBridge(overrides: Record<string, unknown> = {}) {
    const records = {
      list: vi.fn(async () => [{ id: 'p-a', empresaId: 1 }, { id: 'p-b', empresaId: 2 }]),
      get: vi.fn(async () => ({ id: 'p-a', empresaId: 1 })),
      put: vi.fn(async () => undefined),
      add: vi.fn(async () => undefined),
      remove: vi.fn(async () => undefined),
      applyInventoryBatch: vi.fn(async () => ({ operations: 1, affected: 1, companyId: '1' })),
      ...overrides
    }
    vi.stubGlobal('window', { makiElectron: { db: { records } } })
    return records
  }

  it('siempre consulta y filtra por empresa', async () => {
    const records = installBridge()
    const rows = await sqliteInventoryList('inventarioProductos', 1)
    expect(records.list).toHaveBeenCalledWith('inventarioProductos', 1)
    expect(rows).toEqual([{ id: 'p-a', empresaId: 1 }])
  })

  it('rechaza IDs de empresa inválidos antes de llamar SQLite', async () => {
    const records = installBridge()
    await expect(sqliteInventoryList('inventarioProductos', 0)).rejects.toThrow('Selecciona una empresa válida.')
    expect(records.list).not.toHaveBeenCalled()
  })

  it('rechaza escrituras que intentan cruzar empresas', async () => {
    const records = installBridge()
    await expect(sqliteInventoryPut('inventarioProductos', { id: 'p-b', empresaId: 2 }, 1))
      .rejects.toThrow('COMPANY_SCOPE_MISMATCH')
    expect(records.put).not.toHaveBeenCalled()
  })

  it('envía snapshots y escrituras en una única operación transaccional', async () => {
    const records = installBridge()
    await sqliteInventoryCommit([
      { type: 'check', store: 'inventarioProductos', key: 'p-a', expected: { id: 'p-a', empresaId: 1, stock: 5 } },
      { type: 'put', store: 'inventarioProductos', record: { id: 'p-a', empresaId: 1, stock: 4 } }
    ], 1)
    expect(records.applyInventoryBatch).toHaveBeenCalledTimes(1)
    expect(records.applyInventoryBatch).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({ type: 'check' }),
      expect.objectContaining({ type: 'put' })
    ]), 1)
  })

  it('no devuelve un registro ajeno aunque el puente devolviera uno incorrecto', async () => {
    const records = installBridge({ get: vi.fn(async () => ({ id: 'p-b', empresaId: 2 })) })
    await expect(sqliteInventoryGet('inventarioProductos', 'p-b', 1)).rejects.toThrow('COMPANY_SCOPE_MISMATCH')
    expect(records.get).toHaveBeenCalledWith('inventarioProductos', 'p-b', 1)
  })
})
