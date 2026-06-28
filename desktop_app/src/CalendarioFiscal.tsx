import { useState, useMemo, useEffect, useRef } from 'react'
import {
  ChevronLeft, ChevronRight,
  Filter, AlertTriangle, Clock,
  CheckCircle2, X,
  UploadCloud, FileText, Loader2, Bot
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { useEmpresas } from './context/EmpresasContext'
import { getActiveModule } from './localAnalyzer'
import { useConfig } from './context/ConfigContext'
import { useT } from './context/i18nContext'
import type { TaxEventType, TaxEvent } from './countries/types'

interface Client {
  id: string
  nombre: string
  ruc: string
  tipo: 'sociedad' | 'persona_natural'
}

// TYPE_COLORS is generic; labels are overridden per-country below
const TYPE_COLORS: Record<TaxEventType, { bg: string, border: string, text: string, label: string }> = {
  principal: { bg: 'rgba(0, 229, 255, 0.1)', border: 'rgba(0, 229, 255, 0.3)', text: '#00e5ff', label: 'Impuesto Principal' },
  social:    { bg: 'rgba(34, 197, 94, 0.1)', border: 'rgba(34, 197, 94, 0.3)', text: '#22c55e', label: 'Seguridad Social' },
  reporting: { bg: 'rgba(138, 43, 226, 0.1)', border: 'rgba(138, 43, 226, 0.3)', text: '#8a2be2', label: 'Reportes / Anexos' },
  income:    { bg: 'rgba(245, 158, 11, 0.1)', border: 'rgba(245, 158, 11, 0.3)', text: '#f59e0b', label: 'Renta / Anual' },
  payroll:   { bg: 'rgba(255, 0, 60, 0.1)', border: 'rgba(255, 0, 60, 0.3)', text: '#ff003c', label: 'Nómina / Retenciones' },
  custom:    { bg: 'rgba(255, 255, 255, 0.1)', border: 'rgba(255, 255, 255, 0.3)', text: '#ffffff', label: 'Especial' }
}

const btnStyle = {
  background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '8px 12px',
  color: '#d1d5db', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600
}

function StatCard({ title, value, icon, color }: { title: string, value: number, icon: any, color: string }) {
  return (
    <div style={{ background: 'rgba(26,29,45,0.6)', border: `1px solid ${color}30`, borderRadius: 10, padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ width: 32, height: 32, borderRadius: 8, background: `${color}15`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: color }}>
        {icon}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flex: 1 }}>
        <div style={{ color: '#9ca3af', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{title}</div>
        <div style={{ color: '#fff', fontSize: 20, fontWeight: 800 }}>{value}</div>
      </div>
    </div>
  )
}

export default function CalendarioFiscal() {
  const { empresas, activeEmpresaId, setActiveEmpresaId } = useEmpresas()
  const { config } = useConfig()
  const realClients: Client[] = empresas.map(e => ({
    id: String(e.id),
    nombre: e.nombre,
    ruc: e.ruc,
    tipo: e.tipo === 'Persona Natural' ? 'persona_natural' : 'sociedad'
  }))

  const activeModule = getActiveModule(config.pais)
  const entidadTributaria = activeModule.getEntidadTributaria()
  const impuestoPrincipal = activeModule.getNombreImpuestoPrincipal()
  const isUSA = config.pais === 'usa'
  const isMexico = config.pais === 'mexico'
  const locale = isUSA ? 'en-US' : 'es-MX'
  const t = useT()
  const cal = t.calendario

  // Country-specific labels for type filter
  const typeLabels: Record<TaxEventType, string> = {
    principal: impuestoPrincipal === 'Sales Tax' ? 'Sales Tax / Quarterly' :
               impuestoPrincipal === 'IGV'        ? 'IGV / PDT 621' :
               isMexico                           ? 'IVA / ISR Mensual' :
               impuestoPrincipal === 'IVA'        ? `${impuestoPrincipal} / Retenciones` : impuestoPrincipal,
    social: isUSA    ? 'Payroll / FICA' :
            isMexico ? 'IMSS / Infonavit' :
            config.pais === 'peru' ? 'EsSalud / PLAME' :
            config.pais === 'colombia' ? 'Pago PILA' : 'IESS / Planilla',
    reporting: isUSA    ? 'Annual Returns' :
               isMexico ? 'DIOT' :
               config.pais === 'colombia' ? 'Info. Exógena' : 'Anexo ATS',
    income: isUSA    ? 'Form 1040 / 1120' :
            isMexico ? 'ISR Anual' :
            config.pais === 'colombia' ? 'Renta (DIAN)' :
            config.pais === 'peru' ? 'Renta Anual (SUNAT)' : 'IR',
    payroll: isUSA    ? 'W-2 / 1099' :
             isMexico ? 'PTU / Nómina' : 'Nómina / Retenciones',
    custom: isUSA ? 'Special' : 'Personalizado'
  }

  const weekDays = isUSA
    ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    : ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

  const [currentDate, setCurrentDate] = useState(new Date())
  const [filterType, setFilterType] = useState<TaxEventType | 'all'>('all')
  const [filterClient, setFilterClient] = useState<string>(activeEmpresaId ? String(activeEmpresaId) : 'all')

  const nextMonth = () => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1))
  const prevMonth = () => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1))
  const goToday = () => setCurrentDate(new Date())

  useEffect(() => {
    if (activeEmpresaId) setFilterClient(String(activeEmpresaId))
    else setFilterClient('all')
  }, [activeEmpresaId])

  const handleFilterClientChange = (val: string) => {
    setFilterClient(val)
    if (val !== 'all') setActiveEmpresaId(Number(val))
    else setActiveEmpresaId(null)
  }
  
  const [eventosDeclarados, setEventosDeclarados] = useState<string[]>([])
  const [selectedEvent, setSelectedEvent] = useState<TaxEvent | null>(null)
  
  const [customVencimientos, setCustomVencimientos] = useState<Record<number, number> | null>(null)
  const [extraObligations, setExtraObligations] = useState<{title: string, date: Date}[]>([])

  const [showImport, setShowImport] = useState(false)
  const [sriFile, setSriFile] = useState<File | null>(null)
  const [sriScanning, setSriScanning] = useState(false)
  const [sriResult, setSriResult] = useState<{ msg: string; events: string[] } | null>(null)
  const [sriDrag, setSriDrag] = useState(false)
  const sriInputRef = useRef<HTMLInputElement>(null)



  const handleSriFile = async (file: File) => {
    setSriFile(file)
    setSriResult(null)
    setSriScanning(true)

    try {
      const { extraerTexto } = await import('./localAnalyzer')
      const rawText = await extraerTexto(file)
      const textUpper = rawText.toUpperCase()

      // Buscar fechas
      const dateRegex = /(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}[/-]\d{1,2}[/-]\d{1,2})/g
      const foundDates = [...new Set(rawText.match(dateRegex) || [])]

      // Detectar obligaciones
      const obligaciones: string[] = []
      const checks = [
        { keys: ['IVA', 'IMPUESTO AL VALOR', 'FORMULARIO 104', 'IGV', 'PDT 621', 'SALES TAX'], label: 'Impuesto Principal' },
        { keys: ['IESS', 'PLANILLA', 'SEGURO SOCIAL', 'ESSALUD', 'PILA'], label: 'Seguridad Social' },
        { keys: ['IMPUESTO A LA RENTA', 'RENTA ANUAL', 'FORMULARIO 101', 'FORMULARIO 102', '1040'], label: 'Impuesto a la Renta' }
      ]
      checks.forEach(({ keys, label }) => {
        if (keys.some(k => textUpper.includes(k))) obligaciones.push(label)
      })

      // Reglas tabla de vencimientos
      const ruleRegex = /(?:dígito|digito)?\s*(\d)\s*(?:-|al|hasta)?\s*(\d{1,2})\b/gi
      let match;
      const newRules: Record<number, number> = {}
      while ((match = ruleRegex.exec(rawText)) !== null) {
         const digit = parseInt(match[1])
         const day = parseInt(match[2])
         if (day >= 1 && day <= 31 && digit >= 0 && digit <= 9) {
             newRules[digit] = day
         }
      }

      let msgBase = ''
      let isTableUpdated = false
      if (Object.keys(newRules).length > 3) {
         setCustomVencimientos(newRules)
         msgBase = `¡Nueva tabla de vencimientos ${entidadTributaria} detectada y aplicada para ${Object.keys(newRules).length} dígitos!`
         isTableUpdated = true
      }

      const extra: {title: string, date: Date}[] = []
      if (!isTableUpdated && foundDates.length > 0 && obligaciones.length > 0) {
         const dStr = foundDates[0]
         const parts = dStr.split(/[/-]/)
         let dateObj = new Date()
         if (parts[0].length === 4) {
           dateObj = new Date(parseInt(parts[0]), parseInt(parts[1])-1, parseInt(parts[2]))
         } else {
           dateObj = new Date(parseInt(parts[2].length===2 ? '20'+parts[2] : parts[2]), parseInt(parts[1])-1, parseInt(parts[0]))
         }

         obligaciones.forEach(obl => {
            extra.push({ title: `Resolución: ${obl}`, date: dateObj })
         })
         setExtraObligations(prev => [...prev, ...extra])
         msgBase = `Resolución identificada. Nuevas obligaciones especiales añadidas.`
      }

      if (!isTableUpdated && extra.length === 0) {
        if (obligaciones.length === 0 && foundDates.length === 0) {
          throw new Error(`No se encontró normativa de ${entidadTributaria} en el archivo.`)
        } else {
          msgBase = `Fechas encontradas: ${foundDates.slice(0,3).join(', ')}`
        }
      }

      setSriResult({ 
        msg: msgBase, 
        events: [...obligaciones, ...(isTableUpdated ? ['Tabla base actualizada.'] : [])] 
      })

    } catch (err: any) {
      setSriResult({ msg: `⚠ Error: ${err.message || 'Error'}`, events: [] })
    } finally {
      setSriScanning(false)
    }
  }

  const allEvents = useMemo(() => 
    activeModule.generateEvents(realClients, currentDate, eventosDeclarados, customVencimientos, extraObligations), 
  [realClients, currentDate, eventosDeclarados, customVencimientos, extraObligations, activeModule])
  
  const events = allEvents.filter(e => {
    if (filterType !== 'all' && e.type !== filterType) return false
    if (filterClient !== 'all' && e.client.id !== filterClient) return false
    return true
  })

  const monthName = currentDate.toLocaleString(locale, { month: 'long', year: 'numeric' })

  let firstDayOfMonth = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1).getDay()
  if (firstDayOfMonth === 0) firstDayOfMonth = 7
  const daysInMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0).getDate()
  
  const blanks = Array(firstDayOfMonth - 1).fill(null)
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1)
  
  const calendarGrid = [...blanks, ...days]
  const remainder = calendarGrid.length % 7
  if (remainder !== 0) {
    calendarGrid.push(...Array(7 - remainder).fill(null))
  }
  const numWeeks = Math.ceil(calendarGrid.length / 7)
  
  const today = new Date()

  const urgentEvents = allEvents.filter(e => e.status === 'due_soon' || e.status === 'overdue')
  const countVencidas = allEvents.filter(e => e.status === 'overdue').length
  const countProximas = allEvents.filter(e => e.status === 'due_soon').length
  const countDeclaradas = allEvents.filter(e => e.status === 'done').length

  const handleToggleEvent = (id: string) => {
    setEventosDeclarados(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
    setSelectedEvent(null)
  }



  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, flex: 1, minHeight: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ color: '#fff', fontSize: 24, fontWeight: 800, margin: 0 }}>{cal.titulo}</h1>
          <p style={{ color: '#6b7280', fontSize: 13, margin: '6px 0 0' }}>
            {cal.subtitulo.replace('{entidad}', entidadTributaria)}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            onClick={() => setShowImport(v => !v)}
            style={{ ...btnStyle, background: showImport ? 'rgba(0,229,255,0.2)' : 'rgba(0,229,255,0.08)', color: '#00e5ff', borderColor: 'rgba(0,229,255,0.3)' }}
          >
            <UploadCloud size={15} /> {cal.importarNormativa.replace('{entidad}', entidadTributaria)}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {showImport && (
          <motion.div 
            initial={{ height: 0, opacity: 0, marginBottom: 0 }}
            animate={{ height: 'auto', opacity: 1, marginBottom: 20 }}
            exit={{ height: 0, opacity: 0, marginBottom: 0 }}
            style={{ overflow: 'hidden' }}
          >
            <div style={{ background: 'rgba(26,29,45,0.6)', border: '1px solid rgba(0, 229, 255, 0.2)', borderRadius: 12, padding: 20 }}>
              <h3 style={{ color: '#00e5ff', fontSize: 14, margin: '0 0 10px', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Bot size={15} /> {cal.agenteLocal.replace('{entidad}', entidadTributaria)}
              </h3>
              
              <input
                ref={sriInputRef}
                type="file"
                accept=".pdf,.xlsx,.xls,.csv"
                style={{ display: 'none' }}
                onChange={e => { if (e.target.files?.[0]) handleSriFile(e.target.files[0]) }}
              />

              <div
                onClick={() => sriInputRef.current?.click()}
                onDragOver={e => { e.preventDefault(); setSriDrag(true) }}
                onDragLeave={() => setSriDrag(false)}
                onDrop={e => { e.preventDefault(); setSriDrag(false); if (e.dataTransfer.files[0]) handleSriFile(e.dataTransfer.files[0]) }}
                style={{
                  border: `2px dashed ${sriDrag ? '#00e5ff' : 'rgba(0,229,255,0.4)'}`,
                  borderRadius: 10, padding: '20px 10px', textAlign: 'center', cursor: 'pointer',
                  background: sriDrag ? 'rgba(0,229,255,0.1)' : 'transparent',
                  transition: 'all 0.2s', marginBottom: 12
                }}
              >
                {sriFile ? (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                    <FileText size={18} style={{ color: '#00e5ff' }} />
                    <span style={{ color: '#fff', fontSize: 12, fontWeight: 600 }}>{sriFile.name}</span>
                  </div>
                ) : (
                  <>
                    <UploadCloud size={24} style={{ color: 'rgba(0,229,255,0.6)', marginBottom: 6 }} />
                    <div style={{ color: '#9ca3af', fontSize: 12 }}>{cal.arrastrarDocumento}</div>
                  </>
                )}
              </div>

              {sriScanning && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#00e5ff', fontSize: 13, padding: '10px 0' }}>
                  <Loader2 size={16} className="animate-spin" /> {cal.analizando}
                </div>
              )}

              {sriResult && !sriScanning && (
                <div style={{ background: 'rgba(34,197,94,0.06)', border: '1px solid rgba(34,197,94,0.25)', borderRadius: 10, padding: 14 }}>
                  <div style={{ color: '#22c55e', fontSize: 12, fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <CheckCircle2 size={14} /> {sriResult.msg}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {sriResult.events.map((ev, i) => (
                      <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 6, fontSize: 11, color: '#d1d5db' }}>
                        <span style={{ color: '#00e5ff', flexShrink: 0 }}>✓</span> {ev}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
        <StatCard title={cal.vencidas} value={countVencidas} icon={<AlertTriangle size={18} />} color="#ff003c" />
        <StatCard title={cal.proximas} value={countProximas} icon={<Clock size={18} />} color="#f59e0b" />
        <StatCard title={cal.declaradas} value={countDeclaradas} icon={<CheckCircle2 size={18} />} color="#22c55e" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '300px 1fr', gap: 24, flex: 1, minHeight: 0 }}>
        
        {/* Sidebar */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20, overflowY: 'auto', paddingRight: 8 }}>
          <div style={{ background: 'rgba(26,29,45,0.6)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20 }}>
            <h3 style={{ color: '#fff', fontSize: 14, margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: 8 }}><Filter size={15} style={{ color: '#00e5ff' }} /> {cal.filtros}</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <select value={filterClient} onChange={e => handleFilterClientChange(e.target.value)} style={{ width: '100%', background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.1)', padding: '8px 12px', color: '#fff', borderRadius: 8, outline: 'none' }}>
                  <option value="all">{cal.todosClientes}</option>
                  {realClients.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                </select>
              </div>
              <div>
                <select value={filterType} onChange={e => setFilterType(e.target.value as TaxEventType | 'all')} style={{ width: '100%', background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.1)', padding: '8px 12px', color: '#fff', borderRadius: 8, outline: 'none' }}>
                  <option value="all">{cal.todasObligaciones}</option>
                  <option value="principal">{typeLabels.principal}</option>
                  <option value="social">{typeLabels.social}</option>
                  <option value="reporting">{typeLabels.reporting}</option>
                  <option value="income">{typeLabels.income}</option>
                  <option value="payroll">{typeLabels.payroll}</option>
                </select>
              </div>
            </div>
          </div>

          {/* Panel Alertas */}
          <div style={{ flex: 1, background: 'rgba(26,29,45,0.6)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column' }}>
            <h3 style={{ color: '#fff', fontSize: 14, margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={15} style={{ color: '#ff003c' }} /> {cal.proximas}
            </h3>
            {urgentEvents.length === 0 ? (
              <div style={{ color: '#6b7280', fontSize: 13, textAlign: 'center', marginTop: 20 }}>{cal.sinUrgencias}</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto' }}>
                {urgentEvents.map(e => (
                  <div key={e.id} onClick={() => setSelectedEvent(e)} style={{ background: e.status === 'overdue' ? 'rgba(255,0,60,0.08)' : 'rgba(245,158,11,0.08)', border: `1px solid ${e.status === 'overdue' ? 'rgba(255,0,60,0.2)' : 'rgba(245,158,11,0.2)'}`, borderRadius: 8, padding: 12, cursor: 'pointer' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
                      <span style={{ color: '#fff', fontSize: 13, fontWeight: 700 }}>{e.client.nombre}</span>
                    </div>
                    <div style={{ color: TYPE_COLORS[e.type].text, fontSize: 12, marginBottom: 2 }}>{e.title}</div>
                    <div style={{ color: '#9ca3af', fontSize: 11 }}>{cal.vence} {e.date.toLocaleDateString(locale)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Grid Principal */}
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div style={{ padding: '16px 24px', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <button onClick={prevMonth} style={{ background: 'rgba(255,255,255,0.05)', border: 'none', color: '#fff', padding: 6, borderRadius: 6, cursor: 'pointer' }}><ChevronLeft size={18} /></button>
              <h2 style={{ color: '#fff', fontSize: 18, fontWeight: 700, margin: 0, textTransform: 'capitalize', width: 150, textAlign: 'center' }}>{monthName}</h2>
              <button onClick={nextMonth} style={{ background: 'rgba(255,255,255,0.05)', border: 'none', color: '#fff', padding: 6, borderRadius: 6, cursor: 'pointer' }}><ChevronRight size={18} /></button>
            </div>
            <button onClick={goToday} style={{ background: 'rgba(0,229,255,0.1)', color: '#00e5ff', border: '1px solid rgba(0,229,255,0.2)', padding: '6px 14px', borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{cal.hoy}</button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', borderBottom: '1px solid rgba(255,255,255,0.05)', background: 'rgba(0,0,0,0.2)' }}>
            {weekDays.map(d => (
              <div key={d} style={{ padding: '12px 10px', textAlign: 'center', color: '#9ca3af', fontSize: 12, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase' }}>{d}</div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gridTemplateRows: `repeat(${numWeeks}, minmax(0, 1fr))`, flex: 1, minHeight: 0, background: 'rgba(10,12,16,0.4)' }}>
            {calendarGrid.map((day, i) => {
              const isToday = day && today.getDate() === day && today.getMonth() === currentDate.getMonth() && today.getFullYear() === currentDate.getFullYear()
              const dayEvents = day ? events.filter(e => e.date.getDate() === day) : []

              return (
                <div key={i} style={{ borderRight: '1px solid rgba(255,255,255,0.03)', borderBottom: '1px solid rgba(255,255,255,0.03)', padding: '4px 6px', background: isToday ? 'rgba(0,229,255,0.04)' : 'transparent', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                  {day ? (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 4 }}>
                        <div style={{ color: isToday ? '#00e5ff' : '#9ca3af', fontSize: 11, fontWeight: isToday ? 800 : 600, width: 20, height: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', background: isToday ? 'rgba(0,229,255,0.1)' : 'transparent', borderRadius: '50%' }}>{day}</div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1 }}>
                        {dayEvents.slice(0, 4).map(e => {
                          const isDone = e.status === 'done'
                          const style = isDone ? { bg: 'rgba(34,197,94,0.1)', border: 'rgba(34,197,94,0.4)', text: '#22c55e', label: '' } : TYPE_COLORS[e.type]
                          return (
                            <div key={e.id} onClick={() => setSelectedEvent(e)} style={{ background: style.bg, borderLeft: `2px solid ${style.border}`, padding: '2px 4px', borderRadius: '0 3px 3px 0', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, opacity: isDone ? 0.6 : 1, overflow: 'hidden' }}>
                              <span style={{ color: '#fff', fontSize: 9, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flex: 1, textDecoration: isDone ? 'line-through' : 'none' }}>{e.client.nombre}</span>
                            </div>
                          )
                        })}
                        {dayEvents.length > 4 && <div style={{ fontSize: 9, color: '#9ca3af', textAlign: 'center', fontWeight: 700 }}>+ {dayEvents.length - 4} {cal.mas}</div>}
                      </div>
                    </>
                  ) : <div style={{ height: '100%' }} />}
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <AnimatePresence>
        {selectedEvent && (
          <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(5px)' }}>
            <motion.div initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.96, opacity: 0 }} style={{ background: '#1a1d2d', border: '1px solid rgba(0,229,255,0.2)', borderRadius: 16, width: 400, overflow: 'hidden', boxShadow: '0 40px 80px rgba(0,0,0,0.6)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                <h3 style={{ color: '#fff', fontWeight: 700, fontSize: 15, margin: 0 }}>{cal.gestionObligacion}</h3>
                <button onClick={() => setSelectedEvent(null)} style={{ background: 'transparent', border: 'none', color: '#9ca3af', cursor: 'pointer' }}><X size={18} /></button>
              </div>
              <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
                <div>
                  <div style={{ color: '#9ca3af', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>{cal.cliente}</div>
                  <div style={{ color: '#fff', fontSize: 16, fontWeight: 700 }}>{selectedEvent.client.nombre}</div>
                </div>
                <div>
                  <div style={{ color: '#9ca3af', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>{cal.obligacion}</div>
                  <div style={{ color: TYPE_COLORS[selectedEvent.type].text, fontSize: 14, fontWeight: 600 }}>{selectedEvent.title}</div>
                </div>
                <div style={{ display: 'flex', gap: 20 }}>
                  <div style={{ flex: 1, background: 'rgba(255,255,255,0.03)', padding: 12, borderRadius: 8 }}>
                    <div style={{ color: '#9ca3af', fontSize: 11, marginBottom: 4 }}>{cal.vencimiento}</div>
                    <div style={{ color: '#fff', fontSize: 14, fontWeight: 600 }}>{selectedEvent.date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
                  <button onClick={() => handleToggleEvent(selectedEvent.id)} style={{ width: '100%', padding: '12px', background: selectedEvent.status === 'done' ? 'rgba(255,255,255,0.05)' : 'rgba(34,197,94,0.15)', color: selectedEvent.status === 'done' ? '#fff' : '#22c55e', border: `1px solid ${selectedEvent.status === 'done' ? 'rgba(255,255,255,0.1)' : 'rgba(34,197,94,0.3)'}`, borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                    {selectedEvent.status === 'done' ? <>{cal.marcarPendiente}</> : <><CheckCircle2 size={16} /> {cal.marcarDeclarado}</>}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}
