import { describe, expect, it } from 'vitest';
import {
  conciliarMovimientos,
  convertirACentavos,
  filtrarMovimientosAlPeriodoBancario,
  normalizarFechaConciliacion,
  validarGrupoConciliacion,
} from './bankReconciliationEngine';

describe('normalizarFechaConciliacion', () => {
  it('normaliza fechas ecuatorianas y fechas ISO', () => {
    expect(normalizarFechaConciliacion('07/12/2026')).toBe('2026-12-07');
    expect(normalizarFechaConciliacion('2026-12-07')).toBe('2026-12-07');
  });

  it('rechaza fechas imposibles', () => {
    expect(normalizarFechaConciliacion('31/02/2026')).toBeNull();
    expect(normalizarFechaConciliacion('texto')).toBeNull();
  });

  it('convierte fechas seriales de Excel', () => {
    expect(normalizarFechaConciliacion(45292)).toBe('2024-01-01');
  });
});

describe('convertirACentavos', () => {
  it('interpreta separadores latinos e internacionales', () => {
    expect(convertirACentavos('1.250,50')).toBe(125050);
    expect(convertirACentavos('1,250.50')).toBe(125050);
    expect(convertirACentavos('1250,50')).toBe(125050);
  });

  it('interpreta miles y negativos', () => {
    expect(convertirACentavos('1,250')).toBe(125000);
    expect(convertirACentavos('(25,50)')).toBe(-2550);
    expect(convertirACentavos('-25.50')).toBe(-2550);
  });

  it('no convierte texto vacío o inválido en cero', () => {
    expect(convertirACentavos('')).toBeNull();
    expect(convertirACentavos('no es un importe')).toBeNull();
  });
});

describe('filtrarMovimientosAlPeriodoBancario', () => {
  const movimiento = (id: string, fecha: string, monto = 10) => ({
    id, fecha, monto, referencia: id, descripcion: id,
  });

  it('usa el período bancario más una tolerancia de tres días', () => {
    const resultado = filtrarMovimientosAlPeriodoBancario(
      [
        movimiento('b1', '10/07/2026'),
        movimiento('b2', '25/07/2026'),
      ],
      [
        movimiento('c-4-dias-antes', '06/07/2026'),
        movimiento('c-3-dias-antes', '07/07/2026'),
        movimiento('c-dentro', '15/07/2026'),
        movimiento('c-3-dias-despues', '28/07/2026'),
        movimiento('c-4-dias-despues', '29/07/2026'),
      ],
    );

    expect(resultado.periodoDesde).toBe('2026-07-10');
    expect(resultado.periodoHasta).toBe('2026-07-25');
    expect(resultado.fechaMinimaPermitida).toBe('2026-07-07');
    expect(resultado.fechaMaximaPermitida).toBe('2026-07-28');
    expect(resultado.movimientosIncluidos.map(item => item.id)).toEqual([
      'c-3-dias-antes',
      'c-dentro',
      'c-3-dias-despues',
    ]);
    expect(resultado.movimientosFueraDePeriodo.map(item => item.id)).toEqual([
      'c-4-dias-antes',
      'c-4-dias-despues',
    ]);
  });

  it('conserva movimientos contables sin fecha para revisión manual', () => {
    const resultado = filtrarMovimientosAlPeriodoBancario(
      [movimiento('b1', '10/07/2026')],
      [
        movimiento('c1', '10/07/2026'),
        movimiento('sin-fecha', 'fecha desconocida'),
      ],
    );

    expect(resultado.movimientosIncluidos.map(item => item.id)).toEqual(['c1', 'sin-fecha']);
    expect(resultado.movimientosFueraDePeriodo).toHaveLength(0);
  });

  it('no excluye movimientos si el estado bancario no contiene fechas interpretables', () => {
    const ledger = [
      movimiento('c1', '01/01/2026'),
      movimiento('c2', '01/07/2026'),
    ];
    const resultado = filtrarMovimientosAlPeriodoBancario(
      [movimiento('b1', 'fecha desconocida')],
      ledger,
    );

    expect(resultado.periodoDesde).toBeNull();
    expect(resultado.movimientosIncluidos).toEqual(ledger);
    expect(resultado.movimientosFueraDePeriodo).toHaveLength(0);
  });
});

