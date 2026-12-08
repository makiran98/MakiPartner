/**
 * bankStatementParser.ts — Parser Universal Heurístico de Estados de Cuenta Bancarios
 * Detecta y procesa extractos de Banco Pichincha, Banco Guayaquil, Produbanco,
 * Banco del Pacífico, Cooperativas y formatos bancarios internacionales (CSV / TXT / Excel).
 */

import { crearRutasOcrOffline } from './offlineOcrConfig';
import * as XLSX from 'xlsx'

export interface MovimientoBancarioParsed {
  id: string
  fecha: string
  referencia: string
  descripcion: string
  monto: number // Positivo = Abono/Depósito, Negativo = Débito/Egreso
  saldo?: number
  esGastoBancario: boolean
  bancoDetectado: string
  cuentaCodigo?: string
  cuentaNombre?: string
}

export interface DiscrepanciaSaldo {
  movimientoId: string
  fecha: string
  saldoEsperado: number
  saldoDocumento: number
  diferencia: number
}

export interface ValidacionSaldos {
  validable: boolean
  consistente: boolean
  movimientosConSaldo: number
  saldoInicialInferido?: number
  saldoFinalDocumento?: number
  discrepancias: DiscrepanciaSaldo[]
  metodo: 'saldo posterior al movimiento' | 'saldo posterior al movimiento con acumulación de filas sin saldo'
}

export interface ParseBankStatementResult {
  ok: boolean
  banco: string
  totalMovimientos: number
  totalDebitos: number
  totalCreditos: number
  movimientos: MovimientoBancarioParsed[]
  advertencias: string[]
  validacionSaldos?: ValidacionSaldos
}

// Palabras clave para detectar gastos y comisiones del banco
const PATRONES_GASTO_BANCARIO = [
  'comision', 'comisión', 'cargo por', 'mantenimiento', 'costo por',
  'transferencia enviada', 'transf interbancaria', 'nota debito', 'nota de debito',
  'nd-', 'tarifa', 'emision cheque', 'emisión chequera', 'retencion iva banco',
  'retencion fuente banco', 'iva comision', 'servicios bancarios', 'spi recibido costo',
  'costo servicio', 'banca web servicio', 'tasa administrativa'
]

/**
 * Normaliza cadenas de texto para búsqueda insensible a acentos y mayúsculas
 */
function normalizar(str: string): string {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}

/**
 * Limpia y parsea números en formato latino (1.250,50) o anglosajón (1,250.50)
 */
function parseMonto(val: any): number {
  if (typeof val === 'number') return Number.isFinite(val) ? Math.round(val * 100) / 100 : 0;
  if (val === null || val === undefined || val === '') return 0;

  let str = String(val).trim();
  const negativoParentesis = /^\(.*\)$/.test(str);
  const negativoInicial = str.startsWith('-');
  const negativoFinal = str.endsWith('-');
  str = str.replace(/[()$€£\s-]/g, '');

  if (str.includes(',') && str.includes('.')) {
    if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      str = str.replace(/,/g, '');
    }
  } else if (str.includes(',')) {
    const decimales = str.length - str.lastIndexOf(',') - 1;
    str = decimales === 3 ? str.replace(/,/g, '') : str.replace(',', '.');
  } else if (str.includes('.')) {
    const decimales = str.length - str.lastIndexOf('.') - 1;
    if (decimales === 3) str = str.replace(/\./g, '');
  }

  const num = Number(str);
  if (!Number.isFinite(num)) return 0;
  const redondeado = Math.round(num * 100) / 100;
  return negativoParentesis || negativoInicial || negativoFinal ? -Math.abs(redondeado) : redondeado;
}

/**
 * Normaliza fechas variadas (DD/MM/YYYY, YYYY-MM-DD, DD-MM-YYYY)
 */
function parseFecha(val: any): string {
  if (!val) return ''
  if (val instanceof Date) {
    const d = String(val.getDate()).padStart(2, '0')
    const m = String(val.getMonth() + 1).padStart(2, '0')
    const y = val.getFullYear()
    return `${d}/${m}/${y}`
  }
  const s = String(val).trim()
  // ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const parts = s.substring(0, 10).split('-')
    return `${parts[2]}/${parts[1]}/${parts[0]}`
  }
  // DD/MM/YYYY o DD-MM-YYYY
  if (/^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}/.test(s)) {
    return s.replace(/-/g, '/')
  }
  return s
}

/**
 * Determina el banco emisor por contenido o cabeceras
 */
function detectarBanco(texto: string): string {
  const norm = normalizar(texto)
  if (norm.includes('pichincha')) return 'Banco Pichincha'
  if (norm.includes('guayaquil')) return 'Banco Guayaquil'
  if (norm.includes('produbanco') || norm.includes('promerica')) return 'Produbanco'
  if (norm.includes('pacifico') || norm.includes('pacífico')) return 'Banco del Pacífico'
  if (norm.includes('internacional')) return 'Banco Internacional'
  if (norm.includes('bolivariano')) return 'Banco Bolivariano'
  if (norm.includes('austro')) return 'Banco del Austro'
  if (norm.includes('cooperativa') || norm.includes('coop')) return 'Cooperativa de Ahorro y Crédito'
  return 'Extracto Bancario General'
}


