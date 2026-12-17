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

describe('cartera de cinco empresas independientes A–E', () => {
  const cartera = ['A', 'B', 'C', 'D', 'E'].map((nombre, index) => ({
    id: index + 1,
    empresaId: String(index + 1),
    nombre
  }));

  it('al cambiar de empresa solo devuelve los registros de esa empresa', () => {
    const movimientos = cartera.flatMap((empresa) => [
      { id: empresa.empresaId + '-banco', empresaId: empresa.empresaId, modulo: 'banco' },
      { id: empresa.empresaId + '-libro', empresaId: empresa.empresaId, modulo: 'libro' },
      { id: empresa.empresaId + '-inventario', empresaId: empresa.empresaId, modulo: 'inventario' },
      { id: empresa.empresaId + '-archivo', empresaId: empresa.empresaId, modulo: 'archivos' }
    ]);

    for (const empresa of cartera) {
      const visibles = filtrarPorEmpresa(movimientos, empresa.id);
      expect(visibles).toHaveLength(4);
      expect(new Set(visibles.map(row => row.empresaId))).toEqual(new Set([empresa.empresaId]));
      expect(visibles.every(row => row.id.startsWith(empresa.empresaId + '-'))).toBe(true);
    }
  });

  it('no permite que registros sin empresa o de otra empresa entren en la vista activa', () => {
    const movimientos = [
      { id: 'a1', empresaId: '1' },
      { id: 'b1', empresaId: '2' },
      { id: 'c1', empresaId: '3' },
      { id: 'd1', empresaId: '4' },
      { id: 'e1', empresaId: '5' },
      { id: 'legacy', empresaId: undefined },
      { id: 'null', empresaId: null }
    ];

    expect(filtrarPorEmpresa(movimientos, '3').map(row => row.id)).toEqual(['c1']);
    expect(filtrarPorEmpresa(movimientos, undefined)).toEqual([]);
  });

  it('no considera intercambiables empresas con nombres parecidos pero IDs distintos', () => {
    const registrosSimilares = [
      { id: 'uno', empresaId: '1', nombre: 'Comercial Loja' },
      { id: 'dos', empresaId: '2', nombre: 'Comercial Loja S.A.' }
    ];
    expect(filtrarPorEmpresa(registrosSimilares, '1').map(row => row.id)).toEqual(['uno']);
    expect(perteneceAEmpresa(registrosSimilares[1], '1')).toBe(false);
  });
});

describe('identidad única de empresa por RUC', () => {
  it('detecta duplicados aunque el RUC esté escrito con separadores', async () => {
    const { buscarEmpresaDuplicadaPorRuc } = await import('./empresaScope');
    const empresas = [{ id: 1, ruc: '1790012345001' }, { id: 2, ruc: '099-123456-7001' }];
    expect(buscarEmpresaDuplicadaPorRuc(empresas, '179-0012345-001')?.id).toBe(1);
  });

  it('permite actualizar el RUC de la misma empresa y permite empresas sin RUC', async () => {
    const { buscarEmpresaDuplicadaPorRuc } = await import('./empresaScope');
    const empresas = [{ id: 1, ruc: '1790012345001' }];
    expect(buscarEmpresaDuplicadaPorRuc(empresas, '179-0012345-001', 1)).toBeUndefined();
    expect(buscarEmpresaDuplicadaPorRuc(empresas, '', 2)).toBeUndefined();
  });
});