describe('conciliarMovimientos', () => {
  const banco = (id: string, fecha: string, monto: number, referencia = '', descripcion = '') => ({
    id, fecha, monto, referencia, descripcion,
  });
  const contable = (id: string, fecha: string, monto: number, referencia = '', descripcion = '') => ({
    id, fecha, monto, referencia, descripcion,
  });

  it('reconoce coincidencia exacta de importe y fecha', () => {
    const result = conciliarMovimientos(
      [banco('b1', '01/07/2026', 150.25, 'TRF-100', 'Transferencia cliente')],
      [contable('c1', '2026-07-01', 150.25, 'TRF-100', 'Transferencia cliente')],
    );

    expect(result).toHaveLength(1);
    expect(result[0].estado).toBe('perfecto');
    expect(result[0].confianza).toBe('alta');
  });

  it('permite diferencia de fecha dentro de la tolerancia sin ocultarla', () => {
    const result = conciliarMovimientos(
      [banco('b1', '08/07/2026', -500, 'CHQ-055', 'Pago proveedor')],
      [contable('c1', '05/07/2026', -500, 'CHQ-055', 'Pago proveedor')],
    );

    expect(result[0].estado).toBe('parcial');
    expect(result[0].diferenciaDias).toBe(3);
  });

  it('no concilia importes diferentes aunque sus fechas coincidan', () => {
    const result = conciliarMovimientos(
      [banco('b1', '01/07/2026', -500)],
      [contable('c1', '01/07/2026', -499.99)],
    );

    expect(result).toHaveLength(2);
    expect(result.every(item => item.estado === 'no_registrado')).toBe(true);
  });

  it('no concilia movimientos fuera de la tolerancia de fechas', () => {
    const result = conciliarMovimientos(
      [banco('b1', '10/07/2026', 100)],
      [contable('c1', '01/07/2026', 100)],
    );

    expect(result).toHaveLength(2);
  });

  it('deja para revisión los candidatos indistinguibles', () => {
    const result = conciliarMovimientos(
      [banco('b1', '01/07/2026', 100)],
      [
        contable('c1', '01/07/2026', 100),
        contable('c2', '01/07/2026', 100),
      ],
    );

    expect(result).toHaveLength(1);
    expect(result[0].estado).toBe('por_revisar');
    expect(result[0].candidatosContables).toEqual(['c1', 'c2']);
  });

  it('no reutiliza el mismo asiento para dos movimientos bancarios', () => {
    const result = conciliarMovimientos(
      [
        banco('b1', '01/07/2026', 100),
        banco('b2', '01/07/2026', 100),
      ],
      [contable('c1', '01/07/2026', 100)],
    );

    expect(result.filter(item => item.estado === 'perfecto')).toHaveLength(1);
    expect(result.filter(item => item.estado === 'no_registrado')).toHaveLength(1);
  });

  it('elige el candidato con referencia coincidente cuando hay importes repetidos', () => {
    const result = conciliarMovimientos(
      [banco('b1', '01/07/2026', 100, 'TRF-002', 'Transferencia')],
      [
        contable('c1', '01/07/2026', 100, 'TRF-001', 'Transferencia'),
        contable('c2', '01/07/2026', 100, 'TRF-002', 'Transferencia'),
      ],
    );

    const match = result.find(item => item.banco?.id === 'b1');
    expect(match?.estado).toBe('perfecto');
    expect(match?.contabilidad?.id).toBe('c2');
    expect(result).toHaveLength(2);
    expect(result.some(item =>
      item.contabilidad?.id === 'c1' && item.estado === 'no_registrado'
    )).toBe(true);
  });
});


