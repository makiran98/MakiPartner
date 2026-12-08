/**
 * seniorFinancialContext.ts — Compilador de Contexto Financiero en Vivo
 * Extrae y sintetiza el estado contable, impositivo y financiero real de la empresa
 * para inyectarlo en el Copiloto IA y permitir asesoría de nivel Contador Senior CPA.
 */
import { db } from '../db/database'
import { calcularPreliquidacionFiscal } from './fiscalAdvisor'
import { calcularBalanceComprobacion } from './balanceComprobacion'

export async function compilarContextoFinancieroSenior(empresaId: string | number): Promise<string> {
  try {
    const eid = Number(empresaId)
    const empresa = await db.empresas.get(eid)
    if (!empresa) {
      return 'No hay información de empresa activa seleccionada en la base de datos local.'
    }

    const hoy = new Date()
    const mesActual = hoy.getMonth() + 1
    const anioActual = hoy.getFullYear()

    // 1. Obtener Pre-Liquidación Fiscal
    let fiscalTexto = 'Pre-liquidación fiscal no calculada aún.'
    try {
      const pre = await calcularPreliquidacionFiscal(empresa)
      const pos = pre.posicionFinalIva
      fiscalTexto = `
- Período Fiscal: ${pre.periodo}
- Ventas Totales (Base Imponible): $${pre.ventas.baseImponible.toFixed(2)}
- IVA en Ventas Generado: $${pre.ventas.ivaGenerado.toFixed(2)}
- Compras Totales (Base Imponible): $${pre.compras.baseImponible.toFixed(2)}
- Crédito Tributario IVA Compras (15%): $${pre.compras.ivaCreditoTributario.toFixed(2)}
- Posición Final de IVA: ${pos.aPagar > 0 ? `A PAGAR AL SRI: $${pos.aPagar.toFixed(2)}` : `CRÉDITO TRIBUTARIO A FAVOR: $${pos.creditoTributarioAFavor.toFixed(2)}`}
- Semáforo de Riesgo Tributario: ${pre.semaforo.toUpperCase()}
- Calendario SRI (según 9no dígito): Vence el día ${pre.fechaVencimientoSRI} (${pre.diasRestantes} días restantes)
- Alertas SRI: ${pre.alertasRiesgo.length ? pre.alertasRiesgo.map(a => `${a.titulo} (${a.descripcion})`).join('; ') : 'Ninguna alerta crítica'}
- Dictamen Previo del Agente: ${pre.recomendacionesSenior.join(' | ')}
`
    } catch (e: any) {
      console.warn('[seniorFinancialContext] Error en preliquidación:', e)
    }

    // 2. Obtener Balance de Comprobación y Resultados
    let balanceTexto = 'Balance no disponible.'
    try {
      const bal = await calcularBalanceComprobacion(eid, anioActual, mesActual)
      balanceTexto = `
- Total Débitos del Período: $${bal.totalDebitos.toFixed(2)}
- Total Créditos del Período: $${bal.totalHaberes.toFixed(2)}
- Balance Cuadrado: ${bal.cuadra ? 'SÍ (Partida Doble Exacta)' : 'NO (Descuadre detectado)'}
- Utilidad/Pérdida Neta Proyectada en el Período: $${bal.utilidadPerdida.toFixed(2)}
- Cuentas con Mayor Movimiento:
${bal.lineas
  .filter(l => l.movimientoDebe > 0 || l.movimientoHaber > 0)
  .slice(0, 8)
  .map(l => `  * [${l.codigo}] ${l.nombre} (${l.tipo}): Debe $${l.movimientoDebe.toFixed(2)}, Haber $${l.movimientoHaber.toFixed(2)}, Saldo $${(l.saldoDeudorFinal || l.saldoAcreedor2).toFixed(2)}`)
  .join('\n')}
`
    } catch (e: any) {
      console.warn('[seniorFinancialContext] Error en balance:', e)
    }

    // 3. Asientos en Borrador
    let asientosBorradorCount = 0
    try {
      asientosBorradorCount = await db.asientosContables
        .where('empresaId')
        .equals(String(eid))
        .and(a => a.estado === 'borrador')
        .count()
    } catch {}

    return `
EMPRESA AUDITADA:
- Razón Social: ${empresa.nombre}
- RUC: ${empresa.ruc}
- Tipo: ${empresa.tipo || 'Sociedad'}
- Asientos Contables Pendientes en Borrador: ${asientosBorradorCount}

SITUACIÓN TRIBUTARIA VIGENTE (SRI ECUADOR):
${fiscalTexto}

SITUACIÓN CONTABLE Y FINANCIERA EN LIBROS:
${balanceTexto}

INSTRUCCIÓN ESPECIAL PARA TI (CONTADOR SENIOR CPA):
Utiliza las cifras EXACTAS reportadas arriba para fundamentar tus respuestas, diagnósticos y sugerencias. Si el usuario pregunta sobre impuestos o saldos, menciona los montos reales de su contabilidad. Si detectas oportunidades de optimización fiscal legal o alertas de vencimiento, señálalas proactivamente.
`.trim()
  } catch (err: any) {
    console.error('[seniorFinancialContext] Error general:', err)
    return 'Contexto contable no disponible debido a un error de lectura.'
  }
}
