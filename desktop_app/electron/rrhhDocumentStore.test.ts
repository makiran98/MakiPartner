import { afterEach, describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const require = createRequire(import.meta.url)
const { createRrhhDocumentStore } = require('./rrhhDocumentStore.cjs')

describe('almacenamiento privado cifrado de documentos RRHH', () => {
  let directory
  let store
  let available = true
  const keyring = new Map()
  const safeStorage = {
    isEncryptionAvailable: () => available,
    encryptString: value => {
      const token = Buffer.from('safe:' + value, 'utf8')
      keyring.set(token.toString('base64'), value)
      return token
    },
    decryptString: value => {
      const token = Buffer.from(value).toString('base64')
      const result = keyring.get(token)
      if (!result) throw new Error('KEY_UNAVAILABLE')
      return result
    }
  }

  afterEach(() => {
    if (directory) fs.rmSync(directory, { recursive: true, force: true })
    keyring.clear()
    available = true
  })

  function createStore() {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'makipartner-private-rrhh-'))
    store = createRrhhDocumentStore({ app: { getPath: () => directory }, safeStorage })
    return store
  }

  const pdf = () => Buffer.from('%PDF-1.7 documento de prueba')

  it('rechaza sobres de cifrado RRHH manipulados o truncados', () => {
    const storage = createStore()
    const employeeId = '123e4567-e89b-42d3-a456-426614174000'
    const metadata = storage.save({
      companyId: 'company_1', employeeId,
      fileName: 'contrato.pdf', category: 'contratos', mimeType: 'application/pdf', buffer: pdf()
    })
    const file = path.join(directory, 'private', 'rrhh-documents', 'RRHH',
      'empresa-company_1', 'empleado-' + employeeId, metadata.id + '.rrhhd')
    const envelope = JSON.parse(fs.readFileSync(file, 'utf8'))
    envelope.iv = Buffer.from('short').toString('base64')
    fs.writeFileSync(file, JSON.stringify(envelope))
    expect(() => storage.read(metadata.id)).toThrowError(expect.objectContaining({ message: 'RRHH_DOCUMENT_INTEGRITY_ERROR' }))
  })

  it('cifra en reposo y permite listar, leer y eliminar por UUID', () => {
    const storage = createStore()
    const metadata = storage.save({
      companyId: 'company_1', employeeId: '123e4567-e89b-42d3-a456-426614174000',
      fileName: 'contrato.pdf', category: 'contratos', mimeType: 'application/pdf', buffer: pdf()
    })
    const records = storage.list({ companyId: 'company_1', employeeId: metadata.employeeId })
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({ id: metadata.id, fileName: 'contrato.pdf', size: pdf().length })
    const diskFile = path.join(directory, 'private', 'rrhh-documents', 'RRHH',
      'empresa-company_1', 'empleado-' + metadata.employeeId, metadata.id + '.rrhhd')
    const raw = fs.readFileSync(diskFile, 'utf8')
    expect(raw).not.toContain('%PDF-1.7')
    expect(storage.read(metadata.id).buffer).toEqual(pdf())
    expect(storage.remove(metadata.id)).toBe(true)
    expect(storage.list({ companyId: 'company_1', employeeId: metadata.employeeId })).toHaveLength(0)
  })

  it('exporta todos los documentos privados descifrados para incluirlos en un contenedor cifrado', () => {
    const storage = createStore()
    const metadata = storage.save({
      companyId: 'company_1', employeeId: '123e4567-e89b-42d3-a456-426614174000',
      fileName: 'contrato.pdf', category: 'contratos', mimeType: 'application/pdf', buffer: pdf()
    })
    expect(storage.exportAll()).toEqual([expect.objectContaining({
      companyId: 'company_1', employeeId: metadata.employeeId,
      fileName: 'contrato.pdf', buffer: pdf().toString('base64')
    })])
  })

  it('exporta una lista vacía sin depender del llavero del sistema', () => {
    const storage = createStore()
    available = false
    expect(storage.exportAll()).toEqual([])
  })

  it('restaura documentos exportados en almacenamiento privado cifrado', () => {
    const source = createStore()
    source.save({
      companyId: 'company_1', employeeId: '123e4567-e89b-42d3-a456-426614174000',
      fileName: 'contrato.pdf', category: 'contratos', mimeType: 'application/pdf', buffer: pdf()
    })
    const exported = source.exportAll()
    const restoredDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'makipartner-rrhh-restore-'))
    const restored = createRrhhDocumentStore({ app: { getPath: () => restoredDirectory }, safeStorage })
    try {
      const imported = restored.importAll(exported)
      expect(imported).toHaveLength(1)
      expect(restored.list({ companyId: 'company_1', employeeId: '123e4567-e89b-42d3-a456-426614174000' })).toHaveLength(1)
      expect(restored.read(imported[0].id).buffer).toEqual(pdf())
    } finally {
      fs.rmSync(restoredDirectory, { recursive: true, force: true })
    }
  })

  it('valida todos los documentos antes de importar y rechaza base64 no canónico', () => {
    const storage = createStore()
    expect(() => storage.importAll([
      {
        companyId: 'company_1', employeeId: '123e4567-e89b-42d3-a456-426614174000',
        fileName: 'contrato.pdf', category: 'contratos', mimeType: 'application/pdf',
        buffer: pdf().toString('base64')
      },
      {
        companyId: '../escape', employeeId: '123e4567-e89b-42d3-a456-426614174000',
        fileName: 'contrato.pdf', category: 'contratos', mimeType: 'application/pdf',
        buffer: pdf().toString('base64') + '!'
      }
    ])).toThrow()
    expect(storage.exportAll()).toHaveLength(0)
  })

  it('rechaza documentos cuyo contenido no coincide con el formato', () => {
    const storage = createStore()
    expect(() => storage.save({
      companyId: 'company_1', employeeId: '123e4567-e89b-42d3-a456-426614174000',
      fileName: 'contrato.pdf', category: 'contratos', mimeType: 'application/pdf',
      buffer: Buffer.from('no es pdf')
    })).toThrow()
  })

  it('bloquea el almacenamiento cuando el cifrado del sistema no está disponible', () => {
    const storage = createStore()
    available = false
    expect(() => storage.save({
      companyId: 'company_1', employeeId: '123e4567-e89b-42d3-a456-426614174000',
      fileName: 'contrato.pdf', category: 'contratos', mimeType: 'application/pdf', buffer: pdf()
    })).toThrowError(expect.objectContaining({ code: 'RRHH_ENCRYPTION_UNAVAILABLE' }))
  })

  it('rechaza identificadores de empresa inseguros y traversal', () => {
    const storage = createStore()
    expect(() => storage.save({
      companyId: '../escape', employeeId: '123e4567-e89b-42d3-a456-426614174000',
      fileName: 'contrato.pdf', category: 'contratos', mimeType: 'application/pdf', buffer: pdf()
    })).toThrow()
  })

  it('reemplaza el conjunto completo sin conservar documentos antiguos ni duplicarlos', () => {
    const storage = createStore()
    const employeeId = '123e4567-e89b-42d3-a456-426614174000'
    storage.save({
      companyId: 'company_old', employeeId,
      fileName: 'anterior.pdf', category: 'contratos', mimeType: 'application/pdf', buffer: pdf()
    })
    const replacement = [{
      companyId: 'company_new', employeeId,
      fileName: 'nuevo.pdf', category: 'contratos', mimeType: 'application/pdf',
      buffer: pdf().toString('base64')
    }]

    const result = storage.replaceAll(replacement)

    expect(result).toEqual({ ok: true, documentCount: 1 })
    expect(storage.exportAll()).toEqual(replacement)
    expect(storage.list({ companyId: 'company_old', employeeId })).toHaveLength(0)
    expect(storage.list({ companyId: 'company_new', employeeId })).toHaveLength(1)
  })

  it('no toca el almacén activo si el conjunto de reemplazo es inválido', () => {
    const storage = createStore()
    const employeeId = '123e4567-e89b-42d3-a456-426614174000'
    storage.save({
      companyId: 'company_keep', employeeId,
      fileName: 'conservar.pdf', category: 'contratos', mimeType: 'application/pdf', buffer: pdf()
    })
    const before = storage.exportAll()

    expect(() => storage.replaceAll([{
      companyId: '../escape', employeeId,
      fileName: 'invalido.pdf', category: 'contratos', mimeType: 'application/pdf',
      buffer: pdf().toString('base64')
    }])).toThrow()

    expect(storage.exportAll()).toEqual(before)
  })
})
