import type Dexie from 'dexie'
import { exportDB, importInto, peakImportFile } from 'dexie-export-import'

export const DEXIE_BACKUP_FORMAT_VERSION = 1
export const DEXIE_BACKUP_SCHEMA_VERSION = 11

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
  const actual = metadata.data.tables.map(table => table.name).sort()
  if (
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
  const blob = await exportDB(database, { prettyJson: false })
  const metadata = await peakImportFile(blob)
  validateDexieBackupMetadata(metadata, database)
  return new Uint8Array(await blob.arrayBuffer())
}

/**
 * Importa dentro de una única transacción IndexedDB. La importación limpia las
 * tablas existentes y las repuebla; Dexie no debe cerrarse ni bloquearse durante
 * el proceso. El middleware de cifrado debe seguir aplicado con la clave válida.
 */
export async function restoreDexieBackup(
  database: Dexie,
  bytes: Uint8Array
): Promise<void> {
  assertOpenDatabase(database)
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) {
    throw new Error('El componente Dexie del respaldo está vacío o no es binario')
  }

  const blob = new Blob([bytes.slice().buffer], { type: 'application/octet-stream' })
  const metadata = await peakImportFile(blob)
  validateDexieBackupMetadata(metadata, database)

  await importInto(database, blob, {
    acceptMissingTables: false,
    acceptVersionDiff: false,
    acceptNameDiff: false,
    acceptChangedPrimaryKey: false,
    overwriteValues: true,
    clearTablesBeforeImport: true,
    noTransaction: false,
  })
}
