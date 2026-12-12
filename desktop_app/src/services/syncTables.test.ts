import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { esMutacionSincronizable, PROTECTED_TABLES, TABLES_TO_SYNC } from './syncTables';

const require = createRequire(import.meta.url);
const { SYNCABLE_TABLES } = require('../../electron/p2pPolicy.cjs');

describe('política de sincronización local-first', () => {
  it('incluye las tablas contables y de nómina en la sincronización entre equipos', () => {
    expect(TABLES_TO_SYNC).toContain('cuentasContables');
    expect(TABLES_TO_SYNC).toContain('asientosContables');
    expect(TABLES_TO_SYNC).toContain('cobrosPagos');
    expect(TABLES_TO_SYNC).toContain('inventarioProductos');
    expect(TABLES_TO_SYNC).toContain('inventarioBodegas');
    expect(TABLES_TO_SYNC).toContain('inventarioMovimientos');
    expect(TABLES_TO_SYNC).toContain('inventarioExistencias');
    expect(TABLES_TO_SYNC).toContain('inventarioOperaciones');
    expect(TABLES_TO_SYNC).toContain('inventarioLotes');
    expect(TABLES_TO_SYNC).toContain('inventarioConfigContable');
    expect(TABLES_TO_SYNC).toContain('inventarioFacturasOCR');
    expect(TABLES_TO_SYNC).toContain('archiveroConfig');
    expect(TABLES_TO_SYNC).toContain('archiveroDocumentos');
    expect(TABLES_TO_SYNC).toContain('vacacionesCliente');
    expect(TABLES_TO_SYNC).toContain('referenciasCliente');
  });

  it('no sincroniza identidad, configuración ni cola local del dispositivo', () => {
    expect(PROTECTED_TABLES.has('miembrosEquipo')).toBe(true);
    expect(PROTECTED_TABLES.has('configuracion')).toBe(true);
    expect(PROTECTED_TABLES.has('syncQueue')).toBe(true);
    expect(TABLES_TO_SYNC.some(table => PROTECTED_TABLES.has(table))).toBe(false);
  });

  it('mantiene sincronizada la lista de tablas del cliente con la política del servidor', () => {
    expect(new Set(TABLES_TO_SYNC)).toEqual(SYNCABLE_TABLES);
  });

  it('no repite tablas en la lista compartida', () => {
    expect(new Set(TABLES_TO_SYNC).size).toBe(TABLES_TO_SYNC.length);
  });
});


describe('validación de mutaciones P2P', () => {
  it('acepta solo mutaciones de tablas empresariales permitidas', () => {
    expect(esMutacionSincronizable({ table: 'asientosContables', action: 'put', obj: { id: 'a', empresaId: '1' } })).toBe(true);
    expect(esMutacionSincronizable({ table: 'empresas', action: 'delete', key: 1 })).toBe(true);
  });

  it('rechaza tablas privadas, acciones inválidas y objetos mal formados', () => {
    expect(esMutacionSincronizable({ table: 'miembrosEquipo', action: 'put', obj: { id: 1 } })).toBe(false);
    expect(esMutacionSincronizable({ table: 'syncQueue', action: 'delete', key: 1 })).toBe(false);
    expect(esMutacionSincronizable({ table: 'asientosContables', action: 'drop', key: 1 })).toBe(false);
    expect(esMutacionSincronizable({ table: 'asientosContables', action: 'put', obj: [] })).toBe(false);
    expect(esMutacionSincronizable({ table: 'asientosContables', action: 'delete' })).toBe(false);
    expect(esMutacionSincronizable(null)).toBe(false);
  });
});
