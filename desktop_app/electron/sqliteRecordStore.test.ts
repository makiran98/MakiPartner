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

  it('aísla la configuración del Archivero por empresa aunque comparta el mismo ID', () => {
    setup()
    store.put('archiveroConfig', {
      id: 'A', empresaId: 'A', tolerancias: { ivaEsperadoPct: 15 }, reglas: []
    }, { companyId: 'A' })
    store.put('archiveroConfig', {
      id: 'B', empresaId: 'B', tolerancias: { ivaEsperadoPct: 12 }, reglas: []
    }, { companyId: 'B' })

    expect(store.get('archiveroConfig', 'A', { companyId: 'A' })).toMatchObject({
      empresaId: 'A', tolerancias: { ivaEsperadoPct: 15 }
    })
    expect(store.get('archiveroConfig', 'B', { companyId: 'B' })).toMatchObject({
      empresaId: 'B', tolerancias: { ivaEsperadoPct: 12 }
    })
    expect(() => store.get('archiveroConfig', 'A', { companyId: 'B' })).not.toThrow()
    expect(store.get('archiveroConfig', 'A', { companyId: 'B' })).toBeNull()
    expect(() => store.put('archiveroConfig', {
      id: 'wrong', empresaId: 'A', tolerancias: {}, reglas: []
    }, { companyId: 'B' })).toThrow('COMPANY_SCOPE_MISMATCH')
  })

  it('aísla el estado de declaración fiscal del mismo evento entre empresas', () => {
    setup()
    store.put('estadoEventosFiscales', {
      id: 'A::iva-2026-01', empresaId: 'A', eventoId: 'iva-2026-01',
      declarado: true, actualizadoEn: '2026-12-17T00:00:00.000Z'
    }, { companyId: 'A' })
    store.put('estadoEventosFiscales', {
      id: 'B::iva-2026-01', empresaId: 'B', eventoId: 'iva-2026-01',
      declarado: false, actualizadoEn: '2026-12-17T00:00:00.000Z'
    }, { companyId: 'B' })

    expect(store.list('estadoEventosFiscales', { companyId: 'A' })).toMatchObject([
      { empresaId: 'A', eventoId: 'iva-2026-01', declarado: true }
    ])
    expect(store.list('estadoEventosFiscales', { companyId: 'B' })).toMatchObject([
      { empresaId: 'B', eventoId: 'iva-2026-01', declarado: false }
    ])
    expect(store.get('estadoEventosFiscales', 'A::iva-2026-01', { companyId: 'B' })).toBeNull()
    expect(() => store.put('estadoEventosFiscales', {
      id: 'wrong', empresaId: 'A', eventoId: 'otro', declarado: true
    }, { companyId: 'B' })).toThrow('COMPANY_SCOPE_MISMATCH')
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

  it('aplica operaciones de inventario en una transacción y mantiene el aislamiento por empresa', () => {
    setup()
    store.put('inventarioProductos', { id: 'p1', empresaId: 'A', stock: 10 }, { companyId: 'A' })
    store.put('inventarioProductos', { id: 'p1', empresaId: 'B', stock: 90 }, { companyId: 'B' })
    const result = store.applyInventoryBatch([
      { type: 'check', store: 'inventarioProductos', key: 'p1', expected: { id: 'p1', empresaId: 'A', stock: 10 } },
      { type: 'put', store: 'inventarioProductos', record: { id: 'p1', empresaId: 'A', stock: 7 } },
      { type: 'add', store: 'inventarioMovimientos', record: { id: 'm1', empresaId: 'A', cantidad: 3 } }
    ], { companyId: 'A' })
    expect(result).toEqual({ operations: 3, affected: 2, companyId: 'A' })
    expect(store.get('inventarioProductos', 'p1', { companyId: 'A' })).toMatchObject({ stock: 7 })
    expect(store.get('inventarioProductos', 'p1', { companyId: 'B' })).toMatchObject({ stock: 90 })
    expect(store.list('inventarioMovimientos', { companyId: 'A' })).toHaveLength(1)
  })

  it('revierte el lote de inventario si falla una comprobación de concurrencia', () => {
    setup()
    store.put('inventarioProductos', { id: 'p1', empresaId: 'A', stock: 10 }, { companyId: 'A' })
    expect(() => store.applyInventoryBatch([
      { type: 'check', store: 'inventarioProductos', key: 'p1', expected: { id: 'p1', empresaId: 'A', stock: 99 } },
      { type: 'put', store: 'inventarioProductos', record: { id: 'p1', empresaId: 'A', stock: 5 } }
    ], { companyId: 'A' })).toThrow('SQLITE_INVENTORY_CONFLICT')
    expect(store.get('inventarioProductos', 'p1', { companyId: 'A' })).toMatchObject({ stock: 10 })
  })

  it('rechaza operaciones de inventario fuera del ámbito de la empresa', () => {
    setup()
    expect(() => store.applyInventoryBatch([{ type: 'put', store: 'inventarioProductos', record: { id: 'p1', empresaId: 'B', stock: 1 } }], { companyId: 'A' })).toThrow('COMPANY_SCOPE_MISMATCH')
    expect(() => store.applyInventoryBatch([{ type: 'put', store: 'empresas', record: { id: '1', nombre: 'No' } }], { companyId: 'A' })).toThrow('SQLITE_INVENTORY_STORE_NOT_ALLOWED')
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

  it('aísla lotes y configuración contable de inventario por empresa', () => {
    setup()
    store.put('inventarioLotes', {
      id: 'lot-1', empresaId: 'A', productoId: 'p1', numeroLote: 'A-01',
      cantidadDisponible: 8, fechaCaducidad: '2027-12-31'
    }, { companyId: 'A' })
    store.put('inventarioLotes', {
      id: 'lot-1', empresaId: 'B', productoId: 'p1', numeroLote: 'B-01',
      cantidadDisponible: 90, fechaCaducidad: '2028-12-31'
    }, { companyId: 'B' })
    store.put('inventarioConfigContable', {
      id: 'inv-account-A', empresaId: 'A', cuentaInventarioId: '1.1.01', activa: true
    }, { companyId: 'A' })
    store.put('cuentasContables', {
      id: '1.1.01', empresaId: 'A', codigo: '1.1.01', nombre: 'Inventario'
    }, { companyId: 'A' })

    expect(store.list('inventarioLotes', { companyId: 'A' })).toMatchObject([
      { empresaId: 'A', numeroLote: 'A-01', cantidadDisponible: 8 }
    ])
    expect(store.get('inventarioLotes', 'lot-1', { companyId: 'B' })).toMatchObject({
      empresaId: 'B', numeroLote: 'B-01', cantidadDisponible: 90
    })
    expect(store.get('inventarioConfigContable', 'inv-account-A', { companyId: 'B' })).toBeNull()
    expect(store.list('cuentasContables', { companyId: 'B' })).toEqual([])
  })

  it('no permite mutar cuentas o asientos mediante el lote transaccional exclusivo de inventario', () => {
    setup()
    expect(() => store.applyInventoryBatch([
      { type: 'put', store: 'cuentasContables', record: { id: '1.1.01', empresaId: 'A' } }
    ], { companyId: 'A' })).toThrow('SQLITE_INVENTORY_STORE_NOT_ALLOWED')
    expect(store.list('cuentasContables', { companyId: 'A' })).toEqual([])
  })


  it('confirma producto, existencia, lote y movimiento como una sola operación atómica', () => {
    setup()
    store.put('inventarioProductos', {
      id: 'p-atomic', empresaId: 'A', stock: 10, costoPromedio: 2
    }, { companyId: 'A' })
    store.put('inventarioExistencias', {
      id: 'stk-atomic', empresaId: 'A', productoId: 'p-atomic',
      bodegaId: 'wh-1', cantidad: 10
    }, { companyId: 'A' })
    store.put('inventarioLotes', {
      id: 'lot-atomic', empresaId: 'A', productoId: 'p-atomic',
      bodegaId: 'wh-1', cantidadDisponible: 10, fechaCaducidad: '2027-12-31'
    }, { companyId: 'A' })

    expect(() => store.applyInventoryBatch([
      { type: 'check', store: 'inventarioProductos', key: 'p-atomic',
        expected: { id: 'p-atomic', empresaId: 'A', stock: 10, costoPromedio: 2 } },
      { type: 'check', store: 'inventarioExistencias', key: 'stk-atomic',
        expected: { id: 'stk-atomic', empresaId: 'A', productoId: 'p-atomic', bodegaId: 'wh-1', cantidad: 10 } },
      { type: 'check', store: 'inventarioLotes', key: 'lot-atomic',
        expected: { id: 'lot-atomic', empresaId: 'A', productoId: 'p-atomic', bodegaId: 'wh-1', cantidadDisponible: 10, fechaCaducidad: '2027-12-31' } },
      { type: 'put', store: 'inventarioProductos',
        record: { id: 'p-atomic', empresaId: 'A', stock: 7, costoPromedio: 2 } },
      { type: 'put', store: 'inventarioExistencias',
        record: { id: 'stk-atomic', empresaId: 'A', productoId: 'p-atomic', bodegaId: 'wh-1', cantidad: 7 } },
      { type: 'put', store: 'inventarioLotes',
        record: { id: 'lot-atomic', empresaId: 'A', productoId: 'p-atomic', bodegaId: 'wh-1', cantidadDisponible: 7, fechaCaducidad: '2027-12-31' } },
      { type: 'add', store: 'inventarioMovimientos',
        record: { id: 'mov-atomic', empresaId: 'A', productoId: 'p-atomic', tipo: 'salida', cantidad: 3 } },
      { type: 'check', store: 'inventarioBodegas', key: 'missing',
        expected: { id: 'missing', empresaId: 'A' } }
    ], { companyId: 'A' })).toThrow('SQLITE_INVENTORY_CONFLICT')

    expect(store.get('inventarioProductos', 'p-atomic', { companyId: 'A' })?.stock).toBe(10)
    expect(store.get('inventarioExistencias', 'stk-atomic', { companyId: 'A' })?.cantidad).toBe(10)
    expect(store.get('inventarioLotes', 'lot-atomic', { companyId: 'A' })?.cantidadDisponible).toBe(10)
    expect(store.list('inventarioMovimientos', { companyId: 'A' })).toEqual([])
  })

  it('rechaza actualizar o eliminar inventario sin una precondición de concurrencia', () => {
    setup()
    store.put('inventarioProductos', { id: 'guarded', empresaId: 'A', stock: 8 }, { companyId: 'A' })

    expect(() => store.applyInventoryBatch([
      { type: 'put', store: 'inventarioProductos',
        record: { id: 'guarded', empresaId: 'A', stock: 2 } }
    ], { companyId: 'A' })).toThrow('SQLITE_INVENTORY_PRECONDITION_REQUIRED')

    expect(() => store.applyInventoryBatch([
      { type: 'remove', store: 'inventarioProductos', key: 'guarded' }
    ], { companyId: 'A' })).toThrow('SQLITE_INVENTORY_PRECONDITION_REQUIRED')

    expect(store.get('inventarioProductos', 'guarded', { companyId: 'A' })?.stock).toBe(8)
  })

  it('confirma movimientos de inventario de una empresa sin alterar saldos de otra', () => {
    setup()
    store.put('inventarioProductos', { id: 'shared-id', empresaId: 'A', stock: 5 }, { companyId: 'A' })
    store.put('inventarioProductos', { id: 'shared-id', empresaId: 'B', stock: 50 }, { companyId: 'B' })
    store.applyInventoryBatch([
      { type: 'check', store: 'inventarioProductos', key: 'shared-id',
        expected: { id: 'shared-id', empresaId: 'A', stock: 5 } },
      { type: 'put', store: 'inventarioProductos',
        record: { id: 'shared-id', empresaId: 'A', stock: 4 } },
      { type: 'add', store: 'inventarioMovimientos',
        record: { id: 'out-A', empresaId: 'A', productoId: 'shared-id', cantidad: 1 } }
    ], { companyId: 'A' })

    expect(store.get('inventarioProductos', 'shared-id', { companyId: 'A' })?.stock).toBe(4)
    expect(store.get('inventarioProductos', 'shared-id', { companyId: 'B' })?.stock).toBe(50)
    expect(store.list('inventarioMovimientos', { companyId: 'B' })).toEqual([])
  })

})


  it('no permite que put inserte un registro inexistente usando expected=null', () => {
    setup()
    expect(() => store.applyInventoryBatch([
      { type: 'check', store: 'inventarioProductos', key: 'missing', expected: null },
      { type: 'put', store: 'inventarioProductos', record: { id: 'missing', empresaId: 'A', stock: 1 } }
    ], { companyId: 'A' })).toThrow('SQLITE_INVENTORY_PRECONDITION_REQUIRED')
    expect(store.get('inventarioProductos', 'missing', { companyId: 'A' })).toBeNull()
  })

  it('no permite eliminar un registro cuya precondición indica que no existe', () => {
    setup()
    expect(() => store.applyInventoryBatch([
      { type: 'check', store: 'inventarioProductos', key: 'missing', expected: null },
      { type: 'remove', store: 'inventarioProductos', key: 'missing' }
    ], { companyId: 'A' })).toThrow('SQLITE_INVENTORY_PRECONDITION_REQUIRED')
  })

  it('rechaza precondiciones y mutaciones duplicadas para la misma clave', () => {
    setup()
    store.put('inventarioProductos', { id: 'p-dup', empresaId: 'A', stock: 5 }, { companyId: 'A' })
    expect(() => store.applyInventoryBatch([
      { type: 'check', store: 'inventarioProductos', key: 'p-dup', expected: { id: 'p-dup', empresaId: 'A', stock: 5 } },
      { type: 'check', store: 'inventarioProductos', key: 'p-dup', expected: { id: 'p-dup', empresaId: 'A', stock: 5 } }
    ], { companyId: 'A' })).toThrow('SQLITE_INVENTORY_DUPLICATE_PRECONDITION')
    expect(() => store.applyInventoryBatch([
      { type: 'check', store: 'inventarioProductos', key: 'p-dup', expected: { id: 'p-dup', empresaId: 'A', stock: 5 } },
      { type: 'put', store: 'inventarioProductos', record: { id: 'p-dup', empresaId: 'A', stock: 4 } },
      { type: 'put', store: 'inventarioProductos', record: { id: 'p-dup', empresaId: 'A', stock: 3 } }
    ], { companyId: 'A' })).toThrow('SQLITE_INVENTORY_DUPLICATE_MUTATION')
    expect(store.get('inventarioProductos', 'p-dup', { companyId: 'A' })?.stock).toBe(5)
  })
