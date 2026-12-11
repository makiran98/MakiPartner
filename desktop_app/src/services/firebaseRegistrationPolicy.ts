/**
 * El renderer solo puede registrar el rol ordinario conocido.
 * Los roles administrativos o desconocidos requieren aprovisionamiento confiable.
 */
const SELF_REGISTRATION_ROLES = new Set(['empleado_full'])

export function isFirebaseSelfRegistrationAllowed(role: string): boolean {
  if (typeof role !== 'string') return false
  return SELF_REGISTRATION_ROLES.has(role.trim().toLowerCase())
}
