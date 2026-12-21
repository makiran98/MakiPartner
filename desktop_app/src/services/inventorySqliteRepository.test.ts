import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  sqliteInventoryCommit,
  sqliteInventoryGet,
  sqliteInventoryList,
  sqliteInventoryPut,
  sqliteInventoryTransaction,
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


describe('sqliteInventoryTransaction atomic unit of work', () => {
  it('commits updates, deletions and inserts as one company-scoped batch', async () => {
    const records = installBridge()
    records.list.mockResolvedValue([
      { id: 'p-1', empresaId: 7, stock: 10 },
      { id: 'p-2', empresaId: 7, stock: 4 },
    ])
    records.applyInventoryBatch.mockResolvedValue({ operations: 5, affected: 3, companyId: '7' })

    const result = await sqliteInventoryTransaction(7, ['inventarioProductos'], unit => {
      const product = unit.get<{ id: string; empresaId: number; stock: number }>('inventarioProductos', 'p-1')!
      product.stock = 8
      unit.put('inventarioProductos', product)
      unit.remove('inventarioProductos', 'p-2')
      unit.add('inventarioProductos', { id: 'p-3', empresaId: 7, stock: 0 })
      return 'saved'
    })

    expect(result).toBe('saved')
    expect(records.applyInventoryBatch).toHaveBeenCalledTimes(1)
    const [operations, companyId] = records.applyInventoryBatch.mock.calls[0]
    expect(companyId).toBe(7)
    expect(operations).toEqual([
      { type: 'check', store: 'inventarioProductos', key: 'p-1', expected: { id: 'p-1', empresaId: 7, stock: 10 } },
      { type: 'put', store: 'inventarioProductos', record: { id: 'p-1', empresaId: 7, stock: 8 } },
      { type: 'check', store: 'inventarioProductos', key: 'p-2', expected: { id: 'p-2', empresaId: 7, stock: 4 } },
      { type: 'remove', store: 'inventarioProductos', key: 'p-2' },
      { type: 'add', store: 'inventarioProductos', record: { id: 'p-3', empresaId: 7, stock: 0 } },
    ])
  })

  it('does not call SQLite when business validation throws before commit', async () => {
    const records = installBridge()
    records.list.mockResolvedValue([{ id: 'p-1', empresaId: 7, stock: 10 }])

    await expect(sqliteInventoryTransaction(7, ['inventarioProductos'], unit => {
      unit.put('inventarioProductos', { id: 'p-1', empresaId: 7, stock: -1 })
      throw new Error('STOCK_VALIDATION_FAILED')
    })).rejects.toThrow('STOCK_VALIDATION_FAILED')

    expect(records.applyInventoryBatch).not.toHaveBeenCalled()
  })

  it('propagates optimistic concurrency conflicts instead of reporting a successful operation', async () => {
    const records = installBridge()
    records.list.mockResolvedValue([{ id: 'p-1', empresaId: 7, stock: 10 }])
    records.applyInventoryBatch.mockRejectedValue(new Error('SQLITE_INVENTORY_CONFLICT'))

    await expect(sqliteInventoryTransaction(7, ['inventarioProductos'], unit => {
      unit.put('inventarioProductos', { id: 'p-1', empresaId: 7, stock: 9 })
    })).rejects.toThrow('SQLITE_INVENTORY_CONFLICT')
    expect(records.applyInventoryBatch).toHaveBeenCalledTimes(1)
  })
})
