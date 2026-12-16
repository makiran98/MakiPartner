/**
 * seniorAiAdvisor.ts — Motor de Razonamiento del Copiloto Consultor IA Senior CPA
 *
 * Brinda respuestas expertas en tiempo real sobre tributación, contabilidad NIIF y nómina
 * ecuatoriana, inyectando el contexto vivo de la empresa activa (ventas, compras, IVA, bancos).
 *
 * Estrategia de respuesta (en orden de prioridad):
 *  1. Gemini API (si hay API key configurada) — respuesta inteligente con contexto vivo
 *  2. Motor local de keywords — respuestas offline precisas para preguntas frecuentes
 *  3. Respuesta general de fallback
 */

import { db, type EmpresaEntity } from '../db/database'
import { calcularPreliquidacionFiscal } from './fiscalAdvisor'
import { auditarPeriodoFiscal } from './fiscalAuditorService'
import { consultarGemini, getGeminiApiKey } from './geminiAi'

export interface MensajeChatAdvisor {
  id: string
  emisor: 'usuario' | 'agente'
  texto: string
  timestamp: string
  fuenteLegal?: string
  accionSugerida?: string
}

export interface ContextoEmpresaVivo {
  nombre: string
  ruc: string
  regimen: string
  saldoBancos: number
  ventasMes: number
  comprasMes: number
  ivaPosicion: string
  ivaAPagar: number
  creditoIva: number
  empleadosActivos: number
  riesgoGlosa: string
}

/**
 * Obtiene el contexto contable y fiscal en tiempo real de la empresa
 */
export async function obtenerContextoEmpresaVivo(empresaId: string | number): Promise<ContextoEmpresaVivo> {
  const eid = String(empresaId)
  const empresas: EmpresaEntity[] = await db.empresas.toArray()
  const emp = empresas.find(e => String(e.id) === eid)
  if (!emp) throw new Error(`No existe una empresa con identificador ${eid}. No se generó contexto de otra empresa.`)

  let ventas = 0
  let compras = 0
  let saldoBancos = 0

  const anio = new Date().getFullYear()
  const mes = new Date().getMonth() + 1
  const prefijo = `${anio}-${String(mes).padStart(2, '0')}`

  try {
    const asientos = await db.asientosContables.where('empresaId').equals(eid).toArray()
    for (const a of asientos) {
      if (a.fecha?.startsWith(prefijo)) {
        for (const l of a.lineas) {
          if (l.cuentaCodigo?.startsWith('4.1')) ventas += l.haber
          if (l.cuentaCodigo?.startsWith('5.') || l.cuentaCodigo?.startsWith('6.')) compras += l.debe
          if (l.cuentaCodigo?.startsWith('1.1.01') || l.cuentaCodigo?.startsWith('1.1.02')) {
            saldoBancos += (l.debe - l.haber)
          }
        }
      }
    }
  } catch (e) {
    console.warn('Error leyendo contexto:', e)
  }

  let ivaAPagar = 0
  let creditoIva = 0
  let fiscalDisponible = false
  try {
    const fiscal = await calcularPreliquidacionFiscal(emp)
    ivaAPagar = fiscal.posicionFinalIva.aPagar
    creditoIva = fiscal.posicionFinalIva.creditoTributarioAFavor
    fiscalDisponible = true
  } catch (error) {
    console.warn('[seniorAiAdvisor] No se pudo calcular la posición fiscal:', error)
  }

  let empleadosCount = 0
  try {
    empleadosCount = await db.empleadosCliente.where('estado').equals('Activo').filter(empleado => String(empleado.empresaId || '') === eid).count()
  } catch {}

  let riesgo = 'Bajo (Sin alertas de glosa)'
  try {
    const audit = await auditarPeriodoFiscal(eid, anio, mes)
    if (audit.semaforoRiesgo === 'rojo') {
      riesgo = `Crítico ($${audit.montoEnRiesgoGlosa.toFixed(2)} en riesgo por Art. 103 LORTI)`
    } else if (audit.semaforoRiesgo === 'amarillo') {
      riesgo = `Medio (${audit.totalInconsistencias} observaciones detectadas)`
    }
  } catch {}

  return {
    nombre: emp.nombre,
    ruc: emp.ruc || 'No registrado',
    regimen: emp.regimen || 'No especificado',
    saldoBancos: Math.round(saldoBancos * 100) / 100,
    ventasMes: Math.round(ventas * 100) / 100,
    comprasMes: Math.round(compras * 100) / 100,
    ivaPosicion: !fiscalDisponible ? 'No disponible: cálculo fiscal pendiente o con error' : ivaAPagar > 0 ? `A pagar: ${ivaAPagar.toFixed(2)}` : creditoIva > 0 ? `Crédito a favor: ${creditoIva.toFixed(2)}` : 'Sin saldo de IVA determinado',
    ivaAPagar,
    creditoIva,
    empleadosActivos: empleadosCount,
    riesgoGlosa: riesgo
  }
}

