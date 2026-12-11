import { describe, expect, it } from 'vitest'
import { crearDetalleAuditoriaRrhh } from './rrhhAudit'

describe('crearDetalleAuditoriaRrhh', () => {
  it('stores only company and record identifiers', () => {
    expect(crearDetalleAuditoriaRrhh({ empresaId: 12, recordId: 45 })).toBe('{"empresaId":"12","recordId":"45"}')
  })
  it('omits an absent record identifier', () => {
    expect(crearDetalleAuditoriaRrhh({ empresaId: 'empresa-a' })).toBe('{"empresaId":"empresa-a"}')
  })
})
