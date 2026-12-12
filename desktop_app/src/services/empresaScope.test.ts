import { describe, expect, it } from 'vitest';
import { filtrarPorEmpresa, perteneceAEmpresa } from './empresaScope';

const registros = [
  { id: 1, empresaId: 10, nombre: 'A' },
  { id: 2, empresaId: '20', nombre: 'B' },
  { id: 3, nombre: 'Sin asignar' },
  { id: 4, empresaId: null, nombre: 'Nulo' }
];

describe('aislamiento de registros por empresa', () => {
  it('devuelve exclusivamente registros de la empresa activa', () => {
    expect(filtrarPorEmpresa(registros, '10').map(item => item.id)).toEqual([1]);
    expect(filtrarPorEmpresa(registros, 20).map(item => item.id)).toEqual([2]);
  });
  it('no mezcla registros históricos sin empresa asignada', () => {
    expect(filtrarPorEmpresa(registros, 10).map(item => item.id)).not.toContain(3);
    expect(filtrarPorEmpresa(registros, 10).map(item => item.id)).not.toContain(4);
  });
  it('no devuelve datos cuando no hay empresa activa', () => {
    expect(filtrarPorEmpresa(registros, null)).toEqual([]);
  });
  it('valida pertenencia con IDs numéricos y textuales equivalentes', () => {
    expect(perteneceAEmpresa(registros[0], '10')).toBe(true);
    expect(perteneceAEmpresa(registros[2], 10)).toBe(false);
  });
});
