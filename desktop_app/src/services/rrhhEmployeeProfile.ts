export interface PerfilLaboralValidable {
  fechaIngreso?: string
  fechaSalida?: string
  horasSemanales?: number
}

function parseFechaEstricta(value: string): Date | null {
  if (value.length !== 10 || value[4] !== '-' || value[7] !== '-') return null
  const [year, month, day] = value.split('-').map(Number)
  if (![year, month, day].every(Number.isInteger)) return null
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null
}

export function validarPerfilLaboralBasico(perfil: PerfilLaboralValidable): void {
  const ingreso = perfil.fechaIngreso ? parseFechaEstricta(perfil.fechaIngreso) : null
  const salida = perfil.fechaSalida ? parseFechaEstricta(perfil.fechaSalida) : null
  if (perfil.fechaIngreso && !ingreso) throw new Error('La fecha de ingreso no es válida.')
  if (perfil.fechaSalida && !salida) throw new Error('La fecha de salida no es válida.')
  if (ingreso && salida && salida < ingreso) throw new Error('La fecha de salida no puede ser anterior a la fecha de ingreso.')
  if (perfil.horasSemanales !== undefined && (!Number.isFinite(perfil.horasSemanales) || perfil.horasSemanales < 1 || perfil.horasSemanales > 168)) {
    throw new Error('Las horas semanales deben estar entre 1 y 168.')
  }
}
