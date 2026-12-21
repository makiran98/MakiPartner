import { useState, useMemo, useEffect, useRef } from 'react'
import {
  ChevronLeft, ChevronRight,
  Filter, AlertTriangle, Clock,
  CheckCircle2, X,
  UploadCloud, FileText, Loader2, Bot, Calendar
} from 'lucide-react'
import { syncTaxEventsToGoogleCalendar, getGoogleAccessToken } from './services/googleCalendar'
import { motion, AnimatePresence } from 'framer-motion'
import { useEmpresas } from './context/EmpresasContext'
import { getActiveModule } from './localAnalyzer'
import { useConfig } from './context/ConfigContext'
import { useT } from './context/i18nContext'
import { useAuth } from './context/AuthContext'
import { escucharCambiosCalendarioMovil, publicarEmpresasCalendario, publicarEventosCalendario } from './services/firebaseCalendarSync'
import type { TaxEventType, TaxEvent } from './countries/types'
import type { ResponsabilidadesTributarias } from '../../shared/calendarioFiscalRules'
import { estadoEventosFiscalesRepository } from './db/estadoEventosFiscalesRepository'
import { normativasFiscalesRepository, type NormativaFiscalMetadata } from './db/normativasFiscalesRepository'

interface Client {
  id: string
  nombre: string
  ruc: string
  tipo: 'sociedad' | 'persona_natural'
  responsabilidadesTributarias?: ResponsabilidadesTributarias
  esContribuyenteEspecial?: boolean | null
  categoriaNegocio?: string | null
  tipoEmpresa?: string | null
  regimen?: string | null
  esSectorPublico?: boolean | null
  domicilioGalapagos?: boolean | null
  feriadosLocales?: string[]
  fuenteFeriadosLocales?: string
  provincia?: string
  canton?: string
}

