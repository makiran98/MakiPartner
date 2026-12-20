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
