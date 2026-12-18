const RRHH_INTERNAL_STORES = new Set([
  'personalInterno', 'vacacionesPersonal', 'referenciasPersonal', 'asistenciaPersonal'
])

function createRrhhInternalRecordAccess({ db }) {
  function resolve(session) {
    if (session.role === 'jefe') return { session, employeeId: null }
    const user = db.getUserById(session.userId)
    const email = String(user?.email || '').trim().toLowerCase()
    if (!email) throw new Error('RRHH_INTERNAL_IDENTITY_REQUIRED')
    const matches = db.sqliteRecordList('personalInterno')
      .filter(row => String(row.email || '').trim().toLowerCase() === email)
    if (matches.length !== 1 || !matches[0].id || matches[0].estado !== 'Activo') throw new Error('RRHH_INTERNAL_IDENTITY_REQUIRED')
    return { session, employeeId: String(matches[0].id) }
  }

  function belongs(store, row, access) {
    if (access.employeeId == null || !row) return access.employeeId == null
    if (store === 'personalInterno') return String(row.id) === access.employeeId
    return String(row.empleadoId ?? '') === access.employeeId
  }

  function filterRows(store, rows, access) {
    return access.employeeId == null ? rows : rows.filter(row => belongs(store, row, access))
  }

  function assertEmployeeWrite(store, record, access) {
    if (access.employeeId == null) return
    if (!['vacacionesPersonal', 'referenciasPersonal', 'asistenciaPersonal'].includes(store)) {
      throw new Error('RRHH_INTERNAL_EMPLOYEE_WRITE_DENIED')
    }
    const expectedState = store === 'referenciasPersonal' ? 'Faltante' : 'pendiente'
    const employee = db.sqliteRecordGet('personalInterno', access.employeeId)
    if (!employee || employee.estado !== 'Activo' ||
        !belongs(store, record, access) || ['empresaId', 'empresa_id', 'companyId', 'company_id'].some(key => Object.prototype.hasOwnProperty.call(record, key)) ||
        record.estado !== expectedState || record.aprobadoPor) {
      throw new Error('RRHH_INTERNAL_EMPLOYEE_SCOPE_DENIED')
    }
    if (store === 'vacacionesPersonal' &&
        (!Number.isSafeInteger(Number(record.dias)) || Number(record.dias) < 1 || Number(record.dias) > 365 ||
         !String(record.fechas || '').trim())) {
      throw new Error('RRHH_INTERNAL_VACATION_INVALID')
    }
    if (store === 'referenciasPersonal' &&
        (!String(record.doc || '').trim() || String(record.doc).length > 120)) {
      throw new Error('RRHH_INTERNAL_REFERENCE_INVALID')
    }
    if (store === 'asistenciaPersonal') {
      const validTypes = new Set(['asistencia', 'ausencia', 'permiso', 'horas_extra', 'vacacion'])
      const start = String(record.fechaInicio || '')
      const end = String(record.fechaFin || start)
      if (!validTypes.has(record.tipo) || !/^\d{4}-\d{2}-\d{2}$/.test(start) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(end) || end < start ||
          !Number.isFinite(record.horas) || record.horas < 0 || record.horas > 24 ||
          String(record.motivo || '').length > 500) {
        throw new Error('RRHH_INTERNAL_ATTENDANCE_INVALID')
      }
      const existing = db.sqliteRecordList('asistenciaPersonal')
        .filter(item => String(item.empleadoId ?? '') === access.employeeId && item.estado !== 'rechazado')
      const absenceTypes = new Set(['ausencia', 'permiso', 'vacacion'])
      const overlap = existing.some(item => {
        const itemEnd = String(item.fechaFin || item.fechaInicio || '')
        const itemStart = String(item.fechaInicio || '')
        if (itemStart > end || itemEnd < start) return false
        return item.tipo === record.tipo || (absenceTypes.has(item.tipo) && absenceTypes.has(record.tipo))
      })
      if (overlap) throw new Error('RRHH_INTERNAL_ATTENDANCE_OVERLAP')
    }
  }

  return { resolve, belongs, filterRows, assertEmployeeWrite, RRHH_INTERNAL_STORES }
}

module.exports = { createRrhhInternalRecordAccess, RRHH_INTERNAL_STORES }