function ordinalFecha(fecha: string): number | null {
  const iso = fecha.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const local = fecha.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  let anio = 0;
  let mes = 0;
  let dia = 0;

  if (iso) {
    anio = Number(iso[1]);
    mes = Number(iso[2]);
    dia = Number(iso[3]);
  } else if (local) {
    dia = Number(local[1]);
    mes = Number(local[2]);
    anio = Number(local[3]);
    if (local[3].length === 2) anio += anio >= 50 ? 1900 : 2000;
  } else {
    return null;
  }

  const fechaUtc = new Date(Date.UTC(anio, mes - 1, dia));
  if (
    fechaUtc.getUTCFullYear() !== anio ||
    fechaUtc.getUTCMonth() !== mes - 1 ||
    fechaUtc.getUTCDate() !== dia
  ) return null;
  return Math.floor(fechaUtc.getTime() / (24 * 60 * 60 * 1000));
}

/**
 * Comprueba la continuidad de los saldos después de cada movimiento.
 * Se calcula un saldo inicial inferido a partir del primer movimiento, no se
 * presume que el estado haya informado el saldo inicial explícitamente.
 */
export function validarContinuidadSaldos(
  movimientos: MovimientoBancarioParsed[],
): ValidacionSaldos | undefined {
  const ordenados = movimientos
    .map((movimiento, indice) => ({
      movimiento,
      indice,
      ordinal: ordinalFecha(movimiento.fecha),
      montoCentavos: Math.round(Number(movimiento.monto) * 100),
      saldoCentavos: typeof movimiento.saldo === 'number' && Number.isFinite(movimiento.saldo)
        ? Math.round(movimiento.saldo * 100)
        : null,
    }))
    .filter((fila): fila is typeof fila & { ordinal: number } =>
      fila.ordinal !== null && Number.isFinite(fila.montoCentavos)
    )
    .sort((a, b) => a.indice - b.indice);

  const observacionesSaldo = ordenados.filter(fila => fila.saldoCentavos !== null);
  if (observacionesSaldo.length < 2) return undefined;

  // Algunos bancos exportan movimientos del más reciente al más antiguo.
  // Se mantiene el orden original cuando es ascendente y se invierte la
  // secuencia completa cuando las fechas indican un orden descendente.
  const primero = ordenados[0];
  const ultimo = ordenados[ordenados.length - 1];
  const secuencia = ultimo.ordinal < primero.ordinal
    ? [...ordenados].reverse()
    : ordenados;

  const primeraObservacionIndex = secuencia.findIndex(fila => fila.saldoCentavos !== null);
  const primeraObservacion = secuencia[primeraObservacionIndex];
  const saldoPrimero = primeraObservacion.saldoCentavos as number;

  // Saldo de apertura inferido restando todos los movimientos hasta la
  // primera fila que informa saldo, no solo el importe de esa fila.
  const movimientosAntesDelPrimerSaldo = secuencia
    .slice(0, primeraObservacionIndex + 1)
    .reduce((total, fila) => total + fila.montoCentavos, 0);
  const saldoInicialCentavos = saldoPrimero - movimientosAntesDelPrimerSaldo;

  let ultimoSaldoObservado = saldoPrimero;
  let movimientosDesdeUltimoSaldo = 0;
  const discrepancias: DiscrepanciaSaldo[] = [];

  for (let i = primeraObservacionIndex + 1; i < secuencia.length; i++) {
    const fila = secuencia[i];
    movimientosDesdeUltimoSaldo += fila.montoCentavos;

    if (fila.saldoCentavos === null) continue;

    const saldoEsperadoCentavos = ultimoSaldoObservado + movimientosDesdeUltimoSaldo;
    const diferenciaCentavos = fila.saldoCentavos - saldoEsperadoCentavos;

    if (diferenciaCentavos !== 0) {
      discrepancias.push({
        movimientoId: fila.movimiento.id,
        fecha: fila.movimiento.fecha,
        saldoEsperado: saldoEsperadoCentavos / 100,
        saldoDocumento: fila.saldoCentavos / 100,
        diferencia: diferenciaCentavos / 100,
      });
    }

    ultimoSaldoObservado = fila.saldoCentavos;
    movimientosDesdeUltimoSaldo = 0;
  }

  const ultimaObservacion = [...secuencia].reverse().find(fila => fila.saldoCentavos !== null);

  return {
    validable: true,
    consistente: discrepancias.length === 0,
    movimientosConSaldo: observacionesSaldo.length,
    saldoInicialInferido: saldoInicialCentavos / 100,
    saldoFinalDocumento: ultimaObservacion?.saldoCentavos !== null && ultimaObservacion?.saldoCentavos !== undefined
      ? ultimaObservacion.saldoCentavos / 100
      : undefined,
    discrepancias,
    metodo: 'saldo posterior al movimiento con acumulación de filas sin saldo',
  };
}


