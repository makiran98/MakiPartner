/**
 * Reglas de aislamiento para los registros de Recursos Humanos.
 * No asociar registros históricos por nombre: los nombres no son claves únicas.
 */
export interface RegistroRrhhConEmpresa {
  empresaId?: string | number
  empleadoId?: number
}

export interface EmpleadoRrhhIdentificable {
  id?: number
  empresaId?: string | number
}

function normalizarEmpresaId(value: string | number | undefined): string {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? String(value) : ''
  }
  return typeof value === 'string' ? value.trim() : ''
}

/** Solo devuelve datos asignados explícitamente a la empresa activa. */
export function filtrarRegistrosRrhhPorEmpresa<T extends RegistroRrhhConEmpresa>(
  registros: T[],
  empresaId: string | number | undefined
): T[] {
  const empresa = normalizarEmpresaId(empresaId)
  if (!empresa) return []
  return registros.filter(registro => normalizarEmpresaId(registro.empresaId) === empresa)
}

/** Resuelve un empleado por ID y comprueba pertenencia antes de asociar datos. */
export function exigirEmpleadoDeEmpresa<T extends EmpleadoRrhhIdentificable>(
  empleados: T[],
  empleadoId: number | undefined,
  empresaId: string | number | undefined
): T {
  const empresa = normalizarEmpresaId(empresaId)
  if (!empresa) throw new Error('Selecciona una empresa antes de registrar una novedad de Recursos Humanos.')
  if (!Number.isSafeInteger(empleadoId) || Number(empleadoId) <= 0) {
    throw new Error('Selecciona un empleado válido; no se permite asociar registros solo por nombre.')
  }
  const coincidencias = empleados.filter(item =>
    item.id === empleadoId && normalizarEmpresaId(item.empresaId) === empresa
  )
  if (coincidencias.length !== 1) {
    throw new Error(coincidencias.length > 1
      ? 'La asignación del empleado es ambigua; corrige los IDs duplicados antes de continuar.'
      : 'El empleado no pertenece a la empresa activa o ya no está disponible.')
  }
  return coincidencias[0]
}
