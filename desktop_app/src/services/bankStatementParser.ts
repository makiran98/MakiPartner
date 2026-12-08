/**
 * bankStatementParser.ts — Parser Universal Heurístico de Estados de Cuenta Bancarios
 * Detecta y procesa extractos de Banco Pichincha, Banco Guayaquil, Produbanco,
 * Banco del Pacífico, Cooperativas y formatos bancarios internacionales (CSV / TXT / Excel).
 */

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
  metodo: 'saldo posterior al movimiento'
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
  return negativoParentesis || negativoFinal ? -Math.abs(redondeado) : redondeado;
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
  const iso = fecha.match(/^(\\d{4})-(\\d{1,2})-(\\d{1,2})$/);
  const local = fecha.match(/^(\\d{1,2})[/-](\\d{1,2})[/-](\\d{2,4})$/);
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
  const filas = movimientos
    .map((movimiento, indice) => ({
      movimiento,
      indice,
      ordinal: ordinalFecha(movimiento.fecha),
    }))
    .filter((fila): fila is typeof fila & { ordinal: number } =>
      fila.ordinal !== null &&
      typeof fila.movimiento.saldo === 'number' &&
      Number.isFinite(fila.movimiento.saldo)
    );

  if (filas.length < 2) return undefined;

  const primeraFecha = filas[0].ordinal;
  const ultimaFecha = filas[filas.length - 1].ordinal;
  const ordenadas = ultimaFecha < primeraFecha
    ? [...filas].reverse()
    : [...filas];

  const primera = ordenadas[0].movimiento;
  const ultima = ordenadas[ordenadas.length - 1].movimiento;
  const saldoInicialCentavos =
    Math.round((primera.saldo || 0) * 100) - Math.round(primera.monto * 100);
  const discrepancias: DiscrepanciaSaldo[] = [];

  for (let i = 1; i < ordenadas.length; i++) {
    const anterior = ordenadas[i - 1].movimiento;
    const actual = ordenadas[i].movimiento;
    const saldoEsperadoCentavos =
      Math.round((anterior.saldo || 0) * 100) +
      Math.round(actual.monto * 100);
    const saldoDocumentoCentavos = Math.round((actual.saldo || 0) * 100);
    const diferenciaCentavos = saldoDocumentoCentavos - saldoEsperadoCentavos;

    if (diferenciaCentavos !== 0) {
      discrepancias.push({
        movimientoId: actual.id,
        fecha: actual.fecha,
        saldoEsperado: saldoEsperadoCentavos / 100,
        saldoDocumento: saldoDocumentoCentavos / 100,
        diferencia: diferenciaCentavos / 100,
      });
    }
  }

  return {
    validable: true,
    consistente: discrepancias.length === 0,
    movimientosConSaldo: ordenadas.length,
    saldoInicialInferido: saldoInicialCentavos / 100,
    saldoFinalDocumento: ultima.saldo,
    discrepancias,
    metodo: 'saldo posterior al movimiento',
  };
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
    return {
      ok: false,
      banco: 'Desconocido',
      totalMovimientos: 0,
      totalDebitos: 0,
      totalCreditos: 0,
      movimientos: [],
      advertencias: ['La lectura estructurada de PDF todavía no está habilitada. No se intentó interpretar el PDF como texto plano para evitar extraer importes incorrectos.'],
    };
  }

  if (extension === 'xlsx' || extension === 'xls') {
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
      codigo.startsWith('1.1.01') ||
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
