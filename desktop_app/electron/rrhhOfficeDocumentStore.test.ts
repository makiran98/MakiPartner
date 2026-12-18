import { afterEach, describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const require = createRequire(import.meta.url)
const { createRrhhOfficeDocumentStore } = require('./rrhhOfficeDocumentStore.cjs')

describe('documentos privados del despacho (sin empresa cliente)', () => {
  let root: string | undefined
  const keyring = new Map<string, string>()
  let encryptionAvailable = true
  const safeStorage = {
    isEncryptionAvailable: () => encryptionAvailable,
    encryptString: (value: string) => { const b = Buffer.from('safe:' + value); keyring.set(b.toString('base64'), value); return b },
    decryptString: (value: Buffer) => { const v = keyring.get(Buffer.from(value).toString('base64')); if (!v) throw Error('KEY_UNAVAILABLE'); return v }
  }
  const pdf = () => Buffer.from('%PDF-1.7 documento interno')
  const create = () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-office-docs-'))
    root = directory
    return createRrhhOfficeDocumentStore({ app: { getPath: () => directory }, safeStorage })
  }
  afterEach(() => { if (root) fs.rmSync(root, { recursive: true, force: true }); root = undefined; keyring.clear(); encryptionAvailable = true })
  it('rechaza sobres cifrados internos manipulados o truncados', () => {
    const store = create()
    const doc = store.save({ employeeId: 4, fileName: 'contrato.pdf', category: 'contratos', mimeType: 'application/pdf', buffer: pdf() })
    const file = path.join(root!, 'private', 'rrhh-office-documents', 'empleado-4', doc.id + '.rrhhd')
    const envelope = JSON.parse(fs.readFileSync(file, 'utf8'))
    envelope.tag = Buffer.from('short').toString('base64')
    fs.writeFileSync(file, JSON.stringify(envelope))
    expect(() => store.read(4, doc.id)).toThrowError(expect.objectContaining({ message: 'RRHH_INTERNAL_DOCUMENT_INTEGRITY_ERROR' }))
  })

  it('guarda cifrado bajo ámbito exclusivo del despacho y del empleado', () => {
    const store = create()
    const doc = store.save({ employeeId: 4, fileName: 'contrato.pdf', category: 'contratos', mimeType: 'application/pdf', buffer: pdf() })
    expect(doc).toMatchObject({ scope: 'despacho-interno', employeeId: 4 })
    expect(store.list(4)).toHaveLength(1)
    expect(store.read(4, doc.id).buffer).toEqual(pdf())
    expect(store.list(5)).toHaveLength(0)
    expect(() => store.read(5, doc.id)).toThrow(/SCOPE_DENIED|NOT_FOUND/)
    const file = path.join(root!, 'private', 'rrhh-office-documents', 'empleado-4', doc.id + '.rrhhd')
    expect(fs.readFileSync(file, 'utf8')).not.toContain('%PDF-1.7')
    expect(store.remove(4, doc.id)).toBe(true)
  })
  it('exporta una lista vacía sin depender del llavero del sistema', () => {
    const store = create()
    encryptionAvailable = false
    expect(store.exportAll()).toEqual([])
  })
  it('exporta los documentos internos descifrados para el contenedor integral sin incluir rutas ni claves', () => {
    const store = create()
    store.save({ employeeId: 4, fileName: 'contrato.pdf', category: 'contratos', mimeType: 'application/pdf', buffer: pdf() })
    const exported = store.exportAll()
    expect(exported).toHaveLength(1)
    expect(exported[0]).toMatchObject({
      employeeId: 4,
      fileName: 'contrato.pdf',
      category: 'contratos',
      mimeType: 'application/pdf',
      buffer: pdf().toString('base64')
    })
    expect(JSON.stringify(exported)).not.toContain('rrhh-office-documents')
    expect(JSON.stringify(exported)).not.toContain('.key')
  })
  it('rechaza IDs de empleado inválidos y archivos cuyo formato no coincide', () => {
    const store = create()
    expect(() => store.list('../cliente')).toThrow()
    expect(() => store.save({ employeeId: 4, fileName: 'contrato.pdf', category: 'contratos', mimeType: 'application/pdf', buffer: Buffer.from('no pdf') })).toThrow()
  })
  it('importa y reemplaza completamente el expediente documental interno sin duplicar', () => {
    const store = create()
    store.save({ employeeId: 4, fileName: 'anterior.pdf', category: 'contratos', mimeType: 'application/pdf', buffer: pdf() })
    const replacement = [{
      employeeId: 5, fileName: 'nuevo.pdf', category: 'certificados', mimeType: 'application/pdf',
      buffer: pdf().toString('base64')
    }]
    expect(store.replaceAll(replacement)).toEqual({ ok: true, documentCount: 1 })
    expect(store.exportAll()).toEqual(replacement)
    expect(store.list(4)).toHaveLength(0)
    expect(store.list(5)).toHaveLength(1)
  })
  it('conserva el expediente activo si el respaldo interno es inválido', () => {
    const store = create()
    store.save({ employeeId: 4, fileName: 'conservar.pdf', category: 'contratos', mimeType: 'application/pdf', buffer: pdf() })
    const before = store.exportAll()
    expect(() => store.replaceAll([{
      employeeId: 0, fileName: 'malo.pdf', category: 'contratos', mimeType: 'application/pdf',
      buffer: pdf().toString('base64')
    }])).toThrow()
    expect(store.exportAll()).toEqual(before)
  })
})
