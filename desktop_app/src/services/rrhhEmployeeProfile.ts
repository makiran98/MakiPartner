export interface PerfilLaboralValidable {
  fechaIngreso?: string
  fechaSalida?: string
  horasSemanales?: number
}

function parseFechaEstrica(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null
}

export function validarPerfilLaboralBasico(perfil: PerfilLaboralValidable): void {
  const ingreso = perfil.fechaIngreso ? parseFechaEstrica(perfil.fechaIngreso) : null
  const salida = perfil.fechaSalida ? parseFechaEstrica(perfil.fechaSalida) : null
  if (perfil.fechaIngreso && !ingreso) throw new Error('La fecha de ingreso no es válida.')
  if (perfil.fechaSalida && !salida) throw new Error('La fecha de salida no es válida.')
  if (ingreso && salida && salida < ingreso) throw new Error('La fecha de salida no puede ser anterior a la fecha de ingreso.')
  if (perfil.horasSemanales !== undefined && (!Number.isFinite(perfil.horasSemanales) || perfil.horasSemanales < 1 || perfil.horasSemanales > 168)) {
    throw new Error('Las horas semanales deben estar entre 1 y 168.')
  }
}
