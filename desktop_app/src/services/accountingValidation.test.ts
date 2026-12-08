import { describe, expect, it } from 'vitest';
import { validarAsientoContable } from './accountingValidation';

const asiento = {
  id: 'a1',
  empresaId: 'empresa-1',
  fecha: '2026-07-01',
  descripcion: 'Asiento de prueba',
  documentoRef: 'FAC-001',
  estado: 'asentado' as const,
  total: 100,
  lineas: [
    { cuentaId: '1', cuentaCodigo: '1.1.01', cuentaNombre: 'Caja', debe: 100, haber: 0 },
    { cuentaId: '2', cuentaCodigo: '4.1.01', cuentaNombre: 'Ventas', debe: 0, haber: 100 },
  ],
};

describe('validarAsientoContable', () => {
  it('acepta un asiento de partida doble correctamente cuadrado', () => {
    const validacion = validarAsientoContable(asiento);
    expect(validacion.valido).toBe(true);
    expect(validacion.sumaDebeCentavos).toBe(10000);
    expect(validacion.sumaHaberCentavos).toBe(10000);
    expect(validacion.diferenciaCentavos).toBe(0);
  });

  it('rechaza una diferencia de un centavo entre Debe y Haber', () => {
    const validacion = validarAsientoContable({
      ...asiento,
      lineas: [
        asiento.lineas[0],
        { ...asiento.lineas[1], haber: 99.99 },
      ],
    });
    expect(validacion.valido).toBe(false);
    expect(validacion.diferenciaCentavos).toBe(1);
  });

  it('rechaza líneas que cargan Debe y Haber simultáneamente', () => {
    const validacion = validarAsientoContable({
      ...asiento,
      lineas: [
        { ...asiento.lineas[0], debe: 50, haber: 50 },
        { ...asiento.lineas[1], debe: 50, haber: 50 },
      ],
      total: 100,
    });
    expect(validacion.valido).toBe(false);
    expect(validacion.errores.some(error => error.includes('simultáneo'))).toBe(true);
  });

  it('rechaza importes negativos, no finitos o con más de dos decimales', () => {
    const negativo = validarAsientoContable({
      ...asiento,
      lineas: [{ ...asiento.lineas[0], debe: -100 }, asiento.lineas[1]],
    });
    const precision = validarAsientoContable({
      ...asiento,
      lineas: [{ ...asiento.lineas[0], debe: 100.001 }, asiento.lineas[1]],
    });
    expect(negativo.valido).toBe(false);
    expect(precision.valido).toBe(false);
  });

  it('rechaza un total declarado distinto de la suma del Debe', () => {
    const validacion = validarAsientoContable({ ...asiento, total: 99 });
    expect(validacion.valido).toBe(false);
    expect(validacion.errores.some(error => error.includes('total declarado'))).toBe(true);
  });

  it('rechaza asientos sin empresa, sin fecha o con menos de dos líneas', () => {
    const validacion = validarAsientoContable({
      ...asiento,
      empresaId: '',
      fecha: '',
      lineas: [asiento.lineas[0]],
    });
    expect(validacion.valido).toBe(false);
    expect(validacion.errores.length).toBeGreaterThanOrEqual(3);
  });
});
