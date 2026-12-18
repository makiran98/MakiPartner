import { beforeEach, describe, expect, it, vi } from 'vitest'

const dexieRows = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }))
const sqlite = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  list: vi.fn(async (_store: string, _companyId?: string | number) => sqlite.rows),
  replaceStore: vi.fn(async (_store: string, records: Record<string, unknown>[]) => { sqlite.rows = [...records] })
}))

vi.mock('./database', () => ({
  db: { table: () => ({ toArray: async () => dexieRows.rows }) }
}))
vi.mock('./sqliteRecords', () => ({ sqliteRecords: sqlite }))

import { migrateDexieStoreToSqlite } from './sqliteMigration'

describe('migrateDexieStoreToSqlite', () => {
  beforeEach(() => {
    dexieRows.rows = []
    sqlite.rows = []
    sqlite.list.mockClear()
    sqlite.replaceStore.mockClear()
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
    expect(sqlite.replaceStore).toHaveBeenCalledWith('cuentasContables', [
      { id: 'a0', empresaId: 'A', nombre: 'Anterior A' },
      { id: 'a1', empresaId: 'A', codigo: '1.1', nombre: 'Caja A' }
    ], 'A')
    expect(sqlite.rows).toEqual([
      { id: 'a0', empresaId: 'A', nombre: 'Anterior A' },
      { id: 'a1', empresaId: 'A', codigo: '1.1', nombre: 'Caja A' }
    ])
  })

  it('no sobrescribe un registro SQLite con contenido distinto para la misma clave', async () => {
    dexieRows.rows = [{ id: 'same', empresaId: 'A', nombre: 'Dexie' }]
    sqlite.rows = [{ id: 'same', empresaId: 'A', nombre: 'SQLite' }]
    await expect(migrateDexieStoreToSqlite('cuentasContables', 'A'))
      .rejects.toThrow('DEXIE_MIGRATION_CONFLICT:cuentasContables:same')
    expect(sqlite.replaceStore).not.toHaveBeenCalled()
    expect(sqlite.rows).toEqual([{ id: 'same', empresaId: 'A', nombre: 'SQLite' }])
  })

  it('conserva registros exclusivos de SQLite al migrar la partición Dexie', async () => {
    dexieRows.rows = [{ id: 'dexie-1', empresaId: 'A', nombre: 'Dexie' }]
    sqlite.rows = [{ id: 'sqlite-1', empresaId: 'A', nombre: 'SQLite' }]
    const result = await migrateDexieStoreToSqlite('cuentasContables', 'A')
    expect(result.migrated).toBe(1)
    expect(sqlite.rows.map(row => row.id).sort()).toEqual(['dexie-1', 'sqlite-1'])
  })

  it('exige empresa para tablas con datos de clientes', async () => {
    await expect(migrateDexieStoreToSqlite('asientosContables'))
      .rejects.toThrow('COMPANY_SCOPE_REQUIRED')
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

  it('revierte la partición anterior si la verificación no coincide', async () => {
    dexieRows.rows = [{ id: 'a1', empresaId: 'A', codigo: '1.1' }]
    sqlite.rows = [{ id: 'old', empresaId: 'A' }]
    sqlite.list.mockImplementationOnce(async () => [{ id: 'old', empresaId: 'A' }])
    sqlite.list.mockImplementationOnce(async () => [])
    sqlite.list.mockImplementationOnce(async () => sqlite.rows)

    await expect(migrateDexieStoreToSqlite('cuentasContables', 'A'))
      .rejects.toThrow('DEXIE_MIGRATION_VERIFICATION_FAILED')
    expect(sqlite.rows).toEqual([{ id: 'old', empresaId: 'A' }])
  })
})
