import { afterEach, describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { createSqliteRecordStore } from './sqliteRecordStore.cjs'

describe('SQLite record store — migración progresiva de Dexie', () => {
  let connection: InstanceType<typeof Database>
  let store: ReturnType<typeof createSqliteRecordStore>

  afterEach(() => {
    if (connection?.open) connection.close()
  })

  function setup() {
    connection = new Database(':memory:')
    store = createSqliteRecordStore(connection)
  }

  it('guarda registros dentro de SQLite y separa estrictamente las empresas', () => {
    setup()
    store.put('empleadosCliente', { id: 1, empresaId: 'A', nombre: 'Ana' }, { companyId: 'A' })
    store.put('empleadosCliente', { id: 1, empresaId: 'B', nombre: 'Beto' }, { companyId: 'B' })

    expect(store.list('empleadosCliente', { companyId: 'A' })).toEqual([
      { id: 1, empresaId: 'A', nombre: 'Ana' }
    ])
    expect(store.list('empleadosCliente', { companyId: 'B' })).toEqual([
      { id: 1, empresaId: 'B', nombre: 'Beto' }
    ])
    expect(store.get('empleadosCliente', 1, { companyId: 'A' })?.nombre).toBe('Ana')
    expect(store.get('empleadosCliente', 1, { companyId: 'B' })?.nombre).toBe('Beto')
  })

  it('genera identificadores numéricos dentro de SQLite para registros nuevos', () => {
    setup()
    const first = store.add('personalInterno', { nombre: 'Ana', estado: 'Activo' })
    const second = store.add('personalInterno', { nombre: 'Luis', estado: 'Activo' })
    expect(first).toBe(1)
    expect(second).toBe(2)
    expect(store.get('personalInterno', first)).toMatchObject({ id: 1, nombre: 'Ana' })
  })

  it('rechaza escrituras sin empresa o con empresa distinta a la autorizada', () => {
    setup()
    expect(() => store.put('asientosContables', { id: 'x', empresaId: 'B' }, { companyId: 'A' }))
      .toThrow('COMPANY_SCOPE_MISMATCH')
    expect(() => store.list('asientosContables')).toThrow('COMPANY_SCOPE_REQUIRED')
    expect(() => store.put('asientosContables', { id: 'x', empresaId: 'A' })).toThrow('COMPANY_SCOPE_REQUIRED')
  })

  it('reemplaza los registros de una empresa sin tocar otras empresas', () => {
    setup()
    store.put('inventarioProductos', { id: 'a1', empresaId: 'A', nombre: 'Viejo A' }, { companyId: 'A' })
    store.put('inventarioProductos', { id: 'b1', empresaId: 'B', nombre: 'B' }, { companyId: 'B' })

    store.replaceStore('inventarioProductos', [
      { id: 'a2', empresaId: 'A', nombre: 'Nuevo A' }
    ], { companyId: 'A' })

    expect(store.list('inventarioProductos', { companyId: 'A' }).map(row => row.id)).toEqual(['a2'])
    expect(store.list('inventarioProductos', { companyId: 'B' }).map(row => row.id)).toEqual(['b1'])
  })

  it('importa un dump Dexie preservando filas y claves sin asignar empresas antiguas', () => {
    setup()
    const dump = {
      formatName: 'dexie',
      data: {
        tables: [
          { name: 'empleadosCliente', rowCount: 2 },
          { name: 'personalInterno', rowCount: 1 }
        ],
        data: [
          { tableName: 'empleadosCliente', rows: [
            { id: 1, empresaId: 'A', nombre: 'Ana' },
            { id: 2, nombre: 'Sin asignar' }
          ] },
          { tableName: 'personalInterno', rows: [
            { id: 7, nombre: 'Personal despacho' }
          ] }
        ]
      }
    }

    expect(store.importDexieDump(dump)).toEqual({ stores: 2, records: 3 })
    expect(store.list('empleadosCliente', { companyId: 'A' })).toEqual([
      { id: 1, empresaId: 'A', nombre: 'Ana' }
    ])
    expect(store.list('personalInterno')).toEqual([
      { id: 7, nombre: 'Personal despacho' }
    ])
    expect(() => store.importDexieDump(dump)).toThrow()
  })

  it('rechaza campos Blob/binarios para no perder archivos durante la migración', () => {
    setup()
    expect(() => store.put('normativasFiscales', {
      id: 'ecuador-2026', pais: 'EC', pdfBlob: new Blob(['pdf'])
    })).toThrow('SQLITE_BINARY_FIELD_REQUIRES_DEDICATED_MIGRATION')
    expect(store.list('normativasFiscales')).toEqual([])
  })

  it('no permite nombres de almacén fuera del registro aprobado', () => {
    setup()
    expect(() => store.list('usuarios')).toThrow('SQLITE_STORE_NOT_ALLOWED')
  })
})
