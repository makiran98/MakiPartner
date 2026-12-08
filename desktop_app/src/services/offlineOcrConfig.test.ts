import { describe, expect, it } from 'vitest';
import { crearRutasOcrOffline } from './offlineOcrConfig';

describe('crearRutasOcrOffline', () => {
  it('genera rutas locales relativas al directorio de la aplicación', () => {
    const rutas = crearRutasOcrOffline('file:///C:/Tecont/resources/app/dist/');
    expect(rutas.workerPath).toBe('file:///C:/Tecont/resources/app/dist/tesseract/worker.min.js');
    expect(rutas.corePath).toBe('file:///C:/Tecont/resources/app/dist/tesseract/core/');
    expect(rutas.langPath).toBe('file:///C:/Tecont/resources/app/dist/tesseract/lang/');
    expect(rutas.workerBlobURL).toBe(false);
    expect(rutas.gzip).toBe(true);
  });

  it('no usa endpoints externos al ejecutar en desarrollo local', () => {
    const rutas = crearRutasOcrOffline('http://localhost:5173/');
    expect(Object.values(rutas).join(' ')).not.toMatch(/https?:\/\/(?!localhost)/i);
    expect(Object.values(rutas).join(' ')).not.toContain('jsdelivr');
  });

  it('admite base sin barra final', () => {
    const rutas = crearRutasOcrOffline('file:///app/dist');
    expect(rutas.langPath).toBe('file:///app/dist/tesseract/lang/');
  });
});
