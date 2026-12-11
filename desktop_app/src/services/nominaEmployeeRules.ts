export interface EmpleadoNominaBase {
  id?: string | number
  nombre: string
  rol?: string
  departamento?: string
  empresaId?: string
  estado?: string
  salario?: string
  fechaIngreso?: string
  fechaSalida?: string
  tipoContrato?: string
  jornada?: string
  horasSemanales?: number
  afiliacionIess?: string
  regionLaboral?: string
  decimoTerceroModalidad?: string
  decimoCuartoModalidad?: string
  fondoReservaModalidad?: string
}

/** Convierte importes escritos en UI con símbolos o formatos locales a USD. */
export function parsearSalarioNomina(valor: string | undefined): number {
  const original = String(valor || '').trim()
  const normalizado = original.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  if (!original || ['por definir', 'no definido', 'sin asignar', '-'].includes(normalizado)) return 0

  let texto = original
    .replace(/USD|COP|PEN|US\$|S\//gi, '')
    .replace(/[$\s]/g, '')
  if (texto.startsWith('-')) throw new Error('El salario no puede ser negativo.')
  if (!/^[0-9.,]+$/.test(texto)) {
    throw new Error('El salario "' + original + '" no tiene un formato numérico válido.')
  }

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
  if (!Number.isFinite(salario) || salario < 0) {
    throw new Error('El salario "' + original + '" no tiene un formato numérico válido.')
  }
  return Math.round(salario * 100) / 100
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
  const empleadosEmpresa = activosConSalario.filter(empleado => String(empleado.empresaId) === eid)
  const activosDeEmpresa = empleados.filter(empleado =>
    (empleado.estado === 'Activo' || !empleado.estado) && String(empleado.empresaId || '').trim() === eid
  )
  const sinSalario = activosDeEmpresa.filter(empleado => parsearSalarioNomina(empleado.salario) <= 0)
  if (sinSalario.length > 0) {
    throw new Error(`Hay ${sinSalario.length} empleado(s) activo(s) de esta empresa sin salario válido. Completa su ficha antes de calcular la nómina.`)
  }

  const sinEmpresa = activosConSalario.filter(empleado => !String(empleado.empresaId || '').trim())
  if (sinEmpresa.length > 0) {
    throw new Error(
      `Hay ${sinEmpresa.length} empleado(s) activo(s) con salario y sin empresa asignada. Abre Recursos Humanos, edita cada ficha y selecciona la empresa antes de calcular o contabilizar la nómina.`
    )
  }

  return empleadosEmpresa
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


/**
 * La liquidación actual solo soporta trabajadores con relación de dependencia,
 * jornada completa y período mensual íntegro. Si falta un dato o se requiere
 * prorrateo/beneficio no implementado, bloquea antes de generar importes.
 */
export function validarExpedientesNominaEcuador<T extends EmpleadoNominaBase>(
  empleados: T[],
  mes: number,
  anio: number,
  salarioBasicoUnificado: number
): void {
  if (!Number.isFinite(salarioBasicoUnificado) || salarioBasicoUnificado <= 0) throw new Error('El SBU del período no está configurado.')
  const inicioPeriodo = new Date(anio, mes - 1, 1)
  const finPeriodo = new Date(anio, mes, 0)
  const faltantes: string[] = []
  for (const empleado of empleados) {
    const nombre = empleado.nombre || 'Empleado sin nombre'
    const campos: Array<[string, unknown]> = [
      ['fecha de ingreso', empleado.fechaIngreso],
      ['tipo de contrato', empleado.tipoContrato],
      ['jornada', empleado.jornada],
      ['horas semanales', empleado.horasSemanales],
      ['afiliación IESS', empleado.afiliacionIess],
      ['región laboral', empleado.regionLaboral],
      ['modalidad de décimo tercero', empleado.decimoTerceroModalidad],
      ['modalidad de décimo cuarto', empleado.decimoCuartoModalidad],
      ['modalidad de fondo de reserva', empleado.fondoReservaModalidad],
    ]
    const pendientes = campos.filter(([, value]) => value === undefined || value === null || value === '').map(([label]) => label)
    if (pendientes.length) {
      faltantes.push(nombre + ': ' + pendientes.join(', '))
      continue
    }
    if (!['indefinido', 'plazo_fijo', 'ocasional', 'jornada_parcial', 'obra'].includes(String(empleado.tipoContrato))) {
      faltantes.push(nombre + ': tipo de contrato fuera del alcance de nómina automática')
      continue
    }
    if (empleado.jornada !== 'completa' || Number(empleado.horasSemanales) !== 40) {
      faltantes.push(nombre + ': jornada parcial/por horas requiere prorrateo aún no habilitado')
      continue
    }
    if (!['sierra', 'costa', 'galapagos', 'amazonia'].includes(String(empleado.regionLaboral))) {
      faltantes.push(nombre + ': región laboral no confirmada')
      continue
    }
    if (parsearSalarioNomina(empleado.salario) < salarioBasicoUnificado) {
      faltantes.push(nombre + ': salario inferior al SBU configurado para jornada completa')
      continue
    }
    if (empleado.afiliacionIess !== 'afiliado') {
      faltantes.push(nombre + ': afiliación IESS no confirmada')
      continue
    }
    if (empleado.decimoTerceroModalidad !== 'acumulado' || empleado.decimoCuartoModalidad !== 'acumulado') {
      faltantes.push(nombre + ': décimos mensualizados requieren un motor de pago distinto')
      continue
    }
    const [iy, im, id] = String(empleado.fechaIngreso).split('-').map(Number)
    const ingreso = new Date(iy, im - 1, id)
    if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(String(empleado.fechaIngreso)) || ingreso.getFullYear() !== iy || ingreso.getMonth() !== im - 1 || ingreso.getDate() !== id || ingreso > inicioPeriodo) {
      faltantes.push(nombre + ': ingreso posterior al inicio del período requiere prorrateo')
      continue
    }
    if (empleado.fechaSalida) {
      const [sy, sm, sd] = String(empleado.fechaSalida).split('-').map(Number)
      const salida = new Date(sy, sm - 1, sd)
      if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(String(empleado.fechaSalida)) || salida.getFullYear() !== sy || salida.getMonth() !== sm - 1 || salida.getDate() !== sd || salida <= finPeriodo) {
        faltantes.push(nombre + ': salida dentro del período requiere liquidación proporcional')
        continue
      }
    }
    const aniversario = new Date(ingreso)
    aniversario.setFullYear(aniversario.getFullYear() + 1)
    if (aniversario <= finPeriodo) {
      faltantes.push(nombre + ': elegibilidad de fondo de reserva requiere cálculo aún no habilitado')
      continue
    }
    if (empleado.fondoReservaModalidad !== 'no_corresponde') {
      faltantes.push(nombre + ': fondo de reserva acumulado/mensualizado requiere cálculo aún no habilitado')
      continue
    }
  }
  if (faltantes.length) {
    throw new Error('Nómina bloqueada: completa o revisa el expediente laboral antes de calcular. ' + faltantes.join(' | '))
  }
}
