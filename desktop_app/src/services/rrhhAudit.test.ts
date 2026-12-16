import { describe, expect, it } from 'vitest'
import { crearDetalleAuditoriaRrhh, registrarAuditoriaRrhh } from './rrhhAudit'

describe('crearDetalleAuditoriaRrhh', () => {
  it('stores only company and record identifiers', () => {
    expect(crearDetalleAuditoriaRrhh({ empresaId: 12, recordId: 45 })).toBe('{"empresaId":"12","recordId":"45"}')
  })
  it('omits an absent record identifier', () => {
    expect(crearDetalleAuditoriaRrhh({ empresaId: 'empresa-a' })).toBe('{"empresaId":"empresa-a"}')
  })
})

describe('registrarAuditoriaRrhh', () => {
  it('degrades safely when the native audit bridge is unavailable', async () => {
    await expect(registrarAuditoriaRrhh({ action: 'crear_expediente', empresaId: 1 })).resolves.toBe(false)
  })
})
