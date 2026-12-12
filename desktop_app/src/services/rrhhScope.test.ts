import { describe, expect, it } from 'vitest'
import { exigirEmpleadoDeEmpresa, filtrarRegistrosRrhhPorEmpresa } from './rrhhScope'

describe('aislamiento multiempresa de RRHH', () => {
  const empleados = [
    { id: 1, empresaId: '10', nombre: 'Ana Pérez' },
    { id: 2, empresaId: '20', nombre: 'Ana Pérez' },
    { id: 3, nombre: 'Registro histórico sin empresa' },
  ]

  it('solo muestra solicitudes y documentos de la empresa activa', () => {
    const registros = [
      { id: 1, empresaId: '10', empleadoId: 1 },
      { id: 2, empresaId: '20', empleadoId: 2 },
      { id: 3, empleadoId: 3 },
    ]
    expect(filtrarRegistrosRrhhPorEmpresa(registros, 10).map(row => row.id)).toEqual([1])
    expect(filtrarRegistrosRrhhPorEmpresa(registros, '20').map(row => row.id)).toEqual([2])
    expect(filtrarRegistrosRrhhPorEmpresa(registros, undefined)).toEqual([])
  })

  it('no enlaza automáticamente históricos sin empresa aunque coincida el nombre', () => {
    const result = filtrarRegistrosRrhhPorEmpresa([
      { id: 1, empleado: 'Ana Pérez', empresaId: '10' },
      { id: 2, empleado: 'Ana Pérez' },
    ], '10')
    expect(result.map(row => row.id)).toEqual([1])
  })

  it('resuelve homónimos por ID estable y empresa, no por nombre', () => {
    expect(exigirEmpleadoDeEmpresa(empleados, 2, '20').id).toBe(2)
    expect(() => exigirEmpleadoDeEmpresa(empleados, 1, '20')).toThrow(/no pertenece/i)
    expect(() => exigirEmpleadoDeEmpresa(empleados, undefined, '10')).toThrow(/ID|empleado válido/i)
  })

  it('bloquea registros sin empresa activa o empleados sin asignación', () => {
    expect(() => exigirEmpleadoDeEmpresa(empleados, 1, undefined)).toThrow(/empresa/i)
    expect(() => exigirEmpleadoDeEmpresa(empleados, 3, '10')).toThrow(/no pertenece/i)
    expect(filtrarRegistrosRrhhPorEmpresa([{ id: 4, empresaId: Number.NaN }], 'NaN')).toEqual([])
    expect(filtrarRegistrosRrhhPorEmpresa([{ id: 5, empresaId: 0 }], '0')).toEqual([])
  })

  it('rechaza IDs de empleado duplicados dentro de la misma empresa', () => {
    const duplicados = [
      { id: 7, empresaId: '10', nombre: 'Registro A' },
      { id: 7, empresaId: '10', nombre: 'Registro B' },
    ]
    expect(() => exigirEmpleadoDeEmpresa(duplicados, 7, '10')).toThrow(/ambigua|duplicados/i)
  })
})
