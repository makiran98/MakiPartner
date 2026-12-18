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
  }

  function assertEmployeeRead(store, row, access) {
    if (access.identity && !belongs(store, row, access.identity)) {
      throw new Error('RRHH_EMPLOYEE_SCOPE_DENIED')
    }
  }

  return { resolve, belongs, filterRows, assertEmployeeWrite, assertEmployeeRead }
}

module.exports = { createRrhhCompanyRecordAccess, RRHH_COMPANY_STORES }
