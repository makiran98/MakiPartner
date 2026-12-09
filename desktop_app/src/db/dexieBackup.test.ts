import "fake-indexeddb/auto"
import { afterEach, describe, expect, it } from 'vitest'
import { applyEncryptionMiddleware, NON_INDEXED_FIELDS } from 'dexie-encrypted'
import nacl from 'tweetnacl'
import { MakiDatabase } from './database'
import { exportDexieBackup, restoreDexieBackup, validateDexieBackupMetadata } from './dexieBackup'

function fakeDatabase(overrides: Record<string, unknown> = {}) {
  return {
    isOpen: () => true,
    name: 'MakiPartnerDB',
    verno: 11,
    tables: [{ name: 'empresas' }, { name: 'cuentasContables' }, { name: '_encryptionSettings' }],
    ...overrides,
  } as never
}

const validMetadata = {
  formatName: 'dexie',
  formatVersion: 1,
  data: {
    databaseName: 'MakiPartnerDB',
    databaseVersion: 11,
    tables: [
      { name: 'empresas', rowCount: 2 },
      { name: 'cuentasContables', rowCount: 3 },
      { name: '_encryptionSettings', rowCount: 1 },
    ],
  },
}

const encryptionKey = new Uint8Array(32).fill(37)
const encryptedTables = {
  empresas: NON_INDEXED_FIELDS,
  activosEstudio: NON_INDEXED_FIELDS,
  empleadosCliente: NON_INDEXED_FIELDS,
  inventarioCliente: NON_INDEXED_FIELDS,
  eventosFiscales: NON_INDEXED_FIELDS,
  mensajesChat: NON_INDEXED_FIELDS,
  normativasFiscales: NON_INDEXED_FIELDS,
  miembrosEquipo: NON_INDEXED_FIELDS,
  vacacionesCliente: NON_INDEXED_FIELDS,
  referenciasCliente: NON_INDEXED_FIELDS,
  cuentasContables: NON_INDEXED_FIELDS,
  asientosContables: NON_INDEXED_FIELDS,
  cobrosPagos: NON_INDEXED_FIELDS,
}

let openedDatabases: MakiDatabase[] = []

async function openEncryptedDatabase(): Promise<MakiDatabase> {
  const database = new MakiDatabase()
  applyEncryptionMiddleware(database, encryptionKey, encryptedTables, async () => {})
  await database.open()
  openedDatabases.push(database)
  return database
}

afterEach(async () => {
  for (const database of openedDatabases) {
    database.close()
    await database.delete()
  }
  openedDatabases = []
})

describe('validateDexieBackupMetadata', () => {
  it('acepta únicamente el formato, versión, tablas y conteos esperados', () => {
    expect(() => validateDexieBackupMetadata(validMetadata, fakeDatabase())).not.toThrow()
  })

  it('rechaza otra base o versión de esquema', () => {
    expect(() => validateDexieBackupMetadata({
      ...validMetadata,
      data: { ...validMetadata.data, databaseName: 'otra-db' },
    }, fakeDatabase())).toThrow(/no es un respaldo Dexie compatible/)
  })

  it('rechaza tablas faltantes o adicionales', () => {
    expect(() => validateDexieBackupMetadata({
      ...validMetadata,
      data: { ...validMetadata.data, tables: validMetadata.data.tables.slice(0, 2) },
    }, fakeDatabase())).toThrow(/exactamente las tablas esperadas/)
  })

  it('rechaza nombres duplicados', () => {
    expect(() => validateDexieBackupMetadata({
      ...validMetadata,
      data: {
        ...validMetadata.data,
        tables: [...validMetadata.data.tables, { name: 'empresas', rowCount: 0 }],
      },
    }, fakeDatabase())).toThrow(/exactamente las tablas esperadas/)
  })

  it('rechaza conteos de filas negativos o no enteros', () => {
    for (const rowCount of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => validateDexieBackupMetadata({
        ...validMetadata,
        data: {
          ...validMetadata.data,
          tables: validMetadata.data.tables.map((table, index) =>
            index === 0 ? { ...table, rowCount } : table
          ),
        },
      }, fakeDatabase())).toThrow(/nombres o cantidades de filas inválidos/)
    }
  })

  it('rechaza una base cerrada o bloqueada', () => {
    expect(() => validateDexieBackupMetadata(validMetadata, fakeDatabase({
      isOpen: () => false,
    }))).toThrow(/desbloqueada y abierta/)
  })
})

