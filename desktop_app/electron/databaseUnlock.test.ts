import { createRequire } from 'node:module'
import { describe, expect, it, vi } from 'vitest'

const require = createRequire(import.meta.url)
const database = require('./database.cjs')

describe('SQLite unlock password gate', () => {
  it('rejects an empty password before loading or opening SQLite', () => {
    const loadDriver = vi.fn(() => {
      throw new Error('SQLite driver must not be loaded for an empty password')
    })

    // Empty/invalid credentials must be rejected before app.getPath or driver access.
    expect(database.initDatabase(null, '', { loadDriver })).toEqual({
      ok: false,
      error: 'password_required'
    })
    expect(loadDriver).not.toHaveBeenCalled()
  })

  it('rejects non-string and oversized passwords', () => {
    expect(database.initDatabase(null, null)).toEqual({
      ok: false,
      error: 'password_required'
    })
    expect(database.initDatabase(null, 'x'.repeat(1025))).toEqual({
      ok: false,
      error: 'password_required'
    })
  })
})
