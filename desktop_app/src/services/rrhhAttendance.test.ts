import { describe, expect, it } from 'vitest'
import { resumirNovedadesAprobadas, validarNovedadRrhh } from './rrhhAttendance'

const base = { empresaId: '12', empleadoId: 5, tipo: 'horas_extra' as const, fechaInicio: '2026-12-01', fechaFin: '2026-12-01', horas: 2, motivo: 'Cierre mensual' }

describe('rrhhAttendance', () => {
  it('valida empresa, empleado, fechas, horas y motivo', () => {
    expect(validarNovedadRrhh(base)).toMatchObject({ empresaId: '12', empleadoId: 5, horas: 2 })
    expect(() => validarNovedadRrhh({ ...base, empresaId: '' })).toThrow(/empresa/i)
    expect(() => validarNovedadRrhh({ ...base, empleadoId: 0 })).toThrow(/empleado/i)
    expect(() => validarNovedadRrhh({ ...base, fechaFin: '2026-11-30' })).toThrow(/fechas/i)
    expect(() => validarNovedadRrhh({ ...base, fechaInicio: '2026-02-30' })).toThrow(/fechas/i)
    expect(() => validarNovedadRrhh({ ...base, horas: 25 })).toThrow(/horas/i)
    expect(() => validarNovedadRrhh({ ...base, motivo: 'x' })).toThrow(/motivo/i)
  })

  it('resume solo novedades aprobadas del empleado seleccionado', () => {
    const rows = [
      { empleadoId: 5, tipo: 'horas_extra' as const, horas: 2, estado: 'aprobado' as const },
      { empleadoId: 5, tipo: 'permiso' as const, horas: 3, estado: 'aprobado' as const },
      { empleadoId: 5, tipo: 'ausencia' as const, horas: 8, estado: 'pendiente' as const },
      { empleadoId: 6, tipo: 'horas_extra' as const, horas: 4, estado: 'aprobado' as const },
    ]
    expect(resumirNovedadesAprobadas(rows, 5)).toEqual({ horasExtra: 2, ausencias: 0, permisos: 3, vacaciones: 0 })
  })
})
