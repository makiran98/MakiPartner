import { describe, expect, it } from 'vitest';
import { PROTECTED_TABLES, TABLES_TO_SYNC } from './syncTables';

describe('política de sincronización local-first', () => {
  it('incluye las tablas contables y de nómina en la sincronización entre equipos', () => {
    expect(TABLES_TO_SYNC).toContain('cuentasContables');
    expect(TABLES_TO_SYNC).toContain('asientosContables');
    expect(TABLES_TO_SYNC).toContain('cobrosPagos');
    expect(TABLES_TO_SYNC).toContain('vacacionesCliente');
    expect(TABLES_TO_SYNC).toContain('referenciasCliente');
  });

  it('no sincroniza identidad, configuración ni cola local del dispositivo', () => {
    expect(PROTECTED_TABLES.has('miembrosEquipo')).toBe(true);
    expect(PROTECTED_TABLES.has('configuracion')).toBe(true);
    expect(PROTECTED_TABLES.has('syncQueue')).toBe(true);
    expect(TABLES_TO_SYNC.some(table => PROTECTED_TABLES.has(table))).toBe(false);
  });

  it('no repite tablas en la lista compartida', () => {
    expect(new Set(TABLES_TO_SYNC).size).toBe(TABLES_TO_SYNC.length);
  });
});
