export interface EmpleadoNominaBase {
  id?: string | number
  nombre: string
  rol?: string
  departamento?: string
  empresaId?: string
  estado?: string
  salario?: string
}

/** Convierte importes escritos en UI con símbolos o formatos locales a USD. */
export function parsearSalarioNomina(valor: string | undefined): number {
  let texto = String(valor || '').trim().replace(/[^0-9,.-]/g, '')
  if (!texto) return 0

  const coma = texto.lastIndexOf(',')
  const punto = texto.lastIndexOf('.')
  if (coma >= 0 && punto >= 0) {
    texto = coma > punto
      ? texto.replace(/\./g, '').replace(',', '.')
      : texto.replace(/,/g, '')
  } else if (coma >= 0) {
    const decimales = texto.length - coma - 1
    texto = decimales > 0 && decimales <= 2
      ? texto.replace(/\./g, '').replace(',', '.')
      : texto.replace(/,/g, '')
  } else if (punto >= 0) {
    const decimales = texto.length - punto - 1
    if ((texto.match(/\./g) || []).length > 1 || decimales === 3) {
      texto = texto.replace(/\./g, '')
    }
  }

  const salario = Number(texto)
  return Number.isFinite(salario) && salario >= 0 ? Math.round(salario * 100) / 100 : 0
}

/**
 * Selecciona empleados de una empresa sin mezclar datos globales.
 * Si existen empleados activos con remuneración pero sin empresa asignada,
 * bloquea la nómina: no se puede saber a qué compañía imputarlos.
 */
export function obtenerEmpleadosDeEmpresa<T extends EmpleadoNominaBase>(
  empleados: T[],
  empresaId: string | number
): T[] {
  const eid = String(empresaId || '').trim()
  if (!eid) throw new Error('Selecciona una empresa antes de calcular la nómina.')

  const activosConSalario = empleados.filter(empleado =>
    (empleado.estado === 'Activo' || !empleado.estado) &&
    parsearSalarioNomina(empleado.salario) > 0
  )
  const sinEmpresa = activosConSalario.filter(empleado => !String(empleado.empresaId || '').trim())
  if (sinEmpresa.length > 0) {
    throw new Error(
      `Hay ${sinEmpresa.length} empleado(s) activo(s) con salario y sin empresa asignada. Abre Recursos Humanos, edita cada ficha y selecciona la empresa antes de calcular o contabilizar la nómina.`
    )
  }

  return activosConSalario.filter(empleado => String(empleado.empresaId) === eid)
}

export interface AportesIess {
  personal: number
  patronal: number
}

/** Porcentajes IESS para trabajador privado bajo relación de dependencia. */
export function calcularAportesIess(remuneracion: number): AportesIess {
  const base = Number(remuneracion)
  if (!Number.isFinite(base) || base < 0) {
    throw new Error('La remuneración para calcular IESS debe ser un valor no negativo.')
  }
  return {
    personal: Math.round(base * 0.0945 * 100) / 100,
    patronal: Math.round(base * 0.1115 * 100) / 100,
  }
}
