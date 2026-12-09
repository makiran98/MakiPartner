import type Dexie from 'dexie'
import { exportDB, importInto, peakImportFile } from 'dexie-export-import'

export const DEXIE_BACKUP_FORMAT_VERSION = 1
export const DEXIE_BACKUP_SCHEMA_VERSION = 11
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
  const blob = await exportDB(database, { prettyJson: false })
  if (blob.size === 0 || blob.size > DEXIE_BACKUP_MAX_BYTES) {
    throw new Error('El respaldo Dexie está vacío o supera el límite de 512 MiB')
  }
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
  if (
    !(bytes instanceof Uint8Array) ||
    bytes.byteLength === 0 ||
    bytes.byteLength > DEXIE_BACKUP_MAX_BYTES
  ) {
    throw new Error('El componente Dexie está vacío, no es binario o supera 512 MiB')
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
    // Typeson puede rehidratar TypedArrays desde el Blob en un realm distinto
    // (especialmente en pruebas IndexedDB/Node). dexie-encrypted usa TweetNaCl,
    // que exige el Uint8Array nativo del realm actual para __encryptedData.
    // Copiamos los bytes sin alterar el contenido cifrado antes de persistirlos.
    transform: (_table, value, key) => {
      if (
        value &&
        typeof value === 'object' &&
        '__encryptedData' in value &&
        value.__encryptedData !== undefined
      ) {
        const encrypted = value.__encryptedData
        let normalized: Uint8Array
        if (encrypted instanceof ArrayBuffer) {
          normalized = new Uint8Array(encrypted)
        } else if (ArrayBuffer.isView(encrypted)) {
          normalized = new Uint8Array(
            encrypted.buffer,
            encrypted.byteOffset,
            encrypted.byteLength
          ).slice()
        } else if (
          encrypted &&
          typeof encrypted === 'object' &&
          Number.isSafeInteger(encrypted.length) &&
          encrypted.length >= 0
        ) {
          normalized = Uint8Array.from(encrypted as ArrayLike<number>)
        } else {
          throw new Error('El respaldo Dexie contiene datos cifrados binarios inválidos')
        }
        return { value: { ...value, __encryptedData: normalized }, key }
      }
      return { value, key }
    },
  })
}
