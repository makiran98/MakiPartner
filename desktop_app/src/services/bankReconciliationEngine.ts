/**
 * Motor puro de conciliación bancaria.
 *
 * Este módulo no lee archivos ni accede a la base de datos: recibe movimientos
 * ya normalizados y devuelve coincidencias explicables y reproducibles.
 * Los importes se comparan en centavos para evitar errores de punto flotante.
 */

export interface MovimientoConciliable {
  id: string;
  fecha: string | Date | number;
  referencia?: string | null;
  descripcion?: string | null;
  monto: number | string;
}

export type EstadoConciliacion =
  | 'perfecto'
  | 'parcial'
  | 'no_registrado'
  | 'por_revisar';

export interface ResultadoConciliacion {
  id: string;
  banco?: MovimientoConciliable;
  contabilidad?: MovimientoConciliable;
  estado: EstadoConciliacion;
  diferenciaDias?: number;
  confianza: 'alta' | 'media' | 'baja';
  observacion: string;
  candidatosContables?: string[];
}

interface MovimientoNormalizado {
  original: MovimientoConciliable;
  fechaIso: string;
  diaUtc: number;
  centavos: number;
  referencia: string;
  descripcion: string;
}

interface Candidato {
  bancoIndex: number;
  contableIndex: number;
  diferenciaDias: number;
  puntuacion: number;
  referenciaCoincide: boolean;
}

const MS_POR_DIA = 24 * 60 * 60 * 1000;

