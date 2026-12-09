import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3-multiple-ciphers'
import { createSqliteSnapshot } from './sqliteSnapshot.cjs'

const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe('createSqliteSnapshot', () => {
  it('serializa una SQLite cifrada y verifica la copia en memoria sin crear archivos claros', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-sqlite-snapshot-'))
    tempDirs.push(dir)
    const dbPath = path.join(dir, 'source.db')
    const db = new Database(dbPath)

    try {
      db.pragma("cipher = 'chacha20'")
      db.pragma("key = 'test-sqlite-encryption-passphrase'")
      db.exec('CREATE TABLE ledger (id INTEGER PRIMARY KEY, amount INTEGER NOT NULL)')
      db.prepare('INSERT INTO ledger (amount) VALUES (?)').run(1250)
      db.pragma('journal_mode = WAL')

      const snapshot = createSqliteSnapshot(db, Database)
      expect(Buffer.isBuffer(snapshot)).toBe(true)
      expect(snapshot.length).toBeGreaterThan(0)

      const restoredInMemory = new Database(':memory:')
      restoredInMemory.deserialize(snapshot)
      try {
        expect(restoredInMemory.pragma('integrity_check', { simple: true })).toBe('ok')
        expect(restoredInMemory.prepare('SELECT amount FROM ledger WHERE id = 1').get())
          .toEqual({ amount: 1250 })
      } finally {
        restoredInMemory.close()
      }
    } finally {
      db.close()
    }
  })

  it('rechaza una conexión cerrada', () => {
    const db = new Database(':memory:')
    db.close()
    expect(() => createSqliteSnapshot(db, Database)).toThrow(/no está abierta/)
  })

  it('rechaza un constructor de verificación ausente', () => {
    const db = new Database(':memory:')
    try {
      expect(() => createSqliteSnapshot(db, null as never)).toThrow(/constructor SQLite/)
    } finally {
      db.close()
    }
  })
})
