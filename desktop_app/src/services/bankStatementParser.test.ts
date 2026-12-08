import { describe, expect, it, vi } from 'vitest';
import { agruparItemsTextoPdf, reconstruirCeldasPdf, convertirPalabrasOcrEnLineasPdf, extraerPalabrasDesdeBloquesOcr, puedeProcesarPaginaConOcr, parsearEstadoCuentaBancario, validarContinuidadSaldos } from './bankStatementParser';
const { mockGetDocument } = vi.hoisted(() => ({
  mockGetDocument: vi.fn(),
}));

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: mockGetDocument,
}));


function file(nombre: string, contenido: string): File {
  return new File([contenido], nombre, { type: 'text/csv' });
}

describe('límite de páginas del OCR local', () => {
  it('cuenta intentos aunque una página no genere palabras reconocidas', () => {
    expect(puedeProcesarPaginaConOcr(0)).toBe(true);
    expect(puedeProcesarPaginaConOcr(29)).toBe(true);
    expect(puedeProcesarPaginaConOcr(30)).toBe(false);
    expect(puedeProcesarPaginaConOcr(31)).toBe(false);
    expect(puedeProcesarPaginaConOcr(-1)).toBe(false);
  });

  it('acepta un límite configurable y rechaza valores no finitos', () => {
    expect(puedeProcesarPaginaConOcr(1, 2)).toBe(true);
    expect(puedeProcesarPaginaConOcr(2, 2)).toBe(false);
    expect(puedeProcesarPaginaConOcr(Number.NaN)).toBe(false);
  });
});

describe('salida de bloques de Tesseract v7', () => {
  it('extrae palabras y sus cajas desde bloques, párrafos y líneas', () => {
    const palabras = extraerPalabrasDesdeBloquesOcr([{
      paragraphs: [{
        lines: [{
          words: [
            { text: 'Fecha', bbox: { x0: 10, y0: 20, x1: 55, y1: 38 } },
            { text: 'Importe', bbox: { x0: 300, y0: 20, x1: 355, y1: 38 } },
          ],
        }],
      }],
    }]);
    expect(palabras.map(palabra => palabra.text)).toEqual(['Fecha', 'Importe']);
    expect(palabras[1].bbox).toEqual({ x0: 300, y0: 20, x1: 355, y1: 38 });
    expect(extraerPalabrasDesdeBloquesOcr(null)).toEqual([]);
  });
});
describe('conversión de coordenadas OCR a filas PDF', () => {
  it('agrupa palabras por línea y conserva las posiciones de columnas', () => {
    const lineas = convertirPalabrasOcrEnLineasPdf([
      { text: 'Fecha', bbox: { x0: 20, y0: 20, x1: 70, y1: 40 } },
      { text: 'Descripción', bbox: { x0: 150, y0: 21, x1: 240, y1: 42 } },
      { text: 'Débito', bbox: { x0: 360, y0: 20, x1: 410, y1: 40 } },
      { text: '05/07/2026', bbox: { x0: 20, y0: 70, x1: 95, y1: 90 } },
      { text: 'Pago proveedor', bbox: { x0: 150, y0: 71, x1: 270, y1: 91 } },
      { text: '125,50', bbox: { x0: 360, y0: 70, x1: 415, y1: 90 } },
    ], 500);

    expect(lineas).toHaveLength(2);
    expect(lineas[0].texto).toBe('Fecha Descripción Débito');
    expect(reconstruirCeldasPdf(lineas[1], [
      { nombre: 'fecha', x: 20 },
      { nombre: 'descripcion', x: 150 },
      { nombre: 'debito', x: 360 },
    ])).toEqual(['05/07/2026', 'Pago proveedor', '125,50']);
  });

  it('ignora cajas OCR vacías o coordenadas inválidas', () => {
    expect(convertirPalabrasOcrEnLineasPdf([
      { text: ' ', bbox: { x0: 0, y0: 0, x1: 10, y1: 10 } },
      { text: 'Sin caja' },
      { text: 'Mala caja', bbox: { x0: 8, y0: 8, x1: 2, y1: 2 } },
    ], 100)).toEqual([]);
    expect(convertirPalabrasOcrEnLineasPdf([], 0)).toEqual([]);
  });
});

