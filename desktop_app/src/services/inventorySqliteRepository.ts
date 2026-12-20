/**
 * Repositorio de Inventario para Electron.
 *
 * Este módulo es la única puerta de acceso del renderer al almacén SQLite
 * de Inventario. Todas las consultas llevan empresaId y las mutaciones
 * compuestas usan una única transacción IPC (applyInventoryBatch).
 *
 * No sustituye todavía el servicio de negocio: no activar este repositorio
 * parcialmente en la UI hasta migrar también movimientos, lotes y documentos.
 */
export type InventoryStore =
  | 'inventarioProductos'
  | 'inventarioBodegas'
  | 'inventarioMovimientos'
  | 'inventarioExistencias'
  | 'inventarioOperaciones'
  | 'inventarioLotes'
  | 'inventarioConfigContable'
  | 'inventarioFacturasOCR'
  | 'inventarioCliente'

// Las cuentas y los asientos se consultan desde Inventario, pero sus cambios
// no se admiten en applyInventoryBatch: conservan su propio flujo contable.
export type InventoryDataStore = InventoryStore | 'cuentasContables' | 'asientosContables'

export type InventoryBatchOperation =
  | { type: 'check'; store: InventoryStore; key: string | number; expected: Record<string, unknown> | null }
  | { type: 'put' | 'add'; store: InventoryStore; record: Record<string, unknown> }
  | { type: 'remove'; store: InventoryStore; key: string | number }

type ElectronInventoryBridge = {
  db: {
    records: {
      list<T extends Record<string, unknown>>(store: InventoryDataStore, companyId: number): Promise<T[]>
      get<T extends Record<string, unknown>>(store: InventoryDataStore, key: string | number, companyId: number): Promise<T | null>
      put<T extends Record<string, unknown>>(store: InventoryDataStore, record: T, companyId: number): Promise<unknown>
      add<T extends Record<string, unknown>>(store: InventoryDataStore, record: T, companyId: number): Promise<unknown>
      remove(store: InventoryDataStore, key: string | number, companyId: number): Promise<unknown>
      applyInventoryBatch(operations: InventoryBatchOperation[], companyId: number): Promise<{ operations: number; affected: number; companyId: string }>
    }
  }
}

function assertCompany(companyId: number): void {
  if (!Number.isSafeInteger(companyId) || companyId <= 0) throw new Error('Selecciona una empresa válida.')
}

function bridge(): ElectronInventoryBridge {
  const candidate = (window as Window & { makiElectron?: ElectronInventoryBridge }).makiElectron
  if (!candidate?.db?.records?.applyInventoryBatch) throw new Error('SQLite de Inventario no está disponible en esta sesión.')
  return candidate
}

function assertRecordCompany(record: Record<string, unknown>, companyId: number): void {
  const rowCompany = record.empresaId ?? record.companyId
  if (String(rowCompany) !== String(companyId)) throw new Error('COMPANY_SCOPE_MISMATCH')
}

export async function sqliteInventoryList<T extends Record<string, unknown>>(store: InventoryDataStore, companyId: number): Promise<T[]> {
  assertCompany(companyId)
  const rows = await bridge().db.records.list<T>(store, companyId)
  return rows.filter(row => String(row.empresaId ?? row.companyId) === String(companyId))
}

export async function sqliteInventoryGet<T extends Record<string, unknown>>(store: InventoryDataStore, key: string | number, companyId: number): Promise<T | null> {
  assertCompany(companyId)
  const row = await bridge().db.records.get<T>(store, key, companyId)
  if (!row) return null
  assertRecordCompany(row, companyId)
  return row
}

export async function sqliteInventoryPut<T extends Record<string, unknown>>(store: InventoryDataStore, record: T, companyId: number): Promise<void> {
  assertCompany(companyId)
  assertRecordCompany(record, companyId)
  await bridge().db.records.put(store, record, companyId)
}

export async function sqliteInventoryAdd<T extends Record<string, unknown>>(store: InventoryDataStore, record: T, companyId: number): Promise<void> {
  assertCompany(companyId)
  assertRecordCompany(record, companyId)
  await bridge().db.records.add(store, record, companyId)
}

export async function sqliteInventoryCommit(operations: InventoryBatchOperation[], companyId: number): Promise<void> {
  assertCompany(companyId)
  if (!Array.isArray(operations) || operations.length === 0) throw new Error('SQLITE_RECORD_BATCH_INVALID')
  for (const operation of operations) {
    if (operation.type === 'put' || operation.type === 'add') assertRecordCompany(operation.record, companyId)
    if (operation.type === 'check' && operation.expected) assertRecordCompany(operation.expected, companyId)
  }
  await bridge().db.records.applyInventoryBatch(operations, companyId)
}

