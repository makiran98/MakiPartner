import { afterEach, describe, expect, it, vi } from 'vitest'
import { sqliteInventoryTransaction } from './inventorySqliteRepository'

function installBridge(initial: Record<string, Array<Record<string, unknown>>> = {}) {
  const records = {
    list: vi.fn(async (store: string) => initial[store] || []),
    get: vi.fn(),
    put: vi.fn(),
    add: vi.fn(),
    remove: vi.fn(),
    applyInventoryBatch: vi.fn(async (_operations: unknown[], _companyId: number) => ({ operations: 0, affected: 0, companyId: '1' })),
  }
  vi.stubGlobal('window', { makiElectron: { db: { records } } })
  return records
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('sqliteInventoryTransaction', () => {
  it('commits multiple store changes in one company-scoped atomic batch', async () => {
    const records = installBridge({
      inventarioProductos: [{ id: 'p-1', empresaId: 1, nombre: 'Original', stock: 2 }],
      inventarioExistencias: [{ id: 's-1', empresaId: 1, productoId: 'p-1', cantidad: 2 }],
    })

    const result = await sqliteInventoryTransaction(1, ['inventarioProductos', 'inventarioExistencias'], unit => {
      const product = unit.get('inventarioProductos', 'p-1')!
      unit.put('inventarioProductos', { ...product, nombre: 'Actualizado', stock: 3 })
      unit.add('inventarioExistencias', { id: 's-2', empresaId: 1, productoId: 'p-1', cantidad: 1 })
      return 'ok'
    })

    expect(result).toBe('ok')
    expect(records.applyInventoryBatch).toHaveBeenCalledTimes(1)
    const operations = records.applyInventoryBatch.mock.calls[0][0]
    expect(operations).toEqual([
      { type: 'check', store: 'inventarioProductos', key: 'p-1', expected: { id: 'p-1', empresaId: 1, nombre: 'Original', stock: 2 } },
      { type: 'put', store: 'inventarioProductos', record: { id: 'p-1', empresaId: 1, nombre: 'Actualizado', stock: 3 } },
      { type: 'add', store: 'inventarioExistencias', record: { id: 's-2', empresaId: 1, productoId: 'p-1', cantidad: 1 } },
    ])
    expect(records.applyInventoryBatch.mock.calls[0][1]).toBe(1)
  })

  it('does not commit when business validation throws', async () => {
    const records = installBridge({ inventarioProductos: [{ id: 'p-1', empresaId: 1, stock: 2 }] })

    await expect(sqliteInventoryTransaction(1, ['inventarioProductos'], unit => {
      unit.put('inventarioProductos', { id: 'p-1', empresaId: 1, stock: 99 })
      throw new Error('validación fallida')
    })).rejects.toThrow('validación fallida')

    expect(records.applyInventoryBatch).not.toHaveBeenCalled()
  })

  it('rejects cross-company records before any SQLite commit', async () => {
    const records = installBridge()

    await expect(sqliteInventoryTransaction(1, ['inventarioProductos'], unit => {
      unit.add('inventarioProductos', { id: 'p-2', empresaId: 2, stock: 1 })
    })).rejects.toThrow('COMPANY_SCOPE_MISMATCH')

    expect(records.applyInventoryBatch).not.toHaveBeenCalled()
  })

  it('uses optimistic preconditions before deleting a row', async () => {
    const original = { id: 'p-1', empresaId: 1, stock: 2 }
    const records = installBridge({ inventarioProductos: [original] })

    await sqliteInventoryTransaction(1, ['inventarioProductos'], unit => {
      unit.remove('inventarioProductos', 'p-1')
    })

    expect(records.applyInventoryBatch.mock.calls[0][0]).toEqual([
      { type: 'check', store: 'inventarioProductos', key: 'p-1', expected: original },
      { type: 'remove', store: 'inventarioProductos', key: 'p-1' },
    ])
  })
})
