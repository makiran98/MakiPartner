import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { createFiscalDocumentStore } = require('./fiscalDocumentStore.cjs')

describe('fiscalDocumentStore', () => {
  let root: string
  const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, 'utf8'),
    decryptString: (value: Buffer) => value.toString('utf8')
  }

  afterEach(() => {
    if (root) fs.rmSync(root, { recursive: true, force: true })
  })

  function setup() {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-fiscal-'))
    return createFiscalDocumentStore({
      app: { getPath: () => root },
      safeStorage,
      rootPath: path.join(root, 'private', 'fiscal')
    })
  }

  it('cifra, guarda y recupera el archivo original sin alterar sus bytes', () => {
    const store = setup()
    const bytes = Buffer.from('%PDF-1.7 test document')
    const saved = store.save({
      id: 'ecuador-2026', pais: 'ecuador', anio: 2026,
      fileName: 'calendario.pdf', buffer: bytes
    })
    expect(saved).toMatchObject({ id: 'ecuador-2026', fileName: 'calendario.pdf', size: bytes.length })
    expect(store.read('ecuador-2026')?.buffer).toEqual(bytes)
    const raw = fs.readFileSync(path.join(root, 'private', 'fiscal', 'ecuador-2026.fiscal'))
    expect(raw.includes(bytes)).toBe(false)
  })

  it('mantiene PDF y archivo fuente cifrados por separado para el mismo ejercicio', () => {
    const store = setup()
    const pdf = Buffer.from('%PDF-1.7 original')
    const source = Buffer.from('codigo,fecha\\n001,2026-01-01')
    store.save({ id: 'ecuador-2026', pais: 'ecuador', anio: 2026, kind: 'pdf', fileName: 'calendario.pdf', buffer: pdf })
    store.save({ id: 'ecuador-2026', pais: 'ecuador', anio: 2026, kind: 'source', fileName: 'calendario.csv', buffer: source })
    expect(store.read('ecuador-2026-pdf')?.buffer).toEqual(pdf)
    expect(store.read('ecuador-2026-source')?.buffer).toEqual(source)
    expect(store.remove('ecuador-2026-pdf')).toBe(true)
    expect(store.read('ecuador-2026-pdf')).toBeNull()
    expect(store.read('ecuador-2026-source')?.buffer).toEqual(source)
  })

  it('rechaza categorías de adjunto no permitidas', () => {
    const store = setup()
    expect(() => store.save({
      id: 'ecuador-2026', pais: 'ecuador', anio: 2026, kind: 'other',
      fileName: 'calendario.pdf', buffer: Buffer.from('x')
    })).toThrow('FISCAL_DOCUMENT_INVALID')
  })

  it('rechaza rutas, extensiones y ámbito país/año incorrectos', () => {
    const store = setup()
    expect(() => store.save({
      id: 'ecuador-2026', pais: 'ecuador', anio: 2026,
      fileName: '../evil.pdf', buffer: Buffer.from('x')
    })).toThrow('FISCAL_DOCUMENT_INVALID')
    expect(() => store.save({
      id: 'ecuador-2026', pais: 'ecuador', anio: 2026,
      fileName: 'payload.exe', buffer: Buffer.from('x')
    })).toThrow('FISCAL_DOCUMENT_INVALID')
    expect(() => store.save({
      id: 'peru-2026', pais: 'ecuador', anio: 2026,
      fileName: 'file.pdf', buffer: Buffer.from('x')
    })).toThrow('FISCAL_DOCUMENT_SCOPE_MISMATCH')
  })

  it('exporta documentos descifrados para incluirlos dentro del contenedor cifrado', () => {
    const store = setup()
    const bytes = Buffer.from('%PDF-1.7 backup')
    store.save({ id: 'ecuador-2026', pais: 'ecuador', anio: 2026, kind: 'pdf', fileName: 'calendario.pdf', buffer: bytes })
    expect(store.exportAll()).toEqual([{
      id: 'ecuador-2026-pdf', pais: 'ecuador', anio: 2026, kind: 'pdf',
      fileName: 'calendario.pdf', buffer: bytes.toString('base64')
    }])
  })

  it('elimina solo el archivo del ejercicio solicitado', () => {
    const store = setup()
    store.save({ id: 'ecuador-2026', pais: 'ecuador', anio: 2026, fileName: 'a.csv', buffer: Buffer.from('a') })
    store.save({ id: 'ecuador-2025', pais: 'ecuador', anio: 2025, fileName: 'b.xlsx', buffer: Buffer.from('b') })
    expect(store.remove('ecuador-2026')).toBe(true)
    expect(store.read('ecuador-2026')).toBeNull()
    expect(store.read('ecuador-2025')?.buffer).toEqual(Buffer.from('b'))
  })
})
