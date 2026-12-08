import { db, type AsientoContableEntity, type CuentaContableEntity } from '../db/database';
import type { XMLFacturaData } from './xmlParser';
import { validarAsientoContable } from '../services/accountingValidation';
import { obtenerPlanCuentas } from '../services/planCuentasSeeder';

export interface ResultadoConstruccionFactura {
  ok: boolean;
  lineas: AsientoContableEntity['lineas'];
  total: number;
  fecha: string;
  error?: string;
}

function normalizarTextoCuenta(valor: string): string {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function convertirCentavos(valor: number): number | null {
  if (!Number.isFinite(valor) || valor < 0) return null;
  const centavos = Math.round(valor * 100);
  if (Math.abs(valor * 100 - centavos) > 0.000001) return null;
  return centavos;
}

export function normalizarFechaFactura(fecha: string): string | null {
  const valor = String(fecha || '').trim();
  const iso = valor.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const local = valor.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);

  let anio: number;
  let mes: number;
  let dia: number;
  if (iso) {
    anio = Number(iso[1]);
    mes = Number(iso[2]);
    dia = Number(iso[3]);
  } else if (local) {
    dia = Number(local[1]);
    mes = Number(local[2]);
    anio = Number(local[3]);
  } else {
    return null;
  }

  const fechaUtc = new Date(Date.UTC(anio, mes - 1, dia));
  if (
    fechaUtc.getUTCFullYear() !== anio ||
    fechaUtc.getUTCMonth() !== mes - 1 ||
    fechaUtc.getUTCDate() !== dia
  ) return null;

  return `${String(anio).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

export type DireccionFactura = 'venta' | 'compra';

/**
 * La dirección se determina únicamente cuando el RUC de la empresa coincide
 * con exactamente una de las partes de la factura. No asumir compra por descarte.
 */
export function clasificarDireccionFactura(
  factura: Pick<XMLFacturaData, 'emisorRuc' | 'receptorRuc'>,
  empresaRuc: string,
): DireccionFactura | null {
  const normalizarRuc = (valor: string | null | undefined) =>
    String(valor || '').replace(/\\D/g, '');

  const rucEmpresa = normalizarRuc(empresaRuc);
  const rucEmisor = normalizarRuc(factura.emisorRuc);
  const rucReceptor = normalizarRuc(factura.receptorRuc);
  if (!rucEmpresa || !rucEmisor || !rucReceptor) return null;

  const empresaEsEmisor = rucEmpresa === rucEmisor;
  const empresaEsReceptor = rucEmpresa === rucReceptor;
  if (empresaEsEmisor === empresaEsReceptor) return null;

  return empresaEsEmisor ? 'venta' : 'compra';
}

export function resolverCuentaFactura(
  cuentas: CuentaContableEntity[],
  codigo: string,
  tipo: CuentaContableEntity['tipo'],
  naturaleza: CuentaContableEntity['naturaleza'],
  palabrasObligatorias: string[],
): CuentaContableEntity | undefined {
  const cuenta = cuentas.find(item => item.codigo === codigo);
  if (!cuenta || cuenta.tipo !== tipo || cuenta.naturaleza !== naturaleza) return undefined;

  const nombre = normalizarTextoCuenta(cuenta.nombre);
  const semanticaValida = palabrasObligatorias.every(palabra =>
    nombre.includes(normalizarTextoCuenta(palabra)),
  );
  return semanticaValida ? cuenta : undefined;
}

/**
 * Construye el asiento de una factura SRI en USD usando el plan NEC/NIIF
 * principal. Rechaza planes simplificados cuyo mismo código representa otra
 * cuenta y rechaza impuestos o bases que el parser no haya desglosado.
 */
export function construirLineasFactura(
  factura: XMLFacturaData,
  cuentas: CuentaContableEntity[],
  esVenta: boolean,
): ResultadoConstruccionFactura {
  if (factura.origen !== 'sri_ecuador' || factura.moneda !== 'USD') {
    return {
      ok: false, lineas: [], total: 0, fecha: '',
      error: 'La contabilización automática solo está habilitada para facturas XML del SRI de Ecuador en USD. El comprobante se conserva sin contabilizar.',
    };
  }

  const fecha = normalizarFechaFactura(factura.fechaEmision);
  if (!fecha) {
    return { ok: false, lineas: [], total: 0, fecha: '', error: 'La fecha de emisión de la factura no es válida.' };
  }

  const subtotalCentavos = convertirCentavos(factura.subtotal);
  const totalCentavos = convertirCentavos(factura.total);
  const impuestosDeclaradosCentavos = convertirCentavos(factura.totalImpuestos);
  const ivaCentavos = convertirCentavos(factura.ivaTotal ?? factura.totalImpuestos);
  const baseCeroCentavos = convertirCentavos(factura.subtotal0 ?? (factura.totalImpuestos > 0 ? 0 : factura.subtotal));
  const baseGravadaCentavos = convertirCentavos(factura.subtotalGravado ?? (factura.totalImpuestos > 0 ? factura.subtotal : 0));

  if (
    subtotalCentavos === null ||
    totalCentavos === null ||
    impuestosDeclaradosCentavos === null ||
    ivaCentavos === null ||
    baseCeroCentavos === null ||
    baseGravadaCentavos === null
  ) {
    return { ok: false, lineas: [], total: 0, fecha, error: 'La factura contiene importes inválidos o con más de dos decimales.' };
  }

  if (baseCeroCentavos + baseGravadaCentavos !== subtotalCentavos) {
    return {
      ok: false, lineas: [], total: 0, fecha,
      error: 'El desglose de base gravada y base 0% no coincide con el subtotal. No se generó asiento.',
    };
  }
  if (impuestosDeclaradosCentavos !== ivaCentavos) {
    return {
      ok: false, lineas: [], total: 0, fecha,
      error: 'El comprobante contiene impuestos adicionales o el IVA no está desglosado con claridad. Se requiere revisión manual.',
    };
  }
  if (subtotalCentavos + ivaCentavos !== totalCentavos) {
    return {
      ok: false, lineas: [], total: 0, fecha,
      error: 'Subtotal más IVA no coincide con el importe total. Puede existir propina, retención, descuento u otro concepto no soportado por este generador.',
    };
  }

  if (baseGravadaCentavos > 0) {
    const porcentajes = factura.porcentajesIva || (factura.porcentajeIva ? [factura.porcentajeIva] : []);
    if (porcentajes.length !== 1 || porcentajes[0] !== 15) {
      return {
        ok: false, lineas: [], total: 0, fecha,
        error: 'La factura tiene una tarifa de IVA distinta de 15% o varias tarifas gravadas. Se requiere desglose y cuentas por tarifa antes de contabilizar.',
      };
    }
  }

  const lineas: AsientoContableEntity['lineas'] = [];
  const agregar = (
    codigo: string,
    tipo: CuentaContableEntity['tipo'],
    naturaleza: CuentaContableEntity['naturaleza'],
    palabras: string[],
    debeCentavos: number,
    haberCentavos: number,
  ): string | null => {
    const cuenta = resolverCuentaFactura(cuentas, codigo, tipo, naturaleza, palabras);
    if (!cuenta) return `El plan de cuentas no tiene una cuenta compatible con ${codigo} (${palabras.join(' / ')}). No se usó una cuenta con significado distinto.`;
    if (debeCentavos === 0 && haberCentavos === 0) return null;
    lineas.push({
      cuentaId: cuenta.id || '',
      cuentaCodigo: cuenta.codigo,
      cuentaNombre: cuenta.nombre,
      debe: debeCentavos / 100,
      haber: haberCentavos / 100,
    });
    return null;
  };

  // La dirección (venta/compra) se resuelve por RUC en generarAsientoDesdeFacturaXML.
  if (esVenta) {
    const errorCliente = agregar('1.1.05', 'activo', 'deudora', ['cobrar'], totalCentavos, 0);
    if (errorCliente) return { ok: false, lineas: [], total: 0, fecha, error: errorCliente };

    if (baseGravadaCentavos > 0) {
      const errorVentasGravadas = agregar('4.1.01', 'ingreso', 'acreedora', ['venta'], 0, baseGravadaCentavos);
      if (errorVentasGravadas) return { ok: false, lineas: [], total: 0, fecha, error: errorVentasGravadas };
    }
    if (baseCeroCentavos > 0) {
      const errorVentasCero = agregar('4.1.02', 'ingreso', 'acreedora', ['venta', '0'], 0, baseCeroCentavos);
      if (errorVentasCero) return { ok: false, lineas: [], total: 0, fecha, error: errorVentasCero };
    }
    if (ivaCentavos > 0) {
      const errorIva = agregar('2.1.09', 'pasivo', 'acreedora', ['debito', 'iva'], 0, ivaCentavos);
      if (errorIva) return { ok: false, lineas: [], total: 0, fecha, error: errorIva };
    }
  } else {
    const errorGasto = agregar('6.1.20', 'gasto', 'deudora', ['gastos'], subtotalCentavos, 0);
    if (errorGasto) return { ok: false, lineas: [], total: 0, fecha, error: errorGasto };

    if (ivaCentavos > 0) {
      const errorIva = agregar('1.1.07', 'activo', 'deudora', ['credito', 'iva'], ivaCentavos, 0);
      if (errorIva) return { ok: false, lineas: [], total: 0, fecha, error: errorIva };
    }

    const errorProveedor = agregar('2.1.01', 'pasivo', 'acreedora', ['proveedores'], 0, totalCentavos);
    if (errorProveedor) return { ok: false, lineas: [], total: 0, fecha, error: errorProveedor };
  }

  return { ok: true, lineas, total: totalCentavos / 100, fecha };
}

export async function generarAsientoDesdeFacturaXML(
  empresaId: string,
  empresaRuc: string,
  factura: XMLFacturaData,
): Promise<boolean> {
  const eid = String(empresaId || '').trim();
  if (!eid || !empresaRuc || !factura.numeroDoc) return false;

  if (factura.origen !== 'sri_ecuador' || factura.moneda !== 'USD') {
    console.warn('[AccountingEngine] Factura no contabilizada: únicamente SRI Ecuador en USD está soportado.');
    return false;
  }

  const fecha = normalizarFechaFactura(factura.fechaEmision);
  if (!fecha) {
    console.warn('[AccountingEngine] Factura no contabilizada: fecha de emisión inválida.');
    return false;
  }

  const existentes = await db.asientosContables
    .where('empresaId')
    .equals(eid)
    .filter(asiento => asiento.documentoRef === factura.numeroDoc)
    .first();
  if (existentes) {
    console.warn('[AccountingEngine] Factura no contabilizada: ya existe un asiento o borrador para este comprobante.');
    return false;
  }

  const direccion = clasificarDireccionFactura(factura, empresaRuc);
  if (!direccion) {
    console.warn('[AccountingEngine] Factura no contabilizada: el RUC de la empresa no coincide de forma única con emisor o receptor. Se requiere revisión manual.');
    return false;
  }

  const cuentas = await obtenerPlanCuentas(eid);
  const esVenta = direccion === 'venta';
  const facturaNormalizada = {
    ...factura,
    origen: factura.origen,
    moneda: factura.moneda,
  };
  const resultado = construirLineasFactura(
    facturaNormalizada,
    cuentas,
    esVenta,
  );

  if (!resultado.ok) {
    console.warn('[AccountingEngine] Factura requiere revisión manual:', resultado.error);
    return false;
  }

  const asiento: AsientoContableEntity = {
    id: crypto.randomUUID(),
    empresaId: eid,
    fecha: resultado.fecha,
    descripcion: `Borrador Factura ${esVenta ? 'Venta' : 'Compra'} No. ${factura.numeroDoc} - ${esVenta ? factura.receptorNombre : factura.emisorNombre}`,
    documentoRef: factura.numeroDoc,
    lineas: resultado.lineas,
    total: resultado.total,
    estado: 'borrador',
  };

  const validacion = validarAsientoContable(asiento);
  if (!validacion.valido) {
    console.warn('[AccountingEngine] Factura no contabilizada: asiento descuadrado.', validacion.errores);
    return false;
  }

  try {
    await db.asientosContables.add(asiento);
    return true;
  } catch (error) {
    console.error('[AccountingEngine] No se pudo guardar el borrador de la factura:', error);
    return false;
  }
}