/**
 * Motor de Respuestas Expertas — Gemini API (primario) + Keywords (fallback offline)
 *
 * Si el usuario tiene configurada una API key de Gemini, las consultas se resuelven
 * con IA real inyectando el contexto contable vivo de la empresa. Sin API key,
 * el motor de keywords responde correctamente a las preguntas más frecuentes.
 */
export async function procesarConsultaCpa(
  pregunta: string,
  contexto: ContextoEmpresaVivo
): Promise<{ respuesta: string; fuenteLegal?: string; accionSugerida?: string }> {

  // ─── CAMINO 1: Gemini API Real ──────────────────────────────────────────────
  const apiKey = getGeminiApiKey()
  if (apiKey) {
    try {
      const contextoBrief = [
        `Empresa: ${contexto.nombre} | RUC: ${contexto.ruc} | Régimen: ${contexto.regimen}`,
        `Ventas del mes: $${contexto.ventasMes.toFixed(2)} | Compras/Gastos: $${contexto.comprasMes.toFixed(2)}`,
        `Movimiento neto registrado en cuentas bancarias durante el mes: ${contexto.saldoBancos.toFixed(2)} (no equivale al saldo bancario conciliado)`,
        `Posición IVA: ${contexto.ivaPosicion}`,
        `Colaboradores activos en nómina: ${contexto.empleadosActivos}`,
        `Semáforo de riesgo de glosa SRI: ${contexto.riesgoGlosa}`
      ].join('\n')

      const resultado = await consultarGemini(pregunta, contextoBrief)

      if (resultado.respuesta && !resultado.error) {
        return {
          respuesta: resultado.respuesta,
          fuenteLegal: 'Ley de Régimen Tributario Interno (LORTI) • Código del Trabajo Ecuador'
        }
      }
    } catch (e) {
      console.warn('[seniorAiAdvisor] Gemini no disponible, usando motor local:', e)
    }
  }

  // ─── CAMINO 2: Motor Local de Keywords (Offline 100%) ──────────────────────
  const p = pregunta.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

  // 1. Pregunta sobre Posición Actual / Estado Fiscal General
  if (
    (p.includes('posicion') || p.includes('como estoy') || p.includes('resumen') || p.includes('cuanto debo') || p.includes('situacion')) &&
    !p.includes('retencion') && !p.includes('retener') && !p.includes('iva')
  ) {
    return {
      respuesta: `📊 **Dictamen de Estado Financiero & Fiscal — ${contexto.nombre}:**\n\n` +
        `• **Ventas Facturadas del Mes:** $${contexto.ventasMes.toFixed(2)}\n` +
        `• **Compras y Gastos del Mes:** $${contexto.comprasMes.toFixed(2)}\n` +
        `• **Movimiento neto registrado en cuentas bancarias este mes (no saldo conciliado):** ${contexto.saldoBancos.toFixed(2)}\n` +
        `• **Posición de IVA:** ${contexto.ivaPosicion}\n` +
        `• **Colaboradores en Nómina:** ${contexto.empleadosActivos} activos\n` +
        `• **Semáforo de Glosa:** ${contexto.riesgoGlosa}\n\n` +
        (contexto.ivaAPagar > 0
          ? `💡 **Recomendación Senior:** Debes provisionar **$${contexto.ivaAPagar.toFixed(2)}** antes de la fecha de vencimiento según tu noveno dígito del RUC.`
          : `✅ Tienes **$${contexto.creditoIva.toFixed(2)}** a tu favor que compensará las ventas de los próximos meses.`),
      fuenteLegal: 'Art. 65 y 67 Ley de Régimen Tributario Interno (Declaración de IVA)'
    }
  }

  // 2. Declaración y Liquidación de IVA (Formulario 104)
  if (p.includes('iva') || p.includes('formulario 104') || p.includes('104')) {
    return {
      respuesta: `🧾 **Liquidación de IVA en Ecuador (Formulario 104):**\n\n` +
        `• **Tarifa Vigente:** **15%** (Ley Orgánica para Enfrentar el Conflicto Armado Interno).\n` +
        `• **Fórmula de Liquidación:** IVA en Ventas (Generado) - IVA en Compras (Crédito Tributario) - Retenciones de IVA que te efectuaron = **Impuesto a Pagar o Crédito a Favor**.\n` +
        `• **En tu empresa (${contexto.nombre}):**\n` +
        `  - Ventas del mes: $${contexto.ventasMes.toFixed(2)}\n` +
        `  - Compras del mes: $${contexto.comprasMes.toFixed(2)}\n` +
        `  - Posición estimada: **${contexto.ivaPosicion}**.\n` +
        `• **Fecha de vencimiento:** Según el noveno dígito de tu RUC (${contexto.ruc}).`,
      fuenteLegal: 'Ley de Régimen Tributario Interno (LORTI) Art. 52–67 • Formulario 104 SRI',
      accionSugerida: 'Revisa que todas tus facturas de compra provengan de proveedores con RUC activo y bancarizadas si superan los $1,000.'
    }
  }

  // 3. Retenciones de Impuesto a la Renta (Tarifas y Casilleros)
  if (p.includes('retencion') || p.includes('retener') || p.includes('tabla') || p.includes('porcentaje retencion') || p.includes('tarifa')) {
    if (p.includes('honorario') || p.includes('profesional') || p.includes('abogado') || p.includes('contador')) {
      return {
        respuesta: `💼 **Retención en Honorarios Profesionales:**\n\n` +
          `• **Tarifa:** **10%** de Impuesto a la Renta (Casillero **302** en Formulario 103).\n` +
          `• **Retención de IVA:** **100%** del IVA si eres Agente de Retención o Sociedad.\n` +
          `• **Condición:** Aplica cuando el profesional emite factura con título de tercer o cuarto nivel registrado en Senescyt.`,
        fuenteLegal: 'Resolución NAC-DGERCGC15-00000284 del SRI • Art. 45 LORTI',
        accionSugerida: 'Verifica el título en Senescyt y emite el comprobante de retención electrónico dentro de los 5 días hábiles.'
      }
    }

    if (p.includes('servicio') || p.includes('mantenimiento') || p.includes('transporte')) {
      return {
        respuesta: `🛠️ **Retenciones en Servicios:**\n\n` +
          `• **Servicios con predominio intelectual:** **8%** IR (Casillero **303**).\n` +
          `• **Servicios con predominio de mano de obra:** **2.75%** IR (Casillero **304**).\n` +
          `• **Servicio de transporte de carga o pasajeros:** **1%** IR.\n` +
          `• **Retención de IVA:** **70%** del IVA facturado.`,
        fuenteLegal: 'Resolución NAC-DGERCGC20-00000061 (Reformas Retenciones SRI)',
        accionSugerida: 'Para servicios técnicos operativos aplica 2.75%; para asesorías o consultorías aplica 8%.'
      }
    }

    if (p.includes('bien') || p.includes('compra') || p.includes('mercaderia') || p.includes('suministro')) {
      return {
        respuesta: `📦 **Retención en Transferencia de Bienes Muebles:**\n\n` +
          `• **Tarifa IR:** **1.75%** (Casillero **340** Formulario 103).\n` +
          `• **Retención de IVA:** **30%** del IVA generado.\n` +
          `• Aplica para compras de inventario, suministros de oficina, repuestos y mercaderías en general.`,
        fuenteLegal: 'Reglamento para la Aplicación de la LORTI • Art. 147'
      }
    }

    if (p.includes('arriendo') || p.includes('alquiler') || p.includes('inmueble')) {
      return {
        respuesta: `🏢 **Retención en Arrendamiento de Bienes Inmuebles:**\n\n` +
          `• **Tarifa IR:** **8%** (Casillero **308** Formulario 103).\n` +
          `• **Retención de IVA:** **100%** del IVA si arrienda una persona natural.\n` +
          `• Requiere que el contrato esté debidamente suscrito y se facture mensualmente.`,
        fuenteLegal: 'Art. 43 LORTI • Resolución SRI No. NAC-DGERCGC15-00000284'
      }
    }

    return {
      respuesta: `📋 **Resumen de Tarifas de Retención en la Fuente SRI (Vigentes):**\n\n` +
        `1. **Compra de Bienes Muebles:** 1.75% IR | 30% IVA\n` +
        `2. **Servicios Mano de Obra:** 2.75% IR | 70% IVA\n` +
        `3. **Servicios Intelectuales / Comisiones:** 8% IR | 70% IVA\n` +
        `4. **Honorarios Profesionales:** 10% IR | 100% IVA\n` +
        `5. **Arrendamiento Inmuebles:** 8% IR | 100% IVA\n` +
        `6. **Seguros y Reaseguros:** 1% IR | 70% IVA\n` +
        `7. **Liquidación de Compras:** 1.75% IR | 100% IVA`,
      fuenteLegal: 'Ficha Técnica Oficial Formulario 103 SRI'
    }
  }

  // 4. Bancarización (Art. 103 LORTI)
  if (p.includes('bancarizacion') || p.includes('1000') || p.includes('efectivo') || p.includes('glosa') || p.includes('multa')) {
    return {
      respuesta: `🛑 **Regla de Bancarización Obligatoria (Art. 103 LORTI):**\n\n` +
        `• **Límite:** Todo pago por compras o adquisiciones iguales o superiores a **$1,000.00 USD** (incluido impuestos) DEBE realizarse a través del sistema financiero (transferencia bancaria, cheque, tarjeta de crédito/débito o giro).\n\n` +
        `⚠️ **Consecuencia de Pagar en Efectivo:**\n` +
        `1. El gasto se convierte en **NO DEDUCIBLE** para el Impuesto a la Renta.\n` +
        `2. Se **PIERDE el Crédito Tributario** del IVA pagado.\n` +
        `3. En caso de fiscalización del SRI, se aplica glosa inmediata con un recargo del 20% más intereses de mora.`,
      fuenteLegal: 'Art. 103 Ley de Régimen Tributario Interno • Art. 19 Reglamento LORTI',
      accionSugerida: 'Exige siempre comprobante de transferencia bancaria y adjúntalo digitalmente al comprobante en MakiPartner.'
    }
  }

  // 5. Régimen RIMPE (Negocio Popular vs Emprendedor)
  if (p.includes('rimpe') || p.includes('negocio popular') || p.includes('emprendedor') || p.includes('regimen')) {
    return {
      respuesta: `🏷️ **Estructura del Régimen RIMPE en Ecuador:**\n\n` +
        `• **RIMPE Negocio Popular:**\n` +
        `  - Ingresos brutos anuales: Hasta **$20,000 USD**.\n` +
        `  - Emite notas de venta o facturas con tarifa 0% IVA.\n` +
        `  - Cuota fija anual progresiva de Impuesto a la Renta ($60 a $150).\n` +
        `  - **No son agentes de retención** salvo en nómina.\n\n` +
        `• **RIMPE Emprendedor:**\n` +
        `  - Ingresos brutos anuales: De **$20,001 a $300,000 USD**.\n` +
        `  - Emite facturas con IVA tarifa general 15%.\n` +
        `  - Retención que les aplican los clientes: **1% IR** en bienes y servicios.\n` +
        `  - Declaración semestral de IVA (o mensual voluntaria).\n\n` +
        `• **Régimen General:** Ingresos > $300,000 o actividades no sujetas (profesionales, arriendos, comisionistas).`,
      fuenteLegal: 'Ley Orgánica para el Desarrollo Económico y Sostenibilidad Fiscal (RIMPE)'
    }
  }

  // 6. Nómina, IESS y Beneficios Sociales
  if (p.includes('nomina') || p.includes('sueldo') || p.includes('iess') || p.includes('decimo') || p.includes('vacacion') || p.includes('fondo de reserva')) {
    return {
      respuesta: `💼 **Obligaciones Laborales y Aportes IESS en Ecuador:**\n\n` +
        `• **Aporte Personal IESS:** **9.45%** (se descuenta del sueldo del trabajador).\n` +
        `• **Aporte Patronal IESS:** **12.15%** (11.15% IESS + 0.5% SECAP + 0.5% IECE a cargo del empleador).\n` +
        `• **Décimo Tercer Sueldo (Bono Navideño):** 1/12 de todas las remuneraciones percibidas del 1 de diciembre al 30 de noviembre. Fecha límite de pago: **24 de diciembre**.\n` +
        `• **Décimo Cuarto Sueldo (Bono Escolar):** 1 SBU vigente ($460.00 en 2026 = $38.33 mensual si se acumula). Fecha límite: 15 de marzo (Costa/Galápagos) o 15 de agosto (Sierra/Amazonía).\n` +
        `• **Fondos de Reserva:** **8.33%** a partir del mes 13 de trabajo continuo.\n` +
        `• **Vacaciones:** 15 días anuales ininterrumpidos (equivalente a la 1/24 ava parte del salario).`,
      fuenteLegal: 'Código del Trabajo Art. 111 y 113 • Ley de Seguridad Social (IESS)',
      accionSugerida: 'Puedes ir a la pestaña Recursos Humanos → Contabilizar Rol para generar el asiento balanceado ROL-YYYY-MM con 1 solo clic.'
    }
  }

  // 7. Deducibilidad de Vehículos y Gastos de Viaje
  if (p.includes('vehiculo') || p.includes('carro') || p.includes('camioneta') || p.includes('viaje') || p.includes('hotel')) {
    return {
      respuesta: `🚗 **Deducibilidad de Vehículos e Inversiones de Transporte:**\n\n` +
        `• **Límite de Depreciación Deducible:** Hasta un valor de adquisición de **$35,000 USD** (excluidos vehículos de carga o transporte comercial).\n` +
        `• Si compras un automóvil particular de $50,000, solo los primeros $35,000 son deducibles; el excedente ($15,000) genera gasto no deducible proporcional.\n` +
        `• **Gastos de Combustible y Mantenimiento:** Deducibles si el vehículo está a nombre de la empresa y cuenta con bitácora de movilización del giro del negocio.`,
      fuenteLegal: 'Art. 10 Numeral 7 LORTI • Reglamento de Aplicación LORTI'
    }
  }

  // Respuesta General Inteligente Consultiva
  return {
    respuesta: `🤖 **Análisis del Agente CPA:**\n\n` +
      `Para la consulta: *"${pregunta}"*\n\n` +
      `En el contexto actual de tu empresa (**${contexto.nombre}**):\n` +
      `• Mantienes **${contexto.empleadosActivos}** colaboradores activos en nómina.\n` +
      `• Tu saldo operativo en cuentas es de **$${contexto.saldoBancos.toFixed(2)}**.\n` +
      `• Tu posición tributaria inmediata de IVA es: **${contexto.ivaPosicion}**.\n\n` +
      `Como regla contable general: Todo gasto que desees deducir debe cumplir con el **Principio de Causalidad** (Art. 10 LORTI), contar con comprobante electrónico válido no emitido por una empresa fantasma y superar la prueba de bancarización (Art. 103 LORTI si supera los $1,000).\n\n` +
      `¿Deseas que profundice en la contabilización en partida doble o en el casillero exacto del SRI?`,
    fuenteLegal: 'Ley de Régimen Tributario Interno (LORTI) del Ecuador'
  }
}