export interface FragmentoTextoPdf {
  texto: string;
  x: number;
  y: number;
  ancho: number;
}

export interface LineaTextoPdf {
  y: number;
  fragmentos: FragmentoTextoPdf[];
  texto: string;
}

/**
 * Agrupa fragmentos de PDF por línea visual usando su coordenada vertical.
 * Conserva las coordenadas horizontales para reconstruir columnas sin aplanar
 * toda la página en una única cadena.
 */
export function agruparItemsTextoPdf(items: any[], toleranciaY = 2.5): LineaTextoPdf[] {
  const fragmentos: FragmentoTextoPdf[] = items
    .filter(item => typeof item?.str === 'string' && item.str.trim().length > 0)
    .map(item => {
      const transform = item.transform;
      const tieneCoordenadas = Array.isArray(transform) && transform.length >= 6;
      return {
        texto: item.str.trim(),
        x: tieneCoordenadas ? Number(transform[4]) : Number.NaN,
        y: tieneCoordenadas ? Number(transform[5]) : Number.NaN,
        ancho: Number(item.width ?? 0),
      };
    })
    .filter(item => Number.isFinite(item.x) && Number.isFinite(item.y))
    .sort((a, b) => b.y - a.y || a.x - b.x);

  const lineas: LineaTextoPdf[] = [];
  for (const fragmento of fragmentos) {
    let linea = lineas.find(item => Math.abs(item.y - fragmento.y) <= toleranciaY);
    if (!linea) {
      linea = { y: fragmento.y, fragmentos: [], texto: '' };
      lineas.push(linea);
    }
    linea.fragmentos.push(fragmento);
    linea.y = linea.fragmentos.reduce((total, item) => total + item.y, 0) / linea.fragmentos.length;
  }

  return lineas
    .map(linea => {
      const ordenados = [...linea.fragmentos].sort((a, b) => a.x - b.x);
      return {
        y: linea.y,
        fragmentos: ordenados,
        texto: ordenados.map(item => item.texto).join(' '),
      };
    })
    .sort((a, b) => b.y - a.y);
}

/**
 * Asigna fragmentos de una línea PDF a las columnas conocidas por su
 * proximidad horizontal. Esta función pura permite probar la reconstrucción
 * sin abrir un documento PDF real.
 */
export function reconstruirCeldasPdf(
  linea: LineaTextoPdf,
  columnas: Array<{ nombre: string; x: number }>,
): string[] {
  const celdas = new Map<string, string[]>();
  for (const fragmento of linea.fragmentos) {
    let columnaCercana = columnas[0];
    if (!columnaCercana) return [];
    let menorDistancia = Math.abs(fragmento.x - columnaCercana.x);
    for (const columna of columnas.slice(1)) {
      const distancia = Math.abs(fragmento.x - columna.x);
      if (distancia < menorDistancia) {
        menorDistancia = distancia;
        columnaCercana = columna;
      }
    }
    const lista = celdas.get(columnaCercana.nombre) || [];
    lista.push(fragmento.texto);
    celdas.set(columnaCercana.nombre, lista);
  }
  return columnas.map(columna => (celdas.get(columna.nombre) || []).join(' ').trim());
}

/**
 * Tesseract.js 6/7 devuelve las cajas dentro de bloques cuando se solicita
 * explícitamente el formato blocks. Se aplanan párrafos, líneas y palabras.
 */
export function extraerPalabrasDesdeBloquesOcr(bloques: unknown): Array<{
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}> {
  const palabras: Array<{
    text: string;
    bbox: { x0: number; y0: number; x1: number; y1: number };
  }> = [];
  if (!Array.isArray(bloques)) return palabras;
  for (const bloque of bloques) {
    const parrafos = Array.isArray((bloque as any)?.paragraphs) ? (bloque as any).paragraphs : [];
    for (const parrafo of parrafos) {
      const lineas = Array.isArray(parrafo?.lines) ? parrafo.lines : [];
      for (const linea of lineas) {
        const palabrasLinea = Array.isArray(linea?.words) ? linea.words : [];
        for (const palabra of palabrasLinea) {
          if (palabra?.text && palabra?.bbox) {
            palabras.push({ text: String(palabra.text), bbox: palabra.bbox });
          }
        }
      }
    }
  }
  return palabras;
}
/**
 * Convierte las cajas de palabras de Tesseract a las coordenadas PDF usadas
 * por el reconstruidor de columnas. Tesseract usa origen arriba-izquierda;
 * el parser PDF trabaja con origen abajo-izquierda.
 */
