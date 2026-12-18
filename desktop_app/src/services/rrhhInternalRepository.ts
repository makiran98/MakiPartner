import { db, type PersonalInternoEntity, type VacacionPersonalEntity, type ReferenciaPersonalEntity, type AsistenciaPersonalEntity } from '../db/database'
import { exigirPersonalInterno, validarRegistroPersonalInterno } from './rrhhInternalScope'
import { validarPerfilLaboralBasico } from './rrhhEmployeeProfile'
import {
  isElectronRrhhInternalSqlite, listarRrhhInterno, obtenerRrhhInterno,
  agregarRrhhInterno, guardarRrhhInterno, actualizarRrhhInterno
} from './rrhhInternalData'

function validarFechaIso(value: string, campo: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`La fecha de ${campo} no es válida.`)
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new Error(`La fecha de ${campo} no existe en el calendario.`)
  }
}

function validarEmpleado(input: PersonalInternoEntity): PersonalInternoEntity {
  validarRegistroPersonalInterno(input as unknown as Record<string, unknown>)
  validarPerfilLaboralBasico({
    fechaIngreso: input.fechaIngreso || undefined,
    fechaSalida: input.fechaSalida || undefined,
    horasSemanales: input.horasSemanales
  })
  const nombre = String(input.nombre || '').trim()
  if (nombre.length < 2 || nombre.length > 120) throw new Error('El nombre debe tener entre 2 y 120 caracteres.')
  const email = String(input.email || '').trim()
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('El correo del personal interno no es válido.')
  return { ...input, nombre, email: email || undefined }
}

export async function listarPersonalInterno(allowMigration = true): Promise<PersonalInternoEntity[]> {
  if (isElectronRrhhInternalSqlite()) return listarRrhhInterno<PersonalInternoEntity & Record<string, any>>('personalInterno', allowMigration)
  return db.personalInterno.toArray()
}
export async function listarVacacionesPersonal(allowMigration = true): Promise<VacacionPersonalEntity[]> {
  if (isElectronRrhhInternalSqlite()) return listarRrhhInterno<VacacionPersonalEntity & Record<string, any>>('vacacionesPersonal', allowMigration)
  return db.vacacionesPersonal.toArray()
}
export async function listarReferenciasPersonal(allowMigration = true): Promise<ReferenciaPersonalEntity[]> {
  if (isElectronRrhhInternalSqlite()) return listarRrhhInterno<ReferenciaPersonalEntity & Record<string, any>>('referenciasPersonal', allowMigration)
  return db.referenciasPersonal.toArray()
}
export async function listarAsistenciaPersonal(allowMigration = true): Promise<AsistenciaPersonalEntity[]> {
  if (isElectronRrhhInternalSqlite()) return listarRrhhInterno<AsistenciaPersonalEntity & Record<string, any>>('asistenciaPersonal', allowMigration)
  return db.asistenciaPersonal.toArray()
}

export async function crearPersonalInterno(input: PersonalInternoEntity, allowMigration = true): Promise<number> {
  const employee = validarEmpleado(input)
  if (isElectronRrhhInternalSqlite()) {
    const current = await listarPersonalInterno(allowMigration)
    if (employee.email && current.some(row => row.email?.toLowerCase() === employee.email!.toLowerCase())) throw new Error('Ya existe personal interno con ese correo.')
    return Number(await agregarRrhhInterno('personalInterno', { ...employee, email: employee.email?.toLowerCase() }, allowMigration))
  }
  return db.transaction('rw', db.personalInterno, async () => {
    if (employee.email) {
      const duplicate = (await db.personalInterno.toArray()).find(row => row.email?.toLowerCase() === employee.email!.toLowerCase())
      if (duplicate) throw new Error('Ya existe personal interno con ese correo.')
    }
    return db.personalInterno.add({ ...employee, email: employee.email?.toLowerCase() })
  })
}

export async function actualizarPersonalInterno(id: number, input: PersonalInternoEntity, allowMigration = true): Promise<void> {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Identificador de personal inválido.')
  const employee = validarEmpleado(input)
  if (isElectronRrhhInternalSqlite()) {
    const current = await obtenerRrhhInterno<PersonalInternoEntity & Record<string, any>>('personalInterno', id, allowMigration)
    if (!current) throw new Error('El integrante de personal interno ya no existe.')
    const all = await listarPersonalInterno(allowMigration)
    if (employee.email && all.some(row => row.id !== id && row.email?.toLowerCase() === employee.email!.toLowerCase())) throw new Error('Ya existe personal interno con ese correo.')
    await guardarRrhhInterno('personalInterno', { ...employee, id, estado: current.estado, email: employee.email?.toLowerCase() }, allowMigration)
    return
  }
  await db.transaction('rw', db.personalInterno, async () => {
    const current = await db.personalInterno.get(id)
    if (!current) throw new Error('El integrante de personal interno ya no existe.')
    if (employee.email) {
      const duplicate = (await db.personalInterno.toArray()).find(row => row.email?.toLowerCase() === employee.email!.toLowerCase())
      if (duplicate && duplicate.id !== id) throw new Error('Ya existe personal interno con ese correo.')
    }
    await db.personalInterno.put({ ...employee, id, estado: current.estado, email: employee.email?.toLowerCase() })
  })
}

