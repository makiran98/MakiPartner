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
  it('expira sesiones abandonadas y bloquea también la comprobación de rol', () => {
    let clock = 1_000
    const sessions = createSessionRegistry({ ttlMs: 500, now: () => clock })
    sessions.establish(7, { id: 'employee-7', role: 'empleado_full' })
    expect(sessions.get(7)?.userId).toBe('employee-7')
    clock = 1_500
    expect(sessions.get(7)).toBeNull()
    expect(sessions.requireRole(7, ['empleado_full'])).toBeNull()
    expect(sessions.revoke(7)).toBe(false)
  })

  it('renueva el plazo solo cuando se establece una nueva autenticación', () => {
    let clock = 10
    const sessions = createSessionRegistry({ ttlMs: 100, now: () => clock })
    sessions.establish(8, { id: 'user-8', role: 'jefe' })
    clock = 90
    expect(sessions.get(8)?.userId).toBe('user-8')
    clock = 110
    expect(sessions.get(8)).toBeNull()
  })

})
