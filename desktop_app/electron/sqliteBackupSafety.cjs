'use strict'

/**
 * Refuse to copy the main SQLite file when its WAL has not been fully
 * checkpointed. Copying only the main file in that state can omit committed
 * transactions that still live in the -wal sidecar.
 */
function assertWalCheckpointComplete(database) {
  if (!database || typeof database.pragma !== 'function') {
    throw new TypeError('Conexión SQLite no disponible para respaldar')
  }

  const result = database.pragma('wal_checkpoint(TRUNCATE)')
  const status = Array.isArray(result) ? result[0] : result
  if (!status || !Number.isInteger(status.busy) || !Number.isInteger(status.log) || !Number.isInteger(status.checkpointed)) {
    throw new Error('SQLite devolvió un estado de checkpoint WAL no verificable; se cancela el respaldo')
  }
  if (status.busy !== 0 || status.log !== status.checkpointed) {
    const error = new Error('El checkpoint WAL no terminó; se cancela el respaldo para evitar una copia incompleta')
    error.code = 'SQLITE_BACKUP_WAL_INCOMPLETE'
    error.checkpoint = status
    throw error
  }
  return status
}

module.exports = { assertWalCheckpointComplete }
