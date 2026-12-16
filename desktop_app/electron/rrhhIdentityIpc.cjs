'use strict'

/**
 * Canales IPC de identidad laboral. La autorización se delega a la sesión
 * local del WebContents y todos los canales se restringen al frame principal.
 */
function registerRrhhIdentityIpc({ ipcMain, db, requireLocalRole, registerMainFrameHandler }) {
  if (!db || typeof requireLocalRole !== 'function' || typeof registerMainFrameHandler !== 'function') {
    throw new TypeError('Dependencias IPC RRHH inválidas')
  }

  registerMainFrameHandler(ipcMain, 'rrhh:createEmployeeIdentity', (event, input) => {
    const actor = requireLocalRole(event, ['jefe'])
    const identity = db.createRrhhEmployeeIdentity(input, actor.userId)
    db.logAudit(actor.userId, actor.name, 'crear_identidad_empleado', 'Recursos Humanos',
      JSON.stringify({ employeeId: identity.employee_id, companyId: identity.company_id }))
    return identity
  })

  registerMainFrameHandler(ipcMain, 'rrhh:assignIdentity', (event, input) => {
    const actor = requireLocalRole(event, ['jefe'])
    const identity = db.assignRrhhIdentity(input, actor.userId)
    db.logAudit(actor.userId, actor.name, 'asignar_identidad_empleado', 'Recursos Humanos',
      JSON.stringify({ employeeId: identity.employee_id, companyId: identity.company_id, userId: identity.user_id }))
    return identity
  })
  registerMainFrameHandler(ipcMain, 'rrhh:listIdentities', (event) => {
    requireLocalRole(event, ['jefe'])
    return db.getRrhhIdentities()
  })
  registerMainFrameHandler(ipcMain, 'rrhh:listEligibleUsers', (event) => {
    requireLocalRole(event, ['jefe'])
    return db.getEligibleRrhhUsers()
  })
  registerMainFrameHandler(ipcMain, 'rrhh:getMyIdentity', (event) => {
    const session = requireLocalRole(event, ['jefe', 'empleado_full'])
    if (session.role === 'jefe') return null
    return db.getMyRrhhIdentity(session.userId)
  })
  registerMainFrameHandler(ipcMain, 'rrhh:revokeIdentity', (event, employeeId) => {
    const actor = requireLocalRole(event, ['jefe'])
    const revoked = db.revokeRrhhIdentity(employeeId)
    if (revoked) db.logAudit(actor.userId, actor.name, 'revocar_identidad_empleado', 'Recursos Humanos',
      JSON.stringify({ employeeId }))
    return revoked
  })
}

module.exports = { registerRrhhIdentityIpc }
