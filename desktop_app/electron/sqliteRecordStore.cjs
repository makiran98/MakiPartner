'use strict'

// SQLite-backed replacement for the Dexie object stores.
// The parent SQLite file is encrypted by better-sqlite3-multiple-ciphers;
// payloads therefore never leave the encrypted database as plaintext files.

const STORES = Object.freeze([
  'empresas', 'configuracion', 'activosEstudio', 'empleadosCliente',
  'personalInterno', 'vacacionesPersonal', 'referenciasPersonal',
  'asistenciaPersonal', 'inventarioCliente', 'miembrosEquipo',
  'eventosFiscales', 'estadoEventosFiscales', 'mensajesChat', 'normativasFiscales', 'syncQueue',
  'vacacionesCliente', 'referenciasCliente', 'asistenciaNovedades',
  'cuentasContables', 'asientosContables', 'cobrosPagos',
  'archiveroDocumentos', 'archiveroConfig', 'inventarioProductos', 'inventarioBodegas',
  'inventarioMovimientos', 'inventarioExistencias', 'inventarioOperaciones',
  'inventarioLotes', 'inventarioConfigContable', 'inventarioFacturasOCR'
])

// Stores whose rows belong to one client company. Legacy rows without an
// explicit company id are retained with company_id=NULL and are never returned
// by a company-scoped read until an accountant assigns them deliberately.
const COMPANY_SCOPED_STORES = new Set([
  'activosEstudio', 'empleadosCliente', 'inventarioCliente', 'estadoEventosFiscales',
  'vacacionesCliente', 'referenciasCliente', 'asistenciaNovedades',
  'cuentasContables', 'asientosContables', 'cobrosPagos',
  'archiveroDocumentos', 'archiveroConfig', 'inventarioProductos', 'inventarioBodegas',
  'inventarioMovimientos', 'inventarioExistencias', 'inventarioOperaciones',
  'inventarioLotes', 'inventarioConfigContable', 'inventarioFacturasOCR'
])
const STORE_SET = new Set(STORES)
const NUMERIC_ID_STORES = new Set([
  'empresas', 'configuracion', 'empleadosCliente', 'personalInterno',
  'vacacionesPersonal', 'referenciasPersonal', 'inventarioCliente',
  'vacacionesCliente', 'referenciasCliente', 'archiveroDocumentos', 'syncQueue'
])

function assertStore(store) {
  if (!STORE_SET.has(store)) throw new Error('SQLITE_STORE_NOT_ALLOWED')
}
function normalizeKey(value) {
  if (typeof value !== 'string' && typeof value !== 'number') throw new Error('SQLITE_RECORD_KEY_REQUIRED')
  const key = String(value)
  if (!key || key.length > 512) throw new Error('SQLITE_RECORD_KEY_INVALID')
  return key
}
function companyOf(record) {
  const value = record?.empresaId ?? record?.empresa_id ?? record?.companyId ?? record?.company_id
  if (value === undefined || value === null || value === '') return null
  const id = String(value)
  if (id.length > 128) throw new Error('SQLITE_COMPANY_ID_INVALID')
  return id
}
function serializeRecord(record) {
  const visit = (value, seen = new Set()) => {
    if (!value || typeof value !== 'object') return
    if (typeof Blob !== 'undefined' && value instanceof Blob) throw new Error('SQLITE_BINARY_FIELD_REQUIRES_DEDICATED_MIGRATION')
    if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) throw new Error('SQLITE_BINARY_FIELD_REQUIRES_DEDICATED_MIGRATION')
    if (seen.has(value)) throw new Error('SQLITE_RECORD_CIRCULAR_REFERENCE')
    seen.add(value)
    for (const child of Object.values(value)) visit(child, seen)
    seen.delete(value)
  }
  visit(record)
  return JSON.stringify(record)
}
function recordKey(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error('SQLITE_RECORD_INVALID')
  return normalizeKey(record.id)
}
function decode(row) {
  if (!row) return null
  return JSON.parse(row.payload)
}

