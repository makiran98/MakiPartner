import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  sqliteInventoryCommit,
  sqliteInventoryGet,
  sqliteInventoryList,
  sqliteInventoryPut,
} from './inventorySqliteRepository'

function installBridge() {
  const records = {
    list: vi.fn(),
    get: vi.fn(),
    put: vi.fn(),
    add: vi.fn(),
    remove: vi.fn(),
    applyInventoryBatch: vi.fn(),
  }
  vi.stubGlobal('window', { makiElectron: { db: { records } } })
  return records
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('inventorySqliteRepository company isolation', () => {
  it('rejects invalid company identifiers before accessing SQLite', async () => {
    const records = installBridge()
    await expect(sqliteInventoryList('inventarioProductos', 0)).rejects.toThrow('empresa válida')
    expect(records.list).not.toHaveBeenCalled()
  })

  it('filters any cross-company rows returned by the bridge', async () => {
    const records = installBridge()
    records.list.mockResolvedValue([
      { id: 'p-1', empresaId: 1 },
      { id: 'p-2', empresaId: 2 },
    ])

    await expect(sqliteInventoryList('inventarioProductos', 1)).resolves.toEqual([
      { id: 'p-1', empresaId: 1 },
    ])
    expect(records.list).toHaveBeenCalledWith('inventarioProductos', 1)
  })

  it('rejects a cross-company record before a direct write', async () => {
    const records = installBridge()
    await expect(
      sqliteInventoryPut('inventarioProductos', { id: 'p-2', empresaId: 2 }, 1),
    ).rejects.toThrow('COMPANY_SCOPE_MISMATCH')
    expect(records.put).not.toHaveBeenCalled()
  })

  it('rejects a cross-company record inside an atomic batch before IPC', async () => {
    const records = installBridge()
    await expect(
      sqliteInventoryCommit([
        { type: 'put', store: 'inventarioProductos', record: { id: 'p-2', empresaId: 2 } },
      ], 1),
    ).rejects.toThrow('COMPANY_SCOPE_MISMATCH')
    expect(records.applyInventoryBatch).not.toHaveBeenCalled()
  })

  it('checks the company scope of records returned by a keyed read', async () => {
    const records = installBridge()
    records.get.mockResolvedValue({ id: 'p-2', empresaId: 2 })

    await expect(sqliteInventoryGet('inventarioProductos', 'p-2', 1)).rejects.toThrow('COMPANY_SCOPE_MISMATCH')
    expect(records.get).toHaveBeenCalledWith('inventarioProductos', 'p-2', 1)
  })
})