export function convertirPalabrasOcrEnLineasPdf(
  palabras: Array<{
    text?: string;
    bbox?: { x0: number; y0: number; x1: number; y1: number };
  }>,
  altoPagina: number,
): LineaTextoPdf[] {
  if (!Number.isFinite(altoPagina) || altoPagina <= 0) return [];

  const items = palabras.map(palabra => {
    const bbox = palabra.bbox;
    const texto = String(palabra.text || '').trim();
    if (!bbox || !texto) return null;
    if (![bbox.x0, bbox.y0, bbox.x1, bbox.y1].every(Number.isFinite)) return null;
    if (bbox.x1 <= bbox.x0 || bbox.y1 <= bbox.y0) return null;

    return {
      str: texto,
      width: bbox.x1 - bbox.x0,
      transform: [1, 0, 0, 1, bbox.x0, altoPagina - bbox.y1],
    };
  }).filter(Boolean);

  const toleranciaLinea = Math.max(8, Math.min(16, altoPagina * 0.006));
  return agruparItemsTextoPdf(items, toleranciaLinea);
}

let trabajadorOcrPdf: Promise<any> | null = null;

async function obtenerTrabajadorOcrPdf(): Promise<any> {
  if (!trabajadorOcrPdf) {
    trabajadorOcrPdf = (async () => {
      if (typeof window === 'undefined' || typeof document === 'undefined') {
        throw new Error('El OCR local requiere el entorno de escritorio.');
      }

      const { createWorker } = await import('tesseract.js');
      const baseUrl = new URL(import.meta.env.BASE_URL, window.location.href).href;
      const rutas = crearRutasOcrOffline(baseUrl);

      // Todos los recursos apuntan al protocolo local maki:// o al servidor
      // local de Vite. No se define ninguna URL CDN como alternativa.
      return createWorker('spa', 1, rutas);
    })();
  }

  try {
    return await trabajadorOcrPdf;
  } catch (error) {
    trabajadorOcrPdf = null;
    throw error;
  }
}

async function extraerLineasOcrPaginaPdf(
  pagina: any,
): Promise<{ lineas: LineaTextoPdf[]; confianza: number }> {
  const viewportBase = pagina.getViewport({ scale: 1 });
  const dimensionMayor = Math.max(viewportBase.width, viewportBase.height);
  const escala = Math.min(2, 2800 / dimensionMayor);
  const viewport = pagina.getViewport({ scale: escala });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);

  try {
    const contexto = canvas.getContext('2d', { alpha: false });
    if (!contexto) throw new Error('No se pudo crear el lienzo para leer el PDF.');
    contexto.fillStyle = '#ffffff';
    contexto.fillRect(0, 0, canvas.width, canvas.height);

    await pagina.render({ canvasContext: contexto, viewport }).promise;
    const worker = await obtenerTrabajadorOcrPdf();
    const resultado = await worker.recognize(canvas, {}, { blocks: true });
    const palabras = extraerPalabrasDesdeBloquesOcr(resultado?.data?.blocks);

    return {
      lineas: convertirPalabrasOcrEnLineasPdf(palabras, canvas.height),
      confianza: Number(resultado?.data?.confidence ?? 0),
    };
  } finally {
    // Libera la memoria de páginas escaneadas grandes antes de continuar.
    canvas.width = 0;
    canvas.height = 0;
  }
}

const MAX_PAGINAS_OCR_PDF = 30;

/** Evita procesar más de N páginas escaneadas, incluso si el OCR no reconoce texto. */
export function puedeProcesarPaginaConOcr(intentos: number, maximo = MAX_PAGINAS_OCR_PDF): boolean {
  if (!Number.isFinite(intentos) || !Number.isFinite(maximo)) return false;
  return Math.floor(intentos) >= 0 && Math.floor(intentos) < Math.max(0, Math.floor(maximo));
}

type TipoColumnaPdf =
  | 'Fecha'
  | 'Referencia'
  | 'Descripción'
  | 'Débito'
  | 'Crédito'
  | 'Monto'
  | 'Saldo'
  | 'Código de cuenta'
  | 'Cuenta';

function identificarCabeceraPdf(texto: string): TipoColumnaPdf | null {
  const valor = normalizar(texto);
  if (valor.includes('fecha') || valor === 'date' || valor === 'fec') return 'Fecha';
  if (valor.includes('debito') || valor.includes('cargo') || valor.includes('egreso') || valor.includes('retiro') || valor.includes('cheque') || valor === 'debe') return 'Débito';
  if (valor.includes('credito') || valor.includes('abono') || valor.includes('ingreso') || valor.includes('deposito') || valor.includes('consignacion') || valor === 'haber') return 'Crédito';
  if (valor.includes('saldo')) return 'Saldo';
  if (valor.includes('referencia') || valor.includes('comprobante') || valor.includes('secuencial') || valor.includes('documento') || valor === 'ref' || valor === 'numero' || valor === 'nro') return 'Referencia';
  if (valor.includes('codigo cuenta') || valor.includes('codigo de cuenta') || valor === 'codigo') return 'Código de cuenta';
  if (valor === 'cuenta' || valor.includes('nombre cuenta')) return 'Cuenta';
  if (valor.includes('concepto') || valor.includes('descripcion') || valor.includes('detalle') || valor.includes('movimiento') || valor.includes('beneficiario')) return 'Descripción';
  if (valor.includes('monto') || valor === 'valor' || valor === 'importe' || valor === 'amount') return 'Monto';
  return null;
}

