import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { MAX_UPLOAD_BYTES, validateUploadFileName, normalizeUploadSubPath, validateUploadBuffer, validateRrhhDocumentScope } = require('./secureUpload.cjs')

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
