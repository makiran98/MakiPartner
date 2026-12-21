import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createBackupContainer, openBackupContainer } from './backupContainer.cjs'
import { prepareRestoreStaging, verifyRestoreStaging, validateRrhhBackupDocuments, validateRrhhOfficeBackupDocuments, validateFiscalBackupDocuments, validateStagedRrhh, validateStagedRrhhOffice, validateStagedFiscal, discardRestoreStaging } from './restoreStaging.cjs'

const password = 'Maki-Respaldo-Seguro-2026!'
const fixture = {
  sqlite: Buffer.from('sqlite staged fixture'),
  dexie: Buffer.from('dexie ciphertext staged fixture'),
  rrhh: Buffer.from('[]'),
  fiscal: Buffer.from('[]')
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
    expect(verified.components.rrhhOffice).toEqual(Buffer.from('[]'))
    expect(verified.components.fiscal).toEqual(fixture.fiscal)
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

  it('valida documentos RRHH exportados sin escribir ni tocar la clave activa', () => {
    const document = {
      companyId: 'empresa-1',
      employeeId: 'empleado-7',
      fileName: 'contrato.pdf',
      category: 'contratos',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7 synthetic fixture').toString('base64'),
    }
    expect(validateRrhhBackupDocuments([document])).toMatchObject({ ok: true, documentCount: 1 })
    expect(() => validateRrhhBackupDocuments([{ ...document, buffer: Buffer.from('not a PDF').toString('base64') }]))
      .toThrow(/no coincide con el formato declarado/)
    expect(() => validateRrhhBackupDocuments([{ ...document, companyId: '../other' }])).toThrow(/Ámbito/)
    expect(() => validateRrhhBackupDocuments([{ ...document, buffer: '%%%invalid%%%' }])).toThrow(/RRHH_BACKUP_DOCUMENT_INVALID/)
  })

  it('valida adjuntos fiscales y rechaza identidades o archivos no permitidos', () => {
    const item = { id: 'ecuador-2026-pdf', pais: 'ecuador', anio: 2026, kind: 'pdf', fileName: 'calendario.pdf', buffer: Buffer.from('%PDF-1.7').toString('base64') }
    expect(validateFiscalBackupDocuments([item])).toMatchObject({ ok: true, documentCount: 1 })
    expect(() => validateFiscalBackupDocuments([{ ...item, id: 'peru-2026-pdf' }])).toThrow(/FISCAL_BACKUP_DOCUMENT_INVALID/)
    expect(() => validateFiscalBackupDocuments([{ ...item, fileName: '../evil.pdf' }])).toThrow(/FISCAL_BACKUP_DOCUMENT_INVALID/)
  })

  it('valida documentos internos del despacho sin mezclarlos con RRHH de empresas cliente', () => {
    const document = {
      employeeId: 4, fileName: 'contrato.pdf', category: 'contratos',
      mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7 oficina').toString('base64')
    }
    expect(validateRrhhOfficeBackupDocuments([document])).toMatchObject({ ok: true, documentCount: 1 })
    expect(() => validateRrhhOfficeBackupDocuments([{ ...document, employeeId: 0 }])).toThrow(/RRHH_INTERNAL_BACKUP_DOCUMENT_INVALID/)
    expect(() => validateRrhhOfficeBackupDocuments([document, document])).toThrow(/DUPLICATE_DOCUMENT/)
  })

  it('valida el componente fiscal desde staging antes de cualquier restauración', () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-restore-test-'))
    const prepared = prepareRestoreStaging(decodedFixture(), root)
    stagingPath = prepared.stagingPath
    expect(validateStagedFiscal(stagingPath)).toMatchObject({ ok: true, documentCount: 0, totalBytes: 0 })
  })

  it('valida el componente RRHH interno desde staging antes de cualquier restauración', () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-restore-test-'))
    const prepared = prepareRestoreStaging(decodedFixture(), root)
    stagingPath = prepared.stagingPath
    expect(validateStagedRrhhOffice(stagingPath)).toMatchObject({ ok: true, documentCount: 0, totalBytes: 0 })
  })

  it('valida el componente RRHH desde staging antes de cualquier restauración', () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-restore-test-'))
    const prepared = prepareRestoreStaging(decodedFixture(), root)
    stagingPath = prepared.stagingPath
    expect(validateStagedRrhh(stagingPath)).toMatchObject({ ok: true, documentCount: 0, totalBytes: 0 })
    fs.writeFileSync(path.join(stagingPath, 'rrhh.stage'), '{invalid-json')
    expect(() => validateStagedRrhh(stagingPath!)).toThrow(/JSON válido/)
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
