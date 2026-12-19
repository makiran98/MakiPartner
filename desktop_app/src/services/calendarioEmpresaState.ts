/**
 * Toggle a fiscal declaration marker for one client company only.
 * Other companies' declaration state must remain untouched.
 */
export function toggleDeclaradoPorEmpresa(
  current: Record<string, boolean> | null | undefined,
  empresaId: string
): Record<string, boolean> {
  const scope = String(empresaId || '').trim()
  if (!scope) throw new Error('FISCAL_COMPANY_SCOPE_REQUIRED')

  const next = { ...(current || {}) }
  if (next[scope]) delete next[scope]
  else next[scope] = true
  return next
}
