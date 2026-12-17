import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const database = require('./database.cjs')

describe('SQLite unlock password gate', () => {
  it('rejects an empty password before accessing the app or opening SQLite', () => {
    expect(database.initDatabase(null, '')).toEqual({
      ok: false,
      error: 'password_required'
    })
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
