import { describe, expect, it } from 'vitest'
import { calcularAportesIess, obtenerEmpleadosDeEmpresa, parsearSalarioNomina } from './nominaEmployeeRules'

describe('nominaEmployeeRules', () => {
  it('filtra empleados por empresa sin mezclar nóminas', () => {
    const empleados = [
      { nombre: 'Ana', empresaId: '10', estado: 'Activo', salario: '800' },
      { nombre: 'Luis', empresaId: '20', estado: 'Activo', salario: '900' },
      { nombre: 'Marta', empresaId: '10', estado: 'Inactivo', salario: '700' },
    ]
    expect(obtenerEmpleadosDeEmpresa(empleados, 10).map(e => e.nombre)).toEqual(['Ana'])
    expect(obtenerEmpleadosDeEmpresa(empleados, '20').map(e => e.nombre)).toEqual(['Luis'])
  })

  it('bloquea nómina si hay empleados activos remunerados sin empresa', () => {
    expect(() => obtenerEmpleadosDeEmpresa([
      { nombre: 'Ana', empresaId: '10', estado: 'Activo', salario: '800' },
      { nombre: 'Sin asignar', estado: 'Activo', salario: '500' },
    ], 10)).toThrow(/sin empresa asignada/i)
  })

  it('excluye postulantes e inactivos del período', () => {
    const result = obtenerEmpleadosDeEmpresa([
      { nombre: 'Activo', empresaId: '10', estado: 'Activo', salario: '800' },
      { nombre: 'Postulante', empresaId: '10', estado: 'Postulante', salario: '900' },
      { nombre: 'Inactivo', empresaId: '10', estado: 'Inactivo', salario: '1000' },
    ], 10)
    expect(result.map(e => e.nombre)).toEqual(['Activo'])
  })

  it('bloquea nómina si un empleado activo de la empresa no tiene salario', () => {
    expect(() => obtenerEmpleadosDeEmpresa([
      { nombre: 'Activo', empresaId: '10', estado: 'Activo', salario: '800' },
      { nombre: 'Sin salario', empresaId: '10', estado: 'Activo', salario: 'Por definir' },
    ], 10)).toThrow(/sin salario válido/i)
  })

  it('lee sueldos con símbolos de moneda y separadores locales', () => {
    expect(parsearSalarioNomina('$1.250,50')).toBe(1250.5)
    expect(parsearSalarioNomina('COP$ 1,250.50')).toBe(1250.5)
    expect(parsearSalarioNomina('S/ 2.500')).toBe(2500)
    expect(parsearSalarioNomina('800')).toBe(800)
    expect(parsearSalarioNomina('Por definir')).toBe(0)
    expect(() => parsearSalarioNomina('-800')).toThrow(/salario/i)
    expect(() => parsearSalarioNomina('800abc')).toThrow(/formato numérico/i)
  })
})

describe('calcularAportesIess', () => {
  it('usa los porcentajes del IESS para relación de dependencia privada', () => {
    expect(calcularAportesIess(1000)).toEqual({ personal: 94.5, patronal: 111.5 })
    expect(calcularAportesIess(482)).toEqual({ personal: 45.55, patronal: 53.74 })
  })

  it('rechaza una remuneración negativa o no numérica', () => {
    expect(() => calcularAportesIess(-1)).toThrow(/remuneración/i)
    expect(() => calcularAportesIess(Number.NaN)).toThrow(/remuneración/i)
  })
})
