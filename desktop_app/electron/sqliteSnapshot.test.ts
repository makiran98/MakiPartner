import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3-multiple-ciphers'
import { createSqliteSnapshot } from './sqliteSnapshot.cjs'

const tempDirs: string[] = []
const TEST_KEY = 'test-sqlite-encryption-passphrase'

function configureEncryptedDatabase(database: InstanceType<typeof Database>) {
  database.pragma("cipher = 'chacha20'")
  database.pragma(`key = '${TEST_KEY}'`)
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe('createSqliteSnapshot', () => {
  it('copia los bytes cifrados de SQLite y verifica la copia cifrada en archivo temporal', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-sqlite-snapshot-'))
    tempDirs.push(dir)
    const dbPath = path.join(dir, 'source.db')
    const db = new Database(dbPath)

    try {
      configureEncryptedDatabase(db)
      db.exec('CREATE TABLE ledger (id INTEGER PRIMARY KEY, amount INTEGER NOT NULL)')
      db.prepare('INSERT INTO ledger (amount) VALUES (?)').run(1250)
      db.pragma('journal_mode = WAL')

      const snapshot = createSqliteSnapshot(db, Database, configureEncryptedDatabase)
      expect(Buffer.isBuffer(snapshot)).toBe(true)
      expect(snapshot.length).toBeGreaterThan(0)
      expect(snapshot.subarray(0, 16).toString('utf8')).not.toBe('SQLite format 3')
      expect(snapshot.equals(fs.readFileSync(dbPath))).toBe(true)

      const restoredPath = path.join(dir, 'restored.db')
      fs.writeFileSync(restoredPath, snapshot, { mode: 0o600, flag: 'wx' })
      const restored = new Database(restoredPath)
      try {
        configureEncryptedDatabase(restored)
        expect(restored.pragma('integrity_check', { simple: true })).toBe('ok')
        expect(restored.prepare('SELECT amount FROM ledger WHERE id = 1').get())
          .toEqual({ amount: 1250 })
      } finally {
        restored.close()
      }
    } finally {
      db.close()
    }
  }, 20000)

  it('rechaza una conexión cerrada', () => {
    const db = new Database(':memory:')
    db.close()
    expect(() => createSqliteSnapshot(db, Database, configureEncryptedDatabase)).toThrow(/no está abierta/)
  })

  it('rechaza bases en memoria porque no tienen un archivo cifrado que copiar', () => {
    const db = new Database(':memory:')
    try {
      expect(() => createSqliteSnapshot(db, Database, configureEncryptedDatabase)).toThrow(/requiere una base SQLite respaldada por archivo/)
    } finally {
      db.close()
    }
  })

  it('rechaza un constructor de verificación ausente', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-sqlite-snapshot-'))
    tempDirs.push(dir)
    const db = new Database(path.join(dir, 'source.db'))
    try {
      expect(() => createSqliteSnapshot(db, null as never, configureEncryptedDatabase)).toThrow(/constructor SQLite/)
    } finally {
      db.close()
    }
  })

  it('exige configurar el cifrado antes de verificar el snapshot', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-sqlite-snapshot-'))
    tempDirs.push(dir)
    const db = new Database(path.join(dir, 'source.db'))
    try {
      expect(() => createSqliteSnapshot(db, Database, null as never)).toThrow(/configurar el cifrado/)
    } finally {
      db.close()
    }
  })
})
