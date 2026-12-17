import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '../db/database'
import { crearPersonalInterno, registrarVacacionPersonal, registrarReferenciaPersonal, registrarAsistenciaPersonal } from './rrhhInternalRepository'

describe('rrhhInternalRepository', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
  })

  afterEach(() => {
    db.close()
  })

  it('guarda personal interno sin asociarlo a una empresa cliente y normaliza el correo', async () => {
    const id = await crearPersonalInterno({
      nombre: 'Ana Contabilidad', rol: 'Asistente', departamento: 'Contable',
      salario: '650', estado: 'Activo', avatar: 'AC', email: 'ANA@EXAMPLE.COM'
    })
    const saved = await db.personalInterno.get(id)
    expect(saved?.nombre).toBe('Ana Contabilidad')
    expect(saved?.email).toBe('ana@example.com')
    expect(saved).not.toHaveProperty('empresaId')
  })

  it('rechaza correos mal formados', async () => {
    await expect(crearPersonalInterno({
      nombre: 'Ana Contabilidad', rol: 'Asistente', departamento: 'Contable',
      salario: '650', estado: 'Activo', avatar: 'AC', email: 'correo-invalido'
    })).rejects.toThrow(/correo.*no es válido/i)
  })

  it('rechaza una ficha interna que intenta introducir empresaId', async () => {
    await expect(crearPersonalInterno({
      nombre: 'Empleado Cliente', rol: 'Auxiliar', departamento: 'General',
      salario: '500', estado: 'Activo', avatar: 'EC',
      empresaId: 'empresa-cliente'
    } as any)).rejects.toThrow(/no deben asociarse a empresas clientes/i)
  })

  it('vincula vacaciones y referencias a una ficha interna existente', async () => {
    const employeeId = await crearPersonalInterno({
      nombre: 'Luis Despacho', rol: 'Auxiliar', departamento: 'Archivo',
      salario: '500', estado: 'Activo', avatar: 'LD'
    })
    const vacationId = await registrarVacacionPersonal({
      empleadoId: employeeId, empleado: '', fechas: '2026-12-21 a 2026-12-22', dias: 2, estado: 'pendiente'
    })
    const referenceId = await registrarReferenciaPersonal({
      empleadoId: employeeId, empleado: '', doc: 'Contrato', estado: 'Faltante', fecha: '-'
    })
    expect((await db.vacacionesPersonal.get(vacationId))?.empleado).toBe('Luis Despacho')
    expect((await db.referenciasPersonal.get(referenceId))?.empleadoId).toBe(employeeId)
  })

  it('rechaza fechas imposibles en novedades de asistencia', async () => {
    const employeeId = await crearPersonalInterno({
      nombre: 'Luis Despacho', rol: 'Auxiliar', departamento: 'Archivo',
      salario: '500', estado: 'Activo', avatar: 'LD'
    })
    await expect(registrarAsistenciaPersonal({
      empleadoId: employeeId, tipo: 'ausencia', fechaInicio: '2026-02-30', fechaFin: '2026-03-01',
      horas: 0, motivo: 'Prueba'
    })).rejects.toThrow(/fecha de inicio no existe/i)
  })

  it('no deja datos personales y laborales como índices en claro', () => {
    expect(db.personalInterno.schema.indexes).toHaveLength(0)
    expect(db.vacacionesPersonal.schema.indexes).toHaveLength(0)
    expect(db.referenciasPersonal.schema.indexes).toHaveLength(0)
    expect(db.asistenciaPersonal.schema.indexes).toHaveLength(0)
  })
})
