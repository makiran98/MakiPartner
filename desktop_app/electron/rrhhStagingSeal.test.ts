import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { createBackupContainer, openBackupContainer } from './backupContainer.cjs'\nimport { prepareRestoreStaging, verifyRestoreStaging } from './restoreStaging.cjs'
import { prepareRestoreStaging, verifyRestoreStaging } from './restoreStaging.cjs'

const require = createRequire(import.meta.url)
const { sealStagedRrhh, validateSealedStagedRrhh } = require('./rrhhStagingSeal.cjs')
const password = 'Maki-Restore-Test-2026!'
const keyring = new Map<string, string>()
const safeStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (value: string) => {
    const token = Buffer.from('safe:' + value)
    keyring.set(token.toString('base64'), value)
    return token
  },
  decryptString: (value: Buffer) => {
    const result = keyring.get(Buffer.from(value).toString('base64'))
    if (!result) throw new Error('KEY_UNAVAILABLE')
    return result
  }
}

describe('sellado del componente RRHH en staging', () => {
  let root: string | undefined
  let stagingPath: string | undefined

  afterEach(() => {
    if (root) fs.rmSync(root, { recursive: true, force: true })
    root = undefined
    stagingPath = undefined
    keyring.clear()
  })

  it('sustituye el payload temporal en claro por snapshot cifrado verificable', () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-rrhh-seal-'))
    const secret = '%PDF-1.7 synthetic confidential contract'
    const documents = [{
      companyId: 'empresa-1',
      employeeId: 'empleado-7',
      fileName: 'contrato.pdf',
      category: 'contratos',
      mimeType: 'application/pdf',
      buffer: Buffer.from(secret).toString('base64')
    }]
    const backup = createBackupContainer({
      sqlite: Buffer.from('sqlite fixture'),
      dexie: Buffer.from('dexie fixture'),
      rrhh: Buffer.from(JSON.stringify(documents))
    }, password)
    const prepared = prepareRestoreStaging(openBackupContainer(backup, password), root)
    stagingPath = prepared.stagingPath

    const sealed = sealStagedRrhh(stagingPath, safeStorage)
    const stagedPayload = fs.readFileSync(path.join(stagingPath, 'rrhh.stage'), 'utf8')
    expect(stagedPayload).not.toContain(secret)
    expect(JSON.parse(stagedPayload).format).toBe('MakiPartnerEncryptedRrhhStage')
    expect(validateSealedStagedRrhh(stagingPath, safeStorage)).toMatchObject({
      ok: true, documentCount: 1, encrypted: true
    })
    expect(verifyRestoreStaging(stagingPath).manifest.components.rrhh.sha256).toBeTruthy()
    expect(sealed.snapshot.documentCount).toBe(1)

    const encryptedRoot = path.join(stagingPath, 'rrhh-encrypted-snapshot', 'private', 'rrhh-documents')
    const encryptedFiles: string[] = []
    const walk = (directory: string) => {
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const candidate = path.join(directory, entry.name)
        if (entry.isDirectory()) walk(candidate)
        else encryptedFiles.push(candidate)
      }
    }
    walk(encryptedRoot)
    expect(encryptedFiles.some(file => file.endsWith('.rrhhd'))).toBe(true)
    expect(encryptedFiles.every(file => !fs.readFileSync(file).includes(Buffer.from(secret)))).toBe(true)
  })


  it('prepara staging sellado automáticamente cuando recibe safeStorage', () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-rrhh-auto-seal-'))
    const documents = [{
      companyId: 'empresa-1', employeeId: 'empleado-7', fileName: 'contrato.pdf',
      category: 'contratos', mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7 integrated fixture').toString('base64')
    }]
    const backup = createBackupContainer({
      sqlite: Buffer.from('sqlite fixture'), dexie: Buffer.from('dexie fixture'),
      rrhh: Buffer.from(JSON.stringify(documents))
    }, password)
    const prepared = prepareRestoreStaging(openBackupContainer(backup, password), root, { safeStorage })
    stagingPath = prepared.stagingPath
    const staged = verifyRestoreStaging(stagingPath)
    expect(JSON.parse(staged.components.rrhh.toString('utf8')).format).toBe('MakiPartnerEncryptedRrhhStage')
    expect(validateSealedStagedRrhh(stagingPath, safeStorage)).toMatchObject({ ok: true, documentCount: 1, encrypted: true })
  })

  it('falla de forma cerrada si no puede cifrar el snapshot', () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-rrhh-seal-'))
    const documents = [{
      companyId: 'empresa-1', employeeId: 'empleado-7', fileName: 'contrato.pdf',
      category: 'contratos', mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7 fixture').toString('base64')
    }]
    const backup = createBackupContainer({
      sqlite: Buffer.from('sqlite fixture'), dexie: Buffer.from('dexie fixture'),
      rrhh: Buffer.from(JSON.stringify(documents))
    }, password)
    const prepared = prepareRestoreStaging(openBackupContainer(backup, password), root)
    stagingPath = prepared.stagingPath
    const unavailable = { ...safeStorage, isEncryptionAvailable: () => false }
    expect(() => sealStagedRrhh(stagingPath!, unavailable)).toThrow(/cifrado seguro/)
    const preserved = JSON.parse(fs.readFileSync(path.join(stagingPath!, 'rrhh.stage'), 'utf8'))\n    expect(Buffer.from(preserved[0].buffer, 'base64').toString('utf8')).toContain('%PDF-1.7')
  })
})
