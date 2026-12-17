export interface AuditoriaInternaInput {
  actorId?: string | number | null
  actorName?: string
  action: string
  employeeId?: string | number | null
  recordId?: string | number | null
}

/** Registra únicamente IDs y acciones; nunca salario, correo, teléfono ni contenido documental. */
export async function registrarAuditoriaInterna(input: AuditoriaInternaInput): Promise<boolean> {
  if (typeof window === 'undefined') return false
  const log = (window as any).makiElectron?.db?.logAudit
  if (typeof log !== 'function') return false
  const detail = JSON.stringify({
    scope: 'despacho-interno',
    ...(input.employeeId == null ? {} : { employeeId: String(input.employeeId) }),
    ...(input.recordId == null ? {} : { recordId: String(input.recordId) })
  })
  try {
    await log(String(input.actorId ?? 'local'), String(input.actorName || 'Usuario'),
      input.action, 'RRHH interno', detail)
    return true
  } catch (error) {
    console.warn('[RRHH interno] No se pudo registrar auditoría:', error)
    return false
  }
}