function inferirColumnasPdf(linea: LineaTextoPdf): Array<{ nombre: TipoColumnaPdf; x: number }> {
  const columnas: Array<{ nombre: TipoColumnaPdf; x: number }> = [];
  for (const fragmento of linea.fragmentos) {
    const nombre = identificarCabeceraPdf(fragmento.texto);
    if (!nombre || columnas.some(columna => columna.nombre === nombre)) continue;
    columnas.push({ nombre, x: fragmento.x });
  }
  return columnas.sort((a, b) => a.x - b.x);
}

async function extraerFilasPdf(
  file: File,
  advertencias: string[],
): Promise<{ filas: any[][]; textoCabecera: string }> {
  const pdfjsLib = await import('pdfjs-dist');
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString();

  const buffer = await file.arrayBuffer();
  const tareaPdf = pdfjsLib.getDocument({ data: buffer });
  const documento = await tareaPdf.promise;
  const filas: any[][] = [];
  let columnasActuales: Array<{ nombre: TipoColumnaPdf; x: number }> = [];
  let textoCabecera = '';
  let paginasSinTexto = 0;
  let paginasOcrIntentadas = 0;
  let paginasOcrAplicado = 0;
  let paginasOcrBajaConfianza = 0;
  let errorOcrLocal = '';

  try {
    for (let numeroPagina = 1; numeroPagina <= documento.numPages; numeroPagina++) {
      const pagina = await documento.getPage(numeroPagina);
      const contenido = await pagina.getTextContent();
      let lineas = agruparItemsTextoPdf(contenido.items as any[]);

      // Solo rasteriza páginas sin texto seleccionable. El OCR se ejecuta
      // localmente y nunca envía imágenes del estado bancario a un servidor.
      if (lineas.length === 0) {
        if (!errorOcrLocal && puedeProcesarPaginaConOcr(paginasOcrIntentadas)) {
          paginasOcrIntentadas++;
          try {
            const lecturaOcr = await extraerLineasOcrPaginaPdf(pagina);
            lineas = lecturaOcr.lineas;
            if (lineas.length > 0) {
              paginasOcrAplicado++;
              if (lecturaOcr.confianza < 50) paginasOcrBajaConfianza++;
            } else {
              paginasSinTexto++;
            }
          } catch (error) {
            errorOcrLocal = error instanceof Error ? error.message : 'No se pudo iniciar el motor OCR local.';
            paginasSinTexto++;
          }
        } else {
          paginasSinTexto++;
        }
      }

      if (lineas.length === 0) continue;

      textoCabecera += ' ' + lineas.slice(0, 12).map(linea => linea.texto).join(' ');
      const indiceCabecera = lineas.findIndex(linea => {
        const tipos = inferirColumnasPdf(linea).map(columna => columna.nombre);
        return tipos.includes('Fecha') &&
          (tipos.includes('Monto') || tipos.includes('Débito') || tipos.includes('Crédito'));
      });

      if (indiceCabecera >= 0) {
        const inferidas = inferirColumnasPdf(lineas[indiceCabecera]);
        if (inferidas.length >= 2) {
          columnasActuales = inferidas;
          if (filas.length === 0) {
            filas.push(columnasActuales.map(columna => columna.nombre));
          }
        }
      }

      if (columnasActuales.length < 2) continue;

      const filaInicio = indiceCabecera >= 0 ? indiceCabecera + 1 : 0;
      for (let i = filaInicio; i < lineas.length; i++) {
        const linea = lineas[i];
        if (inferirColumnasPdf(linea).some(columna => columna.nombre === 'Fecha') &&
            (linea.texto.toLowerCase().includes('debito') ||
             linea.texto.toLowerCase().includes('crédito') ||
             linea.texto.toLowerCase().includes('credito') ||
             linea.texto.toLowerCase().includes('monto'))) {
          continue;
        }

        const valores = reconstruirCeldasPdf(linea, columnasActuales);
        const indiceFecha = columnasActuales.findIndex(columna => columna.nombre === 'Fecha');
        const fechaTexto = indiceFecha >= 0 ? valores[indiceFecha] : '';
        if (!fechaTexto || !/^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$|^\d{4}-\d{1,2}-\d{1,2}$/.test(fechaTexto)) {
          continue;
        }
        filas.push(valores);
      }
    }
  } finally {
    await tareaPdf.destroy();
  }

  if (paginasOcrAplicado > 0) {
    advertencias.push(
      `Se aplicó OCR local en ${paginasOcrAplicado} página(s) escaneada(s). Verifica manualmente fechas, referencias e importes antes de aprobar la conciliación.`,
    );
  }

  if (paginasOcrBajaConfianza > 0) {
    advertencias.push(
      `El OCR informó confianza inferior al 50% en ${paginasOcrBajaConfianza} página(s). Revisa esas páginas directamente contra el documento original.`,
    );
  }

  if (paginasSinTexto > 0) {
    const detalleError = errorOcrLocal ? ` Motivo: ${errorOcrLocal}` : '';
    advertencias.push(
      `${paginasSinTexto} página(s) del PDF no pudieron leerse. Comprueba que los recursos OCR estén instalados y que el escaneo sea legible.${detalleError}`,
    );
  }

  if (documento.numPages > MAX_PAGINAS_OCR_PDF && paginasOcrIntentadas >= MAX_PAGINAS_OCR_PDF) {
    advertencias.push(
      `El OCR local está limitado a ${MAX_PAGINAS_OCR_PDF} páginas escaneadas por archivo para controlar el consumo de memoria.`,
    );
  }

  if (filas.length < 2) {
    advertencias.push(
      'No se pudo reconstruir una tabla de movimientos desde el PDF. Comprueba que el documento incluya cabeceras de fecha e importe legibles.',
    );
  }

  return { filas, textoCabecera };
}

