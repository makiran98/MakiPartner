import { describe, expect, it } from 'vitest';
import { ajustarFechaVencimientoSRI } from './calendarioFecha';

describe('ajuste de vencimientos SRI', () => {
  it('mueve sábados y domingos al siguiente día hábil', () => {
    expect(ajustarFechaVencimientoSRI('2027-01-10')).toBe('2027-01-11');
  });

  it('mueve una fecha que coincide con un feriado registrado', () => {
    expect(ajustarFechaVencimientoSRI('2027-01-11', ['2027-01-11'])).toBe('2027-01-12');
  });

  it('usa el último día hábil del mes si el traslado cruza al siguiente mes', () => {
    expect(ajustarFechaVencimientoSRI('2027-01-31')).toBe('2027-01-29');
  });

  it('retrocede más si el último día hábil también es feriado local', () => {
    expect(ajustarFechaVencimientoSRI('2027-01-31', ['2027-01-29'])).toBe('2027-01-28');
  });

  it('conserva una fecha válida en día hábil y no inventa una fecha para entradas inválidas', () => {
    expect(ajustarFechaVencimientoSRI('2027-01-12')).toBe('2027-01-12');
    expect(ajustarFechaVencimientoSRI('fecha-inválida')).toBe('fecha-inválida');
  });
});
