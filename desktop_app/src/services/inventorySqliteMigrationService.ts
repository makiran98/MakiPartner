/**
 * Migración segura de los datos históricos de Inventario desde Dexie a SQLite.
 *
 * SQLite recibe y confirma cada lote antes de borrar cualquier fila de Dexie.
 * La migración es idempotente: si SQLite ya contiene una clave primaria,
 * conserva el registro SQLite y elimina el duplicado legacy solo tras confirmar.
 * No activa todavía el servicio SQLite en la interfaz.
 */
import { db } from '../db/database'
import { sqliteInventoryCommit, sqliteInventoryList, type InventoryBatchOperation, type InventoryStore } from './inventorySqliteRepository'

const LEGACY_STORES = [
  'inventarioProductos',
  'inventarioBodegas',
  'inventarioMovimientos',
  'inventarioExistencias',
  'inventarioOperaciones',
  'inventarioLotes',
  'inventarioConfigContable',
  'inventarioFacturasOCR',
] as const

type LegacyRow = Record<string, unknown> & { id: string | number; empresaId: number }

const CHUNK_SIZE = 3000

function assertCompany(companyId: number) {
  if (!Number.isSafeInteger(companyId) || companyId <= 0) throw new Error('Selecciona una empresa válida.')
}

function stableValue(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(stableValue).join(',') + ']'
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return '{' + Object.keys(record).sort().map(key => JSON.stringify(key) + ':' + stableValue(record[key])).join(',') + '}'
  }
  return JSON.stringify(value) ?? 'undefined'
}

function stableKey(row: LegacyRow): string {
  if (row.id === undefined || row.id === null || String(row.id).trim() === '') {
    throw new Error('INVENTORY_MIGRATION_ROW_WITHOUT_ID')
  }
  return String(row.id)
}

export async function migrarInventarioEmpresaSQLite(empresaId: number): Promise<{ empresaId: number; migrated: number; preserved: number }> {
  assertCompany(empresaId)
  let migrated = 0
  let preserved = 0

  for (const store of LEGACY_STORES) {
    const table = db.table(store)
    const legacyRows = (await table.where('empresaId').equals(empresaId).toArray()) as LegacyRow[]
    if (!legacyRows.length) continue

    const sqliteRows = await sqliteInventoryList<LegacyRow & Record<string, unknown>>(store as InventoryStore, empresaId)
    const sqliteById = new Map(sqliteRows.map(row => [stableKey(row), row]))
    const pending: Array<{ legacy: LegacyRow; operation?: InventoryBatchOperation }> = []

    for (const legacy of legacyRows) {
      if (Number(legacy.empresaId) !== empresaId) throw new Error('COMPANY_SCOPE_MISMATCH')
      const key = stableKey(legacy)
      const existing = sqliteById.get(key)
      if (existing) {
        if (stableValue(existing) !== stableValue(legacy)) throw new Error('INVENTORY_MIGRATION_CONFLICT:' + store + ':' + key)
        preserved++
        pending.push({ legacy })
      } else {
        pending.push({
          legacy,
          operation: {
            type: 'add',
            store,
            record: { ...legacy, empresaId } as Record<string, unknown>,
          },
        })
      }
    }

    // Reservar las claves ausentes con checks de inexistencia. Cada lote queda
    // limitado para respetar el máximo de operaciones de SQLite.
    for (let offset = 0; offset < pending.length; offset += CHUNK_SIZE) {
      const chunk = pending.slice(offset, offset + CHUNK_SIZE)
      const operations: InventoryBatchOperation[] = []
      for (const item of chunk) {
        if (item.operation) {
          operations.push({
            type: 'check',
            store,
            key: item.legacy.id,
            expected: null,
          }, item.operation)
        }
      }
      if (operations.length) {
        await sqliteInventoryCommit(operations, empresaId)
        migrated += chunk.filter(item => !!item.operation).length
      }

      // Solo borrar legacy después de que SQLite haya confirmado el lote.
      // Releer y comparar dentro de una transacción Dexie: si otra operación
      // modificó la fila durante la migración, conservarla y abortar en vez
      // de borrar silenciosamente una versión más reciente.
      for (const item of chunk) {
        await db.transaction('rw', table, async () => {
          const current = await table.get(item.legacy.id) as LegacyRow | undefined
          if (!current) return
          if (Number(current.empresaId) !== empresaId) {
            throw new Error('COMPANY_SCOPE_MISMATCH')
          }
          if (stableValue(current) !== stableValue(item.legacy)) {
            throw new Error('INVENTORY_MIGRATION_LEGACY_CHANGED:' + store + ':' + stableKey(item.legacy))
          }
          await table.delete(item.legacy.id)
        })
      }
    }
  }

  return { empresaId, migrated, preserved }
}
