import { describe, expect, it } from 'vitest';
import { esNombreArchivoSeguro, filtrarCarpetasPorCartera, filtrarDumpPorCartera, puedeAccederRutaEmpresa, puedeMutarRegistroDeEmpresa } from './empresaAccess';

const dump = {
  formatName: 'dexie',
  data: {
    tables: [
      { name: 'empresas', rowCount: 2 },
      { name: 'asientosContables', rowCount: 3 },
      { name: 'empleadosCliente', rowCount: 2 },
      { name: 'eventosFiscales', rowCount: 2 },
      { name: 'miembrosEquipo', rowCount: 1 },
      { name: 'archiveroDocumentos', rowCount: 2 },
    ],
    data: [
      { tableName: 'empresas', rows: [{ id: 1, nombre: 'A' }, { id: 2, nombre: 'B' }] },
      { tableName: 'asientosContables', rows: [
        { id: 'a1', empresaId: 1 }, { id: 'a2', empresaId: 2 }, { id: 'a3' },
      ] },
      { tableName: 'empleadosCliente', rows: [
        { id: 1, empresaId: '1' }, { id: 2 },
      ] },
      { tableName: 'eventosFiscales', rows: [
        { id: 'e1', clientesIds: ['1', '2'], declaradoPor: { '1': true, '2': false } },
        { id: 'e2', clientesIds: ['all'], declaradoPor: {} },
      ] },
      { tableName: 'miembrosEquipo', rows: [{ id: 'jefe', email: 'jefe@local' }] },
      { tableName: 'archiveroDocumentos', rows: [
        { id: 1, empresaId: 1 }, { id: 2, identidadFiscalHash: 'legacy' },
      ] },
    ],
  },
};

describe('aislamiento de cartera P2P', () => {
  it('solo exporta empresas y registros con empresaId asignado', () => {
    const result = filtrarDumpPorCartera(dump, [1]);
    const tables = new Map(result.data.data.map(item => [item.tableName, item.rows]));
    expect(tables.get('empresas')).toEqual([{ id: 1, nombre: 'A' }]);
    expect(tables.get('asientosContables')).toEqual([{ id: 'a1', empresaId: 1 }]);
    expect(tables.get('empleadosCliente')).toEqual([{ id: 1, empresaId: '1' }]);
    expect(tables.get('archiveroDocumentos')).toEqual([{ id: 1, empresaId: 1 }]);
  });

  it('restringe eventos fiscales al conjunto de clientes asignados y omite "all"', () => {
    const result = filtrarDumpPorCartera(dump, [1]);
    const events = result.data.data.find(item => item.tableName === 'eventosFiscales')?.rows;
    expect(events).toEqual([{ id: 'e1', clientesIds: ['1'], declaradoPor: { '1': true } }]);
  });

  it('niega acceso cuando la cartera está vacía y excluye tablas privadas', () => {
    const result = filtrarDumpPorCartera(dump, []);
    expect(result.data.data.every(item => (item.rows || []).length === 0)).toBe(true);
  });

  it('rechaza mutaciones sin empresaId, fuera de cartera o en tablas privadas', () => {
    expect(puedeMutarRegistroDeEmpresa('asientosContables', { empresaId: 1 }, [1])).toBe(true);
    expect(puedeMutarRegistroDeEmpresa('asientosContables', { empresaId: 2 }, [1])).toBe(false);
    expect(puedeMutarRegistroDeEmpresa('empleadosCliente', { id: 1 }, [1])).toBe(false);
    expect(puedeMutarRegistroDeEmpresa('miembrosEquipo', { empresaId: 1 }, [1])).toBe(false);
  });

  it('autoriza la ficha de empresa solo por ID asignado', () => {
    expect(puedeMutarRegistroDeEmpresa('empresas', { id: 1 }, [1])).toBe(true);
    expect(puedeMutarRegistroDeEmpresa('empresas', { id: 2 }, [1])).toBe(false);
  });
});


describe('aislamiento de archivos por cartera', () => {
  const cartera = [{ nombre: 'Cliente Uno', ruc: '1790012345001' }];

  it('autoriza solo rutas dentro de la carpeta RUC o nombre de una empresa asignada', () => {
    expect(puedeAccederRutaEmpresa('1790012345001/Facturas', cartera)).toBe(true);
    expect(puedeAccederRutaEmpresa('Cliente Uno/2026', cartera)).toBe(true);
    expect(puedeAccederRutaEmpresa('Cliente Dos/Facturas', cartera)).toBe(false);
    expect(puedeAccederRutaEmpresa('../Cliente Uno', cartera)).toBe(false);
    expect(puedeAccederRutaEmpresa('1790012345001/../../privado', cartera)).toBe(false);
    expect(puedeAccederRutaEmpresa('', cartera)).toBe(false);
  });

  it('en la raíz solo lista carpetas de clientes asignados y nunca archivos', () => {
    const nodes = [
      { name: '1790012345001', kind: 'directory' },
      { name: 'Cliente Dos', kind: 'directory' },
      { name: 'balance.pdf', kind: 'file' },
    ];
    expect(filtrarCarpetasPorCartera(nodes, cartera)).toEqual([nodes[0]]);
  });

  it('rechaza nombres de archivo con separadores o traversal', () => {
    expect(esNombreArchivoSeguro('balance.pdf')).toBe(true);
    expect(esNombreArchivoSeguro('../balance.pdf')).toBe(false);
    expect(esNombreArchivoSeguro('subdir/balance.pdf')).toBe(false);
    expect(esNombreArchivoSeguro('')).toBe(false);
  });
});