// TYPE_COLORS is generic; labels are overridden per-country below
const TYPE_COLORS: Record<TaxEventType, { bg: string, border: string, text: string, label: string }> = {
  principal: { bg: 'rgba(0, 229, 255, 0.1)', border: 'rgba(0, 229, 255, 0.3)', text: '#00aaff', label: 'Impuesto Principal' },
  social:    { bg: 'rgba(34, 197, 94, 0.1)', border: 'rgba(34, 197, 94, 0.3)', text: '#22c55e', label: 'Seguridad Social' },
  reporting: { bg: 'rgba(138, 43, 226, 0.1)', border: 'rgba(138, 43, 226, 0.3)', text: '#0055ff', label: 'Reportes / Anexos' },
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
  const { empresas, activeEmpresaId, setActiveEmpresaId, updateEmpresa } = useEmpresas()
  const { config } = useConfig()
  const { currentUser, firebaseUser } = useAuth()
  const realClients: Client[] = useMemo(() => empresas.map(e => ({
    id: String(e.id),
    nombre: e.nombre,
    ruc: e.ruc,
    tipo: e.tipo === 'Persona Natural' ? 'persona_natural' : 'sociedad',
    responsabilidadesTributarias: e.responsabilidadesTributarias,
    esContribuyenteEspecial: e.esContribuyenteEspecial,
    categoriaNegocio: e.categoriaNegocio,
    tipoEmpresa: e.tipo,
    regimen: e.regimen,
    esSectorPublico: e.esSectorPublico,
    domicilioGalapagos: e.domicilioGalapagos,
    feriadosLocales: e.feriadosLocales,
    fuenteFeriadosLocales: e.fuenteFeriadosLocales,
    provincia: e.provincia,
    canton: e.canton
  })), [empresas])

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
               config.pais === 'colombia' ? (t.calendarioFiscal?.infoExogena || 'Info. Exógena') : (t.calendarioFiscal?.anexoAts || 'Anexo ATS'),
    income: isUSA    ? 'Form 1040 / 1120' :
            isMexico ? 'ISR Anual' :
            config.pais === 'colombia' ? 'Renta (DIAN)' :
            config.pais === 'peru' ? 'Renta Anual (SUNAT)' : 'IR',
    payroll: isUSA    ? 'W-2 / 1099' :
             isMexico ? (t.calendarioFiscal?.ptuNomina || 'PTU / Nómina') : (t.calendarioFiscal?.nominaRetenciones || 'Nómina / Retenciones'),
    custom: isUSA ? 'Special' : 'Personalizado'
  }

  const weekDays = isUSA
    ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    : (t.calendarioFiscal?.dias || ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'])

  const [currentDate, setCurrentDate] = useState(new Date())
  const [filterType, setFilterType] = useState<TaxEventType | 'all'>('all')
  const [filterClient, setFilterClient] = useState<string>(activeEmpresaId ? String(activeEmpresaId) : 'all')
  // Notificación de fechas próximas (se calcula cada vez que cambia filterClient)
  const [notifDismissed, setNotifDismissed] = useState<Record<string, boolean>>({})

  const nextMonth = () => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1))
  const prevMonth = () => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1))
  const goToday = () => setCurrentDate(new Date())

  // ─── Fix: Sincronizar filterClient cuando la empresa activa cambia (bug de RUC) ──
  const [refreshTick, setRefreshTick] = useState(0)

  useEffect(() => {
    const handleFiscalRefresh = () => {
      setRefreshTick(t => t + 1)
    }
    window.addEventListener('calendario_fiscal_refresh', handleFiscalRefresh)
    return () => window.removeEventListener('calendario_fiscal_refresh', handleFiscalRefresh)
  }, [])

  useEffect(() => {
    if (activeEmpresaId) {
      setFilterClient(String(activeEmpresaId))
      // Refrescar la vista al mes actual cuando cambia la empresa
      setCurrentDate(new Date())
    } else {
      setFilterClient('all')
    }
  }, [activeEmpresaId])

  const handleFilterClientChange = (val: string) => {
    setFilterClient(val)
    if (val !== 'all') setActiveEmpresaId(Number(val))
    else setActiveEmpresaId(null)
  }
  
  // Los estados de declaración se guardan por empresa en SQLite (Dexie solo como fallback web).
  const [eventosDeclarados, setEventosDeclarados] = useState<string[]>([])
  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const targets = filterClient !== 'all'
          ? [filterClient]
          : empresas.map(empresa => String(empresa.id))
        const [states, catalog] = await Promise.all([
          Promise.all(targets.map(id => estadoEventosFiscalesRepository.listForCompany(id))),
          estadoEventosFiscalesRepository.listCatalog()
        ])
        if (cancelled) return
        const declaredByCompany = new Map<string, Set<string>>(targets.map((id, index) => [
          id, new Set<string>(states[index].filter(row => row.declarado).map(row => row.eventoId))
        ] as const))
        if (filterClient !== 'all') {
          setEventosDeclarados([...(declaredByCompany.get(filterClient) || [])])
          return
        }
        const declared = catalog.filter((event: { clientesIds?: string[]; id?: string }) => {
          const applicable = event.clientesIds?.includes('all')
            ? empresas.map(empresa => String(empresa.id))
            : (event.clientesIds || []).map(String)
          return applicable.length > 0 && applicable.every(id => declaredByCompany.get(id)?.has(String(event.id)))
        }).map((event: { id?: string }) => String(event.id))
        setEventosDeclarados(declared)
      } catch (error) {
        console.error('[FiscalCalendar] No se pudieron cargar estados por empresa:', error)
        if (!cancelled) setEventosDeclarados([])
      }
    }
    void load()
    return () => { cancelled = true }
  }, [filterClient, empresas, refreshTick])
  const [selectedEvent, setSelectedEvent] = useState<TaxEvent | null>(null)
  
  // Cargar normativas (calendario) persistentes para el país activo
  const [customVencimientos, setCustomVencimientos] = useState<Record<number, number> | null>(null)
  const currentYear = new Date().getFullYear();

  const [normativasGuardadas, setNormativasGuardadas] = useState<NormativaFiscalMetadata[]>([])

  useEffect(() => {
    let cancelled = false
    void normativasFiscalesRepository.get(`${config.pais}-${currentYear}`).then(norm => {
      if (cancelled) return
      if (norm?.reglas) {
        try { setCustomVencimientos(JSON.parse(norm.reglas)) }
        catch { setCustomVencimientos(null) }
      } else setCustomVencimientos(null)
    }).catch(error => {
      console.error('[FiscalCalendar] No se pudo cargar la normativa:', error)
      if (!cancelled) setCustomVencimientos(null)
    })
    return () => { cancelled = true }
  }, [config.pais, currentYear])

  useEffect(() => {
    let cancelled = false
    void normativasFiscalesRepository.listByCountry(config.pais).then(rows => {
      if (!cancelled) setNormativasGuardadas(rows)
    }).catch(error => console.error('[FiscalCalendar] No se pudieron listar normativas:', error))
    return () => { cancelled = true }
  }, [config.pais, currentYear])

  const extraObligations: {title: string, date: Date}[] = []

  const [showImport, setShowImport] = useState(false)
  const [sriFile, setSriFile] = useState<File | null>(null)
  const [sriScanning, setSriScanning] = useState(false)
  const [sriResult, setSriResult] = useState<{ msg: string; events: string[] } | null>(null)
  const [sriImportedRows, setSriImportedRows] = useState<Array<{
    obligacion: string
    sugerenciaResponsabilidad: string
    responsabilidadConfirmada?: string
    periodicidadConfirmada?: 'mensual' | 'semestral'
    estadoAsociacion: string
    aplicadaA?: Array<{ empresaId: string; aplicadaEn: string; responsabilidad: string; periodicidad?: string }>
  }>>([])
  const [sriEmpresaDestino, setSriEmpresaDestino] = useState('')
  const [sriDrag, setSriDrag] = useState(false)
  const sriInputRef = useRef<HTMLInputElement>(null)

  // Visor de PDFs importados
  const [pdfViewerUrl, setPdfViewerUrl] = useState<string | null>(null)
  const [pdfViewerNombre, setPdfViewerNombre] = useState<string>('')

  // Listar todas las normativas guardadas para el país activo
  useEffect(() => {
    const normativa = normativasGuardadas.find(item => item.id === `${config.pais}-${currentYear}`)
    if (!normativa?.reglas) {
      setSriImportedRows([])
      return
    }
    try {
      const reglas = JSON.parse(normativa.reglas)
      const filas = Array.isArray(reglas.filas) ? reglas.filas : []
      setSriImportedRows(filas)
      if (filas.length > 0) {
        setSriResult(previous => previous || {
          msg: 'Calendario estructurado recuperado. Revisa las asociaciones guardadas; ninguna obligación se activa automáticamente.',
          events: []
        })
      }
    } catch {
      setSriImportedRows([])
    }
  }, [normativasGuardadas, config.pais, currentYear])

  const abrirPdf = (blob: Blob, nombre: string) => {
    if (pdfViewerUrl) URL.revokeObjectURL(pdfViewerUrl)
    const url = URL.createObjectURL(blob)
    setPdfViewerUrl(url)
    setPdfViewerNombre(nombre)
  }

  const cerrarPdf = () => {
    if (pdfViewerUrl) URL.revokeObjectURL(pdfViewerUrl)
    setPdfViewerUrl(null)
    setPdfViewerNombre('')
  }

  const eliminarNormativa = async (id: string) => {
    await normativasFiscalesRepository.remove(id)
    setNormativasGuardadas(await normativasFiscalesRepository.listByCountry(config.pais))
    cerrarPdf()
  }

  const descargarArchivoNormativa = (blob: Blob, nombre: string) => {
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = nombre
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }



  const handleSriFile = async (file: File) => {
    setSriFile(file)
    setSriResult(null)
    setSriScanning(true)

    try {
      const id = `${config.pais}-${currentYear}`
      const normativaExistente = await normativasFiscalesRepository.get(id)
      const extension = file.name.split('.').pop()?.toLowerCase()
      const esTabla = ['xlsx', 'xls', 'csv'].includes(extension || '')

      if (esTabla) {
        const { parseSriCalendarWorkbook } = await import('./services/sriCalendarImporter')
        const imported = parseSriCalendarWorkbook(await file.arrayBuffer())
        const reglas = {
          version: 2,
          origen: 'archivo_estructurado',
          hoja: imported.hoja,
          encabezados: imported.encabezados,
          filas: imported.filas,
          advertencias: imported.advertencias
        }
        setSriImportedRows(imported.filas)
        const record: NormativaFiscalMetadata = {
          id, pais: config.pais, anio: currentYear,
          reglas: JSON.stringify(reglas),
          fechaImportacion: new Date().toISOString(),
          pdfBlob: normativaExistente?.pdfBlob,
          pdfNombre: normativaExistente?.pdfNombre,
          pdfDocumentId: normativaExistente?.pdfDocumentId,
          archivoBlob: file,
          archivoNombre: file.name,
          formatoArchivo: extension,
          archivoDocumentId: normativaExistente?.archivoDocumentId
        }
        const sourceId = await normativasFiscalesRepository.saveAttachment(record, 'source', file, file.name)
        if (sourceId) { record.archivoDocumentId = sourceId; delete record.archivoBlob }
        await normativasFiscalesRepository.save(record)
        setNormativasGuardadas(await normativasFiscalesRepository.listByCountry(config.pais))
        setSriResult({
          msg: `Se importaron ${imported.filas.length} filas estructuradas desde la hoja "${imported.hoja}". Se guardaron obligación, periodicidad, mes, tipo de contribuyente y base legal. No se activaron vencimientos automáticamente: falta asociar cada fila a las responsabilidades de cada empresa y validar fechas oficiales.`,
          events: imported.filas.map(row => {
            const sugerencias: Record<string, string> = {
              iva: 'IVA',
              retenciones: 'Retenciones',
              ice: 'ICE (Formulario 105)',
              ats: 'ATS',
              impuestoRenta: 'Impuesto a la Renta',
              iessPatronal: 'IESS patronal',
              sin_asociacion: 'Sin asociación automática'
            }
            return `${row.obligacion} → ${sugerencias[row.sugerenciaResponsabilidad] || 'Sin asociación'} · pendiente de revisión`
          })
        })
        return
      }

      const { extraerTexto } = await import('./localAnalyzer')
      const rawText = await extraerTexto(file)
      const textUpper = rawText.toUpperCase()
      const obligacionesDetectadas = ['IVA', 'RETENCIONES', 'IMPUESTO A LA RENTA', 'ATS', 'IESS']
        .filter(label => textUpper.includes(label))

      // PDF/OCR se archiva como referencia; nunca modifica reglas automáticamente.
      const record: NormativaFiscalMetadata = {
        id, pais: config.pais, anio: currentYear,
        reglas: normativaExistente?.reglas || '{}',
        fechaImportacion: new Date().toISOString(),
        pdfBlob: file, pdfNombre: file.name,
        pdfDocumentId: normativaExistente?.pdfDocumentId,
        archivoBlob: file, archivoNombre: file.name, formatoArchivo: 'pdf',
        archivoDocumentId: normativaExistente?.archivoDocumentId
      }
      const pdfId = await normativasFiscalesRepository.saveAttachment(record, 'pdf', file, file.name)
      if (pdfId) {
        record.pdfDocumentId = pdfId
        record.archivoDocumentId = pdfId
        delete record.pdfBlob
        delete record.archivoBlob
      }
      await normativasFiscalesRepository.save(record)
      setNormativasGuardadas(await normativasFiscalesRepository.listByCountry(config.pais))

      setSriResult({
        msg: obligacionesDetectadas.length
          ? `Documento guardado. Se detectaron referencias a ${obligacionesDetectadas.join(', ')}, pero el PDF/OCR no activa vencimientos; utiliza el archivo XLSX/CSV oficial para importar la tabla.`
          : 'Documento guardado como referencia. No se modificaron vencimientos; revisa el archivo en Ver PDFs.',
        events: []
      })
    } catch (err: any) {
      setSriResult({ msg: `⚠ Error: ${err.message || 'Error'}`, events: [] })
    } finally {
      setSriScanning(false)
    }
  }

  const guardarAsociacionSRI = async (index: number, responsabilidad: string) => {
    const id = `${config.pais}-${currentYear}`
    const normativa = await normativasFiscalesRepository.get(id)
    if (!normativa?.reglas) return
    try {
      const reglas = JSON.parse(normativa.reglas)
      if (!Array.isArray(reglas.filas) || !reglas.filas[index]) return
      reglas.filas[index] = {
        ...reglas.filas[index],
        responsabilidadConfirmada: responsabilidad || undefined,
        estadoAsociacion: responsabilidad ? 'confirmada' : 'pendiente_revision',
        confirmadaEn: responsabilidad ? new Date().toISOString() : undefined
      }
      await normativasFiscalesRepository.save({ ...normativa, reglas: JSON.stringify(reglas) })
      setNormativasGuardadas(await normativasFiscalesRepository.listByCountry(config.pais))
      setSriImportedRows(reglas.filas)
      setSriResult(previous => previous ? {
        ...previous,
        msg: responsabilidad
          ? 'Asociación guardada para revisión. Todavía no se activó ninguna obligación en las empresas.'
          : 'La asociación volvió a quedar pendiente de revisión.'
      } : previous)
    } catch {
      setSriResult(previous => previous ? { ...previous, msg: 'No se pudo guardar la asociación. La fila sigue pendiente de revisión.' } : previous)
    }
  }

  const guardarPeriodicidadSRI = async (index: number, periodicidad: 'mensual' | 'semestral' | '') => {
    const id = `${config.pais}-${currentYear}`
    const normativa = await normativasFiscalesRepository.get(id)
    if (!normativa?.reglas) return
    try {
      const reglas = JSON.parse(normativa.reglas)
      if (!Array.isArray(reglas.filas) || !reglas.filas[index]) return
      reglas.filas[index] = { ...reglas.filas[index], periodicidadConfirmada: periodicidad || undefined }
      await normativasFiscalesRepository.save({ ...normativa, reglas: JSON.stringify(reglas) })
      setNormativasGuardadas(await normativasFiscalesRepository.listByCountry(config.pais))
      setSriImportedRows(reglas.filas)
    } catch {
      setSriResult(previous => previous ? { ...previous, msg: 'No se pudo guardar la periodicidad IVA; la fila permanece sin aplicar.' } : previous)
    }
  }

  const aplicarAsociacionSRI = async (index: number) => {
    const row = sriImportedRows[index]
    const empresa = empresas.find(item => String(item.id) === sriEmpresaDestino)
    const responsabilidad = row?.responsabilidadConfirmada
    if (!row || !empresa || !responsabilidad || row.estadoAsociacion !== 'confirmada' || responsabilidad === 'sin_asociacion') return
    if (responsabilidad === 'iva' && !row.periodicidadConfirmada) {
      setSriResult(previous => previous ? { ...previous, msg: 'Antes de aplicar IVA, confirma si la periodicidad es mensual o semestral.' } : previous)
      return
    }
    const current = empresa.responsabilidadesTributarias
    const next: ResponsabilidadesTributarias = {
      iva: current?.iva ?? { estado: 'pendiente', periodicidad: 'ninguna' },
      retenciones: current?.retenciones ?? 'pendiente',
      ice: current?.ice ?? 'pendiente',
      impuestoRenta: current?.impuestoRenta ?? 'pendiente',
      ats: current?.ats ?? 'pendiente',
      iessPatronal: current?.iessPatronal ?? 'pendiente',
      decimos: current?.decimos ?? 'pendiente'
    }
    if (responsabilidad === 'iva') {
      next.iva = { estado: 'aplica', periodicidad: row.periodicidadConfirmada! }
    } else if (['retenciones', 'ice', 'impuestoRenta', 'ats', 'iessPatronal'].includes(responsabilidad)) {
      next[responsabilidad as 'retenciones' | 'ice' | 'impuestoRenta' | 'ats' | 'iessPatronal'] = 'aplica'
    } else return

    // Validar y preparar la trazabilidad antes de modificar la empresa.
    // Así evitamos aplicar una responsabilidad si el archivo de origen ya no existe.
    const id = `${config.pais}-${currentYear}`
    const normativa = await normativasFiscalesRepository.get(id)
    if (!normativa?.reglas) {
      setSriResult(previous => previous ? { ...previous, msg: 'No se encontró el archivo SRI del ejercicio. Vuelve a importar o recuperar la normativa antes de aplicar esta fila.' } : previous)
      return
    }
    let reglasActualizadas: Record<string, unknown>
    let filasActualizadas: typeof sriImportedRows
    try {
      const reglas = JSON.parse(normativa.reglas)
      const filas = Array.isArray(reglas.filas) ? reglas.filas : []
      if (!filas[index]) {
        setSriResult(previous => previous ? { ...previous, msg: 'La fila ya no existe en la normativa guardada. Recarga la revisión SRI.' } : previous)
        return
      }
      const applied = Array.isArray(filas[index].aplicadaA) ? filas[index].aplicadaA : []
      filas[index] = {
        ...filas[index],
        aplicadaA: [...applied.filter((item: { empresaId: string }) => item.empresaId !== String(empresa.id)), {
          empresaId: String(empresa.id),
          aplicadaEn: new Date().toISOString(),
          responsabilidad,
          periodicidad: responsabilidad === 'iva' ? row.periodicidadConfirmada : undefined
        }]
      }
      reglasActualizadas = { ...reglas, filas }
      filasActualizadas = filas
    } catch {
      setSriResult(previous => previous ? { ...previous, msg: 'No se pudo leer la trazabilidad del archivo SRI. No se modificó la empresa.' } : previous)
      return
    }

    await updateEmpresa({ ...empresa, responsabilidadesTributarias: next })
    await normativasFiscalesRepository.save({ ...normativa, reglas: JSON.stringify(reglasActualizadas) })
    setNormativasGuardadas(await normativasFiscalesRepository.listByCountry(config.pais))
    setSriImportedRows(filasActualizadas!)
    setSriResult(previous => previous ? {
      ...previous,
      msg: `Responsabilidad ${responsabilidad} aplicada a ${empresa.nombre}. Se guardó la empresa y la referencia de la fila SRI; revisa el calendario antes de usarlo.`
    } : previous)
  }

  const allEvents = useMemo(() => 
    activeModule.generateEvents(realClients, currentDate, eventosDeclarados, customVencimientos, extraObligations), 
  [realClients, currentDate, eventosDeclarados, customVencimientos, extraObligations, activeModule, empresas, refreshTick])
  
  // V1 desktop: no sincronizar con la PWA/Firebase. La sincronización móvil queda para V2.
  const isElectronDesktop = typeof window !== 'undefined' && Boolean((window as any).makiElectron?.isElectron)

  // Sincronización bidireccional con la misma colección Firestore que consume la PWA.
  const eventosParaSincronizar = useMemo(() => {
    if (config.pais !== 'ecuador') return []
    const year = new Date().getFullYear()
    const months = Array.from({ length: 24 }, (_, index) =>
      new Date(year + Math.floor(index / 12), index % 12, 1)
    )
    return months.flatMap(month =>
      activeModule.generateEvents(realClients, month, eventosDeclarados, customVencimientos, [])
    )
  }, [config.pais, activeModule, realClients, eventosDeclarados, customVencimientos])

  useEffect(() => {
    if (isElectronDesktop || config.pais !== 'ecuador' || !firebaseUser || !currentUser?.codigoDespacho) return
    return escucharCambiosCalendarioMovil(currentUser.codigoDespacho)
  }, [isElectronDesktop, config.pais, firebaseUser?.uid, currentUser?.codigoDespacho])

  useEffect(() => {
    if (isElectronDesktop || config.pais !== 'ecuador' || !firebaseUser || !currentUser?.codigoDespacho) return
    publicarEmpresasCalendario(currentUser.codigoDespacho, empresas)
      .catch(error => console.warn('[FiscalSync] No se pudieron publicar empresas:', error))
  }, [isElectronDesktop, config.pais, firebaseUser?.uid, currentUser?.codigoDespacho, empresas])

  useEffect(() => {
    if (isElectronDesktop || config.pais !== 'ecuador' || !firebaseUser || !currentUser?.codigoDespacho) return
    publicarEventosCalendario(currentUser.codigoDespacho, eventosParaSincronizar)
      .catch(error => console.warn('[FiscalSync] No se pudieron publicar vencimientos:', error))
  }, [isElectronDesktop, config.pais, firebaseUser?.uid, currentUser?.codigoDespacho, eventosParaSincronizar])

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

  const handleToggleEvent = async (id: string) => {
    // El estado "declarado" pertenece a una empresa concreta, nunca al despacho
    // completo. No permitir marcar desde la vista agregada "Todas".
    const empresaId = filterClient !== 'all' ? filterClient : ''
    if (!empresaId || !realClients.some(client => client.id === empresaId)) {
      setSelectedEvent(null)
      return
    }

    await estadoEventosFiscalesRepository.toggle(empresaId, id)
    setRefreshTick(tick => tick + 1)
    setSelectedEvent(null)
  }

  // ─── Sincronización con Google Calendar ────────────────────────────────────
  const [syncingGoogle, setSyncingGoogle] = useState(false)
  const [syncProgress, setSyncProgress] = useState('')
  const [googleFeedback, setGoogleFeedback] = useState<{ msg: string; type: 'success' | 'warning' | 'error' } | null>(null)

  const handleSyncGoogle = async () => {
    const token = getGoogleAccessToken()
    if (!token) {
      setGoogleFeedback({
        msg: 'Para sincronizar con Google Calendar, inicia sesión con Google en MakiPartner.',
        type: 'warning'
      })
      setTimeout(() => setGoogleFeedback(null), 6000)
      return
    }

    setSyncingGoogle(true)
    setSyncProgress('Sincronizando...')
    setGoogleFeedback(null)

    try {
      const res = await syncTaxEventsToGoogleCalendar(allEvents, (curr, tot) => {
        setSyncProgress(`Sincronizando ${curr}/${tot}...`)
      })

      if (res.needAuth) {
        setGoogleFeedback({
          msg: 'Tu permiso de Google expiró. Vuelve a iniciar sesión con Google para renovar el token de calendario.',
          type: 'warning'
        })
      } else if (res.synced > 0) {
        setGoogleFeedback({
          msg: `¡Sincronización exitosa! Se añadieron ${res.synced} vencimientos fiscales a tu Google Calendar.`,
          type: 'success'
        })
      } else {
        setGoogleFeedback({
          msg: 'Todos los vencimientos pendientes ya están sincronizados en tu Google Calendar.',
          type: 'success'
        })
      }
    } catch (err: any) {
      setGoogleFeedback({
        msg: 'Error al conectar con Google Calendar: ' + (err.message || 'Error de red'),
        type: 'error'
      })
    } finally {
      setSyncingGoogle(false)
      setSyncProgress('')
      setTimeout(() => setGoogleFeedback(null), 7000)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, flex: 1, minHeight: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ color: '#fff', fontSize: 24, fontWeight: 800, margin: 0 }}>{cal.titulo}</h1>
          <p style={{ color: '#6b7280', fontSize: 13, margin: '6px 0 0' }}>
            {cal.subtitulo.replace('{entidad}', entidadTributaria)}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {/* Botón: Sincronizar Google Calendar */}
          <button
            onClick={handleSyncGoogle}
            disabled={syncingGoogle}
            style={{
              ...btnStyle,
              background: 'linear-gradient(90deg, rgba(66,133,244,0.15), rgba(52,168,83,0.15))',
              color: '#38bdf8',
              borderColor: 'rgba(66,133,244,0.35)',
              cursor: syncingGoogle ? 'not-allowed' : 'pointer'
            }}
          >
            {syncingGoogle ? (
              <Loader2 size={15} style={{ animation: 'spin 1s linear infinite' }} />
            ) : (
              <Calendar size={15} style={{ color: '#4285F4' }} />
            )}
            <span>{syncingGoogle ? syncProgress : 'Sincronizar con Google Calendar'}</span>
          </button>

          {/* Badge: PDFs guardados */}
          {normativasGuardadas.length > 0 && (
            <button
              onClick={() => setShowImport(true)}
              style={{ ...btnStyle, background: 'rgba(245,158,11,0.1)', color: '#f59e0b', borderColor: 'rgba(245,158,11,0.3)', position: 'relative' }}
            >
              <FileText size={15} />
              Mis Normativas
              <span style={{
                position: 'absolute', top: -6, right: -6,
                background: '#f59e0b', color: '#000', borderRadius: '50%',
                width: 18, height: 18, fontSize: 10, fontWeight: 800,
                display: 'flex', alignItems: 'center', justifyContent: 'center'
              }}>
                {normativasGuardadas.length}
              </span>
            </button>
          )}
          <button
            onClick={() => setShowImport(v => !v)}
            style={{ ...btnStyle, background: showImport ? 'rgba(0,170,255,0.2)' : 'rgba(0,170,255,0.08)', color: '#00aaff', borderColor: 'rgba(0,170,255,0.3)' }}
          >
            <UploadCloud size={15} /> {cal.importarNormativa.replace('{entidad}', entidadTributaria)}
          </button>
        </div>
      </div>

      {/* Banner de Feedback de Sincronización Google */}
      {googleFeedback && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          style={{
            padding: '10px 16px',
            borderRadius: 10,
            fontSize: 13,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            background: googleFeedback.type === 'success' ? 'rgba(34,197,94,0.1)' :
                        googleFeedback.type === 'warning' ? 'rgba(245,158,11,0.1)' : 'rgba(255,0,60,0.1)',
            border: `1px solid ${
              googleFeedback.type === 'success' ? 'rgba(34,197,94,0.3)' :
              googleFeedback.type === 'warning' ? 'rgba(245,158,11,0.3)' : 'rgba(255,0,60,0.3)'
            }`,
            color: googleFeedback.type === 'success' ? '#22c55e' :
                   googleFeedback.type === 'warning' ? '#f59e0b' : '#ff4d4f'
          }}
        >
          {googleFeedback.type === 'success' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          <span>{googleFeedback.msg}</span>
        </motion.div>
      )}

      {/* ─── Banner de Notificaciones Proactivas de Fechas Próximas ─────────────── */}
      {urgentEvents.filter(ev => !notifDismissed[ev.id]).length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          style={{
            background: countVencidas > 0 ? 'rgba(255,0,60,0.08)' : 'rgba(245,158,11,0.08)',
            border: `1px solid ${countVencidas > 0 ? 'rgba(255,0,60,0.35)' : 'rgba(245,158,11,0.35)'}`,
            borderRadius: 12, padding: '12px 18px',
            display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 14
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flex: 1 }}>
            <motion.div
              animate={{ scale: [1, 1.2, 1], opacity: [1, 0.7, 1] }}
              transition={{ repeat: Infinity, duration: 1.5 }}
              style={{ color: countVencidas > 0 ? '#ff003c' : '#f59e0b', marginTop: 1, flexShrink: 0 }}
            >
              <AlertTriangle size={18} />
            </motion.div>
            <div style={{ flex: 1 }}>
              <div style={{ color: countVencidas > 0 ? '#ff003c' : '#f59e0b', fontWeight: 800, fontSize: 13, marginBottom: 6 }}>
                {countVencidas > 0
                  ? `⚠️ ${countVencidas} declaración${countVencidas > 1 ? 'es' : ''} VENCIDA${countVencidas > 1 ? 'S' : ''} — Requiere acción inmediata`
                  : `🔔 ${countProximas} declaración${countProximas > 1 ? 'es' : ''} próxima${countProximas > 1 ? 's' : ''} (en los próximos 7 días)`
                }
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {urgentEvents.filter(ev => !notifDismissed[ev.id]).slice(0, 4).map(ev => (
                  <span key={ev.id} style={{
                    fontSize: 11, fontWeight: 700,
                    background: ev.status === 'overdue' ? 'rgba(255,0,60,0.12)' : 'rgba(245,158,11,0.12)',
                    color: ev.status === 'overdue' ? '#ff4d4f' : '#f59e0b',
                    border: `1px solid ${ev.status === 'overdue' ? 'rgba(255,0,60,0.3)' : 'rgba(245,158,11,0.3)'}`,
                    borderRadius: 6, padding: '3px 8px'
                  }}>
                    {ev.title} · {ev.client.nombre} ({new Date(ev.date).toLocaleDateString(locale, { day:'2-digit', month:'short' })})
                  </span>
                ))}
                {urgentEvents.filter(ev => !notifDismissed[ev.id]).length > 4 && (
                  <span style={{ fontSize: 11, color: '#9ca3af', alignSelf: 'center' }}>
                    +{urgentEvents.filter(ev => !notifDismissed[ev.id]).length - 4} más...
                  </span>
                )}
              </div>
            </div>
          </div>
          <button
            onClick={() => {
              const dismissed: Record<string, boolean> = {}
              urgentEvents.forEach(ev => { dismissed[ev.id] = true })
              setNotifDismissed(dismissed)
            }}
            style={{ background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer', flexShrink: 0, padding: 4, marginTop: -2 }}
            title="Cerrar notificación"
          >
            <X size={16} />
          </button>
        </motion.div>
      )}

      <AnimatePresence>
        {showImport && (
          <motion.div 
            initial={{ height: 0, opacity: 0, marginBottom: 0 }}
            animate={{ height: 'auto', opacity: 1, marginBottom: 20 }}
            exit={{ height: 0, opacity: 0, marginBottom: 0 }}
            style={{ overflow: 'hidden' }}
          >
            <div style={{ background: 'rgba(26,29,45,0.6)', border: '1px solid rgba(0, 229, 255, 0.2)', borderRadius: 12, padding: 20 }}>
              <h3 style={{ color: '#00aaff', fontSize: 14, margin: '0 0 10px', display: 'flex', alignItems: 'center', gap: 8 }}>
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
                  border: `2px dashed ${sriDrag ? '#00aaff' : 'rgba(0,170,255,0.4)'}`,
                  borderRadius: 10, padding: '20px 10px', textAlign: 'center', cursor: 'pointer',
                  background: sriDrag ? 'rgba(0,170,255,0.1)' : 'transparent',
                  transition: 'all 0.2s', marginBottom: 12
                }}
              >
                {sriFile ? (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                    <FileText size={18} style={{ color: '#00aaff' }} />
                    <span style={{ color: '#fff', fontSize: 12, fontWeight: 600 }}>{sriFile.name}</span>
                  </div>
                ) : (
                  <>
                    <UploadCloud size={24} style={{ color: 'rgba(0,170,255,0.6)', marginBottom: 6 }} />
                    <div style={{ color: '#9ca3af', fontSize: 12 }}>{cal.arrastrarDocumento}</div>
                  </>
                )}
              </div>

              {sriScanning && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#00aaff', fontSize: 13, padding: '10px 0' }}>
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
                        <span style={{ color: '#00aaff', flexShrink: 0 }}>✓</span> {ev}
                      </div>
                    ))}
                  </div>
                  {sriImportedRows.length > 0 && (
                    <div style={{ marginTop: 14, borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 12 }}>
                      <div style={{ color: '#fff', fontSize: 12, fontWeight: 700, marginBottom: 8 }}>
                        Revisión de asociaciones ({sriImportedRows.filter(row => row.estadoAsociacion === 'confirmada').length}/{sriImportedRows.length} confirmadas)
                      </div>
                      <div style={{ marginBottom: 10, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <label style={{ color: '#d1d5db', fontSize: 11 }}>Empresa destino</label>
                        <select value={sriEmpresaDestino} onChange={event => setSriEmpresaDestino(event.target.value)} style={{ background: '#151827', color: '#e5e7eb', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 6, padding: 7, fontSize: 11 }}>
                          <option value="">Seleccionar empresa...</option>
                          {empresas.map(empresa => <option key={empresa.id} value={String(empresa.id)}>{empresa.nombre} · {empresa.ruc}</option>)}
                        </select>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 320, overflowY: 'auto' }}>
                        {sriImportedRows.map((row, index) => (
                          <div key={index} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(110px,150px) auto auto', alignItems: 'center', gap: 8, background: 'rgba(0,0,0,0.2)', borderRadius: 7, padding: 8 }}>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ color: '#e5e7eb', fontSize: 11, fontWeight: 600 }}>{row.obligacion}</div>
                              <div style={{ color: '#9ca3af', fontSize: 10 }}>{row.estadoAsociacion === 'confirmada' ? 'Asociación confirmada y guardada' : 'Sugerencia pendiente de confirmar'}</div>
                            </div>
                            <select
                              aria-label={`Responsabilidad para ${row.obligacion}`}
                              value={row.responsabilidadConfirmada || ''}
                              onChange={event => guardarAsociacionSRI(index, event.target.value)}
                              style={{ background: '#151827', color: '#e5e7eb', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 6, padding: '6px', fontSize: 10, minWidth: 0 }}
                            >
                              <option value="">Pendiente</option>
                              <option value="iva">IVA</option>
                              <option value="retenciones">Retenciones</option>
                              <option value="ice">ICE (Formulario 105)</option>
                              <option value="ats">ATS</option>
                              <option value="impuestoRenta">Impuesto a la Renta</option>
                              <option value="iessPatronal">IESS patronal</option>
                              <option value="sin_asociacion">No asociar</option>
                            </select>
                            {row.responsabilidadConfirmada === 'iva' && (
                              <select aria-label={`Periodicidad IVA para ${row.obligacion}`} value={row.periodicidadConfirmada || ''} onChange={event => guardarPeriodicidadSRI(index, event.target.value as 'mensual' | 'semestral' | '')} style={{ background: '#151827', color: '#e5e7eb', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 6, padding: 6, fontSize: 10 }}>
                                <option value="">Periodicidad...</option><option value="mensual">Mensual</option><option value="semestral">Semestral</option>
                              </select>
                            )}
                            <button disabled={!sriEmpresaDestino || row.estadoAsociacion !== 'confirmada' || !row.responsabilidadConfirmada || row.responsabilidadConfirmada === 'sin_asociacion' || (row.responsabilidadConfirmada === 'iva' && !row.periodicidadConfirmada)} onClick={() => aplicarAsociacionSRI(index)} style={{ background: 'rgba(0,170,255,0.12)', color: '#7dd3fc', border: '1px solid rgba(0,170,255,0.25)', borderRadius: 6, padding: '6px 8px', fontSize: 10, cursor: 'pointer', opacity: !sriEmpresaDestino ? 0.45 : 1 }}>Aplicar a empresa</button>
                            <span style={{ color: row.estadoAsociacion === 'confirmada' ? '#22c55e' : '#f59e0b', fontSize: 10 }}>
                              {row.estadoAsociacion === 'confirmada' ? `Confirmada · ${row.aplicadaA?.length || 0} empresa(s)` : 'Revisar'}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div style={{ color: '#9ca3af', fontSize: 10, marginTop: 8 }}>
                        La confirmación clasifica la fila. Solo el botón «Aplicar a empresa» actualiza la responsabilidad de la empresa seleccionada. IVA exige confirmar su periodicidad; cada aplicación queda registrada con fecha y empresa de destino.
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ── Panel: Documentos Importados ── */}
              {normativasGuardadas.length > 0 && (
                <div style={{ marginTop: 16, borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 16 }}>
                  <div style={{ color: '#9ca3af', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10 }}>
                    📁 Documentos importados ({normativasGuardadas.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {normativasGuardadas.map(norm => (
                      <div key={norm.id} style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        background: 'rgba(0,0,0,0.25)', border: '1px solid rgba(0,170,255,0.15)',
                        borderRadius: 8, padding: '10px 14px'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, overflow: 'hidden' }}>
                          <FileText size={16} style={{ color: '#00aaff', flexShrink: 0 }} />
                          <div>
                            <div style={{ color: '#fff', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 220 }}>
                              {norm.archivoNombre || norm.pdfNombre || `Normativa ${norm.pais} ${norm.anio}`}
                            </div>
                            <div style={{ color: '#6b7280', fontSize: 10 }}>
                              Importado: {new Date(norm.fechaImportacion).toLocaleDateString('es-EC')} · Año {norm.anio}
                            </div>
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                          {(norm.archivoBlob || norm.archivoDocumentId) && (
                            <button
                              onClick={async () => { const blob = norm.archivoBlob || await normativasFiscalesRepository.readAttachment(norm.archivoDocumentId); if (blob) descargarArchivoNormativa(blob, norm.archivoNombre || norm.pdfNombre || `normativa-${norm.anio}`) }}
                              style={{ background: 'rgba(34,197,94,0.12)', border: '1px solid rgba(34,197,94,0.3)', color: '#22c55e', padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                            >
                              Descargar
                            </button>
                          )}
                          {(norm.pdfBlob || norm.pdfDocumentId) && (
                            <button
                              onClick={async () => { const blob = norm.pdfBlob || await normativasFiscalesRepository.readAttachment(norm.pdfDocumentId); if (blob) abrirPdf(blob, norm.pdfNombre || 'documento.pdf') }}
                              style={{ background: 'rgba(0,170,255,0.12)', border: '1px solid rgba(0,170,255,0.3)', color: '#00aaff', padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                            >
                              <FileText size={12} /> Ver PDF
                            </button>
                          )}
                          <button
                            onClick={() => eliminarNormativa(norm.id!)}
                            style={{ background: 'rgba(255,0,60,0.1)', border: '1px solid rgba(255,0,60,0.25)', color: '#ff6b6b', padding: '4px 8px', borderRadius: 6, fontSize: 11, cursor: 'pointer' }}
                          >
                            <X size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Visor PDF Modal ── */}
      <AnimatePresence>
        {pdfViewerUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              position: 'fixed', inset: 0, zIndex: 9999,
              background: 'rgba(0,0,0,0.85)',
              display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center',
              padding: 24
            }}
          >
            {/* Header del visor */}
            <div style={{
              width: '100%', maxWidth: 960, display: 'flex', justifyContent: 'space-between',
              alignItems: 'center', marginBottom: 12
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <FileText size={18} style={{ color: '#00aaff' }} />
                <span style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}>{pdfViewerNombre}</span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <a
                  href={pdfViewerUrl}
                  download={pdfViewerNombre}
                  style={{ background: 'rgba(34,197,94,0.15)', border: '1px solid rgba(34,197,94,0.35)', color: '#22c55e', padding: '6px 14px', borderRadius: 8, fontSize: 12, fontWeight: 700, textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 6 }}
                >
                  ⬇ Descargar
                </a>
                <button
                  onClick={cerrarPdf}
                  style={{ background: 'rgba(255,0,60,0.12)', border: '1px solid rgba(255,0,60,0.3)', color: '#ff6b6b', padding: '6px 14px', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
                >
                  <X size={14} /> Cerrar
                </button>
              </div>
            </div>
            {/* iFrame del PDF */}
            <iframe
              src={pdfViewerUrl}
              style={{
                width: '100%', maxWidth: 960, height: '80vh',
                border: 'none', borderRadius: 12,
                background: '#fff'
              }}
              title={pdfViewerNombre}
            />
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
            <h3 style={{ color: '#fff', fontSize: 14, margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: 8 }}><Filter size={15} style={{ color: '#00aaff' }} /> {cal.filtros}</h3>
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
            <button onClick={goToday} style={{ background: 'rgba(0,170,255,0.1)', color: '#00aaff', border: '1px solid rgba(0,170,255,0.2)', padding: '6px 14px', borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{cal.hoy}</button>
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
                <div key={i} style={{ borderRight: '1px solid rgba(255,255,255,0.03)', borderBottom: '1px solid rgba(255,255,255,0.03)', padding: '4px 6px', background: isToday ? 'rgba(0,170,255,0.04)' : 'transparent', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                  {day ? (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 4 }}>
                        <div style={{ color: isToday ? '#00aaff' : '#9ca3af', fontSize: 11, fontWeight: isToday ? 800 : 600, width: 20, height: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', background: isToday ? 'rgba(0,170,255,0.1)' : 'transparent', borderRadius: '50%' }}>{day}</div>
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
            <motion.div initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.96, opacity: 0 }} style={{ background: '#1a1d2d', border: '1px solid rgba(0,170,255,0.2)', borderRadius: 16, width: 400, overflow: 'hidden', boxShadow: '0 40px 80px rgba(0,0,0,0.6)' }}>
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
