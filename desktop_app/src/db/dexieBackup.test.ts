import "fake-indexeddb/auto"
import { afterEach, describe, expect, it } from 'vitest'
import { applyEncryptionMiddleware, NON_INDEXED_FIELDS } from 'dexie-encrypted'
import { peakImportFile } from 'dexie-export-import'
import { MakiDatabase } from './database'
import { exportDexieBackup, restoreDexieBackup, validateDexieBackupMetadata } from './dexieBackup'

function fakeDatabase(overrides: Record<string, unknown> = {}) {
  return {
    isOpen: () => true,
    name: 'MakiPartnerDB',
    verno: 15,
    tables: [{ name: 'empresas' }, { name: 'cuentasContables' }, { name: '_encryptionSettings' }],
    ...overrides,
  } as never
}

const validMetadata = {
  formatName: 'dexie',
  formatVersion: 1,
  data: {
    databaseName: 'MakiPartnerDB',
    databaseVersion: 15,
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

    await source.inventarioLotes.add({ id: 'lot-backup-1', empresaId: 101, productoId: 'prd-1', bodegaId: 'bod-1', numeroLote: 'L-1', fechaCaducidad: '2027-12-31', cantidadInicial: 4, cantidadDisponible: 4, costoUnitario: 3, creadoEn: '2026-12-10T00:00:00.000Z' })
    await source.inventarioConfigContable.add({ id: 'inv-account-101', empresaId: 101, cuentaInventarioId: '1.1.01', cuentaCostoVentasId: '5.1.01', cuentaComprasId: '2.1.01', activa: true, actualizadoEn: '2026-12-10T00:00:00.000Z' })
    await source.inventarioFacturasOCR.add({ id: 'ocrinv-backup-1', empresaId: 101, numeroComprobante: '001-001-1', documentoRef: '1790000000001-001-001-1', tipo: 'compra', fecha: '2026-12-10', total: 12, estado: 'pendiente', creadoEn: '2026-12-10T00:00:00.000Z' })

    const backup = await exportDexieBackup(source)
    expect(backup).toBeInstanceOf(Uint8Array)
    expect(backup.byteLength).toBeGreaterThan(0)

    const metadata = await peakImportFile(new Blob([backup.slice().buffer]))
    expect(() => validateDexieBackupMetadata(metadata, source)).not.toThrow()
    expect(metadata.data.tables.find(table => table.name === 'empresas')?.rowCount).toBe(1)
    expect(metadata.data.tables.find(table => table.name === 'cuentasContables')?.rowCount).toBe(1)
    expect(metadata.data.tables.find(table => table.name === 'asientosContables')?.rowCount).toBe(1)
    expect(metadata.data.tables.find(table => table.name === 'inventarioLotes')?.rowCount).toBe(1)
    expect(metadata.data.tables.find(table => table.name === 'inventarioConfigContable')?.rowCount).toBe(1)
    expect(metadata.data.tables.find(table => table.name === 'inventarioFacturasOCR')?.rowCount).toBe(1)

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

    await source.empresas.update(101, { nombre: 'Cambio posterior que debe revertirse' })
    await source.inventarioLotes.clear()
    await source.inventarioFacturasOCR.clear()
    await restoreDexieBackup(source, backup)
    expect((await source.empresas.get(101))?.nombre).toBe('Empresa de integración')
    expect(await source.inventarioLotes.count()).toBe(1)
    expect(await source.inventarioConfigContable.count()).toBe(1)
    expect(await source.inventarioFacturasOCR.count()).toBe(1)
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

  it('rechaza un respaldo inválido sin alterar los datos actuales', async () => {
    const database = await openEncryptedDatabase()
    await database.empresas.add({ id: 303, nombre: 'No debe borrarse', ruc: '1790000000001', tipo: 'sociedad', sector: 'servicios', categoriaNegocio: 'general', responsable: 'Prueba', email: 'no-borrar@example.invalid', telefono: '000', ciudad: 'Quito', fechaInicio: '2026-01-01', estado: 'activa', salud: 100, pendientes: 0, completados: 0, ultimaActividad: '2026-12-10', regimen: 'general', obligadoContabilidad: true })
    await expect(restoreDexieBackup(database, new Uint8Array([1, 2, 3])))
      .rejects.toThrow(/no es un respaldo Dexie compatible/)
    expect(await database.empresas.count()).toBe(1)
    const nativeDb = database.backendDB()
    if (!nativeDb) throw new Error('No se pudo abrir el backend IndexedDB nativo')
    const raw = await new Promise<Record<string, unknown>>((resolve, reject) => { const request = nativeDb.transaction('empresas', 'readonly').objectStore('empresas').get(303); request.onsuccess = () => request.result ? resolve(request.result) : reject(new Error('El registro previo fue alterado')); request.onerror = () => reject(request.error) })
    expect(raw.id).toBe(303)
  })
})
