/**
 * calendarioAutoSeeder.ts — Sembrador Automático del Calendario Fiscal Anual
 *
 * Calcula y persiste en la base de datos todos los eventos fiscales del año
 * para una empresa, basándose únicamente en su RUC (noveno dígito = día de vencimiento SRI).
 *
 * Eventos generados automáticamente:
 *  - 12 declaraciones de IVA mensuales (Formulario 104)
 *  - 12 declaraciones de Retenciones en la Fuente (Formulario 103)
 *  - 12 pagos de aportes IESS patronales
 *  - Pago 13ro Sueldo (15 de diciembre)
 *  - Pago 14to Sueldo (15 de agosto)
 *  - Anticipos de Impuesto a la Renta (julio y septiembre)
 *  - Declaración Impuesto a la Renta Anual (abril del año siguiente)
 *  - Presentación del ATS (anexo transaccional semestral)
 */

import { db, type EventoFiscalEntity } from '../db/database'
import { getDiaVencimientoSRI } from './fiscalAdvisor'

const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
]

function fechaFormateada(anio: number, mes: number, dia: number): string {
  // Ajustar si el día no existe en el mes (ej: 30 de febrero → 28)
  const ultimoDia = new Date(anio, mes, 0).getDate()
  const diaReal = Math.min(dia, ultimoDia)
  const mm = String(mes).padStart(2, '0')
  const dd = String(diaReal).padStart(2, '0')
  return `${anio}-${mm}-${dd}`
}

/**
 * Genera el ID único de un evento fiscal para evitar duplicados
 */
function eventoId(empresaId: string, tipo: string, anio: number, mes: number): string {
  return `fiscal-${empresaId}-${tipo}-${anio}-${String(mes).padStart(2, '0')}`
}

/**
 * Puebla el calendario fiscal completo de una empresa para el año indicado.
 * Si los eventos ya existen (mismo ID), los actualiza con la información más reciente.
 */
