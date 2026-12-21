import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  list: vi.fn(async (_store: string, _companyId: string | number) => state.rows),
  replaceStore: vi.fn(async (_store: string, rows: Record<string, unknown>[]) => { state.rows = [...rows] })
}))

vi.mock('../db/database', () => ({ db: {} }))
vi.mock('../db/sqliteRecords', () => ({ sqliteRecords: state }))

import { asegurarPlanCuentas, obtenerPlanCuentas } from './planCuentasSeeder'

describe('planCuentasSeeder — SQLite desktop', () => {
  afterEach(() => vi.unstubAllGlobals())

  beforeEach(() => {
    state.rows = []
    state.list.mockClear()
    state.replaceStore.mockClear()
    vi.stubGlobal('window', { makiElectron: { db: { records: {} } } })
  })

  it('crea el plan en SQLite y conserva las cuentas personalizadas', async () => {
    state.rows = [{
      id: 'A-1.1.01', empresaId: 'A', codigo: '1.1.01',
      nombre: 'Caja personalizada', tipo: 'activo', naturaleza: 'deudora',
      nivel: 3, padreId: '1.1'
    }]

    const result = await asegurarPlanCuentas('A')

    expect(result.creadoNuevo).toBe(true)
    expect(result.totalCuentas).toBeGreaterThan(1)
    expect(state.replaceStore).toHaveBeenCalledTimes(1)
    expect(state.rows.find(row => row.codigo === '1.1.01')?.nombre).toBe('Caja personalizada')
    expect(state.rows.every(row => row.empresaId === 'A')).toBe(true)
  })

  it('lee el plan desde SQLite y no desde Dexie en escritorio', async () => {
    state.rows = [{
      id: 'A-1.1.01', empresaId: 'A', codigo: '1.1.01',
      nombre: 'Caja', tipo: 'activo', naturaleza: 'deudora',
      nivel: 3, padreId: '1.1'
    }]

    const rows = await obtenerPlanCuentas('A')

    expect(rows.length).toBeGreaterThan(1)
    expect(rows.find(row => row.codigo === '1.1.01')?.nombre).toBe('Caja')
    expect(state.list).toHaveBeenCalledWith('cuentasContables', 'A')
  })
})