describe('parsearEstadoCuentaBancario', () => {
  it('lee archivos CSV con débito, crédito y saldo', async () => {
    const resultado = await parsearEstadoCuentaBancario(file(
      'pichincha.csv',
      [
        'Fecha;Referencia;Descripción;Débito;Crédito;Saldo',
        '01/07/2026;TRF-001;Transferencia recibida;0;150,50;150,50',
        '02/07/2026;COM-002;Comisión bancaria;(2,50);0;148,00',
      ].join('\n'),
    ));

    expect(resultado.ok).toBe(true);
    expect(resultado.banco).toBe('Banco Pichincha');
    expect(resultado.movimientos).toHaveLength(2);
    expect(resultado.movimientos[0].monto).toBe(150.5);
    expect(resultado.movimientos[1].monto).toBe(-2.5);
    expect(resultado.totalDebitos).toBe(2.5);
    expect(resultado.totalCreditos).toBe(150.5);
    expect(resultado.validacionSaldos?.validable).toBe(true);
    expect(resultado.validacionSaldos?.consistente).toBe(true);
    expect(resultado.validacionSaldos?.saldoInicialInferido).toBe(0);
    expect(resultado.validacionSaldos?.saldoFinalDocumento).toBe(148);
  });

  it('rechaza un archivo con extensión PDF que no tiene cabecera PDF válida', async () => {
    const pdf = new File([new Uint8Array([37, 80, 68, 70])], 'estado.pdf', {
      type: 'application/pdf',
    });
    const resultado = await parsearEstadoCuentaBancario(pdf);

    expect(resultado.ok).toBe(false);
    expect(resultado.movimientos).toHaveLength(0);
    expect(resultado.advertencias[0]).toContain('PDF');
  });

  it('no inventa posiciones de columnas cuando no hay cabeceras', async () => {
    const resultado = await parsearEstadoCuentaBancario(file(
      'sin-cabeceras.csv',
      '01/07/2026;TRF-001;Transferencia;150,50',
    ));

    expect(resultado.ok).toBe(false);
    expect(resultado.movimientos).toHaveLength(0);
    expect(resultado.advertencias.join(' ')).toContain('No se identificaron');
  });

  it('conserva los signos negativos en columnas genéricas de importe', async () => {
    const resultado = await parsearEstadoCuentaBancario(file(
      'importe-negativo.csv',
      [
        'Fecha;Descripción;Monto',
        '03/07/2026;Pago proveedor;-55,25',
      ].join('\n'),
    ));

    expect(resultado.ok).toBe(true);
    expect(resultado.movimientos[0].monto).toBe(-55.25);
  });

  it('admite un archivo con una sola columna de débitos', async () => {
    const resultado = await parsearEstadoCuentaBancario(file(
      'debitos.csv',
      [
        'Fecha;Descripción;Débito',
        '03/07/2026;Pago proveedor;55,25',
      ].join('\n'),
    ));

    expect(resultado.ok).toBe(true);
    expect(resultado.movimientos[0].monto).toBe(-55.25);
  });
});

 
 describe('parsearLibroMayorBancario', () => {
   it('filtra el diario y conserva solo las cuentas bancarias e invierte Debe/Haber', async () => {
     const { parsearLibroMayorBancario } = await import('./bankStatementParser');
     const resultado = await parsearLibroMayorBancario(file(
       'libro-mayor.csv',
       [
         'Fecha;Referencia;Código de cuenta;Cuenta;Descripción;Debe;Haber',
         '01/07/2026;TRF-001;1.1.01;Banco Pichincha;Transferencia recibida;150,50;0',
         '01/07/2026;FAC-001;2.1.01;Proveedores;Factura proveedor;150,50;0',
         '02/07/2026;EGR-002;1.1.01;Banco Pichincha;Pago proveedor;0;55,25',
       ].join('\n'),
     ));

     expect(resultado.ok).toBe(true);
     expect(resultado.movimientos).toHaveLength(2);
     expect(resultado.movimientos[0].cuentaCodigo).toBe('1.1.01');
     expect(resultado.movimientos[0].monto).toBe(150.5);
     expect(resultado.movimientos[1].monto).toBe(-55.25);
     expect(resultado.totalDebitos).toBe(55.25);
     expect(resultado.totalCreditos).toBe(150.5);
   });

   it('rechaza un diario sin cuenta identificable', async () => {
     const { parsearLibroMayorBancario } = await import('./bankStatementParser');
     const resultado = await parsearLibroMayorBancario(file(
       'diario-completo.csv',
       [
         'Fecha;Referencia;Descripción;Debe;Haber',
         '01/07/2026;FAC-001;Factura proveedor;150,50;0',
       ].join('\n'),
     ));

     expect(resultado.ok).toBe(false);
     expect(resultado.movimientos).toHaveLength(0);
     expect(resultado.advertencias.join(' ')).toContain('Código de cuenta');
   });
 });


