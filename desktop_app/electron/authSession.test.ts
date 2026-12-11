import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { createSessionRegistry } = require('./authSession.cjs')

describe('authSession', () => {
  it('vincula identidad autenticada al WebContents y no acepta identidad del renderer', () => {
    const sessions = createSessionRegistry()
    const session = sessions.establish(12, { id: 'user-1', role: 'jefe', nombre: 'Jefa', email: 'jefa@example.test', password: 'secret' })
    expect(session).toEqual({ userId: 'user-1', role: 'jefe', name: 'Jefa', email: 'jefa@example.test' })
    expect(sessions.get(12)).toBe(session)
    expect(sessions.get(13)).toBeNull()
    expect(Object.isFrozen(session)).toBe(true)
  })

  it('aplica roles permitidos y revoca sesiones', () => {
    const sessions = createSessionRegistry()
    sessions.establish(2, { id: 'employee-2', role: 'empleado_full' })
    expect(sessions.requireRole(2, ['jefe'])).toBeNull()
    expect(sessions.requireRole(2, ['empleado_full'])?.userId).toBe('employee-2')
    expect(sessions.revoke(2)).toBe(true)
    expect(sessions.get(2)).toBeNull()
    expect(sessions.revoke(2)).toBe(false)
  })

  it('rechaza identidades incompletas y emisores inválidos', () => {
    const sessions = createSessionRegistry()
    expect(() => sessions.establish(0, { id: 'u', role: 'jefe' })).toThrow()
    expect(() => sessions.establish(1, { id: 'u' })).toThrow()
    expect(() => sessions.establish(1, null)).toThrow()
  })
})
