/**
 * Acceso de RRHH interno del despacho.
 * Este dominio es global al despacho y deliberadamente no acepta empresaId.
 * En Electron se migra una vez a SQLite cifrada; en web permanece Dexie.
 */
import { db } from '../db/database'
import { sqliteRecords } from '../db/sqliteRecords'
import { migrateDexieStoreToSqlite } from '../db/sqliteMigration'

export type RrhhInternalStore =
  | 'personalInterno'
  | 'vacacionesPersonal'
  | 'referenciasPersonal'
  | 'asistenciaPersonal'

const STORES: RrhhInternalStore[] = [
  'personalInterno',
  'vacacionesPersonal',
  'referenciasPersonal',
  'asistenciaPersonal',
]
let migration: Promise<void> | undefined

export function isElectronRrhhInternalSqlite(): boolean {
  // Fail closed until the main process exposes dedicated employee-scoped IPC.
  // The generic SQLite record IPC is jefe-only for these unscoped stores.
  return typeof window !== 'undefined' && !!(window as any).makiElectron?.rrhhInternal?.list
}

export async function ensureRrhhInternalMigrated(): Promise<void> {
  if (!isElectronRrhhInternalSqlite()) return
  if (migration) return migration
  const task = (async () => {
    for (const store of STORES) await migrateDexieStoreToSqlite(store)
  })()
  migration = task
  try {
    await task
  } catch (error) {
    if (migration === task) migration = undefined
    throw error
  }
}

export async function listarRrhhInterno<T extends Record<string, any>>(store: RrhhInternalStore): Promise<T[]> {
  if (isElectronRrhhInternalSqlite()) {
    await ensureRrhhInternalMigrated()
    return sqliteRecords.list<T>(store)
  }
  return (db as any).table(store).toArray() as Promise<T[]>
}

export async function obtenerRrhhInterno<T extends Record<string, any>>(
  store: RrhhInternalStore,
  id: string | number
): Promise<T | undefined> {
  if (isElectronRrhhInternalSqlite()) {
    await ensureRrhhInternalMigrated()
    return (await sqliteRecords.get<T>(store, id)) ?? undefined
  }
  return (await (db as any).table(store).get(id)) as T | undefined
}

export async function agregarRrhhInterno<T extends Record<string, any>>(
  store: RrhhInternalStore,
  record: T
): Promise<string | number> {
  if (Object.prototype.hasOwnProperty.call(record, 'empresaId')) {
    throw new Error('Los registros de RRHH interno no deben asociarse a empresas clientes.')
  }
  if (isElectronRrhhInternalSqlite()) {
    await ensureRrhhInternalMigrated()
    return sqliteRecords.add(store, record)
  }
  return (db as any).table(store).add(record) as Promise<string | number>
}

export async function guardarRrhhInterno<T extends Record<string, any>>(
  store: RrhhInternalStore,
  record: T
): Promise<void> {
  if (Object.prototype.hasOwnProperty.call(record, 'empresaId')) {
    throw new Error('Los registros de RRHH interno no deben asociarse a empresas clientes.')
  }
  if (isElectronRrhhInternalSqlite()) {
    await ensureRrhhInternalMigrated()
    await sqliteRecords.put(store, record)
    return
  }
  await (db as any).table(store).put(record)
}

export async function actualizarRrhhInterno(
  store: RrhhInternalStore,
  id: string | number,
  changes: Record<string, unknown>
): Promise<void> {
  const current = await obtenerRrhhInterno<Record<string, any>>(store, id)
  if (!current) throw new Error('El registro de RRHH interno ya no existe.')
  await guardarRrhhInterno(store, { ...current, ...changes })
}
