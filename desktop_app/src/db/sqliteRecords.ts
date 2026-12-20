export type SqliteRecordStore =
  | 'empresas' | 'configuracion' | 'activosEstudio' | 'empleadosCliente'
  | 'personalInterno' | 'vacacionesPersonal' | 'referenciasPersonal'
  | 'asistenciaPersonal' | 'inventarioCliente' | 'miembrosEquipo'
  | 'eventosFiscales' | 'estadoEventosFiscales' | 'mensajesChat' | 'normativasFiscales' | 'syncQueue'
  | 'vacacionesCliente' | 'referenciasCliente' | 'asistenciaNovedades'
  | 'cuentasContables' | 'asientosContables' | 'cobrosPagos'
  | 'archiveroDocumentos' | 'archiveroConfig' | 'inventarioProductos' | 'inventarioBodegas'
  | 'inventarioMovimientos' | 'inventarioExistencias' | 'inventarioOperaciones'
  | 'inventarioLotes' | 'inventarioConfigContable' | 'inventarioFacturasOCR'

type ElectronRecordApi = {
  add(store: SqliteRecordStore, record: Record<string, unknown>, companyId?: string | number): Promise<string | number>
  addMany(store: SqliteRecordStore, records: Record<string, unknown>[], companyId?: string | number): Promise<(string | number)[]>
  put(store: SqliteRecordStore, record: Record<string, unknown>, companyId?: string | number): Promise<string>
  get(store: SqliteRecordStore, key: string | number, companyId?: string | number): Promise<Record<string, unknown> | null>
  list(store: SqliteRecordStore, companyId?: string | number): Promise<Record<string, unknown>[]>
  remove(store: SqliteRecordStore, key: string | number, companyId?: string | number): Promise<boolean>
  replaceStore(store: SqliteRecordStore, records: Record<string, unknown>[], companyId?: string | number): Promise<{ store: string; count: number }>
  applyInventoryBatch(operations: InventoryBatchOperation[], companyId: string | number): Promise<{ operations: number; affected: number; companyId: string }>
}

export type InventoryBatchOperation =
  | { type: 'check'; store: Extract<SqliteRecordStore, 'inventarioProductos' | 'inventarioBodegas' | 'inventarioMovimientos' | 'inventarioExistencias' | 'inventarioOperaciones' | 'inventarioLotes' | 'inventarioConfigContable' | 'inventarioFacturasOCR' | 'inventarioCliente'>; key: string | number; expected: Record<string, unknown> | null }
  | { type: 'add' | 'put'; store: Extract<SqliteRecordStore, 'inventarioProductos' | 'inventarioBodegas' | 'inventarioMovimientos' | 'inventarioExistencias' | 'inventarioOperaciones' | 'inventarioLotes' | 'inventarioConfigContable' | 'inventarioFacturasOCR' | 'inventarioCliente'>; record: Record<string, unknown> }
  | { type: 'remove'; store: Extract<SqliteRecordStore, 'inventarioProductos' | 'inventarioBodegas' | 'inventarioMovimientos' | 'inventarioExistencias' | 'inventarioOperaciones' | 'inventarioLotes' | 'inventarioConfigContable' | 'inventarioFacturasOCR' | 'inventarioCliente'>; key: string | number }

function api(): ElectronRecordApi {
  const records = (window as any).makiElectron?.db?.records as ElectronRecordApi | undefined
  if (!records) throw new Error('SQLITE_RECORD_API_UNAVAILABLE')
  return records
}

/**
 * Renderer-side typed boundary for the encrypted SQLite record store.
 * Modules should depend on this service rather than importing Dexie directly.
 * Company-scoped stores require an explicit companyId on every operation.
 */
export const sqliteRecords = {
  add: <T extends object>(store: SqliteRecordStore, record: T, companyId?: string | number) =>
    api().add(store, record as Record<string, unknown>, companyId),
  addMany: <T extends object>(store: SqliteRecordStore, records: T[], companyId?: string | number) =>
    api().addMany(store, records as Record<string, unknown>[], companyId),
  put: <T extends object>(store: SqliteRecordStore, record: T, companyId?: string | number) =>
    api().put(store, record as Record<string, unknown>, companyId),
  get: <T extends object>(store: SqliteRecordStore, key: string | number, companyId?: string | number) =>
    api().get(store, key, companyId) as Promise<T | null>,
  list: <T extends object>(store: SqliteRecordStore, companyId?: string | number) =>
    api().list(store, companyId) as Promise<T[]>,
  remove: (store: SqliteRecordStore, key: string | number, companyId?: string | number) =>
    api().remove(store, key, companyId),
  replaceStore: <T extends object>(store: SqliteRecordStore, records: T[], companyId?: string | number) =>
    api().replaceStore(store, records as Record<string, unknown>[], companyId),
  applyInventoryBatch: (operations: InventoryBatchOperation[], companyId: string | number) =>
    api().applyInventoryBatch(operations, companyId),
}
