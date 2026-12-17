import { beforeEach, describe, expect, it, vi } from 'vitest'

const { listMock, commitMock } = vi.hoisted(() => ({
  listMock: vi.fn(),
  commitMock: vi.fn(),
}))

vi.mock('./inventorySqliteRepository', () => ({
  sqliteInventoryList: listMock,
  sqliteInventoryCommit: commitMock,
}))

import { registrarMovimientoSQLite } from './inventorySqliteMovementService'

const product = {
  id: 'p1', empresaId: 1, stock: 3, costoPromedio: 2, activo: true,
}
const warehouseA = { id: 'w1', empresaId: 1, activo: true }
const warehouseB = { id: 'w2', empresaId: 1, activo: true }
const balanceA = {
  id: 's1', empresaId: 1, productoId: 'p1', bodegaId: 'w1',
  cantidad: 3, actualizadoEn: '2026-12-17T10:00:00.000Z',
}

function configure(rows: {
  inventarioProductos?: unknown[]
  inventarioBodegas?: unknown[]
  inventarioExistencias?: unknown[]
  inventarioLotes?: unknown[]
}) {
  const stores: Record<string, unknown[]> = {
    inventarioProductos: rows.inventarioProductos ?? [product],
    inventarioBodegas: rows.inventarioBodegas ?? [warehouseA, warehouseB],
    inventarioExistencias: rows.inventarioExistencias ?? [balanceA],
    inventarioLotes: rows.inventarioLotes ?? [],
  }
  listMock.mockImplementation(async (store: string) => stores[store] ?? [])
}

describe('SQLite inventory movement engine', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    commitMock.mockResolvedValue(undefined)
  })

  it('commits a stock receipt and its movement in one company-scoped batch', async () => {
    configure({})
    const result = await registrarMovimientoSQLite({
      empresaId: 1, productoId: 'p1', tipo: 'entrada', cantidad: 2,
      costoUnitario: 4, bodegaDestinoId: 'w1',
    })

    expect(result.product.stock).toBe(5)
    expect(result.product.costoPromedio).toBe(2.8)
    expect(commitMock).toHaveBeenCalledTimes(1)
    const [operations, companyId] = commitMock.mock.calls[0]
    expect(companyId).toBe(1)
    expect(operations).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'check', store: 'inventarioProductos', key: 'p1' }),
      expect.objectContaining({ type: 'put', store: 'inventarioProductos', record: expect.objectContaining({ stock: 5 }) }),
      expect.objectContaining({ type: 'put', store: 'inventarioExistencias', record: expect.objectContaining({ cantidad: 5 }) }),
      expect.objectContaining({ type: 'add', store: 'inventarioMovimientos', record: expect.objectContaining({ tipo: 'entrada', cantidad: 2 }) }),
    ]))
  })

  it('refuses to move stock when the product total disagrees with warehouse balances', async () => {
    configure({ inventarioExistencias: [{ ...balanceA, cantidad: 2 }] })
    await expect(registrarMovimientoSQLite({
      empresaId: 1, productoId: 'p1', tipo: 'salida', cantidad: 1, bodegaOrigenId: 'w1',
    })).rejects.toThrow('El stock total no coincide')
    expect(commitMock).not.toHaveBeenCalled()
  })

  it('blocks FEFO output when valid lots cannot cover the requested quantity', async () => {
    configure({
      inventarioProductos: [{ ...product, controlaLotes: true, stock: 4 }],
      inventarioExistencias: [{ ...balanceA, cantidad: 4 }],
      inventarioLotes: [
        { id: 'expired', empresaId: 1, productoId: 'p1', bodegaId: 'w1', cantidadDisponible: 2, fechaCaducidad: '2020-01-01' },
        { id: 'valid', empresaId: 1, productoId: 'p1', bodegaId: 'w1', cantidadDisponible: 2, fechaCaducidad: '2030-01-01' },
      ],
    })
    await expect(registrarMovimientoSQLite({
      empresaId: 1, productoId: 'p1', tipo: 'salida', cantidad: 3, bodegaOrigenId: 'w1',
    })).rejects.toThrow('Stock insuficiente en lotes vigentes')
    expect(commitMock).not.toHaveBeenCalled()
  })

  it('creates a missing warehouse balance under an absent-key guard during adjustment', async () => {
    configure({
      inventarioProductos: [{ ...product, stock: 0 }],
      inventarioExistencias: [],
    })
    const result = await registrarMovimientoSQLite({
      empresaId: 1, productoId: 'p1', tipo: 'ajuste', cantidad: 4,
      bodegaDestinoId: 'w1',
    })
    expect(result.product.stock).toBe(4)
    const [operations] = commitMock.mock.calls[0]
    const createdBalance = operations.find((operation: { type: string; store?: string; record?: { bodegaId?: string } }) =>
      operation.type === 'add' && operation.store === 'inventarioExistencias' && operation.record?.bodegaId === 'w1')
    expect(createdBalance).toBeDefined()
    expect(operations).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: 'check', store: 'inventarioExistencias',
        key: createdBalance.record.id, expected: null,
      }),
    ]))
  })

  it('creates the destination balance under an absent-key guard during transfer', async () => {
    configure({
      inventarioProductos: [{ ...product, stock: 5 }],
      inventarioExistencias: [{ ...balanceA, cantidad: 5 }],
    })
    const result = await registrarMovimientoSQLite({
      empresaId: 1, productoId: 'p1', tipo: 'transferencia', cantidad: 2,
      bodegaOrigenId: 'w1', bodegaDestinoId: 'w2',
    })
    expect(result.product.stock).toBe(5)
    const [operations] = commitMock.mock.calls[0]
    expect(operations).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'check', store: 'inventarioExistencias', expected: null }),
      expect.objectContaining({ type: 'add', store: 'inventarioExistencias', record: expect.objectContaining({ bodegaId: 'w2', cantidad: 2 }) }),
    ]))
  })
})
