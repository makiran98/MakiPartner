import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  migrated: vi.fn(async (_store: string) => ({ verified: true })),
  list: vi.fn(async (_store: string) => state.rows),
  get: vi.fn(async (_store: string, _id: string | number) => null as Record<string, unknown> | null),
  add: vi.fn(async (_store: string, record: Record<string, unknown>) => record.id ?? 1),
  put: vi.fn(async () => 'ok'),
}))
vi.mock('../db/database', () => ({
  db: { table: (store: string) => ({
    toArray: async () => state.rows.filter(row => row.store === store),
    get: async (id: string | number) => state.rows.find(row => row.id === id),
    add: async (record: Record<string, unknown>) => { state.rows.push(record); return record.id ?? 1 },
    put: async (record: Record<string, unknown>) => { const i=state.rows.findIndex(row=>row.id===record.id); if(i>=0) state.rows[i]=record; else state.rows.push(record) }
  }) }
}))
vi.mock('../db/sqliteRecords', () => ({ sqliteRecords: state }))
vi.mock('../db/sqliteMigration', () => ({ migrateDexieStoreToSqlite: state.migrated }))

import { agregarRrhhInterno, listarRrhhInterno } from './rrhhInternalData'

describe('RRHH internal SQLite adapter', () => {
  beforeEach(() => {
    state.rows = []
    state.migrated.mockClear()
    state.list.mockClear()
    state.add.mockClear()
    vi.stubGlobal('window', { makiElectron: { db: { records: {} } } })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('migrates the four office-only stores for management before reading', async () => {
    state.rows = [{ id: 1, email: 'boss@example.com' }]
    const rows = await listarRrhhInterno('personalInterno', true)
    expect(rows).toEqual(state.rows)
    expect(state.migrated).toHaveBeenCalledTimes(4)
    expect(state.migrated).toHaveBeenCalledWith('personalInterno', undefined, { forbidCompanyId: true })
    expect(state.migrated).toHaveBeenCalledWith('vacacionesPersonal', undefined, { forbidCompanyId: true })
    expect(state.migrated).toHaveBeenCalledWith('referenciasPersonal', undefined, { forbidCompanyId: true })
    expect(state.migrated).toHaveBeenCalledWith('asistenciaPersonal', undefined, { forbidCompanyId: true })
  })

  it('does not initiate migration from an employee renderer', async () => {
    state.rows = [{ id: 1, empleadoId: 1 }]
    await expect(listarRrhhInterno('vacacionesPersonal', false)).resolves.toEqual(state.rows)
    expect(state.migrated).not.toHaveBeenCalled()
    expect(state.list).toHaveBeenCalledWith('vacacionesPersonal')
  })

  it('prevents internal records from being assigned to client companies', async () => {
    await expect(agregarRrhhInterno('personalInterno', { id: 1, empresaId: 'CLIENT-A' }, true))
      .rejects.toThrow('Los registros de RRHH interno no deben asociarse a empresas clientes.')
    expect(state.add).not.toHaveBeenCalled()
  })
})
