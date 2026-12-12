/**
 * Servicio de Preliquidación Fiscal y Cálculo Tributario para MakiPartner Mobile.
 * Preliquidación orientativa basada en comprobantes reales; no sustituye la declaración oficial del SRI.
 */

import { EmpresaMobile, EscaneoMobile, VencimientoMobile } from '../types';
import { ajustarFechaVencimientoSRI } from '../../../shared/calendarioFecha';

export interface PreliquidacionFiscalMobile {
  empresaId: string;
  razonSocial: string;
  ruc: string;
  regimen: string;
  periodo: string; // ej: '2026-09'
  fechaLimiteDeclaracion: string;
  diasRestantes: number;
  esVencido: boolean;
  esUrgente: boolean;

  // Ventas (Formulario 104)
  ventasGravadas15: number;
  ventasTarifa0: number;
  totalVentas: number;
  debitoFiscalIva: number; // Cas. 421

  // Compras (Formulario 104)
  comprasGravadas15: number;
  comprasTarifa0: number;
  totalCompras: number;
  creditoTributarioIva: number; // Cas. 520

  // Liquidación del Impuesto
  factorProporcionalidad: number; // ventas gravadas / ventas totales
  creditoTributarioAplicable: number;
  ivaCausado: number; // Cas. 601
  retencionesIvaQueLeHicieron: number;
  saldoIvaAPagar: number; // Cas. 699
  saldoCreditoFavorMesSiguiente: number;

  // Retenciones en la Fuente que debe declarar (Formulario 103)
  retencionesRentaEmitidas: number;
  retencionesIvaEmitidas: number;
  totalPagarRetenciones103: number;

  totalImpuestosPagarMes: number;
  nivelRiesgo: 'bajo' | 'medio' | 'urgente';
  alertas: string[];
}

/**
 * Calcula la fecha de vencimiento según el noveno dígito del RUC (Ecuador)
 */
export function calcularVencimientoNovenoDigito(ruc: string, periodoYYYYMM: string, feriadosLocales: string[] = []): string {
  const rucNormalizado = String(ruc || '').replace(/\D/g, '');
  if (rucNormalizado.length !== 13 || /^0+$/.test(rucNormalizado) || rucNormalizado === '0000000001') return '';
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodoYYYYMM)) return '';
  const digito = rucNormalizado.charAt(8);

  const tablaDias: Record<string, number> = {
    '1': 10,
    '2': 12,
    '3': 14,
    '4': 16,
    '5': 18,
    '6': 20,
    '7': 22,
    '8': 24,
    '9': 26,
    '0': 28
  };

  const dia = tablaDias[digito] || 20;

  // El mes de vencimiento es el mes siguiente al periodo fiscal
  const [anioStr, mesStr] = periodoYYYYMM.split('-');
  let anio = parseInt(anioStr, 10);
  let mes = parseInt(mesStr, 10) + 1;
  if (mes > 12) {
    mes = 1;
    anio += 1;
  }

  const mesFormatted = mes.toString().padStart(2, '0');
  const diaFormatted = dia.toString().padStart(2, '0');

  return ajustarFechaVencimientoSRI(`${anio}-${mesFormatted}-${diaFormatted}`, feriadosLocales);
}

/**
 * Compila la preliquidación en tiempo real a partir de comprobantes
 */