/**
 * Parsea un archivo de extracto bancario (CSV, TXT, XLSX o XLS)
 */
export async function parsearEstadoCuentaBancario(file: File): Promise<ParseBankStatementResult> {
  const extension = file.name.split('.').pop()?.toLowerCase() || ''
  const advertencias: string[] = []

  let rawRows: any[][] = []
  let fullTextHeader = file.name

  if (extension === 'pdf') {
    const cabeceraPdf = await file.slice(0, 1024).text();
    if (!cabeceraPdf.includes('%PDF-')) {
      return {
        ok: false,
        banco: 'Desconocido',
        totalMovimientos: 0,
        totalDebitos: 0,
        totalCreditos: 0,
        movimientos: [],
        advertencias: ['El archivo tiene extensión PDF, pero no contiene una cabecera PDF válida.'],
      };
    }
    const resultadoPdf = await extraerFilasPdf(file, advertencias);
    rawRows = resultadoPdf.filas;
    fullTextHeader += ' ' + resultadoPdf.textoCabecera;
    if (rawRows.length < 2) {
      return {
        ok: false,
        banco: detectarBanco(fullTextHeader),
        totalMovimientos: 0,
        totalDebitos: 0,
        totalCreditos: 0,
        movimientos: [],
        advertencias,
      };
    }
  } else if (extension === 'xlsx' || extension === 'xls') {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
    const worksheetName = workbook.SheetNames[0];
    const worksheet = worksheetName ? workbook.Sheets[worksheetName] : undefined;
    if (!worksheet) {
      return { ok: false, banco: 'Desconocido', totalMovimientos: 0, totalDebitos: 0, totalCreditos: 0, movimientos: [], advertencias: ['El archivo Excel está vacío.'] };
    }

    rawRows = XLSX.utils.sheet_to_json(worksheet, {
      header: 1,
      raw: false,
      defval: '',
      blankrows: false,
      dateNF: 'dd/mm/yyyy',
    }) as any[][];
  } else if (extension !== 'csv' && extension !== 'txt') {
    return {
      ok: false,
      banco: 'Desconocido',
      totalMovimientos: 0,
      totalDebitos: 0,
      totalCreditos: 0,
      movimientos: [],
      advertencias: [`Formato .${extension || 'desconocido'} no soportado. Usa XLSX, XLS, CSV o TXT.`],
    };
  } else {
    // Parser CSV / TXT
    const text = await file.text()
    fullTextHeader += ' ' + text.substring(0, 1000)

    const lineas = text.split(/\r?\n/).filter(l => l.trim().length > 0)
    if (lineas.length === 0) {
      return { ok: false, banco: 'Desconocido', totalMovimientos: 0, totalDebitos: 0, totalCreditos: 0, movimientos: [], advertencias: ['El archivo de texto está vacío.'] }
    }

    const firstSample = lineas.slice(0, 5).join('\n')
    const counts = {
      ';': (firstSample.match(/;/g) || []).length,
      ',': (firstSample.match(/,/g) || []).length,
      '\t': (firstSample.match(/\t/g) || []).length,
      '|': (firstSample.match(/\|/g) || []).length,
    }
    const sep = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0]

    rawRows = lineas.map(line => {
      const cols: string[] = []
      let cur = ''
      let inQuotes = false
      for (let i = 0; i < line.length; i++) {
        const c = line[i]
        if (c === '"') {
          if (inQuotes && line[i + 1] === '"') {
            cur += '"'
            i++
          } else {
            inQuotes = !inQuotes
          }
        } else if (c === sep && !inQuotes) {
          cols.push(cur.trim())
          cur = ''
        } else {
          cur += c
        }
      }
      cols.push(cur.trim())
      return cols
    })
  }

  fullTextHeader += ' ' + rawRows.slice(0, 5).flat().join(' ')
  const bancoDetectado = detectarBanco(fullTextHeader)

  // Encontrar fila de encabezados
  let headerIndex = -1
  let colFecha = -1
  let colRef = -1
  let colDesc = -1
  let colDebito = -1
  let colCredito = -1
  let colMonto = -1
  let colSaldo = -1
  let colCuentaCodigo = -1
  let colCuentaNombre = -1

  for (let r = 0; r < Math.min(rawRows.length, 25); r++) {
    const row = rawRows[r]
    for (let c = 0; c < row.length; c++) {
      const cell = normalizar(String(row[c] || ''))
      if (colFecha === -1 && (cell.includes('fecha') || cell.includes('date') || cell === 'fec')) {
        colFecha = c
      }
      if (colRef === -1 && (cell.includes('referencia') || cell.includes('comprobante') || cell.includes('documento') || cell.includes('transaccion') || cell.includes('secuencial') || cell === 'ref' || cell === 'num')) {
        colRef = c
      }
      if (colDesc === -1 && (cell.includes('concepto') || cell.includes('descripcion') || cell.includes('detalle') || cell.includes('movimiento') || cell.includes('beneficiario') || cell.includes('motivo'))) {
        colDesc = c
      }
      if (colDebito === -1 && (cell.includes('debito') || cell.includes('cargo') || cell.includes('egreso') || cell.includes('retiro') || cell === 'debe')) {
        colDebito = c
      }
      if (colCredito === -1 && (cell.includes('credito') || cell.includes('abono') || cell.includes('ingreso') || cell.includes('deposito') || cell === 'haber')) {
        colCredito = c
      }
      if (colMonto === -1 && (cell.includes('monto') || cell === 'valor' || cell === 'importe' || cell === 'amount')) {
        colMonto = c
      }
      if (colSaldo === -1 && cell.includes('saldo')) {
        colSaldo = c
      }
      if (colCuentaCodigo === -1 && (cell.includes('codigo cuenta') || cell.includes('codigo de cuenta') || cell.includes('cuenta codigo') || cell.includes('codigo contable') || cell === 'cod cuenta' || cell === 'codigo')) {
        colCuentaCodigo = c
      }
      if (colCuentaNombre === -1 && (cell === 'cuenta' || cell.includes('nombre cuenta') || cell.includes('nombre de cuenta') || cell.includes('cuenta contable'))) {
        colCuentaNombre = c
      }
    }

    if (colFecha !== -1 && (colDesc !== -1 || colMonto !== -1 || colDebito !== -1 || colCredito !== -1)) {
      headerIndex = r
      break
    }
  }

  // No adivinar posiciones cuando faltan cabeceras: una columna equivocada puede producir cifras falsas.
  if (headerIndex === -1) {
    return {
      ok: false,
      banco: bancoDetectado,
      totalMovimientos: 0,
      totalDebitos: 0,
      totalCreditos: 0,
      movimientos: [],
      advertencias: ['No se identificaron las columnas de fecha y monto/débito/crédito. Se requiere configurar o corregir las cabeceras del archivo; no se asumió una posición por defecto.'],
    };
  }

  const movimientos: MovimientoBancarioParsed[] = []
  let totalDebitos = 0
  let totalCreditos = 0

  for (let r = headerIndex + 1; r < rawRows.length; r++) {
    const row = rawRows[r]
    if (!row || row.length === 0) continue

    const rawFecha = row[colFecha]
    if (!rawFecha) continue
    const fecha = parseFecha(rawFecha)
    if (!fecha || fecha.length < 5) continue

    const referencia = colRef !== -1 && row[colRef] ? String(row[colRef]).trim() : `BCO-${r}`
    const descripcion = colDesc !== -1 && row[colDesc] ? String(row[colDesc]).trim() : 'Movimiento Bancario'

    let monto = 0

    if (colDebito !== -1 && colCredito !== -1) {
      const d = parseMonto(row[colDebito])
      const c = parseMonto(row[colCredito])
      if (d !== 0) {
        monto = -Math.abs(d)
      } else if (c !== 0) {
        monto = Math.abs(c)
      } else {
        continue
      }
    } else if (colDebito !== -1) {
      const d = parseMonto(row[colDebito])
      if (d === 0) continue
      monto = -Math.abs(d)
    } else if (colCredito !== -1) {
      const c = parseMonto(row[colCredito])
      if (c === 0) continue
      monto = Math.abs(c)
    } else if (colMonto !== -1) {
      monto = parseMonto(row[colMonto])
      if (monto === 0) continue
    } else {
      continue
    }

    const saldo = colSaldo !== -1 ? parseMonto(row[colSaldo]) : undefined

    if (monto < 0) totalDebitos += Math.abs(monto)
    else totalCreditos += monto

    // Detectar si es gasto bancario
    const descNorm = normalizar(descripcion)
    const esGastoBancario = monto < 0 && PATRONES_GASTO_BANCARIO.some(p => descNorm.includes(p))

    movimientos.push({
      id: `mov-${file.name}-${file.size}-${file.lastModified}-${r}`,
      fecha,
      referencia,
      descripcion,
      monto,
      saldo,
      esGastoBancario,
      bancoDetectado,
      cuentaCodigo: colCuentaCodigo !== -1 ? String(row[colCuentaCodigo] || '').trim() : undefined,
      cuentaNombre: colCuentaNombre !== -1 ? String(row[colCuentaNombre] || '').trim() : undefined,
    })
  }

  const validacionSaldos = validarContinuidadSaldos(movimientos);
  if (validacionSaldos && !validacionSaldos.consistente) {
    advertencias.push(
      `Se encontraron ${validacionSaldos.discrepancias.length} inconsistencia(s) en la continuidad de saldos. Revisa los saldos de cada movimiento antes de aprobar la conciliación.`,
    );
  }

  return {
    ok: movimientos.length > 0,
    banco: bancoDetectado,
    totalMovimientos: movimientos.length,
    totalDebitos: Math.round(totalDebitos * 100) / 100,
    totalCreditos: Math.round(totalCreditos * 100) / 100,
    movimientos,
    advertencias,
    validacionSaldos,
  }
}


