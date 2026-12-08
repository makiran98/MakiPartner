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
  tipoCoincidencia?: 'uno_a_uno' | 'uno_a_varios' | 'varios_a_uno';\n  tipoIncidencia?: 'posible_duplicado_bancario' | 'posible_duplicado_contable';
  bancosRelacionados?: MovimientoConciliable[];
  contabilidadesRelacionadas?: MovimientoConciliable[];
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
export interface FiltroPeriodoConciliacion {
  periodoDesde: string | null;
  periodoHasta: string | null;
  fechaMinimaPermitida: string | null;
  fechaMaximaPermitida: string | null;
  movimientosIncluidos: MovimientoConciliable[];
  movimientosFueraDePeriodo: MovimientoConciliable[];
}

/**
 * Filtra el libro mayor al período real del estado bancario, ampliado por la
 * tolerancia de fechas usada por el motor. Los movimientos contables sin
 * fecha interpretable se conservan para que el motor los marque por revisar,
 * no se descartan silenciosamente.
 */
export function filtrarMovimientosAlPeriodoBancario(
  movimientosBanco: MovimientoConciliable[],
  movimientosContables: MovimientoConciliable[],
  toleranciaDias = 3,
): FiltroPeriodoConciliacion {
  const ordDesdeBanco = movimientosBanco
    .map(movimiento => normalizarFechaConciliacion(movimiento.fecha))
    .filter((fecha): fecha is string => fecha !== null)
    .map(fecha => {
      const [anio, mes, dia] = fecha.split('-').map(Number);
      return Math.floor(Date.UTC(anio, mes - 1, dia) / MS_POR_DIA);
    });

  if (ordDesdeBanco.length === 0) {
    return {
      periodoDesde: null,
      periodoHasta: null,
      fechaMinimaPermitida: null,
      fechaMaximaPermitida: null,
      movimientosIncluidos: [...movimientosContables],
      movimientosFueraDePeriodo: [],
    };
  }

  const desde = Math.min(...ordDesdeBanco);
  const hasta = Math.max(...ordDesdeBanco);
  const tolerancia = Number.isFinite(toleranciaDias)
    ? Math.max(0, Math.floor(toleranciaDias))
    : 3;
  const minimo = desde - tolerancia;
  const maximo = hasta + tolerancia;
  const aIso = (ordinal: number) => new Date(ordinal * MS_POR_DIA).toISOString().slice(0, 10);

  const movimientosIncluidos: MovimientoConciliable[] = [];
  const movimientosFueraDePeriodo: MovimientoConciliable[] = [];

  for (const movimiento of movimientosContables) {
    const fecha = normalizarFechaConciliacion(movimiento.fecha);
    if (!fecha) {
      // Se mantiene en el motor para que quede explícitamente "por revisar".
      movimientosIncluidos.push(movimiento);
      continue;
    }

    const [anio, mes, dia] = fecha.split('-').map(Number);
    const ordinal = Math.floor(Date.UTC(anio, mes - 1, dia) / MS_POR_DIA);
    if (ordinal >= minimo && ordinal <= maximo) movimientosIncluidos.push(movimiento);
    else movimientosFueraDePeriodo.push(movimiento);
  }

  return {
    periodoDesde: aIso(desde),
    periodoHasta: aIso(hasta),
    fechaMinimaPermitida: aIso(minimo),
    fechaMaximaPermitida: aIso(maximo),
    movimientosIncluidos,
    movimientosFueraDePeriodo,
  };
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

export interface ValidacionGrupoConciliacion {
  valido: boolean;
  fechasCoinciden: boolean;
  totalBancoCentavos: number;
  totalContableCentavos: number;
  mensaje: string;
}

/**
 * Revalida una propuesta agrupada justo antes de que el contador la confirme.
 * No modifica movimientos ni asientos; solo comprueba la estructura, el total y las fechas.
 */
export function validarGrupoConciliacion(
  tipo: 'uno_a_varios' | 'varios_a_uno',
  bancos: MovimientoConciliable[],
  contabilidades: MovimientoConciliable[],
): ValidacionGrupoConciliacion {
  const estructuraValida =
    (tipo === 'uno_a_varios' && bancos.length === 1 && contabilidades.length > 1) ||
    (tipo === 'varios_a_uno' && bancos.length > 1 && contabilidades.length === 1);

  const totalBancoCentavos = bancos.reduce(
    (total, movimiento) => total + (convertirACentavos(movimiento.monto) || 0),
    0,
  );
  const totalContableCentavos = contabilidades.reduce(
    (total, movimiento) => total + (convertirACentavos(movimiento.monto) || 0),
    0,
  );

  if (!estructuraValida) {
    return {
      valido: false,
      fechasCoinciden: false,
      totalBancoCentavos,
      totalContableCentavos,
      mensaje: 'La estructura del grupo no corresponde al tipo de coincidencia.',
    };
  }

  if (
    bancos.some(movimiento => convertirACentavos(movimiento.monto) === null) ||
    contabilidades.some(movimiento => convertirACentavos(movimiento.monto) === null)
  ) {
    return {
      valido: false,
      fechasCoinciden: false,
      totalBancoCentavos,
      totalContableCentavos,
      mensaje: 'Una o más partidas tienen un importe inválido.',
    };
  }

  if (totalBancoCentavos !== totalContableCentavos) {
    return {
      valido: false,
      fechasCoinciden: false,
      totalBancoCentavos,
      totalContableCentavos,
      mensaje: 'La suma en centavos del banco no coincide con la del libro mayor.',
    };
  }

  const fechaReferencia = tipo === 'uno_a_varios' ? bancos[0].fecha : contabilidades[0].fecha;
  const fechaIso = normalizarFechaConciliacion(fechaReferencia);
  const fechasCoinciden = Boolean(fechaIso) &&
    [...bancos, ...contabilidades].every(
      movimiento => normalizarFechaConciliacion(movimiento.fecha) === fechaIso,
    );

  return {
    valido: true,
    fechasCoinciden,
    totalBancoCentavos,
    totalContableCentavos,
    mensaje: fechasCoinciden
      ? 'La estructura, la fecha y la suma exacta del grupo son válidas.'
      : 'La estructura y la suma exacta del grupo son válidas, pero hay diferencias de fecha que deben permanecer como parciales.',
  };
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


interface ResultadoGrupo {
  indices: number[];
  ambiguo: boolean;
  elegibles: number[];
}

/**
 * Busca una combinación exacta de 2 o 3 movimientos con el mismo signo
 * que sume exactamente el importe objetivo. Si existen dos combinaciones,
 * devuelve ambiguo y no fuerza una conciliación.
 */
function buscarGrupoExacto(
  objetivoCentavos: number,
  diaObjetivo: number,
  poolIndices: number[],
  movimientos: MovimientoNormalizado[],
  toleranciaDias: number,
): ResultadoGrupo {
  if (objetivoCentavos === 0) return { indices: [], ambiguo: false, elegibles: [] };

  const signo = Math.sign(objetivoCentavos);
  const elegibles = poolIndices.filter(index => {
    const movimiento = movimientos[index];
    return movimiento.centavos !== 0 &&
      Math.sign(movimiento.centavos) === signo &&
      Math.abs(movimiento.diaUtc - diaObjetivo) <= toleranciaDias;
  });

  if (elegibles.length < 2) return { indices: [], ambiguo: false, elegibles };

  const porImporte = new Map<number, number[]>();
  for (const index of elegibles) {
    const importe = movimientos[index].centavos;
    const lista = porImporte.get(importe) || [];
    lista.push(index);
    porImporte.set(importe, lista);
  }

  const coincidencias: number[][] = [];
  const registrar = (indices: number[]) => {
    if (coincidencias.length < 2) coincidencias.push(indices);
  };

  // Combinaciones de dos movimientos.
  for (let i = 0; i < elegibles.length && coincidencias.length < 2; i++) {
    const primero = elegibles[i];
    const complemento = objetivoCentavos - movimientos[primero].centavos;
    for (const segundo of porImporte.get(complemento) || []) {
      if (segundo > primero) {
        registrar([primero, segundo]);
        if (coincidencias.length >= 2) break;
      }
    }
  }

  // Combinaciones de tres movimientos. La búsqueda usa un índice por importe
  // para no recorrer un tercer bucle completo.
  for (let i = 0; i < elegibles.length && coincidencias.length < 2; i++) {
    const primero = elegibles[i];
    for (let j = i + 1; j < elegibles.length && coincidencias.length < 2; j++) {
      const segundo = elegibles[j];
      const complemento =
        objetivoCentavos -
        movimientos[primero].centavos -
        movimientos[segundo].centavos;
      for (const tercero of porImporte.get(complemento) || []) {
        if (tercero > segundo) {
          registrar([primero, segundo, tercero]);
          if (coincidencias.length >= 2) break;
        }
      }
    }
  }

  if (coincidencias.length === 1) {
    return { indices: coincidencias[0], ambiguo: false, elegibles };
  }
  return { indices: [], ambiguo: coincidencias.length > 1, elegibles };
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
function detectarGruposDuplicados(
  movimientos: MovimientoNormalizado[],
): Map<number, number[]> {
  const gruposPorHuella = new Map<string, number[]>();

  movimientos.forEach((movimiento, index) => {
    const referenciaUtil = movimiento.referencia &&
      movimiento.referencia !== '---' &&
      movimiento.referencia !== 'NA' &&
      movimiento.referencia !== 'N A' &&
      !movimiento.referencia.startsWith('BCO ');
    const identificador = referenciaUtil
      ? `ref:${movimiento.referencia}`
      : movimiento.descripcion
        ? `desc:${movimiento.descripcion}`
        : '';
    if (!identificador) return;

    const huella = `${movimiento.fechaIso}|${movimiento.centavos}|${identificador}`;
    const grupo = gruposPorHuella.get(huella) || [];
    grupo.push(index);
    gruposPorHuella.set(huella, grupo);
  });

  const duplicados = new Map<number, number[]>();
  for (const indices of gruposPorHuella.values()) {
    if (indices.length < 2) continue;
    for (const index of indices) duplicados.set(index, indices);
  }
  return duplicados;
}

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

  const duplicadosBanco = detectarGruposDuplicados(bancoValidos);
  const duplicadosContables = detectarGruposDuplicados(contablesValidos);
  const indicesDuplicadosBanco = new Set(duplicadosBanco.keys());
  const indicesDuplicadosContables = new Set(duplicadosContables.keys());

  const candidatosPorBanco: Candidato[][] = bancoValidos.map((banco, bancoIndex) =>
    indicesDuplicadosBanco.has(bancoIndex)
      ? []
      : contablesValidos
      .map((contable, contableIndex) =>
        indicesDuplicadosContables.has(contableIndex)
          ? null
          : crearCandidato(banco, contable, bancoIndex, contableIndex, tolerancia),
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
    .filter(index => !indicesAmbiguos.has(index) && !indicesDuplicadosBanco.has(index))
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
  for (const [indice, grupo] of duplicadosBanco) {
    resultados.push({
      id: `duplicado-banco-${bancoValidos[indice].original.id}`,
      banco: bancoValidos[indice].original,
      estado: 'por_revisar',
      confianza: 'baja',
      tipoIncidencia: 'posible_duplicado_bancario',
      observacion: `Posible duplicado: ${grupo.length} movimientos comparten fecha, importe y referencia o descripción. Comprueba si son operaciones repetidas antes de conciliarlas.`,
    });
  }
  for (const [indice, grupo] of duplicadosContables) {
    resultados.push({
      id: `duplicado-contable-${contablesValidos[indice].original.id}`,
      contabilidad: contablesValidos[indice].original,
      estado: 'por_revisar',
      confianza: 'baja',
      tipoIncidencia: 'posible_duplicado_contable',
      observacion: `Posible duplicado en el libro mayor: ${grupo.length} líneas comparten fecha, importe y referencia o descripción. Comprueba el asiento original.`,
    });
  }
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

  const bancosAgrupados = new Set<number>();
  const gruposContablesPorBanco = new Map<number, number[]>();
  const gruposBancosPorContable = new Map<number, number[]>();
  const bancosConGrupoAmbiguo = new Set<number>();
  const contablesConGrupoAmbiguo = new Set<number>();
  const bancosReservadosPorGrupo = new Set<number>();
  const contablesReservadosPorGrupo = new Set<number>();

  // Primero intenta un movimiento bancario contra la suma exacta de 2 o 3
  // líneas contables de la misma cuenta bancaria.
  const bancosPendientesGrupo = bancoValidos
    .map((_, index) => index)
    .filter(index => !bancoAsignado.has(index) && !indicesAmbiguos.has(index) && !indicesDuplicadosBanco.has(index));

  for (const bancoIndex of bancosPendientesGrupo) {
    const disponibles = contablesValidos
      .map((_, index) => index)
      .filter(index =>
        !contablesUsados.has(index) &&
        !indicesDuplicadosContables.has(index) &&
        !contablesReservadosPorAmbiguedad.has(index) &&
        !contablesReservadosPorGrupo.has(index)
      );
    const grupo = buscarGrupoExacto(
      bancoValidos[bancoIndex].centavos,
      bancoValidos[bancoIndex].diaUtc,
      disponibles,
      contablesValidos,
      tolerancia,
    );

    if (grupo.ambiguo) {
      bancosConGrupoAmbiguo.add(bancoIndex);
      bancosReservadosPorGrupo.add(bancoIndex);
      grupo.elegibles.forEach(index => {
        contablesConGrupoAmbiguo.add(index);
        contablesReservadosPorGrupo.add(index);
      });
    } else if (grupo.indices.length > 0) {
      gruposContablesPorBanco.set(bancoIndex, grupo.indices);
      bancosAgrupados.add(bancoIndex);
      grupo.indices.forEach(index => contablesUsados.add(index));
    }
  }

  // Después intenta varios movimientos bancarios contra una sola línea
  // contable. Mantiene el mismo criterio conservador de suma exacta.
  const contablesPendientesGrupo = contablesValidos
    .map((_, index) => index)
    .filter(index =>
      !contablesUsados.has(index) &&
      !indicesDuplicadosContables.has(index) &&
      !contablesReservadosPorAmbiguedad.has(index) &&
      !contablesReservadosPorGrupo.has(index)
    );

  for (const contableIndex of contablesPendientesGrupo) {
    const disponibles = bancoValidos
      .map((_, index) => index)
      .filter(index =>
        !bancoAsignado.has(index) &&
        !indicesDuplicadosBanco.has(index) &&
        !bancosAgrupados.has(index) &&
        !indicesAmbiguos.has(index) &&
        !bancosReservadosPorGrupo.has(index)
      );
    const grupo = buscarGrupoExacto(
      contablesValidos[contableIndex].centavos,
      contablesValidos[contableIndex].diaUtc,
      disponibles,
      bancoValidos,
      tolerancia,
    );

    if (grupo.ambiguo) {
      contablesConGrupoAmbiguo.add(contableIndex);
      grupo.elegibles.forEach(index => {
        bancosConGrupoAmbiguo.add(index);
        bancosReservadosPorGrupo.add(index);
      });
    } else if (grupo.indices.length > 0) {
      gruposBancosPorContable.set(contableIndex, grupo.indices);
      grupo.indices.forEach(index => bancosAgrupados.add(index));
      contablesUsados.add(contableIndex);
    }
  }

  // Toda conciliación agrupada requiere revisión del contador: el total
  // coincide, pero varias partidas se están compensando entre sí.
  for (const [bancoIndex, indicesContables] of gruposContablesPorBanco) {
    const banco = bancoValidos[bancoIndex];
    const relacionadas = indicesContables.map(index => contablesValidos[index].original);
    resultados.push({
      id: `grupo-banco-${banco.original.id}`,
      banco: banco.original,
      contabilidad: relacionadas[0],
      contabilidadesRelacionadas: relacionadas,
      tipoCoincidencia: 'uno_a_varios',
      estado: 'parcial',
      confianza: 'media',
      observacion: `La suma exacta de ${relacionadas.length} movimientos contables coincide con el importe bancario. Verifique los comprobantes antes de aprobar.`,
    });
  }

  for (const [contableIndex, indicesBanco] of gruposBancosPorContable) {
    const contable = contablesValidos[contableIndex];
    const relacionadas = indicesBanco.map(index => bancoValidos[index].original);
    resultados.push({
      id: `grupo-contable-${contable.original.id}`,
      banco: relacionadas[0],
      contabilidad: contable.original,
      bancosRelacionados: relacionadas,
      tipoCoincidencia: 'varios_a_uno',
      estado: 'parcial',
      confianza: 'media',
      observacion: `La suma exacta de ${relacionadas.length} movimientos bancarios coincide con el importe contable. Verifique los comprobantes antes de aprobar.`,
    });
  }

  bancoValidos.forEach((banco, bancoIndex) => {
    if (indicesAmbiguos.has(bancoIndex) || indicesDuplicadosBanco.has(bancoIndex) || bancosAgrupados.has(bancoIndex)) return;
    const candidato = bancoAsignado.get(bancoIndex);
    if (!candidato) {
      const grupoAmbiguo = bancosConGrupoAmbiguo.has(bancoIndex) || bancosReservadosPorGrupo.has(bancoIndex);
      resultados.push({
        id: `solo-banco-${banco.original.id}`,
        banco: banco.original,
        estado: grupoAmbiguo ? 'por_revisar' : 'no_registrado',
        confianza: grupoAmbiguo ? 'baja' : 'media',
        observacion: grupoAmbiguo
          ? 'Hay varias combinaciones posibles de movimientos contables que podrían sumar este importe. Se requiere revisión manual; no se aceptó ninguna.'
          : candidatosPorBanco[bancoIndex].length > 0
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
    if (contablesUsados.has(contableIndex) || indicesDuplicadosContables.has(contableIndex) || contablesReservadosPorAmbiguedad.has(contableIndex)) return;
    const grupoAmbiguo = contablesConGrupoAmbiguo.has(contableIndex) || contablesReservadosPorGrupo.has(contableIndex);
    resultados.push({
      id: `solo-contabilidad-${contable.original.id}`,
      contabilidad: contable.original,
      estado: grupoAmbiguo ? 'por_revisar' : 'no_registrado',
      confianza: grupoAmbiguo ? 'baja' : 'media',
      observacion: grupoAmbiguo
        ? 'Esta línea participa en una o más combinaciones posibles de conciliación agrupada. Se requiere revisión manual; no se aceptó ninguna.'
        : 'Movimiento registrado en contabilidad y no localizado en el estado bancario.',
    });
  });

  return resultados;
}