export async function cambiarEstadoPersonalInterno(id: number, estado: string, allowMigration = true): Promise<void> {
  if (!['Activo', 'Inactivo'].includes(estado)) throw new Error('Estado de personal interno no válido.')
  if (isElectronRrhhInternalSqlite()) { await actualizarRrhhInterno('personalInterno', id, { estado }, allowMigration); return }
  await db.transaction('rw', db.personalInterno, async () => {
    const current = await db.personalInterno.get(id)
    if (!current) throw new Error('El integrante de personal interno ya no existe.')
    await db.personalInterno.update(id, { estado })
  })
}

export async function registrarVacacionPersonal(input: Omit<VacacionPersonalEntity, 'id'>, allowMigration = true): Promise<number> {
  validarRegistroPersonalInterno(input as unknown as Record<string, unknown>)
  if (isElectronRrhhInternalSqlite()) {
    const employee = exigirPersonalInterno(await listarPersonalInterno(allowMigration), input.empleadoId)
    if (employee.estado !== 'Activo') throw new Error('No se pueden registrar vacaciones para personal inactivo.')
    const dias = Number(input.dias)
    if (!Number.isSafeInteger(dias) || dias < 1 || dias > 365) throw new Error('Los días de vacaciones deben ser un entero entre 1 y 365.')
    if (!String(input.fechas || '').trim()) throw new Error('Indica las fechas de vacaciones.')
    return Number(await agregarRrhhInterno('vacacionesPersonal', { ...input, empleadoId: employee.id, empleado: employee.nombre, dias, estado: 'pendiente' }, allowMigration))
  }
  return db.transaction('rw', db.personalInterno, db.vacacionesPersonal, async () => {
    const employee = exigirPersonalInterno(await db.personalInterno.toArray(), input.empleadoId)
    if (employee.estado !== 'Activo') throw new Error('No se pueden registrar vacaciones para personal inactivo.')
    const dias = Number(input.dias)
    if (!Number.isSafeInteger(dias) || dias < 1 || dias > 365) throw new Error('Los días de vacaciones deben ser un entero entre 1 y 365.')
    if (!String(input.fechas || '').trim()) throw new Error('Indica las fechas de vacaciones.')
    return db.vacacionesPersonal.add({ ...input, empleadoId: employee.id, empleado: employee.nombre, dias, estado: 'pendiente' })
  })
}

export async function registrarReferenciaPersonal(input: Omit<ReferenciaPersonalEntity, 'id'>, allowMigration = true): Promise<number> {
  validarRegistroPersonalInterno(input as unknown as Record<string, unknown>)
  if (isElectronRrhhInternalSqlite()) {
    const employee = exigirPersonalInterno(await listarPersonalInterno(allowMigration), input.empleadoId)
    if (employee.estado !== 'Activo') throw new Error('No se pueden registrar novedades documentales para personal inactivo.')
    const doc = String(input.doc || '').trim()
    if (!doc || doc.length > 120) throw new Error('Indica un tipo de documento válido.')
    return Number(await agregarRrhhInterno('referenciasPersonal', { ...input, empleadoId: employee.id, empleado: employee.nombre, doc }, allowMigration))
  }
  return db.transaction('rw', db.personalInterno, db.referenciasPersonal, async () => {
    const employee = exigirPersonalInterno(await db.personalInterno.toArray(), input.empleadoId)
    if (employee.estado !== 'Activo') throw new Error('No se pueden registrar novedades documentales para personal inactivo.')
    const doc = String(input.doc || '').trim()
    if (!doc || doc.length > 120) throw new Error('Indica un tipo de documento válido.')
    return db.referenciasPersonal.add({ ...input, empleadoId: employee.id, empleado: employee.nombre, doc })
  })
}