describe('conciliaciones agrupadas', () => {
  const banco = (id: string, fecha: string, monto: number) => ({ id, fecha, monto });
  const contable = (id: string, fecha: string, monto: number) => ({ id, fecha, monto });

  it('reconoce un movimiento bancario cubierto por dos líneas contables', () => {
    const result = conciliarMovimientos(
      [banco('b1', '01/07/2026', 300)],
      [
        contable('c1', '01/07/2026', 100),
        contable('c2', '02/07/2026', 200),
      ],
    );

    expect(result).toHaveLength(1);
    expect(result[0].tipoCoincidencia).toBe('uno_a_varios');
    expect(result[0].estado).toBe('parcial');
    expect(result[0].contabilidadesRelacionadas?.map(item => item.id)).toEqual(['c1', 'c2']);
  });

  it('reconoce dos movimientos bancarios cubiertos por una línea contable', () => {
    const result = conciliarMovimientos(
      [
        banco('b1', '01/07/2026', -100),
        banco('b2', '02/07/2026', -200),
      ],
      [contable('c1', '02/07/2026', -300)],
    );

    expect(result).toHaveLength(1);
    expect(result[0].tipoCoincidencia).toBe('varios_a_uno');
    expect(result[0].estado).toBe('parcial');
    expect(result[0].bancosRelacionados?.map(item => item.id)).toEqual(['b1', 'b2']);
  });

  it('permite agrupar hasta tres movimientos sin mezclar débitos y créditos', () => {
    const result = conciliarMovimientos(
      [banco('b1', '01/07/2026', 300)],
      [
        contable('c1', '01/07/2026', 100),
        contable('c2', '01/07/2026', 100),
        contable('c3', '01/07/2026', 100),
      ],
    );

    expect(result).toHaveLength(1);
    expect(result[0].contabilidadesRelacionadas).toHaveLength(3);
    expect(result[0].tipoCoincidencia).toBe('uno_a_varios');
  });

  it('no fuerza un grupo cuando existen varias combinaciones exactas', () => {
    const result = conciliarMovimientos(
      [banco('b1', '01/07/2026', 300)],
      [
        contable('c1', '01/07/2026', 100),
        contable('c2', '01/07/2026', 200),
        contable('c3', '01/07/2026', 150),
        contable('c4', '01/07/2026', 150),
      ],
    );

    expect(result.every(item => item.estado !== 'perfecto')).toBe(true);
    expect(result.some(item => item.estado === 'por_revisar')).toBe(true);
  });

  it('no mezcla movimientos con signos opuestos para completar un grupo', () => {
    const result = conciliarMovimientos(
      [banco('b1', '01/07/2026', 100)],
      [
        contable('c1', '01/07/2026', 150),
        contable('c2', '01/07/2026', -50),
      ],
    );

    expect(result.some(item => item.tipoCoincidencia === 'uno_a_varios')).toBe(false);
  });
});


