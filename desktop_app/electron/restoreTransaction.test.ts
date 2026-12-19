import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { runRestoreTransaction, recoverRestoreTransactions, readManifest } =
  require('./restoreTransaction.cjs') as {
    runRestoreTransaction: (options: Record<string, unknown>) => Promise<unknown>
    recoverRestoreTransactions: (root: string, adapters: Record<string, unknown>) => Promise<unknown[]>
    readManifest: (filePath: string) => { phase: string; snapshots: Record<string, unknown> }
  }

const roots: string[] = []
function makeRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'makipartner-restore-transaction-'))
  roots.push(root)
  return root
}

function makeStaging(root: string) {
  const staging = path.join(root, '.restore-staging-fixture')
  fs.mkdirSync(staging, { mode: 0o700 })
  return staging
}

function makeAdapters(state: Record<string, string>, events: string[], failAt?: string | string[]) {
  const failures = new Set(Array.isArray(failAt) ? failAt : failAt ? [failAt] : [])
  const adapters: Record<string, Record<string, (arg: any) => any>> = {}
  for (const name of ['sqlite', 'dexie', 'rrhh', 'rrhhOffice', 'fiscal']) {
    adapters[name] = {
      createSnapshot: async () => {
        events.push('snapshot:' + name)
        return { value: state[name] }
      },
      install: async (_staging: string, _snapshot: unknown, context: { component: string }) => {
        events.push('install:' + name)
        state[name] = 'restored-' + name
        if (failures.has('install:' + context.component)) throw new Error('simulated interruption')
      },
      restore: async (snapshot: { value: string }, context: { component: string }) => {
        events.push('rollback:' + context.component)
        if (failures.has('rollback:' + context.component)) throw new Error('rollback failure')
        state[context.component] = snapshot.value
      },
      verifyActive: async (context: { component: string }) => {
        events.push('verify:' + context.component)
        if (!state[context.component]) throw new Error('active component missing')
      },
    }
  }
  return adapters
}

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true })
})