describe('respaldo Dexie con IndexedDB y dexie-encrypted', () => {
  it('exporta y restaura empresas, cuentas y asientos conservando los datos legibles', async () => {
    const source = await openEncryptedDatabase()
    await source.empresas.add({
      id: 101,
      nombre: 'Empresa de integración',
      ruc: '1790012345001',
      tipo: 'sociedad',
      sector: 'servicios',
      categoriaNegocio: 'general',
      responsable: 'Responsable de prueba',
      email: 'prueba@example.invalid',
      telefono: '000000000',
      ciudad: 'Quito',
      fechaInicio: '2026-01-01',
      estado: 'activa',
      salud: 100,
      pendientes: 0,
      completados: 1,
      ultimaActividad: '2026-12-08',
      regimen: 'general',
      obligadoContabilidad: true,
    })
    await source.cuentasContables.add({
      id: '1.1.01',
      empresaId: '101',
      codigo: '1.1.01',
      nombre: 'Caja general',
      tipo: 'activo',
      naturaleza: 'deudora',
      nivel: 3,
      padreId: null,
    })
    await source.asientosContables.add({
      id: 'asiento-integracion-1',
      empresaId: '101',
      fecha: '2026-12-08',
      descripcion: 'Aporte inicial de prueba',
      lineas: [{
        cuentaId: '1.1.01',
        cuentaCodigo: '1.1.01',
        cuentaNombre: 'Caja general',
        debe: 1250,
        haber: 0,
      }, {
        cuentaId: '3.1.01',
        cuentaCodigo: '3.1.01',
        cuentaNombre: 'Capital',
        debe: 0,
        haber: 1250,
      }],
      total: 1250,
      estado: 'asentado',
    })

    const backup = await exportDexieBackup(source)
    console.info('[dexie-backup-diagnostic] export complete', backup.byteLength)
    source.close()

    console.info('[dexie-backup-diagnostic] opening restore database')
    const restored = await openEncryptedDatabase()
    console.info('[dexie-backup-diagnostic] restore database opened')
    await restored.empresas.add({
      id: 999,
      nombre: 'Registro que debe desaparecer',
      ruc: '1790099999001',
      tipo: 'sociedad',
      sector: 'prueba',
      categoriaNegocio: 'general',
      responsable: 'Prueba',
      email: 'stale@example.invalid',
      telefono: '000000000',
      ciudad: 'Quito',
      fechaInicio: '2026-01-01',
      estado: 'activa',
      salud: 0,
      pendientes: 0,
      completados: 0,
      ultimaActividad: '2026-12-08',
      regimen: 'general',
      obligadoContabilidad: false,
    })

    console.info('[dexie-backup-diagnostic] starting import')
    await restoreDexieBackup(restored, backup)
    console.info('[dexie-backup-diagnostic] import complete')

    // Inspecciona IndexedDB nativo sin pasar por el middleware de descifrado.
    // Esto permite distinguir si el importador persiste mal __encryptedData
    // o si el problema está en la clave/descifrado del middleware.
    console.info('[dexie-backup-diagnostic] reading native IndexedDB')
    const nativeDb = restored.backendDB()
    if (!nativeDb) throw new Error('No se pudo abrir el backend IndexedDB nativo')
    const rawEncryptedRows = await new Promise<unknown[]>((resolve, reject) => {
      const request = nativeDb.transaction('empresas', 'readonly')
        .objectStore('empresas').getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const rawShape = rawEncryptedRows.map((row) => {
      const encrypted = (row as { __encryptedData?: unknown }).__encryptedData
      return {
        rowType: Object.prototype.toString.call(row),
        encryptedType: Object.prototype.toString.call(encrypted),
        encryptedConstructor: (encrypted as { constructor?: { name?: string } } | undefined)?.constructor?.name,
        encryptedLength: (encrypted as { length?: number; byteLength?: number } | undefined)?.byteLength ??
          (encrypted as { length?: number } | undefined)?.length,
      }
    })
    expect(rawEncryptedRows).toHaveLength(1)
    expect(
      rawEncryptedRows.every((row) => (row as { __encryptedData?: unknown }).__encryptedData instanceof Uint8Array),
      `IndexedDB raw encrypted payload shape: ${JSON.stringify(rawShape)}`
    ).toBe(true)

    // Verify the persisted payload independently from Dexie's middleware.
    // TweetNaCl requires nonce, ciphertext and key to be native Uint8Arrays;
    // this distinguishes malformed imported bytes from middleware lifecycle/key issues.
    const encryptedPayload = (rawEncryptedRows[0] as { __encryptedData: Uint8Array }).__encryptedData
    const nonce = encryptedPayload.slice(0, nacl.secretbox.nonceLength)
    const ciphertext = encryptedPayload.slice(nacl.secretbox.nonceLength)
    expect(nonce).toBeInstanceOf(Uint8Array)
    expect(ciphertext).toBeInstanceOf(Uint8Array)
    expect(encryptionKey).toBeInstanceOf(Uint8Array)
    expect(nonce.byteLength).toBe(nacl.secretbox.nonceLength)
    expect(nacl.secretbox.open(ciphertext, nonce, encryptionKey)).not.toBeNull()

    console.info('[dexie-backup-diagnostic] native encrypted payload validated')
    const empresas = await restored.empresas.toArray()
    const cuentas = await restored.cuentasContables.toArray()
    const asientos = await restored.asientosContables.toArray()
    expect(empresas).toHaveLength(1)
    expect(empresas[0]).toMatchObject({ id: 101, nombre: 'Empresa de integración' })
    expect(cuentas).toHaveLength(1)
    expect(cuentas[0]).toMatchObject({ id: '1.1.01', nombre: 'Caja general' })
    expect(asientos).toHaveLength(1)
    expect(asientos[0]).toMatchObject({
      id: 'asiento-integracion-1',
      total: 1250,
      estado: 'asentado',
    })
  })
})
