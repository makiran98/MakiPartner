import { beforeEach, describe, expect, it, vi } from 'vitest'

const dexieRows = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], filterCount: vi.fn() }))
const sqlite = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  list: vi.fn(async (_store: string, _companyId?: string | number) => sqlite.rows),
  replaceStore: vi.fn(async (_store: string, records: Record<string, unknown>[]) => { sqlite.rows = [...records] }),
  addMany: vi.fn(async (_store: string, records: Record<string, unknown>[]) => { sqlite.rows.push(...records); return records.map(row => row.id) })
}))

vi.mock('./database', () => ({
  db: { table: () => ({
    toArray: async () => dexieRows.rows,
    where: () => ({ equals: (key: string | number) => ({ toArray: async () => dexieRows.rows.filter(row => row.empresaId === key) }) }),
    filter: (predicate: (row: Record<string, unknown>) => boolean) => ({ count: async () => { dexieRows.filterCount(); return dexieRows.rows.filter(predicate).length } })
  }) }
}))
vi.mock('./sqliteRecords', () => ({ sqliteRecords: sqlite }))

import { migrateDexieStoreToSqlite } from './sqliteMigration'

describe('migrateDexieStoreToSqlite', () => {
  beforeEach(() => {
    dexieRows.rows = []
    dexieRows.filterCount.mockClear()
    sqlite.rows = []
    sqlite.list.mockClear()
    sqlite.replaceStore.mockClear()
    sqlite.addMany.mockClear()
  })

  it('migra y verifica solo la partición de la empresa solicitada', async () => {
    dexieRows.rows = [
      { id: 'a1', empresaId: 'A', codigo: '1.1', nombre: 'Caja A' },
      { id: 'b1', empresaId: 'B', codigo: '1.1', nombre: 'Caja B' },
      { id: 'legacy', nombre: 'Sin asignar' }
    ]
    sqlite.rows = [{ id: 'a0', empresaId: 'A', nombre: 'Anterior A' }]

    const result = await migrateDexieStoreToSqlite('cuentasContables', 'A')

    expect(result).toEqual({
      store: 'cuentasContables',
      companyId: 'A',
      migrated: 1,
      skippedUnassigned: 1,
      verified: true
    })
    expect(sqlite.addMany).toHaveBeenCalledWith('cuentasContables', [
      { id: 'a1', empresaId: 'A', codigo: '1.1', nombre: 'Caja A' }
    ], 'A')
    expect(sqlite.replaceStore).not.toHaveBeenCalled()
    expect(sqlite.rows).toEqual([
      { id: 'a0', empresaId: 'A', nombre: 'Anterior A' },
      { id: 'a1', empresaId: 'A', codigo: '1.1', nombre: 'Caja A' }
    ])
  })

  it('refuses to migrate internal HR records that are linked to a client company', async () => {
    dexieRows.rows = [{ id: 1, empresaId: 'CLIENT-A', nombre: 'Empleado cliente' }]
    await expect(migrateDexieStoreToSqlite('personalInterno', undefined, { forbidCompanyId: true }))
      .rejects.toThrow('RRHH_INTERNAL_COMPANY_SCOPE_CONFLICT:personalInterno')
    expect(sqlite.addMany).not.toHaveBeenCalled()
  })

  it('refuses client-linked records already present in the internal SQLite store', async () => {
    sqlite.rows = [{ id: 1, companyId: 'CLIENT-A', nombre: 'Registro mal clasificado' }]
    await expect(migrateDexieStoreToSqlite('personalInterno', undefined, { forbidCompanyId: true }))
      .rejects.toThrow('RRHH_INTERNAL_COMPANY_SCOPE_CONFLICT:personalInterno')
    expect(sqlite.addMany).not.toHaveBeenCalled()
  })

  it('reads legacy numeric company IDs without loading another company partition', async () => {
    dexieRows.rows = [
      { id: 'a1', empresaId: 1, nombre: 'Empresa uno' },
      { id: 'b2', empresaId: 2, nombre: 'Empresa dos' }
    ]
    const result = await migrateDexieStoreToSqlite('empleadosCliente', '1')
    expect(result.migrated).toBe(1)
    expect(sqlite.addMany).toHaveBeenCalledWith('empleadosCliente', [
      { id: 'a1', empresaId: 1, nombre: 'Empresa uno' }
    ], '1')
    expect(sqlite.rows.some(row => row.empresaId === 2)).toBe(false)
  })

  it('can migrate a company partition without scanning unassigned or other-company records', async () => {
    dexieRows.rows = [{ id: 'a1', empresaId: 'A', nombre: 'Empresa A' }]
    const result = await migrateDexieStoreToSqlite('empleadosCliente', 'A', { countUnassigned: false })
    expect(result.migrated).toBe(1)
    expect(result.skippedUnassigned).toBe(0)
    expect(dexieRows.filterCount).not.toHaveBeenCalled()
  })

  it('no sobrescribe un registro SQLite con contenido distinto para la misma clave', async () => {
    dexieRows.rows = [{ id: 'same', empresaId: 'A', nombre: 'Dexie' }]
    sqlite.rows = [{ id: 'same', empresaId: 'A', nombre: 'SQLite' }]
    await expect(migrateDexieStoreToSqlite('cuentasContables', 'A'))
      .rejects.toThrow('DEXIE_MIGRATION_CONFLICT:cuentasContables:same')
    expect(sqlite.addMany).not.toHaveBeenCalled()
    expect(sqlite.rows).toEqual([{ id: 'same', empresaId: 'A', nombre: 'SQLite' }])
  })

  it('treats an identical row inserted by another window as an idempotent migration', async () => {
    dexieRows.rows = [{ id: 'same', empresaId: 'A', nombre: 'Ana' }]
    sqlite.addMany.mockImplementationOnce(async (_store, records) => {
      sqlite.rows.push(...records)
      throw new Error('UNIQUE constraint: concurrent insert')
    })
    const result = await migrateDexieStoreToSqlite('empleadosCliente', 'A')
    expect(result.migrated).toBe(0)
    expect(sqlite.rows).toEqual([{ id: 'same', empresaId: 'A', nombre: 'Ana' }])
  })

  it('conserva registros exclusivos de SQLite al migrar la partición Dexie', async () => {
    dexieRows.rows = [{ id: 'dexie-1', empresaId: 'A', nombre: 'Dexie' }]
    sqlite.rows = [{ id: 'sqlite-1', empresaId: 'A', nombre: 'SQLite' }]
    const result = await migrateDexieStoreToSqlite('cuentasContables', 'A')
    expect(result.migrated).toBe(1)
    expect(sqlite.rows.map(row => row.id).sort()).toEqual(['dexie-1', 'sqlite-1'])
    expect(sqlite.replaceStore).not.toHaveBeenCalled()
  })

  it('exige empresa para tablas con datos de clientes', async () => {
    await expect(migrateDexieStoreToSqlite('asientosContables'))
      .rejects.toThrow('COMPANY_SCOPE_REQUIRED')
    expect(sqlite.replaceStore).not.toHaveBeenCalled()
  })

  it('exige empresa para estados fiscales y configuración del archivero', async () => {
    await expect(migrateDexieStoreToSqlite('estadoEventosFiscales'))
      .rejects.toThrow('COMPANY_SCOPE_REQUIRED')
    await expect(migrateDexieStoreToSqlite('archiveroConfig'))
      .rejects.toThrow('COMPANY_SCOPE_REQUIRED')
    expect(sqlite.addMany).not.toHaveBeenCalled()
    expect(sqlite.replaceStore).not.toHaveBeenCalled()
  })

  it('no asigna filas históricas sin empresa a ninguna cartera', async () => {
    dexieRows.rows = [{ id: 'legacy', nombre: 'Registro histórico' }]
    const result = await migrateDexieStoreToSqlite('empleadosCliente', 'A')
    expect(result.migrated).toBe(0)
    expect(result.skippedUnassigned).toBe(1)
    expect(sqlite.rows).toEqual([])
  })

  it('rechaza documentos binarios antes de tocar SQLite', async () => {
    dexieRows.rows = [{ id: 'pdf', pais: 'EC', pdfBlob: new Blob(['pdf']) }]
    await expect(migrateDexieStoreToSqlite('normativasFiscales'))
      .rejects.toThrow('DEXIE_MIGRATION_BINARY_ADAPTER_REQUIRED')
    expect(sqlite.replaceStore).not.toHaveBeenCalled()
  })

  it('uses an atomic insert batch and never replaces the existing SQLite partition', async () => {
    dexieRows.rows = [{ id: 'a1', empresaId: 'A', codigo: '1.1' }]
    sqlite.rows = [{ id: 'old', empresaId: 'A' }]
    sqlite.addMany.mockRejectedValue(new Error('SQLITE_BATCH_ABORTED'))

    await expect(migrateDexieStoreToSqlite('cuentasContables', 'A'))
      .rejects.toThrow('SQLITE_BATCH_ABORTED')
    expect(sqlite.replaceStore).not.toHaveBeenCalled()
    expect(sqlite.rows).toEqual([{ id: 'old', empresaId: 'A' }])
  })
})
