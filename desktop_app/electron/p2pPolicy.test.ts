import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { USER_PROFILE_UPDATE_FIELDS, sanitizeUserProfileUpdate, decodeP2PUploadBase64, normalizeRelativePath, SYNCABLE_TABLES, createInviteToken, isValidSyncMutation, isValidSyncSnapshot, isPrivateNetworkAddress, isValidDeviceIdentity, isFolderAllowed, isFolderAccessible, isFolderVisible, isSafeFileName, isPathInside } = require('./p2pPolicy.cjs');

describe('políticas P2P', () => {
  it('valida Base64 y limita el tamaño antes de aceptar la carga P2P', () => {
    expect(decodeP2PUploadBase64(Buffer.from('documento').toString('base64')).toString()).toBe('documento');
    expect(() => decodeP2PUploadBase64('@@@')).toThrow('INVALID_UPLOAD_BASE64');
    expect(() => decodeP2PUploadBase64('')).toThrow('INVALID_UPLOAD_BASE64');
    expect(() => decodeP2PUploadBase64(Buffer.from('abc').toString('base64'), 2)).toThrow();
    expect(() => decodeP2PUploadBase64('YWJj====')).toThrow();
  });

  it('normaliza subrutas P2P y rechaza traversal, rutas absolutas y segmentos vacíos', () => {
    expect(normalizeRelativePath('RRHH/empresa-1/empleado-2')).toBe('RRHH/empresa-1/empleado-2');
    expect(normalizeRelativePath('RRHH\\\\empresa-1')).toBe('RRHH/empresa-1');
    expect(normalizeRelativePath('../privado')).toBe(null);
    expect(normalizeRelativePath('/raiz')).toBe(null);
    expect(normalizeRelativePath('RRHH//empleado')).toBe(null);
  });


  it('limita las ediciones de perfil y descarta campos de privilegio', () => {
    const submitted = {
      nombre: 'Empleado actualizado',
      email: 'empleado@example.com',
      role: 'jefe',
      permisos: { canSyncDatabase: true },
      codigoDespacho: 'ROOT-SECRET',
      activo: 0,
      telefono: '0990000000',
    };
    const safe = sanitizeUserProfileUpdate(submitted);
    expect(safe).toEqual({
      nombre: 'Empleado actualizado',
      email: 'empleado@example.com',
      telefono: '0990000000',
    });
    expect(safe).not.toHaveProperty('role');
    expect(safe).not.toHaveProperty('permisos');
    expect(safe).not.toHaveProperty('codigoDespacho');
    expect(safe).not.toHaveProperty('activo');
    expect(submitted.role).toBe('jefe');
    expect(USER_PROFILE_UPDATE_FIELDS.has('role')).toBe(false);
    expect(USER_PROFILE_UPDATE_FIELDS.has('permisos')).toBe(false);
  });

  it('rechaza payloads de actualización de perfil que no sean objetos', () => {
    expect(() => sanitizeUserProfileUpdate(null)).toThrow('INVALID_USER_UPDATE');
    expect(() => sanitizeUserProfileUpdate([])).toThrow('INVALID_USER_UPDATE');
  });


  it('mantiene el servidor P2P sintácticamente válido para que Electron pueda cargarlo', () => {
    const serverPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'p2pSecureServer.cjs');
    const result = spawnSync(process.execPath, ['--check', serverPath], { encoding: 'utf8' });
    expect(result.status, result.stderr || result.stdout).toBe(0);
  });

  it('genera invitaciones criptográficamente aleatorias y con formato inequívoco', () => {
    const first = createInviteToken();
    const second = createInviteToken();
    expect(first).toMatch(/^MP-[A-F0-9]{32}$/);
    expect(second).toMatch(/^MP-[A-F0-9]{32}$/);
    expect(first).not.toBe(second);
  });

  it('solo acepta mutaciones para las tablas contables y de negocio compartidas', () => {
    expect(isValidSyncMutation({ table: 'asientosContables', action: 'put', key: 1, obj: { id: 1 } })).toBe(true);
    expect(isValidSyncMutation({ table: 'cuentasContables', action: 'delete', key: 2 })).toBe(true);
    for (const table of ['empleadosCliente', 'vacacionesCliente', 'referenciasCliente', 'asistenciaNovedades']) {
      expect(isValidSyncMutation({ table, action: 'put', key: 'sensitive-1', obj: { id: 'sensitive-1', empresaId: '10', empleadoId: 2, identificacion: 'fixture', numeroCuentaBancaria: 'fixture' } })).toBe(false);
      expect(isValidSyncMutation({ table, action: 'delete', key: 'sensitive-1' })).toBe(false);
      expect(SYNCABLE_TABLES.has(table)).toBe(false);
    }
    expect(isValidSyncMutation({ table: 'miembrosEquipo', action: 'put', key: 1, obj: { id: 1 } })).toBe(false);
    expect(isValidSyncMutation({ table: 'asientosContables', action: 'drop', key: 1 })).toBe(false);
    expect(isValidSyncMutation({ table: 'asientosContables', action: 'put', key: 1, obj: [] })).toBe(false);
    expect(SYNCABLE_TABLES.size).toBe(15);
    expect(SYNCABLE_TABLES.has('inventarioProductos')).toBe(true);
    expect(SYNCABLE_TABLES.has('inventarioBodegas')).toBe(true);
    expect(SYNCABLE_TABLES.has('inventarioMovimientos')).toBe(true);
    expect(SYNCABLE_TABLES.has('inventarioExistencias')).toBe(true);
    expect(SYNCABLE_TABLES.has('inventarioOperaciones')).toBe(true);
    expect(SYNCABLE_TABLES.has('inventarioLotes')).toBe(true);
    expect(SYNCABLE_TABLES.has('inventarioConfigContable')).toBe(true);
    expect(SYNCABLE_TABLES.has('inventarioFacturasOCR')).toBe(true);
  });

  it('rechaza snapshots P2P que contengan tablas fuera de la allowlist', () => {
    const safe = JSON.stringify({ data: {
      tables: [{ name: 'empresas' }, { name: 'asientosContables' }],
      data: [{ tableName: 'empresas', rows: [{ id: 1 }] }, { tableName: 'asientosContables', rows: [] }]
    } });
    expect(isValidSyncSnapshot(safe)).toBe(true);
    for (const tableName of ['empleadosCliente', 'vacacionesCliente', 'referenciasCliente', 'asistenciaNovedades']) {
      const unsafe = JSON.stringify({ data: {
        tables: [{ name: 'empresas' }, { name: tableName }],
        data: [{ tableName: 'empresas', rows: [] }, { tableName, rows: [{ id: 'private' }] }]
      } });
      expect(isValidSyncSnapshot(unsafe)).toBe(false);
    }
    expect(isValidSyncSnapshot('{invalid')).toBe(false);
    expect(isValidSyncSnapshot(JSON.stringify({ data: { tables: [{ name: 'empresas' }, { name: 'privateTable' }], data: [] } }))).toBe(false);
    expect(isValidSyncSnapshot(JSON.stringify({ data: { tables: [{ name: 'empresas' }], data: [{ tableName: 'unknown', rows: [] }] } }))).toBe(false);
    expect(isValidSyncSnapshot(JSON.stringify({ data: { tables: [], data: [] } }))).toBe(false);
  });

  it('solo acepta conexiones directas desde LAN, loopback o rangos privados VPN', () => {
    expect(isPrivateNetworkAddress('10.77.0.2')).toBe(true);
    expect(isPrivateNetworkAddress('192.168.1.20')).toBe(true);
    expect(isPrivateNetworkAddress('172.20.1.10')).toBe(true);
    expect(isPrivateNetworkAddress('::ffff:10.77.0.2')).toBe(true);
    expect(isPrivateNetworkAddress('8.8.8.8')).toBe(false);
    expect(isPrivateNetworkAddress('203.0.113.10')).toBe(false);
  });

  it('rechaza identidades incompletas o excesivamente largas', () => {
    expect(isValidDeviceIdentity('device-123', 'user-1', 'Operador')).toBe(true);
    expect(isValidDeviceIdentity('', 'user-1', 'Operador')).toBe(false);
    expect(isValidDeviceIdentity('device-123', '', 'Operador')).toBe(false);
    expect(isValidDeviceIdentity('device-123', 'user-1', ' '.repeat(3))).toBe(false);
    expect(isValidDeviceIdentity('x'.repeat(129), 'user-1', 'Operador')).toBe(false);
  });

  it('aplica permisos de carpeta por límites de segmento, no por prefijo parcial', () => {
    expect(isFolderAllowed(['facturas'], 'facturas/2026/enero')).toBe(true);
    expect(isFolderAllowed(['facturas'], 'facturas-secretas')).toBe(false);
    expect(isFolderAllowed(['facturas/2026'], 'facturas')).toBe(false);
    expect(isFolderAccessible(['facturas/2026'], 'facturas')).toBe(true);
    expect(isFolderAccessible(['facturas/2026'], '')).toBe(true);
    expect(isFolderAllowed(['facturas'], '../privado')).toBe(false);
    expect(isFolderAllowed([], 'facturas')).toBe(false);
    expect(isFolderAllowed(null, 'cualquier-carpeta')).toBe(true);
  });

  it('filtra la raíz para mostrar solo carpetas autorizadas y sus ancestros', () => {
    expect(isFolderVisible(['facturas/2026'], '', 'facturas')).toBe(true);
    expect(isFolderVisible(['facturas/2026'], '', 'nomina')).toBe(false);
    expect(isFolderVisible(['facturas/2026'], 'facturas', '2026')).toBe(true);
    expect(isFolderVisible(['facturas/2026'], 'facturas', '2025')).toBe(false);
    expect(isFolderVisible(['facturas'], 'facturas', 'enero.pdf')).toBe(true);
  });

  it('rechaza nombres de archivo con separadores, traversal o caracteres nulos', () => {
    expect(isSafeFileName('factura-001.pdf')).toBe(true);
    expect(isSafeFileName('../secreto.txt')).toBe(false);
    expect(isSafeFileName('subdir\\\\secreto.txt')).toBe(false);
    expect(isSafeFileName('')).toBe(false);
  });

  it('impide salir de la carpeta raíz y escapar mediante enlaces simbólicos', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-p2p-root-'));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-p2p-out-'));
    try {
      fs.writeFileSync(path.join(outside, 'secret.txt'), 'secret');
      expect(isPathInside(root, path.join(root, 'file.txt'))).toBe(true);
      expect(isPathInside(root, path.join(root, '..', 'escape.txt'))).toBe(false);
      const link = path.join(root, 'outside-link');
      try {
        fs.symlinkSync(outside, link, 'junction');
        expect(isPathInside(root, path.join(link, 'secret.txt'))).toBe(false);
      } catch (error) {
        if (process.platform !== 'win32') throw error;
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
});
