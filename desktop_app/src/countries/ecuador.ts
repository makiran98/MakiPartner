import type { CountryModule, TaxEvent, TaxEventType } from './types'
import { ajustarFechaVencimientoSRI, generarEventosEmpresa } from '../../../shared/calendarioFiscalRules'
import { obtenerFeriadosNacionalesEcuador } from '../../../shared/feriadosEcuador'

export const EcuadorModule: CountryModule = {
  getNombreImpuestoPrincipal: () => 'IVA',
  getEntidadTributaria: () => 'SRI',
  getIdentificadorFiscalNombre: () => 'RUC',

  getTiposEmpresa: () => ['S.A.', 'Cía. Ltda.', 'SAS', 'E.P.', 'Fundación', 'ONG', 'Persona Natural'],
  getRegimenesTributarios: () => ['Régimen General', 'RIMPE Emprendedor', 'RIMPE Negocio Popular'],
  getTiposContribuyente: () => ['Contribuyente Especial', 'Sociedad', 'Persona Natural Obligada', 'Persona Natural No Obligada'],

  generateEvents: (clients, currentMonth, doneEvents, customRules, extraObligations) => {
    const events: TaxEvent[] = []
    const year = currentMonth.getFullYear()
    const month = currentMonth.getMonth()
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    clients.forEach(c => {
      // Incluir ejercicio anterior para vencimientos que caen en enero/febrero
      // del año actual (IVA diciembre, IVA semestral y ATS semestral).
      const feriadosEjercicioAnterior = obtenerFeriadosNacionalesEcuador(year - 1)
      const feriadosEjercicio = obtenerFeriadosNacionalesEcuador(year)
      const feriadosSiguientes = obtenerFeriadosNacionalesEcuador(year + 1)
      const feriadosDisponibles = [...feriadosEjercicioAnterior, ...feriadosEjercicio, ...feriadosSiguientes]
      const generated = [
        ...generarEventosEmpresa({ id: c.id, nombre: c.nombre, ruc: c.ruc, responsabilidades: c.responsabilidadesTributarias, esContribuyenteEspecial: c.esContribuyenteEspecial, categoriaNegocio: c.categoriaNegocio, tipoEmpresa: c.tipo, regimen: c.regimen, esSectorPublico: c.esSectorPublico, domicilioGalapagos: c.domicilioGalapagos, feriadosLocales: c.feriadosLocales }, year - 1, feriadosDisponibles),
        ...generarEventosEmpresa({ id: c.id, nombre: c.nombre, ruc: c.ruc, responsabilidades: c.responsabilidadesTributarias, esContribuyenteEspecial: c.esContribuyenteEspecial, categoriaNegocio: c.categoriaNegocio, regimen: c.regimen, esSectorPublico: c.esSectorPublico, domicilioGalapagos: c.domicilioGalapagos, feriadosLocales: c.feriadosLocales }, year, feriadosDisponibles)
      ]

      generated.forEach(item => {
        const [baseYear, baseMonth, baseDay] = item.fechaBase.split('-').map(Number)
        if (baseYear !== year || baseMonth - 1 !== month) return
        const importedDay = customRules?.[Number(item.novenoDigito)]
        const usaReglaEspecialDia11 = c.esContribuyenteEspecial === true && (item.obligacion === 'iva' || item.obligacion === 'retenciones' || item.obligacion === 'ice' || item.obligacion === 'impuestoRenta')
        const permiteReglaImportada = item.obligacion !== 'impuestoRenta'
        const selectedDay = permiteReglaImportada && !usaReglaEspecialDia11 && typeof importedDay === 'number' && importedDay >= 1 && importedDay <= 28
          ? importedDay : baseDay
        // Las reglas personalizadas no deben deshacer el ajuste por feriados nacionales.
        // Los feriados locales requieren jurisdicción confirmada y se mantienen separados.
        const fechaAjustada = ajustarFechaVencimientoSRI(
          `${baseYear}-${String(baseMonth).padStart(2, '0')}-${String(selectedDay).padStart(2, '0')}`,
          [...obtenerFeriadosNacionalesEcuador(baseYear), ...(c.feriadosLocales || [])]
        )
        const [dueYear, dueMonth, dueDay] = fechaAjustada.split('-').map(Number)
        const dueDate = new Date(dueYear, dueMonth - 1, dueDay)
        const diffDays = Math.ceil((dueDate.getTime() - today.getTime()) / 86400000)
        const type: TaxEventType = item.obligacion === 'iva' || item.obligacion === 'ice' ? 'principal'
          : item.obligacion === 'impuestoRenta' ? 'income'
          : item.obligacion === 'ats' ? 'reporting' : 'payroll'
        const title = item.obligacion === 'iva' ? `IVA · ${item.periodo}`
          : item.obligacion === 'ats' ? `ATS · ${item.periodo}`
          : item.obligacion === 'impuestoRenta' ? `Impuesto a la renta · ejercicio ${item.periodo}`
          : item.obligacion === 'ice' ? `ICE · ${item.periodo}` : `Retenciones · ${item.periodo}`
        const status: TaxEvent['status'] = doneEvents.includes(item.id) ? 'done'
          : diffDays < 0 ? 'overdue' : diffDays <= 7 ? 'due_soon' : 'pending'
        events.push({ id: item.id, client: c, type, title: `${title} (${c.ruc})`, date: dueDate, status, daysLeft: diffDays })
      })

      extraObligations.forEach(extra => {
        if (extra.date.getMonth() !== month || extra.date.getFullYear() !== year) return
        const diffDays = Math.ceil((extra.date.getTime() - today.getTime()) / 86400000)
        const eventId = `${c.id}-custom-${extra.date.getTime()}`
        events.push({
          id: eventId, client: c, type: 'custom', title: `${extra.title} (${c.ruc})`,
          date: extra.date,
          status: doneEvents.includes(eventId) ? 'done' : diffDays < 0 ? 'overdue' : diffDays <= 7 ? 'due_soon' : 'pending',
          daysLeft: diffDays
        })
      })
    })
    return events.sort((a, b) => a.date.getTime() - b.date.getTime())
  },

  identificarComprobantesParaConciliacion: (files) => {
    let banco = null
    let contable = null
    for (const f of files) {
      if (!banco && (f.name.toLowerCase().includes('estado') || f.name.toLowerCase().includes('banco') || f.name.endsWith('.xlsx') || f.name.endsWith('.xls'))) {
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
    let resumen = 'Factura analizada correctamente bajo normativa SRI.'

    const RUC_RE = /\b\d{13}\b/g
    const rucs = texto.match(RUC_RE)
    if (rucs && rucs.length > 0) {
      detalles.push({ tipo: 'success', titulo: 'RUC Detectado', desc: `RUC Emisor: ${rucs[0]}` })
    } else {
      detalles.push({ tipo: 'error', titulo: 'RUC Faltante', desc: 'No se encontró un RUC válido de 13 dígitos.' })
      estado = 'error'
    }

    const AUTORIZACION_RE = /\b\d{37,49}\b/
    const auth = texto.match(AUTORIZACION_RE)
    if (auth) {
      detalles.push({ tipo: 'success', titulo: 'Autorización SRI', desc: `Clave de acceso válida: ${auth[0].substring(0, 15)}...` })
    } else {
      detalles.push({ tipo: 'warning', titulo: 'Sin Autorización', desc: 'No se detectó la clave de acceso de 49 dígitos del SRI.' })
      estado = 'advertencia'
      resumen = 'Faltan datos de autorización del SRI.'
    }

    if (textUpper.includes('IVA 15%') || textUpper.includes('15%')) {
      detalles.push({ tipo: 'success', titulo: 'Cálculo de IVA', desc: 'Se detectó cálculo de IVA al 15% vigente.' })
    } else if (textUpper.includes('IVA 12%')) {
      detalles.push({ tipo: 'warning', titulo: 'IVA Desactualizado', desc: 'Se detectó IVA al 12%. Verificar si aplica a periodo anterior.' })
      estado = 'advertencia'
    }

    if (textUpper.includes('SISTEMA FINANCIERO')) {
      detalles.push({ tipo: 'info', titulo: 'Forma de Pago', desc: 'Utilización del Sistema Financiero.' })
    }

    return { tipo: 'factura', titulo: 'Factura Electrónica SRI', estado, resumen, detalles, textoExtraido: texto }
  },

  analizarBanco: (texto) => {
    const textUpper = texto.toUpperCase()
    const detalles: any[] = []
    let estado: 'exito' | 'advertencia' | 'error' = 'exito'

    if (textUpper.includes('PICHINCHA')) detalles.push({ tipo: 'success', titulo: 'Banco Pichincha', desc: 'Formato reconocido.' })
    else if (textUpper.includes('GUAYAQUIL')) detalles.push({ tipo: 'success', titulo: 'Banco de Guayaquil', desc: 'Formato reconocido.' })
    else if (textUpper.includes('PACIFICO')) detalles.push({ tipo: 'success', titulo: 'Banco del Pacífico', desc: 'Formato reconocido.' })
    else if (textUpper.includes('PRODUBANCO')) detalles.push({ tipo: 'success', titulo: 'Produbanco', desc: 'Formato reconocido.' })
    else if (textUpper.includes('BANCO DE LOJA')) detalles.push({ tipo: 'success', titulo: 'Banco de Loja', desc: 'Formato reconocido.' })
    else if (textUpper.includes('BANCO MACHALA')) detalles.push({ tipo: 'success', titulo: 'Banco Machala', desc: 'Formato reconocido.' })
    else if (textUpper.includes('SOLIDARIO')) detalles.push({ tipo: 'success', titulo: 'Banco Solidario', desc: 'Formato reconocido.' })
    else if (textUpper.includes('INTERNACIONAL')) detalles.push({ tipo: 'success', titulo: 'Banco Internacional', desc: 'Formato reconocido.' })

    const MONTO_RE = /[$]?\s*([\d]{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})?)/g
    const montos = texto.match(MONTO_RE)
    if (montos && montos.length > 5) {
      detalles.push({ tipo: 'success', titulo: 'Transacciones', desc: `Se extrajeron aproximadamente ${Math.floor(montos.length / 2)} transacciones.` })
    } else {
      estado = 'advertencia'
      detalles.push({ tipo: 'warning', titulo: 'Pocas transacciones', desc: 'No se encontraron suficientes movimientos.' })
    }

    return { tipo: 'banco', titulo: 'Estado de Cuenta', estado, resumen: 'Análisis de cuenta bancaria completado.', detalles, textoExtraido: texto }
  },

  analizarContrato: (texto) => {
    const textUpper = texto.toUpperCase()
    const detalles: any[] = []
    let estado: 'exito' | 'advertencia' | 'error' = 'exito'

    if (textUpper.includes('CODIGO DEL TRABAJO') || textUpper.includes('MINISTERIO DEL TRABAJO')) {
      detalles.push({ tipo: 'success', titulo: 'Normativa Legal', desc: 'Hace referencia al Código del Trabajo de Ecuador.' })
    }

    
    if (textUpper.includes('460') || textUpper.includes('CUATROCIENTOS SESENTA')) {
      detalles.push({ tipo: 'success', titulo: 'Sueldo Básico', desc: 'El sueldo cumple o menciona el SBU 2026 ($460).' })
    } else {
      detalles.push({ tipo: 'warning', titulo: 'Sueldo Básico', desc: 'No se detectó el monto exacto del SBU ($460). Revisar remuneración.' })
      estado = 'advertencia'
    }

    if (textUpper.includes('RENUNCIA') || textUpper.includes('INDEMNIZACION')) {
      detalles.push({ tipo: 'error', titulo: 'Cláusula de Riesgo', desc: 'Se mencionan renuncias a indemnizaciones. Viola Art. 4 CT (Derechos irrenunciables).' })
      estado = 'error'
    }

    return { tipo: 'contrato', titulo: 'Contrato Laboral', estado, resumen: estado === 'error' ? 'Riesgo legal detectado' : 'Contrato parece en regla', detalles, textoExtraido: texto }
  },

  analizarFinanciero: (texto) => {
    const textUpper = texto.toUpperCase()
    const detalles: any[] = []
    
    if (textUpper.includes('ACTIVO') && textUpper.includes('PASIVO') && textUpper.includes('PATRIMONIO')) {
      detalles.push({ tipo: 'success', titulo: 'Estructura NIIF', desc: 'Contiene estructura contable correcta (Activo/Pasivo/Patrimonio).' })
    } else {
      detalles.push({ tipo: 'warning', titulo: 'Estructura Dudosa', desc: 'Faltan componentes de la ecuación contable básica.' })
    }

    if (textUpper.includes('SUPERINTENDENCIA') || textUpper.includes('SUPER CIAS')) {
      detalles.push({ tipo: 'info', titulo: 'Formato SuperCías', desc: 'El balance sigue normativas de la Superintendencia de Compañías.' })
    }

    return { tipo: 'financiero', titulo: 'Estado Financiero', estado: 'exito', resumen: 'Análisis financiero preliminar realizado.', detalles, textoExtraido: texto }
  }
}
