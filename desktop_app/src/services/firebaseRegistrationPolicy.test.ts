import { describe, expect, it } from 'vitest'
import { isFirebaseSelfRegistrationAllowed } from './firebaseRegistrationPolicy'

describe('Firebase self-registration policy', () => {
  it('rejects administrative self-assignment', () => {
    expect(isFirebaseSelfRegistrationAllowed('jefe')).toBe(false)
    expect(isFirebaseSelfRegistrationAllowed('Jefe')).toBe(false)
    expect(isFirebaseSelfRegistrationAllowed(' JEFE ')).toBe(false)
  })

  it('allows a non-empty non-administrative role', () => {
    expect(isFirebaseSelfRegistrationAllowed('empleado_full')).toBe(true)
    expect(isFirebaseSelfRegistrationAllowed('')).toBe(false)
    expect(isFirebaseSelfRegistrationAllowed('   ')).toBe(false)
  })
})
