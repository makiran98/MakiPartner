import { afterEach, describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const require = createRequire(import.meta.url)
const { loadEncryptedSqliteDriver } = require('./sqliteDriver.cjs')
const database = require('./database.cjs')

describe('migración de identidad RRHH sobre SQLite histórica', () => {
  const userDataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'makipartner-rrhh-migration-'))
  const dbPath = path.join(userDataPath, 'makipartner.db')

  afterEach(() => {
    try { database.__dbInstance?.close() } catch {}
    try { fs.rmSync(userDataPath, { recursive: true, force: true }) } catch {}
  })

  it('crea el esquema RRHH sin perder usuarios ni empresas y soporta reinicio idempotente', () => {
    const Database = loadEncryptedSqliteDriver()
    const legacyDb = new Database(dbPath)
    legacyDb.pragma("cipher = 'chacha20'")
    legacyDb.pragma("key = 'RRHH-Migration-Test-2026'")
    legacyDb.exec(`
      CREATE TABLE usuarios (
        id TEXT PRIMARY KEY, nombre TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
        role TEXT NOT NULL DEFAULT 'empleado_full', password TEXT, pin TEXT,
        avatar TEXT DEFAULT '', cargo TEXT DEFAULT '', activo INTEGER DEFAULT 1,
        created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE empresas (
        id TEXT PRIMARY KEY, nombre TEXT NOT NULL, ruc TEXT UNIQUE,
        tipo TEXT DEFAULT 'cliente', regimen TEXT DEFAULT 'general', email TEXT,
        telefono TEXT, direccion TEXT, contacto TEXT, estado TEXT DEFAULT 'activo',
        notas TEXT DEFAULT '', is_locked INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now'))
      );
      INSERT INTO usuarios (id, nombre, email, role, activo)
        VALUES ('legacy-admin', 'Administración histórica', 'legacy-admin@example.com', 'jefe', 1);
      INSERT INTO usuarios (id, nombre, email, role, activo)
        VALUES ('legacy-employee', 'Empleado histórico', 'legacy-employee@example.com', 'empleado_full', 1);
      INSERT INTO empresas (id, nombre, ruc)
        VALUES ('legacy-company', 'Empresa histórica', '1790000000001');
    `)
    legacyDb.close()

    expect(database.initDatabase({ getPath: () => userDataPath }, 'RRHH-Migration-Test-2026').ok).toBe(true)
    const firstDb = database.__dbInstance
    expect(firstDb.prepare('SELECT nombre FROM usuarios WHERE id = ?').get('legacy-admin').nombre)
      .toBe('Administración histórica')
    expect(firstDb.prepare('SELECT nombre FROM empresas WHERE id = ?').get('legacy-company').nombre)
      .toBe('Empresa histórica')
    expect(firstDb.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'rrhh_empleados'").get())
      .toBeTruthy()

    const identity = database.assignRrhhIdentity({
      userId: 'legacy-employee',
      companyId: 'legacy-company',
      displayName: 'Empleado histórico'
    }, 'legacy-admin')
    expect(identity.user_id).toBe('legacy-employee')

    firstDb.close()
    expect(database.initDatabase({ getPath: () => userDataPath }, 'RRHH-Migration-Test-2026').ok).toBe(true)
    const migrated = database.__dbInstance
    expect(migrated.prepare('SELECT COUNT(*) AS total FROM rrhh_empleados').get().total).toBe(1)
    expect(migrated.prepare('SELECT nombre FROM empresas WHERE id = ?').get('legacy-company').nombre)
      .toBe('Empresa histórica')
  }, 20000)
})
