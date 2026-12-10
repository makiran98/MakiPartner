import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const {
  hashSecret,
  isPasswordHash,
  verifySecret,
  verifyCredential,
  verifyEmployeePin,
  authenticateUserRecord,
  stripCredentials,
} = require('./authSecurity.cjs')

describe('seguridad de credenciales locales', () => {
  it('genera hashes PBKDF2 con sal y no conserva el texto original', () => {
    const hash = hashSecret('clave-segura')
    expect(isPasswordHash(hash)).toBe(true)
    expect(hash).not.toContain('clave-segura')
    expect(verifySecret('clave-segura', hash)).toBe(true)
    expect(verifySecret('otra-clave', hash)).toBe(false)
  })

  it('permite verificar credenciales legacy y exige migrarlas tras login válido', () => {
    expect(verifyCredential('legacy123', 'legacy123')).toEqual({ ok: true, needsRehash: true })
    expect(verifyCredential('incorrecta', 'legacy123')).toEqual({ ok: false, needsRehash: false })
    const migrated = hashSecret('legacy123')
    expect(verifyCredential('legacy123', migrated)).toEqual({ ok: true, needsRehash: false })
  })

  it('rechaza PIN ausente y cuentas de empleado sin PIN configurado', () => {
    expect(verifyEmployeePin('', '1234').reason).toBe('PIN_REQUIRED')
    expect(verifyEmployeePin('1234', '').reason).toBe('PIN_NOT_CONFIGURED')
    expect(verifyEmployeePin('1234', null).ok).toBe(false)
  })

  it('acepta únicamente el PIN correcto', () => {
    const pinHash = hashSecret('1234')
    expect(verifyEmployeePin('1234', pinHash).ok).toBe(true)
    expect(verifyEmployeePin('9999', pinHash).ok).toBe(false)
  })

  it('autentica jefe y empleado, rechaza roles cruzados y cuentas inactivas', () => {
    const host = { id: 'h1', role: 'jefe', activo: 1, password: 'legacy-pass' }
    const employee = { id: 'e1', role: 'empleado_full', activo: 1, pin: hashSecret('2468') }

    const hostResult = authenticateUserRecord(host, 'legacy-pass', 'host')
    expect(hostResult.ok).toBe(true)
    expect(hostResult.credentialField).toBe('password')
    expect(hostResult.replacement).not.toBe('legacy-pass')
    expect(hostResult.user).not.toHaveProperty('password')
    expect(authenticateUserRecord(host, 'legacy-pass', 'employee').ok).toBe(false)
    expect(authenticateUserRecord(employee, '2468', 'employee').ok).toBe(true)
    expect(authenticateUserRecord(employee, '2468', 'host').ok).toBe(false)
    expect(authenticateUserRecord({ ...employee, activo: 0 }, '2468', 'employee').ok).toBe(false)
  })

  it('no permite empleado sin PIN configurado aunque el PIN introducido esté vacío', () => {
    const employee = { id: 'e2', role: 'empleado_full', activo: 1, pin: null }
    expect(authenticateUserRecord(employee, '1234', 'employee')).toEqual({
      ok: false, reason: 'PIN_NOT_CONFIGURED'
    })
  })

  it('elimina contraseña y PIN de objetos de sesión', () => {
    expect(stripCredentials({ id: 'u1', password: 'secret', pin: '1234', nombre: 'Ana' }))
      .toEqual({ id: 'u1', nombre: 'Ana' })
  })
})
