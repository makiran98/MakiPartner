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
    if (matches.length !== 1 || !matches[0].id) throw new Error('RRHH_INTERNAL_IDENTITY_REQUIRED')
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
    if (!belongs(store, record, access) || Object.prototype.hasOwnProperty.call(record, 'empresaId') ||
        record.estado !== 'pendiente' || record.aprobadoPor) {
      throw new Error('RRHH_INTERNAL_EMPLOYEE_SCOPE_DENIED')
    }
  }

  return { resolve, belongs, filterRows, assertEmployeeWrite, RRHH_INTERNAL_STORES }
}

module.exports = { createRrhhInternalRecordAccess, RRHH_INTERNAL_STORES }
