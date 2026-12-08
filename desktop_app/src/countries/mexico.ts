import type { CountryModule, TaxEvent, TaxEventType } from './types'

// ─── CONSTANTES SAT (México) ──────────────────────────────────────────────────
// Día 17 del mes siguiente: Art. 12 CFF — fecha base para declaraciones mensuales IVA / ISR
// RESICO-PF: presentan el último día del mes inmediato posterior
const VENCIMIENTOS_SAT: Record<number, number> = {
  1: 17, 2: 17, 3: 17, 4: 17, 5: 17,
  6: 17, 7: 17, 8: 17, 9: 17, 0: 17
}

export const MexicoModule: CountryModule = {
  getNombreImpuestoPrincipal: () => 'IVA',
  getEntidadTributaria: () => 'SAT',
  getIdentificadorFiscalNombre: () => 'RFC',

  getTiposEmpresa: () => [
    'S.A. de C.V.',
    'S. de R.L. de C.V.',
    'S.A.S.',
    'A.C. (Asociación Civil)',
    'Persona Física con Actividad Empresarial',
    'Persona Moral',
  ],

  getRegimenesTributarios: () => [
    'Régimen General de Ley Personas Morales',
    'Régimen Simplificado de Confianza (RESICO)',
    'Régimen de Actividades Empresariales y Profesionales',
    'Régimen de Incorporación Fiscal (RIF)',
    'Régimen de Arrendamiento',
    'Sin obligaciones fiscales',
  ],

  getTiposContribuyente: () => [
    'Persona Moral',
    'Persona Física con Actividad Empresarial',
    'Persona Física Asalariada',
    'Gran Contribuyente',
    'Régimen Simplificado (RESICO)',
  ],

  generateEvents: (clients, currentMonth, doneEvents, customRules, extraObligations) => {
    const events: TaxEvent[] = []
    const year = currentMonth.getFullYear()
    const month = currentMonth.getMonth()
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    clients.forEach(c => {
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

      // Declaración mensual IVA + ISR (Art. 12 CFF — día 17 por defecto)
      const vencimientos = customRules || VENCIMIENTOS_SAT
      const ultimoDigitoRFC = c.ruc.replace(/[^0-9]/g, '').slice(-1)
      const diaSAT = vencimientos[parseInt(ultimoDigitoRFC) ?? 0] || 17
      events.push(createEvent('principal', `Declaración IVA/ISR (${c.ruc})`, new Date(year, month, diaSAT)))

      // IMSS / Infonavit — cuotas patronales (día 15)
      events.push(createEvent('social', `Pago IMSS / Infonavit (${c.ruc})`, new Date(year, month, 15)))

      // DIOT — Declaración Informativa de Operaciones con Terceros
      events.push(createEvent('reporting', `DIOT (${c.ruc})`, new Date(year, month, 28)))

      // ISR Anual — Personas Morales: marzo; Personas Físicas: abril
      if (month === 2) {
        events.push(createEvent('income', `ISR Anual Personas Morales (${c.ruc})`, new Date(year, month, 31)))
      }
      if (month === 3) {
        events.push(createEvent('income', `ISR Anual Personas Físicas (${c.ruc})`, new Date(year, month, 30)))
      }

      // PTU — Participación de Trabajadores en las Utilidades (mayo personas morales)
      if (month === 4) {
        events.push(createEvent('payroll', `PTU Personas Morales (${c.ruc})`, new Date(year, month, 31)))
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
      const n = f.name.toLowerCase()
      if (!banco && (
        n.includes('bbva') || n.includes('banamex') || n.includes('santander') ||
        n.includes('hsbc') || n.includes('banorte') || n.includes('estado_cuenta') ||
        f.name.endsWith('.xlsx') || f.name.endsWith('.xls')
      )) {
        banco = f
      } else if (!contable && (
        n.includes('mayor') || n.includes('contable') || n.includes('poliza') ||
        n.includes('poliza') || n.includes('libro') || f.name.endsWith('.csv')
      )) {
        contable = f
      }
    }
    return { banco, contable }
  },

  analizarFactura: (texto) => {
    const textUpper = texto.toUpperCase()
    const detalles: any[] = []
    let estado: 'exito' | 'advertencia' | 'error' = 'exito'

    const RFC_RE = /\b[A-ZN&]{3,4}\d{6}[A-Z0-9]{3}\b/g
    const rfcs = texto.match(RFC_RE)
    if (rfcs && rfcs.length > 0) {
      detalles.push({ tipo: 'success', titulo: 'RFC Detectado', desc: `RFC: ${rfcs[0]}` })
    } else {
      detalles.push({ tipo: 'error', titulo: 'RFC No Encontrado', desc: 'No se detectó un RFC con formato válido.' })
      estado = 'error'
    }

    if (textUpper.includes('CFDI') || textUpper.includes('UUID') || textUpper.includes('FOLIO FISCAL')) {
      detalles.push({ tipo: 'success', titulo: 'CFDI Verificado', desc: 'Se detectó sello CFDI o UUID del SAT.' })
    } else {
      detalles.push({ tipo: 'warning', titulo: 'Sin sello CFDI', desc: 'No se encontró UUID. Verifica que sea un CFDI válido.' })
      if (estado === 'exito') estado = 'advertencia'
    }

    if (textUpper.includes('IVA') || textUpper.includes('16%')) {
      detalles.push({ tipo: 'success', titulo: 'IVA 16%', desc: 'Tasa general de IVA aplicada.' })
    }

    if (textUpper.includes('RETENCION ISR') || textUpper.includes('RETENCIÓN ISR')) {
      detalles.push({ tipo: 'info', titulo: 'Retención ISR', desc: 'Retención de ISR detectada (10% honorarios profesionales).' })
    }

    return {
      tipo: 'factura',
      titulo: 'CFDI — Comprobante Fiscal Digital',
      estado,
      resumen: 'Factura electrónica analizada conforme al SAT México.',
      detalles,
      textoExtraido: texto.slice(0, 2000)
    }
  },

  analizarBanco: (texto) => {
    const textUpper = texto.toUpperCase()
    const detalles: any[] = []

    if (textUpper.includes('BBVA')) detalles.push({ tipo: 'success', titulo: 'BBVA México', desc: 'Estado de cuenta reconocido.' })
    else if (textUpper.includes('BANAMEX') || textUpper.includes('CITIBANAMEX')) detalles.push({ tipo: 'success', titulo: 'Citibanamex', desc: 'Estado de cuenta reconocido.' })
    else if (textUpper.includes('SANTANDER')) detalles.push({ tipo: 'success', titulo: 'Santander México', desc: 'Estado de cuenta reconocido.' })
    else if (textUpper.includes('BANORTE')) detalles.push({ tipo: 'success', titulo: 'Banorte', desc: 'Estado de cuenta reconocido.' })
    else if (textUpper.includes('HSBC')) detalles.push({ tipo: 'success', titulo: 'HSBC México', desc: 'Estado de cuenta reconocido.' })
    else detalles.push({ tipo: 'info', titulo: 'Banco no identificado', desc: 'No se reconoció el banco emisor.' })

    if (textUpper.includes('SPEI') || textUpper.includes('CLABE')) {
      detalles.push({ tipo: 'success', titulo: 'SPEI / CLABE', desc: 'Transferencias interbancarias SPEI detectadas.' })
    }

    return {
      tipo: 'banco',
      titulo: 'Estado de Cuenta Bancario (México)',
      estado: 'exito',
      resumen: 'Extracto bancario analizado.',
      detalles,
      textoExtraido: texto.slice(0, 2000)
    }
  },

  analizarContrato: (texto) => {
    const textUpper = texto.toUpperCase()
    const detalles: any[] = []
    let estado: 'exito' | 'advertencia' | 'error' = 'exito'

    if (textUpper.includes('LEY FEDERAL DEL TRABAJO') || textUpper.includes('LFT')) {
      detalles.push({ tipo: 'success', titulo: 'Normativa LFT', desc: 'Referencia a la Ley Federal del Trabajo de México.' })
    } else {
      detalles.push({ tipo: 'warning', titulo: 'Sin referencia LFT', desc: 'No se detectó mención a la Ley Federal del Trabajo.' })
      estado = 'advertencia'
    }

    if (textUpper.includes('SALARIO MINIMO') || textUpper.includes('SALARIO MÍNIMO') || textUpper.includes('278')) {
      detalles.push({ tipo: 'success', titulo: 'Salario Mínimo', desc: 'Referencia al Salario Mínimo General detectada.' })
    }

    if (textUpper.includes('IMSS') || textUpper.includes('INFONAVIT')) {
      detalles.push({ tipo: 'success', titulo: 'Seguridad Social', desc: 'IMSS e Infonavit mencionados.' })
    }

    return {
      tipo: 'contrato',
      titulo: 'Contrato Laboral (LFT México)',
      estado,
      resumen: 'Revisión conforme a la Ley Federal del Trabajo.',
      detalles,
      textoExtraido: texto.slice(0, 2000)
    }
  },

  analizarFinanciero: (texto) => {
    const textUpper = texto.toUpperCase()
    const detalles: any[] = []

    if (textUpper.includes('NIF') || textUpper.includes('NORMAS DE INFORMACION FINANCIERA')) {
      detalles.push({ tipo: 'success', titulo: 'NIF México', desc: 'Referencia a Normas de Información Financiera (NIF).' })
    }

    if (textUpper.includes('CINIF')) {
      detalles.push({ tipo: 'info', titulo: 'CINIF', desc: 'Consejo Mexicano de Normas de Información Financiera.' })
    }

    return {
      tipo: 'financiero',
      titulo: 'Estado Financiero (NIF México)',
      estado: 'exito',
      resumen: 'Análisis financiero bajo Normas de Información Financiera (NIF).',
      detalles,
      textoExtraido: texto.slice(0, 2000)
    }
  }
}