function createSqliteRecordStore(database) {
  if (!database || database.open !== true || typeof database.prepare !== 'function' || typeof database.transaction !== 'function') {
    throw new TypeError('Se requiere una conexión SQLite abierta')
  }

  database.exec(`
    CREATE TABLE IF NOT EXISTS maki_app_records (
      store_name TEXT NOT NULL,
      scope_key TEXT NOT NULL DEFAULT '',
      record_key TEXT NOT NULL,
      company_id TEXT,
      payload TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (store_name, scope_key, record_key)
    );
  `)
  // Upgrade the short-lived first schema safely: include the company in the
  // primary key so identical IDs in two client companies never collide.
  const columns = database.prepare('PRAGMA table_info(maki_app_records)').all()
  if (!columns.some(column => column.name === 'scope_key')) {
    const migrateSchema = database.transaction(() => {
      database.exec('DROP INDEX IF EXISTS idx_maki_app_records_company')
      database.exec('ALTER TABLE maki_app_records RENAME TO maki_app_records_legacy_scope')
      database.exec(`
        CREATE TABLE maki_app_records (
          store_name TEXT NOT NULL,
          scope_key TEXT NOT NULL DEFAULT '',
          record_key TEXT NOT NULL,
          company_id TEXT,
          payload TEXT NOT NULL,
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          PRIMARY KEY (store_name, scope_key, record_key)
        )
      `)
      database.exec(`
        INSERT INTO maki_app_records (store_name, scope_key, record_key, company_id, payload, updated_at)
        SELECT store_name, COALESCE(company_id, ''), record_key, company_id, payload, updated_at
        FROM maki_app_records_legacy_scope
      `)
      database.exec('DROP TABLE maki_app_records_legacy_scope')
    })
    migrateSchema()
  }
  database.exec(`
    CREATE INDEX IF NOT EXISTS idx_maki_app_records_company
      ON maki_app_records(store_name, company_id, scope_key);
  `)

  const selectOne = database.prepare(
    'SELECT payload, company_id FROM maki_app_records WHERE store_name = ? AND scope_key = ? AND record_key = ?'
  )
  const upsert = database.prepare(`
    INSERT INTO maki_app_records (store_name, scope_key, record_key, company_id, payload, updated_at)
    VALUES (?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(store_name, scope_key, record_key) DO UPDATE SET
      company_id = excluded.company_id,
      payload = excluded.payload,
      updated_at = datetime('now')
  `)

  function assertScope(store, companyId) {
    assertStore(store)
    if (COMPANY_SCOPED_STORES.has(store)) {
      if (companyId === undefined || companyId === null || String(companyId).trim() === '') {
        throw new Error('COMPANY_SCOPE_REQUIRED')
      }
      return String(companyId)
    }
    return null
  }

  function put(store, record, options = {}) {
    const scope = assertScope(store, options.companyId)
    const key = recordKey(record)
    const rowCompany = companyOf(record)
    if (scope !== null && rowCompany !== scope) throw new Error('COMPANY_SCOPE_MISMATCH')
    if (scope === null && COMPANY_SCOPED_STORES.has(store)) throw new Error('COMPANY_SCOPE_REQUIRED')
    upsert.run(store, rowCompany ?? '', key, rowCompany, serializeRecord(record))
    return key
  }

  function add(store, record, options = {}) {
    const scope = assertScope(store, options.companyId)
    if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error('SQLITE_RECORD_INVALID')
    const insert = database.prepare(`
      INSERT INTO maki_app_records (store_name, scope_key, record_key, company_id, payload, updated_at)
      VALUES (?, ?, ?, ?, ?, datetime('now'))
    `)
    const insertRecord = (value) => {
      const key = recordKey(value)
      const rowCompany = companyOf(value)
      if (COMPANY_SCOPED_STORES.has(store) && rowCompany !== scope) throw new Error('COMPANY_SCOPE_MISMATCH')
      insert.run(store, rowCompany ?? '', key, rowCompany, serializeRecord(value))
      return value.id
    }
    if (record.id !== undefined && record.id !== null) return insertRecord(record)
    if (!NUMERIC_ID_STORES.has(store)) throw new Error('SQLITE_RECORD_KEY_REQUIRED')
    const create = database.transaction(() => {
      const row = database.prepare(
        "SELECT COALESCE(MAX(CAST(record_key AS INTEGER)), 0) + 1 AS nextId FROM maki_app_records WHERE store_name = ? AND scope_key = ? AND record_key NOT GLOB '*[^0-9]*'"
      ).get(store, scope ?? '')
      const value = { ...record, id: Number(row.nextId) }
      insertRecord(value)
      return value.id
    })
    return create()
  }

  function addMany(store, records, options = {}) {
    const scope = assertScope(store, options.companyId)
    if (!Array.isArray(records)) throw new Error('SQLITE_RECORDS_INVALID')
    const insert = database.prepare(`
      INSERT INTO maki_app_records (store_name, scope_key, record_key, company_id, payload, updated_at)
      VALUES (?, ?, ?, ?, ?, datetime('now'))
    `)
    const run = database.transaction(() => {
      const ids = []
      for (const record of records) {
        if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error('SQLITE_RECORD_INVALID')
        const key = recordKey(record)
        const rowCompany = companyOf(record)
        if (COMPANY_SCOPED_STORES.has(store) && rowCompany !== scope) throw new Error('COMPANY_SCOPE_MISMATCH')
        insert.run(store, rowCompany ?? '', key, rowCompany, serializeRecord(record))
        ids.push(record.id)
      }
      return ids
    })
    return run()
  }

  function get(store, key, options = {}) {
    const scope = assertScope(store, options.companyId)
    const row = selectOne.get(store, scope ?? '', normalizeKey(key))
    if (!row) return null
    if (COMPANY_SCOPED_STORES.has(store) && row.company_id !== scope) return null
    return decode(row)
  }

  function list(store, options = {}) {
    const scope = assertScope(store, options.companyId)
    const rows = COMPANY_SCOPED_STORES.has(store)
      ? database.prepare('SELECT payload FROM maki_app_records WHERE store_name = ? AND scope_key = ? ORDER BY record_key').all(store, scope)
      : database.prepare('SELECT payload FROM maki_app_records WHERE store_name = ? AND scope_key = ? ORDER BY record_key').all(store, '')
    return rows.map(row => JSON.parse(row.payload))
  }

  function remove(store, key, options = {}) {
    const scope = assertScope(store, options.companyId)
    if (COMPANY_SCOPED_STORES.has(store)) {
      return database.prepare('DELETE FROM maki_app_records WHERE store_name = ? AND record_key = ? AND scope_key = ?')
        .run(store, normalizeKey(key), scope).changes === 1
    }
    return database.prepare('DELETE FROM maki_app_records WHERE store_name = ? AND record_key = ? AND scope_key = ?')
      .run(store, normalizeKey(key), '').changes === 1
  }

  // One-store replacement is atomic. Company-scoped replacement affects only
  // that company's rows; legacy/unassigned and other companies remain intact.
  function replaceStore(store, records, options = {}) {
    const scope = assertScope(store, options.companyId)
    if (!Array.isArray(records) || records.length > 100000) throw new Error('SQLITE_RECORD_BATCH_INVALID')
    const prepared = records.map(record => {
      const key = recordKey(record)
      const rowCompany = companyOf(record)
      if (COMPANY_SCOPED_STORES.has(store) && rowCompany !== scope) throw new Error('COMPANY_SCOPE_MISMATCH')
      return [store, rowCompany ?? '', key, rowCompany, serializeRecord(record)]
    })
    const replace = database.transaction(() => {
      if (COMPANY_SCOPED_STORES.has(store)) {
        database.prepare('DELETE FROM maki_app_records WHERE store_name = ? AND scope_key = ?').run(store, scope)
      } else {
        database.prepare('DELETE FROM maki_app_records WHERE store_name = ? AND scope_key = ?').run(store, '')
      }
      for (const row of prepared) upsert.run(...row)
    })
    replace()
    return { store, count: prepared.length }
  }

  // Commit an inventory business operation atomically. Checks and writes share one SQLite transaction.
  function applyInventoryBatch(operations, options = {}) {
    const companyId = options.companyId
    if (companyId === undefined || companyId === null || String(companyId).trim() === '') throw new Error('COMPANY_SCOPE_REQUIRED')
    const scope = String(companyId)
    const inventoryStores = new Set(['inventarioProductos', 'inventarioBodegas', 'inventarioMovimientos', 'inventarioExistencias', 'inventarioOperaciones', 'inventarioLotes', 'inventarioConfigContable', 'inventarioFacturasOCR', 'inventarioCliente'])
    if (!Array.isArray(operations) || operations.length === 0 || operations.length > 5000) throw new Error('SQLITE_RECORD_BATCH_INVALID')
    const checkedKeys = new Map()
    const mutatedKeys = new Set()
    const keyOf = (store, key) => store + '\u0000' + key
    const prepared = operations.map(operation => {
      if (!operation || !inventoryStores.has(operation.store)) throw new Error('SQLITE_INVENTORY_STORE_NOT_ALLOWED')
      assertScope(operation.store, companyId)
      if (operation.type === 'check') {
        const key = normalizeKey(operation.key)
        const identity = keyOf(operation.store, key)
        if (checkedKeys.has(identity)) throw new Error('SQLITE_INVENTORY_DUPLICATE_PRECONDITION')
        if (operation.expected !== null && companyOf(operation.expected) !== scope) throw new Error('COMPANY_SCOPE_MISMATCH')
        checkedKeys.set(identity, operation.expected)
        return { ...operation, key }
      }
      if (operation.type === 'put' || operation.type === 'add') {
        const key = recordKey(operation.record)
        const identity = keyOf(operation.store, key)
        if (companyOf(operation.record) !== scope) throw new Error('COMPANY_SCOPE_MISMATCH')
        if (mutatedKeys.has(identity)) throw new Error('SQLITE_INVENTORY_DUPLICATE_MUTATION')
        if (operation.type === 'put' && (!checkedKeys.has(identity) || checkedKeys.get(identity) === null)) {
          throw new Error('SQLITE_INVENTORY_PRECONDITION_REQUIRED')
        }
        mutatedKeys.add(identity)
        return { ...operation, key, payload: serializeRecord(operation.record) }
      }
      if (operation.type === 'remove') {
        const key = normalizeKey(operation.key)
        const identity = keyOf(operation.store, key)
        if (!checkedKeys.has(identity) || checkedKeys.get(identity) === null) {
          throw new Error('SQLITE_INVENTORY_PRECONDITION_REQUIRED')
        }
        if (mutatedKeys.has(identity)) throw new Error('SQLITE_INVENTORY_DUPLICATE_MUTATION')
        mutatedKeys.add(identity)
        return { ...operation, key }
      }
      throw new Error('SQLITE_RECORD_BATCH_OPERATION_INVALID')
    })
    const select = database.prepare('SELECT payload FROM maki_app_records WHERE store_name = ? AND scope_key = ? AND record_key = ?')
    const insert = database.prepare('INSERT INTO maki_app_records (store_name, scope_key, record_key, company_id, payload, updated_at) VALUES (?, ?, ?, ?, ?, datetime(\'now\'))')
    const update = database.prepare('INSERT INTO maki_app_records (store_name, scope_key, record_key, company_id, payload, updated_at) VALUES (?, ?, ?, ?, ?, datetime(\'now\')) ON CONFLICT(store_name, scope_key, record_key) DO UPDATE SET company_id = excluded.company_id, payload = excluded.payload, updated_at = datetime(\'now\')')
    const removeRow = database.prepare('DELETE FROM maki_app_records WHERE store_name = ? AND scope_key = ? AND record_key = ?')
    const selectStoreRows = database.prepare('SELECT record_key, payload FROM maki_app_records WHERE store_name = ? AND scope_key = ?')
    const assertUniqueInventoryKey = (operation) => {
      if (operation.type !== 'add' && operation.type !== 'put') return
      const record = operation.record
      let field = null
      let value = null
      if (operation.store === 'inventarioProductos') {
        if (typeof record.sku === 'string' && record.sku.trim()) {
          field = 'sku'
          value = record.sku.trim().toLocaleUpperCase()
        }
        if (typeof record.codigoBarras === 'string' && record.codigoBarras.trim()) {
          const barcode = record.codigoBarras.trim()
          const rows = selectStoreRows.all(operation.store, scope)
          if (rows.some(row => row.record_key !== operation.key && String(JSON.parse(row.payload).codigoBarras || '').trim() === barcode)) {
            throw new Error('SQLITE_INVENTORY_BARCODE_DUPLICATE')
          }
        }
      } else if (operation.store === 'inventarioBodegas' && typeof record.nombreClave === 'string' && record.nombreClave.trim()) {
        field = 'nombreClave'
        value = record.nombreClave.trim().toLocaleUpperCase()
      }
      if (!field) return
      const rows = selectStoreRows.all(operation.store, scope)
      if (rows.some(row => row.record_key !== operation.key &&
        String(JSON.parse(row.payload)[field] || '').trim().toLocaleUpperCase() === value)) {
        throw new Error(field === 'sku' ? 'SQLITE_INVENTORY_SKU_DUPLICATE' : 'SQLITE_INVENTORY_WAREHOUSE_DUPLICATE')
      }
    }
    const run = database.transaction(() => {
      let affected = 0
      for (const operation of prepared) {
        const current = select.get(operation.store, scope, operation.key)
        if (operation.type === 'check') {
          const actual = current ? JSON.parse(current.payload) : null
          if (JSON.stringify(actual) !== JSON.stringify(operation.expected)) throw new Error('SQLITE_INVENTORY_CONFLICT')
        } else if (operation.type === 'add') {
          assertUniqueInventoryKey(operation)
          insert.run(operation.store, scope, operation.key, scope, operation.payload); affected++
        } else if (operation.type === 'put') {
          assertUniqueInventoryKey(operation)
          update.run(operation.store, scope, operation.key, scope, operation.payload); affected++
        } else if (operation.type === 'remove') {
          affected += removeRow.run(operation.store, scope, operation.key).changes
        }
      }
      return { operations: prepared.length, affected, companyId: scope }
    })
    return run()
  }
  // Import a Dexie export as a one-time migration. This preserves every row,
  // including legacy company rows with no company id (NULL), without assigning
  // those records to a client or making them visible in scoped queries.
  function importDexieDump(dump) {
    const tables = dump?.data?.tables
    const data = dump?.data?.data
    if (!dump || dump.formatName !== 'dexie' || !Array.isArray(tables) || !Array.isArray(data)) {
      throw new Error('DEXIE_MIGRATION_DUMP_INVALID')
    }
    const incoming = new Map()
    for (const item of data) {
      if (!item || typeof item.tableName !== 'string' || !Array.isArray(item.rows)) continue
      assertStore(item.tableName)
      if (incoming.has(item.tableName)) throw new Error('DEXIE_MIGRATION_DUPLICATE_STORE')
      incoming.set(item.tableName, item.rows)
    }
    for (const table of tables) {
      if (!table || typeof table.name !== 'string') throw new Error('DEXIE_MIGRATION_SCHEMA_INVALID')
      assertStore(table.name)
      const rows = incoming.get(table.name)
      if (!rows || rows.length !== table.rowCount) throw new Error('DEXIE_MIGRATION_ROW_COUNT_MISMATCH')
    }
    const insert = database.prepare(`
      INSERT INTO maki_app_records (store_name, scope_key, record_key, company_id, payload, updated_at)
      VALUES (?, ?, ?, ?, ?, datetime('now'))
    `)
    const migrate = database.transaction(() => {
      for (const table of tables) {
        const rows = incoming.get(table.name)
        const seen = new Set()
        const prepared = rows.map(record => {
          const key = recordKey(record)
          const scopeKey = companyOf(record) ?? ''
          const compoundKey = scopeKey + '\u0000' + key
          if (seen.has(compoundKey)) throw new Error('DEXIE_MIGRATION_DUPLICATE_KEY')
          seen.add(compoundKey)
          return [table.name, scopeKey, key, companyOf(record), serializeRecord(record)]
        })
        for (const row of prepared) insert.run(...row)
      }
    })
    migrate()
    return { stores: tables.length, records: [...incoming.values()].reduce((sum, rows) => sum + rows.length, 0) }
  }

  return Object.freeze({ stores: STORES, companyScopedStores: [...COMPANY_SCOPED_STORES], add, addMany, put, get, list, remove, replaceStore, applyInventoryBatch, importDexieDump })
}

module.exports = { STORES, COMPANY_SCOPED_STORES, createSqliteRecordStore }
