import { describe, expect, it } from 'vitest'
import { createBackupContainer, openBackupContainer } from './backupContainer.cjs'

describe('backupContainer', () => {
  const password = 'Maki-Respaldo-Seguro-2026!'
  const components = {
    sqlite: Buffer.from('SQLite synthetic fixture'),
    dexie: Buffer.from('Dexie synthetic fixture with accounting tables'),
    rrhh: Buffer.from(JSON.stringify([{ fileName: 'contrato.pdf', buffer: 'JVBERi0=' }]))
  }

  it('cifra y recupera ambos almacenes con sus metadatos', () => {
    const backup = createBackupContainer({
      ...components,
      appVersion: '1.1.0',
      dexieSchemaVersion: 18
    }, password)

    const restored = openBackupContainer(backup, password)
    expect(restored.sqlite.equals(components.sqlite)).toBe(true)
    expect(restored.dexie.equals(components.dexie)).toBe(true)
    expect(restored.rrhh.equals(components.rrhh)).toBe(true)
    expect(restored.manifest.format).toBe('MakiPartnerBackup')
    expect(restored.manifest.dexieSchemaVersion).toBe(18)
  })

  it('usa componentes binarios sin expansión base64', () => {
    const backup = createBackupContainer(components, password)
    const restored = openBackupContainer(backup, password)
    expect(restored.sqlite).toEqual(components.sqlite)
    expect(restored.dexie).toEqual(components.dexie)
  })

  it('rechaza contraseñas cortas antes de crear el paquete', () => {
    expect(() => createBackupContainer(components, 'corta')).toThrow(/12 caracteres/)
  })

  it('rechaza un componente ausente', () => {
    expect(() => createBackupContainer({ sqlite: components.sqlite }, password))
      .toThrow(/incluir SQLite y Dexie/)
  })

  it('rechaza una contraseña incorrecta', () => {
    const backup = createBackupContainer(components, password)
    expect(() => openBackupContainer(backup, 'Otra-Contraseña-Incorrecta'))
      .toThrow(/Contraseña incorrecta o respaldo alterado/)
  })

  it('rechaza la alteración del contenido cifrado', () => {
    const backup = createBackupContainer(components, password)
    const altered = Buffer.from(backup)
    altered[altered.length - 1] ^= 0x01
    expect(() => openBackupContainer(altered, password))
      .toThrow(/Contraseña incorrecta o respaldo alterado/)
  })

  it('rechaza un formato desconocido y un contenedor truncado', () => {
    const backup = createBackupContainer(components, password)
    const unknown = Buffer.from(backup)
    unknown[0] = 0x00
    expect(() => openBackupContainer(unknown, password)).toThrow(/Formato de respaldo desconocido/)
    expect(() => openBackupContainer(Buffer.from('short'), password)).toThrow(/Tamaño de contenedor inválido/)
  })

  it('rechaza versiones de esquema inválidas', () => {
    expect(() => createBackupContainer({ ...components, dexieSchemaVersion: 0 }, password))
      .toThrow(/Versión de esquema Dexie inválida/)
  })
})
