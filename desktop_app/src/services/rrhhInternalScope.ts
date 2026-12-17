/** Reglas para RRHH del despacho contable. Este dominio no recibe empresaId. */
export interface PersonalInternoIdentificable { id?: number }
export interface RegistroPersonalInterno { empleadoId?: number }

export function exigirPersonalInterno<T extends PersonalInternoIdentificable>(
  personal: T[], empleadoId: number | undefined
): T {
  if (!Number.isSafeInteger(empleadoId) || Number(empleadoId) <= 0) {
    throw new Error('Selecciona un integrante válido del personal interno.')
  }
  const coincidencias = personal.filter(item => item.id === empleadoId)
  if (coincidencias.length !== 1) {
    throw new Error(coincidencias.length > 1
      ? 'La identidad del integrante es ambigua; revisa los IDs duplicados.'
      : 'El integrante no pertenece al personal interno o ya no está disponible.')
  }
  return coincidencias[0]
}

export function filtrarRegistrosPersonalInterno<T extends RegistroPersonalInterno>(
  registros: T[], empleadoId?: number
): T[] {
  if (!Number.isSafeInteger(empleadoId) || Number(empleadoId) <= 0) return []
  return registros.filter(item => item.empleadoId === empleadoId)
}

/** Evita que el modelo nuevo vuelva a introducir el ámbito de una empresa cliente. */
export function validarRegistroPersonalInterno<T extends Record<string, unknown>>(registro: T): T {
  if (Object.prototype.hasOwnProperty.call(registro, 'empresaId')) {
    throw new Error('Los registros de RRHH interno no deben asociarse a empresas clientes.')
  }
  return registro
}
