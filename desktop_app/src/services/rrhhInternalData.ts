/**
 * Acceso de RRHH interno del despacho.
 * Estos cuatro almacenes son globales al despacho, nunca pertenecen a una
 * empresa cliente. En Electron usan SQLite cifrada; en web conservan Dexie.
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
  return typeof window !== 'undefined' && !!(window as any).makiElectron?.db?.records
}

export async function ensureRrhhInternalMigrated(allowMigration = true): Promise<void> {
  if (!isElectronRrhhInternalSqlite() || !allowMigration) return
  if (migration) return migration
  const task = (async () => {
    for (const store of STORES) await migrateDexieStoreToSqlite(store, undefined, { forbidCompanyId: true })
  })()
  migration = task
  try {
    await task
  } catch (error) {
    if (migration === task) migration = undefined
    throw error
  }
}

export async function listarRrhhInterno<T extends Record<string, any>>(
  store: RrhhInternalStore,
  allowMigration = true
): Promise<T[]> {
  if (isElectronRrhhInternalSqlite()) {
    await ensureRrhhInternalMigrated(allowMigration)
    return sqliteRecords.list<T>(store)
  }
  return (db as any).table(store).toArray() as Promise<T[]>
}

export async function obtenerRrhhInterno<T extends Record<string, any>>(
  store: RrhhInternalStore,
  id: string | number,
  allowMigration = true
): Promise<T | undefined> {
  if (isElectronRrhhInternalSqlite()) {
    await ensureRrhhInternalMigrated(allowMigration)
    return (await sqliteRecords.get<T>(store, id)) ?? undefined
  }
  return (await (db as any).table(store).get(id)) as T | undefined
}

export async function agregarRrhhInterno<T extends Record<string, any>>(
  store: RrhhInternalStore,
  record: T,
  allowMigration = true
): Promise<string | number> {
  if (['empresaId', 'empresa_id', 'companyId', 'company_id'].some(key => Object.prototype.hasOwnProperty.call(record, key))) {
    throw new Error('Los registros de RRHH interno no deben asociarse a empresas clientes.')
  }
  if (isElectronRrhhInternalSqlite()) {
    await ensureRrhhInternalMigrated(allowMigration)
    return sqliteRecords.add(store, record)
  }
  return (db as any).table(store).add(record) as Promise<string | number>
}

export async function guardarRrhhInterno<T extends Record<string, any>>(
  store: RrhhInternalStore,
  record: T,
  allowMigration = true
): Promise<void> {
  if (['empresaId', 'empresa_id', 'companyId', 'company_id'].some(key => Object.prototype.hasOwnProperty.call(record, key))) {
    throw new Error('Los registros de RRHH interno no deben asociarse a empresas clientes.')
  }
  if (isElectronRrhhInternalSqlite()) {
    await ensureRrhhInternalMigrated(allowMigration)
    await sqliteRecords.put(store, record)
    return
  }
  await (db as any).table(store).put(record)
}

export async function actualizarRrhhInterno(
  store: RrhhInternalStore,
  id: string | number,
  changes: Record<string, unknown>,
  allowMigration = true
): Promise<void> {
  const current = await obtenerRrhhInterno<Record<string, any>>(store, id, allowMigration)
  if (!current) throw new Error('El registro de RRHH interno ya no existe.')
  await guardarRrhhInterno(store, { ...current, ...changes }, allowMigration)
}
