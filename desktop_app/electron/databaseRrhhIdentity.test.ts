import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const require = createRequire(import.meta.url)
const database = require('./database.cjs')

describe('database RRHH canonical identity', () => {
  let userDataPath: string
  let adminId: string

  beforeEach(() => {
    userDataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'makipartner-rrhh-identity-'))
    const initialized = database.initDatabase({ getPath: () => userDataPath }, 'RRHH-Test-Password-2026')
    expect(initialized.ok).toBe(true)
    const admin = database.registerInitialHost({
      nombre: 'Administración',
      email: 'admin@example.com',
      password: 'SecurePass123',
      codigoDespacho: 'RRHH-TEST'
    })
    adminId = admin.id
    database.addEmpresa({ id: 'company-a', nombre: 'Empresa A', ruc: '1790000000001' })
    database.addEmpresa({ id: 'company-b', nombre: 'Empresa B', ruc: '1790000000002' })
    database.addUser({ id: 'employee-a', nombre: 'Empleado A', email: 'employee-a@example.com', role: 'empleado_full' })
    database.addUser({ id: 'employee-b', nombre: 'Empleado B', email: 'employee-b@example.com', role: 'empleado_full' })
  })

  afterEach(() => {
    try { database.__dbInstance?.close() } catch {}
    try { fs.rmSync(userDataPath, { recursive: true, force: true }) } catch {}
  })

  it('crea una identidad canónica solo para cuenta activa y empresa persistida', () => {
    const identity = database.assignRrhhIdentity({
      userId: 'employee-a',
      companyId: 'company-a',
      displayName: 'Empleado A',
      legacyEmployeeId: '42'
    }, adminId)

    expect(identity.employee_id).toMatch(/^[0-9a-f-]{36}$/i)
    expect(identity.company_id).toBe('company-a')
    expect(identity.user_id).toBe('employee-a')
    expect(database.getMyRrhhIdentity('employee-a').employee_id).toBe(identity.employee_id)
  })

  it('solo ofrece cuentas activas de empleado sin vínculo laboral activo', () => {
    database.assignRrhhIdentity({
      userId: 'employee-a', companyId: 'company-a', displayName: 'Empleado A'
    }, adminId)
    const eligible = database.getEligibleRrhhUsers()
    expect(eligible.map((user: { id: string }) => user.id)).toEqual(['employee-b'])
    expect(eligible.every((user: { role: string; activo: number }) => user.role === 'empleado_full' && user.activo === 1)).toBe(true)
  })

  it('rechaza cuentas no empleadas, cuentas inexistentes y empresas inexistentes', () => {
    expect(() => database.assignRrhhIdentity({
      userId: adminId, companyId: 'company-a', displayName: 'Administración'
    }, adminId)).toThrow('RRHH_USER_NOT_ELIGIBLE')
    expect(() => database.assignRrhhIdentity({
      userId: 'missing-user', companyId: 'company-a', displayName: 'Empleado'
    }, adminId)).toThrow('RRHH_USER_NOT_ELIGIBLE')
    expect(() => database.assignRrhhIdentity({
      userId: 'employee-a', companyId: 'missing-company', displayName: 'Empleado'
    }, adminId)).toThrow('RRHH_COMPANY_NOT_FOUND')
  })

  it('impide vincular una cuenta a dos empresas y duplicar la referencia heredada', () => {
    database.assignRrhhIdentity({
      userId: 'employee-a', companyId: 'company-a', displayName: 'Empleado A', legacyEmployeeId: '42'
    }, adminId)
    expect(() => database.assignRrhhIdentity({
      userId: 'employee-a', companyId: 'company-b', displayName: 'Empleado A'
    }, adminId)).toThrow('RRHH_USER_ALREADY_ASSIGNED')
    expect(() => database.assignRrhhIdentity({
      userId: 'employee-b', companyId: 'company-a', displayName: 'Empleado B', legacyEmployeeId: '42'
    }, adminId)).toThrow('RRHH_LEGACY_EMPLOYEE_ALREADY_LINKED')
  })

  it('revoca el acceso conservando la ficha y permite reactivar el mismo vínculo', () => {
    const first = database.assignRrhhIdentity({
      userId: 'employee-a', companyId: 'company-a', displayName: 'Empleado A', legacyEmployeeId: '42'
    }, adminId)
    expect(database.revokeRrhhIdentity(first.employee_id)).toBe(true)
    expect(database.getMyRrhhIdentity('employee-a')).toBeNull()

    const restored = database.assignRrhhIdentity({
      userId: 'employee-b', companyId: 'company-a', displayName: 'Empleado A', legacyEmployeeId: '42'
    }, adminId)
    expect(restored.employee_id).toBe(first.employee_id)
    expect(restored.user_id).toBe('employee-b')
    expect(restored.status).toBe('active')
  })

  it('rechaza referencias heredadas con separadores de ruta o NUL', () => {
    expect(() => database.assignRrhhIdentity({
      userId: 'employee-a', companyId: 'company-a', displayName: 'Empleado A', legacyEmployeeId: '../42'
    }, adminId)).toThrow('INVALID_RRHH_IDENTITY')
    expect(() => database.assignRrhhIdentity({
      userId: 'employee-a', companyId: 'company-a', displayName: 'Empleado A', legacyEmployeeId: '42\\0'
    }, adminId)).toThrow('INVALID_RRHH_IDENTITY')
  })
})
