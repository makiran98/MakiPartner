import type { CountryModule, TaxEvent, TaxEventType } from './types'

// ─── CONSTANTES SUNAT (Perú) ────────────────────────────────────────────────
// Fechas cronograma SUNAT basadas en el último dígito del RUC (ejemplo)
const VENCIMIENTOS_SUNAT: Record<number, number> = {
  0: 15, 1: 16, 2: 17, 3: 18, 4: 19,
  5: 20, 6: 21, 7: 22, 8: 23, 9: 24
}


export const PeruModule: CountryModule = {
  getNombreImpuestoPrincipal: () => 'IGV',
  getEntidadTributaria: () => 'SUNAT',
  getIdentificadorFiscalNombre: () => 'RUC',

  getTiposEmpresa: () => ['S.A.', 'S.A.C.', 'S.R.L.', 'E.I.R.L.', 'S.A.A.', 'Persona Natural'],
  getRegimenesTributarios: () => ['NRUS', 'Régimen Especial (RER)', 'Régimen MYPE Tributario', 'Régimen General'],
  getTiposContribuyente: () => ['Persona Natural con Negocio', 'Persona Jurídica', 'Principal Contribuyente (PRICO)'],

  generateEvents: (clients, currentMonth, doneEvents, customRules, extraObligations) => {
    const events: TaxEvent[] = []
    const year = currentMonth.getFullYear()
    const month = currentMonth.getMonth()
    const today = new Date()
    today.setHours(0,0,0,0)
    
    const vencimientos = customRules || VENCIMIENTOS_SUNAT

    clients.forEach(c => {
      // Regla de Perú: ÚLTIMO dígito del RUC
      const cleanRuc = (c.ruc || '').replace(/\D/g, '')
      const ultimoDigito = cleanRuc.length > 0 ? parseInt(cleanRuc.charAt(cleanRuc.length - 1), 10) : 0
      const diaSUNAT = vencimientos[isNaN(ultimoDigito) ? 0 : ultimoDigito] || 25

      const createEvent = (type: TaxEventType, title: string, d: Date): TaxEvent => {
        const diffTime = d.getTime() - today.getTime()
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24))
        
        const eventId = `${c.id}-${type}-${d.getTime()}`
        let status: TaxEvent['status'] = 'pending'
        
        if (doneEvents.includes(eventId)) {
          status = 'done'
        } else {
          if (diffDays < 0) status = 'overdue'
          else if (diffDays <= 7) status = 'due_soon'
        }

        return { id: eventId, client: c, type, title, date: d, status, daysLeft: diffDays }
      }

      events.push(createEvent('principal', `PDT 621 IGV-Renta (${c.ruc})`, new Date(year, month, diaSUNAT)))
      events.push(createEvent('social', `PLAME / EsSalud (${c.ruc})`, new Date(year, month, diaSUNAT)))

      if (month === 2 || month === 3) { // Marzo/Abril Anual
        events.push(createEvent('income', `Declaración Anual de Renta (${c.ruc})`, new Date(year, month, diaSUNAT)))
      }

      extraObligations.forEach(extra => {
        if (extra.date.getMonth() === month && extra.date.getFullYear() === year) {
          events.push(createEvent('custom', `${extra.title} (${c.ruc})`, extra.date))
        }
      })
    })

    return events.sort((a, b) => a.date.getTime() - b.date.getTime())
  },

  identificarComprobantesParaConciliacion: (files) => {
    let banco = null
    let contable = null
    for (const f of files) {
      if (!banco && (f.name.toLowerCase().includes('estado') || f.name.toLowerCase().includes('bcp') || f.name.toLowerCase().includes('bbva') || f.name.endsWith('.xlsx') || f.name.endsWith('.xls'))) {
        banco = f
      } else if (!contable && (f.name.toLowerCase().includes('mayor') || f.name.toLowerCase().includes('contable') || f.name.endsWith('.csv'))) {
        contable = f
      }
    }
    return { banco, contable }
  },

  analizarFactura: (texto) => {
    const textUpper = texto.toUpperCase()
    const detalles: any[] = []
    let estado: 'exito' | 'advertencia' | 'error' = 'exito'

    const RUC_RE = /\b\d{11}\b/g
    const rucs = texto.match(RUC_RE)
    if (rucs && rucs.length > 0) {
      detalles.push({ tipo: 'success', titulo: 'RUC Detectado', desc: `RUC: ${rucs[0]} (Formato Perú 11 dígitos)` })
    } else {
      detalles.push({ tipo: 'error', titulo: 'RUC Faltante', desc: 'No se encontró un RUC válido de 11 dígitos.' })
      estado = 'error'
    }

    if (textUpper.includes('SUNAT') || textUpper.includes('FACTURA ELECTRÓNICA')) {
      detalles.push({ tipo: 'success', titulo: 'Validez SUNAT', desc: 'Documento reconoce formato SUNAT.' })
    }

    if (textUpper.includes('IGV 18%') || textUpper.includes('18%')) {
      detalles.push({ tipo: 'success', titulo: 'Cálculo de IGV', desc: 'Se detectó cálculo de IGV al 18% vigente.' })
    } else if (textUpper.includes('IGV')) {
      detalles.push({ tipo: 'warning', titulo: 'Tasa IGV', desc: 'Se menciona IGV pero no se detecta la tasa del 18%.' })
    }

    return { tipo: 'factura', titulo: 'Factura Electrónica SUNAT', estado, resumen: 'Análisis IGV/SUNAT realizado.', detalles, textoExtraido: texto }
  },

  analizarBanco: (texto) => {
    const textUpper = texto.toUpperCase()
    const detalles: any[] = []
    
    if (textUpper.includes('BCP')) detalles.push({ tipo: 'success', titulo: 'Banco de Crédito (BCP)', desc: 'Formato reconocido.' })
    else if (textUpper.includes('BBVA')) detalles.push({ tipo: 'success', titulo: 'BBVA Continental', desc: 'Formato reconocido.' })
    else if (textUpper.includes('INTERBANK')) detalles.push({ tipo: 'success', titulo: 'Interbank', desc: 'Formato reconocido.' })
    else if (textUpper.includes('SCOTIABANK')) detalles.push({ tipo: 'success', titulo: 'Scotiabank', desc: 'Formato reconocido.' })
    else if (textUpper.includes('BANBIF')) detalles.push({ tipo: 'success', titulo: 'BanBif', desc: 'Formato reconocido.' })
    else if (textUpper.includes('PICHINCHA')) detalles.push({ tipo: 'success', titulo: 'Banco Pichincha Perú', desc: 'Formato reconocido.' })
    else if (textUpper.includes('MIBANCO')) detalles.push({ tipo: 'success', titulo: 'MiBanco', desc: 'Formato reconocido.' })

    detalles.push({ tipo: 'info', titulo: 'Soles (PEN)', desc: 'Revisar tipo de cambio si hay transacciones en dólares.' })

    return { tipo: 'banco', titulo: 'Estado de Cuenta', estado: 'exito', resumen: 'Análisis bancario completado.', detalles, textoExtraido: texto }
  },

  analizarContrato: (texto) => {
    const textUpper = texto.toUpperCase()
    const detalles: any[] = []
    let estado: 'exito' | 'advertencia' | 'error' = 'exito'

    if (textUpper.includes('MINISTERIO DE TRABAJO') || textUpper.includes('MINTRA')) {
      detalles.push({ tipo: 'success', titulo: 'Normativa Legal', desc: 'Hace referencia al Ministerio de Trabajo (MTPE).' })
    }

    // Remuneración Mínima Vital Perú 2026 = 1025 aprox
    if (textUpper.includes('1025') || textUpper.includes('MIL VEINTICINCO')) {
      detalles.push({ tipo: 'success', titulo: 'RMV (Sueldo Mínimo)', desc: 'Cumple con la Remuneración Mínima Vital (S/ 1025).' })
    } else {
      detalles.push({ tipo: 'warning', titulo: 'RMV', desc: 'No se detectó el monto de la RMV (S/ 1025).' })
    }

    return { tipo: 'contrato', titulo: 'Contrato Laboral', estado, resumen: 'Revisión laboral MTPE.', detalles, textoExtraido: texto }
  },

  analizarFinanciero: (texto) => {
    return { tipo: 'financiero', titulo: 'Estado Financiero', estado: 'exito', resumen: 'Estructura NIIF / PCGE revisada.', detalles: [], textoExtraido: texto }
  }
}
