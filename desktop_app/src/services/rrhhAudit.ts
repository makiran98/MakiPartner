export interface RrhhAuditInput {
  actorId?: string | number | null
  actorName?: string
  action: string
  empresaId: string | number | null
  recordId?: string | number | null
}

export function crearDetalleAuditoriaRrhh(input: Pick<RrhhAuditInput, 'empresaId' | 'recordId'>): string {
  return JSON.stringify({
    empresaId: String(input.empresaId ?? ''),
    ...(input.recordId === undefined || input.recordId === null ? {} : { recordId: String(input.recordId) })
  })
}

/** Writes only identifiers and action metadata; never stores salary, ID numbers, bank data or document contents. */
export async function registrarAuditoriaRrhh(input: RrhhAuditInput): Promise<boolean> {
  if (typeof window === 'undefined') return false
  const logAudit = (window as any).makiElectron?.db?.logAudit
  if (typeof logAudit !== 'function') return false
  try {
    await logAudit(
      String(input.actorId ?? 'local'),
      String(input.actorName || 'Usuario'),
      input.action,
      'Recursos Humanos',
      crearDetalleAuditoriaRrhh(input)
    )
    return true
  } catch (error) {
    console.warn('[RRHH] No se pudo registrar el evento de auditoría:', error)
    return false
  }
}
