import { describe, expect, it } from 'vitest'
import { calcularAportesIess, obtenerEmpleadosDeEmpresa, parsearSalarioNomina, validarExpedientesNominaEcuador } from './nominaEmployeeRules'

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


describe('validarExpedientesNominaEcuador', () => {
  const completo = {
    nombre: 'Ana',
    empresaId: '10',
    estado: 'Activo',
    salario: '800',
    fechaIngreso: '2026-01-01',
    tipoContrato: 'indefinido',
    jornada: 'completa',
    horasSemanales: 40,
    afiliacionIess: 'afiliado',
    regionLaboral: 'sierra',
    decimoTerceroModalidad: 'acumulado',
    decimoCuartoModalidad: 'acumulado',
    fondoReservaModalidad: 'no_corresponde',
  }

  it('acepta únicamente expedientes completos y períodos sin prorrateo pendiente', () => {
    expect(() => validarExpedientesNominaEcuador([completo], 12, 2026, 482)).not.toThrow()
  })

  it('bloquea datos laborales incompletos, contratos y jornadas no soportados', () => {
    expect(() => validarExpedientesNominaEcuador([{ ...completo, fechaIngreso: undefined }], 12, 2026, 482)).toThrow(/fecha de ingreso/i)
    expect(() => validarExpedientesNominaEcuador([{ ...completo, jornada: 'parcial' }], 12, 2026, 482)).toThrow(/prorrateo/i)
    expect(() => validarExpedientesNominaEcuador([{ ...completo, afiliacionIess: 'pendiente' }], 12, 2026, 482)).toThrow(/IESS/i)
    expect(() => validarExpedientesNominaEcuador([{ ...completo, regionLaboral: 'desconocida' }], 12, 2026, 482)).toThrow(/región/i)
    expect(() => validarExpedientesNominaEcuador([{ ...completo, horasSemanales: 200 }], 12, 2026, 482)).toThrow(/jornada/i)
    expect(() => validarExpedientesNominaEcuador([{ ...completo, fechaIngreso: '2026-02-30' }], 12, 2026, 482)).toThrow(/ingreso/i)
    expect(() => validarExpedientesNominaEcuador([{ ...completo, tipoContrato: 'servicios' }], 12, 2026, 482)).toThrow(/fuera del alcance/i)
    expect(() => validarExpedientesNominaEcuador([{ ...completo, decimoTerceroModalidad: 'mensualizado' }], 12, 2026, 482)).toThrow(/décimos mensualizados/i)
  })

  it('bloquea ingresos o salidas dentro del período que requieren prorrateo', () => {
    expect(() => validarExpedientesNominaEcuador([{ ...completo, fechaIngreso: '2026-12-10' }], 12, 2026, 482)).toThrow(/ingreso posterior/i)
    expect(() => validarExpedientesNominaEcuador([{ ...completo, fechaSalida: '2026-12-20' }], 12, 2026, 482)).toThrow(/salida dentro/i)
  })

  it('bloquea salarios por debajo del SBU y empleados elegibles para fondos de reserva', () => {
    expect(() => validarExpedientesNominaEcuador([{ ...completo, salario: '450' }], 12, 2026, 482)).toThrow(/inferior al SBU/i)
    expect(() => validarExpedientesNominaEcuador([{ ...completo, fechaIngreso: '2024-01-01' }], 12, 2026, 482)).toThrow(/fondo de reserva/i)
  })
})