describe('validación de continuidad de saldos', () => {
  it('valida directamente la continuidad de una secuencia de saldos', () => {
    const movimientos = [
      { id: 'm1', fecha: '01/07/2026', referencia: 'R1', descripcion: 'Depósito', monto: 10, saldo: 110, esGastoBancario: false, bancoDetectado: 'Banco de prueba' },
      { id: 'm2', fecha: '02/07/2026', referencia: 'R2', descripcion: 'Pago', monto: -5, saldo: 106, esGastoBancario: false, bancoDetectado: 'Banco de prueba' },
    ];

    const validacion = validarContinuidadSaldos(movimientos);
    expect(validacion?.validable).toBe(true);
    expect(validacion?.consistente).toBe(false);
    expect(validacion?.discrepancias).toHaveLength(1);
  });

  it('detecta un saldo posterior que no cuadra con el movimiento', async () => {
    const resultado = await parsearEstadoCuentaBancario(file(
      'saldo-inconsistente.csv',
      [
        'Fecha;Referencia;Descripción;Débito;Crédito;Saldo',
        '01/07/2026;DEP-001;Depósito;0;10,00;110,00',
        '02/07/2026;COM-002;Comisión;5,00;0;106,00',
      ].join('\n'),
    ));

    expect(resultado.validacionSaldos?.validable).toBe(true);
    expect(resultado.validacionSaldos?.consistente).toBe(false);
    expect(resultado.validacionSaldos?.discrepancias).toHaveLength(1);
    expect(resultado.advertencias.join(' ')).toContain('continuidad de saldos');
  });

  it('acumula movimientos intermedios que no informan saldo', () => {
    const movimientos = [
      { id: 'm1', fecha: '01/07/2026', referencia: 'R1', descripcion: 'Depósito', monto: 10, saldo: 110, esGastoBancario: false, bancoDetectado: 'Banco de prueba' },
      { id: 'm2', fecha: '02/07/2026', referencia: 'R2', descripcion: 'Pago', monto: -5, saldo: undefined, esGastoBancario: false, bancoDetectado: 'Banco de prueba' },
      { id: 'm3', fecha: '03/07/2026', referencia: 'R3', descripcion: 'Comisión', monto: -2, saldo: 103, esGastoBancario: false, bancoDetectado: 'Banco de prueba' },
    ];

    const validacion = validarContinuidadSaldos(movimientos);
    expect(validacion?.validable).toBe(true);
    expect(validacion?.consistente).toBe(true);
    expect(validacion?.saldoInicialInferido).toBe(100);
    expect(validacion?.saldoFinalDocumento).toBe(103);
  });

  it('detecta discrepancia tras acumular varias filas sin saldo', () => {
    const movimientos = [
      { id: 'm1', fecha: '01/07/2026', referencia: 'R1', descripcion: 'Depósito', monto: 10, saldo: 110, esGastoBancario: false, bancoDetectado: 'Banco de prueba' },
      { id: 'm2', fecha: '02/07/2026', referencia: 'R2', descripcion: 'Pago', monto: -5, saldo: undefined, esGastoBancario: false, bancoDetectado: 'Banco de prueba' },
      { id: 'm3', fecha: '03/07/2026', referencia: 'R3', descripcion: 'Comisión', monto: -2, saldo: 104, esGastoBancario: false, bancoDetectado: 'Banco de prueba' },
    ];

    const validacion = validarContinuidadSaldos(movimientos);
    expect(validacion?.consistente).toBe(false);
    expect(validacion?.discrepancias[0].saldoEsperado).toBe(103);
    expect(validacion?.discrepancias[0].diferencia).toBe(1);
  });

  it('no declara validación cuando solo existe un saldo', async () => {
    const resultado = await parsearEstadoCuentaBancario(file(
      'un-saldo.csv',
      [
        'Fecha;Referencia;Descripción;Débito;Crédito;Saldo',
        '01/07/2026;DEP-001;Depósito;0;10,00;110,00',
      ].join('\n'),
    ));

    expect(resultado.validacionSaldos).toBeUndefined();
  });
});


