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
    historicalDb.pragma("cipher = 'chacha20'");
    historicalDb.pragma("key = 'Empresa-Test-Password-2026'");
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

    const result = database.initDatabase(app, 'Empresa-Test-Password-2026');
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
    const userColumns = database.__dbInstance.prepare('PRAGMA table_info(usuarios)').all()
      .map((column: any) => column.name);
    expect(userColumns).toContain('empresasAsignadas');
  });

  it('persiste atributos fiscales y conserva campos no incluidos en una actualización parcial', () => {
    const result = database.initDatabase(app, 'Empresa-Test-Password-2026');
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

  it('persiste y devuelve la cartera asignada al autenticar y actualizar un empleado', () => {
    const result = database.initDatabase(app, 'Empresa-Test-Password-2026');
    expect(result.ok).toBe(true);

    database.addEmpresa({ id: '101', nombre: 'Cliente 101', ruc: '1790012345001' });
    database.addEmpresa({ id: '202', nombre: 'Cliente 202', ruc: '1790012346001' });
    database.addUser({
      id: 'contador-1',
      nombre: 'Contador Uno',
      email: 'contador@example.com',
      role: 'empleado_full',
      pin: '123456',
      empresasAsignadas: ['101', 202, '101']
    });

    const saved = database.getUserByEmail('contador@example.com');
    expect(database.getUserLoginRoleByEmail('contador@example.com')).toEqual({ role: 'empleado_full' });
    expect(database.getUserLoginRoleByEmail('contador@example.com')).not.toHaveProperty('empresasAsignadas');
    expect(saved.empresasAsignadas).toEqual(['101', '202']);
    expect(saved.pin).toBeUndefined();

    const authenticated = database.authenticateLocalUser('contador@example.com', '123456', 'employee');
    expect(authenticated.ok).toBe(true);
    expect(authenticated.user.empresasAsignadas).toEqual(['101', '202']);
    expect(authenticated.user.pin).toBeUndefined();

    database.updateUser('contador-1', { empresasAsignadas: ['202'] });
    expect(database.getUserById('contador-1').empresasAsignadas).toEqual(['202']);
    expect(() => database.updateUser('contador-1', { empresasAsignadas: ['999'] })).toThrow(/no existen/);

    const reauthenticated = database.authenticateLocalUser('contador@example.com', '123456', 'employee');
    expect(reauthenticated.user.empresasAsignadas).toEqual(['202']);
  });

  it('elimina una empresa solo cuando no tiene cartera asignada ni registros vinculados', () => {
    const result = database.initDatabase(app, 'Empresa-Test-Password-2026');
    expect(result.ok).toBe(true);

    database.addEmpresa({ id: 'empresa-libre', nombre: 'Empresa Libre', ruc: '1790012345001' });
    expect(database.deleteEmpresa('empresa-libre')).toBe(true);
    expect(database.getEmpresas().some((item: any) => item.id === 'empresa-libre')).toBe(false);

    database.addEmpresa({ id: 'empresa-asignada', nombre: 'Empresa Asignada', ruc: '1790012346001' });
    database.addUser({
      id: 'contador-asignado',
      nombre: 'Contador Asignado',
      email: 'asignado@example.com',
      role: 'empleado_full',
      pin: '123456',
      empresasAsignadas: ['empresa-asignada']
    });
    expect(() => database.deleteEmpresa('empresa-asignada')).toThrow(/COMPANY_HAS_ASSIGNED_USERS/);
  });

  it('impide eliminar una empresa con expedientes laborales vinculados', () => {
    const result = database.initDatabase(app, 'Empresa-Test-Password-2026');
    expect(result.ok).toBe(true);
    database.addEmpresa({ id: 'empresa-rrhh', nombre: 'Empresa RRHH', ruc: '1790012345001' });
    const owner = database.registerInitialHost({
      nombre: 'Propietario',
      email: 'owner@example.com',
      password: 'PasswordSeguro123',
      codigoDespacho: 'MAKI-TEST'
    });
    database.createRrhhEmployeeIdentity({
      companyId: 'empresa-rrhh',
      displayName: 'Empleado de prueba',
      legacyEmployeeId: 'empleado-1'
    }, owner.id);
    expect(() => database.deleteEmpresa('empresa-rrhh')).toThrow(/COMPANY_HAS_LINKED_DATA/);
  });

  it('no reemplaza silenciosamente una empresa cuando el RUC ya existe', () => {
    const result = database.initDatabase(app, 'Empresa-Test-Password-2026');
    expect(result.ok).toBe(true);

    database.addEmpresa({ id: 'empresa-a', nombre: 'Empresa A', ruc: '1790012345001' });
    expect(() => database.addEmpresa({ id: 'empresa-b', nombre: 'Empresa B', ruc: '1790012345001' })).toThrow();

    const empresasConRuc = database.getEmpresas().filter((item: any) => item.ruc === '1790012345001');
    expect(empresasConRuc).toHaveLength(1);
    expect(empresasConRuc[0].id).toBe('empresa-a');
    expect(empresasConRuc[0].nombre).toBe('Empresa A');
  });
});
