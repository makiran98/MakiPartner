import { describe, expect, it } from 'vitest';
import { construirLibroMayor } from './generalLedger';

const cuenta = {
  id: 'empresa-1-1.1.02',
  empresaId: 'empresa-1',
  codigo: '1.1.02',
  nombre: 'Bancos',
  tipo: 'activo' as const,
  naturaleza: 'deudora' as const,
  nivel: 2,
  padreId: '1.1',
};

const asiento = (
  id: string,
  fecha: string,
  ref: string,
  estado: 'borrador' | 'asentado',
  lineas: Array<{ cuentaId: string; cuentaCodigo: string; cuentaNombre: string; debe: number; haber: number }>,
): any => ({
  id,
  empresaId: 'empresa-1',
  fecha,
  documentoRef: ref,
  descripcion: ref,
  total: lineas.reduce((sum, linea) => sum + linea.debe, 0),
  estado,
  lineas,
});

describe('construirLibroMayor', () => {
  it('ordena los movimientos y calcula saldo acumulado de naturaleza deudora', () => {
    const entries = [
      asiento('a2', '2026-07-02', 'TRF-002', 'asentado', [
        { cuentaId: cuenta.id, cuentaCodigo: '1.1.02.01', cuentaNombre: 'Banco', debe: 0, haber: 30 },
        { cuentaId: 'p', cuentaCodigo: '2.1.01', cuentaNombre: 'Proveedor', debe: 30, haber: 0 },
      ]),
      asiento('a1', '2026-07-01', 'DEP-001', 'asentado', [
        { cuentaId: cuenta.id, cuentaCodigo: '1.1.02.01', cuentaNombre: 'Banco', debe: 100, haber: 0 },
        { cuentaId: 'i', cuentaCodigo: '4.1.01', cuentaNombre: 'Ingreso', debe: 0, haber: 100 },
      ]),
    ];

    const rows = construirLibroMayor(cuenta, entries);
    expect(rows).toHaveLength(2);
    expect(rows[0].asientoId).toBe('a1');
    expect(rows[0].saldoAcumulado).toBe(100);
    expect(rows[0].saldoTipo).toBe('deudor');
    expect(rows[1].saldoAcumulado).toBe(70);
    expect(rows[1].saldoTipo).toBe('deudor');
  });

  it('ordena correctamente fechas DD/MM/YYYY mezcladas con fechas ISO', () => {
    const entries = [
      asiento('a2', '02/07/2026', 'TRF-002', 'asentado', [
        { cuentaId: cuenta.id, cuentaCodigo: cuenta.codigo, cuentaNombre: 'Banco', debe: 0, haber: 30 },
        { cuentaId: 'p', cuentaCodigo: '2.1.01', cuentaNombre: 'Proveedor', debe: 30, haber: 0 },
      ]),
      asiento('a1', '2026-07-01', 'DEP-001', 'asentado', [
        { cuentaId: cuenta.id, cuentaCodigo: cuenta.codigo, cuentaNombre: 'Banco', debe: 100, haber: 0 },
        { cuentaId: 'i', cuentaCodigo: '4.1.01', cuentaNombre: 'Ingreso', debe: 0, haber: 100 },
      ]),
    ];

    const rows = construirLibroMayor(cuenta, entries);
    expect(rows[0].asientoId).toBe('a1');
    expect(rows[1].asientoId).toBe('a2');
    expect(rows[1].saldoAcumulado).toBe(70);
  });

  it('calcula saldo acumulado de naturaleza acreedora', () => {
    const pasivo = { ...cuenta, codigo: '2.1.01', naturaleza: 'acreedora' as const };
    const entries = [
      asiento('a1', '2026-07-01', 'FAC-001', 'asentado', [
        { cuentaId: pasivo.id, cuentaCodigo: pasivo.codigo, cuentaNombre: 'Proveedores', debe: 0, haber: 200 },
        { cuentaId: 'g', cuentaCodigo: '6.1.01', cuentaNombre: 'Gasto', debe: 200, haber: 0 },
      ]),
      asiento('a2', '2026-07-02', 'PAG-001', 'asentado', [
        { cuentaId: pasivo.id, cuentaCodigo: pasivo.codigo, cuentaNombre: 'Proveedores', debe: 50, haber: 0 },
        { cuentaId: 'b', cuentaCodigo: '1.1.02', cuentaNombre: 'Banco', debe: 0, haber: 50 },
      ]),
    ];

    const rows = construirLibroMayor(pasivo, entries);
    expect(rows[0].saldoTipo).toBe('acreedor');
    expect(rows[0].saldoAcumulado).toBe(200);
    expect(rows[1].saldoTipo).toBe('acreedor');
    expect(rows[1].saldoAcumulado).toBe(150);
  });

  it('excluye borradores del libro mayor', () => {
    const entries = [
      asiento('a1', '2026-07-01', 'BOR-001', 'borrador', [
        { cuentaId: cuenta.id, cuentaCodigo: cuenta.codigo, cuentaNombre: 'Banco', debe: 100, haber: 0 },
        { cuentaId: 'i', cuentaCodigo: '4.1.01', cuentaNombre: 'Ingreso', debe: 0, haber: 100 },
      ]),
    ];
    expect(construirLibroMayor(cuenta, entries)).toHaveLength(0);
  });

  it('marca las líneas pertenecientes a un asiento antiguo descuadrado', () => {
    const entries = [
      asiento('a1', '2026-07-01', 'OLD-001', 'asentado', [
        { cuentaId: cuenta.id, cuentaCodigo: cuenta.codigo, cuentaNombre: 'Banco', debe: 100, haber: 0 },
        { cuentaId: 'i', cuentaCodigo: '4.1.01', cuentaNombre: 'Ingreso', debe: 0, haber: 99 },
      ]),
    ];
    const rows = construirLibroMayor(cuenta, entries);
    expect(rows).toHaveLength(1);
    expect(rows[0].asientoValido).toBe(false);
  });
});