/**
 * Interpreta una exportación de libro mayor y conserva solo las líneas
 * pertenecientes a cuentas bancarias. No acepta un diario completo sin
 * identificación de cuenta, porque podría comparar proveedores/gastos con
 * movimientos del banco por coincidencia accidental de importe.
 */
export async function parsearLibroMayorBancario(file: File): Promise<ParseBankStatementResult> {
  const resultado = await parsearEstadoCuentaBancario(file);
  if (!resultado.ok) return resultado;

  const tieneIdentificadorCuenta = resultado.movimientos.some(
    movimiento => Boolean(movimiento.cuentaCodigo || movimiento.cuentaNombre),
  );

  if (!tieneIdentificadorCuenta) {
    return {
      ...resultado,
      ok: false,
      totalMovimientos: 0,
      totalDebitos: 0,
      totalCreditos: 0,
      movimientos: [],
      advertencias: [
        ...resultado.advertencias,
        'El libro mayor debe incluir Código de cuenta o Cuenta, o debe exportarse filtrado exclusivamente por la cuenta bancaria. No se comparó un diario completo sin identificar la cuenta.',
      ],
    };
  }

  const movimientosBanco = resultado.movimientos.filter(movimiento => {
    const codigo = (movimiento.cuentaCodigo || '').trim();
    const nombre = normalizar(movimiento.cuentaNombre || '');
    return (
      codigo.startsWith('1.1.02') ||
      nombre.includes('banco') ||
      nombre.includes('institucion financiera')
    );
  });

  if (movimientosBanco.length === 0) {
    return {
      ...resultado,
      ok: false,
      totalMovimientos: 0,
      totalDebitos: 0,
      totalCreditos: 0,
      movimientos: [],
      advertencias: [
        ...resultado.advertencias,
        'No se encontraron cuentas bancarias en el libro mayor. Revisa el código y nombre de la cuenta exportada.',
      ],
    };
  }

  const cuentasUnicas = new Map<string, string>();
  for (const movimiento of movimientosBanco) {
    const codigo = (movimiento.cuentaCodigo || '').trim();
    const nombre = (movimiento.cuentaNombre || '').trim();
    const llave = codigo ? `codigo:${codigo}` : `nombre:${normalizar(nombre)}`;
    cuentasUnicas.set(llave, nombre || codigo || 'Cuenta bancaria sin nombre');
  }

  if (cuentasUnicas.size > 1) {
    return {
      ...resultado,
      ok: false,
      totalMovimientos: 0,
      totalDebitos: 0,
      totalCreditos: 0,
      movimientos: [],
      advertencias: [
        ...resultado.advertencias,
        `El libro mayor contiene ${cuentasUnicas.size} cuentas bancarias (${Array.from(cuentasUnicas.values()).join(', ')}). Selecciona y exporta una sola cuenta bancaria para esta conciliación; no se mezclaron cuentas distintas.`,
      ],
    };
  }

  // El parser base interpreta Débito/Cargo como salida bancaria.
  // En el mayor, Debe aumenta una cuenta de activo y Haber la disminuye:
  // se invierte el signo para usar la misma convención que el estado bancario.
  const movimientosConSignoBancario = movimientosBanco.map(movimiento => ({
    ...movimiento,
    monto: -movimiento.monto,
  }));

  const validacionSaldos = validarContinuidadSaldos(movimientosConSignoBancario);
  const advertencias = resultado.advertencias.filter(
    advertencia => !advertencia.includes('continuidad de saldos'),
  );
  if (validacionSaldos && !validacionSaldos.consistente) {
    advertencias.push(
      `Se encontraron ${validacionSaldos.discrepancias.length} inconsistencia(s) en la continuidad de saldos del libro mayor.`,
    );
  }

  return {
    ...resultado,
    ok: true,
    totalMovimientos: movimientosConSignoBancario.length,
    totalDebitos: Math.round(
      movimientosConSignoBancario.filter(m => m.monto < 0).reduce((total, m) => total + Math.abs(m.monto), 0) * 100,
    ) / 100,
    totalCreditos: Math.round(
      movimientosConSignoBancario.filter(m => m.monto > 0).reduce((total, m) => total + m.monto, 0) * 100,
    ) / 100,
    movimientos: movimientosConSignoBancario,
    advertencias,
    validacionSaldos,
  };
}
