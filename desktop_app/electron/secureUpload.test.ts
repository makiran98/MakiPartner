import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { MAX_UPLOAD_BYTES, validateUploadFileName, normalizeUploadSubPath, validateUploadBuffer, validateRrhhDocumentScope, validateRrhhDocumentMetadata, validateRrhhDocumentBuffer } = require('./secureUpload.cjs')

describe('secureUpload', () => {
  it('acepta nombres simples y conserva unicode', () => {
    expect(validateUploadFileName('Contrato laboral ñ.pdf')).toBe('Contrato laboral ñ.pdf')
  })

  it.each(['../secreto.pdf', '..\\secreto.pdf', 'C:secreto.pdf', 'CON.txt', 'archivo?.pdf', 'nombre.'])(
    'rechaza nombre peligroso %s', (name) => {
      expect(() => validateUploadFileName(name)).toThrow()
    },
  )

  it('acepta rutas relativas y rechaza traversal', () => {
    expect(normalizeUploadSubPath('RRHH/empresa-1/empleado-2')).toEqual(['RRHH', 'empresa-1', 'empleado-2'])
    expect(() => normalizeUploadSubPath('../fuera')).toThrow()
    expect(() => normalizeUploadSubPath('/raiz')).toThrow()
  })

  it('valida el buffer y limita su tamaño', () => {
    expect(validateUploadBuffer(new Uint8Array([1, 2, 3])).length).toBe(3)
    expect(() => validateUploadBuffer(new Uint8Array(0))).toThrow()
    expect(() => validateUploadBuffer(new Uint8Array(MAX_UPLOAD_BYTES + 1))).toThrow()
  })
})

describe('validateRrhhDocumentScope', () => {
  it('construye una ruta fija aislada por empresa y empleado', () => {
    expect(validateRrhhDocumentScope('empresa_01', 42)).toEqual(['RRHH', 'empresa-empresa_01', 'empleado-42'])
  })

  it.each(['../otra', '/absoluta', 'a\\b', '', 'x'.repeat(81)])(
    'rechaza identificador de empresa inseguro: %s', empresaId => {
      expect(() => validateRrhhDocumentScope(empresaId, 42)).toThrow()
    },
  )

  it('rechaza identificadores de empleado no válidos', () => {
    expect(() => validateRrhhDocumentScope('empresa_01', '../42')).toThrow()
  })
})


describe('validateRrhhDocumentMetadata', () => {
  it('acepta documentos permitidos con categoría y MIME coincidentes', () => {
    expect(validateRrhhDocumentMetadata('Contrato.pdf', 'contratos', 'application/pdf')).toEqual({
      fileName: 'Contrato.pdf',
      category: 'contratos',
      extension: '.pdf',
      mimeType: 'application/pdf',
    })
    expect(validateRrhhDocumentMetadata('cedula.jpg', 'identificacion', 'image/jpeg').extension).toBe('.jpg')
  })

  it.each([
    ['archivo.exe', 'documentos', 'application/pdf'],
    ['archivo.pdf', 'otra-categoria', 'application/pdf'],
    ['archivo.pdf', 'documentos', 'text/plain'],
    ['archivo.docx', 'contratos', 'application/pdf'],
    ['../archivo.pdf', 'documentos', 'application/pdf'],
  ])('rechaza metadatos inseguros o inconsistentes: %s', (name, category, mime) => {
    expect(() => validateRrhhDocumentMetadata(name, category, mime)).toThrow()
  })
})

describe('validateRrhhDocumentScope límites', () => {
  it.each([NaN, Infinity, -1, 1.5, ' 42', '42 '])('rechaza identificadores ambiguos: %s', id => {
    expect(() => validateRrhhDocumentScope(id, 42)).toThrow()
  })
})


describe('validateRrhhDocumentBuffer', () => {
  it('acepta firmas PDF, JPEG y PNG coincidentes', () => {
    const pdf = Buffer.from('%PDF-1.7 contenido')
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0x00])
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])
    expect(validateRrhhDocumentBuffer(pdf, { extension: '.pdf' })).toBe(pdf)
    expect(validateRrhhDocumentBuffer(jpeg, { extension: '.jpg' })).toBe(jpeg)
    expect(validateRrhhDocumentBuffer(png, { extension: '.png' })).toBe(png)
  })

  it('rechaza MIME/extensión declarados cuando la firma binaria no coincide', () => {
    expect(() => validateRrhhDocumentBuffer(Buffer.from('contenido falso'), { extension: '.pdf' })).toThrow()
    expect(() => validateRrhhDocumentBuffer(Buffer.from('%PDF-1.7'), { extension: '.png' })).toThrow()
    expect(() => validateRrhhDocumentBuffer(Buffer.from('PK\\x03\\x04'), { extension: '.docx' })).toThrow()
    expect(() => validateRrhhDocumentBuffer(Buffer.from('%PDF-1.7'), null)).toThrow()
  })
})
