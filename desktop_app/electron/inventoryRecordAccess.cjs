const INVENTORY_STORES = new Set([
  'inventarioProductos',
  'inventarioBodegas',
  'inventarioMovimientos',
  'inventarioExistencias',
  'inventarioOperaciones',
  'inventarioLotes',
  'inventarioConfigContable',
  'inventarioFacturasOCR',
  'inventarioCliente'
])

function createInventoryRecordAccess({ requireLocalRole, requireEmpresaAccess }) {
  function assertAccess(event, store, companyId) {
    if (!INVENTORY_STORES.has(store)) throw new Error('SQLITE_INVENTORY_STORE_NOT_ALLOWED')
    const session = requireLocalRole(event, ['jefe'])
    requireEmpresaAccess(event, companyId)
    return { session, identity: null }
  }

  function assertBatchAccess(event, operations, companyId) {
    const session = requireLocalRole(event, ['jefe'])
    requireEmpresaAccess(event, companyId)
    if (!Array.isArray(operations) || operations.length === 0 || operations.length > 5000) {
      throw new Error('SQLITE_RECORD_BATCH_INVALID')
    }
    for (const operation of operations) {
      if (!operation || !INVENTORY_STORES.has(operation.store)) {
        throw new Error('SQLITE_INVENTORY_STORE_NOT_ALLOWED')
      }
    }
    return session
  }

  return {
    isInventoryStore: store => INVENTORY_STORES.has(store),
    assertAccess,
    assertBatchAccess
  }
}

module.exports = { createInventoryRecordAccess, INVENTORY_STORES }
