import { describe, expect, it } from 'vitest'
import { contarAsientosDashboard } from './dashboardMetrics'

describe('contarAsientosDashboard', () => {
  const asientos = [
    { empresaId: '10', estado: 'borrador' as const },
    { empresaId: '10', estado: 'asentado' as const },
    { empresaId: '10', estado: 'borrador' as const },
    { empresaId: '20', estado: 'borrador' as const },
    { empresaId: '20', estado: 'asentado' as const },
  ]

  it('cuenta solo borradores y asientos contabilizados de la empresa activa', () => {
    expect(contarAsientosDashboard(asientos, 10)).toEqual({
      borradores: 2,
      asentados: 1,
    })
    expect(contarAsientosDashboard(asientos, '20')).toEqual({
      borradores: 1,
      asentados: 1,
    })
  })

  it('no devuelve datos de otras empresas cuando la selección no existe', () => {
    expect(contarAsientosDashboard(asientos, '30')).toEqual({
      borradores: 0,
      asentados: 0,
    })
  })

  it('devuelve cero sin empresa activa', () => {
    expect(contarAsientosDashboard(asientos, null)).toEqual({
      borradores: 0,
      asentados: 0,
    })
    expect(contarAsientosDashboard(asientos, undefined)).toEqual({
      borradores: 0,
      asentados: 0,
    })
  })

  it('ignora estados que no son borrador ni asentado', () => {
    const filas = [...asientos, { empresaId: '10', estado: 'anulado' as const }]
    expect(contarAsientosDashboard(filas, '10')).toEqual({
      borradores: 2,
      asentados: 1,
    })
  })
})
