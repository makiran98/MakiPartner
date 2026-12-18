import "fake-indexeddb/auto"
import Dexie from "dexie"
import { importInto } from "dexie-export-import"
import { afterEach, describe, expect, it } from 'vitest'
import { applyEncryptionMiddleware, NON_INDEXED_FIELDS } from 'dexie-encrypted'
import { MakiDatabase } from './database'
import { exportDexieBackup, restoreDexieBackup, validateDexieBackupMetadata, validateDexieBackupBytes } from './dexieBackup'

function fakeDatabase(overrides: Record<string, unknown> = {}) {
  return {
    isOpen: () => true,
    name: 'MakiPartnerDB',
    verno: 22,
    tables: [{ name: 'empresas' }, { name: 'cuentasContables' }, { name: 'archiveroDocumentos' }, { name: 'inventarioProductos' }, { name: 'inventarioBodegas' }, { name: 'inventarioMovimientos' }, { name: 'inventarioExistencias' }, { name: 'inventarioOperaciones' }, { name: 'inventarioLotes' }, { name: 'inventarioConfigContable' }, { name: 'inventarioFacturasOCR' }, { name: 'asistenciaNovedades' }, { name: '_encryptionSettings' }],
    ...overrides,
  } as never
}

const validMetadata = {
  formatName: 'dexie',
  formatVersion: 1,
  data: {
    databaseName: 'MakiPartnerDB',
    databaseVersion: 22,
    tables: [
      { name: 'empresas', rowCount: 2 },
      { name: 'cuentasContables', rowCount: 3 },
      { name: 'archiveroDocumentos', rowCount: 0 },
      { name: 'inventarioProductos', rowCount: 0 },
      { name: 'inventarioBodegas', rowCount: 0 },
      { name: 'inventarioMovimientos', rowCount: 0 },
      { name: 'inventarioExistencias', rowCount: 0 },
      { name: 'inventarioOperaciones', rowCount: 0 },
      { name: 'inventarioLotes', rowCount: 0 },
      { name: 'inventarioConfigContable', rowCount: 0 },
      { name: 'inventarioFacturasOCR', rowCount: 0 },
      { name: 'asistenciaNovedades', rowCount: 0 },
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
  asistenciaNovedades: NON_INDEXED_FIELDS,
  cuentasContables: NON_INDEXED_FIELDS,
  asientosContables: NON_INDEXED_FIELDS,
  cobrosPagos: NON_INDEXED_FIELDS,
  archiveroDocumentos: NON_INDEXED_FIELDS,
  inventarioProductos: NON_INDEXED_FIELDS,
  inventarioBodegas: NON_INDEXED_FIELDS,
  inventarioMovimientos: NON_INDEXED_FIELDS,
  inventarioExistencias: NON_INDEXED_FIELDS,
  inventarioOperaciones: NON_INDEXED_FIELDS,
  inventarioLotes: NON_INDEXED_FIELDS,
  inventarioConfigContable: NON_INDEXED_FIELDS,
  inventarioFacturasOCR: NON_INDEXED_FIELDS,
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
  const databases = openedDatabases.splice(0)
  // Close every connection before deleting the shared IndexedDB database.
  for (const database of databases) database.close()
  for (const database of databases) await database.delete()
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
  it('rechaza dumps vacíos o corruptos antes de cualquier importación', async () => {
    const database = await openEncryptedDatabase()
    await expect(validateDexieBackupBytes(new Uint8Array(), database))
      .rejects.toThrow(/vacío o supera/)
    await expect(validateDexieBackupBytes(new Uint8Array([1, 2, 3, 4]), database))
      .rejects.toThrow(/no es un respaldo Dexie compatible/)
  })

  it('exporta Dexie con el middleware activo y valida el esquema y las filas', async () => {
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
    await source.archiveroDocumentos.add({
      identidadFiscalHash: 'a'.repeat(64),
      empresaId: '101',
      nombreArchivo: 'factura-prueba.xml',
      rutaArchivo: '/pruebas/factura-prueba.xml',
      fechaRegistro: '2026-12-10T00:00:00.000Z',
      revisionAprobada: false,
    })
    await source.asistenciaNovedades.add({
      id: 'novedad-backup-1',
      empresaId: '101',
      empleadoId: 7,
      tipo: 'permiso',
      fechaInicio: '2026-12-10',
      fechaFin: '2026-12-10',
      horas: 2,
      motivo: 'Cita médica sintética',
      estado: 'aprobado',
      aprobadoPor: 'usuario-prueba',
      creadoEn: '2026-12-10T10:00:00.000Z',
      actualizadoEn: '2026-12-10T10:30:00.000Z',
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
    expect(backup).toBeInstanceOf(Uint8Array)
    expect(backup.byteLength).toBeGreaterThan(0)

    const metadata = await validateDexieBackupBytes(backup, source)
    expect(() => validateDexieBackupMetadata(metadata, source)).not.toThrow()
    expect(metadata.data?.tables?.find(table => table.name === 'empresas')?.rowCount).toBe(1)
    expect(metadata.data?.tables?.find(table => table.name === 'cuentasContables')?.rowCount).toBe(1)
    expect(metadata.data?.tables?.find(table => table.name === 'asientosContables')?.rowCount).toBe(1)
    expect(metadata.data?.tables?.find(table => table.name === 'archiveroDocumentos')?.rowCount).toBe(1)
    expect(metadata.data?.tables?.find(table => table.name === 'asistenciaNovedades')?.rowCount).toBe(1)

    const nativeDb = source.backendDB()
    if (!nativeDb) throw new Error('No se pudo abrir el backend IndexedDB nativo')
    const encryptedRows = await new Promise<unknown[]>((resolve, reject) => {
      const request = nativeDb.transaction('empresas', 'readonly').objectStore('empresas').getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    expect(encryptedRows).toHaveLength(1)
    const encryptedPayload = (encryptedRows[0] as { __encryptedData?: unknown }).__encryptedData
    // IndexedDB/fake-indexeddb may return a Uint8Array from another JS realm.
    expect(Object.prototype.toString.call(encryptedPayload)).toBe('[object Uint8Array]')
    expect((encryptedPayload as Uint8Array).byteLength).toBeGreaterThan(24)
    expect(await source.empresas.count()).toBe(1)
  })

  it('conserva el ciphertext al cerrar y reabrir IndexedDB sin middleware', async () => {
    const original = await openEncryptedDatabase()
    await original.empresas.add({
      id: 202,
      nombre: 'Empresa persistida',
      ruc: '1790098765001',
      tipo: 'sociedad',
      sector: 'servicios',
      categoriaNegocio: 'general',
      responsable: 'Responsable de prueba',
      email: 'persistencia@example.invalid',
      telefono: '000000000',
      ciudad: 'Quito',
      fechaInicio: '2026-01-01',
      estado: 'activa',
      salud: 100,
      pendientes: 0,
      completados: 0,
      ultimaActividad: '2026-12-08',
      regimen: 'general',
      obligadoContabilidad: true,
    })

    original.close()
    // Abrir sin middleware permite comprobar el contenido físico persistido
    // sin activar el descifrado de TweetNaCl en fake-indexeddb (cross-realm).
    const reopened = new MakiDatabase()
    await reopened.open()
    openedDatabases.push(reopened)
    const nativeDb = reopened.backendDB()
    if (!nativeDb) throw new Error('No se pudo abrir IndexedDB después del cierre')
    const persisted = await new Promise<Record<string, unknown>>((resolve, reject) => {
      const request = nativeDb.transaction('empresas', 'readonly').objectStore('empresas').get(202)
      request.onsuccess = () => request.result ? resolve(request.result) : reject(new Error('Registro no persistido'))
      request.onerror = () => reject(request.error)
    })
    expect(persisted.nombre).toBe('Empresa persistida')
    expect(persisted.ruc).toBe('1790098765001')
    const encryptedPayload = (persisted as { __encryptedData?: unknown }).__encryptedData
    expect(Object.prototype.toString.call(encryptedPayload)).toBe('[object Uint8Array]')
    expect((encryptedPayload as Uint8Array).byteLength).toBeGreaterThan(24)
  })

  it('importa el dump Dexie conservando byte por byte el ciphertext en IndexedDB aislada', async () => {
    const source = await openEncryptedDatabase()
    await source.empresas.add({
      id: 303,
      nombre: 'Empresa ciphertext roundtrip',
      ruc: '1790030303001',
      tipo: 'sociedad',
      sector: 'servicios',
      categoriaNegocio: 'general',
      responsable: 'Responsable sintético',
      email: 'roundtrip@example.invalid',
      telefono: '000000000',
      ciudad: 'Loja',
      fechaInicio: '2026-01-01',
      estado: 'activa',
      salud: 100,
      pendientes: 0,
      completados: 0,
      ultimaActividad: '2026-12-16',
      regimen: 'general',
      obligadoContabilidad: true,
    })

    const sourceNative = source.backendDB()
    if (!sourceNative) throw new Error('No se pudo abrir IndexedDB de origen')
    const original = await new Promise<Record<string, unknown>>((resolve, reject) => {
      const request = sourceNative.transaction('empresas', 'readonly').objectStore('empresas').get(303)
      request.onsuccess = () => request.result ? resolve(request.result) : reject(new Error('Ciphertext original no encontrado'))
      request.onerror = () => reject(request.error)
    })
    const originalCiphertext = (original as { __encryptedData?: unknown }).__encryptedData
    // IndexedDB may deserialize typed arrays from another JS realm; compare bytes, not prototypes.
    expect(Object.prototype.toString.call(originalCiphertext)).toBe('[object Uint8Array]')
    const expectedCiphertext = Array.from(originalCiphertext as ArrayLike<number>)

    const backup = await exportDexieBackup(source)
    const stores = Object.fromEntries(source.tables.map(table => {
      const indexes = table.schema.indexes.map(index => index.src)
      return [table.name, [table.schema.primKey.src, ...indexes].join(', ')]
    }))

    // Importación sin middleware: el dump ya contiene ciphertext y no debe
    // atravesar el hook de cifrado ni volver a cifrarse.
    source.close()
    const rawTarget = new Dexie('MakiPartnerDB')
    rawTarget.version(20).stores(stores)
    await rawTarget.open()
    try {
      const backupBuffer = new ArrayBuffer(backup.byteLength)
      new Uint8Array(backupBuffer).set(backup)
      await importInto(rawTarget, new Blob([backupBuffer]), {
        clearTablesBeforeImport: true,
      })
      const imported = await rawTarget.table('empresas').get(303) as {
        __encryptedData?: Uint8Array
      } | undefined
      expect(imported?.__encryptedData).toBeDefined()
      expect(Array.from(imported!.__encryptedData!)).toEqual(Array.from(expectedCiphertext))
    } finally {
      rawTarget.close()
    }

    // fake-indexeddb devuelve typed arrays de otro realm; el middleware
    // tweetnacl rechaza ese objeto aunque conserve la etiqueta Uint8Array.
    // La prueba verifica el roundtrip físico del ciphertext, no afirma que
    // fake-indexeddb pueda simular el descifrado del runtime Electron.
  })

  it('restaura el dump cifrado en la base activa sin doble cifrado ni duplicados', async () => {
    const active = await openEncryptedDatabase()
    await active.empresas.add({
      id: 404,
      nombre: 'Empresa respaldada',
      ruc: '1790040404001',
      tipo: 'sociedad',
      sector: 'servicios',
      categoriaNegocio: 'general',
      responsable: 'Responsable de prueba',
      email: 'restore@example.invalid',
      telefono: '000000000',
      ciudad: 'Loja',
      fechaInicio: '2026-01-01',
      estado: 'activa',
      salud: 100,
      pendientes: 0,
      completados: 0,
      ultimaActividad: '2026-12-16',
      regimen: 'general',
      obligadoContabilidad: true,
    })

    const beforeNative = active.backendDB()
    if (!beforeNative) throw new Error('No se pudo abrir IndexedDB antes del respaldo')
    const before = await new Promise<Record<string, unknown>>((resolve, reject) => {
      const request = beforeNative.transaction('empresas', 'readonly').objectStore('empresas').get(404)
      request.onsuccess = () => request.result ? resolve(request.result) : reject(new Error('Registro de respaldo ausente'))
      request.onerror = () => reject(request.error)
    })
    const expectedCiphertext = Array.from((before as { __encryptedData: Uint8Array }).__encryptedData)
    const backup = await exportDexieBackup(active)

    await active.empresas.delete(404)
    await active.empresas.add({
      id: 405,
      nombre: 'Registro que debe desaparecer',
      ruc: '1790040505001',
      tipo: 'sociedad',
      sector: 'servicios',
      categoriaNegocio: 'general',
      responsable: 'Responsable de prueba',
      email: 'stale@example.invalid',
      telefono: '000000000',
      ciudad: 'Loja',
      fechaInicio: '2026-01-01',
      estado: 'activa',
      salud: 100,
      pendientes: 0,
      completados: 0,
      ultimaActividad: '2026-12-16',
      regimen: 'general',
      obligadoContabilidad: true,
    })

    await restoreDexieBackup(active, backup)

    expect(active.isOpen()).toBe(true)
    const afterNative = active.backendDB()
    if (!afterNative) throw new Error('No se pudo reabrir IndexedDB después de restaurar')
    const restored = await new Promise<Record<string, unknown>>((resolve, reject) => {
      const request = afterNative.transaction('empresas', 'readonly').objectStore('empresas').get(404)
      request.onsuccess = () => request.result ? resolve(request.result) : reject(new Error('Registro restaurado ausente'))
      request.onerror = () => reject(request.error)
    })
    expect(Array.from((restored as { __encryptedData: Uint8Array }).__encryptedData)).toEqual(expectedCiphertext)

    const stale = await new Promise<unknown>((resolve, reject) => {
      const request = afterNative.transaction('empresas', 'readonly').objectStore('empresas').get(405)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    expect(stale).toBeUndefined()
    expect(await active.empresas.count()).toBe(1)
  })
})
