import { describe, expect, it } from 'vitest'
import { validateDexieBackupMetadata } from './dexieBackup'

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