export async function sembrarCalendarioFiscal(
  empresaId: string | number,
  ruc: string,
  empresaNombre: string,
  anio = new Date().getFullYear(),
  tieneEmpleados = false
): Promise<{ creados: number; actualizados: number }> {
  const eid = String(empresaId)
  const diaVenc = getDiaVencimientoSRI(ruc)

  let creados = 0
  let actualizados = 0

  const eventos: EventoFiscalEntity[] = []

  // ── 1. IVA MENSUAL (12 declaraciones) ──────────────────────────────────────
  for (let mes = 1; mes <= 12; mes++) {
    // El vencimiento del mes M cae en el mes M+1
    const mesVenc = mes === 12 ? 1 : mes + 1
    const anioVenc = mes === 12 ? anio + 1 : anio
    const fechaVenc = fechaFormateada(anioVenc, mesVenc, diaVenc)

    eventos.push({
      id: eventoId(eid, 'IVA104', anio, mes),
      fecha: fechaVenc,
      titulo: `📋 IVA Formulario 104 — ${MESES[mes - 1]} ${anio}`,
      tipo: 'impuesto',
      descripcion: `Declaración mensual de IVA (Formulario 104) correspondiente a ${MESES[mes - 1]} ${anio}. Día límite: ${diaVenc} de ${MESES[mesVenc - 1]}. RUC: ${ruc}.`,
      clientesIds: [eid],
      declaradoPor: {}
    })
  }

  // ── 2. RETENCIONES EN LA FUENTE (12 declaraciones Formulario 103) ──────────
  for (let mes = 1; mes <= 12; mes++) {
    const mesVenc = mes === 12 ? 1 : mes + 1
    const anioVenc = mes === 12 ? anio + 1 : anio
    const fechaVenc = fechaFormateada(anioVenc, mesVenc, diaVenc)

    eventos.push({
      id: eventoId(eid, 'RET103', anio, mes),
      fecha: fechaVenc,
      titulo: `🏷️ Retenciones F.103 — ${MESES[mes - 1]} ${anio}`,
      tipo: 'retencion',
      descripcion: `Declaración mensual de Retenciones en la Fuente (Formulario 103) de ${MESES[mes - 1]} ${anio}. Verificar casilleros 302–899 y emitir comprobantes electrónicos.`,
      clientesIds: [eid],
      declaradoPor: {}
    })
  }

  // ── 3. APORTE IESS PATRONAL (12 pagos mensuales) ───────────────────────────
  if (tieneEmpleados) {
    for (let mes = 1; mes <= 12; mes++) {
      // IESS vence el día 15 del mes siguiente
      const mesVenc = mes === 12 ? 1 : mes + 1
      const anioVenc = mes === 12 ? anio + 1 : anio
      const fechaVenc = fechaFormateada(anioVenc, mesVenc, 15)

      eventos.push({
        id: eventoId(eid, 'IESS', anio, mes),
        fecha: fechaVenc,
        titulo: `👥 IESS Aportes — ${MESES[mes - 1]} ${anio}`,
        tipo: 'pago',
        descripcion: `Pago de aportes IESS (patronal 12.15% + personal 9.45%) correspondiente a la nómina de ${MESES[mes - 1]} ${anio}. Vence el 15 de ${MESES[mesVenc - 1]}.`,
        clientesIds: [eid],
        declaradoPor: {}
      })
    }

    // ── 4. DÉCIMO TERCER SUELDO (15 de diciembre) ──────────────────────────
    eventos.push({
      id: eventoId(eid, '13ERO', anio, 12),
      fecha: fechaFormateada(anio, 12, 15),
      titulo: `🎄 13er Sueldo — ${empresaNombre}`,
      tipo: 'pago',
      descripcion: `Pago del Décimo Tercer Sueldo (Navidad). Fecha límite: 15 de diciembre ${anio}. Corresponde a 1/12 de las remuneraciones del período diciembre ${anio - 1} – noviembre ${anio}.`,
      clientesIds: [eid],
      declaradoPor: {}
    })

    // ── 5. DÉCIMO CUARTO SUELDO (15 de agosto, Sierra/Oriente) ────────────
    eventos.push({
      id: eventoId(eid, '14TO', anio, 8),
      fecha: fechaFormateada(anio, 8, 15),
      titulo: `📚 14to Sueldo — ${empresaNombre}`,
      tipo: 'pago',
      descripcion: `Pago del Décimo Cuarto Sueldo (regreso a clases Sierra/Oriente). Fecha límite: 15 de agosto ${anio}. Valor: 1 SBU vigente ($460.00 en 2026).`,
      clientesIds: [eid],
      declaradoPor: {}
    })
  }

  // ── 6. ANTICIPOS DE IMPUESTO A LA RENTA ────────────────────────────────────
  // Primero cuota: julio
  eventos.push({
    id: eventoId(eid, 'ANTIR1', anio, 7),
    fecha: fechaFormateada(anio, 7, diaVenc),
    titulo: `💰 1ra Cuota Anticipo IR — ${anio}`,
    tipo: 'impuesto',
    descripcion: `Primera cuota del Anticipo de Impuesto a la Renta ${anio}. Equivale al 50% del anticipo calculado en la declaración del año anterior. Art. 41 LORTI.`,
    clientesIds: [eid],
    declaradoPor: {}
  })

  // Segunda cuota: septiembre
  eventos.push({
    id: eventoId(eid, 'ANTIR2', anio, 9),
    fecha: fechaFormateada(anio, 9, diaVenc),
    titulo: `💰 2da Cuota Anticipo IR — ${anio}`,
    tipo: 'impuesto',
    descripcion: `Segunda cuota del Anticipo de Impuesto a la Renta ${anio}. Equivale al 50% restante del anticipo calculado. Art. 41 LORTI.`,
    clientesIds: [eid],
    declaradoPor: {}
  })

  // ── 7. DECLARACIÓN ANUAL IMPUESTO A LA RENTA (abril año siguiente) ────────
  const anioSig = anio + 1
  // Personas Naturales: hasta el 31 de marzo; Sociedades: hasta el 30 de abril
  const mesIR = ruc.charAt(2) === '9' ? 4 : 3 // tercer dígito 9 = Sociedad
  const diaIR = mesIR === 4 ? diaVenc : 28
  eventos.push({
    id: eventoId(eid, 'IR', anio, 0), // mes 0 = ejercicio fiscal
    fecha: fechaFormateada(anioSig, mesIR, diaIR),
    titulo: `📊 Declaración IR Anual — Ejercicio ${anio}`,
    tipo: 'impuesto',
    descripcion: `Declaración del Impuesto a la Renta (Formulario 101/102) correspondiente al ejercicio fiscal ${anio}. Presentar en ${MESES[mesIR - 1]} ${anioSig} con la conciliación tributaria y estados financieros NIIF.`,
    clientesIds: [eid],
    declaradoPor: {}
  })

  // ── 8. ANEXO TRANSACCIONAL SEMESTRAL (ATS) ─────────────────────────────────
  // Semestre 1 (enero-junio): vence en agosto
  eventos.push({
    id: eventoId(eid, 'ATS1', anio, 8),
    fecha: fechaFormateada(anio, 8, diaVenc),
    titulo: `📎 ATS Semestre 1 — ${anio}`,
    tipo: 'retencion',
    descripcion: `Presentación del Anexo Transaccional Semestral (ATS) — Primer semestre ${anio} (enero-junio). Subir archivo XML al portal SRI en Línea.`,
    clientesIds: [eid],
    declaradoPor: {}
  })

  // Semestre 2 (julio-diciembre): vence en febrero del año siguiente
  eventos.push({
    id: eventoId(eid, 'ATS2', anio, 2),
    fecha: fechaFormateada(anioSig, 2, diaVenc),
    titulo: `📎 ATS Semestre 2 — ${anio}`,
    tipo: 'retencion',
    descripcion: `Presentación del Anexo Transaccional Semestral (ATS) — Segundo semestre ${anio} (julio-diciembre). Subir archivo XML al portal SRI en Línea en ${MESES[1]} ${anioSig}.`,
    clientesIds: [eid],
    declaradoPor: {}
  })

  // ── Persistir todos los eventos en la base de datos ──────────────────────
  for (const evento of eventos) {
    try {
      const existente = await db.eventosFiscales.get(evento.id!)
      if (existente) {
        await db.eventosFiscales.put(evento)
        actualizados++
      } else {
        await db.eventosFiscales.put(evento)
        creados++
      }
    } catch (e) {
      console.warn(`[calendarioAutoSeeder] Error guardando evento ${evento.id}:`, e)
    }
  }

  // Disparar evento para que el CalendarioFiscal se recargue si está visible
  window.dispatchEvent(new CustomEvent('maki_calendario_actualizado', {
    detail: { empresaId: eid, anio, creados, actualizados }
  }))

  return { creados, actualizados }
}

/**
 * Siembra el calendario para TODAS las empresas registradas en la base de datos.
 * Se llama al iniciar la app.
 */
export async function sembrarCalendarioTodasEmpresas(
  anio = new Date().getFullYear()
): Promise<void> {
  try {
    const empresas = await db.empresas.toArray()
    if (empresas.length === 0) return

    for (const empresa of empresas) {
      const tieneEmpleados = await db.empleadosCliente
        .where('estado').equals('Activo').count() > 0

      await sembrarCalendarioFiscal(
        String(empresa.id),
        empresa.ruc || '0000000001',
        empresa.nombre,
        anio,
        tieneEmpleados
      )
    }

    console.info(`[calendarioAutoSeeder] Calendario fiscal ${anio} sembrado para ${empresas.length} empresa(s).`)
  } catch (e) {
    console.warn('[calendarioAutoSeeder] Error sembrando calendario:', e)
  }
}

/**
 * Obtiene todos los eventos fiscales registrados en la base de datos local
 */
export async function getEventosFiscales(): Promise<EventoFiscalEntity[]> {
  try {
    return await db.eventosFiscales.toArray()
  } catch (e) {
    console.warn('[calendarioAutoSeeder] Error obteniendo eventos:', e)
    return []
  }
}