export function compilarPreliquidacionEmpresa(
  empresa: EmpresaMobile,
  escaneos: EscaneoMobile[],
  periodo: string = new Date().toISOString().slice(0, 7)
): PreliquidacionFiscalMobile {
  // Filtrar comprobantes del cliente y periodo
  const comprobantesCliente = escaneos.filter(e => {
    const rucEmpresa = String(empresa.ruc || '').replace(/\D/g, '');
    const rucEscaneo = String(e.empresaRuc || '').replace(/\D/g, '');
    const matchEmpresa = e.empresaId === empresa.id || (rucEscaneo && rucEscaneo === rucEmpresa);
    const matchPeriodo = Boolean(e.fechaEmision && e.fechaEmision.startsWith(periodo));
    return matchEmpresa && matchPeriodo;
  });

  let ventasGravadas15 = 0;
  let ventasTarifa0 = 0;
  let comprasGravadas15 = 0;
  let comprasTarifa0 = 0;
  let retencionesIvaQueLeHicieron = 0;
  let ivaVentasRegistrado = 0;
  let ivaComprasRegistrado = 0;
  let retencionesRentaEmitidas = 0;
  let retencionesIvaEmitidas = 0;

  comprobantesCliente.forEach(c => {
    const tipo = (c.tipoComprobante || '').toLowerCase();
    const subtotal = Number(c.subtotal) || 0;
    const iva = Number(c.iva) || 0;

    if (tipo.includes('venta')) {
      ivaVentasRegistrado += iva;
      if (iva > 0) {
        ventasGravadas15 += subtotal;
      } else {
        ventasTarifa0 += subtotal;
      }
    } else if (tipo.includes('retención') || tipo.includes('retencion')) {
      retencionesIvaQueLeHicieron += iva;
    } else {
      // Compras o gastos por defecto
      ivaComprasRegistrado += iva;
      if (iva > 0) {
        comprasGravadas15 += subtotal;
      } else {
        comprasTarifa0 += subtotal;
      }
      // Las retenciones emitidas no se infieren de una compra: requieren el comprobante real.
    }
  });

  // No inventar ventas, compras ni retenciones cuando no hay comprobantes reales.

  const debitoFiscalIva = +ivaVentasRegistrado.toFixed(2);
  const creditoTributarioIva = +ivaComprasRegistrado.toFixed(2);

  const totalVentas = +(ventasGravadas15 + ventasTarifa0).toFixed(2);
  const totalCompras = +(comprasGravadas15 + comprasTarifa0).toFixed(2);

  const factorProporcionalidad = totalVentas > 0
    ? +((ventasGravadas15 / totalVentas)).toFixed(4)
    : 0;

  const creditoTributarioAplicable = +(creditoTributarioIva * factorProporcionalidad).toFixed(2);
  const diferenciaIva = +(debitoFiscalIva - creditoTributarioAplicable).toFixed(2);

  let saldoIvaAPagar = 0;
  let saldoCreditoFavorMesSiguiente = 0;

  if (diferenciaIva > 0) {
    saldoIvaAPagar = +(diferenciaIva - retencionesIvaQueLeHicieron).toFixed(2);
    if (saldoIvaAPagar < 0) saldoIvaAPagar = 0;
  } else {
    saldoCreditoFavorMesSiguiente = Math.abs(diferenciaIva);
  }

  const totalPagarRetenciones103 = +(retencionesRentaEmitidas + retencionesIvaEmitidas).toFixed(2);
  const totalImpuestosPagarMes = +(saldoIvaAPagar + totalPagarRetenciones103).toFixed(2);

  // Vencimiento oficial por noveno dígito
  const rucNormalizado = String(empresa.ruc || '').replace(/\D/g, '');
  const fechaLimite = calcularVencimientoNovenoDigito(rucNormalizado, periodo, empresa.feriadosLocales || []);
  const hoy = new Date();
  const limite = fechaLimite ? new Date(fechaLimite + 'T23:59:59') : null;
  const diffTime = limite ? limite.getTime() - hoy.getTime() : 0;
  const diasRestantes = limite ? Math.ceil(diffTime / (1000 * 60 * 60 * 24)) : 0;

  const esVencido = Boolean(fechaLimite && diasRestantes < 0);
  const esUrgente = Boolean(fechaLimite && diasRestantes >= 0 && diasRestantes <= 3);

  const alertas: string[] = [];
  if (comprobantesCliente.length === 0) alertas.push('No hay comprobantes registrados para esta empresa y período; los valores permanecen en cero.');
  if (!fechaLimite) alertas.push('No se puede calcular el vencimiento sin un RUC ecuatoriano válido de 13 dígitos.');
  if (empresa.esAgenteRetencion && retencionesRentaEmitidas === 0 && retencionesIvaEmitidas === 0) alertas.push('Esta empresa consta como agente de retención; las retenciones emitidas no se estiman. Registra los comprobantes reales para calcularlas.');
  if (esVencido) {
    alertas.push(`¡Plazo de declaración vencido hace ${Math.abs(diasRestantes)} días! Aplican multas e intereses.`);
  } else if (esUrgente) {
    alertas.push(`Vencimiento inminente en ${diasRestantes} día(s). Prioridad alta.`);
  }

  if (creditoTributarioIva > debitoFiscalIva * 1.5) {
    alertas.push('El crédito tributario excede ampliamente las ventas. Verifique facturas de compras.');
  }

  const nivelRiesgo: 'bajo' | 'medio' | 'urgente' = fechaLimite && (esVencido || esUrgente)
    ? 'urgente'
    : (saldoIvaAPagar > 1500 ? 'medio' : 'bajo');

  return {
    empresaId: empresa.id,
    razonSocial: empresa.razonSocial || empresa.nombreComercial || 'Empresa',
    ruc: rucNormalizado,
    regimen: empresa.regimen || 'Régimen General',
    periodo,
    fechaLimiteDeclaracion: fechaLimite,
    diasRestantes,
    esVencido,
    esUrgente,
    ventasGravadas15,
    ventasTarifa0,
    totalVentas,
    debitoFiscalIva,
    comprasGravadas15,
    comprasTarifa0,
    totalCompras,
    creditoTributarioIva,
    factorProporcionalidad,
    creditoTributarioAplicable,
    ivaCausado: debitoFiscalIva,
    retencionesIvaQueLeHicieron,
    saldoIvaAPagar,
    saldoCreditoFavorMesSiguiente,
    retencionesRentaEmitidas,
    retencionesIvaEmitidas,
    totalPagarRetenciones103,
    totalImpuestosPagarMes,
    nivelRiesgo,
    alertas
  };
}
