import Dexie from 'dexie'
import { exportDB, importInto, peakImportFile } from 'dexie-export-import'

export const DEXIE_BACKUP_FORMAT_VERSION = 1
export const DEXIE_BACKUP_SCHEMA_VERSION = 15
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
    const metadata = await peakImportFile(blob)
    validateDexieBackupMetadata(metadata, database)
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    rawDatabase.close()
  }
}

/**
 * Restaura un dump de ciphertext mediante una conexión Dexie paralela SIN
 * middleware. Antes conserva un snapshot de rollback; después comprueba conteos
 * físicos y recorre las tablas con la conexión cifrada activa para verificar
 * que cada registro puede descifrarse. Si falla cualquier fase, repone el
 * snapshot anterior y deja intacta la conexión activa.
 */
export async function restoreDexieBackup(
  database: Dexie,
  bytes: Uint8Array
): Promise<void> {
  assertOpenDatabase(database)
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0 || bytes.byteLength > DEXIE_BACKUP_MAX_BYTES) {
    throw new Error('El archivo de respaldo está vacío o supera el límite de 512 MiB')
  }

  const backupBlob = new Blob([bytes.slice().buffer])
  const metadata = await peakImportFile(backupBlob)
  validateDexieBackupMetadata(metadata, database)

  const stores = Object.fromEntries(database.tables.map(table => {
    const indexes = table.schema.indexes.map(index => index.src)
    return [table.name, [table.schema.primKey.src, ...indexes].join(', ')]
  }))
  const rawDatabase = new Dexie(database.name)
  rawDatabase.version(database.verno).stores(stores)
  let rawOpen = false
  let rollbackBlob: Blob | null = null

  const normalizeCiphertextBytes = async () => {
    for (const table of rawDatabase.tables) {
      const rows = await table.toArray()
      const normalized = rows.map((row: any) => {
        const payload = row?.__encryptedData
        if (payload && Object.prototype.toString.call(payload) === '[object Uint8Array]' && !(payload instanceof Uint8Array)) {
          return { ...row, __encryptedData: new Uint8Array(payload) }
        }
        if (payload && Object.prototype.toString.call(payload) === '[object ArrayBuffer]') {
          return { ...row, __encryptedData: new Uint8Array(payload) }
        }
        if (Array.isArray(payload) && payload.every((value: unknown) => Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 255)) {
          return { ...row, __encryptedData: new Uint8Array(payload) }
        }
        return row
      })
      if (normalized.some((row: any, index: number) => row !== rows[index])) {
        await table.bulkPut(normalized)
      }
    }
  }

  const verifyRawCounts = async () => {
    for (const expected of metadata.data!.tables!) {
      const actual = await rawDatabase.table(expected.name).count()
      if (actual !== expected.rowCount) {
        throw new Error('El respaldo restaurado no coincide con el conteo esperado en la tabla ' + expected.name)
      }
    }
  }
  const verifyDecryption = async () => {
    for (const expected of metadata.data!.tables!) {
      let count = 0
      try {
        await database.table(expected.name).each(() => { count++ })
      } catch (error) {
        throw new Error('No se pudo descifrar la tabla ' + expected.name + ': ' + String(error))
      }
      if (count !== expected.rowCount) {
        throw new Error('No se pudo verificar el descifrado de la tabla ' + expected.name)
      }
    }
  }

  try {
    await rawDatabase.open()
    rawOpen = true
    rollbackBlob = await exportDB(rawDatabase, { prettyJson: false })
    if (rollbackBlob.size === 0 || rollbackBlob.size > DEXIE_BACKUP_MAX_BYTES) {
      throw new Error('No se pudo crear el punto de retorno antes de restaurar')
    }

    await importInto(rawDatabase, backupBlob, {
      overwriteValues: true,
      clearTablesBeforeImport: true,
    })
    await normalizeCiphertextBytes()
    await verifyRawCounts()
    await verifyDecryption()
  } catch (restoreError) {
    if (rawOpen && rollbackBlob) {
      try {
        await importInto(rawDatabase, rollbackBlob, {
          overwriteValues: true,
          clearTablesBeforeImport: true,
        })
        await normalizeCiphertextBytes()
        const rollbackMetadata = await peakImportFile(rollbackBlob)
        for (const expected of rollbackMetadata.data?.tables || []) {
          const rawCount = await rawDatabase.table(expected.name).count()
          if (rawCount !== expected.rowCount) {
            throw new Error('La verificación del rollback falló en ' + expected.name)
          }
        }
      } catch (rollbackError) {
        throw new Error('Falló la restauración y también el rollback. No cierres la aplicación; conserva el archivo de respaldo y solicita asistencia. Detalle: ' + String(rollbackError))
      }
    }
    throw restoreError
  } finally {
    if (rawOpen) rawDatabase.close()
  }
}
