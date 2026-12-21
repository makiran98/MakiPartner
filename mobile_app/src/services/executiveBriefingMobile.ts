/**
 * Generador de Dictamen Ejecutivo Contable y Fiscal para WhatsApp en MakiPartner Mobile.
 * Transforma datos fiscales en reportes profesionales listos para enviar a clientes.
 */

import { PreliquidacionFiscalMobile } from './fiscalMobileService';

/**
 * Genera el texto del dictamen ejecutivo para WhatsApp con formato enriquecido
 */
export function generarDictamenEjecutivoWhatsApp(
  liq: PreliquidacionFiscalMobile,
  contadorNombre: string = 'Tu Contador MakiPartner'
): string {
  const lineas: string[] = [];

  lineas.push(`📊 *DICTAMEN FISCAL Y CONTABLE — PERIODO ${liq.periodo}*`);
  lineas.push(`🏢 *Cliente:* ${liq.razonSocial}`);
  lineas.push(`📋 *RUC:* ${liq.ruc}`);
  lineas.push(`⚖️ *Régimen:* ${liq.regimen}`);
  lineas.push(`📅 *Fecha Límite SRI:* ${liq.fechaLimiteDeclaracion} (${liq.diasRestantes > 0 ? `${liq.diasRestantes} días restantes` : '¡VENCIDO!'})`);
  lineas.push(``);

  lineas.push(`📑 *1. FORMULARIO 104 (DECLARACIÓN DE IVA)*`);
  lineas.push(`• Total Ventas (15% + 0%): $${liq.totalVentas.toFixed(2)}`);
  lineas.push(`• Débito Fiscal IVA generado: $${liq.debitoFiscalIva.toFixed(2)}`);
  lineas.push(`• Total Compras registradas: $${liq.totalCompras.toFixed(2)}`);
  lineas.push(`• Crédito Tributario IVA: $${liq.creditoTributarioAplicable.toFixed(2)}`);

  if (liq.saldoIvaAPagar > 0) {
    lineas.push(`👉 *VALOR IVA A PAGAR:* $${liq.saldoIvaAPagar.toFixed(2)}`);
  } else {
    lineas.push(`👉 *SALDO A FAVOR (Crédito próx. mes):* $${liq.saldoCreditoFavorMesSiguiente.toFixed(2)}`);
  }
  lineas.push(``);

  lineas.push(`📑 *2. FORMULARIO 103 (RETENCIONES EN LA FUENTE)*`);
  lineas.push(`• Retenciones de Impuesto a la Renta: $${liq.retencionesRentaEmitidas.toFixed(2)}`);
  lineas.push(`• Retenciones de IVA emitidas: $${liq.retencionesIvaEmitidas.toFixed(2)}`);
  lineas.push(`👉 *TOTAL RETENCIONES A PAGAR:* $${liq.totalPagarRetenciones103.toFixed(2)}`);
  lineas.push(``);

  lineas.push(`💰 *TOTAL CONSOLIDADO IMPUESTOS A PAGAR:* $${liq.totalImpuestosPagarMes.toFixed(2)}`);
  lineas.push(``);

  if (liq.alertas && liq.alertas.length > 0) {
    lineas.push(`⚠️ *OBSERVACIONES DEL CONTADOR SENIOR:*`);
    liq.alertas.forEach(a => lineas.push(`- ${a}`));
    lineas.push(``);
  }

  lineas.push(`_Emitido por ${contadorNombre} mediante MakiPartner Despacho Digital._`);

  return lineas.join('\n');
}

/**
 * Abre WhatsApp con el dictamen pre-cargado
 */
export function enviarDictamenWhatsAppWeb(
  liq: PreliquidacionFiscalMobile,
  telefono?: string,
  contadorNombre?: string
): void {
  const texto = generarDictamenEjecutivoWhatsApp(liq, contadorNombre);
  const encoded = encodeURIComponent(texto);

  let url = `https://wa.me/?text=${encoded}`;
  if (telefono) {
    const cleanPhone = telefono.replace(/[^0-9]/g, '');
    const phoneWithCountry = cleanPhone.startsWith('593') ? cleanPhone : `593${cleanPhone.replace(/^0/, '')}`;
    url = `https://wa.me/${phoneWithCountry}?text=${encoded}`;
  }

  window.open(url, '_blank');
}
