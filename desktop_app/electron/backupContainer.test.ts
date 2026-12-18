import { createCipheriv, createHash, scryptSync } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createBackupContainer, openBackupContainer } from './backupContainer.cjs'

describe('backupContainer', () => {
  const password = 'Maki-Respaldo-Seguro-2026!'
  const components = {
    sqlite: Buffer.from('SQLite synthetic fixture'),
    dexie: Buffer.from('Dexie synthetic fixture with accounting tables'),
    rrhh: Buffer.from(JSON.stringify([{ fileName: 'contrato.pdf', buffer: 'JVBERi0=' }])),
    rrhhOffice: Buffer.from(JSON.stringify([{ employeeId: 4, fileName: 'interno.pdf', category: 'contratos', mimeType: 'application/pdf', buffer: 'JVBERi0=' }])),
    fiscal: Buffer.from(JSON.stringify([{ id: 'ecuador-2026-pdf', pais: 'ecuador', anio: 2026, kind: 'pdf', fileName: 'calendario.pdf', buffer: 'JVBERi0=' }]))
  }

  function sealManifest(overrides: Record<string, unknown> = {}, includeRrhh = true): Buffer {
    const sqlite = components.sqlite
    const dexie = components.dexie
    const rrhh = components.rrhh
    const digest = (value: Buffer) => createHash('sha256').update(value).digest('hex')
    const componentManifest: Record<string, { size: number; sha256: string }> = {
      sqlite: { size: sqlite.length, sha256: digest(sqlite) },
      dexie: { size: dexie.length, sha256: digest(dexie) },
    }
    if (includeRrhh) componentManifest.rrhh = { size: rrhh.length, sha256: digest(rrhh) }
    const manifest = {
      format: 'MakiPartnerBackup',
      formatVersion: 1,
      createdAt: '2026-12-16T00:00:00.000Z',
      appVersion: '1.1.0',
      dexieSchemaVersion: 18,
      components: componentManifest,
      ...overrides,
    }
    const manifestBytes = Buffer.from(JSON.stringify(manifest), 'utf8')
    const length = Buffer.alloc(4)
    length.writeUInt32BE(manifestBytes.length, 0)
    const payload = Buffer.concat([
      length, manifestBytes, sqlite, dexie,
      ...(includeRrhh ? [rrhh] : []),
    ])
    const magic = Buffer.from('MAKIBKP1', 'ascii')
    const salt = Buffer.alloc(16, 7)
    const iv = Buffer.alloc(12, 9)
    const key = scryptSync(password, salt, 32, {
      N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024,
    })
    const cipher = createCipheriv('aes-256-gcm', key, iv)
    cipher.setAAD(magic)
    const encrypted = Buffer.concat([cipher.update(payload), cipher.final()])
    return Buffer.concat([magic, salt, iv, cipher.getAuthTag(), encrypted])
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
    expect(restored.rrhhOffice.equals(components.rrhhOffice)).toBe(true)
    expect(restored.fiscal.equals(components.fiscal)).toBe(true)
    expect(restored.manifest.format).toBe('MakiPartnerBackup')
    expect(restored.manifest.dexieSchemaVersion).toBe(18)
  })

  it('usa componentes binarios sin expansión base64', () => {
    const backup = createBackupContainer(components, password)
    const restored = openBackupContainer(backup, password)
    expect(restored.sqlite).toEqual(components.sqlite)
    expect(restored.dexie).toEqual(components.dexie)
    expect(restored.rrhhOffice).toEqual(components.rrhhOffice)
    expect(restored.fiscal).toEqual(components.fiscal)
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


  it('rechaza fechas de manifiesto no canónicas o inválidas', () => {
    const backup = sealManifest({ createdAt: 'ayer' })
    expect(() => openBackupContainer(backup, password))
      .toThrow(/manifiesto de respaldo no compatible/)
  })

  it('rechaza componentes de manifiesto con forma inválida', () => {
    const backup = sealManifest({ components: [] })
    expect(() => openBackupContainer(backup, password))
      .toThrow(/manifiesto de respaldo no compatible/)
  })

  it('mantiene compatibilidad con respaldos antiguos sin componente RRHH', () => {
    const backup = sealManifest({}, false)
    const restored = openBackupContainer(backup, password)
    expect(restored.sqlite).toEqual(components.sqlite)
    expect(restored.dexie).toEqual(components.dexie)
    expect(restored.rrhh).toEqual(Buffer.from('[]', 'utf8'))
    expect(restored.fiscal).toEqual(Buffer.from('[]', 'utf8'))
  })

  it('mantiene compatibilidad con respaldos previos que incluyen RRHH pero no RRHH interno', () => {
    const backup = sealManifest({}, true)
    const restored = openBackupContainer(backup, password)
    expect(restored.rrhh).toEqual(components.rrhh)
    expect(restored.rrhhOffice).toEqual(Buffer.from('[]', 'utf8'))
    expect(restored.fiscal).toEqual(Buffer.from('[]', 'utf8'))
  })

  it('rechaza versiones de esquema inválidas', () => {
    expect(() => createBackupContainer({ ...components, dexieSchemaVersion: 0 }, password))
      .toThrow(/Versión de esquema Dexie inválida/)
  })
})
