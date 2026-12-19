import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { assertNoPendingRestoreTransactions } = require('./restoreStartupGuard.cjs')
const { createRestoreJournal, advanceRestoreJournal } = require('./restoreJournal.cjs')

describe('bloqueo de desbloqueo ante restauraciones interrumpidas', () => {
  let root: string | undefined
  const createRoot = () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-restore-startup-'))
    return root
  }
  const writeManifest = (directory: string, phase: string) => {
    const id = '123e4567-e89b-42d3-a456-426614174000'
    const now = new Date().toISOString()
    fs.writeFileSync(path.join(directory, '.restore-transaction-' + id + '.json'), JSON.stringify({
      format: 'MakiPartnerRestoreTransaction',
      version: 1,
      transactionId: id,
      phase,
      revision: 2,
      createdAt: now,
      updatedAt: now,
      snapshots: {
        sqlite: { snapshotId: 'sqlite-test' },
        dexie: { snapshotId: 'dexie-test' },
        rrhh: { snapshotId: 'rrhh-test' },
        rrhhOffice: { snapshotId: 'rrhhOffice-test' },
        fiscal: { snapshotId: 'fiscal-test' }
      },
      installed: []
    }))
  }
  afterEach(() => {
    if (root) fs.rmSync(root, { recursive: true, force: true })
    root = undefined
  })

  it('permite desbloquear cuando no hay transacciones pendientes', () => {
    expect(assertNoPendingRestoreTransactions(createRoot())).toBe(true)
  })

  it('bloquea el desbloqueo cuando una restauración quedó a medias', () => {
    const directory = createRoot()
    writeManifest(directory, 'swapping')
    expect(() => assertNoPendingRestoreTransactions(directory)).toThrowError(
      expect.objectContaining({ code: 'RESTORE_NEEDS_RECOVERY' })
    )
  })

  it('permite desbloquear después de una transacción terminal', () => {
    const directory = createRoot()
    writeManifest(directory, 'rolled_back')
    expect(assertNoPendingRestoreTransactions(directory)).toBe(true)
    fs.rmSync(path.join(directory, '.restore-transaction-123e4567-e89b-42d3-a456-426614174000.json'))
    writeManifest(directory, 'committed')
    expect(assertNoPendingRestoreTransactions(directory)).toBe(true)
  })

  it('falla cerrado si el manifiesto no se puede validar', () => {
    const directory = createRoot()
    fs.writeFileSync(path.join(directory, '.restore-transaction-123e4567-e89b-42d3-a456-426614174000.json'), '{broken')
    expect(() => assertNoPendingRestoreTransactions(directory)).toThrow()
  })
  it('bloquea el desbloqueo si queda un journal legado sin terminar', () => {
    const directory = createRoot()
    const created = createRestoreJournal(directory)
    advanceRestoreJournal(created.path, 'snapshots_ready')
    expect(() => assertNoPendingRestoreTransactions(directory)).toThrowError(
      expect.objectContaining({ code: 'RESTORE_NEEDS_RECOVERY' })
    )
  })

  it('permite desbloquear si el journal legado está en fase terminal', () => {
    const directory = createRoot()
    const created = createRestoreJournal(directory)
    advanceRestoreJournal(created.path, 'rolling_back')
    advanceRestoreJournal(created.path, 'rolled_back')
    expect(assertNoPendingRestoreTransactions(directory)).toBe(true)
  })

  it('falla cerrado si un journal legado está corrupto', () => {
    const directory = createRoot()
    fs.writeFileSync(path.join(directory, '.restore-journal-123e4567-e89b-42d3-a456-426614174000.json'), '{broken')
    expect(() => assertNoPendingRestoreTransactions(directory)).toThrow()
  })

})
