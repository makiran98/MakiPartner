'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { readManifest } = require('./restoreTransaction.cjs')
const { readRestoreJournal } = require('./restoreJournal.cjs')

const MANIFEST_RE = /^\.restore-transaction-([a-f0-9-]{36})\.json$/
const JOURNAL_RE = /^\.restore-journal-([a-f0-9-]{36})\.json$/
const TERMINAL = new Set(['committed', 'rolled_back'])

/**
 * Prevents application data from being unlocked while a coordinated restore
 * has an unfinished or unreadable transaction manifest.
 *
 * This is intentionally a fail-closed guard, not an automatic recovery
 * implementation. Production adapters must be supplied to recover the
 * transaction before this guard can safely be relaxed.
 */
function assertNoPendingRestoreTransactions(userDataPath, options = {}) {
  const fsImpl = options.fs || fs
  if (typeof userDataPath !== 'string' || !path.isAbsolute(userDataPath)) {
    throw new TypeError('Directorio userData absoluto requerido')
  }
  if (!fsImpl.existsSync(userDataPath)) return true
  const stat = fsImpl.lstatSync(userDataPath)
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw new Error('Directorio de transacciones de restauración inválido')
  }
  const root = fsImpl.realpathSync(userDataPath)
  const names = fsImpl.readdirSync(root)
  const pending = []
  for (const name of names.filter(item => MANIFEST_RE.test(item))) {
    const manifest = readManifest(path.join(root, name), { fs: fsImpl })
    if (!TERMINAL.has(manifest.phase)) pending.push(manifest.transactionId)
  }
  for (const name of names.filter(item => JOURNAL_RE.test(item))) {
    const journal = readRestoreJournal(path.join(root, name), { fs: fsImpl })
    if (!TERMINAL.has(journal.phase)) pending.push('journal:' + journal.transactionId)
  }
  if (pending.length) {
    const error = new Error('Existe una restauración integral interrumpida. Los datos permanecen bloqueados hasta recuperar la transacción.')
    error.code = 'RESTORE_NEEDS_RECOVERY'
    error.transactionIds = pending
    throw error
  }
  return true
}

module.exports = { assertNoPendingRestoreTransactions }
