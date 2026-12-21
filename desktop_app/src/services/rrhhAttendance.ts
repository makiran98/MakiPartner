export type TipoNovedadRrhh = 'asistencia' | 'ausencia' | 'permiso' | 'horas_extra' | 'vacacion'
export type EstadoNovedadRrhh = 'pendiente' | 'aprobado' | 'rechazado'

export interface NovedadRrhhInput {
  empresaId: string
  empleadoId: number
  tipo: TipoNovedadRrhh
  fechaInicio: string
  fechaFin: string
  horas: number
  motivo: string
}

export interface NovedadRrhh extends NovedadRrhhInput {
  id?: string
  estado: EstadoNovedadRrhh
  aprobadoPor?: string
  creadoEn: string
  actualizadoEn: string
}

function parseFechaLocal(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null
}

/** Validación estructural; no determina recargos ni derechos legales. */
export function validarNovedadRrhh(input: NovedadRrhhInput): NovedadRrhhInput {
  const empresaId = String(input.empresaId || '').trim()
  if (!empresaId) throw new Error('La novedad debe pertenecer a una empresa.')
  if (!Number.isSafeInteger(input.empleadoId) || input.empleadoId <= 0) throw new Error('Selecciona un empleado válido.')
  const inicio = parseFechaLocal(input.fechaInicio)
  const fin = parseFechaLocal(input.fechaFin)
  if (!inicio || !fin || fin < inicio) throw new Error('El rango de fechas no es válido.')
  if (!['asistencia', 'ausencia', 'permiso', 'horas_extra', 'vacacion'].includes(input.tipo)) throw new Error('El tipo de novedad no es válido.')
  if (!Number.isFinite(input.horas) || input.horas < 0 || input.horas > 24) throw new Error('Las horas deben estar entre 0 y 24.')
  const motivo = String(input.motivo || '').trim()
  if (motivo.length < 3 || motivo.length > 500) throw new Error('Describe el motivo (3 a 500 caracteres).')
  return { ...input, empresaId, motivo }
}

export function resumirNovedadesAprobadas<T extends Pick<NovedadRrhh, 'empleadoId' | 'tipo' | 'horas' | 'estado'>>(
  novedades: T[],
  empleadoId: number
): { horasExtra: number; ausencias: number; permisos: number; vacaciones: number } {
  const aprobadas = novedades.filter(item => item.empleadoId === empleadoId && item.estado === 'aprobado')
  return aprobadas.reduce((acc, item) => {
    if (item.tipo === 'horas_extra') acc.horasExtra += item.horas
    if (item.tipo === 'ausencia') acc.ausencias += 1
    if (item.tipo === 'permiso') acc.permisos += item.horas
    if (item.tipo === 'vacacion') acc.vacaciones += 1
    return acc
  }, { horasExtra: 0, ausencias: 0, permisos: 0, vacaciones: 0 })
}


/** Evita duplicar marcaciones y solapar ausencias, permisos o vacaciones activas. */
export function validarSinSolapamientoNovedad<T extends Pick<NovedadRrhh, 'empleadoId' | 'tipo' | 'fechaInicio' | 'fechaFin' | 'estado'>>(
  nueva: NovedadRrhhInput,
  existentes: T[]
): void {
  const tiposAusencia = new Set<TipoNovedadRrhh>(['ausencia', 'permiso', 'vacacion'])
  const conflicto = existentes.find(item => {
    if (item.empleadoId !== nueva.empleadoId || item.estado === 'rechazado') return false
    const solapa = item.fechaInicio <= nueva.fechaFin && item.fechaFin >= nueva.fechaInicio
    if (!solapa) return false
    return item.tipo === nueva.tipo || (tiposAusencia.has(item.tipo) && tiposAusencia.has(nueva.tipo))
  })
  if (conflicto) throw new Error('La novedad se solapa con un registro activo del mismo empleado. Revisa el calendario antes de guardarla.')
}