describe('validarGrupoConciliacion', () => {
  const movimiento = (id: string, monto: number) => ({
    id,
    fecha: '01/07/2026',
    referencia: id,
    descripcion: 'Movimiento de prueba',
    monto,
  });

  it('permite confirmar uno a varios cuando la suma en centavos coincide', () => {
    const resultado = validarGrupoConciliacion(
      'uno_a_varios',
      [movimiento('b1', 300)],
      [movimiento('c1', 100), movimiento('c2', 200)],
    );
    expect(resultado.valido).toBe(true);
    expect(resultado.totalBancoCentavos).toBe(30000);
    expect(resultado.totalContableCentavos).toBe(30000);
  });

  it('marca fechas coincidentes cuando todas las partidas comparten la misma fecha', () => {
    const resultado = validarGrupoConciliacion(
      'uno_a_varios',
      [movimiento('b1', 300)],
      [
        movimiento('c1', 100),
        { ...movimiento('c2', 200), fecha: '01/07/2026' },
      ],
    );
    expect(resultado.valido).toBe(true);
    expect(resultado.fechasCoinciden).toBe(true);
  });

  it('no califica como perfecto un grupo confirmado con fechas distintas', () => {
    const resultado = validarGrupoConciliacion(
      'uno_a_varios',
      [movimiento('b1', 300)],
      [
        movimiento('c1', 100),
        { ...movimiento('c2', 200), fecha: '02/07/2026' },
      ],
    );
    expect(resultado.valido).toBe(true);
    expect(resultado.fechasCoinciden).toBe(false);
    expect(resultado.mensaje).toContain('diferencias de fecha');
  });

  it('permite confirmar varios a uno cuando la suma en centavos coincide', () => {
    const resultado = validarGrupoConciliacion(
      'varios_a_uno',
      [movimiento('b1', -100), movimiento('b2', -200)],
      [movimiento('c1', -300)],
    );
    expect(resultado.valido).toBe(true);
    expect(resultado.totalBancoCentavos).toBe(-30000);
  });

  it('rechaza grupos cuya suma sea distinta por un centavo', () => {
    const resultado = validarGrupoConciliacion(
      'uno_a_varios',
      [movimiento('b1', 300)],
      [movimiento('c1', 100), movimiento('c2', 199.99)],
    );
    expect(resultado.valido).toBe(false);
    expect(resultado.mensaje).toContain('no coincide');
  });

  it('rechaza una estructura incorrecta para el tipo de grupo', () => {
    const resultado = validarGrupoConciliacion(
      'uno_a_varios',
      [movimiento('b1', 100), movimiento('b2', 200)],
      [movimiento('c1', 300)],
    );
    expect(resultado.valido).toBe(false);
    expect(resultado.mensaje).toContain('estructura');
  });

  it('rechaza importes que no se pueden interpretar', () => {
    const resultado = validarGrupoConciliacion(
      'uno_a_varios',
      [movimiento('b1', 100)],
      [
        movimiento('c1', 50),
        { ...movimiento('c2', 50), monto: 'importe desconocido' },
      ],
    );
    expect(resultado.valido).toBe(false);
    expect(resultado.mensaje).toContain('inválido');
  });
});


describe('detección de posibles movimientos duplicados', () => {
  const mov = (id: string, fecha: string, monto: number, referencia: string, descripcion = 'Transferencia recibida') => ({
    id, fecha, monto, referencia, descripcion,
  });

  it('marca movimientos bancarios repetidos con misma fecha, importe y referencia', () => {
    const result = conciliarMovimientos(
      [
        mov('b1', '01/07/2026', 100, 'TRF-001'),
        mov('b2', '01/07/2026', 100, 'TRF-001'),
      ],
      [mov('c1', '01/07/2026', 100, 'TRF-001')],
    );

    const duplicados = result.filter(item =>
      item.tipoIncidencia === 'posible_duplicado_bancario'
    );
    expect(duplicados).toHaveLength(2);
    expect(duplicados.every(item => item.estado === 'por_revisar')).toBe(true);
    expect(result.some(item => item.estado === 'perfecto')).toBe(false);
  });

  it('marca líneas contables repetidas antes de asignarlas a un movimiento bancario', () => {
    const result = conciliarMovimientos(
      [mov('b1', '01/07/2026', -50, 'CHQ-010', 'Pago proveedor')],
      [
        mov('c1', '01/07/2026', -50, 'CHQ-010', 'Pago proveedor'),
        mov('c2', '01/07/2026', -50, 'CHQ-010', 'Pago proveedor'),
      ],
    );

    expect(result.filter(item =>
      item.tipoIncidencia === 'posible_duplicado_contable'
    )).toHaveLength(2);
    expect(result.every(item => item.estado !== 'perfecto')).toBe(true);
  });

  it('no marca como duplicado si la fecha, importe o referencia son diferentes', () => {
    const result = conciliarMovimientos(
      [
        mov('b1', '01/07/2026', 100, 'TRF-001'),
        mov('b2', '02/07/2026', 100, 'TRF-001'),
        mov('b3', '01/07/2026', 100, 'TRF-002'),
      ],
      [],
    );

    expect(result.some(item => item.tipoIncidencia?.includes('duplicado'))).toBe(false);
  });
});