export async function sqliteInventoryRemove(store: InventoryDataStore, key: string | number, companyId: number): Promise<void> {
  assertCompany(companyId)
  await bridge().db.records.remove(store, key, companyId)
}


export interface InventorySqliteUnitOfWork {
  list<T extends Record<string, unknown>>(store: InventoryStore): T[]
  get<T extends Record<string, unknown>>(store: InventoryStore, key: string | number): T | null
  add<T extends Record<string, unknown>>(store: InventoryStore, record: T): void
  put<T extends Record<string, unknown>>(store: InventoryStore, record: T): void
  remove(store: InventoryStore, key: string | number): void
}

function cloneInventoryRecord<T extends Record<string, unknown>>(record: T): T {
  return JSON.parse(JSON.stringify(record)) as T
}

/**
 * Ejecuta una operación de negocio sobre una fotografía aislada de una empresa
 * y persiste todos sus cambios mediante una sola transacción SQLite.
 *
 * No permite escrituras parciales: si falla la validación o el commit, SQLite
 * conserva íntegros los registros anteriores. Cada actualización/eliminación
 * lleva una precondición optimista para no pisar cambios concurrentes.
 */
export async function sqliteInventoryTransaction<T>(
  companyId: number,
  stores: InventoryStore[],
  work: (unit: InventorySqliteUnitOfWork) => Promise<T> | T,
): Promise<T> {
  assertCompany(companyId)
  const uniqueStores = [...new Set(stores)]
  if (!uniqueStores.length) throw new Error('SQLITE_RECORD_BATCH_INVALID')

  const original = new Map<InventoryStore, Map<string, Record<string, unknown>>>()
  const current = new Map<InventoryStore, Map<string, Record<string, unknown>>>()

  for (const store of uniqueStores) {
    const rows = await sqliteInventoryList<Record<string, unknown>>(store, companyId)
    const snapshot = new Map<string, Record<string, unknown>>()
    for (const row of rows) {
      if (row.id === undefined || row.id === null) throw new Error('SQLITE_RECORD_KEY_REQUIRED')
      const key = String(row.id)
      if (snapshot.has(key)) throw new Error('SQLITE_RECORD_DUPLICATE_KEY')
      snapshot.set(key, cloneInventoryRecord(row))
    }
    original.set(store, snapshot)
    current.set(store, new Map([...snapshot].map(([key, row]) => [key, cloneInventoryRecord(row)])))
  }

  const requireStore = (store: InventoryStore) => {
    const rows = current.get(store)
    if (!rows) throw new Error('SQLITE_INVENTORY_STORE_NOT_IN_TRANSACTION')
    return rows
  }
  const unit: InventorySqliteUnitOfWork = {
    list: <R extends Record<string, unknown>>(store: InventoryStore) =>
      [...requireStore(store).values()].map(row => cloneInventoryRecord(row)) as R[],
    get: <R extends Record<string, unknown>>(store: InventoryStore, key: string | number) => {
      const row = requireStore(store).get(String(key))
      return row ? cloneInventoryRecord(row) as R : null
    },
    add: (store, record) => {
      const rows = requireStore(store)
      assertRecordCompany(record, companyId)
      const key = String(record.id ?? '')
      if (!key || rows.has(key)) throw new Error('SQLITE_RECORD_KEY_CONFLICT')
      rows.set(key, cloneInventoryRecord(record))
    },
    put: (store, record) => {
      const rows = requireStore(store)
      assertRecordCompany(record, companyId)
      const key = String(record.id ?? '')
      if (!key) throw new Error('SQLITE_RECORD_KEY_REQUIRED')
      rows.set(key, cloneInventoryRecord(record))
    },
    remove: (store, key) => { requireStore(store).delete(String(key)) },
  }

  const result = await work(unit)
  const operations: InventoryBatchOperation[] = []
  for (const store of uniqueStores) {
    const before = original.get(store)!
    const after = current.get(store)!
    for (const [key, oldRecord] of before) {
      const nextRecord = after.get(key)
      if (!nextRecord) {
        operations.push({ type: 'check', store, key, expected: oldRecord })
        operations.push({ type: 'remove', store, key })
      } else if (JSON.stringify(oldRecord) !== JSON.stringify(nextRecord)) {
        operations.push({ type: 'check', store, key, expected: oldRecord })
        operations.push({ type: 'put', store, record: nextRecord })
      }
    }
    for (const [key, nextRecord] of after) {
      if (!before.has(key)) operations.push({ type: 'add', store, record: nextRecord })
    }
  }
  if (operations.length > 5000) throw new Error('SQLITE_RECORD_BATCH_INVALID')
  if (operations.length) await sqliteInventoryCommit(operations, companyId)
  return result
}
