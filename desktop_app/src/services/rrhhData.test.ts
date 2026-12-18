import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  migrated: vi.fn(async (_store: string, _companyId: string) => ({ verified: true })),
  list: vi.fn(async (_store: string, _companyId: string) => state.rows),
  get: vi.fn(async (_store: string, _id: string | number, _companyId: string) => null as Record<string, unknown> | null),
  add: vi.fn(async (_store: string, record: Record<string, unknown>, _companyId: string) => record.id ?? 101),
  put: vi.fn(async () => 'ok'),
  remove: vi.fn(async () => true),
  dexieRows: [] as Record<string, unknown>[],
}))

vi.mock('../db/database', () => ({
  db: {
    table: (store: string) => ({
      where: (index: string) => ({
        equals: (value: string) => ({
          toArray: async () => state.dexieRows.filter(row => index === 'empresaId' && String(row.empresaId) === value && row.store === store)
        })
      }),
      get: async (id: string | number) => state.dexieRows.find(row => row.id === id),
      add: async (record: Record<string, unknown>) => { state.dexieRows.push(record); return record.id ?? 1 },
      put: async (record: Record<string, unknown>) => { const index = state.dexieRows.findIndex(row => row.id === record.id); if (index >= 0) state.dexieRows[index] = record; else state.dexieRows.push(record) },
      delete: async (id: string | number) => { state.dexieRows = state.dexieRows.filter(row => row.id !== id) }
    })
  }
}))
vi.mock('../db/sqliteRecords', () => ({ sqliteRecords: state }))
vi.mock('../db/sqliteMigration', () => ({ migrateDexieStoreToSqlite: state.migrated }))

import { agregarRrhhEmpresa, ensureRrhhCompanyMigrated, listarRrhhEmpresa, obtenerRrhhEmpresa } from './rrhhData'

describe('RRHH company-scoped data adapter', () => {
  beforeEach(() => {
    state.rows = []
    state.dexieRows = []
    state.migrated.mockClear()
    state.list.mockClear()
    state.get.mockClear()
    state.add.mockClear()
    state.put.mockClear()
    state.remove.mockClear()
    vi.stubGlobal('window', { makiElectron: { db: { records: {} } } })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('migrates all four RRHH stores once and reads only the selected company from SQLite', async () => {
    state.rows = [{ id: 7, empresaId: 'A', nombre: 'Ana' }]
    const rows = await listarRrhhEmpresa('empleadosCliente', 'A')
    expect(rows).toEqual([{ id: 7, empresaId: 'A', nombre: 'Ana' }])
    expect(state.migrated).toHaveBeenCalledTimes(4)
    expect(state.migrated).toHaveBeenCalledWith('empleadosCliente', 'A', { countUnassigned: false })
    expect(state.migrated).toHaveBeenCalledWith('vacacionesCliente', 'A', { countUnassigned: false })
    expect(state.migrated).toHaveBeenCalledWith('referenciasCliente', 'A', { countUnassigned: false })
    expect(state.migrated).toHaveBeenCalledWith('asistenciaNovedades', 'A', { countUnassigned: false })
    expect(state.list).toHaveBeenCalledWith('empleadosCliente', 'A')
  })

  it('rejects writes that attempt to cross the active company boundary', async () => {
    await expect(agregarRrhhEmpresa('empleadosCliente', { id: 8, empresaId: 'B' }, 'A'))
      .rejects.toThrow('COMPANY_SCOPE_MISMATCH')
    expect(state.add).not.toHaveBeenCalled()
  })

  it('keeps browser fallback queries scoped to the selected company', async () => {
    vi.stubGlobal('window', {})
    state.dexieRows = [
      { id: 1, empresaId: 'A', store: 'empleadosCliente' },
      { id: 2, empresaId: 'B', store: 'empleadosCliente' },
    ]
    const rows = await listarRrhhEmpresa('empleadosCliente', 'A')
    expect(rows.map(row => row.id)).toEqual([1])
    expect(state.migrated).not.toHaveBeenCalled()
  })

  it('does not return a record from another company by primary key', async () => {
    vi.stubGlobal('window', {})
    state.dexieRows = [{ id: 9, empresaId: 'B' }]
    await expect(obtenerRrhhEmpresa('empleadosCliente', 9, 'A')).resolves.toBeUndefined()
  })
})
