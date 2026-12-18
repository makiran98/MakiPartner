function isValidIsoDate(value) {
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

const RRHH_COMPANY_STORES = new Set([
  'empleadosCliente', 'vacacionesCliente', 'referenciasCliente', 'asistenciaNovedades'
])

function createRrhhCompanyRecordAccess({ db }) {
  function resolve(session, store, companyId) {
    if (!RRHH_COMPANY_STORES.has(store) || session.role === 'jefe') return { session, identity: null }
    const identity = db.getMyRrhhIdentity(session.userId)
    if (!identity || identity.status !== 'active' ||
        String(identity.company_id) !== String(companyId) || !identity.legacy_employee_id) {
      throw new Error('RRHH_IDENTITY_REQUIRED')
    }
    const employee = db.sqliteRecordGet('empleadosCliente', identity.legacy_employee_id, companyId)
    if (!employee) throw new Error('RRHH_MIGRATION_REQUIRED')
    if (employee.estado !== 'Activo') throw new Error('RRHH_IDENTITY_REQUIRED')
    return { session, identity }
  }

  function belongs(store, row, identity) {
    if (!identity || !row) return !identity
    if (store === 'empleadosCliente') return String(row.id) === String(identity.legacy_employee_id)
    return String(row.empleadoId ?? '') === String(identity.legacy_employee_id)
  }

  function filterRows(store, rows, access) {
    return access.identity ? rows.filter(row => belongs(store, row, access.identity)) : rows
  }

  function assertEmployeeWrite(store, record, access) {
    if (!access.identity) return
    if (store !== 'vacacionesCliente' && store !== 'asistenciaNovedades') {
      throw new Error('RRHH_EMPLOYEE_WRITE_DENIED')
    }
    const employee = db.sqliteRecordGet('empleadosCliente', access.identity.legacy_employee_id, access.identity.company_id)
    if (!employee || employee.estado !== 'Activo' ||
        !belongs(store, record, access.identity) ||
        String(record.empresaId ?? '') !== String(access.identity.company_id) ||
        record.estado !== 'pendiente' || record.aprobadoPor) {
      throw new Error('RRHH_EMPLOYEE_SCOPE_DENIED')
    }
    if (store === 'vacacionesCliente' &&
        (!Number.isSafeInteger(Number(record.dias)) || Number(record.dias) < 1 || Number(record.dias) > 365 ||
         !String(record.fechas || '').trim())) {
      throw new Error('RRHH_EMPLOYEE_VACATION_INVALID')
    }
    if (store === 'asistenciaNovedades') {
      const validTypes = new Set(['asistencia', 'ausencia', 'permiso', 'horas_extra', 'vacacion'])
      const start = String(record.fechaInicio || '')
      const end = String(record.fechaFin || start)
      if (!validTypes.has(record.tipo) || !/^\d{4}-\d{2}-\d{2}$/.test(start) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(end) || end < start ||
          !Number.isFinite(record.horas) || record.horas < 0 || record.horas > 24 ||
          String(record.motivo || '').length > 500) {
        throw new Error('RRHH_EMPLOYEE_ATTENDANCE_INVALID')
      }
      const absenceTypes = new Set(['ausencia', 'permiso', 'vacacion'])
      const existing = db.sqliteRecordList('asistenciaNovedades', access.identity.company_id)
        .filter(item => String(item.empleadoId ?? '') === String(access.identity.legacy_employee_id) && item.estado !== 'rechazado')
      const overlap = existing.some(item => {
        const itemStart = String(item.fechaInicio || '')
        const itemEnd = String(item.fechaFin || itemStart)
        if (itemStart > end || itemEnd < start) return false
        return item.tipo === record.tipo || (absenceTypes.has(item.tipo) && absenceTypes.has(record.tipo))
      })
      if (overlap) throw new Error('RRHH_EMPLOYEE_ATTENDANCE_OVERLAP')
    }
  }

  function assertEmployeeRead(store, row, access) {
    if (access.identity && !belongs(store, row, access.identity)) {
      throw new Error('RRHH_EMPLOYEE_SCOPE_DENIED')
    }
  }

  return { resolve, belongs, filterRows, assertEmployeeWrite, assertEmployeeRead }
}

module.exports = { createRrhhCompanyRecordAccess, RRHH_COMPANY_STORES }