export async function registrarAsistenciaPersonal(input: Omit<AsistenciaPersonalEntity, 'id' | 'creadoEn' | 'actualizadoEn' | 'estado'> & { estado?: AsistenciaPersonalEntity['estado'] }, allowMigration = true): Promise<string> {
  validarRegistroPersonalInterno(input as unknown as Record<string, unknown>)
  if (isElectronRrhhInternalSqlite()) {
    const employee = exigirPersonalInterno(await listarPersonalInterno(allowMigration), input.empleadoId)
    if (employee.estado !== 'Activo') throw new Error('No se pueden registrar novedades para personal inactivo.')
    validarFechaIso(input.fechaInicio, 'inicio')
    validarFechaIso(input.fechaFin || input.fechaInicio, 'fin')
    if (input.fechaFin && input.fechaFin < input.fechaInicio) throw new Error('La fecha final no puede ser anterior a la inicial.')
    if (!Number.isFinite(input.horas) || input.horas < 0 || input.horas > 24) throw new Error('Las horas deben estar entre 0 y 24.')
    if (String(input.motivo || '').length > 500) throw new Error('El motivo no puede superar 500 caracteres.')
    const now = new Date().toISOString()
    const record = { ...input, id: crypto.randomUUID(), empleadoId: employee.id!, estado: input.estado || 'pendiente', creadoEn: now, actualizadoEn: now } as AsistenciaPersonalEntity
    const existing = (await listarAsistenciaPersonal(allowMigration)).filter(row => row.empleadoId === employee.id)
    const absenceTypes = new Set(['ausencia', 'permiso', 'vacacion'])
    const conflict = existing.find(item => item.estado !== 'rechazado' && item.fechaInicio <= record.fechaFin && item.fechaFin >= record.fechaInicio && (item.tipo === record.tipo || (absenceTypes.has(item.tipo) && absenceTypes.has(record.tipo))))
    if (conflict) throw new Error('La novedad se solapa con un registro activo del mismo integrante.')
    await agregarRrhhInterno('asistenciaPersonal', record, allowMigration)
    return record.id!
  }
  return db.transaction('rw', db.personalInterno, db.asistenciaPersonal, async () => {
    const employee = exigirPersonalInterno(await db.personalInterno.toArray(), input.empleadoId)
    if (employee.estado !== 'Activo') throw new Error('No se pueden registrar novedades para personal inactivo.')
    validarFechaIso(input.fechaInicio, 'inicio')
    validarFechaIso(input.fechaFin || input.fechaInicio, 'fin')
    if (input.fechaFin && input.fechaFin < input.fechaInicio) throw new Error('La fecha final no puede ser anterior a la inicial.')
    if (!Number.isFinite(input.horas) || input.horas < 0 || input.horas > 24) throw new Error('Las horas deben estar entre 0 y 24.')
    if (String(input.motivo || '').length > 500) throw new Error('El motivo no puede superar 500 caracteres.')
    const ahora = new Date().toISOString()
    const record = {
      ...input,
      id: crypto.randomUUID(),
      empleadoId: employee.id!,
      estado: input.estado || 'pendiente',
      creadoEn: ahora,
      actualizadoEn: ahora
    } as AsistenciaPersonalEntity
    const existing = (await db.asistenciaPersonal.toArray()).filter(row => row.empleadoId === employee.id)
    const tiposAusencia = new Set(['ausencia', 'permiso', 'vacacion'])
    const conflict = existing.find(item => {
      if (item.estado === 'rechazado') return false
      const overlaps = item.fechaInicio <= record.fechaFin && item.fechaFin >= record.fechaInicio
      if (!overlaps) return false
      return item.tipo === record.tipo || (tiposAusencia.has(item.tipo) && tiposAusencia.has(record.tipo))
    })
    if (conflict) throw new Error('La novedad se solapa con un registro activo del mismo integrante.')
    await db.asistenciaPersonal.add(record)
    return record.id!
  })
}

export async function resolverSolicitudPersonal(tipo: 'vacacion' | 'asistencia', id: number | string, estado: 'aprobado' | 'rechazado', aprobadoPor: string, allowMigration = true): Promise<void> {
  if (!['aprobado', 'rechazado'].includes(estado)) throw new Error('Estado de aprobación no válido.')
  if (isElectronRrhhInternalSqlite()) {
    if (tipo === 'vacacion') {
      const record = await obtenerRrhhInterno<VacacionPersonalEntity & Record<string, any>>('vacacionesPersonal', Number(id), allowMigration)
      if (!record || !record.empleadoId) throw new Error('La solicitud de vacaciones no existe o no tiene empleado.')
      exigirPersonalInterno(await listarPersonalInterno(allowMigration), record.empleadoId)
      await guardarRrhhInterno('vacacionesPersonal', { ...record, estado }, allowMigration)
    } else {
      const record = await obtenerRrhhInterno<AsistenciaPersonalEntity & Record<string, any>>('asistenciaPersonal', String(id), allowMigration)
      if (!record) throw new Error('La novedad de asistencia no existe.')
      exigirPersonalInterno(await listarPersonalInterno(allowMigration), record.empleadoId)
      await guardarRrhhInterno('asistenciaPersonal', { ...record, estado, aprobadoPor, actualizadoEn: new Date().toISOString() }, allowMigration)
    }
    return
  }
  await db.transaction('rw', db.personalInterno, db.vacacionesPersonal, db.asistenciaPersonal, async () => {
    if (tipo === 'vacacion') {
      const record = await db.vacacionesPersonal.get(Number(id))
      if (!record || !record.empleadoId) throw new Error('La solicitud de vacaciones no existe o no tiene empleado.')
      exigirPersonalInterno(await db.personalInterno.toArray(), record.empleadoId)
      await db.vacacionesPersonal.update(Number(id), { estado })
    } else {
      const record = await db.asistenciaPersonal.get(String(id))
      if (!record) throw new Error('La novedad de asistencia no existe.')
      exigirPersonalInterno(await db.personalInterno.toArray(), record.empleadoId)
      await db.asistenciaPersonal.update(String(id), { estado, aprobadoPor, actualizadoEn: new Date().toISOString() })
    }
  })
}
