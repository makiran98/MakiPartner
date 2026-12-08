import type { CountryModule, TaxEvent, TaxEventType } from './types'

// ─── CONSTANTES AEAT (España) ─────────────────────────────────────────────────
// Presentaciones trimestrales: 20 de abril, julio, octubre, enero
// Modelo 303 (IVA), 111 (IRPF retenciones), 115 (Arrendamientos)
// SS: día 28 de cada mes (Seguridad Social)
// Grandes empresas presentan mensualmente (no trimestralmente)

export const EspanaModule: CountryModule = {
  getNombreImpuestoPrincipal: () => 'IVA',
  getEntidadTributaria: () => 'AEAT',
  getIdentificadorFiscalNombre: () => 'NIF / CIF',

  getTiposEmpresa: () => ['S.A.', 'S.L.', 'S.L.U.', 'Autónomo', 'Cooperativa', 'Asociación', 'Fundación'],
  getRegimenesTributarios: () => ['Régimen General', 'Régimen Simplificado', 'Módulos (Estimación Objetiva)', 'Recargo de Equivalencia', 'SII (Gran Empresa)'],
  getTiposContribuyente: () => ['Gran Empresa (> 6M€)', 'PYME', 'Autónomo', 'Persona Jurídica'],

  // ─── Calendario Fiscal AEAT ───────────────────────────────────────────────────
  generateEvents: (clients, currentMonth, doneEvents, customRules, extraObligations) => {
    const events: TaxEvent[] = []
    const year = currentMonth.getFullYear()
    const month = currentMonth.getMonth() // 0-indexed
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    // customRules puede sobreescribir días base; fallback a estándar AEAT
    const diaIRPF    = (customRules && customRules[0]) ? customRules[0] : 20
    const diaSS      = (customRules && customRules[1]) ? customRules[1] : 28
    const diaAnual   = (customRules && customRules[2]) ? customRules[2] : 30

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

      // ── Modelo 111: Retenciones IRPF — mensual, antes del día 20 ──
      events.push(createEvent('reporting', `Modelo 111 IRPF (${c.ruc})`, new Date(year, month, diaIRPF)))

      // ── Seguridad Social — mensual, antes del día 28 ──
      events.push(createEvent('social', `Cuota SS / Seguridad Social (${c.ruc})`, new Date(year, month, diaSS)))

      // ── Modelo 303: IVA trimestral — se liquida el mes siguiente al fin de cada trimestre ──
      // Trim 1 (ene-mar) → liquidar en abril → mes 3, día 20
      // Trim 2 (abr-jun) → liquidar en julio → mes 6, día 20
      // Trim 3 (jul-sep) → liquidar en oct  → mes 9, día 20
      // Trim 4 (oct-dic) → liquidar en enero del año sig → mes 0, día 30
      const mesesLiquidacionIVA = [3, 6, 9, 0]
      if (mesesLiquidacionIVA.includes(month)) {
        const trimNum = month === 3 ? 1 : month === 6 ? 2 : month === 9 ? 3 : 4
        const dia = month === 0 ? 30 : 20
        events.push(createEvent('principal', `Modelo 303 IVA T${trimNum} (${c.ruc})`, new Date(year, month, dia)))
      }

      // ── Modelo 115: Arrendamientos trimestral (mismos meses de liquidación IVA) ──
      if ([3, 6, 9].includes(month)) {
        const trimNum = month === 3 ? 1 : month === 6 ? 2 : 3
        events.push(createEvent('reporting', `Modelo 115 Arrendamientos T${trimNum} (${c.ruc})`, new Date(year, month, 20)))
      }

      // ── Declaración de Renta: Modelo 100 (IRPF personas) — campaña abril-junio ──
      if (month === 5) { // Junio
        events.push(createEvent('income', `Modelo 100 Renta Anual (${c.ruc})`, new Date(year, month, diaAnual)))
      }

      // ── Impuesto Sociedades: Modelo 200 — julio ──
      if (month === 6) {
        events.push(createEvent('income', `Modelo 200 Impuesto Sociedades (${c.ruc})`, new Date(year, month, 25)))
      }

      // ── Modelo 349: Operaciones intracomunitarias — mensual/trimestral ──
      if ([3, 6, 9, 0].includes(month)) {
        events.push(createEvent('reporting', `Modelo 349 Intracomunitario (${c.ruc})`, new Date(year, month, 20)))
      }

      extraObligations.forEach(extra => {
        if (extra.date.getMonth() === month && extra.date.getFullYear() === year) {
          events.push(createEvent('custom', `${extra.title} (${c.ruc})`, extra.date))
        }
      })
    })

    return events.sort((a, b) => a.date.getTime() - b.date.getTime())
  },

  // ─── Clasificador para Conciliación ───────────────────────────────────────────
  identificarComprobantesParaConciliacion: (files) => {
    let banco = null
    let contable = null
    for (const f of files) {
      const n = f.name.toLowerCase()
      if (!banco && (n.includes('santander') || n.includes('bbva') || n.includes('caixabank') ||
          n.includes('sabadell') || n.includes('bankia') || n.includes('estado') ||
          f.name.endsWith('.xlsx') || f.name.endsWith('.xls'))) {
        banco = f
      } else if (!contable && (n.includes('mayor') || n.includes('contable') || n.includes('diario') || f.name.endsWith('.csv'))) {
        contable = f
      }
    }
    return { banco, contable }
  },

  // ─── Analizadores de Documentos (normativa española) ─────────────────────────

  analizarFactura: (texto) => {
    const textUpper = texto.toUpperCase()
    const detalles: any[] = []
    let estado: 'exito' | 'advertencia' | 'error' = 'exito'
    let resumen = 'Factura analizada bajo normativa AEAT (España).'

    // NIF/CIF: letras + dígitos (personas físicas: DNI 8 dígitos + letra; empresas: letra + 7 dígitos + letra)
    const NIF_RE = /\b[A-Z]\d{7}[A-Z0-9]\b|\b\d{8}[A-Z]\b/g
    const nifs = texto.match(NIF_RE)
    if (nifs && nifs.length > 0) {
      detalles.push({ tipo: 'success', titulo: 'NIF / CIF Detectado', desc: `Identificador fiscal: ${nifs[0]}` })
    } else {
      detalles.push({ tipo: 'error', titulo: 'NIF / CIF Faltante', desc: 'No se encontró un NIF o CIF válido.' })
      estado = 'error'
      resumen = 'Falta identificador fiscal obligatorio (NIF/CIF).'
    }

    // IVA español: 21%, 10%, 4%
    if (textUpper.includes('21%') || textUpper.includes('IVA 21')) {
      detalles.push({ tipo: 'success', titulo: 'IVA General', desc: 'Tipo general del 21% detectado.' })
    } else if (textUpper.includes('10%') || textUpper.includes('IVA 10')) {
      detalles.push({ tipo: 'info', titulo: 'IVA Reducido', desc: 'Tipo reducido del 10% detectado.' })
    } else if (textUpper.includes('4%') || textUpper.includes('IVA 4')) {
      detalles.push({ tipo: 'info', titulo: 'IVA Superreducido', desc: 'Tipo superreducido del 4% detectado.' })
    } else {
      detalles.push({ tipo: 'warning', titulo: 'IVA no detectado', desc: 'No se encontró tipo de IVA válido (21%, 10% o 4%).' })
      if (estado === 'exito') estado = 'advertencia'
    }

    // Número de factura
    if (textUpper.includes('Nº FACTURA') || textUpper.includes('NÚMERO DE FACTURA') || textUpper.match(/FACTURA\s+[A-Z0-9-]+/)) {
      detalles.push({ tipo: 'success', titulo: 'Nº de Factura', desc: 'Número de factura presente.' })
    } else {
      detalles.push({ tipo: 'warning', titulo: 'Nº de Factura', desc: 'No se detectó número de factura explícito.' })
      if (estado === 'exito') estado = 'advertencia'
    }

    // IRPF retención (común en autónomos)
    if (textUpper.includes('IRPF') || textUpper.includes('RETENCI')) {
      detalles.push({ tipo: 'info', titulo: 'IRPF / Retención', desc: 'Se detecta retención de IRPF (típico en facturas de autónomos).' })
    }

    return { tipo: 'factura', titulo: 'Factura AEAT (España)', estado, resumen, detalles, textoExtraido: texto }
  },

  analizarBanco: (texto) => {
    const textUpper = texto.toUpperCase()
    const detalles: any[] = []
    let estado: 'exito' | 'advertencia' | 'error' = 'exito'

    if (textUpper.includes('SANTANDER')) detalles.push({ tipo: 'success', titulo: 'Banco Santander', desc: 'Formato reconocido.' })
    else if (textUpper.includes('BBVA')) detalles.push({ tipo: 'success', titulo: 'BBVA', desc: 'Formato reconocido.' })
    else if (textUpper.includes('CAIXABANK') || textUpper.includes('LA CAIXA')) detalles.push({ tipo: 'success', titulo: 'CaixaBank', desc: 'Formato reconocido.' })
    else if (textUpper.includes('SABADELL')) detalles.push({ tipo: 'success', titulo: 'Banco Sabadell', desc: 'Formato reconocido.' })
    else detalles.push({ tipo: 'info', titulo: 'Banco', desc: 'Entidad bancaria no identificada automáticamente.' })

    // IBAN español: ES + 22 dígitos
    const IBAN_RE = /\bES\d{2}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{2}[\s-]?\d{10}\b/gi
    if (texto.match(IBAN_RE)) {
      detalles.push({ tipo: 'success', titulo: 'IBAN Detectado', desc: 'Número de cuenta IBAN (ES) encontrado.' })
    } else {
      detalles.push({ tipo: 'warning', titulo: 'IBAN no detectado', desc: 'No se encontró IBAN español (formato ES + 22 dígitos).' })
      if (estado === 'exito') estado = 'advertencia'
    }

    const MONTO_RE = /[€$]?\s*[\d]{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})?/g
    const montos = texto.match(MONTO_RE)
    if (montos && montos.length > 5) {
      detalles.push({ tipo: 'success', titulo: 'Transacciones', desc: `~${Math.floor(montos.length / 2)} movimientos detectados.` })
    } else {
      estado = 'advertencia'
      detalles.push({ tipo: 'warning', titulo: 'Pocas transacciones', desc: 'No se encontraron suficientes movimientos.' })
    }

    return { tipo: 'banco', titulo: 'Estado de Cuenta (España)', estado, resumen: 'Análisis bancario español completado.', detalles, textoExtraido: texto }
  },

  analizarContrato: (texto) => {
    const textUpper = texto.toUpperCase()
    const detalles: any[] = []
    let estado: 'exito' | 'advertencia' | 'error' = 'exito'

    if (textUpper.includes('ESTATUTO DE LOS TRABAJADORES') || textUpper.includes('REAL DECRETO')) {
      detalles.push({ tipo: 'success', titulo: 'Normativa Legal', desc: 'Referencia al Estatuto de los Trabajadores (ET).' })
    }

    // SMI 2025: 1.184 €/mes (15.120 €/año) — actualizable
    if (textUpper.includes('1.184') || textUpper.includes('1184') || textUpper.includes('SMI')) {
      detalles.push({ tipo: 'success', titulo: 'SMI 2025', desc: 'Salario acorde al SMI vigente (1.184 €/mes).' })
    } else {
      detalles.push({ tipo: 'warning', titulo: 'Salario', desc: 'No se detectó el SMI 2025 (1.184 €/mes). Verificar remuneración.' })
      if (estado === 'exito') estado = 'advertencia'
    }

    if (textUpper.includes('DESPIDO IMPROCEDENTE') || textUpper.includes('RENUNCIA A INDEMNIZACIÓN')) {
      detalles.push({ tipo: 'error', titulo: 'Cláusula de Riesgo', desc: 'Posible renuncia a derechos irrenunciables (Art. 3.5 ET).' })
      estado = 'error'
    }

    if (textUpper.includes('SEPE') || textUpper.includes('INEM')) {
      detalles.push({ tipo: 'info', titulo: 'Prestaciones', desc: 'Referencia a SEPE / prestaciones por desempleo.' })
    }

    return { tipo: 'contrato', titulo: 'Contrato Laboral (España)', estado, resumen: estado === 'error' ? 'Riesgo legal detectado' : 'Contrato parece en regla (ET)', detalles, textoExtraido: texto }
  },

  analizarFinanciero: (texto) => {
    const textUpper = texto.toUpperCase()
    const detalles: any[] = []

    if (textUpper.includes('ACTIVO') && textUpper.includes('PASIVO') && textUpper.includes('PATRIMONIO NETO')) {
      detalles.push({ tipo: 'success', titulo: 'Estructura PGC', desc: 'Sigue el Plan General de Contabilidad español (Activo/Pasivo/PN).' })
    } else {
      detalles.push({ tipo: 'warning', titulo: 'Estructura Dudosa', desc: 'No se detectó estructura PGC completa.' })
    }

    if (textUpper.includes('REGISTRO MERCANTIL') || textUpper.includes('CNMV')) {
      detalles.push({ tipo: 'info', titulo: 'Registro', desc: 'Referencia a Registro Mercantil o CNMV detectada.' })
    }

    if (textUpper.includes('NIC') || textUpper.includes('NIIF') || textUpper.includes('IFRS')) {
      detalles.push({ tipo: 'info', titulo: 'Normas NIIF', desc: 'Documento hace referencia a NIC/NIIF (empresas cotizadas).' })
    }

    return { tipo: 'financiero', titulo: 'Estado Financiero (España)', estado: 'exito', resumen: 'Análisis contable PGC realizado.', detalles, textoExtraido: texto }
  }
}