function construirFechaIso(anio: number, mes: number, dia: number): string | null {
  if (!Number.isInteger(anio) || !Number.isInteger(mes) || !Number.isInteger(dia)) return null;
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  if (
    fecha.getUTCFullYear() !== anio ||
    fecha.getUTCMonth() !== mes - 1 ||
    fecha.getUTCDate() !== dia
  ) return null;

  return `${String(anio).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/**
 * Convierte fechas ISO o DD/MM/YYYY a YYYY-MM-DD.
 * También admite Date y números seriales de Excel.
 */
export function normalizarFechaConciliacion(valor: string | Date | number): string | null {
  if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) return null;
    return construirFechaIso(valor.getFullYear(), valor.getMonth() + 1, valor.getDate());
  }

  if (typeof valor === 'number') {
    // Excel usa 1899-12-30 como origen para sus fechas seriales.
    if (!Number.isFinite(valor) || valor <= 0 || valor > 100000) return null;
    const fecha = new Date(Date.UTC(1899, 11, 30) + Math.floor(valor) * MS_POR_DIA);
    return construirFechaIso(fecha.getUTCFullYear(), fecha.getUTCMonth() + 1, fecha.getUTCDate());
  }

  const texto = String(valor ?? '').trim();
  if (!texto) return null;

  const iso = texto.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|T|\s)/);
  if (iso) {
    return construirFechaIso(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  }

  const local = texto.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (local) {
    const dia = Number(local[1]);
    const mes = Number(local[2]);
    let anio = Number(local[3]);
    if (local[3].length === 2) anio += anio >= 50 ? 1900 : 2000;
    return construirFechaIso(anio, mes, dia);
  }

  return null;
}

/**
 * Interpreta importes latinos (1.250,50), anglosajones (1,250.50),
 * importes negativos y negativos entre paréntesis. Devuelve centavos.
 */
export function convertirACentavos(valor: number | string): number | null {
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) return null;
    return Math.round(valor * 100);
  }

  let texto = String(valor ?? '').trim();
  if (!texto) return null;

  const negativoPorParentesis = /^\(.*\)$/.test(texto);
  const negativoPorSigno = texto.startsWith('-') || texto.endsWith('-');
  texto = texto
    .replace(/[()]/g, '')
    .replace(/USD|US\$|\$|EUR|€|GBP|£/gi, '')
    .replace(/\s/g, '')
    .replace(/-/g, '');

  if (!texto || !/^[\d.,]+$/.test(texto)) return null;

  const ultimaComa = texto.lastIndexOf(',');
  const ultimoPunto = texto.lastIndexOf('.');
  const separadorDecimal = ultimaComa > ultimoPunto ? ',' : ultimoPunto > ultimaComa ? '.' : '';

  if (separadorDecimal) {
    const posicion = texto.lastIndexOf(separadorDecimal);
    const decimales = texto.length - posicion - 1;
    if (decimales === 1 || decimales === 2) {
      const separadorMiles = separadorDecimal === ',' ? '.' : ',';
      texto = texto.split(separadorMiles).join('');
      texto = texto.slice(0, texto.lastIndexOf(separadorDecimal)).replace(/[.,]/g, '') +
        '.' + texto.slice(texto.lastIndexOf(separadorDecimal) + 1);
    } else if (decimales === 3 || decimales === 0) {
      // Un único bloque de tres dígitos tras separador se interpreta como miles.
      texto = texto.replace(/[.,]/g, '');
    } else {
      return null;
    }
  } else {
    texto = texto.replace(/[.,]/g, '');
  }

  const numero = Number(texto);
  if (!Number.isFinite(numero)) return null;
  const centavos = Math.round(numero * 100);
  return negativoPorParentesis || negativoPorSigno ? -centavos : centavos;
}

function normalizarTexto(valor?: string | null): string {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

function normalizarMovimiento(m: MovimientoConciliable): MovimientoNormalizado | null {
  const fechaIso = normalizarFechaConciliacion(m.fecha);
  const centavos = convertirACentavos(m.monto);
  if (!fechaIso || centavos === null) return null;

  const [anio, mes, dia] = fechaIso.split('-').map(Number);
  return {
    original: m,
    fechaIso,
    diaUtc: Math.floor(Date.UTC(anio, mes - 1, dia) / MS_POR_DIA),
    centavos,
    referencia: normalizarTexto(m.referencia),
    descripcion: normalizarTexto(m.descripcion),
  };
}

function similitudTexto(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const tokensA = new Set(a.split(' ').filter(token => token.length > 2));
  const tokensB = new Set(b.split(' ').filter(token => token.length > 2));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let interseccion = 0;
  for (const token of tokensA) if (tokensB.has(token)) interseccion++;
  const union = new Set([...tokensA, ...tokensB]).size;
  return union === 0 ? 0 : interseccion / union;
}

function crearCandidato(
  banco: MovimientoNormalizado,
  contable: MovimientoNormalizado,
  bancoIndex: number,
  contableIndex: number,
  toleranciaDias: number,
): Candidato | null {
  if (banco.centavos !== contable.centavos) return null;

  const diferenciaDias = Math.abs(banco.diaUtc - contable.diaUtc);
  if (diferenciaDias > toleranciaDias) return null;

  const referenciaCoincide =
    banco.referencia.length > 0 &&
    contable.referencia.length > 0 &&
    banco.referencia === contable.referencia;

  const similitudDescripcion = similitudTexto(banco.descripcion, contable.descripcion);
  const puntuacion =
    (referenciaCoincide ? 100 : 0) +
    similitudDescripcion * 30 -
    diferenciaDias * 4;

  return {
    bancoIndex,
    contableIndex,
    diferenciaDias,
    puntuacion,
    referenciaCoincide,
  };
}

/**
 * Cruce 1:1 conservador.
 *
 * Solo propone coincidencias cuando el importe coincide exactamente en
 * centavos y la fecha está dentro de la tolerancia. Los casos ambiguos quedan
 * pendientes de revisión y nunca se fuerzan como conciliados.
 */
export function conciliarMovimientos(
  movimientosBanco: MovimientoConciliable[],
  movimientosContables: MovimientoConciliable[],
  toleranciaDias = 3,
): ResultadoConciliacion[] {
  const tolerancia = Number.isFinite(toleranciaDias)
    ? Math.max(0, Math.floor(toleranciaDias))
    : 3;

  const bancoValidos: MovimientoNormalizado[] = [];
  const contablesValidos: MovimientoNormalizado[] = [];
  const resultadosInvalidos: ResultadoConciliacion[] = [];

  movimientosBanco.forEach((movimiento, index) => {
    const normalizado = normalizarMovimiento(movimiento);
    if (normalizado) bancoValidos.push(normalizado);
    else resultadosInvalidos.push({
      id: `banco-invalido-${movimiento.id || index}`,
      banco: movimiento,
      estado: 'por_revisar',
      confianza: 'baja',
      observacion: 'No se pudo interpretar la fecha o el importe del movimiento bancario.',
    });
  });

  movimientosContables.forEach((movimiento, index) => {
    const normalizado = normalizarMovimiento(movimiento);
    if (normalizado) contablesValidos.push(normalizado);
    else resultadosInvalidos.push({
      id: `contable-invalido-${movimiento.id || index}`,
      contabilidad: movimiento,
      estado: 'por_revisar',
      confianza: 'baja',
      observacion: 'No se pudo interpretar la fecha o el importe del movimiento contable.',
    });
  });

  const candidatosPorBanco: Candidato[][] = bancoValidos.map((banco, bancoIndex) =>
    contablesValidos
      .map((contable, contableIndex) =>
        crearCandidato(banco, contable, bancoIndex, contableIndex, tolerancia),
      )
      .filter((candidato): candidato is Candidato => candidato !== null)
      .sort((a, b) =>
        b.puntuacion - a.puntuacion ||
        a.diferenciaDias - b.diferenciaDias ||
        a.contableIndex - b.contableIndex,
      ),
  );

  const indicesAmbiguos = new Set<number>();
  candidatosPorBanco.forEach((candidatos, bancoIndex) => {
    if (candidatos.length < 2) return;
    const primero = candidatos[0];
    const segundo = candidatos[1];
    if (
      primero.puntuacion - segundo.puntuacion < 12 &&
      !primero.referenciaCoincide
    ) {
      indicesAmbiguos.add(bancoIndex);
    }
  });

  const ordenBanco = bancoValidos.map((_, index) => index)
    .filter(index => !indicesAmbiguos.has(index))
    .sort((a, b) => {
      const countA = candidatosPorBanco[a].length;
      const countB = candidatosPorBanco[b].length;
      return countA - countB ||
        (candidatosPorBanco[b][0]?.puntuacion ?? -Infinity) -
        (candidatosPorBanco[a][0]?.puntuacion ?? -Infinity) ||
        a - b;
    });

  const contablesUsados = new Set<number>();
  const bancoAsignado = new Map<number, Candidato>();

  for (const bancoIndex of ordenBanco) {
    const candidato = candidatosPorBanco[bancoIndex].find(
      item => !contablesUsados.has(item.contableIndex),
    );
    if (!candidato) continue;

    contablesUsados.add(candidato.contableIndex);
    bancoAsignado.set(bancoIndex, candidato);
  }

  const resultados: ResultadoConciliacion[] = [...resultadosInvalidos];
  const contablesReservadosPorAmbiguedad = new Set<number>();

  for (const bancoIndex of indicesAmbiguos) {
    const candidatos = candidatosPorBanco[bancoIndex];
    const disponibles = candidatos.filter(c => !contablesUsados.has(c.contableIndex));
    disponibles.forEach(c => contablesReservadosPorAmbiguedad.add(c.contableIndex));
    resultados.push({
      id: `revision-${bancoValidos[bancoIndex].original.id}`,
      banco: bancoValidos[bancoIndex].original,
      estado: 'por_revisar',
      confianza: 'baja',
      observacion: 'Hay más de un movimiento contable posible con el mismo importe y una puntuación similar. Seleccione la coincidencia manualmente.',
      candidatosContables: disponibles.map(c => contablesValidos[c.contableIndex].original.id),
    });
  }

  bancoValidos.forEach((banco, bancoIndex) => {
    if (indicesAmbiguos.has(bancoIndex)) return;
    const candidato = bancoAsignado.get(bancoIndex);
    if (!candidato) {
      resultados.push({
        id: `solo-banco-${banco.original.id}`,
        banco: banco.original,
        estado: 'no_registrado',
        confianza: 'media',
        observacion: candidatosPorBanco[bancoIndex].length > 0
          ? 'Existe una coincidencia posible, pero el movimiento contable ya quedó asignado a otro movimiento bancario. Revisar duplicados.'
          : 'Movimiento presente en el banco y no encontrado en los registros contables.',
      });
      return;
    }

    const contable = contablesValidos[candidato.contableIndex];
    const mismaFecha = candidato.diferenciaDias === 0;
    resultados.push({
      id: `match-${banco.original.id}-${contable.original.id}`,
      banco: banco.original,
      contabilidad: contable.original,
      estado: mismaFecha ? 'perfecto' : 'parcial',
      diferenciaDias: candidato.diferenciaDias,
      confianza: candidato.referenciaCoincide || similitudTexto(banco.descripcion, contable.descripcion) >= 0.5
        ? 'alta'
        : 'media',
      observacion: mismaFecha
        ? 'Importe y fecha coinciden.'
        : `Importe coincidente; diferencia de ${candidato.diferenciaDias} día(s) entre fechas.`,
    });
  });

  contablesValidos.forEach((contable, contableIndex) => {
    if (contablesUsados.has(contableIndex) || contablesReservadosPorAmbiguedad.has(contableIndex)) return;
    resultados.push({
      id: `solo-contabilidad-${contable.original.id}`,
      contabilidad: contable.original,
      estado: 'no_registrado',
      confianza: 'media',
      observacion: 'Movimiento registrado en contabilidad y no localizado en el estado bancario.',
    });
  });

  return resultados;
}
