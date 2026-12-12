import { describe, expect, it } from 'vitest';
import { tieneRucValidoParaCalendario } from './calendarioAutoSeeder';

describe('validación de RUC para calendario fiscal', () => {
  it('acepta RUC de 13 dígitos con separadores', () => {
    expect(tieneRucValidoParaCalendario('179-001235-0001')).toBe(true);
  });

  it('rechaza RUC vacío, incompleto, de longitud incorrecta o de solo ceros', () => {
    expect(tieneRucValidoParaCalendario('')).toBe(false);
    expect(tieneRucValidoParaCalendario('0000000001')).toBe(false);
    expect(tieneRucValidoParaCalendario('0000000000000')).toBe(false);
    expect(tieneRucValidoParaCalendario('1234567890')).toBe(false);
  });
});