describe('restoreTransaction', () => {
  it('creates all durable snapshots before installing any component', async () => {
    const root = makeRoot()
    const state = { sqlite: 'old-sqlite', dexie: 'old-dexie', rrhh: 'old-rrhh', rrhhOffice: 'old-office', fiscal: 'old-fiscal' }
    const events: string[] = []
    const result = await runRestoreTransaction({
      userDataPath: root,
      stagingPath: makeStaging(root),
      transactionId: '123e4567-e89b-42d3-a456-426614174000',
      adapters: makeAdapters(state, events),
    }) as { phase: string; manifestPath: string }

    expect(result.phase).toBe('committed')
    expect(events.slice(0, 5)).toEqual(['snapshot:sqlite', 'snapshot:dexie', 'snapshot:rrhh', 'snapshot:rrhhOffice', 'snapshot:fiscal'])
    expect(events.indexOf('install:sqlite')).toBeGreaterThan(events.indexOf('snapshot:fiscal'))
    expect(state).toEqual({
      sqlite: 'restored-sqlite',
      dexie: 'restored-dexie',
      rrhh: 'restored-rrhh',
      rrhhOffice: 'restored-rrhhOffice',
      fiscal: 'restored-fiscal',
    })
    expect(readManifest(result.manifestPath).phase).toBe('committed')
  })

  it('rolls every component back when a later component fails', async () => {
    const root = makeRoot()
    const state = { sqlite: 'old-sqlite', dexie: 'old-dexie', rrhh: 'old-rrhh', rrhhOffice: 'old-office', fiscal: 'old-fiscal' }
    const events: string[] = []
    await expect(runRestoreTransaction({
      userDataPath: root,
      stagingPath: makeStaging(root),
      transactionId: '123e4567-e89b-42d3-a456-426614174001',
      adapters: makeAdapters(state, events, 'install:dexie'),
    })).rejects.toThrow('simulated interruption')

    expect(state).toEqual({
      sqlite: 'old-sqlite',
      dexie: 'old-dexie',
      rrhh: 'old-rrhh',
      rrhhOffice: 'old-office',
      fiscal: 'old-fiscal',
    })
    expect(events.slice(-10)).toEqual(['rollback:fiscal', 'verify:fiscal', 'rollback:rrhhOffice', 'verify:rrhhOffice', 'rollback:rrhh', 'verify:rrhh', 'rollback:dexie', 'verify:dexie', 'rollback:sqlite', 'verify:sqlite'])
  })

  it('recovers an interrupted swap after restart by restoring all snapshots', async () => {
    const root = makeRoot()
    const transactionId = '123e4567-e89b-42d3-a456-426614174002'
    const now = new Date().toISOString()
    const filePath = path.join(root, '.restore-transaction-' + transactionId + '.json')
    fs.writeFileSync(filePath, JSON.stringify({
      format: 'MakiPartnerRestoreTransaction',
      version: 1,
      transactionId,
      phase: 'swapping',
      revision: 4,
      createdAt: now,
      updatedAt: now,
      snapshots: {
        sqlite: { value: 'old-sqlite' },
        dexie: { value: 'old-dexie' },
        rrhh: { value: 'old-rrhh' },
        rrhhOffice: { value: 'old-office' },
        fiscal: { value: 'old-fiscal' },
      },
      installed: ['sqlite'],
      recoveryErrors: [],
    }), { mode: 0o600 })

    const state = { sqlite: 'partially-restored-sqlite', dexie: 'old-dexie', rrhh: 'old-rrhh', rrhhOffice: 'old-office', fiscal: 'old-fiscal' }
    const events: string[] = []
    const result = await recoverRestoreTransactions(root, makeAdapters(state, events))
    expect(result).toEqual([{ transactionId, phase: 'rolled_back' }])
    expect(state).toEqual({
      sqlite: 'old-sqlite',
      dexie: 'old-dexie',
      rrhh: 'old-rrhh',
      rrhhOffice: 'old-office',
      fiscal: 'old-fiscal',
    })
    expect(events.slice(0, 10)).toEqual(['rollback:fiscal', 'verify:fiscal', 'rollback:rrhhOffice', 'verify:rrhhOffice', 'rollback:rrhh', 'verify:rrhh', 'rollback:dexie', 'verify:dexie', 'rollback:sqlite', 'verify:sqlite'])
  })

  it('rechaza una transacción de intercambio sin snapshot de alguno de los componentes', async () => {
    const root = makeRoot()
    const transactionId = '123e4567-e89b-42d3-a456-426614174004'
    const now = new Date().toISOString()
    const filePath = path.join(root, '.restore-transaction-' + transactionId + '.json')
    fs.writeFileSync(filePath, JSON.stringify({
      format: 'MakiPartnerRestoreTransaction',
      version: 1,
      transactionId,
      phase: 'swapping',
      revision: 4,
      createdAt: now,
      updatedAt: now,
      snapshots: {
        sqlite: { value: 'old-sqlite' },
        dexie: { value: 'old-dexie' },
        rrhh: { value: 'old-rrhh' },
        rrhhOffice: { value: 'old-office' },
      },
      installed: ['sqlite'],
      recoveryErrors: [],
    }), { mode: 0o600 })

    // A partial snapshot set must never be accepted as a recoverable rollback.
    expect(() => readManifest(filePath)).toThrow(
      'Manifiesto de restauración sin snapshots completos'
    )
    await expect(recoverRestoreTransactions(root, makeAdapters(
      { sqlite: 'partial', dexie: 'old', rrhh: 'old', rrhhOffice: 'old', fiscal: 'old' },
      []
    ))).rejects.toThrow('Manifiesto de restauración sin snapshots completos')
  })

  it('cierra sin instalar cuando falla la preparación de snapshots', async () => {
    const root = makeRoot()
    const state = { sqlite: 'old-sqlite', dexie: 'old-dexie', rrhh: 'old-rrhh', rrhhOffice: 'old-office', fiscal: 'old-fiscal' }
    const events: string[] = []
    const adapters = makeAdapters(state, events)
    const originalDexieSnapshot = adapters.dexie.createSnapshot
    adapters.dexie.createSnapshot = async () => {
      events.push('snapshot:dexie-failure')
      throw new Error('snapshot unavailable')
    }

    await expect(runRestoreTransaction({
      userDataPath: root,
      stagingPath: makeStaging(root),
      transactionId: '123e4567-e89b-42d3-a456-426614174006',
      adapters,
    })).rejects.toThrow('snapshot unavailable')

    expect(events.some(event => event.startsWith('install:'))).toBe(false)
    expect(state).toEqual({
      sqlite: 'old-sqlite', dexie: 'old-dexie', rrhh: 'old-rrhh',
      rrhhOffice: 'old-office', fiscal: 'old-fiscal',
    })
    const manifestPath = path.join(root, '.restore-transaction-123e4567-e89b-42d3-a456-426614174006.json')
    expect(readManifest(manifestPath).phase).toBe('rolled_back')
  })

  it('acepta rollback terminal incompleto si falló antes de instalar cualquier componente', () => {
    const root = makeRoot()
    const transactionId = '123e4567-e89b-42d3-a456-426614174005'
    const now = new Date().toISOString()
    const filePath = path.join(root, '.restore-transaction-' + transactionId + '.json')
    fs.writeFileSync(filePath, JSON.stringify({
      format: 'MakiPartnerRestoreTransaction',
      version: 1,
      transactionId,
      phase: 'rolled_back',
      revision: 3,
      createdAt: now,
      updatedAt: now,
      snapshots: { sqlite: { value: 'old-sqlite' } },
      installed: [],
      recoveryErrors: [],
    }), { mode: 0o600 })

    expect(readManifest(filePath).phase).toBe('rolled_back')
  })

  it('leaves a needs_recovery marker if rollback itself fails', async () => {
    const root = makeRoot()
    const state = { sqlite: 'old-sqlite', dexie: 'old-dexie', rrhh: 'old-rrhh', rrhhOffice: 'old-office', fiscal: 'old-fiscal' }
    const events: string[] = []
    await expect(runRestoreTransaction({
      userDataPath: root,
      stagingPath: makeStaging(root),
      transactionId: '123e4567-e89b-42d3-a456-426614174003',
      adapters: makeAdapters(state, events, ['install:rrhh', 'rollback:sqlite']),
      fs,
    })).rejects.toThrow('simulated interruption')

    const filePath = path.join(root, '.restore-transaction-123e4567-e89b-42d3-a456-426614174003.json')
    expect(readManifest(filePath).phase).toBe('needs_recovery')
  })
})
