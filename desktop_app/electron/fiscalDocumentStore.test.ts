import { afterEach, describe, expect, it } from 'vitest'
import crypto from 'node:crypto'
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

  it('sigue leyendo documentos cifrados con el formato anterior v1', () => {
    const store = setup()
    const bytes = Buffer.from('%PDF-1.7 legacy encrypted')
    const directory = path.join(root, 'private', 'fiscal')
    // Initialize the store key through the public API before constructing a v1 fixture.
    store.save({ id: 'ecuador-2026', pais: 'ecuador', anio: 2026,
      fileName: 'seed.pdf', buffer: Buffer.from('%PDF-1.7 seed') })
    const secret = Buffer.from(fs.readFileSync(path.join(directory, '.key'), 'utf8'), 'base64')
    const iv = crypto.randomBytes(12)
    const cipher = crypto.createCipheriv('aes-256-gcm', secret, iv)
    const encrypted = Buffer.concat([cipher.update(bytes), cipher.final()])
    fs.writeFileSync(path.join(directory, 'ecuador-2026.fiscal'), JSON.stringify({
      version: 1, id: 'ecuador-2026', pais: 'ecuador', anio: 2026, kind: null,
      fileName: 'legacy.pdf', iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'), data: encrypted.toString('base64')
    }))
    expect(store.read('ecuador-2026')).toMatchObject({ fileName: 'legacy.pdf', buffer: bytes })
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

  it('detecta alteraciones en los metadatos autenticados del documento', () => {
    const store = setup()
    store.save({ id: 'ecuador-2026', pais: 'ecuador', anio: 2026,
      fileName: 'calendario.pdf', buffer: Buffer.from('%PDF-1.7 protected') })
    const file = path.join(root, 'private', 'fiscal', 'ecuador-2026.fiscal')
    const envelope = JSON.parse(fs.readFileSync(file, 'utf8'))
    envelope.fileName = 'otro.pdf'
    fs.writeFileSync(file, JSON.stringify(envelope))
    expect(() => store.read('ecuador-2026')).toThrow('FISCAL_DOCUMENT_INTEGRITY_ERROR')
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

  it('importa y re-cifra adjuntos en el almacén local de destino', () => {
    const source = setup()
    const bytes = Buffer.from('%PDF-1.7 portable backup')
    source.save({ id: 'ecuador-2026', pais: 'ecuador', anio: 2026, kind: 'pdf', fileName: 'calendario.pdf', buffer: bytes })
    const backupPayload = source.exportAll()

    const destinationRoot = path.join(root, 'destination')
    const destination = createFiscalDocumentStore({
      app: { getPath: () => root }, safeStorage,
      rootPath: path.join(destinationRoot, 'private', 'fiscal')
    })
    expect(destination.importAll(backupPayload)).toMatchObject({ ok: true, documentCount: 1 })
    expect(destination.read('ecuador-2026-pdf')?.buffer).toEqual(bytes)
    const encrypted = fs.readFileSync(path.join(destinationRoot, 'private', 'fiscal', 'ecuador-2026-pdf.fiscal'))
    expect(encrypted.includes(bytes)).toBe(false)
  })

  it('no permite importar encima de documentos activos fuera de replaceAll', () => {
    const store = setup()
    const original = Buffer.from('active')
    store.save({ id: 'ecuador-2026', pais: 'ecuador', anio: 2026, kind: 'pdf', fileName: 'active.pdf', buffer: original })
    const incoming = [{ id: 'ecuador-2026-pdf', pais: 'ecuador', anio: 2026, kind: 'pdf',
      fileName: 'backup.pdf', buffer: Buffer.from('backup').toString('base64') }]
    expect(() => store.importAll(incoming)).toThrow('FISCAL_BACKUP_DOCUMENT_ALREADY_EXISTS')
    expect(store.read('ecuador-2026-pdf')?.buffer).toEqual(original)
  })

  it('reemplaza el conjunto completo de adjuntos y conserva los bytes', () => {
    const store = setup()
    store.save({ id: 'ecuador-2025', pais: 'ecuador', anio: 2025, fileName: 'old.csv', buffer: Buffer.from('old') })
    const incoming = [{
      id: 'ecuador-2026-source', pais: 'ecuador', anio: 2026, kind: 'source',
      fileName: 'new.csv', buffer: Buffer.from('new').toString('base64')
    }]
    expect(store.replaceAll(incoming)).toMatchObject({ ok: true, documentCount: 1 })
    expect(store.read('ecuador-2025')).toBeNull()
    expect(store.read('ecuador-2026-source')?.buffer).toEqual(Buffer.from('new'))
  })

  it('rechaza una restauración inválida sin tocar los adjuntos activos', () => {
    const store = setup()
    const original = Buffer.from('original')
    store.save({ id: 'ecuador-2026', pais: 'ecuador', anio: 2026, fileName: 'active.csv', buffer: original })
    expect(() => store.replaceAll([{ id: 'invalid', pais: 'ecuador', anio: 2026,
      fileName: 'bad.exe', kind: null, buffer: Buffer.from('bad').toString('base64') }])).toThrow()
    expect(store.read('ecuador-2026')?.buffer).toEqual(original)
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
