import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  createRestoreJournal,
  readRestoreJournal,
  advanceRestoreJournal,
  findPendingRestoreJournals,
} from './restoreJournal.cjs'

describe('restoreJournal', () => {
  let root: string | undefined

  afterEach(() => {
    if (root && fs.existsSync(root)) fs.rmSync(root, { recursive: true, force: true })
    root = undefined
  })

  function makeRoot() {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-restore-journal-'))
    return root
  }

  it('persiste un journal privado y avanza fases en orden', () => {
    const directory = makeRoot()
    const created = createRestoreJournal(directory)
    expect(fs.statSync(created.path).mode & 0o777).toBe(0o600)
    expect(readRestoreJournal(created.path)).toMatchObject({ phase: 'prepared', revision: 0 })

    advanceRestoreJournal(created.path, 'snapshots_ready')
    advanceRestoreJournal(created.path, 'swapping')
    advanceRestoreJournal(created.path, 'sqlite_swapped')
    advanceRestoreJournal(created.path, 'dexie_swapped')
    advanceRestoreJournal(created.path, 'rrhh_swapped')
    const committed = advanceRestoreJournal(created.path, 'committed')

    expect(committed.revision).toBe(6)
    expect(findPendingRestoreJournals(directory)).toHaveLength(0)
  })

  it('rechaza saltos de fase y no altera el journal', () => {
    const created = createRestoreJournal(makeRoot())
    expect(() => advanceRestoreJournal(created.path, 'committed')).toThrow(/Transición/)
    expect(readRestoreJournal(created.path)).toMatchObject({ phase: 'prepared', revision: 0 })
  })

  it('registra rollback y detecta transacciones que requieren recuperación', () => {
    const directory = makeRoot()
    const created = createRestoreJournal(directory)
    advanceRestoreJournal(created.path, 'needs_recovery', { errorCode: 'PROCESS_INTERRUPTED' })
    expect(findPendingRestoreJournals(directory)).toHaveLength(1)
    advanceRestoreJournal(created.path, 'rolling_back')
    advanceRestoreJournal(created.path, 'rolled_back')
    expect(findPendingRestoreJournals(directory)).toHaveLength(0)
  })

  it('rechaza journals manipulados, rutas ajenas y enlaces simbólicos', () => {
    const directory = makeRoot()
    const created = createRestoreJournal(directory)
    const changed = JSON.parse(fs.readFileSync(created.path, 'utf8'))
    changed.phase = 'untrusted_phase'
    fs.writeFileSync(created.path, JSON.stringify(changed))
    expect(() => readRestoreJournal(created.path)).toThrow(/Journal de restauración inválido/)

    const linked = path.join(directory, '.restore-journal-12345678-1234-4234-8234-123456789abc.json')
    fs.symlinkSync(created.path, linked)
    expect(() => readRestoreJournal(linked)).toThrow(/Archivo de journal inválido/)
    expect(() => readRestoreJournal(path.join(directory, 'ordinary.json'))).toThrow(/Ruta de journal inválida/)
  })

  it('no permite reutilizar un identificador existente', () => {
    const id = '12345678-1234-4234-8234-123456789abc'
    const directory = makeRoot()
    createRestoreJournal(directory, { transactionId: id })
    expect(() => createRestoreJournal(directory, { transactionId: id })).toThrow()
  })
})
