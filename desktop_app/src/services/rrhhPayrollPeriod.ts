export type TipoNovedadNomina = 'asistencia' | 'ausencia' | 'permiso' | 'horas_extra' | 'vacacion'
export type EstadoNovedadNomina = 'pendiente' | 'aprobado' | 'rechazado'

export interface NovedadNominaPeriodo {
  id?: string
  tipo: TipoNovedadNomina
  estado: EstadoNovedadNomina
  fechaInicio: string
  fechaFin: string
}

/**
 * Devuelve novedades que impiden liquidar con el motor actual.
 * Una marcación de asistencia aprobada es informativa y no altera importes.
 * Toda ausencia, permiso, hora extra o vacación exige un cálculo legal específico;
 * una solicitud pendiente también bloquea para evitar cerrar con datos sin resolver.
 */
export function obtenerNovedadesBloqueantesNomina<T extends NovedadNominaPeriodo>(
  novedades: T[],
  periodoInicio: string,
  periodoFin: string
): T[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(periodoInicio) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(periodoFin) ||
      periodoInicio > periodoFin) {
    throw new Error('El período de nómina no es válido.')
  }

  return novedades.filter(novedad => {
    if (novedad.estado === 'rechazado') return false
    if (novedad.fechaInicio > periodoFin || novedad.fechaFin < periodoInicio) return false
    return !(novedad.tipo === 'asistencia' && novedad.estado === 'aprobado')
  })
}
