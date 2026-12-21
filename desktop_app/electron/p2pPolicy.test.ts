import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { USER_PROFILE_UPDATE_FIELDS, sanitizeUserProfileUpdate, SYNCABLE_TABLES, createInviteToken, isValidSyncMutation, isValidSyncSnapshot, decodeP2PUploadBase64, isPrivateNetworkAddress, isValidDeviceIdentity, isFolderAllowed, isFolderAccessible, isFolderVisible, isSafeFileName, isPathInside, normalizeAssignedCompanySubdir, isSafeCompanyFileName, filterAssignedCompanyRootEntries, filterSyncSnapshotByCompany, isMutationWithinCompanyPortfolio } = require('./p2pPolicy.cjs');

describe('políticas P2P', () => {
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
    expect(isValidSyncMutation({ table: 'miembrosEquipo', action: 'put', key: 1, obj: { id: 1 } })).toBe(false);
    expect(isValidSyncMutation({ table: 'asientosContables', action: 'drop', key: 1 })).toBe(false);
    expect(isValidSyncMutation({ table: 'asientosContables', action: 'put', key: 1, obj: [] })).toBe(false);
    expect(SYNCABLE_TABLES.size).toBe(15);
    expect(SYNCABLE_TABLES.has('empleadosCliente')).toBe(false);
    expect(SYNCABLE_TABLES.has('vacacionesCliente')).toBe(false);
    expect(SYNCABLE_TABLES.has('referenciasCliente')).toBe(false);
    expect(SYNCABLE_TABLES.has('archiveroDocumentos')).toBe(false);
    expect(SYNCABLE_TABLES.has('inventarioProductos')).toBe(true);
    expect(SYNCABLE_TABLES.has('inventarioBodegas')).toBe(true);
    expect(SYNCABLE_TABLES.has('inventarioMovimientos')).toBe(true);
    expect(SYNCABLE_TABLES.has('inventarioExistencias')).toBe(true);
    expect(SYNCABLE_TABLES.has('inventarioOperaciones')).toBe(true);
    expect(SYNCABLE_TABLES.has('inventarioLotes')).toBe(true);
    expect(SYNCABLE_TABLES.has('inventarioConfigContable')).toBe(true);
    expect(SYNCABLE_TABLES.has('inventarioFacturasOCR')).toBe(true);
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


describe('política de seguridad RRHH y cartera multiempresa', () => {
  it('filtra campos de perfil no permitidos y rechaza entradas mal formadas', () => {
    expect(sanitizeUserProfileUpdate({ nombre: 'Ana', role: 'admin', empresasAsignadas: ['x'], password: 'hash' }))
      .toEqual({ nombre: 'Ana', password: 'hash' });
    expect(() => sanitizeUserProfileUpdate(null)).toThrow('INVALID_USER_UPDATE');
    expect(() => sanitizeUserProfileUpdate([])).toThrow('INVALID_USER_UPDATE');
    expect(USER_PROFILE_UPDATE_FIELDS.has('role')).toBe(false);
  });

  it('limita snapshots y mutaciones a la cartera de empresas asignada', () => {
    const snapshot = JSON.stringify({ data: {
      tables: [{ name: 'empresas', rowCount: 2 }, { name: 'asientosContables', rowCount: 2 }, { name: 'eventosFiscales', rowCount: 1 }],
      data: [
        { tableName: 'empresas', rows: [{ id: '1' }, { id: '2' }] },
        { tableName: 'asientosContables', rows: [{ id: 'a', empresaId: '1' }, { id: 'b', empresaId: '2' }] },
        { tableName: 'eventosFiscales', rows: [{ id: 'e', clientesIds: ['1', '2'], declaradoPor: { '1': true, '2': false } }] }
      ]
    } });
    const scoped = JSON.parse(filterSyncSnapshotByCompany(snapshot, ['1']));
    expect(scoped.data.data[0].rows.map((row: any) => row.id)).toEqual(['1']);
    expect(scoped.data.data[1].rows.map((row: any) => row.id)).toEqual(['a']);
    expect(scoped.data.data[2].rows[0].clientesIds).toEqual(['1']);
    expect(scoped.data.data[2].rows[0].declaradoPor).toEqual({ '1': true });
    expect(filterSyncSnapshotByCompany(snapshot, [])).not.toBeNull();
    expect(isMutationWithinCompanyPortfolio({ table: 'asientosContables', action: 'put', obj: { empresaId: '1' } }, ['1'])).toBe(true);
    expect(isMutationWithinCompanyPortfolio({ table: 'asientosContables', action: 'put', obj: { empresaId: '2' } }, ['1'])).toBe(false);
    expect(isMutationWithinCompanyPortfolio({ table: 'asientosContables', action: 'delete', key: 'a' }, ['1'])).toBe(false);
  });

  it('rechaza snapshots P2P con tablas laborales privadas', () => {
    const safe = JSON.stringify({ data: {
      tables: [{ name: 'empresas' }, { name: 'asientosContables' }],
      data: [{ tableName: 'empresas', rows: [] }, { tableName: 'asientosContables', rows: [] }]
    } });
    expect(isValidSyncSnapshot(safe)).toBe(true);
    for (const tableName of ['empleadosCliente', 'vacacionesCliente', 'referenciasCliente', 'asistenciaNovedades', 'archiveroDocumentos']) {
      const unsafe = JSON.stringify({ data: {
        tables: [{ name: 'empresas' }, { name: tableName }],
        data: [{ tableName: 'empresas', rows: [] }, { tableName, rows: [{ id: 'private' }] }]
      } });
      expect(isValidSyncSnapshot(unsafe)).toBe(false);
    }
    expect(isValidSyncSnapshot('{invalid')).toBe(false);
    expect(isValidSyncSnapshot(JSON.stringify({ data: { tables: [], data: [] } }))).toBe(false);
  });

  it('valida Base64 P2P, tamaño y codificación canónica antes de decodificar', () => {
    expect(decodeP2PUploadBase64(Buffer.from('documento').toString('base64')).toString()).toBe('documento');
    expect(() => decodeP2PUploadBase64('@@@')).toThrow('INVALID_UPLOAD_BASE64');
    expect(() => decodeP2PUploadBase64('')).toThrow('INVALID_UPLOAD_BASE64');
    expect(() => decodeP2PUploadBase64(Buffer.from('abc').toString('base64'), 2)).toThrow();
  });
});

describe('aislamiento de carpetas MQTT por cartera de empresas', () => {
  const companies = [
    { id: '1', nombre: 'Cliente Uno', ruc: '1790012345001' },
    { id: '2', nombre: 'Cliente Dos', ruc: '0990012345001' },
  ];

  it('autoriza solo carpetas raíz de empresas asignadas y sus subdirectorios', () => {
    expect(normalizeAssignedCompanySubdir('Cliente Uno/Facturas', [companies[0]], 'Documentos')).toBe(path.join('Cliente Uno', 'Facturas'));
    expect(normalizeAssignedCompanySubdir('1790012345001/2026', [companies[0]], 'Documentos')).toBe(path.join('1790012345001', '2026'));
    expect(normalizeAssignedCompanySubdir('Cliente Dos/Facturas', [companies[0]], 'Documentos')).toBeNull();
    expect(normalizeAssignedCompanySubdir('Documentos/Cliente Uno', [companies[0]], 'Documentos')).toBe(path.join('Cliente Uno'));
    expect(normalizeAssignedCompanySubdir('../privado', [companies[0]], 'Documentos')).toBeNull();
    expect(normalizeAssignedCompanySubdir('Cliente Uno/../../privado', [companies[0]], 'Documentos')).toBeNull();
    expect(normalizeAssignedCompanySubdir('', [], 'Documentos')).toBeNull();
  });

  it('solo lista directorios de clientes asignados en la raíz compartida', () => {
    const entries = [
      { name: 'Cliente Uno', isDirectory: () => true },
      { name: 'Cliente Dos', isDirectory: () => true },
      { name: '1790012345001', isDirectory: () => true },
      { name: 'nomina', isDirectory: () => true },
      { name: 'balance.pdf', isDirectory: () => false },
    ];
    expect(filterAssignedCompanyRootEntries(entries, [companies[0]]).map(entry => entry.name))
      .toEqual(['Cliente Uno', '1790012345001']);
  });

  it('rechaza nombres de archivo inseguros y transferencias a la raíz', () => {
    expect(isSafeCompanyFileName('factura.pdf')).toBe(true);
    expect(isSafeCompanyFileName('../factura.pdf')).toBe(false);
    expect(isSafeCompanyFileName('subdir/factura.pdf')).toBe(false);
    expect(isSafeCompanyFileName('')).toBe(false);
    expect(normalizeAssignedCompanySubdir('', [companies[0]], 'Documentos')).toBe('');
  });
});
