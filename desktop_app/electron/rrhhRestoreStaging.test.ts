import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { prepareEncryptedRrhhSnapshot } = require('./rrhhRestoreStaging.cjs')

describe('snapshot RRHH cifrado en staging aislado', () => {
  let root: string | undefined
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

  afterEach(() => {
    if (root) fs.rmSync(root, { recursive: true, force: true })
    root = undefined
    keyring.clear()
  })

  it('importa, cifra y vuelve a leer documentos sin tocar el almacén activo', () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-rrhh-stage-'))
    const document = {
      companyId: 'empresa-1',
      employeeId: 'empleado-7',
      fileName: 'contrato.pdf',
      category: 'contratos',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7 snapshot fixture').toString('base64')
    }
    const result = prepareEncryptedRrhhSnapshot(root, [document], safeStorage)
    expect(result).toMatchObject({ documentCount: 1 })
    const encryptedRoot = path.join(result.snapshotRoot, 'private', 'rrhh-documents')
    const files: string[] = []
    const walk = (directory: string) => {
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const candidate = path.join(directory, entry.name)
        if (entry.isDirectory()) walk(candidate)
        else files.push(candidate)
      }
    }
    walk(encryptedRoot)
    expect(files.some(file => file.endsWith('.rrhhd'))).toBe(true)
    expect(files.every(file => !fs.readFileSync(file).includes(Buffer.from('%PDF-1.7')))).toBe(true)
    expect(fs.existsSync(path.join(result.snapshotRoot, 'private', 'rrhh-documents', '.key'))).toBe(true)
  })

  it('rechaza snapshot si safeStorage no está disponible y limpia el staging parcial', () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-rrhh-stage-'))
    const unavailable = { ...safeStorage, isEncryptionAvailable: () => false }
    const document = {
      companyId: 'empresa-1', employeeId: 'empleado-7',
      fileName: 'contrato.pdf', category: 'contratos', mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7 fixture').toString('base64')
    }
    expect(() => prepareEncryptedRrhhSnapshot(root, [document], unavailable)).toThrow(/cifrado seguro/)
    expect(fs.existsSync(path.join(root, 'rrhh-encrypted-snapshot'))).toBe(false)
  })
})
