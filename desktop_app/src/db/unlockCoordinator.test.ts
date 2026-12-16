import { describe, expect, it, vi } from 'vitest'
import { unlockDatabases } from './unlockCoordinator'

describe('unlockDatabases', () => {
  it('does not open Dexie when SQLite rejects the password', async () => {
    const unlockSqlite = vi.fn().mockResolvedValue({ ok: false, error: 'wrong_password' })
    const unlockDexie = vi.fn().mockResolvedValue(undefined)

    const result = await unlockDatabases('incorrecta', unlockSqlite, unlockDexie)

    expect(result).toEqual({ ok: false, sqliteResult: { ok: false, error: 'wrong_password' } })
    expect(unlockSqlite).toHaveBeenCalledOnce()
    expect(unlockDexie).not.toHaveBeenCalled()
  })

  it('opens Dexie only after SQLite accepts the password', async () => {
    const order: string[] = []
    const unlockSqlite = vi.fn(async () => {
      order.push('sqlite')
      return { ok: true }
    })
    const unlockDexie = vi.fn(async () => {
      order.push('dexie')
    })

    const result = await unlockDatabases('correcta', unlockSqlite, unlockDexie)

    expect(result).toEqual({ ok: true })
    expect(order).toEqual(['sqlite', 'dexie'])
  })

  it('supports browser mode without SQLite', async () => {
    const unlockDexie = vi.fn().mockResolvedValue(undefined)

    const result = await unlockDatabases('correcta', undefined, unlockDexie)

    expect(result).toEqual({ ok: true })
    expect(unlockDexie).toHaveBeenCalledOnce()
  })

  it('does not open Dexie when SQLite rejects with a non-password error', async () => {
    const unlockDexie = vi.fn().mockResolvedValue(undefined)

    await expect(unlockDatabases(
      'correcta',
      async () => ({ ok: false, error: 'database_unavailable' }),
      unlockDexie,
    )).resolves.toMatchObject({ ok: false })
    expect(unlockDexie).not.toHaveBeenCalled()
  })
})
