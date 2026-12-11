/**
 * El renderer nunca puede conceder el rol administrativo al crear una cuenta.
 * La jefatura debe asignarse mediante un flujo de aprovisionamiento confiable.
 */
export function isFirebaseSelfRegistrationAllowed(role: string): boolean {
  if (typeof role !== 'string') return false
  const normalizedRole = role.trim().toLowerCase()
  return normalizedRole.length > 0 && normalizedRole !== 'jefe'
}
