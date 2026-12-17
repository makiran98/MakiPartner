import { describe, expect, it, vi } from 'vitest'
import { registrarAuditoriaInterna } from './rrhhInternalAudit'

describe('auditoría de personal interno', () => {
  it('limita el detalle a ámbito e identificadores, sin datos personales', async () => {
    const log = vi.fn().mockResolvedValue(true)
    Object.defineProperty(window, 'makiElectron', { configurable: true, value: { db: { logAudit: log } } })
    await expect(registrarAuditoriaInterna({ actorId: 1, actorName: 'Jefatura', action: 'crear_personal', employeeId: 7 })).resolves.toBe(true)
    expect(log).toHaveBeenCalledWith('1', 'Jefatura', 'crear_personal', 'RRHH interno', '{"scope":"despacho-interno","employeeId":"7"}')
  })
  it('no falla la operación de RRHH si la auditoría no está disponible', async () => {
    Object.defineProperty(window, 'makiElectron', { configurable: true, value: {} })
    await expect(registrarAuditoriaInterna({ action: 'editar_personal' })).resolves.toBe(false)
  })
})
