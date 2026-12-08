export interface OfflineOcrPaths {
  workerPath: string;
  corePath: string;
  langPath: string;
  workerBlobURL: false;
  gzip: true;
}

/**
 * Devuelve exclusivamente rutas locales de recursos OCR incluidos en el
 * instalador. No contiene URL de CDN ni rutas de descarga.
 */
export function crearRutasOcrOffline(baseUrl: string): OfflineOcrPaths {
  const root = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return {
    workerPath: `${root}tesseract/worker.min.js`,
    corePath: `${root}tesseract/core/`,
    langPath: `${root}tesseract/lang/`,
    workerBlobURL: false,
    gzip: true,
  };
}
