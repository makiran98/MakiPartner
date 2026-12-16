import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createBackupContainer, openBackupContainer } from './backupContainer.cjs'
import { prepareRestoreStaging, verifyRestoreStaging, discardRestoreStaging } from './restoreStaging.cjs'

const password = 'Maki-Respaldo-Seguro-2026!'
const fixture = {
  sqlite: Buffer.from('sqlite staged fixture'),
  dexie: Buffer.from('dexie ciphertext staged fixture'),
  rrhh: Buffer.from('[]')
}

describe('restoreStaging', () => {
  let root: string | undefined
  let stagingPath: string | undefined

  afterEach(() => {
    if (stagingPath && fs.existsSync(stagingPath)) {
      discardRestoreStaging(stagingPath)
    }
    if (root && fs.existsSync(root)) fs.rmSync(root, { recursive: true, force: true })
    stagingPath = undefined
    root = undefined
  })

  function decodedFixture() {
    const backup = createBackupContainer(fixture, password)
    return openBackupContainer(backup, password)
  }

  it('prepara los tres componentes autenticados en staging sin tocar bases activas', () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-restore-test-'))
    const activeSentinel = path.join(root, 'makipartner.db')
    fs.writeFileSync(activeSentinel, 'active database must remain unchanged')

    const prepared = prepareRestoreStaging(decodedFixture(), root)
    stagingPath = prepared.stagingPath
    const verified = verifyRestoreStaging(stagingPath)

    expect(verified.components.sqlite).toEqual(fixture.sqlite)
    expect(verified.components.dexie).toEqual(fixture.dexie)
    expect(verified.components.rrhh).toEqual(fixture.rrhh)
    expect(fs.readFileSync(activeSentinel, 'utf8')).toBe('active database must remain unchanged')
    expect(prepared.manifest.state).toBe('prepared')
    expect(fs.statSync(stagingPath).mode & 0o777).toBe(0o700)
  })

  it('rechaza datos que no proceden de un respaldo decodificado', () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-restore-test-'))
    expect(() => prepareRestoreStaging({ sqlite: fixture.sqlite }, root)).toThrow()
    expect(fs.readdirSync(root)).toHaveLength(0)
  })

  it('detecta alteración de un componente después de preparar staging', () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-restore-test-'))
    const prepared = prepareRestoreStaging(decodedFixture(), root)
    stagingPath = prepared.stagingPath
    const dexiePath = path.join(stagingPath, 'dexie.stage')
    const tampered = fs.readFileSync(dexiePath)
    tampered[0] ^= 0xff
    fs.writeFileSync(dexiePath, tampered)
    expect(() => verifyRestoreStaging(stagingPath!)).toThrow(/Integridad de staging dexie inválida/)
  })

  it('rechaza un directorio de staging que sea un enlace simbólico', () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-restore-test-'))
    const real = path.join(root, 'real-staging')
    fs.mkdirSync(real)
    const linked = path.join(root, '.restore-staging-link')
    fs.symlinkSync(real, linked, 'dir')
    expect(() => verifyRestoreStaging(linked)).toThrow(/Directorio de staging inválido/)
  })

  it('solo elimina carpetas con prefijo de staging de restauración', () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-restore-test-'))
    const unrelated = path.join(root, 'important-data')
    fs.mkdirSync(unrelated)
    expect(() => discardRestoreStaging(unrelated)).toThrow(/Solo se permite eliminar/)
    expect(fs.existsSync(unrelated)).toBe(true)
  })
})
