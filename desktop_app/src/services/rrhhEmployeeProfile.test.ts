import { describe, expect, it } from 'vitest'
import { validarPerfilLaboralBasico } from './rrhhEmployeeProfile'

describe('validarPerfilLaboralBasico', () => {
  it('acepta perfiles con fechas y horas coherentes', () => {
    expect(() => validarPerfilLaboralBasico({ fechaIngreso: '2026-01-01', fechaSalida: '2026-12-31', horasSemanales: 40 })).not.toThrow()
  })
  it('rechaza fechas imposibles y salida anterior al ingreso', () => {
    expect(() => validarPerfilLaboralBasico({ fechaIngreso: '2026-02-30' })).toThrow(/ingreso/i)
    expect(() => validarPerfilLaboralBasico({ fechaIngreso: '2026-05-01', fechaSalida: '2026-04-30' })).toThrow(/anterior/i)
  })
  it('rechaza jornadas horarias fuera de rango', () => {
    expect(() => validarPerfilLaboralBasico({ horasSemanales: 0 })).toThrow(/horas/i)
    expect(() => validarPerfilLaboralBasico({ horasSemanales: 169 })).toThrow(/horas/i)
  })
})
