import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const database = require('./database.cjs');
const { loadEncryptedSqliteDriver } = require('./sqliteDriver.cjs');

describe('integración SQLite de Mis Empresas', () => {
  let userDataDir: string;
  let app: { getPath: (key: string) => string };

  beforeEach(() => {
    userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-empresas-'));
    app = { getPath: () => userDataDir };
  });

  afterEach(() => {
    try {
      database.__dbInstance?.close();
    } catch {
      // La conexión puede estar cerrada si la inicialización falló.
    }
    fs.rmSync(userDataDir, { recursive: true, force: true });
  });

  function createHistoricalDatabase() {
    const Driver = loadEncryptedSqliteDriver();
    const historicalDb = new Driver(path.join(userDataDir, 'makipartner.db'));
    historicalDb.exec(`
      CREATE TABLE empresas (
        id TEXT PRIMARY KEY,
        nombre TEXT NOT NULL,
        ruc TEXT UNIQUE,
        tipo TEXT DEFAULT 'cliente',
        regimen TEXT DEFAULT 'general',
        email TEXT,
        telefono TEXT,
        direccion TEXT,
        contacto TEXT,
        estado TEXT DEFAULT 'activo',
        notas TEXT DEFAULT '',
        is_locked INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now'))
      );
    `);
    historicalDb.prepare('INSERT INTO empresas (id, nombre, ruc) VALUES (?, ?, ?)').run(
      'empresa-historica',
      'Empresa Histórica',
      '1790012345001'
    );
    historicalDb.close();
  }

  it('migra un esquema histórico y conserva la empresa existente', () => {
    createHistoricalDatabase();

    const result = database.initDatabase(app, '');
    expect(result.ok).toBe(true);

    const empresa = database.getEmpresas().find((item: any) => item.id === 'empresa-historica');
    expect(empresa).toBeDefined();
    expect(empresa.nombre).toBe('Empresa Histórica');

    const columns = database.__dbInstance.prepare('PRAGMA table_info(empresas)').all()
      .map((column: any) => column.name);
    expect(columns).toContain('responsabilidadesTributarias');
    expect(columns).toContain('esAgenteRetencion');
    expect(columns).toContain('feriadosLocales');
    expect(columns).toContain('provincia');
    expect(columns).toContain('canton');
  });

  it('persiste atributos fiscales y conserva campos no incluidos en una actualización parcial', () => {
    const result = database.initDatabase(app, '');
    expect(result.ok).toBe(true);

    database.addEmpresa({
      id: 'empresa-fiscal',
      nombre: 'Empresa Fiscal',
      ruc: '1790012345001',
      responsabilidadesTributarias: { iva: 'mensual', retenciones: 'aplicable' },
      esContribuyenteEspecial: false,
      esAgenteRetencion: true,
      esSectorPublico: false,
      domicilioGalapagos: false,
      feriadosLocales: ['2027-01-01'],
      fuenteFeriadosLocales: 'Registro del despacho',
      provincia: 'Pichincha',
      canton: 'Quito'
    });

    let empresa = database.getEmpresas().find((item: any) => item.id === 'empresa-fiscal');
    expect(empresa.responsabilidadesTributarias).toEqual({ iva: 'mensual', retenciones: 'aplicable' });
    expect(empresa.esAgenteRetencion).toBe(true);
    expect(empresa.feriadosLocales).toEqual(['2027-01-01']);

    database.updateEmpresa('empresa-fiscal', {
      responsabilidadesTributarias: { iva: 'semestral' },
      esAgenteRetencion: false
    });

    empresa = database.getEmpresas().find((item: any) => item.id === 'empresa-fiscal');
    expect(empresa.responsabilidadesTributarias).toEqual({ iva: 'semestral' });
    expect(empresa.esAgenteRetencion).toBe(false);
    expect(empresa.feriadosLocales).toEqual(['2027-01-01']);
    expect(empresa.provincia).toBe('Pichincha');
  });

  it('no reemplaza silenciosamente una empresa cuando el RUC ya existe', () => {
    const result = database.initDatabase(app, '');
    expect(result.ok).toBe(true);

    database.addEmpresa({ id: 'empresa-a', nombre: 'Empresa A', ruc: '1790012345001' });
    expect(() => database.addEmpresa({ id: 'empresa-b', nombre: 'Empresa B', ruc: '1790012345001' })).toThrow();

    const empresasConRuc = database.getEmpresas().filter((item: any) => item.ruc === '1790012345001');
    expect(empresasConRuc).toHaveLength(1);
    expect(empresasConRuc[0].id).toBe('empresa-a');
    expect(empresasConRuc[0].nombre).toBe('Empresa A');
  });
});
