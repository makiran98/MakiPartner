/**
 * Acceso a datos RRHH de empresas cliente.
 *
 * En Electron, SQLite cifrada es la fuente de lectura/escritura. Antes del
 * primer acceso de cada empresa se migra y verifica su partición Dexie sin
 * sobrescribir filas SQLite ni reasignar históricos sin empresa.
 * En navegador se conserva Dexie, siempre consultando por empresa activa.
 */
import { db } from '../db/database'
import { sqliteRecords } from '../db/sqliteRecords'
import { migrateDexieStoreToSqlite } from '../db/sqliteMigration'

export type RrhhCompanyStore =
  | 'empleadosCliente'
  | 'vacacionesCliente'
  | 'referenciasCliente'
  | 'asistenciaNovedades'

const STORES: RrhhCompanyStore[] = [
  'empleadosCliente',
  'vacacionesCliente',
  'referenciasCliente',
  'asistenciaNovedades',
]

const migrations = new Map<string, Promise<void>>()

export function isElectronRrhhSqlite(): boolean {
  return typeof window !== 'undefined' && !!(window as any).makiElectron?.db?.records
}

function requireCompany(companyId: string | number | undefined): string {
  const id = String(companyId ?? '').trim()
  if (!id) throw new Error('Selecciona una empresa válida para acceder a Recursos Humanos.')
  return id
}

/** Migra una sola vez por empresa y sesión; los fallos permiten reintentar. */
export async function ensureRrhhCompanyMigrated(companyId: string | number, allowMigration = true): Promise<void> {
  const id = requireCompany(companyId)
  if (!isElectronRrhhSqlite() || !allowMigration) return
  const current = migrations.get(id)
  if (current) return current
  const task = (async () => {
    for (const store of STORES) {
      await migrateDexieStoreToSqlite(store, id, { countUnassigned: false })
    }
  })()
  migrations.set(id, task)
  try {
    await task
  } catch (error) {
    if (migrations.get(id) === task) migrations.delete(id)
    throw error
  }
}

export async function listarRrhhEmpresa<T extends Record<string, any>>(
  store: RrhhCompanyStore,
  companyId: string | number,
  allowMigration = true
): Promise<T[]> {
  const id = requireCompany(companyId)
  if (isElectronRrhhSqlite()) {
    await ensureRrhhCompanyMigrated(id, allowMigration)
    return sqliteRecords.list<T>(store, id)
  }
  const table = (db as any).table(store)
  const keys: Array<string | number> = [id]
  const numericKey = Number(id)
  if (Number.isSafeInteger(numericKey) && numericKey > 0 && String(numericKey) === id) keys.push(numericKey)
  const partitions = await Promise.all(keys.map(key => table.where('empresaId').equals(key).toArray()))
  const byId = new Map<string, T>()
  for (const row of partitions.flat() as T[]) byId.set(String(row.id), row)
  return [...byId.values()]
}

export async function obtenerRrhhEmpresa<T extends Record<string, any>>(
  store: RrhhCompanyStore,
  recordId: string | number,
  companyId: string | number,
  allowMigration = true
): Promise<T | undefined> {
  const id = requireCompany(companyId)
  if (isElectronRrhhSqlite()) {
    await ensureRrhhCompanyMigrated(id, allowMigration)
    return (await sqliteRecords.get<T>(store, recordId, id)) ?? undefined
  }
  const row = await (db as any).table(store).get(recordId) as T | undefined
  return row && String(row.empresaId ?? '') === id ? row : undefined
}

export async function agregarRrhhEmpresa<T extends Record<string, any>>(
  store: RrhhCompanyStore,
  record: T,
  companyId: string | number,
  allowMigration = true
): Promise<string | number> {
  const id = requireCompany(companyId)
  if (String(record.empresaId ?? '') !== id) throw new Error('COMPANY_SCOPE_MISMATCH')
  if (isElectronRrhhSqlite()) {
    await ensureRrhhCompanyMigrated(id, allowMigration)
    return sqliteRecords.add(store, record, id)
  }
  return (db as any).table(store).add(record) as Promise<string | number>
}

export async function guardarRrhhEmpresa<T extends Record<string, any>>(
  store: RrhhCompanyStore,
  record: T,
  companyId: string | number,
  allowMigration = true
): Promise<void> {
  const id = requireCompany(companyId)
  if (String(record.empresaId ?? '') !== id) throw new Error('COMPANY_SCOPE_MISMATCH')
  if (isElectronRrhhSqlite()) {
    await ensureRrhhCompanyMigrated(id, allowMigration)
    await sqliteRecords.put(store, record, id)
    return
  }
  await (db as any).table(store).put(record)
}

export async function eliminarRrhhEmpresa(
  store: RrhhCompanyStore,
  recordId: string | number,
  companyId: string | number,
  allowMigration = true
): Promise<boolean> {
  const id = requireCompany(companyId)
  if (isElectronRrhhSqlite()) {
    await ensureRrhhCompanyMigrated(id, allowMigration)
    return sqliteRecords.remove(store, recordId, id)
  }
  const table = (db as any).table(store)
  const row = await table.get(recordId)
  if (!row || String(row.empresaId ?? '') !== id) return false
  await table.delete(recordId)
  return true
}
