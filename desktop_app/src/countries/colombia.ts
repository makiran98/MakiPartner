import type { CountryModule, TaxEvent, TaxEventType } from './types'

// ─── CONSTANTES DIAN (Colombia) ────────────────────────────────────────────────
// Fechas basadas en los últimos dos dígitos (Simplificado)
const VENCIMIENTOS_DIAN: Record<number, number> = {
  1: 10, 2: 12, 3: 14, 4: 16, 5: 18,
  6: 20, 7: 22, 8: 24, 9: 26, 0: 28
}

export const ColombiaModule: CountryModule = {
  getNombreImpuestoPrincipal: () => 'IVA',
  getEntidadTributaria: () => 'DIAN',
  getIdentificadorFiscalNombre: () => 'NIT',

  getTiposEmpresa: () => ['S.A.S.', 'S.A.', 'Ltda.', 'S. en C.', 'E.U.', 'Persona Natural'],
  getRegimenesTributarios: () => ['Régimen Ordinario', 'Régimen Simple de Tributación (RST)', 'Régimen Especial'],
  getTiposContribuyente: () => ['Gran Contribuyente', 'Régimen Común', 'Responsable de IVA', 'No Responsable'],

  generateEvents: (clients, currentMonth, doneEvents, customRules, extraObligations) => {
    const events: TaxEvent[] = []
    const year = currentMonth.getFullYear()
    const month = currentMonth.getMonth()
    const today = new Date()
    today.setHours(0,0,0,0)
    
    const vencimientos = customRules || VENCIMIENTOS_DIAN

    clients.forEach(c => {
      // Regla Colombia: Último dígito antes del DV (simplificado al último de la cadena pura)
      const rucLimpio = c.ruc.replace(/[^0-9]/g, '')
      const lastDigit = rucLimpio.length > 1 ? parseInt(rucLimpio.charAt(rucLimpio.length - 2)) : 0
      const diaDIAN = vencimientos[lastDigit] || 20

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

      events.push(createEvent('principal', `Declaración IVA (${c.ruc})`, new Date(year, month, diaDIAN)))
      events.push(createEvent('social', `Pago PILA (${c.ruc})`, new Date(year, month, 15)))

      if (month === 4) { // Mayo (Renta personas jurídicas simplificado)
        events.push(createEvent('income', `Declaración de Renta (${c.ruc})`, new Date(year, month, diaDIAN)))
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
      if (!banco && (f.name.toLowerCase().includes('bancolombia') || f.name.toLowerCase().includes('davivienda') || f.name.toLowerCase().includes('estado') || f.name.endsWith('.xlsx') || f.name.endsWith('.xls'))) {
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

    const NIT_RE = /\b\d{8,9}-\d{1}\b/g
    const nits = texto.match(NIT_RE)
    if (nits && nits.length > 0) {
      detalles.push({ tipo: 'success', titulo: 'NIT Detectado', desc: `NIT: ${nits[0]}` })
    } else {
      detalles.push({ tipo: 'error', titulo: 'NIT Faltante', desc: 'No se encontró un NIT con formato válido.' })
      estado = 'error'
    }

    if (textUpper.includes('DIAN') || textUpper.includes('CUFE')) {
      detalles.push({ tipo: 'success', titulo: 'Factura Electrónica', desc: 'Se detectó CUFE (Código Único de Factura Electrónica).' })
    }

    if (textUpper.includes('IVA 19%') || textUpper.includes('19%')) {
      detalles.push({ tipo: 'success', titulo: 'Cálculo de IVA', desc: 'Tasa general del 19%.' })
    }

    return { tipo: 'factura', titulo: 'Factura Electrónica DIAN', estado, resumen: 'Factura colombiana verificada.', detalles, textoExtraido: texto }
  },

  analizarBanco: (texto) => {
    const textUpper = texto.toUpperCase()
    const detalles: any[] = []
    
    if (textUpper.includes('BANCOLOMBIA')) detalles.push({ tipo: 'success', titulo: 'Bancolombia', desc: 'Formato reconocido.' })
    else if (textUpper.includes('DAVIVIENDA')) detalles.push({ tipo: 'success', titulo: 'Davivienda', desc: 'Formato reconocido.' })
    else if (textUpper.includes('BOGOTA')) detalles.push({ tipo: 'success', titulo: 'Banco de Bogotá', desc: 'Formato reconocido.' })
    else if (textUpper.includes('OCCIDENTE')) detalles.push({ tipo: 'success', titulo: 'Banco de Occidente', desc: 'Formato reconocido.' })
    else if (textUpper.includes('POPULAR')) detalles.push({ tipo: 'success', titulo: 'Banco Popular', desc: 'Formato reconocido.' })
    else if (textUpper.includes('VILLAS')) detalles.push({ tipo: 'success', titulo: 'Banco AV Villas', desc: 'Formato reconocido.' })
    else if (textUpper.includes('CAJA SOCIAL')) detalles.push({ tipo: 'success', titulo: 'Banco Caja Social', desc: 'Formato reconocido.' })

    return { tipo: 'banco', titulo: 'Extracto Bancario', estado: 'exito', resumen: 'Análisis completado.', detalles, textoExtraido: texto }
  },

  analizarContrato: (texto) => {
    const textUpper = texto.toUpperCase()
    const detalles: any[] = []
    let estado: 'exito' | 'advertencia' | 'error' = 'exito'

    if (textUpper.includes('CÓDIGO SUSTANTIVO DEL TRABAJO') || textUpper.includes('CODIGO SUSTANTIVO')) {
      detalles.push({ tipo: 'success', titulo: 'Normativa', desc: 'Referencia al Código Sustantivo del Trabajo de Colombia.' })
    }

    if (textUpper.includes('1300000') || textUpper.includes('MILLON TRESCIENTOS')) {
      detalles.push({ tipo: 'success', titulo: 'SMLV', desc: 'Cumple con el Salario Mínimo Legal Vigente.' })
    }

    return { tipo: 'contrato', titulo: 'Contrato Laboral', estado, resumen: 'Revisión laboral.', detalles, textoExtraido: texto }
  },

  analizarFinanciero: (texto) => {
    return { tipo: 'financiero', titulo: 'Estado Financiero', estado: 'exito', resumen: 'Revisión NIIF.', detalles: [], textoExtraido: texto }
  }
}
