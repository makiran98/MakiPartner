import { describe, expect, it } from 'vitest'
import { createRrhhInternalRecordAccess } from './rrhhInternalRecordAccess.cjs'

describe('RRHH internal record access policy', () => {
  const employees = [
    { id: 10, email: 'ana@example.com', nombre: 'Ana', estado: 'Activo' },
    { id: 11, email: 'beto@example.com', nombre: 'Beto', estado: 'Activo' }
  ]
  const db = {
    getUserById: (id: string) => ({ email: id === 'ana-user' ? 'ANA@example.com' : 'beto@example.com' }),
    sqliteRecordList: (store: string) => store === 'personalInterno' ? employees : [],
    sqliteRecordGet: (_store: string, id: string | number) => employees.find(row => String(row.id) === String(id))
  }
  const policy = createRrhhInternalRecordAccess({ db })

  it('returns only the authenticated office employee and their linked records', () => {
    const access = policy.resolve({ role: 'empleado_full', userId: 'ana-user' })
    expect(policy.filterRows('personalInterno', employees, access)).toEqual([employees[0]])
    expect(policy.filterRows('vacacionesPersonal', [
      { id: 1, empleadoId: 10 }, { id: 2, empleadoId: 11 }
    ], access)).toEqual([{ id: 1, empleadoId: 10 }])
  })

  it('requires exactly one internal employee identity', () => {
    const noMatch = createRrhhInternalRecordAccess({
      db: { getUserById: () => ({ email: 'missing@example.com' }), sqliteRecordList: () => employees }
    })
    expect(() => noMatch.resolve({ role: 'empleado_full', userId: 'missing' }))
      .toThrow('RRHH_INTERNAL_IDENTITY_REQUIRED')
  })

  it('allows only pending self-service requests for the authenticated employee', () => {
    const access = policy.resolve({ role: 'empleado_full', userId: 'ana-user' })
    expect(() => policy.assertEmployeeWrite('vacacionesPersonal', {
      empleadoId: 10, estado: 'pendiente', dias: 5, fechas: '18/12/2026'
    }, access)).not.toThrow()
    expect(() => policy.assertEmployeeWrite('asistenciaPersonal', {
      empleadoId: 10, estado: 'pendiente', tipo: 'permiso',
      fechaInicio: '2026-12-18', fechaFin: '2026-12-18', horas: 1, motivo: 'Cita médica'
    }, access)).not.toThrow()
    expect(() => policy.assertEmployeeWrite('referenciasPersonal', {
      empleadoId: 10, estado: 'Faltante', doc: 'Contrato'
    }, access)).not.toThrow()
    expect(() => policy.assertEmployeeWrite('vacacionesPersonal', {
      empleadoId: 11, estado: 'pendiente'
    }, access)).toThrow('RRHH_INTERNAL_EMPLOYEE_SCOPE_DENIED')
    expect(() => policy.assertEmployeeWrite('personalInterno', {
      id: 10, estado: 'Activo'
    }, access)).toThrow('RRHH_INTERNAL_EMPLOYEE_WRITE_DENIED')
    expect(() => policy.assertEmployeeWrite('vacacionesPersonal', {
      empleadoId: 10, estado: 'aprobado'
    }, access)).toThrow('RRHH_INTERNAL_EMPLOYEE_SCOPE_DENIED')
  })

  it('rejects overlapping attendance requests in the main-process policy', () => {
    const overlapPolicy = createRrhhInternalRecordAccess({
      db: {
        ...db,
        sqliteRecordList: (store: string) => store === 'personalInterno' ? employees : [
          { id: 'old', empleadoId: 10, tipo: 'permiso', fechaInicio: '2026-12-18', fechaFin: '2026-12-19', estado: 'pendiente' }
        ]
      }
    })
    const access = overlapPolicy.resolve({ role: 'empleado_full', userId: 'ana-user' })
    expect(() => overlapPolicy.assertEmployeeWrite('asistenciaPersonal', {
      empleadoId: 10, estado: 'pendiente', tipo: 'ausencia',
      fechaInicio: '2026-12-18', fechaFin: '2026-12-18', horas: 1, motivo: 'Cita'
    }, access)).toThrow('RRHH_INTERNAL_ATTENDANCE_OVERLAP')
  })

  it('preserves full access for the office manager', () => {
    const access = policy.resolve({ role: 'jefe', userId: 'boss' })
    expect(policy.filterRows('personalInterno', employees, access)).toBe(employees)
    expect(() => policy.assertEmployeeWrite('personalInterno', { id: 12 }, access)).not.toThrow()
  })
})
