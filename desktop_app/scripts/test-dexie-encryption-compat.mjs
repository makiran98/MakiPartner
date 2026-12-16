import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import Dexie from 'dexie'
import {
  applyEncryptionMiddleware as applyV2,
  NON_INDEXED_FIELDS as FIELDS_V2,
} from 'dexie-encrypted-v2'
import {
  applyEncryptionMiddleware as applyV4,
  NON_INDEXED_FIELDS as FIELDS_V4,
} from 'dexie-encrypted-v4'

const databaseName = 'TecontDexieEncryptionCompatibility'
const key = new Uint8Array(32).map((_, index) => (index * 7 + 19) % 256)
const schema = { records: 'id, empresaId' }
const openedDatabases = []

async function openEncrypted(apply, fields) {
  const db = new Dexie(databaseName)
  apply(db, key, { records: fields }, async () => {
    throw new Error('Unexpected encryption-key change during compatibility test')
  })
  db.version(1).stores(schema)
  await db.open()
  openedDatabases.push(db)
  return db
}

async function removeDatabase() {
  const db = new Dexie(databaseName)
  await db.delete()
}

try {
  await removeDatabase()

  // Write with the currently deployed 2.0.0 implementation.
  const legacyWriter = await openEncrypted(applyV2, FIELDS_V2)
  await legacyWriter.records.add({
    id: 'compat-1',
    empresaId: '1790012345001',
    nombre: 'Empresa histórica',
    observacion: 'Texto cifrado con acentos: conciliación y ñandú',
    metadata: { origen: 'v2', etiquetas: ['contabilidad', 'RRHH'] },
  })
  legacyWriter.close()

  // Read and update the same persisted ciphertext with the Dexie-4-compatible build.
  const modernReader = await openEncrypted(applyV4, FIELDS_V4)
  const legacyRecord = await modernReader.records.get('compat-1')
  assert.equal(legacyRecord.nombre, 'Empresa histórica')
  assert.equal(legacyRecord.observacion, 'Texto cifrado con acentos: conciliación y ñandú')
  assert.deepEqual(legacyRecord.metadata, { origen: 'v2', etiquetas: ['contabilidad', 'RRHH'] })

  await modernReader.records.update('compat-1', {
    observacion: 'Actualizado con dexie-encrypted 4.2.0-beta.2',
    metadata: { origen: 'v4', etiquetas: ['prueba', 'persistencia'] },
  })
  modernReader.close()

  // Reopen with the legacy implementation to prove reverse compatibility.
  const legacyReader = await openEncrypted(applyV2, FIELDS_V2)
  const modernRecord = await legacyReader.records.get('compat-1')
  assert.equal(modernRecord.observacion, 'Actualizado con dexie-encrypted 4.2.0-beta.2')
  assert.deepEqual(modernRecord.metadata, { origen: 'v4', etiquetas: ['prueba', 'persistencia'] })
  legacyReader.close()

  console.log('PASS: encrypted records round-trip between dexie-encrypted 2.0.0 and 4.2.0-beta.2 on Dexie 4.4.4')
} finally {
  for (const db of openedDatabases) db.close()
  await removeDatabase()
}
