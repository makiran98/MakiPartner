/**
 * El renderer nunca puede conceder el rol administrativo al crear una cuenta.
 * La jefatura debe asignarse mediante un flujo de aprovisionamiento confiable.
 */
export function isFirebaseSelfRegistrationAllowed(role: string): boolean {
  return typeof role === 'string' && role.trim().length > 0 && role !== 'jefe'
}
