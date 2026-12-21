import { db } from './database'
import { sqliteRecords, type SqliteRecordStore } from './sqliteRecords'

type MigrationResult = {
  store: SqliteRecordStore
  companyId?: string
  migrated: number
  skippedUnassigned: number
  verified: true
}

const COMPANY_SCOPED = new Set<SqliteRecordStore>([
  'activosEstudio', 'empleadosCliente', 'inventarioCliente',
  'vacacionesCliente', 'referenciasCliente', 'asistenciaNovedades',
  'cuentasContables', 'asientosContables', 'cobrosPagos',
  'archiveroDocumentos', 'inventarioProductos', 'inventarioBodegas',
  'inventarioMovimientos', 'inventarioExistencias', 'inventarioOperaciones',
  'inventarioLotes', 'inventarioConfigContable', 'inventarioFacturasOCR',
  'estadoEventosFiscales', 'archiveroConfig'
])

function stable(value: any): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']'
  return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}'
}

function assertJsonOnly(value: any, seen = new Set<object>()) {
  if (!value || typeof value !== 'object') return
  if (value instanceof Blob || value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
    throw new Error('DEXIE_MIGRATION_BINARY_ADAPTER_REQUIRED')
  }
  if (seen.has(value)) throw new Error('DEXIE_MIGRATION_CIRCULAR_RECORD')
  seen.add(value)
  for (const child of Object.values(value)) assertJsonOnly(child, seen)
  seen.delete(value)
}

/**
 * Migrate one Dexie table (or one company's partition) into encrypted SQLite.
 * This is deliberately explicit and idempotent at the call-site: the caller
 * chooses a store and company. It never clears another company's records.
 * Binary/Blob records are rejected until the lossless binary adapter is enabled.
 */
export async function migrateDexieStoreToSqlite(
  store: SqliteRecordStore,
  companyId?: string | number,
  options: { countUnassigned?: boolean; forbidCompanyId?: boolean } = {}
): Promise<MigrationResult> {
  const scoped = COMPANY_SCOPED.has(store)
  if (scoped && (companyId === undefined || companyId === null || String(companyId).trim() === '')) {
    throw new Error('COMPANY_SCOPE_REQUIRED')
  }

  const table = (db as any).table(store)
  if (!table) throw new Error('DEXIE_STORE_NOT_FOUND')
  let selected: Record<string, unknown>[]
  let skippedUnassigned = 0
  if (scoped) {
    // Fetch only the requested partition. A canonical numeric string is also
    // queried as a number to preserve older Dexie rows without reading other
    // companies into the renderer.
    const keys: Array<string | number> = [String(companyId)]
    const numericKey = Number(companyId)
    if (Number.isSafeInteger(numericKey) && numericKey > 0 && String(numericKey) === String(companyId)) {
      keys.push(numericKey)
    }
    const partitions = await Promise.all(keys.map(key => table.where('empresaId').equals(key).toArray()))
    const byId = new Map<string, Record<string, unknown>>()
    for (const row of partitions.flat() as Record<string, unknown>[]) byId.set(String(row.id), row)
    selected = [...byId.values()]
    skippedUnassigned = options.countUnassigned === false ? 0 : await table.filter((row: Record<string, unknown>) =>
      row.empresaId == null && row.empresa_id == null && row.companyId == null && row.company_id == null
    ).count()
  } else {
    selected = await table.toArray() as Record<string, unknown>[]
  }

  if (options.forbidCompanyId && selected.some(row => row.empresaId != null || row.empresa_id != null || row.companyId != null || row.company_id != null)) {
    throw new Error('RRHH_INTERNAL_COMPANY_SCOPE_CONFLICT:' + store)
  }
  for (const row of selected) {
    if (row.id === undefined || row.id === null) throw new Error('DEXIE_MIGRATION_PRIMARY_KEY_MISSING')
    if (scoped) {
      const rowCompany = row.empresaId ?? row.empresa_id ?? row.companyId ?? row.company_id
      if (String(rowCompany) !== String(companyId)) throw new Error('COMPANY_SCOPE_MISMATCH')
    }
    assertJsonOnly(row)
  }

  const previous = await sqliteRecords.list<Record<string, unknown>>(store, companyId)
  if (options.forbidCompanyId && previous.some(row => row.empresaId != null || row.empresa_id != null || row.companyId != null || row.company_id != null)) {
    throw new Error('RRHH_INTERNAL_COMPANY_SCOPE_CONFLICT:' + store)
  }
  const mergedById = new Map(previous.map(row => [String(row.id), row]))
  for (const row of selected) {
    const key = String(row.id)
    const existing = mergedById.get(key)
    if (existing) {
      if (stable(existing) !== stable(row)) {
        throw new Error('DEXIE_MIGRATION_CONFLICT:' + store + ':' + key)
      }
      continue
    }
    mergedById.set(key, row)
  }
  const additions = [...mergedById.entries()]
    .filter(([key]) => !previous.some(row => String(row.id) === key))
    .map(([, row]) => row)
  // INSERT-only batch: never replace/delete a SQLite partition during migration.
  // If another window wins the same insert race, verify its rows and retry only
  // the still-missing keys; conflicting payloads stop the migration safely.
  let migrated = additions.length
  if (additions.length) {
    try {
      await sqliteRecords.addMany(store, additions, companyId)
    } catch (error) {
      const latest = await sqliteRecords.list<Record<string, unknown>>(store, companyId)
      const latestById = new Map(latest.map(row => [String(row.id), row]))
      const missing: Record<string, unknown>[] = []
      for (const row of additions) {
        const existing = latestById.get(String(row.id))
        if (existing && stable(existing) !== stable(row)) {
          throw new Error('DEXIE_MIGRATION_CONFLICT:' + store + ':' + String(row.id))
        }
        if (!existing) missing.push(row)
      }
      if (missing.length) await sqliteRecords.addMany(store, missing, companyId)
      migrated = missing.length
    }
  }
  const installed = await sqliteRecords.list<Record<string, unknown>>(store, companyId)
  const installedById = new Map(installed.map(row => [String(row.id), row]))
  for (const expected of mergedById.values()) {
    const actual = installedById.get(String(expected.id))
    if (!actual || stable(expected) !== stable(actual)) {
      throw new Error('DEXIE_MIGRATION_VERIFICATION_FAILED')
    }
  }
  return { store, ...(scoped ? { companyId: String(companyId) } : {}), migrated, skippedUnassigned, verified: true }
}
