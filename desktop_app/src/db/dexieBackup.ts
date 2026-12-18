import Dexie from 'dexie'
import { exportDB, importInto, peakImportFile } from 'dexie-export-import'

export const DEXIE_BACKUP_FORMAT_VERSION = 1
export const DEXIE_BACKUP_SCHEMA_VERSION = 22
export const DEXIE_BACKUP_MAX_BYTES = 512 * 1024 * 1024

type DexieBackupMetadata = {
  formatName?: string
  formatVersion?: number
  data?: {
    databaseName?: string
    databaseVersion?: number
    tables?: Array<{ name: string; rowCount: number }>
  }
}

function assertOpenDatabase(database: Dexie): void {
  if (!database.isOpen()) {
    throw new Error('La base Dexie debe estar desbloqueada y abierta para respaldar o restaurar')
  }
  if (database.name !== 'MakiPartnerDB') {
    throw new Error('La base Dexie no corresponde a MakiPartnerDB')
  }
  if (database.verno !== DEXIE_BACKUP_SCHEMA_VERSION) {
    throw new Error('La versión del esquema Dexie no es compatible con este respaldo')
  }
}

/**
 * Performs a read-only structural preflight of an exported Dexie dump.
 * This checks the dump envelope, database/schema identity, table set and row
 * table names against the currently unlocked application schema, and checks that
 * declared row counts are non-negative safe integers. It deliberately
 * does not import records or claim that ciphertext can be decrypted.
 */
export async function validateDexieBackupBytes(
  bytes: Uint8Array,
  database: Dexie
): Promise<DexieBackupMetadata> {
  assertOpenDatabase(database)
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0 || bytes.byteLength > DEXIE_BACKUP_MAX_BYTES) {
    throw new Error('El respaldo Dexie está vacío o supera el límite de 512 MiB')
  }
  let metadata: DexieBackupMetadata
  try {
    metadata = await peakImportFile(new Blob([bytes.slice().buffer])) as DexieBackupMetadata
  } catch {
    throw new Error('El archivo Dexie está corrupto o no tiene un formato de importación válido')
  }
  validateDexieBackupMetadata(metadata, database)
  return metadata
}

export function validateDexieBackupMetadata(
  metadata: DexieBackupMetadata,
  database: Dexie
): void {
  assertOpenDatabase(database)

  if (
    metadata?.formatName !== 'dexie' ||
    metadata.formatVersion !== DEXIE_BACKUP_FORMAT_VERSION ||
    metadata.data?.databaseName !== database.name ||
    metadata.data.databaseVersion !== database.verno ||
    !Array.isArray(metadata.data.tables)
  ) {
    throw new Error('El archivo no es un respaldo Dexie compatible con esta instalación')
  }

  const expected = database.tables.map(table => table.name).sort()
  const actualEntries = metadata.data.tables
  if (actualEntries.some(table =>
    !table ||
    typeof table.name !== 'string' ||
    !Number.isSafeInteger(table.rowCount) ||
    table.rowCount < 0
  )) {
    throw new Error('El manifiesto Dexie contiene nombres o cantidades de filas inválidos')
  }

  const actual = actualEntries.map(table => table.name).sort()
  if (
    new Set(actual).size !== actual.length ||
    actual.length !== expected.length ||
    actual.some((name, index) => name !== expected[index])
  ) {
    throw new Error('El respaldo Dexie no contiene exactamente las tablas esperadas')
  }
}

/**
 * Exporta IndexedDB mediante dexie-export-import. Se conserva el formato
 * estructurado de Dexie (incluidos Date, Blob y ArrayBuffer), no JSON manual.
 * Debe llamarse después de unlockDatabase() para mantener activo el middleware
 * de cifrado y su configuración.
 */
export async function exportDexieBackup(database: Dexie): Promise<Uint8Array> {
  assertOpenDatabase(database)
  // Exportar desde una conexión Dexie paralela SIN el middleware de descifrado.
  // Así se preservan los bytes cifrados almacenados realmente en IndexedDB y
  // evitamos que dexie-export-import atraviese el hook de decryptEntity.
  const stores = Object.fromEntries(database.tables.map(table => {
    const indexes = table.schema.indexes.map(index => index.src)
    return [table.name, [table.schema.primKey.src, ...indexes].join(', ')]
  }))
  const rawDatabase = new Dexie(database.name)
  rawDatabase.version(database.verno).stores(stores)

  try {
    await rawDatabase.open()
    const blob = await exportDB(rawDatabase, { prettyJson: false })
    if (blob.size === 0 || blob.size > DEXIE_BACKUP_MAX_BYTES) {
      throw new Error('El respaldo Dexie está vacío o supera el límite de 512 MiB')
    }
    const bytes = new Uint8Array(await blob.arrayBuffer())
    await validateDexieBackupBytes(bytes, database)
    return bytes
  } finally {
    rawDatabase.close()
  }
}

/**
 * Restaura el dump cifrado sin atravesar el middleware dexie-encrypted.
 *
 * El archivo de respaldo contiene los valores cifrados que IndexedDB guarda
 * realmente. Por eso se cierra la conexión protegida, se importa con una
 * conexión Dexie temporal SIN middleware (dentro de la transacción atómica de
 * dexie-export-import) y se vuelve a abrir la conexión original, que conserva
 * el middleware y la clave de la sesión.
 *
 * Esta operación es atómica para IndexedDB como componente: si la importación
 * falla, la transacción se aborta y los datos previos permanecen. La
 * coordinación transaccional con SQLite y los almacenes documentales debe
 * realizarla el orquestador de restauración integral.
 */
export async function restoreDexieBackup(
  database: Dexie,
  bytes: Uint8Array
): Promise<void> {
  const metadata = await validateDexieBackupBytes(bytes, database)
  const stores = Object.fromEntries(database.tables.map(table => {
    const indexes = table.schema.indexes.map(index => index.src)
    return [table.name, [table.schema.primKey.src, ...indexes].join(', ')]
  }))
  const blob = new Blob([bytes.slice().buffer])
  const rawDatabase = new Dexie(database.name)
  rawDatabase.version(database.verno).stores(stores)

  // Ninguna otra conexión de esta aplicación debe escribir durante el cambio.
  database.close()
  let rawOpened = false
  let imported = false
  try {
    await rawDatabase.open()
    rawOpened = true
    await importInto(rawDatabase, blob, {
      acceptNameDiff: false,
      acceptVersionDiff: false,
      acceptMissingTables: false,
      clearTablesBeforeImport: true,
      overwriteValues: true,
      noTransaction: false
    })
    imported = true

    // Comprobar todas las cantidades antes de volver a habilitar la sesión.
    const expectedRows = new Map(metadata.data!.tables!.map(table => [table.name, table.rowCount]))
    for (const table of rawDatabase.tables) {
      const expected = expectedRows.get(table.name)
      const actual = await table.count()
      if (expected === undefined || actual !== expected) {
        throw new Error(`La restauración Dexie no coincide en la tabla ${table.name}`)
      }
    }
  } finally {
    try {
      if (rawOpened && rawDatabase.isOpen()) rawDatabase.close()
    } finally {
      // Reabrir siempre la instancia original para conservar su middleware.
      await database.open()
    }
  }

  if (!imported) {
    throw new Error('No se pudo completar la restauración Dexie; la transacción fue cancelada')
  }
}
