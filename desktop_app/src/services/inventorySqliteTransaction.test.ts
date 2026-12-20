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


// Integración con el motor SQLite real: evita que las pruebas del UoW
// validen únicamente el contrato de un mock IPC.
import Database from 'better-sqlite3'
// Electron's CommonJS record store is exercised directly by this integration test.
// @ts-expect-error The Electron .cjs module intentionally has no renderer TypeScript declaration.
import { createSqliteRecordStore } from '../../electron/sqliteRecordStore.cjs'

function installRealSqliteBridge() {
  const connection = new Database(':memory:')
  const store = createSqliteRecordStore(connection)
  const records = {
    list: vi.fn(async (name: string, companyId: number) => store.list(name, { companyId })),
    get: vi.fn(async (name: string, key: string | number, companyId: number) => store.get(name, key, { companyId })),
    put: vi.fn(async (name: string, record: Record<string, unknown>, companyId: number) => store.put(name, record, { companyId })),
    add: vi.fn(async (name: string, record: Record<string, unknown>, companyId: number) => store.add(name, record, { companyId })),
    remove: vi.fn(async (name: string, key: string | number, companyId: number) => store.remove(name, key, { companyId })),
    applyInventoryBatch: vi.fn(async (operations: Parameters<typeof store.applyInventoryBatch>[0], companyId: number) =>
      store.applyInventoryBatch(operations, { companyId })),
  }
  vi.stubGlobal('window', { makiElectron: { db: { records } } })
  return { connection, store, records }
}

describe('SQLite inventory business-key constraints', () => {
  let connection: InstanceType<typeof Database>
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    if (connection?.open) connection.close()
  })

  it('rejects duplicate SKU and barcode within a company but permits the same SKU in another company', () => {
    const runtime = installRealSqliteBridge()
    connection = runtime.connection
    runtime.store.put('inventarioProductos', {
      id: 'p1', empresaId: 7, sku: 'ABC-1', codigoBarras: '7500001'
    }, { companyId: 7 })

    expect(() => runtime.store.applyInventoryBatch([
      { type: 'add', store: 'inventarioProductos', record: {
        id: 'p2', empresaId: 7, sku: 'abc-1', codigoBarras: '7500002'
      } },
    ], { companyId: 7 })).toThrow('SQLITE_INVENTORY_SKU_DUPLICATE')

    expect(() => runtime.store.applyInventoryBatch([
      { type: 'add', store: 'inventarioProductos', record: {
        id: 'p3', empresaId: 7, sku: 'ABC-3', codigoBarras: '7500001'
      } },
    ], { companyId: 7 })).toThrow('SQLITE_INVENTORY_BARCODE_DUPLICATE')

    expect(() => runtime.store.applyInventoryBatch([
      { type: 'add', store: 'inventarioProductos', record: {
        id: 'p4', empresaId: 8, sku: 'abc-1', codigoBarras: '7500001'
      } },
    ], { companyId: 8 })).not.toThrow()
    expect(runtime.store.list('inventarioProductos', { companyId: 7 })).toHaveLength(1)
    expect(runtime.store.list('inventarioProductos', { companyId: 8 })).toHaveLength(1)
  })

  it('rejects duplicate warehouse names inside one company', () => {
    const runtime = installRealSqliteBridge()
    connection = runtime.connection
    runtime.store.put('inventarioBodegas', {
      id: 'w1', empresaId: 4, nombreClave: 'principal'
    }, { companyId: 4 })

    expect(() => runtime.store.applyInventoryBatch([
      { type: 'add', store: 'inventarioBodegas', record: {
        id: 'w2', empresaId: 4, nombreClave: 'PRINCIPAL'
      } },
    ], { companyId: 4 })).toThrow('SQLITE_INVENTORY_WAREHOUSE_DUPLICATE')
  })
})

