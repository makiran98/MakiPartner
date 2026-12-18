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

  it('aísla configuración contable y facturas OCR de Inventario por empresa', () => {
    setup()
    store.put('inventarioConfigContable', { id: 'cfg', empresaId: 'A', cuentaInventarioId: 'A-INV' }, { companyId: 'A' })
    store.put('inventarioConfigContable', { id: 'cfg', empresaId: 'B', cuentaInventarioId: 'B-INV' }, { companyId: 'B' })
    store.put('inventarioFacturasOCR', { id: 'ocr', empresaId: 'A', documentoRef: 'A-001' }, { companyId: 'A' })
    store.put('inventarioFacturasOCR', { id: 'ocr', empresaId: 'B', documentoRef: 'B-001' }, { companyId: 'B' })
    expect(store.get('inventarioConfigContable', 'cfg', { companyId: 'A' })?.cuentaInventarioId).toBe('A-INV')
    expect(store.get('inventarioConfigContable', 'cfg', { companyId: 'B' })?.cuentaInventarioId).toBe('B-INV')
    expect(store.get('inventarioFacturasOCR', 'ocr', { companyId: 'A' })?.documentoRef).toBe('A-001')
    expect(store.get('inventarioFacturasOCR', 'ocr', { companyId: 'B' })?.documentoRef).toBe('B-001')
  })

  it('migra el esquema inicial sin perder filas y permite el mismo ID en otra empresa', () => {
    connection = new Database(':memory:')
    connection.exec(`
      CREATE TABLE maki_app_records (
        store_name TEXT NOT NULL,
        record_key TEXT NOT NULL,
        company_id TEXT,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (store_name, record_key)
      );
      CREATE INDEX idx_maki_app_records_company
        ON maki_app_records(store_name, company_id);
    `)
    connection.prepare(`
      INSERT INTO maki_app_records (store_name, record_key, company_id, payload)
      VALUES ('asientosContables', '1', 'A', ?)
    `).run(JSON.stringify({ id: '1', empresaId: 'A', total: 10 }))
    store = createSqliteRecordStore(connection)

    store.add('asientosContables', { id: '1', empresaId: 'B', total: 20 }, { companyId: 'B' })

    expect(store.get('asientosContables', '1', { companyId: 'A' })).toMatchObject({ total: 10 })
    expect(store.get('asientosContables', '1', { companyId: 'B' })).toMatchObject({ total: 20 })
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

  it('inserta lotes contables en una transacción y mantiene aisladas las empresas', () => {
    setup()
    const ids = store.addMany('asientosContables', [
      { id: 'A-1', empresaId: 'A', fecha: '2026-01-31', total: 100 },
      { id: 'A-2', empresaId: 'A', fecha: '2026-02-28', total: 200 }
    ], { companyId: 'A' })
    expect(ids).toEqual(['A-1', 'A-2'])
    expect(store.list('asientosContables', { companyId: 'A' })).toHaveLength(2)
    expect(store.list('asientosContables', { companyId: 'B' })).toEqual([])
  })

  it('revierte el lote completo si un asiento pertenece a otra empresa', () => {
    setup()
    expect(() => store.addMany('asientosContables', [
      { id: 'A-1', empresaId: 'A', total: 100 },
      { id: 'B-1', empresaId: 'B', total: 200 }
    ], { companyId: 'A' })).toThrow('COMPANY_SCOPE_MISMATCH')
    expect(store.list('asientosContables', { companyId: 'A' })).toEqual([])
  })

  it('revierte el lote completo si un identificador ya existe', () => {
    setup()
    store.add('asientosContables', { id: 'A-1', empresaId: 'A', total: 100 }, { companyId: 'A' })
    expect(() => store.addMany('asientosContables', [
      { id: 'A-2', empresaId: 'A', total: 200 },
      { id: 'A-1', empresaId: 'A', total: 300 }
    ], { companyId: 'A' })).toThrow()
    expect(store.list('asientosContables', { companyId: 'A' })).toEqual([
      { id: 'A-1', empresaId: 'A', total: 100 }
    ])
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

  it('aplica mutaciones de varias tablas de inventario en una sola transacción', () => {
    setup()
    store.applyBatch([
      { type: 'put', store: 'inventarioProductos', record: { id: 'p1', empresaId: 'A', stock: 8 } },
      { type: 'put', store: 'inventarioExistencias', record: { id: 's1', empresaId: 'A', productoId: 'p1', cantidad: 8 } },
      { type: 'add', store: 'inventarioMovimientos', record: { id: 'm1', empresaId: 'A', productoId: 'p1', cantidad: 8 } }
    ], { companyId: 'A' })
    expect(store.get('inventarioProductos', 'p1', { companyId: 'A' })?.stock).toBe(8)
    expect(store.list('inventarioExistencias', { companyId: 'A' })).toHaveLength(1)
    expect(store.list('inventarioMovimientos', { companyId: 'A' })).toHaveLength(1)
  })

  it('revierte el lote completo si una escritura de inventario falla', () => {
    setup()
    store.put('inventarioProductos', { id: 'p1', empresaId: 'A', stock: 4 }, { companyId: 'A' })
    expect(() => store.applyBatch([
      { type: 'put', store: 'inventarioProductos', record: { id: 'p1', empresaId: 'A', stock: 0 } },
      { type: 'add', store: 'inventarioMovimientos', record: { id: 'm1', empresaId: 'A', cantidad: 4 } },
      { type: 'add', store: 'inventarioMovimientos', record: { id: 'm1', empresaId: 'A', cantidad: 99 } }
    ], { companyId: 'A' })).toThrow()
    expect(store.get('inventarioProductos', 'p1', { companyId: 'A' })?.stock).toBe(4)
    expect(store.list('inventarioMovimientos', { companyId: 'A' })).toEqual([])
  })

  it('rechaza una mutación multiempresa sin modificar ninguna tabla', () => {
    setup()
    expect(() => store.applyBatch([
      { type: 'put', store: 'inventarioProductos', record: { id: 'pA', empresaId: 'A' } },
      { type: 'put', store: 'inventarioExistencias', record: { id: 'sB', empresaId: 'B' } }
    ], { companyId: 'A' })).toThrow('COMPANY_SCOPE_MISMATCH')
    expect(store.list('inventarioProductos', { companyId: 'A' })).toEqual([])
    expect(store.list('inventarioExistencias', { companyId: 'B' })).toEqual([])
  })
  it('rechaza una operación calculada con existencias obsoletas sin modificar ninguna tabla', () => {
    setup()
    const original = { id: 'p1', empresaId: 'A', stock: 5, actualizadoEn: 'v1' }
    store.put('inventarioProductos', original, { companyId: 'A' })
    const staleSnapshot = { ...original }
    store.put('inventarioProductos', { ...original, stock: 2, actualizadoEn: 'v2' }, { companyId: 'A' })
    expect(() => store.applyBatch([
      { type: 'check', store: 'inventarioProductos', key: 'p1', expected: staleSnapshot },
      { type: 'put', store: 'inventarioProductos', record: { ...staleSnapshot, stock: 4 } },
      { type: 'add', store: 'inventarioMovimientos', record: { id: 'm-stale', empresaId: 'A', cantidad: 1 } }
    ], { companyId: 'A' })).toThrow('SQLITE_INVENTORY_CONFLICT')
    expect(store.get('inventarioProductos', 'p1', { companyId: 'A' })).toMatchObject({ stock: 2, actualizadoEn: 'v2' })
    expect(store.list('inventarioMovimientos', { companyId: 'A' })).toEqual([])
  })
  it('acepta snapshots iguales aunque cambie el orden de las propiedades JSON', () => {
    setup()
    store.put('inventarioProductos', {
      id: 'p-order', empresaId: 'A', stock: 5, metadata: { lote: 'L1', origen: 'compra' }
    }, { companyId: 'A' })
    expect(store.applyBatch([
      { type: 'check', store: 'inventarioProductos', key: 'p-order', expected: {
        metadata: { origen: 'compra', lote: 'L1' }, stock: 5, empresaId: 'A', id: 'p-order'
      } },
      { type: 'put', store: 'inventarioProductos', record: {
        id: 'p-order', empresaId: 'A', stock: 4, metadata: { origen: 'compra', lote: 'L1' }
      } }
    ], { companyId: 'A' })).toMatchObject({ affected: 1, companyId: 'A' })
    expect(store.get('inventarioProductos', 'p-order', { companyId: 'A' })?.stock).toBe(4)
  })

  it('no permite nombres de almacén fuera del registro aprobado', () => {
    setup()
    expect(() => store.list('usuarios')).toThrow('SQLITE_STORE_NOT_ALLOWED')
  })
})
