import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3-multiple-ciphers'
import { validateStagedSqlite } from './sqliteRestoreValidation.cjs'

const PASSWORD = "restore-sqlite-test-'quoted"
const tempDirs: string[] = []

function configure(database: InstanceType<typeof Database>, password: string) {
  database.pragma("cipher = 'chacha20'")
  database.pragma(`key = '${password.replace(/'/g, "''")}'`)
}

function createEncryptedFixture(filePath: string) {
  const db = new Database(filePath)
  try {
    configure(db, PASSWORD)
    db.exec('CREATE TABLE ledger (id INTEGER PRIMARY KEY, amount INTEGER NOT NULL)')
    db.prepare('INSERT INTO ledger (amount) VALUES (?)').run(1250)
    db.exec('CREATE TABLE companies (id TEXT PRIMARY KEY)')
    db.pragma('journal_mode = DELETE')
  } finally {
    db.close()
  }
  return fs.readFileSync(filePath)
}

function makeStaging(sqliteBytes: Buffer) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-sqlite-restore-test-'))
  tempDirs.push(root)
  const staging = path.join(root, '.restore-staging-test')
  fs.mkdirSync(staging, { mode: 0o700 })
  fs.writeFileSync(path.join(staging, 'sqlite.stage'), sqliteBytes, { mode: 0o600 })
  return staging
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe('validateStagedSqlite', () => {
  it('abre una copia aislada con la clave correcta y valida integridad y relaciones', () => {
    const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-sqlite-source-'))
    tempDirs.push(fixtureDir)
    const sourcePath = path.join(fixtureDir, 'source.db')
    const bytes = createEncryptedFixture(sourcePath)
    const staging = makeStaging(bytes)

    const result = validateStagedSqlite(staging, PASSWORD, { DatabaseCtor: Database, configure })
    expect(result).toEqual({
      ok: true,
      integrity: 'ok',
      schemaObjects: 2,
      foreignKeyViolations: 0
    })
    expect(fs.readFileSync(path.join(staging, 'sqlite.stage'))).toEqual(bytes)
  })

  it('rechaza una contraseña incorrecta sin modificar el staging', () => {
    const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-sqlite-source-'))
    tempDirs.push(fixtureDir)
    const bytes = createEncryptedFixture(path.join(fixtureDir, 'source.db'))
    const staging = makeStaging(bytes)
    const before = fs.readFileSync(path.join(staging, 'sqlite.stage'))

    expect(() => validateStagedSqlite(staging, 'wrong-password', { DatabaseCtor: Database, configure }))
      .toThrow(/contraseña incorrecta o archivo incompatible/)
    expect(fs.readFileSync(path.join(staging, 'sqlite.stage'))).toEqual(before)
  })

  it('rechaza bytes corruptos como base SQLite verificable', () => {
    const staging = makeStaging(Buffer.from('not a database'))
    expect(() => validateStagedSqlite(staging, PASSWORD, { DatabaseCtor: Database, configure }))
      .toThrow()
  })

  it('rechaza enlaces simbólicos y archivos de staging fuera del formato esperado', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-sqlite-source-'))
    tempDirs.push(root)
    const staging = path.join(root, '.restore-staging-test')
    fs.mkdirSync(staging)
    const target = path.join(root, 'target.db')
    fs.writeFileSync(target, 'data')
    fs.symlinkSync(target, path.join(staging, 'sqlite.stage'))
    expect(() => validateStagedSqlite(staging, PASSWORD, { DatabaseCtor: Database, configure }))
      .toThrow(/Archivo SQLite de staging inválido/)
  })

  it('requiere constructor SQLite cifrado y contraseña', () => {
    const staging = makeStaging(Buffer.from('fixture'))
    expect(() => validateStagedSqlite(staging, PASSWORD)).toThrow(/Constructor SQLite cifrado requerido/)
    expect(() => validateStagedSqlite(staging, '', { DatabaseCtor: Database, configure }))
      .toThrow(/Contraseña SQLite requerida/)
  })
})
