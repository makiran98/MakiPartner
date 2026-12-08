import type { CountryModule, TaxEvent, TaxEventType } from './types'

export const USAModule: CountryModule = {
  getNombreImpuestoPrincipal: () => 'Sales Tax',
  getEntidadTributaria: () => 'IRS',
  getIdentificadorFiscalNombre: () => 'EIN / SSN',

  getTiposEmpresa: () => ['LLC', 'C-Corp', 'S-Corp', 'Sole Proprietorship', 'Partnership'],
  getRegimenesTributarios: () => ['Federal Corporate Tax', 'Pass-through', 'Non-profit (501c3)'],
  getTiposContribuyente: () => ['Employer (W-2)', 'Independent Contractor (1099)', 'Corporate Entity'],

  generateEvents: (clients, currentMonth, doneEvents, customRules, extraObligations) => {
    const events: TaxEvent[] = []
    const year = currentMonth.getFullYear()
    const month = currentMonth.getMonth()
    const today = new Date()
    today.setHours(0,0,0,0)
    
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

      // USA: Federal deadline overridable per PDF import
      const taxDay = (customRules && customRules[0]) ? customRules[0] : 20
      events.push(createEvent('principal', `Sales Tax Return (${c.ruc})`, new Date(year, month, taxDay)))

      // Estimated Quarterly Tax Payments (Form 1040-ES)
      // Q1 → April 15 | Q2 → June 17 | Q3 → Sept 15 | Q4 → Jan 15 next year
      const estimatedDates: [number, number, string][] = [
        [3, 15, 'Q1'],  // April
        [5, 17, 'Q2'],  // June
        [8, 15, 'Q3'],  // September
        [0, 15, 'Q4'],  // January (next year)
      ]
      estimatedDates.forEach(([m, d, q]) => {
        if (month === m) {
          events.push(createEvent('income', `Estimated Tax Payment ${q} (${c.ruc})`, new Date(year, m, d)))
        }
      })
      
      // W-2 / 1099 Deadlines (January 31st)
      if (month === 0) {
        events.push(createEvent('payroll', `W-2s and 1099s (${c.ruc})`, new Date(year, month, 31)))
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
      if (!banco && (f.name.toLowerCase().includes('bank') || f.name.toLowerCase().includes('chase') || f.name.toLowerCase().includes('statement') || f.name.endsWith('.xlsx') || f.name.endsWith('.xls'))) {
        banco = f
      } else if (!contable && (f.name.toLowerCase().includes('ledger') || f.name.toLowerCase().includes('quickbooks') || f.name.endsWith('.csv'))) {
        contable = f
      }
    }
    return { banco, contable }
  },

  analizarFactura: (texto) => {
    const textUpper = texto.toUpperCase()
    const detalles: any[] = []
    let estado: 'exito' | 'advertencia' | 'error' = 'exito'

    const EIN_RE = /\b\d{2}-\d{7}\b/g
    const eins = texto.match(EIN_RE)
    if (eins && eins.length > 0) {
      detalles.push({ tipo: 'success', titulo: 'EIN Detected', desc: `Employer Identification Number: ${eins[0]}` })
    } else {
      detalles.push({ tipo: 'warning', titulo: 'No EIN', desc: 'Could not find a valid EIN (XX-XXXXXXX).' })
    }

    if (textUpper.includes('SALES TAX')) {
      detalles.push({ tipo: 'success', titulo: 'Sales Tax', desc: 'Sales tax calculation detected.' })
    } else {
      detalles.push({ tipo: 'info', titulo: 'Tax Exempt', desc: 'No sales tax line found.' })
    }

    return { tipo: 'factura', titulo: 'Invoice / Receipt', estado, resumen: 'US Invoice analyzed.', detalles, textoExtraido: texto }
  },

  analizarBanco: (texto) => {
    const textUpper = texto.toUpperCase()
    const detalles: any[] = []
    
    if (textUpper.includes('CHASE')) detalles.push({ tipo: 'success', titulo: 'Chase Bank', desc: 'Format recognized.' })
    else if (textUpper.includes('BANK OF AMERICA') || textUpper.includes('BOFA')) detalles.push({ tipo: 'success', titulo: 'Bank of America', desc: 'Format recognized.' })
    else if (textUpper.includes('WELLS FARGO')) detalles.push({ tipo: 'success', titulo: 'Wells Fargo', desc: 'Format recognized.' })

    return { tipo: 'banco', titulo: 'Bank Statement', estado: 'exito', resumen: 'Analysis completed.', detalles, textoExtraido: texto }
  },

  analizarContrato: (texto) => {
    const textUpper = texto.toUpperCase()
    const detalles: any[] = []
    let estado: 'exito' | 'advertencia' | 'error' = 'exito'

    if (textUpper.includes('AT-WILL') || textUpper.includes('AT WILL')) {
      detalles.push({ tipo: 'info', titulo: 'Employment at Will', desc: 'Standard US at-will employment clause detected.' })
    }

    return { tipo: 'contrato', titulo: 'Employment Agreement', estado, resumen: 'Labor contract reviewed.', detalles, textoExtraido: texto }
  },

  analizarFinanciero: (texto) => {
    return { tipo: 'financiero', titulo: 'Financial Statement', estado: 'exito', resumen: 'GAAP standards review.', detalles: [], textoExtraido: texto }
  }
}