describe('reconstrucción geométrica de texto PDF', () => {
  it('agrupa palabras por línea y mantiene el orden horizontal', () => {
    const lineas = agruparItemsTextoPdf([
      { str: '100,00', width: 35, transform: [1, 0, 0, 1, 400, 700] },
      { str: '01/07/2026', width: 50, transform: [1, 0, 0, 1, 40, 700.8] },
      { str: 'Depósito cliente', width: 90, transform: [1, 0, 0, 1, 150, 700.2] },
      { str: '02/07/2026', width: 50, transform: [1, 0, 0, 1, 40, 650] },
    ]);

    expect(lineas).toHaveLength(2);
    expect(lineas[0].texto).toBe('01/07/2026 Depósito cliente 100,00');
    expect(lineas[1].texto).toBe('02/07/2026');
  });

  it('no incluye fragmentos vacíos o sin coordenadas útiles', () => {
    const lineas = agruparItemsTextoPdf([
      { str: '   ', transform: [1, 0, 0, 1, 10, 700] },
      { str: 'FECHA', transform: [1, 0, 0, 1, 40, 700] },
      { str: 'SIN COORDENADAS' },
    ]);

    expect(lineas).toHaveLength(1);
    expect(lineas[0].fragmentos).toHaveLength(1);
  });
});

 
describe('reconstrucción de columnas PDF', () => {
  it('asigna fragmentos a las columnas usando sus posiciones horizontales', () => {
    const linea = agruparItemsTextoPdf([
      { str: '150,00', width: 35, transform: [1, 0, 0, 1, 450, 700] },
      { str: 'Transferencia', width: 55, transform: [1, 0, 0, 1, 180, 700] },
      { str: '01/07/2026', width: 50, transform: [1, 0, 0, 1, 20, 700] },
      { str: 'recibida', width: 30, transform: [1, 0, 0, 1, 240, 700] },
    ])[0];

    const celdas = reconstruirCeldasPdf(linea, [
      { nombre: 'Fecha', x: 20 },
      { nombre: 'Descripción', x: 180 },
      { nombre: 'Monto', x: 450 },
    ]);

    expect(celdas).toEqual(['01/07/2026', 'Transferencia recibida', '150,00']);
  });

  it('retorna columnas vacías sin inventar valores si no llegan fragmentos', () => {
    const linea = { y: 700, fragmentos: [], texto: '' };
    const celdas = reconstruirCeldasPdf(linea, [
      { nombre: 'Fecha', x: 20 },
      { nombre: 'Monto', x: 450 },
    ]);

    expect(celdas).toEqual(['', '']);
  });
});


describe('selección segura de cuenta bancaria en libros mayores', () => {
  it('rechaza mezclar dos cuentas bancarias distintas', async () => {
    const { parsearLibroMayorBancario } = await import('./bankStatementParser');
    const resultado = await parsearLibroMayorBancario(file(
      'mayor-dos-bancos.csv',
      [
        'Fecha;Referencia;Código de cuenta;Cuenta;Descripción;Debe;Haber',
        '01/07/2026;TRF-001;1.1.02.01;Banco Pichincha;Depósito;100,00;0',
        '02/07/2026;TRF-002;1.1.02.02;Banco Guayaquil;Depósito;200,00;0',
      ].join('\n'),
    ));

    expect(resultado.ok).toBe(false);
    expect(resultado.movimientos).toHaveLength(0);
    expect(resultado.advertencias.join(' ')).toContain('una sola cuenta bancaria');
  });
});


describe('integración del lector de extractos PDF', () => {
  it('reconstruye y parsea fechas, referencias, débitos, créditos y saldos', async () => {
    const item = (str: string, x: number, y: number) => ({
      str,
      width: Math.max(8, str.length * 5),
      transform: [1, 0, 0, 1, x, y],
    });
    const items = [
      item('Fecha', 40, 700),
      item('Referencia', 120, 700),
      item('Descripción', 240, 700),
      item('Débito', 430, 700),
      item('Crédito', 500, 700),
      item('Saldo', 570, 700),
      item('01/07/2026', 40, 680),
      item('TRF-001', 120, 680),
      item('Transferencia recibida', 240, 680),
      item('0,00', 430, 680),
      item('100,00', 500, 680),
      item('100,00', 570, 680),
      item('02/07/2026', 40, 660),
      item('COM-002', 120, 660),
      item('Comisión bancaria', 240, 660),
      item('5,00', 430, 660),
      item('0,00', 500, 660),
      item('95,00', 570, 660),
    ];

    const page = {
      getTextContent: vi.fn().mockResolvedValue({ items }),
    };
    const document = {
      numPages: 1,
      getPage: vi.fn().mockResolvedValue(page),
    };
    const task = {
      promise: Promise.resolve(document),
      destroy: vi.fn().mockResolvedValue(undefined),
    };
    mockGetDocument.mockReturnValue(task);

    const pdf = new File([new TextEncoder().encode('%PDF-1.7 synthetic test')], 'pichincha.pdf', {
      type: 'application/pdf',
    });
    const resultado = await parsearEstadoCuentaBancario(pdf);

    expect(resultado.ok).toBe(true);
    expect(resultado.banco).toBe('Banco Pichincha');
    expect(resultado.totalMovimientos).toBe(2);
    expect(resultado.movimientos[0].referencia).toBe('TRF-001');
    expect(resultado.movimientos[0].monto).toBe(100);
    expect(resultado.movimientos[1].monto).toBe(-5);
    expect(resultado.movimientos[1].saldo).toBe(95);
    expect(resultado.validacionSaldos?.consistente).toBe(true);
    expect(task.destroy).toHaveBeenCalledOnce();
  });
});
