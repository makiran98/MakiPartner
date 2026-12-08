import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { validateExternalPin } = require('./p2pAuth.cjs');

describe('validación de PIN externo P2P', () => {
  it('rechaza el acceso remoto cuando el servidor no tiene PIN configurado', () => {
    expect(validateExternalPin(undefined, '1234')).toEqual({
      ok: false,
      reason: 'PIN_NOT_CONFIGURED',
    });
  });

  it('rechaza PIN vacío o ausente', () => {
    expect(validateExternalPin('1234', '')).toEqual({
      ok: false,
      reason: 'PIN_REQUIRED',
    });
  });

  it('acepta únicamente el PIN configurado', () => {
    expect(validateExternalPin('  1234  ', '1234').ok).toBe(true);
    expect(validateExternalPin('1234', '9999')).toEqual({
      ok: false,
      reason: 'PIN_INVALID',
    });
  });
});
