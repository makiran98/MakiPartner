import { describe, expect, it } from 'vitest'
import { obtenerNovedadesBloqueantesNomina } from './rrhhPayrollPeriod'

const periodo = { inicio: '2026-12-01', fin: '2026-12-31' }

describe('obtenerNovedadesBloqueantesNomina', () => {
  it('no bloquea marcaciones de asistencia aprobadas', () => {
    const items = [{ id: 'a1', tipo: 'asistencia' as const, estado: 'aprobado' as const, fechaInicio: '2026-12-10', fechaFin: '2026-12-10' }]
    expect(obtenerNovedadesBloqueantesNomina(items, periodo.inicio, periodo.fin)).toEqual([])
  })

  it('bloquea novedades económicas aprobadas hasta integrar sus reglas legales', () => {
    const items = [
      { id: 'a', tipo: 'ausencia' as const, estado: 'aprobado' as const, fechaInicio: '2026-12-10', fechaFin: '2026-12-10' },
      { id: 'p', tipo: 'permiso' as const, estado: 'aprobado' as const, fechaInicio: '2026-12-11', fechaFin: '2026-12-11' },
      { id: 'h', tipo: 'horas_extra' as const, estado: 'aprobado' as const, fechaInicio: '2026-12-12', fechaFin: '2026-12-12' },
      { id: 'v', tipo: 'vacacion' as const, estado: 'aprobado' as const, fechaInicio: '2026-12-13', fechaFin: '2026-12-14' },
    ]
    expect(obtenerNovedadesBloqueantesNomina(items, periodo.inicio, periodo.fin)).toHaveLength(4)
  })

  it('bloquea solicitudes pendientes y omite rechazadas', () => {
    const items = [
      { id: 'p', tipo: 'asistencia' as const, estado: 'pendiente' as const, fechaInicio: '2026-12-10', fechaFin: '2026-12-10' },
      { id: 'r', tipo: 'ausencia' as const, estado: 'rechazado' as const, fechaInicio: '2026-12-11', fechaFin: '2026-12-11' },
    ]
    expect(obtenerNovedadesBloqueantesNomina(items, periodo.inicio, periodo.fin).map(x => x.id)).toEqual(['p'])
  })

  it('incluye novedades que cruzan el límite del período y excluye las externas', () => {
    const items = [
      { id: 'before', tipo: 'permiso' as const, estado: 'aprobado' as const, fechaInicio: '2026-11-30', fechaFin: '2026-12-01' },
      { id: 'after', tipo: 'ausencia' as const, estado: 'aprobado' as const, fechaInicio: '2027-01-01', fechaFin: '2027-01-02' },
    ]
    expect(obtenerNovedadesBloqueantesNomina(items, periodo.inicio, periodo.fin).map(x => x.id)).toEqual(['before'])
  })

  it('rechaza períodos inválidos', () => {
    expect(() => obtenerNovedadesBloqueantesNomina([], '2026-13-01', periodo.fin)).toThrow()
    expect(() => obtenerNovedadesBloqueantesNomina([], '2026-02-30', periodo.fin)).toThrow()
    expect(() => obtenerNovedadesBloqueantesNomina([], periodo.fin, periodo.inicio)).toThrow()
  })
})