describe('sqliteInventoryTransaction — integración SQLite real', () => {
  let connection: InstanceType<typeof Database>
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    if (connection?.open) connection.close()
  })

  it('confirma un cambio de stock y su movimiento en el mismo commit SQLite', async () => {
    const runtime = installRealSqliteBridge()
    connection = runtime.connection
    runtime.store.put('inventarioProductos', { id: 'p1', empresaId: 7, stock: 10 }, { companyId: 7 })

    await sqliteInventoryTransaction(7, ['inventarioProductos', 'inventarioMovimientos'], unit => {
      const product = unit.get('inventarioProductos', 'p1')!
      unit.put('inventarioProductos', { ...product, stock: 8 })
      unit.add('inventarioMovimientos', { id: 'm1', empresaId: 7, productoId: 'p1', cantidad: 2 })
    })

    expect(runtime.store.get('inventarioProductos', 'p1', { companyId: 7 })?.stock).toBe(8)
    expect(runtime.store.list('inventarioMovimientos', { companyId: 7 })).toHaveLength(1)
  })

  it('revierte todas las escrituras si una precondición optimista falla', async () => {
    const runtime = installRealSqliteBridge()
    connection = runtime.connection
    runtime.store.put('inventarioProductos', { id: 'p1', empresaId: 7, stock: 10 }, { companyId: 7 })

    const originalCommit = runtime.records.applyInventoryBatch.getMockImplementation()!
    runtime.records.applyInventoryBatch.mockImplementationOnce(async (operations, companyId) => {
      runtime.store.put('inventarioProductos', { id: 'p1', empresaId: 7, stock: 9 }, { companyId: 7 })
      return originalCommit(operations, companyId)
    })

    await expect(sqliteInventoryTransaction(7, ['inventarioProductos', 'inventarioMovimientos'], unit => {
      const product = unit.get('inventarioProductos', 'p1')!
      unit.put('inventarioProductos', { ...product, stock: 8 })
      unit.add('inventarioMovimientos', { id: 'm1', empresaId: 7, productoId: 'p1', cantidad: 2 })
    })).rejects.toThrow('SQLITE_INVENTORY_CONFLICT')

    expect(runtime.store.get('inventarioProductos', 'p1', { companyId: 7 })?.stock).toBe(9)
    expect(runtime.store.list('inventarioMovimientos', { companyId: 7 })).toEqual([])
  })

  it('rechaza un lote superior a 5000 operaciones antes de llamar al puente', async () => {
    const rows = Array.from({ length: 2501 }, (_, index) => ({
      id: 'p-' + index, empresaId: 1, stock: 1
    }))
    const records = installBridge({ inventarioProductos: rows })

    await expect(sqliteInventoryTransaction(1, ['inventarioProductos'], unit => {
      for (const product of unit.list('inventarioProductos')) {
        unit.put('inventarioProductos', { ...product, stock: 2 })
      }
    })).rejects.toThrow('SQLITE_RECORD_BATCH_INVALID')

    expect(records.applyInventoryBatch).not.toHaveBeenCalled()
  })

})


describe('sqliteInventoryTransaction — lecturas y operaciones sin cambios', () => {
  it('no abre un commit SQLite para una consulta de solo lectura', async () => {
    const records = installBridge({
      inventarioProductos: [{ id: 'p-1', empresaId: 3, nombre: 'Producto', stock: 4 }],
    })

    const result = await sqliteInventoryTransaction(3, ['inventarioProductos'], unit =>
      unit.list('inventarioProductos').map(product => product.nombre),
    )

    expect(result).toEqual(['Producto'])
    expect(records.list).toHaveBeenCalledTimes(1)
    expect(records.applyInventoryBatch).not.toHaveBeenCalled()
  })

  it('deduplica almacenes solicitados y no persiste un registro que termina igual a su estado original', async () => {
    const original = { id: 'p-1', empresaId: 3, nombre: 'Producto', stock: 4 }
    const records = installBridge({ inventarioProductos: [original] })

    await sqliteInventoryTransaction(3, ['inventarioProductos', 'inventarioProductos'], unit => {
      const product = unit.get('inventarioProductos', 'p-1')!
      unit.put('inventarioProductos', { ...product, stock: 5 })
      unit.put('inventarioProductos', { ...product, stock: 4 })
    })

    expect(records.list).toHaveBeenCalledTimes(1)
    expect(records.applyInventoryBatch).not.toHaveBeenCalled()
  })

  it('no persiste un alta que se elimina antes del commit', async () => {
    const records = installBridge()

    await sqliteInventoryTransaction(3, ['inventarioProductos'], unit => {
      unit.add('inventarioProductos', { id: 'p-temp', empresaId: 3, nombre: 'Temporal' })
      unit.remove('inventarioProductos', 'p-temp')
    })

    expect(records.applyInventoryBatch).not.toHaveBeenCalled()
  })
})
