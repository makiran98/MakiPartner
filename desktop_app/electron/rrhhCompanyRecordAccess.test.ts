import { describe, expect, it } from 'vitest'
import { createRrhhCompanyRecordAccess } from './rrhhCompanyRecordAccess.cjs'

describe('RRHH company record access policy', () => {
  const identity = { company_id: 'A', legacy_employee_id: '101', status: 'active' }
  const db = { getMyRrhhIdentity: () => identity, sqliteRecordGet: () => ({ id: 101, empresaId: 'A', estado: 'Activo' }), sqliteRecordList: () => [] }
  const policy = createRrhhCompanyRecordAccess({ db })
  const employeeSession = { role: 'empleado_full', userId: 'user-1' }

  it('returns only the authenticated employee and their own company records', () => {
    const access = policy.resolve(employeeSession, 'empleadosCliente', 'A')
    expect(policy.filterRows('empleadosCliente', [
      { id: 101, empresaId: 'A', nombre: 'Ana' },
      { id: 102, empresaId: 'A', nombre: 'Beto' }
    ], access)).toEqual([{ id: 101, empresaId: 'A', nombre: 'Ana' }])
    expect(policy.filterRows('vacacionesCliente', [
      { id: 1, empresaId: 'A', empleadoId: 101 },
      { id: 2, empresaId: 'A', empleadoId: 102 }
    ], access)).toEqual([{ id: 1, empresaId: 'A', empleadoId: 101 }])
  })

  it('denies an identity from a different company', () => {
    expect(() => policy.resolve(employeeSession, 'empleadosCliente', 'B'))
      .toThrow('RRHH_IDENTITY_REQUIRED')
  })

  it('signals that the manager must migrate the employee row before self-service access', () => {
    const notMigrated = createRrhhCompanyRecordAccess({
      db: { getMyRrhhIdentity: () => identity, sqliteRecordGet: () => null }
    })
    expect(() => notMigrated.resolve(employeeSession, 'empleadosCliente', 'A'))
      .toThrow('RRHH_MIGRATION_REQUIRED')
  })

  it('denies access when the linked client employee record is inactive', () => {
    const inactive = createRrhhCompanyRecordAccess({
      db: { getMyRrhhIdentity: () => identity, sqliteRecordGet: () => ({ id: 101, empresaId: 'A', estado: 'Inactivo' }) }
    })
    expect(() => inactive.resolve(employeeSession, 'empleadosCliente', 'A'))
      .toThrow('RRHH_IDENTITY_REQUIRED')
  })

  it('allows only pending vacation and attendance requests for the linked employee', () => {
    const access = policy.resolve(employeeSession, 'vacacionesCliente', 'A')
    expect(() => policy.assertEmployeeWrite('vacacionesCliente', {
      empresaId: 'A', empleadoId: 101, estado: 'pendiente', dias: 5, fechas: '18/12/2026'
    }, access)).not.toThrow()
    expect(() => policy.assertEmployeeWrite('asistenciaNovedades', {
      empresaId: 'A', empleadoId: 101, estado: 'pendiente', tipo: 'permiso', fechaInicio: '2026-12-18', fechaFin: '2026-12-18', horas: 1, motivo: 'Cita'
    }, access)).not.toThrow()
    expect(() => policy.assertEmployeeWrite('vacacionesCliente', {
      empresaId: 'A', empleadoId: 102, estado: 'pendiente', dias: 5, fechas: '18/12/2026'
    }, access)).toThrow('RRHH_EMPLOYEE_SCOPE_DENIED')
    expect(() => policy.assertEmployeeWrite('vacacionesCliente', {
      empresaId: 'A', empleadoId: 101, estado: 'aprobado', dias: 5, fechas: '18/12/2026'
    }, access)).toThrow('RRHH_EMPLOYEE_SCOPE_DENIED')
    expect(() => policy.assertEmployeeWrite('referenciasCliente', {
      empresaId: 'A', empleadoId: 101, estado: 'pendiente'
    }, access)).toThrow('RRHH_EMPLOYEE_WRITE_DENIED')
  })

  it('keeps manager access to the full company partition', () => {
    const access = policy.resolve({ role: 'jefe', userId: 'boss' }, 'empleadosCliente', 'A')
    const rows = [{ id: 101 }, { id: 102 }]
    expect(policy.filterRows('empleadosCliente', rows, access)).toBe(rows)
    expect(() => policy.assertEmployeeWrite('referenciasCliente', {}, access)).not.toThrow()
  })

  it('requires an active linked employee identity', () => {
    const noIdentity = createRrhhCompanyRecordAccess({ db: { getMyRrhhIdentity: () => null } })
    expect(() => noIdentity.resolve(employeeSession, 'empleadosCliente', 'A'))
      .toThrow('RRHH_IDENTITY_REQUIRED')
  })
})
