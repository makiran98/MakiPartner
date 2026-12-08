import { useState, useEffect, useRef } from 'react'
import {
  Sparkles, ShieldCheck, CheckCircle2, AlertTriangle,
  UploadCloud, Check, RefreshCw, X,
  Building2, Loader2, Download, BookOpen, FileSpreadsheet, Lock,
  FolderCheck, FolderSearch, Copy, MessageSquare, Send, Search, ShieldAlert, FileText,
  BarChart3, TrendingUp, Wallet
} from 'lucide-react'
import { useEmpresas } from '../context/EmpresasContext'
import SeniorAgentChatModal from './SeniorAgentChatModal'
import { db, type AsientoContableEntity } from '../db/database'
import { validarAsientoContable } from '../services/accountingValidation'
import { procesarArchivoBuzon, isPilotoAutomatico, setPilotoAutomatico, type ProcesoBuzonResultado } from '../services/autonomousBuzon'
import { calcularPreliquidacionFiscal, type PreliquidacionFiscal } from '../services/fiscalAdvisor'
import { calcularBalanceComprobacion, exportarBalanceExcel, type ResultadoBalance } from '../services/balanceComprobacion'
import { generarATS, exportarATSExcel } from '../services/atsExporter'
import { ejecutarCierreContable, isPeriodoCerrado, type ResultadoCierre } from '../services/cierreContable'
import { asegurarPlanCuentas } from '../services/planCuentasSeeder'
import {
  seleccionarCarpetaVigia, iniciarVigia, detenerVigia,
  obtenerEstadoVigia, autoIniciarVigiaSiGuardado, setEmpresaVigia
} from '../services/folderWatcherService'
import {
  generarFormulario104, exportarCasillerosTexto, type Formulario104Data
} from '../services/formulario104Generator'
import {
  compilarResumenEjecutivo, generarMensajeWhatsApp, abrirWhatsAppWeb, type ResumenEjecutivoData
} from '../services/executiveBriefingGenerator'
import {
  verificarRucFantasma, type EmpresaFantasmaSRI
} from '../services/catastroSRI'
import {
  generarEstadosFinancieros, exportarEstadosFinancierosExcel,
  type EstadosFinancierosCompletos
} from '../services/estadosFinancieros'
import {
  generarFormulario103, exportarFormulario103Excel,
  formatearCasilleros103ParaPortapapeles, type Formulario103Data
} from '../services/formulario103Generator'
import {
  procesarConsolidadoSRI, type ResultadoImportacionSRI
} from '../services/sriConsolidadoParser'
import {
  obtenerConfiguracionDespacho, guardarConfiguracionDespacho,
  probarConexionWebhook, despacharDictamenEjecutivo, type ConfiguracionDespacho
} from '../services/proactiveDispatchService'

interface SeniorAgentPanelProps {
  onClose?: () => void
}

export default function SeniorAgentPanel({ onClose }: SeniorAgentPanelProps) {
  const { empresas, activeEmpresaId, setActiveEmpresaId } = useEmpresas()
  const [masterArea, setMasterArea] = useState<'operaciones' | 'fiscal' | 'cierres' | 'ia'>('operaciones')
  const [activeTab, setActiveTab] = useState<'buzon' | 'asientos' | 'fiscal' | 'balance' | 'ats' | 'cierre' | 'estados' | 'ia'>('buzon')

  // Piloto Automático (Fase 1)
  const [pilotoAuto, setPilotoAuto] = useState(isPilotoAutomatico())

  // Vigía de Carpeta Local (Fase 2)
  const [vigiaEstado, setVigiaEstado] = useState<{ active: boolean; folderPath: string | null }>({ active: false, folderPath: null })
  const [loadingVigia, setLoadingVigia] = useState(false)

  // Estado del Buzón Autónomo
  const [logBuzon, setLogBuzon] = useState<ProcesoBuzonResultado[]>([])
  const [isProcessingFiles, setIsProcessingFiles] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Estado de Pre-Liquidación Fiscal
  const [preliquidacion, setPreliquidacion] = useState<PreliquidacionFiscal | null>(null)
  const [loadingFiscal, setLoadingFiscal] = useState(false)

  // Asientos en Borrador
  const [asientosBorrador, setAsientosBorrador] = useState<AsientoContableEntity[]>([])
  const [aprobandoTodos, setAprobandoTodos] = useState(false)
  const [notifAprobacion, setNotifAprobacion] = useState<string | null>(null)

  // Estado Balance de Comprobacion (GAP 2)
  const [balance, setBalance] = useState<ResultadoBalance | null>(null)
  const [loadingBalance, setLoadingBalance] = useState(false)
  const [mesBal, setMesBal] = useState(new Date().getMonth() + 1)
  const [anioBal, setAnioBal] = useState(new Date().getFullYear())

  // Estado ATS (GAP 4)
  const [loadingATS, setLoadingATS] = useState(false)
  const [mesATS, setMesATS] = useState(new Date().getMonth() + 1)
  const [anioATS, setAnioATS] = useState(new Date().getFullYear())

  // Estado Cierre Contable (GAP 5)
  const [resultadoCierre, setResultadoCierre] = useState<ResultadoCierre | null>(null)
  const [loadingCierre, setLoadingCierre] = useState(false)
  const [mesCierre, setMesCierre] = useState(new Date().getMonth() + 1)
  const [anioCierre, setAnioCierre] = useState(new Date().getFullYear())
  const periodoCerrado = isPeriodoCerrado(anioCierre, mesCierre)

  // Estados para Trilogía Senior (Formulario 104, Dictamen WhatsApp, Catastro Fantasmas)
  const [showForm104Modal, setShowForm104Modal] = useState(false)
  const [form104Data, setForm104Data] = useState<Formulario104Data | null>(null)
  const [loadingForm104, setLoadingForm104] = useState(false)
  const [copiado104, setCopiado104] = useState(false)

  const [showBriefingModal, setShowBriefingModal] = useState(false)
  const [briefingData, setBriefingData] = useState<ResumenEjecutivoData | null>(null)
  const [loadingBriefing, setLoadingBriefing] = useState(false)
  const [whatsappPhone, setWhatsappPhone] = useState('')
  const [copiadoBriefing, setCopiadoBriefing] = useState(false)

  const [rucConsultaFantasma, setRucConsultaFantasma] = useState('')
  const [resultadoConsultaFantasma, setResultadoConsultaFantasma] = useState<{ checked: boolean; encontrado: EmpresaFantasmaSRI | null }>({ checked: false, encontrado: null })

  // GAP A: Estados Financieros NIIF
  const [estadosFinancieros, setEstadosFinancieros] = useState<EstadosFinancierosCompletos | null>(null)
  const [loadingEstados, setLoadingEstados] = useState(false)
  const [mesEF, setMesEF] = useState(new Date().getMonth() + 1)
  const [anioEF, setAnioEF] = useState(new Date().getFullYear())

  // Estados Formulario 103 SRI (Retenciones en la Fuente)
  const [showForm103Modal, setShowForm103Modal] = useState(false)
  const [form103Data, setForm103Data] = useState<Formulario103Data | null>(null)
  const [loadingForm103, setLoadingForm103] = useState(false)
  const [copiado103, setCopiado103] = useState(false)

  // Estados Ingestor Consolidado SRI
  const [resultadoSRIConsolidado, setResultadoSRIConsolidado] = useState<ResultadoImportacionSRI | null>(null)
  const [cargandoConsolidadoSRI, setCargandoConsolidadoSRI] = useState(false)
  const fileInputSRIRef = useRef<HTMLInputElement>(null)

  // Estados Despacho Proactivo Webhook
  const [showWebhookModal, setShowWebhookModal] = useState(false)
  const [webhookConfig, setWebhookConfig] = useState<ConfiguracionDespacho>(obtenerConfiguracionDespacho())
  const [probandoWebhook, setProbandoWebhook] = useState(false)
  const [webhookStatus, setWebhookStatus] = useState<{ tipo: 'ok' | 'err'; mensaje: string } | null>(null)
  const [despachandoBriefing, setDespachandoBriefing] = useState(false)

  const empresaActiva = empresas.find(e => e.id === activeEmpresaId) || empresas[0]

  // GAP 1: Seed plan de cuentas al montar
  useEffect(() => {
    if (activeEmpresaId) {
      asegurarPlanCuentas(activeEmpresaId).catch(console.warn)
    }
  }, [activeEmpresaId])

  // Cargar datos al montar y al cambiar de empresa
  useEffect(() => {
    cargarAsientosBorrador()
    if (empresaActiva) {
      cargarFiscal(empresaActiva)
    }
  }, [activeEmpresaId, empresas.length])

  // Escuchar eventos en vivo del buzón
  useEffect(() => {
    const handleBuzonEvent = (e: any) => {
      if (e.detail) {
        setLogBuzon(prev => [e.detail, ...prev])
        cargarAsientosBorrador()
        if (empresaActiva) cargarFiscal(empresaActiva)
      }
    }
    window.addEventListener('maki_buzon_procesado', handleBuzonEvent)
    return () => window.removeEventListener('maki_buzon_procesado', handleBuzonEvent)
  }, [empresaActiva])

  useEffect(() => {
    const handlePilotoChange = (e: any) => {
      if (e.detail && typeof e.detail.activo === 'boolean') {
        setPilotoAuto(e.detail.activo)
      }
    }
    window.addEventListener('maki_piloto_auto_changed', handlePilotoChange)
    return () => window.removeEventListener('maki_piloto_auto_changed', handlePilotoChange)
  }, [])

  // Sincronización del Vigía de Carpeta (Fase 2)
  useEffect(() => {
    if (activeEmpresaId) {
      setEmpresaVigia(activeEmpresaId)
      autoIniciarVigiaSiGuardado(activeEmpresaId).catch(console.warn)
    }
    obtenerEstadoVigia().then(setVigiaEstado).catch(console.warn)

    const handleVigiaChange = (e: any) => {
      if (e.detail) setVigiaEstado(e.detail)
    }
    window.addEventListener('maki_vigia_estado_changed', handleVigiaChange)
    return () => window.removeEventListener('maki_vigia_estado_changed', handleVigiaChange)
  }, [activeEmpresaId])

  const handleVincularCarpetaVigia = async () => {
    setLoadingVigia(true)
    try {
      const path = await seleccionarCarpetaVigia()
      if (path) {
        const res = await iniciarVigia(path, activeEmpresaId || '1')
        if (res.ok) {
          setVigiaEstado({ active: true, folderPath: path })
        } else {
          alert(res.error || 'No se pudo iniciar el vigía.')
        }
      }
    } catch (e: any) {
      console.error('Error vinculando carpeta:', e)
    } finally {
      setLoadingVigia(false)
    }
  }

  const handleDetenerVigia = async () => {
    await detenerVigia()
    setVigiaEstado({ active: false, folderPath: null })
  }

  const cargarAsientosBorrador = async () => {
    try {
      const asientos = await db.asientosContables
        .where('estado')
        .equals('borrador')
        .toArray()
      setAsientosBorrador(asientos)
    } catch (e) {
      console.warn('Error cargando asientos borrador:', e)
    }
  }

  const cargarFiscal = async (emp: any) => {
    setLoadingFiscal(true)
    try {
      const pre = await calcularPreliquidacionFiscal(emp)
      setPreliquidacion(pre)
    } catch (e) {
      console.warn('Error calculando preliquidación:', e)
    } finally {
      setLoadingFiscal(false)
    }
  }

  // Manejar subida de archivos al buzón (XML o PDF)
  const handleArchivosSeleccionados = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return

    setIsProcessingFiles(true)
    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      try {
        const texto = await file.text()
        await procesarArchivoBuzon(file.name, texto, String(empresaActiva?.id || '1'))
      } catch (err: any) {
        setLogBuzon(prev => [{
          archivo: file.name,
          ok: false,
          error: err.message || 'Error leyendo archivo',
          fechaProceso: new Date().toLocaleTimeString(),
        }, ...prev])
      }
    }
    setIsProcessingFiles(false)
    e.target.value = ''
    await cargarAsientosBorrador()
    if (empresaActiva) await cargarFiscal(empresaActiva)
  }

  // Aprobar todos los asientos sugeridos
  const handleAprobarTodos = async () => {
    if (asientosBorrador.length === 0) return

    // Primero valida toda la selección. Si uno falla, ninguno se asienta.
    const asientosInvalidos = asientosBorrador
      .map(asiento => ({
        asiento,
        validacion: validarAsientoContable(asiento),
      }))
      .filter(item => !item.validacion.valido || !item.asiento.id);

    if (asientosInvalidos.length > 0) {
      const detalle = asientosInvalidos.slice(0, 5).map(item =>
        `${item.asiento.documentoRef || item.asiento.id || 'Sin referencia'}: ${item.validacion.errores.join(' ')}`
      ).join('\n');
      alert(
        `No se aprobó ningún asiento. ${asientosInvalidos.length} de ${asientosBorrador.length} asientos requieren corrección.\n\n${detalle}`
      );
      return;
    }

    setAprobandoTodos(true)
    try {
      await db.transaction('rw', db.asientosContables, async () => {
        for (const asiento of asientosBorrador) {
          await db.asientosContables.update(asiento.id!, { estado: 'asentado' });
        }
      });

      setNotifAprobacion(`⚡ ¡Éxito! Se asentaron ${asientosBorrador.length} asientos validados en el Libro Diario.`)
      setAsientosBorrador([])
      window.dispatchEvent(new CustomEvent('maki_db_reload', { detail: { source: 'senior_agent' } }))
      setTimeout(() => setNotifAprobacion(null), 4000)
    } catch (err: any) {
      alert(`No se pudo aprobar el lote completo. No se guardaron cambios: ${err?.message || String(err)}`)
    } finally {
      setAprobandoTodos(false)
    }
  }

  // GAP 2: Balance de Comprobación
  const handleGenerarBalance = async () => {
    if (!activeEmpresaId) return
    setLoadingBalance(true)
    try {
      const res = await calcularBalanceComprobacion(activeEmpresaId, anioBal, mesBal)
      setBalance(res)
    } catch (e) {
      console.error('Error calculando balance:', e)
    } finally {
      setLoadingBalance(false)
    }
  }

  const handleExportarBalance = async () => {
    if (!balance) return
    try {
      await exportarBalanceExcel(balance, empresaActiva?.nombre || 'Empresa')
    } catch (e) {
      console.error('Error exportando balance:', e)
    }
  }

  // GAP 4: ATS SRI Ecuador
  const handleExportarATS = async () => {
    if (!activeEmpresaId) return
    setLoadingATS(true)
    try {
      const ats = await generarATS(activeEmpresaId, anioATS, mesATS)
      await exportarATSExcel(ats)
    } catch (e) {
      console.error('Error exportando ATS:', e)
    } finally {
      setLoadingATS(false)
    }
  }

  // GAP 5: Cierre Contable
  const handleEjecutarCierre = async () => {
    if (!activeEmpresaId) return
    if (!window.confirm(`¿Confirmas realizar el cierre contable del periodo ${mesCierre}/${anioCierre}? Se calculará la utilidad/pérdida neta y se generará el asiento de cierre.`)) {
      return
    }
    setLoadingCierre(true)
    try {
      const res = await ejecutarCierreContable(activeEmpresaId, anioCierre, mesCierre)
      setResultadoCierre(res)
      await cargarAsientosBorrador()
      if (empresaActiva) await cargarFiscal(empresaActiva)
    } catch (e) {
      console.error('Error ejecutando cierre contable:', e)
    } finally {
      setLoadingCierre(false)
    }
  }

  // GAP A: Estados Financieros NIIF
  const handleGenerarEstados = async () => {
    if (!activeEmpresaId) return
    setLoadingEstados(true)
    try {
      const data = await generarEstadosFinancieros(String(activeEmpresaId), anioEF, mesEF)
      setEstadosFinancieros(data)
    } catch (e) {
      console.error('Error generando estados financieros:', e)
    } finally {
      setLoadingEstados(false)
    }
  }

  const handleExportarEstados = async () => {
    if (!estadosFinancieros) return
    try {
      await exportarEstadosFinancierosExcel(estadosFinancieros)
    } catch (e) {
      console.error('Error exportando estados financieros:', e)
    }
  }

  // Trilogía Senior: Formulario 104 SRI
  const handleAbrirForm104 = async () => {
    if (!activeEmpresaId) return
    setLoadingForm104(true)
    setShowForm104Modal(true)
    try {
      const data = await generarFormulario104(String(activeEmpresaId))
      setForm104Data(data)
    } catch (e) {
      console.error('Error generando Formulario 104:', e)
    } finally {
      setLoadingForm104(false)
    }
  }

  const handleCopiarForm104 = () => {
    if (!form104Data) return
    const txt = exportarCasillerosTexto(form104Data)
    navigator.clipboard.writeText(txt)
    setCopiado104(true)
    setTimeout(() => setCopiado104(false), 3000)
  }

  // Trilogía Senior: Dictamen Ejecutivo WhatsApp
  const handleAbrirBriefing = async () => {
    if (!activeEmpresaId) return
    setLoadingBriefing(true)
    setShowBriefingModal(true)
    try {
      const data = await compilarResumenEjecutivo(String(activeEmpresaId))
      setBriefingData(data)
    } catch (e) {
      console.error('Error compilando informe ejecutivo:', e)
    } finally {
      setLoadingBriefing(false)
    }
  }

  const handleCopiarBriefing = () => {
    if (!briefingData) return
    const txt = generarMensajeWhatsApp(briefingData)
    navigator.clipboard.writeText(txt)
    setCopiadoBriefing(true)
    setTimeout(() => setCopiadoBriefing(false), 3000)
  }

  const handleEnviarWhatsApp = () => {
    if (!briefingData) return
    const txt = generarMensajeWhatsApp(briefingData)
    abrirWhatsAppWeb(txt, whatsappPhone)
  }

  // Trilogía Senior: Consulta RUC Fantasma
  const handleConsultarRucFantasma = () => {
    if (!rucConsultaFantasma) return
    const res = verificarRucFantasma(rucConsultaFantasma)
    setResultadoConsultaFantasma({ checked: true, encontrado: res })
  }

  // Trilogía Senior: Formulario 103 SRI (Retenciones en la Fuente)
  const handleAbrirForm103 = async () => {
    if (!activeEmpresaId) return
    setLoadingForm103(true)
    setShowForm103Modal(true)
    try {
      const data = await generarFormulario103(String(activeEmpresaId))
      setForm103Data(data)
    } catch (e) {
      console.error('Error generando Formulario 103:', e)
    } finally {
      setLoadingForm103(false)
    }
  }

  const handleCopiarForm103 = () => {
    if (!form103Data) return
    const txt = formatearCasilleros103ParaPortapapeles(form103Data)
    navigator.clipboard.writeText(txt)
    setCopiado103(true)
    setTimeout(() => setCopiado103(false), 3000)
  }

  const handleExportarForm103 = async () => {
    if (!form103Data) return
    try {
      await exportarFormulario103Excel(form103Data)
    } catch (e) {
      console.error('Error exportando Formulario 103:', e)
    }
  }

  // Ingestor Masivo Consolidado SRI (.txt / .csv)
  const handleArchivosSRISeleccionados = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return

    setCargandoConsolidadoSRI(true)
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i]
        const res = await procesarConsolidadoSRI(file, String(empresaActiva?.id || '1'))
        setResultadoSRIConsolidado(res)
      }
      await cargarAsientosBorrador()
      if (empresaActiva) await cargarFiscal(empresaActiva)
    } catch (err: any) {
      alert(`Error procesando reporte consolidado SRI: ${err.message}`)
    } finally {
      setCargandoConsolidadoSRI(false)
      e.target.value = ''
    }
  }

  // Despacho Proactivo Webhook / WhatsApp
  const handleGuardarWebhook = () => {
    guardarConfiguracionDespacho(webhookConfig)
    setWebhookStatus({ tipo: 'ok', mensaje: 'Configuración guardada correctamente.' })
    setTimeout(() => setWebhookStatus(null), 3500)
  }

  const handleTestPingWebhook = async () => {
    if (!webhookConfig.webhookUrl) {
      setWebhookStatus({ tipo: 'err', mensaje: 'Ingresa una URL de webhook válida primero.' })
      return
    }
    setProbandoWebhook(true)
    setWebhookStatus(null)
    try {
      const res = await probarConexionWebhook(webhookConfig.webhookUrl, webhookConfig.bearerToken)
      if (res.ok) {
        setWebhookStatus({ tipo: 'ok', mensaje: `✅ Ping exitoso (HTTP ${res.status}): Endpoint en línea y respondiendo.` })
      } else {
        setWebhookStatus({ tipo: 'err', mensaje: `❌ Fallo de conexión: ${res.error || `HTTP ${res.status}`}` })
      }
    } catch (err: any) {
      setWebhookStatus({ tipo: 'err', mensaje: `❌ Error: ${err.message}` })
    } finally {
      setProbandoWebhook(false)
    }
  }

  const handleEjecutarDespachoDirecto = async () => {
    if (!activeEmpresaId) return
    setDespachandoBriefing(true)
    setWebhookStatus(null)
    try {
      const res = await despacharDictamenEjecutivo(String(activeEmpresaId))
      if (res.ok) {
        setWebhookStatus({ tipo: 'ok', mensaje: `🚀 ${res.mensaje}` })
        setWebhookConfig(obtenerConfiguracionDespacho())
      } else {
        setWebhookStatus({ tipo: 'err', mensaje: `❌ ${res.mensaje}` })
      }
    } catch (err: any) {
      setWebhookStatus({ tipo: 'err', mensaje: `❌ Error de despacho: ${err.message}` })
    } finally {
      setDespachandoBriefing(false)
    }
  }

  return (
    <div style={{
      display: 'flex', flexDirection: 'column', gap: 20,
      background: 'rgba(15,17,26,0.95)', border: '1px solid rgba(0,229,255,0.2)',
      borderRadius: 16, padding: 24, boxShadow: '0 20px 50px rgba(0,0,0,0.6)',
      maxHeight: '90vh', overflowY: 'auto'
    }}>
      {/* ─── HEADER DEL AGENTE SENIOR ─── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{
            width: 46, height: 46, borderRadius: 12,
            background: 'linear-gradient(135deg, rgba(0,229,255,0.2), rgba(138,43,226,0.3))',
            border: '1px solid rgba(0,229,255,0.4)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 0 15px rgba(0,229,255,0.3)'
          }}>
            <Sparkles size={24} color="#00e5ff" />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h2 style={{ fontSize: 18, fontWeight: 800, color: '#fff', margin: 0, letterSpacing: '-0.02em' }}>
                Agente Digital Contador
              </h2>
              <span style={{
                fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 99,
                background: 'rgba(34,197,94,0.15)', color: '#22c55e', border: '1px solid rgba(34,197,94,0.3)'
              }}>
                ● VIGILANCIA ACTIVA
              </span>

              <button
                onClick={() => {
                  const nuevo = !pilotoAuto
                  setPilotoAuto(nuevo)
                  setPilotoAutomatico(nuevo)
                }}
                style={{
                  background: pilotoAuto ? 'linear-gradient(135deg, rgba(0,229,255,0.2), rgba(34,197,94,0.25))' : 'rgba(245,158,11,0.15)',
                  border: pilotoAuto ? '1px solid rgba(0,229,255,0.5)' : '1px solid rgba(245,158,11,0.4)',
                  color: pilotoAuto ? '#00e5ff' : '#f59e0b',
                  padding: '4px 12px', borderRadius: 99, fontSize: 11, fontWeight: 800,
                  cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6,
                  boxShadow: pilotoAuto ? '0 0 12px rgba(0,229,255,0.25)' : 'none',
                  transition: 'all 0.2s'
                }}
                title={pilotoAuto ? "Piloto Automático activo: los comprobantes válidos se asientan sin esperar clic" : "Modo supervisado: los comprobantes quedan en borrador"}
              >
                <span>{pilotoAuto ? '⚡ PILOTO AUTOMÁTICO: ON' : '🛡️ MODO SUPERVISADO: OFF'}</span>
              </button>
            </div>
            <p style={{ fontSize: 12, color: '#9ca3af', margin: '4px 0 0' }}>
              Autonomía contable: procesa comprobantes, genera asientos en partida doble y audita impuestos en tiempo real.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {/* Selector de Empresa */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.1)', padding: '6px 12px', borderRadius: 8 }}>
            <Building2 size={14} color="#00aaff" />
            <select
              value={activeEmpresaId || ''}
              onChange={e => setActiveEmpresaId(Number(e.target.value))}
              style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: 12, fontWeight: 700, outline: 'none', cursor: 'pointer' }}
            >
              {empresas.map(e => <option key={e.id} value={e.id} style={{ background: '#1a1d2d' }}>{e.nombre}</option>)}
            </select>
          </div>

          {onClose && (
            <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#9ca3af', cursor: 'pointer', padding: 4 }}>
              <X size={20} />
            </button>
          )}
        </div>
      </div>

      {/* ─── KPIS EN TIEMPO REAL ─── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14 }}>
        <div style={{ background: 'rgba(26,29,45,0.7)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: '14px 16px' }}>
          <div style={{ fontSize: 11, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Buzón Procesado</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#00e5ff' }}>{logBuzon.length} facturas</div>
          <div style={{ fontSize: 11, color: '#22c55e', marginTop: 2 }}>✓ 100% exactitud XML</div>
        </div>

        <div style={{ background: 'rgba(26,29,45,0.7)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: '14px 16px' }}>
          <div style={{ fontSize: 11, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Asientos por Aprobar</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#f59e0b' }}>{asientosBorrador.length} borrador</div>
          <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>Partida doble balanceada</div>
        </div>

        <div style={{ background: 'rgba(26,29,45,0.7)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: '14px 16px' }}>
          <div style={{ fontSize: 11, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Posición de IVA</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: (preliquidacion?.posicionFinalIva.aPagar || 0) > 0 ? '#ff003c' : '#22c55e' }}>
            ${(preliquidacion?.posicionFinalIva.aPagar || preliquidacion?.posicionFinalIva.creditoTributarioAFavor || 0).toFixed(2)}
          </div>
          <div style={{ fontSize: 11, color: (preliquidacion?.posicionFinalIva.aPagar || 0) > 0 ? '#ff003c' : '#22c55e', marginTop: 2 }}>
            {(preliquidacion?.posicionFinalIva.aPagar || 0) > 0 ? 'A pagar al SRI' : 'Crédito tributario a favor'}
          </div>
        </div>

        <div style={{ background: 'rgba(26,29,45,0.7)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: '14px 16px' }}>
          <div style={{ fontSize: 11, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Semáforo de Riesgo</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 20, fontWeight: 800, color: preliquidacion?.semaforo === 'verde' ? '#22c55e' : preliquidacion?.semaforo === 'amarillo' ? '#f59e0b' : '#ff003c' }}>
            <ShieldCheck size={20} />
            {preliquidacion?.semaforo === 'verde' ? 'Protegido' : preliquidacion?.semaforo === 'amarillo' ? 'Precaución' : 'Atención Inmediata'}
          </div>
          <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>{preliquidacion?.diasRestantes ? `Vence en ${preliquidacion.diasRestantes} días` : 'Al día'}</div>
        </div>
      </div>

      {/* ─── NAVEGACIÓN JERÁRQUICA: 3 ÁREAS MAESTRAS + CONSULTOR IA ─── */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {/* Nivel 1: Selector de Área Maestra */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          background: 'rgba(15,17,26,0.85)', border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: 12, padding: '6px 8px', gap: 6, flexWrap: 'wrap'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {/* Área 1: Operaciones & Buzón */}
            <button
              onClick={() => { setMasterArea('operaciones'); setActiveTab('buzon') }}
              style={{
                display: 'flex', alignItems: 'center', gap: 8, padding: '8px 16px', borderRadius: 8,
                border: masterArea === 'operaciones' ? '1px solid rgba(0,229,255,0.4)' : '1px solid transparent',
                background: masterArea === 'operaciones' ? 'rgba(0,229,255,0.14)' : 'transparent',
                color: masterArea === 'operaciones' ? '#00e5ff' : '#9ca3af',
                fontSize: 13, fontWeight: masterArea === 'operaciones' ? 800 : 600, cursor: 'pointer',
                transition: 'all 0.15s'
              }}
            >
              <UploadCloud size={16} style={{ color: masterArea === 'operaciones' ? '#00e5ff' : '#6b7280' }} />
              <span>1. Operaciones & Buzón</span>
              {asientosBorrador.length > 0 && (
                <span style={{ background: '#f59e0b', color: '#000', fontSize: 10, fontWeight: 800, padding: '1px 6px', borderRadius: 99 }}>
                  {asientosBorrador.length}
                </span>
              )}
            </button>

            {/* Área 2: Escudo Fiscal SRI */}
            <button
              onClick={() => { setMasterArea('fiscal'); setActiveTab('fiscal') }}
              style={{
                display: 'flex', alignItems: 'center', gap: 8, padding: '8px 16px', borderRadius: 8,
                border: masterArea === 'fiscal' ? '1px solid rgba(34,197,94,0.4)' : '1px solid transparent',
                background: masterArea === 'fiscal' ? 'rgba(34,197,94,0.14)' : 'transparent',
                color: masterArea === 'fiscal' ? '#22c55e' : '#9ca3af',
                fontSize: 13, fontWeight: masterArea === 'fiscal' ? 800 : 600, cursor: 'pointer',
                transition: 'all 0.15s'
              }}
            >
              <ShieldCheck size={16} style={{ color: masterArea === 'fiscal' ? '#22c55e' : '#6b7280' }} />
              <span>2. Escudo Fiscal & SRI</span>
            </button>

            {/* Área 3: Cierres & Dictámenes */}
            <button
              onClick={() => {
                setMasterArea('cierres')
                setActiveTab('balance')
                if (!balance) handleGenerarBalance()
              }}
              style={{
                display: 'flex', alignItems: 'center', gap: 8, padding: '8px 16px', borderRadius: 8,
                border: masterArea === 'cierres' ? '1px solid rgba(138,43,226,0.4)' : '1px solid transparent',
                background: masterArea === 'cierres' ? 'rgba(138,43,226,0.14)' : 'transparent',
                color: masterArea === 'cierres' ? '#c084fc' : '#9ca3af',
                fontSize: 13, fontWeight: masterArea === 'cierres' ? 800 : 600, cursor: 'pointer',
                transition: 'all 0.15s'
              }}
            >
              <BarChart3 size={16} style={{ color: masterArea === 'cierres' ? '#c084fc' : '#6b7280' }} />
              <span>3. Cierres & Dictámenes</span>
            </button>

            {/* Área 4: Consultor Senior IA */}
            <button
              onClick={() => { setMasterArea('ia'); setActiveTab('ia') }}
              style={{
                display: 'flex', alignItems: 'center', gap: 8, padding: '8px 16px', borderRadius: 8,
                border: masterArea === 'ia' ? '1px solid rgba(0,229,255,0.4)' : '1px solid transparent',
                background: masterArea === 'ia' ? 'linear-gradient(90deg, rgba(0,229,255,0.16), rgba(138,43,226,0.22))' : 'transparent',
                color: masterArea === 'ia' ? '#00e5ff' : '#9ca3af',
                fontSize: 13, fontWeight: masterArea === 'ia' ? 800 : 600, cursor: 'pointer',
                transition: 'all 0.15s'
              }}
            >
              <Sparkles size={16} style={{ color: masterArea === 'ia' ? '#00e5ff' : '#a855f7' }} />
              <span>4. Consultor Senior IA</span>
            </button>
          </div>
        </div>

        {/* Nivel 2: Sub-Barra Contextual Limpia */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
          padding: '6px 12px', background: 'rgba(255,255,255,0.02)', borderRadius: 10,
          border: '1px solid rgba(255,255,255,0.04)'
        }}>
          {masterArea === 'operaciones' && (
            <>
              <button
                onClick={() => setActiveTab('buzon')}
                style={{
                  padding: '6px 14px', borderRadius: 6, fontSize: 12, fontWeight: activeTab === 'buzon' ? 700 : 500,
                  border: activeTab === 'buzon' ? '1px solid rgba(0,229,255,0.4)' : '1px solid rgba(255,255,255,0.08)',
                  background: activeTab === 'buzon' ? 'rgba(0,229,255,0.12)' : 'transparent',
                  color: activeTab === 'buzon' ? '#00e5ff' : '#9ca3af', cursor: 'pointer'
                }}
              >
                📥 Buzón & Vigía de Facturas
              </button>
              <button
                onClick={() => setActiveTab('asientos')}
                style={{
                  padding: '6px 14px', borderRadius: 6, fontSize: 12, fontWeight: activeTab === 'asientos' ? 700 : 500,
                  border: activeTab === 'asientos' ? '1px solid rgba(0,229,255,0.4)' : '1px solid rgba(255,255,255,0.08)',
                  background: activeTab === 'asientos' ? 'rgba(0,229,255,0.12)' : 'transparent',
                  color: activeTab === 'asientos' ? '#00e5ff' : '#9ca3af', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: 6
                }}
              >
                📑 Asientos en Partida Doble
                {asientosBorrador.length > 0 && (
                  <span style={{ background: '#f59e0b', color: '#000', fontSize: 10, fontWeight: 800, padding: '1px 5px', borderRadius: 99 }}>
                    {asientosBorrador.length}
                  </span>
                )}
              </button>
            </>
          )}

          {masterArea === 'fiscal' && (
            <>
              <button
                onClick={() => setActiveTab('fiscal')}
                style={{
                  padding: '6px 14px', borderRadius: 6, fontSize: 12, fontWeight: activeTab === 'fiscal' ? 700 : 500,
                  border: activeTab === 'fiscal' ? '1px solid rgba(34,197,94,0.4)' : '1px solid rgba(255,255,255,0.08)',
                  background: activeTab === 'fiscal' ? 'rgba(34,197,94,0.12)' : 'transparent',
                  color: activeTab === 'fiscal' ? '#22c55e' : '#9ca3af', cursor: 'pointer'
                }}
              >
                🛡️ Pre-Liquidación & Escudo SRI
              </button>
              <button
                onClick={handleAbrirForm104}
                disabled={loadingForm104}
                style={{
                  padding: '6px 14px', borderRadius: 6, fontSize: 12, fontWeight: 700,
                  border: '1px solid rgba(0,170,255,0.3)', background: 'rgba(0,170,255,0.1)',
                  color: '#00e5ff', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6
                }}
              >
                {loadingForm104 ? <Loader2 size={13} className="animate-spin" /> : <FileText size={13} />}
                Formulario 104 (IVA)
              </button>
              <button
                onClick={handleAbrirForm103}
                disabled={loadingForm103}
                style={{
                  padding: '6px 14px', borderRadius: 6, fontSize: 12, fontWeight: 700,
                  border: '1px solid rgba(245,158,11,0.3)', background: 'rgba(245,158,11,0.1)',
                  color: '#fbbf24', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6
                }}
              >
                {loadingForm103 ? <Loader2 size={13} className="animate-spin" /> : <FileSpreadsheet size={13} />}
                Formulario 103 (Retenciones)
              </button>
              <button
                onClick={() => setActiveTab('ats')}
                style={{
                  padding: '6px 14px', borderRadius: 6, fontSize: 12, fontWeight: activeTab === 'ats' ? 700 : 500,
                  border: activeTab === 'ats' ? '1px solid rgba(34,197,94,0.4)' : '1px solid rgba(255,255,255,0.08)',
                  background: activeTab === 'ats' ? 'rgba(34,197,94,0.12)' : 'transparent',
                  color: activeTab === 'ats' ? '#22c55e' : '#9ca3af', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: 6
                }}
              >
                <FileSpreadsheet size={13} /> ATS SRI (Anexo)
              </button>
            </>
          )}

          {masterArea === 'cierres' && (
            <>
              <button
                onClick={() => {
                  setActiveTab('balance')
                  if (!balance) handleGenerarBalance()
                }}
                style={{
                  padding: '6px 14px', borderRadius: 6, fontSize: 12, fontWeight: activeTab === 'balance' ? 700 : 500,
                  border: activeTab === 'balance' ? '1px solid rgba(138,43,226,0.4)' : '1px solid rgba(255,255,255,0.08)',
                  background: activeTab === 'balance' ? 'rgba(138,43,226,0.12)' : 'transparent',
                  color: activeTab === 'balance' ? '#c084fc' : '#9ca3af', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: 6
                }}
              >
                <BookOpen size={13} /> Balance Comprobación
              </button>
              <button
                onClick={() => {
                  setActiveTab('estados')
                  if (!estadosFinancieros) handleGenerarEstados()
                }}
                style={{
                  padding: '6px 14px', borderRadius: 6, fontSize: 12, fontWeight: activeTab === 'estados' ? 700 : 500,
                  border: activeTab === 'estados' ? '1px solid rgba(138,43,226,0.4)' : '1px solid rgba(255,255,255,0.08)',
                  background: activeTab === 'estados' ? 'rgba(138,43,226,0.12)' : 'transparent',
                  color: activeTab === 'estados' ? '#c084fc' : '#9ca3af', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: 6
                }}
              >
                <BarChart3 size={13} /> Estados Financieros NIIF
              </button>
              <button
                onClick={() => setActiveTab('cierre')}
                style={{
                  padding: '6px 14px', borderRadius: 6, fontSize: 12, fontWeight: activeTab === 'cierre' ? 700 : 500,
                  border: activeTab === 'cierre' ? '1px solid rgba(138,43,226,0.4)' : '1px solid rgba(255,255,255,0.08)',
                  background: activeTab === 'cierre' ? 'rgba(138,43,226,0.12)' : 'transparent',
                  color: activeTab === 'cierre' ? '#c084fc' : '#9ca3af', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: 6
                }}
              >
                <Lock size={13} /> Cierre Contable
              </button>
              <button
                onClick={handleAbrirBriefing}
                disabled={loadingBriefing}
                style={{
                  padding: '6px 14px', borderRadius: 6, fontSize: 12, fontWeight: 700,
                  border: '1px solid rgba(34,197,94,0.4)', background: 'rgba(34,197,94,0.12)',
                  color: '#4ade80', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6
                }}
              >
                {loadingBriefing ? <Loader2 size={13} className="animate-spin" /> : <MessageSquare size={13} />}
                📲 Dictamen WhatsApp
              </button>
              <button
                onClick={() => setShowWebhookModal(true)}
                style={{
                  padding: '6px 14px', borderRadius: 6, fontSize: 12, fontWeight: 700,
                  border: '1px solid rgba(168,85,247,0.4)', background: 'rgba(168,85,247,0.12)',
                  color: '#c084fc', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6
                }}
              >
                <Send size={13} /> 🚀 Webhook Bot
              </button>
            </>
          )}

          {masterArea === 'ia' && (
            <div style={{ fontSize: 12, color: '#9ca3af', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Sparkles size={13} color="#00e5ff" />
              <span>Copiloto de Razonamiento Senior CPA — Inyecta el contexto en vivo de tu empresa ({empresaActiva?.nombre || 'General'}).</span>
            </div>
          )}
        </div>
      </div>

      {/* ─── CONTENIDO DE PESTAÑAS ─── */}

      {/* PESTAÑA 1: BUZÓN FISCAL */}
      {activeTab === 'buzon' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Card del Vigía Autónomo de Carpeta Local (Zero-Touch Ingestion) */}
          <div style={{
            background: vigiaEstado.active ? 'rgba(34,197,94,0.06)' : 'rgba(26,29,45,0.7)',
            border: vigiaEstado.active ? '1px solid rgba(34,197,94,0.3)' : '1px solid rgba(255,255,255,0.08)',
            borderRadius: 14, padding: '16px 20px',
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            flexWrap: 'wrap', gap: 14
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 1, minWidth: 280 }}>
              <div style={{
                width: 42, height: 42, borderRadius: 10,
                background: vigiaEstado.active ? 'rgba(34,197,94,0.15)' : 'rgba(255,255,255,0.05)',
                border: vigiaEstado.active ? '1px solid rgba(34,197,94,0.4)' : '1px solid rgba(255,255,255,0.1)',
                display: 'flex', alignItems: 'center', justifyContent: 'center'
              }}>
                {vigiaEstado.active ? <FolderCheck size={22} color="#22c55e" /> : <FolderSearch size={22} color="#9ca3af" />}
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 800, color: vigiaEstado.active ? '#22c55e' : '#fff' }}>
                    {vigiaEstado.active ? '🟢 Vigía Local Activo (Ingesta Desatendida Zero-Touch)' : '📁 Vigía de Carpeta Local Desactivado'}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>
                  {vigiaEstado.active && vigiaEstado.folderPath ? (
                    <span>Vigilando: <strong style={{ color: '#00e5ff', fontFamily: 'monospace' }}>{vigiaEstado.folderPath}</strong> • Cualquier XML/PDF que guardes aquí se procesará y contabilizará al instante.</span>
                  ) : (
                    <span>Vincula una carpeta (ej: tu carpeta de Descargas o Facturas) para que el Agente absorba y asiente facturas en segundo plano sin arrastrar nada.</span>
                  )}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              {vigiaEstado.active ? (
                <>
                  <button
                    onClick={handleVincularCarpetaVigia}
                    disabled={loadingVigia}
                    style={{
                      background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.15)',
                      color: '#e0e0e0', fontSize: 11, fontWeight: 700, padding: '7px 14px', borderRadius: 8, cursor: 'pointer'
                    }}
                  >
                    Cambiar Carpeta
                  </button>
                  <button
                    onClick={handleDetenerVigia}
                    style={{
                      background: 'rgba(255,0,60,0.1)', border: '1px solid rgba(255,0,60,0.3)',
                      color: '#ff003c', fontSize: 11, fontWeight: 700, padding: '7px 14px', borderRadius: 8, cursor: 'pointer'
                    }}
                  >
                    Detener Vigía
                  </button>
                </>
              ) : (
                <button
                  onClick={handleVincularCarpetaVigia}
                  disabled={loadingVigia}
                  style={{
                    background: 'linear-gradient(135deg, #00e5ff, #0077ff)',
                    border: 'none', color: '#000', fontSize: 12, fontWeight: 800, padding: '8px 18px',
                    borderRadius: 8, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6,
                    boxShadow: '0 4px 14px rgba(0,229,255,0.25)'
                  }}
                >
                  <FolderSearch size={14} /> Vincular Carpeta Vigía
                </button>
              )}
            </div>
          </div>

          {/* Zona de Ingesta */}
          <div
            onClick={() => fileInputRef.current?.click()}
            style={{
              border: '2px dashed rgba(0,229,255,0.3)', borderRadius: 14,
              padding: '24px 20px', textAlign: 'center', cursor: 'pointer',
              background: 'rgba(0,229,255,0.03)', transition: 'background 0.2s'
            }}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,229,255,0.06)'}
            onMouseLeave={e => e.currentTarget.style.background = 'rgba(0,229,255,0.03)'}
          >
            <input
              type="file"
              ref={fileInputRef}
              multiple
              accept=".xml,.pdf,.jpg,.png"
              style={{ display: 'none' }}
              onChange={handleArchivosSeleccionados}
            />
            {isProcessingFiles ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '10px 0' }}>
                <Loader2 size={36} color="#00e5ff" className="animate-spin" />
                <div style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>
                  El Agente está procesando e ingresando los comprobantes...
                </div>
              </div>
            ) : (
              <>
                <UploadCloud size={36} color="#00e5ff" style={{ margin: '0 auto 10px' }} />
                <div style={{ fontSize: 15, fontWeight: 700, color: '#fff', marginBottom: 4 }}>
                  Arrastra aquí o haz clic para ingresar Facturas / Comprobantes (XML / PDF)
                </div>
                <p style={{ fontSize: 12, color: '#9ca3af', margin: 0 }}>
                  El Agente las procesará en segundo plano, extraerá los impuestos y preparará los asientos contables balanceados.
                </p>
              </>
            )}
          </div>

          {/* Card de Ingesta Masiva: Consolidado SRI en Línea (.txt / .csv) */}
          <div style={{
            background: 'linear-gradient(135deg, rgba(245,158,11,0.05), rgba(26,29,45,0.7))',
            border: '1px solid rgba(245,158,11,0.25)',
            borderRadius: 14, padding: '16px 20px',
            display: 'flex', flexDirection: 'column', gap: 14
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{
                  width: 38, height: 38, borderRadius: 10,
                  background: 'rgba(245,158,11,0.15)', border: '1px solid rgba(245,158,11,0.3)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center'
                }}>
                  <FileSpreadsheet size={20} color="#fbbf24" />
                </div>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 800, color: '#fbbf24', display: 'flex', alignItems: 'center', gap: 6 }}>
                    📥 Ingestor Masivo Consolidado SRI en Línea (.txt / .csv)
                    <span style={{ fontSize: 10, background: 'rgba(245,158,11,0.2)', padding: '2px 6px', borderRadius: 4, color: '#f59e0b', fontWeight: 700 }}>OFICIAL</span>
                  </div>
                  <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>
                    Carga el archivo mensual de comprobantes emitidos o recibidos descargado de <strong style={{ color: '#fff' }}>servicios.sri.gob.ec</strong>.
                  </div>
                </div>
              </div>

              <input
                type="file"
                ref={fileInputSRIRef}
                accept=".txt,.csv"
                style={{ display: 'none' }}
                onChange={handleArchivosSRISeleccionados}
              />

              <button
                onClick={() => fileInputSRIRef.current?.click()}
                disabled={cargandoConsolidadoSRI}
                style={{
                  background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                  border: 'none', color: '#000', fontSize: 12, fontWeight: 800,
                  padding: '8px 18px', borderRadius: 8, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: 6,
                  boxShadow: '0 4px 14px rgba(245,158,11,0.25)'
                }}
              >
                {cargandoConsolidadoSRI ? <Loader2 size={14} className="animate-spin" /> : <UploadCloud size={14} />}
                {cargandoConsolidadoSRI ? 'Procesando Consolidado...' : 'Importar Reporte SRI'}
              </button>
            </div>

            {/* Resultado de la Ingesta Masiva SRI si existe */}
            {resultadoSRIConsolidado && (
              <div style={{
                background: 'rgba(15,17,26,0.8)', border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 10, padding: 14, display: 'flex', flexDirection: 'column', gap: 10
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#22c55e', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <CheckCircle2 size={14} /> Reporte procesado: <span style={{ color: '#fff', fontFamily: 'monospace' }}>{resultadoSRIConsolidado.nombreArchivo}</span>
                  </div>
                  <button
                    onClick={() => setResultadoSRIConsolidado(null)}
                    style={{ background: 'transparent', border: 'none', color: '#6b7280', fontSize: 11, cursor: 'pointer' }}
                  >
                    ✕ Cerrar resumen
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8 }}>
                  <div style={{ background: 'rgba(26,29,45,0.7)', borderRadius: 8, padding: '8px 10px' }}>
                    <div style={{ fontSize: 10, color: '#9ca3af' }}>Total Leídos</div>
                    <div style={{ fontSize: 15, fontWeight: 800, color: '#fff' }}>{resultadoSRIConsolidado.totalComprobantes}</div>
                  </div>
                  <div style={{ background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: 8, padding: '8px 10px' }}>
                    <div style={{ fontSize: 10, color: '#22c55e' }}>Nuevos Asentados</div>
                    <div style={{ fontSize: 15, fontWeight: 800, color: '#22c55e' }}>{resultadoSRIConsolidado.nuevosAsentados}</div>
                  </div>
                  <div style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: 8, padding: '8px 10px' }}>
                    <div style={{ fontSize: 10, color: '#f59e0b' }}>Omitidos (Duplicados)</div>
                    <div style={{ fontSize: 15, fontWeight: 800, color: '#f59e0b' }}>{resultadoSRIConsolidado.omitidosDuplicados}</div>
                  </div>
                  <div style={{ background: resultadoSRIConsolidado.fantasmasDetectados > 0 ? 'rgba(255,0,60,0.12)' : 'rgba(26,29,45,0.7)', border: resultadoSRIConsolidado.fantasmasDetectados > 0 ? '1px solid rgba(255,0,60,0.3)' : '1px solid rgba(255,255,255,0.05)', borderRadius: 8, padding: '8px 10px' }}>
                    <div style={{ fontSize: 10, color: resultadoSRIConsolidado.fantasmasDetectados > 0 ? '#ff003c' : '#9ca3af' }}>🛑 Fantasmas SRI</div>
                    <div style={{ fontSize: 15, fontWeight: 800, color: resultadoSRIConsolidado.fantasmasDetectados > 0 ? '#ff003c' : '#9ca3af' }}>{resultadoSRIConsolidado.fantasmasDetectados}</div>
                  </div>
                  <div style={{ background: 'rgba(0,229,255,0.08)', border: '1px solid rgba(0,229,255,0.2)', borderRadius: 8, padding: '8px 10px' }}>
                    <div style={{ fontSize: 10, color: '#00e5ff' }}>Monto Procesado</div>
                    <div style={{ fontSize: 15, fontWeight: 800, color: '#00e5ff' }}>${resultadoSRIConsolidado.montoTotalProcesado.toFixed(2)}</div>
                  </div>
                </div>

                {resultadoSRIConsolidado.advertencias.length > 0 && (
                  <div style={{ background: 'rgba(255,0,60,0.06)', border: '1px solid rgba(255,0,60,0.25)', borderRadius: 6, padding: '8px 12px' }}>
                    {resultadoSRIConsolidado.advertencias.map((adv, idx) => (
                      <div key={idx} style={{ fontSize: 11, color: '#ff6b6b' }}>• {adv}</div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bitácora en Tiempo Real */}
          <div style={{ background: 'rgba(26,29,45,0.6)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: 12, padding: 16 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 12 }}>
              Bitácora de Procesamiento del Agente
            </div>

            {logBuzon.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '30px 0', color: '#6b7280', fontSize: 13 }}>
                Aún no hay comprobantes ingresados. Arrastra archivos XML o PDF arriba para ver al Agente trabajar.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 260, overflowY: 'auto' }}>
                {logBuzon.map((item, idx) => (
                  <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(15,17,26,0.6)', padding: '10px 14px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.04)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontSize: 14 }}>{item.ok ? '✅' : '❌'}</span>
                      <div>
                        <div style={{ color: '#fff', fontSize: 13, fontWeight: 700 }}>
                          {item.numeroComprobante || item.archivo}
                        </div>
                        <div style={{ color: '#9ca3af', fontSize: 11 }}>
                          {item.empresaNombre} • {item.tipoDoc || 'FACTURA'} • {item.fechaProceso}
                        </div>
                      </div>
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      {item.total ? (
                        <div style={{ color: '#00e5ff', fontWeight: 800, fontSize: 14 }}>${item.total.toFixed(2)}</div>
                      ) : (
                        <div style={{ color: '#ff003c', fontSize: 12 }}>{item.error}</div>
                      )}
                      {item.asientoResultado?.ok && (
                        <div style={{
                          color: item.asientoEstado === 'asentado' ? '#22c55e' : '#f59e0b',
                          fontSize: 11, fontWeight: 700, marginTop: 2,
                          display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4
                        }}>
                          {item.asientoEstado === 'asentado' ? '⚡ Asentado en Diario' : '⏳ En Borrador'}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PESTAÑA 2: ASIENTOS CONTABLES GENERADOS */}
      {activeTab === 'asientos' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>Asientos Contables en Borrador ({asientosBorrador.length})</div>
              <div style={{ fontSize: 12, color: '#9ca3af' }}>Generados automáticamente con estricta partida doble (Debe = Haber exacto).</div>
            </div>

            {asientosBorrador.length > 0 && (
              <button
                onClick={handleAprobarTodos}
                disabled={aprobandoTodos}
                style={{
                  background: 'linear-gradient(90deg, #22c55e, #16a34a)', color: '#fff',
                  border: 'none', padding: '10px 18px', borderRadius: 8, fontWeight: 800,
                  fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8,
                  boxShadow: '0 4px 14px rgba(34,197,94,0.3)'
                }}
              >
                {aprobandoTodos ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
                ⚡ Aprobar Todos los Asientos
              </button>
            )}
          </div>

          {notifAprobacion && (
            <div style={{ background: 'rgba(34,197,94,0.15)', border: '1px solid #22c55e', borderRadius: 8, padding: '10px 14px', color: '#22c55e', fontWeight: 700, fontSize: 13 }}>
              {notifAprobacion}
            </div>
          )}

          {asientosBorrador.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px 0', background: 'rgba(26,29,45,0.4)', borderRadius: 12 }}>
              <CheckCircle2 size={36} color="#22c55e" style={{ margin: '0 auto 10px' }} />
              <div style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>¡Todos los asientos están al día!</div>
              <p style={{ color: '#9ca3af', fontSize: 12, margin: '4px 0 0' }}>No hay asientos en borrador pendientes de aprobación.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: 380, overflowY: 'auto' }}>
              {asientosBorrador.map((asiento, idx) => (
                <div key={asiento.id || idx} style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 10, padding: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: 8, marginBottom: 8 }}>
                    <div style={{ fontWeight: 700, fontSize: 13, color: '#00e5ff' }}>{asiento.descripcion}</div>
                    <div style={{ fontSize: 11, color: '#9ca3af' }}>{asiento.fecha}</div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                    {asiento.lineas.map((l, lIdx) => (
                      <div key={lIdx} style={{ display: 'flex', justifyContent: 'space-between', color: '#e0e0e0' }}>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <span style={{ color: '#9ca3af', fontFamily: 'monospace' }}>{l.cuentaCodigo}</span>
                          <span>{l.cuentaNombre}</span>
                        </div>
                        <div style={{ display: 'flex', gap: 16 }}>
                          <span style={{ color: l.debe > 0 ? '#22c55e' : '#6b7280', width: 70, textAlign: 'right' }}>
                            {l.debe > 0 ? `$${l.debe.toFixed(2)}` : '—'}
                          </span>
                          <span style={{ color: l.haber > 0 ? '#00aaff' : '#6b7280', width: 70, textAlign: 'right' }}>
                            {l.haber > 0 ? `$${l.haber.toFixed(2)}` : '—'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 16, marginTop: 8, paddingTop: 6, borderTop: '1px dashed rgba(255,255,255,0.05)', fontSize: 12, fontWeight: 700 }}>
                    <span style={{ color: '#9ca3af' }}>Total:</span>
                    <span style={{ color: '#22c55e' }}>${asiento.total.toFixed(2)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PESTAÑA 3: PRE-LIQUIDACIÓN & ESCUDO FISCAL */}
      {activeTab === 'fiscal' && preliquidacion && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(26,29,45,0.6)', padding: '12px 18px', borderRadius: 10 }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#fff' }}>Período: {preliquidacion.periodo}</div>
              <div style={{ fontSize: 12, color: '#9ca3af' }}>Fecha de vencimiento oficial SRI: <strong style={{ color: '#f59e0b' }}>{preliquidacion.fechaVencimientoSRI}</strong> ({preliquidacion.diasRestantes} días)</div>
            </div>
            <button onClick={() => cargarFiscal(empresaActiva)} disabled={loadingFiscal} style={{ background: 'transparent', border: '1px solid rgba(255,255,255,0.1)', color: '#00e5ff', padding: '6px 12px', borderRadius: 6, cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
              <RefreshCw size={12} className={loadingFiscal ? 'animate-spin' : ''} /> {loadingFiscal ? 'Calculando...' : 'Recalcular'}
            </button>
          </div>

          {/* Cuadro Resumen IVA Formulario 104 */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 10, padding: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#22c55e', textTransform: 'uppercase', marginBottom: 8 }}>Ventas y Débito Fiscal</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                <span style={{ color: '#9ca3af' }}>Base Imponible:</span>
                <span style={{ color: '#fff', fontWeight: 700 }}>${preliquidacion.ventas.baseImponible.toFixed(2)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span style={{ color: '#9ca3af' }}>IVA Cobrado (15%):</span>
                <span style={{ color: '#22c55e', fontWeight: 800 }}>${preliquidacion.ventas.ivaGenerado.toFixed(2)}</span>
              </div>
            </div>

            <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 10, padding: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#00aaff', textTransform: 'uppercase', marginBottom: 8 }}>Compras y Crédito Tributario</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                <span style={{ color: '#9ca3af' }}>Base Imponible:</span>
                <span style={{ color: '#fff', fontWeight: 700 }}>${preliquidacion.compras.baseImponible.toFixed(2)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span style={{ color: '#9ca3af' }}>Crédito IVA (15%):</span>
                <span style={{ color: '#00aaff', fontWeight: 800 }}>${preliquidacion.compras.ivaCreditoTributario.toFixed(2)}</span>
              </div>
            </div>
          </div>

          {/* Alertas del Escudo Anti-Sanciones */}
          {preliquidacion.alertasRiesgo.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#ff003c', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Alertas de Riesgo Detectadas por el Agente
              </div>
              {preliquidacion.alertasRiesgo.map((a, i) => (
                <div key={i} style={{ background: 'rgba(255,0,60,0.06)', border: '1px solid rgba(255,0,60,0.3)', borderRadius: 8, padding: '10px 14px' }}>
                  <div style={{ fontWeight: 800, fontSize: 13, color: '#ff003c', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <AlertTriangle size={15} /> {a.titulo}
                  </div>
                  <div style={{ fontSize: 12, color: '#e0e0e0', margin: '4px 0' }}>{a.descripcion}</div>
                  <div style={{ fontSize: 11, color: '#00e5ff', fontWeight: 600 }}>💡 Acción sugerida: {a.accionRecomendada}</div>
                </div>
              ))}
            </div>
          )}

          {/* Recomendaciones de Contador Senior */}
          <div style={{ background: 'rgba(0,229,255,0.05)', border: '1px solid rgba(0,229,255,0.2)', borderRadius: 10, padding: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#00e5ff', textTransform: 'uppercase', marginBottom: 6 }}>
              💡 Dictamen del Contador Senior CPA:
            </div>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: '#e0e0e0', lineHeight: 1.6 }}>
              {preliquidacion.recomendacionesSenior.map((rec, i) => (
                <li key={i}>{rec}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* ─── PESTAÑA 4: BALANCE DE COMPROBACIÓN ─── */}
      {activeTab === 'balance' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Controles de Período y Acciones */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(26,29,45,0.7)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: '14px 18px', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 13, color: '#9ca3af', fontWeight: 600 }}>Período Fiscal:</span>
              <select
                value={mesBal}
                onChange={e => setMesBal(Number(e.target.value))}
                style={{ background: '#0f111a', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', padding: '6px 12px', borderRadius: 8, fontSize: 13, outline: 'none' }}
              >
                {['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'].map((m, i) => (
                  <option key={i+1} value={i+1}>{m}</option>
                ))}
              </select>
              <select
                value={anioBal}
                onChange={e => setAnioBal(Number(e.target.value))}
                style={{ background: '#0f111a', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', padding: '6px 12px', borderRadius: 8, fontSize: 13, outline: 'none' }}
              >
                {[2024, 2025, 2026, 2027].map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={handleGenerarBalance}
                disabled={loadingBalance}
                style={{
                  background: 'linear-gradient(135deg, #00e5ff, #0077ff)',
                  border: 'none', color: '#000', fontWeight: 800, fontSize: 12,
                  padding: '8px 18px', borderRadius: 8, cursor: loadingBalance ? 'wait' : 'pointer',
                  display: 'flex', alignItems: 'center', gap: 6
                }}
              >
                {loadingBalance ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={15} />}
                {loadingBalance ? 'Calculando...' : 'Calcular Balance'}
              </button>

              <button
                onClick={handleExportarBalance}
                disabled={!balance || balance.lineas.length === 0}
                style={{
                  background: (!balance || balance.lineas.length === 0) ? 'rgba(255,255,255,0.05)' : 'rgba(34,197,94,0.15)',
                  border: (!balance || balance.lineas.length === 0) ? '1px solid rgba(255,255,255,0.1)' : '1px solid rgba(34,197,94,0.4)',
                  color: (!balance || balance.lineas.length === 0) ? '#666' : '#22c55e',
                  fontWeight: 700, fontSize: 12, padding: '8px 16px', borderRadius: 8,
                  cursor: (!balance || balance.lineas.length === 0) ? 'not-allowed' : 'pointer',
                  display: 'flex', alignItems: 'center', gap: 6
                }}
              >
                <Download size={15} /> Exportar Excel
              </button>
            </div>
          </div>

          {/* Resultado del Balance */}
          {balance ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Badge de Balance Cuadrado */}
              <div style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                background: balance.cuadra ? 'rgba(34,197,94,0.08)' : 'rgba(255,0,60,0.08)',
                border: balance.cuadra ? '1px solid rgba(34,197,94,0.3)' : '1px solid rgba(255,0,60,0.3)',
                borderRadius: 10, padding: '12px 18px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {balance.cuadra ? <CheckCircle2 size={18} color="#22c55e" /> : <AlertTriangle size={18} color="#ff003c" />}
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: balance.cuadra ? '#22c55e' : '#ff003c' }}>
                      {balance.cuadra ? 'Balance de Comprobación Cuadrado (Partida Doble 100% Exacta)' : 'Descuadre en Balance'}
                    </div>
                    <div style={{ fontSize: 11, color: '#9ca3af' }}>
                      Período: {balance.periodo} • {balance.lineas.length} cuentas con movimientos
                    </div>
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 11, color: '#9ca3af' }}>Utilidad/Pérdida del Período</div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: balance.utilidadPerdida >= 0 ? '#22c55e' : '#ff003c' }}>
                    ${balance.utilidadPerdida.toFixed(2)}
                  </div>
                </div>
              </div>

              {/* Tabla de Cuentas */}
              <div style={{ overflowX: 'auto', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, textAlign: 'left' }}>
                  <thead>
                    <tr style={{ background: 'rgba(255,255,255,0.04)', borderBottom: '1px solid rgba(255,255,255,0.08)', color: '#9ca3af' }}>
                      <th style={{ padding: '10px 14px' }}>Código</th>
                      <th style={{ padding: '10px 14px' }}>Cuenta</th>
                      <th style={{ padding: '10px 14px' }}>Tipo</th>
                      <th style={{ padding: '10px 14px', textAlign: 'right' }}>Débitos (Debe)</th>
                      <th style={{ padding: '10px 14px', textAlign: 'right' }}>Créditos (Haber)</th>
                      <th style={{ padding: '10px 14px', textAlign: 'right' }}>Saldo Deudor</th>
                      <th style={{ padding: '10px 14px', textAlign: 'right' }}>Saldo Acreedor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {balance.lineas.map((l, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.03)', background: i % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.01)' }}>
                        <td style={{ padding: '8px 14px', fontFamily: 'monospace', color: '#00e5ff', fontWeight: 600 }}>{l.codigo}</td>
                        <td style={{ padding: '8px 14px', color: '#fff', fontWeight: 500 }}>{l.nombre}</td>
                        <td style={{ padding: '8px 14px', color: '#9ca3af', textTransform: 'capitalize' }}>{l.tipo}</td>
                        <td style={{ padding: '8px 14px', textAlign: 'right', color: '#e0e0e0', fontVariantNumeric: 'tabular-nums' }}>${l.movimientoDebe.toFixed(2)}</td>
                        <td style={{ padding: '8px 14px', textAlign: 'right', color: '#e0e0e0', fontVariantNumeric: 'tabular-nums' }}>${l.movimientoHaber.toFixed(2)}</td>
                        <td style={{ padding: '8px 14px', textAlign: 'right', color: l.saldoDeudorFinal > 0 ? '#22c55e' : '#666', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                          ${l.saldoDeudorFinal.toFixed(2)}
                        </td>
                        <td style={{ padding: '8px 14px', textAlign: 'right', color: l.saldoAcreedor2 > 0 ? '#00aaff' : '#666', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                          ${l.saldoAcreedor2.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                    {/* Fila de Totales */}
                    <tr style={{ background: 'rgba(0,229,255,0.06)', borderTop: '2px solid rgba(0,229,255,0.3)', fontWeight: 800 }}>
                      <td colSpan={3} style={{ padding: '12px 14px', color: '#00e5ff', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        SUMAS Y SALDOS TOTALES
                      </td>
                      <td style={{ padding: '12px 14px', textAlign: 'right', color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
                        ${balance.totalDebitos.toFixed(2)}
                      </td>
                      <td style={{ padding: '12px 14px', textAlign: 'right', color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
                        ${balance.totalHaberes.toFixed(2)}
                      </td>
                      <td colSpan={2} style={{ padding: '12px 14px', textAlign: 'right', color: balance.cuadra ? '#22c55e' : '#ff003c' }}>
                        {balance.cuadra ? '✓ CUADRADO EXACTO' : '⚠ DIFERENCIA DETECTADA'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '40px 20px', background: 'rgba(26,29,45,0.4)', borderRadius: 12, border: '1px dashed rgba(255,255,255,0.1)' }}>
              <BookOpen size={40} color="#00e5ff" style={{ margin: '0 auto 12px', opacity: 0.6 }} />
              <div style={{ fontSize: 14, fontWeight: 700, color: '#fff', marginBottom: 4 }}>
                Balance de Comprobación no generado aún para este período
              </div>
              <div style={{ fontSize: 12, color: '#9ca3af', maxWidth: 450, margin: '0 auto' }}>
                Selecciona el mes y año deseados y haz clic en &quot;Calcular Balance&quot; para que el motor audite los débitos y créditos en tiempo real.
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── PESTAÑA 5: ATS SRI ECUADOR ─── */}
      {activeTab === 'ats' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Banner Explicativo */}
          <div style={{ background: 'rgba(0,119,255,0.06)', border: '1px solid rgba(0,119,255,0.25)', borderRadius: 12, padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 14 }}>
            <FileSpreadsheet size={32} color="#0077ff" />
            <div>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#fff' }}>
                Anexo Transaccional Simplificado (ATS) — Servicio de Rentas Internas (SRI)
              </div>
              <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 3 }}>
                El Agente compila automáticamente todas las compras, ventas, retenciones en la fuente (IR) y retenciones de IVA a partir de los comprobantes electrónicos autorizados y asientos asentados en la base de datos local.
              </div>
            </div>
          </div>

          {/* Generador de ATS */}
          <div style={{ background: 'rgba(26,29,45,0.7)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ fontSize: 13, color: '#9ca3af', fontWeight: 600 }}>Período a Declarar:</span>
              <select
                value={mesATS}
                onChange={e => setMesATS(Number(e.target.value))}
                style={{ background: '#0f111a', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', padding: '8px 14px', borderRadius: 8, fontSize: 13, outline: 'none' }}
              >
                {['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'].map((m, i) => (
                  <option key={i+1} value={i+1}>{m}</option>
                ))}
              </select>
              <select
                value={anioATS}
                onChange={e => setAnioATS(Number(e.target.value))}
                style={{ background: '#0f111a', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', padding: '8px 14px', borderRadius: 8, fontSize: 13, outline: 'none' }}
              >
                {[2024, 2025, 2026, 2027].map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>

            <button
              onClick={handleExportarATS}
              disabled={loadingATS}
              style={{
                background: 'linear-gradient(135deg, #0077ff, #8a2be2)',
                border: 'none', color: '#fff', fontWeight: 800, fontSize: 13,
                padding: '10px 22px', borderRadius: 10, cursor: loadingATS ? 'wait' : 'pointer',
                display: 'flex', alignItems: 'center', gap: 8, boxShadow: '0 4px 15px rgba(0,119,255,0.3)'
              }}
            >
              {loadingATS ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
              {loadingATS ? 'Generando ATS...' : 'Generar y Descargar ATS Excel'}
            </button>
          </div>

          {/* Cards de Estructura ATS Oficial */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
            <div style={{ background: 'rgba(26,29,45,0.6)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 10, padding: 16 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#00e5ff', textTransform: 'uppercase', marginBottom: 6 }}>1. Módulo Compras</div>
              <div style={{ fontSize: 12, color: '#9ca3af', lineHeight: 1.5 }}>
                Sustento tributario SRI (01, 02), RUC proveedores, bases imponibles (0% y 15%), IVA generado y retenciones aplicadas.
              </div>
            </div>

            <div style={{ background: 'rgba(26,29,45,0.6)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 10, padding: 16 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#22c55e', textTransform: 'uppercase', marginBottom: 6 }}>2. Módulo Ventas</div>
              <div style={{ fontSize: 12, color: '#9ca3af', lineHeight: 1.5 }}>
                Facturación electrónica autorizada, identificación de clientes (RUC, Cédula, Consumidor Final), desglose de bases y tarifas.
              </div>
            </div>

            <div style={{ background: 'rgba(26,29,45,0.6)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 10, padding: 16 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#f59e0b', textTransform: 'uppercase', marginBottom: 6 }}>3. Retenciones SRI</div>
              <div style={{ fontSize: 12, color: '#9ca3af', lineHeight: 1.5 }}>
                Códigos de retención de Impuesto a la Renta (1.75%, 2.75%, 8%, 10%) y retenciones de IVA (30%, 70%, 100%).
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── PESTAÑA 6: CIERRE CONTABLE ─── */}
      {activeTab === 'cierre' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Header de Cierre */}
          <div style={{ background: 'rgba(26,29,45,0.7)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Lock size={20} color="#f59e0b" />
                <h3 style={{ fontSize: 15, fontWeight: 800, color: '#fff', margin: 0 }}>
                  Cierre de Período Contable y Determinación de Resultados
                </h3>
              </div>
              <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 4 }}>
                Calcula la utilidad o pérdida neta, determina la provisión para el 15% de trabajadores y 25% de Impuesto a la Renta, y genera el asiento de cierre en el Libro Diario.
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{
                padding: '6px 12px', borderRadius: 8, fontSize: 12, fontWeight: 700,
                background: periodoCerrado ? 'rgba(255,0,60,0.15)' : 'rgba(34,197,94,0.15)',
                color: periodoCerrado ? '#ff003c' : '#22c55e',
                border: periodoCerrado ? '1px solid rgba(255,0,60,0.3)' : '1px solid rgba(34,197,94,0.3)'
              }}>
                {periodoCerrado ? '🔒 Período Cerrado y Bloqueado' : '🔓 Período Abierto'}
              </div>
            </div>
          </div>

          {/* Formulario de Ejecución */}
          <div style={{ background: 'rgba(26,29,45,0.5)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ fontSize: 13, color: '#9ca3af', fontWeight: 600 }}>Período a Cerrar:</span>
              <select
                value={mesCierre}
                onChange={e => setMesCierre(Number(e.target.value))}
                style={{ background: '#0f111a', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', padding: '8px 14px', borderRadius: 8, fontSize: 13, outline: 'none' }}
              >
                {['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'].map((m, i) => (
                  <option key={i+1} value={i+1}>{m}</option>
                ))}
              </select>
              <select
                value={anioCierre}
                onChange={e => setAnioCierre(Number(e.target.value))}
                style={{ background: '#0f111a', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', padding: '8px 14px', borderRadius: 8, fontSize: 13, outline: 'none' }}
              >
                {[2024, 2025, 2026, 2027].map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>

            <button
              onClick={handleEjecutarCierre}
              disabled={loadingCierre || periodoCerrado}
              style={{
                background: periodoCerrado ? 'rgba(255,255,255,0.05)' : 'linear-gradient(135deg, #f59e0b, #ff003c)',
                border: 'none', color: periodoCerrado ? '#666' : '#fff', fontWeight: 800, fontSize: 13,
                padding: '10px 22px', borderRadius: 10, cursor: (loadingCierre || periodoCerrado) ? 'not-allowed' : 'pointer',
                display: 'flex', alignItems: 'center', gap: 8, boxShadow: periodoCerrado ? 'none' : '0 4px 15px rgba(245,158,11,0.3)'
              }}
            >
              {loadingCierre ? <Loader2 size={16} className="animate-spin" /> : <Lock size={16} />}
              {loadingCierre ? 'Ejecutando Cierre...' : periodoCerrado ? 'Período Ya Cerrado' : 'Ejecutar Cierre Contable'}
            </button>
          </div>

          {/* Resultado del Cierre */}
          {resultadoCierre && (
            <div style={{
              background: resultadoCierre.ok ? 'rgba(34,197,94,0.05)' : 'rgba(255,0,60,0.05)',
              border: resultadoCierre.ok ? '1px solid rgba(34,197,94,0.3)' : '1px solid rgba(255,0,60,0.3)',
              borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 16
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {resultadoCierre.ok ? <CheckCircle2 size={20} color="#22c55e" /> : <AlertTriangle size={20} color="#ff003c" />}
                  <span style={{ fontSize: 15, fontWeight: 800, color: resultadoCierre.ok ? '#22c55e' : '#ff003c' }}>
                    {resultadoCierre.mensaje}
                  </span>
                </div>
                {resultadoCierre.asientoCierreId && (
                  <span style={{ fontSize: 12, fontFamily: 'monospace', color: '#00e5ff', background: 'rgba(0,229,255,0.1)', padding: '4px 10px', borderRadius: 6 }}>
                    Asiento #{resultadoCierre.asientoCierreId.slice(0, 8)}
                  </span>
                )}
              </div>

              {/* Grid de Métricas de Cierre */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
                <div style={{ background: 'rgba(26,29,45,0.8)', padding: 12, borderRadius: 8 }}>
                  <div style={{ fontSize: 11, color: '#9ca3af' }}>Total Ingresos</div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: '#22c55e' }}>${resultadoCierre.totalIngresos.toFixed(2)}</div>
                </div>
                <div style={{ background: 'rgba(26,29,45,0.8)', padding: 12, borderRadius: 8 }}>
                  <div style={{ fontSize: 11, color: '#9ca3af' }}>Total Gastos</div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: '#f59e0b' }}>${resultadoCierre.totalGastos.toFixed(2)}</div>
                </div>
                <div style={{ background: 'rgba(26,29,45,0.8)', padding: 12, borderRadius: 8 }}>
                  <div style={{ fontSize: 11, color: '#9ca3af' }}>Total Costos</div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: '#00aaff' }}>${resultadoCierre.totalCostos.toFixed(2)}</div>
                </div>
                <div style={{ background: 'rgba(26,29,45,0.8)', padding: 12, borderRadius: 8 }}>
                  <div style={{ fontSize: 11, color: '#9ca3af' }}>Utilidad / Pérdida</div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: resultadoCierre.utilidadPerdida >= 0 ? '#22c55e' : '#ff003c' }}>
                    ${resultadoCierre.utilidadPerdida.toFixed(2)}
                  </div>
                </div>
              </div>

              {/* Advertencias si las hubo */}
              {resultadoCierre.advertencias.length > 0 && (
                <div style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: 8, padding: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#f59e0b', marginBottom: 4 }}>
                    Advertencias durante el Cierre:
                  </div>
                  <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12, color: '#e0e0e0' }}>
                    {resultadoCierre.advertencias.map((adv, i) => (
                      <li key={i}>{adv}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ─── PESTAÑA 7: ESTADOS FINANCIEROS NIIF ─── */}
      {activeTab === 'estados' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

          {/* Header con controles */}
          <div style={{ background: 'rgba(26,29,45,0.7)', border: '1px solid rgba(138,43,226,0.25)', borderRadius: 14, padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 42, height: 42, borderRadius: 10, background: 'rgba(138,43,226,0.15)', border: '1px solid rgba(138,43,226,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <BarChart3 size={22} color="#c084fc" />
              </div>
              <div>
                <div style={{ fontSize: 14, fontWeight: 800, color: '#fff' }}>Estados Financieros NIIF para Pymes</div>
                <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>Balance General • Estado de Resultados • Flujo de Efectivo — Generados automáticamente desde los libros contables</div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <select value={mesEF} onChange={e => setMesEF(Number(e.target.value))}
                style={{ background: '#0f111a', border: '1px solid rgba(138,43,226,0.3)', color: '#fff', padding: '7px 12px', borderRadius: 8, fontSize: 13, outline: 'none' }}>
                {['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'].map((m, i) => (
                  <option key={i+1} value={i+1}>{m}</option>
                ))}
              </select>
              <select value={anioEF} onChange={e => setAnioEF(Number(e.target.value))}
                style={{ background: '#0f111a', border: '1px solid rgba(138,43,226,0.3)', color: '#fff', padding: '7px 12px', borderRadius: 8, fontSize: 13, outline: 'none' }}>
                {[2024, 2025, 2026, 2027].map(y => <option key={y} value={y}>{y}</option>)}
              </select>
              <button onClick={handleGenerarEstados} disabled={loadingEstados}
                style={{ background: 'linear-gradient(135deg, #7c3aed, #4f46e5)', border: 'none', color: '#fff', fontWeight: 800, fontSize: 12, padding: '8px 18px', borderRadius: 8, cursor: loadingEstados ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', gap: 6, boxShadow: '0 4px 14px rgba(124,58,237,0.35)' }}>
                {loadingEstados ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
                {loadingEstados ? 'Calculando...' : 'Generar Estados'}
              </button>
              <button onClick={handleExportarEstados} disabled={!estadosFinancieros}
                style={{ background: estadosFinancieros ? 'rgba(34,197,94,0.15)' : 'rgba(255,255,255,0.05)', border: estadosFinancieros ? '1px solid rgba(34,197,94,0.4)' : '1px solid rgba(255,255,255,0.1)', color: estadosFinancieros ? '#22c55e' : '#666', fontWeight: 700, fontSize: 12, padding: '8px 14px', borderRadius: 8, cursor: estadosFinancieros ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Download size={15} /> Excel 3 Hojas
              </button>
            </div>
          </div>

          {loadingEstados ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '60px 20px', gap: 16 }}>
              <Loader2 size={40} color="#c084fc" className="animate-spin" />
              <div style={{ fontSize: 14, fontWeight: 700, color: '#fff' }}>Compilando Estados Financieros NIIF...</div>
              <div style={{ fontSize: 12, color: '#9ca3af' }}>Analizando asientos asentados y clasificando por tipo de cuenta</div>
            </div>
          ) : estadosFinancieros ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

              {/* ── 1. BALANCE GENERAL ── */}
              <div style={{ background: 'rgba(26,29,45,0.7)', border: '1px solid rgba(138,43,226,0.2)', borderRadius: 14, overflow: 'hidden' }}>
                <div style={{ background: 'rgba(138,43,226,0.12)', padding: '12px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(138,43,226,0.2)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <BarChart3 size={18} color="#c084fc" />
                    <span style={{ fontSize: 14, fontWeight: 800, color: '#fff' }}>Balance General — Situación Financiera</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: 12, color: '#9ca3af' }}>Período: {estadosFinancieros.balanceGeneral.periodo}</span>
                    <span style={{ padding: '3px 10px', borderRadius: 99, fontSize: 11, fontWeight: 700, background: estadosFinancieros.balanceGeneral.cuadra ? 'rgba(34,197,94,0.15)' : 'rgba(255,0,60,0.15)', color: estadosFinancieros.balanceGeneral.cuadra ? '#22c55e' : '#ff003c', border: estadosFinancieros.balanceGeneral.cuadra ? '1px solid rgba(34,197,94,0.4)' : '1px solid rgba(255,0,60,0.4)' }}>
                      {estadosFinancieros.balanceGeneral.cuadra ? '✓ CUADRADO' : '✗ DESCUADRE'}
                    </span>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0 }}>
                  {/* Columna Activos */}
                  <div style={{ padding: '14px 18px', borderRight: '1px solid rgba(255,255,255,0.06)' }}>
                    <div style={{ fontSize: 11, fontWeight: 800, color: '#22c55e', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 10 }}>ACTIVOS</div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#9ca3af', marginBottom: 6 }}>Activo Corriente</div>
                    {estadosFinancieros.balanceGeneral.activoCorriente.map(l => (
                      <div key={l.codigo} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#e0e0e0', paddingBottom: 3, paddingLeft: (l.nivel - 2) * 10 }}>
                        <span style={{ color: '#9ca3af' }}>{l.nombre}</span>
                        <span style={{ fontFamily: 'monospace', color: l.valor >= 0 ? '#e0e0e0' : '#ff6b6b' }}>{l.valor < 0 ? '(' : ''}{Math.abs(l.valor).toFixed(2)}{l.valor < 0 ? ')' : ''}</span>
                      </div>
                    ))}
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 800, color: '#22c55e', borderTop: '1px solid rgba(34,197,94,0.3)', paddingTop: 6, marginTop: 4, marginBottom: 12 }}>
                      <span>Total Activo Corriente</span><span style={{ fontFamily: 'monospace' }}>{estadosFinancieros.balanceGeneral.totalActivoCorriente.toFixed(2)}</span>
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#9ca3af', marginBottom: 6 }}>Activo No Corriente</div>
                    {estadosFinancieros.balanceGeneral.activoNoCorriente.map(l => (
                      <div key={l.codigo} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#e0e0e0', paddingBottom: 3, paddingLeft: (l.nivel - 2) * 10 }}>
                        <span style={{ color: '#9ca3af' }}>{l.nombre}</span>
                        <span style={{ fontFamily: 'monospace' }}>{l.valor.toFixed(2)}</span>
                      </div>
                    ))}
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 800, color: '#22c55e', borderTop: '1px solid rgba(34,197,94,0.3)', paddingTop: 6, marginTop: 4, marginBottom: 12 }}>
                      <span>Total Activo No Corriente</span><span style={{ fontFamily: 'monospace' }}>{estadosFinancieros.balanceGeneral.totalActivoNoCorriente.toFixed(2)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, fontWeight: 800, color: '#fff', background: 'rgba(34,197,94,0.1)', padding: '10px 12px', borderRadius: 8, border: '1px solid rgba(34,197,94,0.3)' }}>
                      <span>TOTAL ACTIVO</span><span style={{ fontFamily: 'monospace' }}>${estadosFinancieros.balanceGeneral.totalActivo.toFixed(2)}</span>
                    </div>
                  </div>
                  {/* Columna Pasivos + Patrimonio */}
                  <div style={{ padding: '14px 18px' }}>
                    <div style={{ fontSize: 11, fontWeight: 800, color: '#f59e0b', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 10 }}>PASIVOS Y PATRIMONIO</div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#9ca3af', marginBottom: 6 }}>Pasivo Corriente</div>
                    {estadosFinancieros.balanceGeneral.pasivoCorriente.map(l => (
                      <div key={l.codigo} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#e0e0e0', paddingBottom: 3, paddingLeft: (l.nivel - 2) * 10 }}>
                        <span style={{ color: '#9ca3af' }}>{l.nombre}</span>
                        <span style={{ fontFamily: 'monospace' }}>{l.valor.toFixed(2)}</span>
                      </div>
                    ))}
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 800, color: '#f59e0b', borderTop: '1px solid rgba(245,158,11,0.3)', paddingTop: 6, marginTop: 4, marginBottom: 12 }}>
                      <span>Total Pasivo Corriente</span><span style={{ fontFamily: 'monospace' }}>{estadosFinancieros.balanceGeneral.totalPasivoCorriente.toFixed(2)}</span>
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#9ca3af', marginBottom: 6 }}>Pasivo No Corriente</div>
                    {estadosFinancieros.balanceGeneral.pasivoNoCorriente.map(l => (
                      <div key={l.codigo} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#e0e0e0', paddingBottom: 3 }}>
                        <span style={{ color: '#9ca3af' }}>{l.nombre}</span>
                        <span style={{ fontFamily: 'monospace' }}>{l.valor.toFixed(2)}</span>
                      </div>
                    ))}
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 800, color: '#f59e0b', borderTop: '1px solid rgba(245,158,11,0.3)', paddingTop: 6, marginTop: 4, marginBottom: 12 }}>
                      <span>Total Pasivo No Corriente</span><span style={{ fontFamily: 'monospace' }}>{estadosFinancieros.balanceGeneral.totalPasivoNoCorriente.toFixed(2)}</span>
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#c084fc', marginBottom: 6 }}>Patrimonio</div>
                    {estadosFinancieros.balanceGeneral.patrimonio.map(l => (
                      <div key={l.codigo} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#e0e0e0', paddingBottom: 3, paddingLeft: (l.nivel - 1) * 8 }}>
                        <span style={{ color: '#9ca3af' }}>{l.nombre}</span>
                        <span style={{ fontFamily: 'monospace' }}>{l.valor.toFixed(2)}</span>
                      </div>
                    ))}
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 800, color: '#c084fc', borderTop: '1px solid rgba(192,132,252,0.3)', paddingTop: 6, marginTop: 4, marginBottom: 10 }}>
                      <span>Total Patrimonio</span><span style={{ fontFamily: 'monospace' }}>{estadosFinancieros.balanceGeneral.totalPatrimonio.toFixed(2)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, fontWeight: 800, color: '#fff', background: 'rgba(245,158,11,0.1)', padding: '10px 12px', borderRadius: 8, border: '1px solid rgba(245,158,11,0.3)' }}>
                      <span>TOTAL PASIVO + PATRIMONIO</span><span style={{ fontFamily: 'monospace' }}>${estadosFinancieros.balanceGeneral.totalPasivoMasPatrimonio.toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* ── 2. ESTADO DE RESULTADOS ── */}
              <div style={{ background: 'rgba(26,29,45,0.7)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: 14, overflow: 'hidden' }}>
                <div style={{ background: 'rgba(34,197,94,0.08)', padding: '12px 18px', borderBottom: '1px solid rgba(34,197,94,0.15)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <TrendingUp size={18} color="#22c55e" />
                    <span style={{ fontSize: 14, fontWeight: 800, color: '#fff' }}>Estado de Resultados Integral</span>
                  </div>
                  <div style={{ display: 'flex', gap: 12 }}>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: 10, color: '#9ca3af' }}>Margen Neto</div>
                      <div style={{ fontSize: 14, fontWeight: 800, color: estadosFinancieros.estadoResultados.margenNeto >= 0 ? '#22c55e' : '#ff003c' }}>{estadosFinancieros.estadoResultados.margenNeto.toFixed(1)}%</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: 10, color: '#9ca3af' }}>Utilidad Neta</div>
                      <div style={{ fontSize: 14, fontWeight: 800, color: estadosFinancieros.estadoResultados.utilidadNeta >= 0 ? '#22c55e' : '#ff003c' }}>${estadosFinancieros.estadoResultados.utilidadNeta.toFixed(2)}</div>
                    </div>
                  </div>
                </div>
                <div style={{ padding: '14px 20px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
                  <div>
                    {/* Ingresos */}
                    <div style={{ fontSize: 11, fontWeight: 800, color: '#22c55e', textTransform: 'uppercase', marginBottom: 8 }}>Ingresos Operacionales</div>
                    {estadosFinancieros.estadoResultados.ingresos.map(l => (
                      <div key={l.codigo} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#e0e0e0', paddingBottom: 3 }}>
                        <span style={{ color: '#9ca3af' }}>{l.nombre}</span><span style={{ fontFamily: 'monospace', color: '#22c55e' }}>{l.valor.toFixed(2)}</span>
                      </div>
                    ))}
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 13, color: '#22c55e', borderTop: '1px solid rgba(34,197,94,0.3)', paddingTop: 6, marginTop: 4, marginBottom: 10 }}>
                      <span>Total Ingresos</span><span style={{ fontFamily: 'monospace' }}>{estadosFinancieros.estadoResultados.totalIngresos.toFixed(2)}</span>
                    </div>
                    {/* Costos */}
                    <div style={{ fontSize: 11, fontWeight: 800, color: '#f59e0b', textTransform: 'uppercase', marginBottom: 8 }}>(-) Costo de Ventas</div>
                    {estadosFinancieros.estadoResultados.costos.map(l => (
                      <div key={l.codigo} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#e0e0e0', paddingBottom: 3 }}>
                        <span style={{ color: '#9ca3af' }}>{l.nombre}</span><span style={{ fontFamily: 'monospace' }}>{l.valor.toFixed(2)}</span>
                      </div>
                    ))}
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 13, color: '#f59e0b', borderTop: '1px solid rgba(245,158,11,0.3)', paddingTop: 6, marginTop: 4, marginBottom: 10 }}>
                      <span>Total Costos</span><span style={{ fontFamily: 'monospace' }}>{estadosFinancieros.estadoResultados.totalCostos.toFixed(2)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 13, color: '#fff', background: 'rgba(255,255,255,0.05)', padding: '8px 10px', borderRadius: 6 }}>
                      <span>UTILIDAD BRUTA ({estadosFinancieros.estadoResultados.margenBruto.toFixed(1)}%)</span>
                      <span style={{ fontFamily: 'monospace', color: estadosFinancieros.estadoResultados.utilidadBruta >= 0 ? '#22c55e' : '#ff003c' }}>${estadosFinancieros.estadoResultados.utilidadBruta.toFixed(2)}</span>
                    </div>
                  </div>
                  <div>
                    {/* Gastos */}
                    <div style={{ fontSize: 11, fontWeight: 800, color: '#ff6b6b', textTransform: 'uppercase', marginBottom: 8 }}>(-) Gastos Operacionales</div>
                    {estadosFinancieros.estadoResultados.gastosOperacionales.map(l => (
                      <div key={l.codigo} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#e0e0e0', paddingBottom: 3 }}>
                        <span style={{ color: '#9ca3af' }}>{l.nombre}</span><span style={{ fontFamily: 'monospace' }}>{l.valor.toFixed(2)}</span>
                      </div>
                    ))}
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 13, color: '#ff6b6b', borderTop: '1px solid rgba(255,107,107,0.3)', paddingTop: 6, marginTop: 4, marginBottom: 10 }}>
                      <span>Total Gastos</span><span style={{ fontFamily: 'monospace' }}>{estadosFinancieros.estadoResultados.totalGastos.toFixed(2)}</span>
                    </div>
                    {/* Provisiones */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 13, color: '#fff', background: 'rgba(255,255,255,0.06)', padding: '8px 10px', borderRadius: 6 }}>
                        <span>Utilidad Operativa ({estadosFinancieros.estadoResultados.margenOperativo.toFixed(1)}%)</span>
                        <span style={{ fontFamily: 'monospace', color: estadosFinancieros.estadoResultados.utilidadOperativa >= 0 ? '#22c55e' : '#ff003c' }}>${estadosFinancieros.estadoResultados.utilidadOperativa.toFixed(2)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#9ca3af', padding: '4px 10px' }}>
                        <span>(-) 15% Participación Trabajadores</span>
                        <span style={{ fontFamily: 'monospace', color: '#f59e0b' }}>${estadosFinancieros.estadoResultados.participacionTrabajadores.toFixed(2)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#9ca3af', padding: '4px 10px' }}>
                        <span>(-) 25% Impuesto a la Renta</span>
                        <span style={{ fontFamily: 'monospace', color: '#f59e0b' }}>${estadosFinancieros.estadoResultados.impuestoRenta.toFixed(2)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 15, color: '#fff', background: estadosFinancieros.estadoResultados.utilidadNeta >= 0 ? 'rgba(34,197,94,0.12)' : 'rgba(255,0,60,0.12)', padding: '10px 12px', borderRadius: 8, border: estadosFinancieros.estadoResultados.utilidadNeta >= 0 ? '1px solid rgba(34,197,94,0.4)' : '1px solid rgba(255,0,60,0.4)' }}>
                        <span>UTILIDAD NETA</span>
                        <span style={{ fontFamily: 'monospace', color: estadosFinancieros.estadoResultados.utilidadNeta >= 0 ? '#22c55e' : '#ff003c' }}>${estadosFinancieros.estadoResultados.utilidadNeta.toFixed(2)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* ── 3. FLUJO DE EFECTIVO ── */}
              <div style={{ background: 'rgba(26,29,45,0.7)', border: '1px solid rgba(0,170,255,0.2)', borderRadius: 14, overflow: 'hidden' }}>
                <div style={{ background: 'rgba(0,170,255,0.08)', padding: '12px 18px', borderBottom: '1px solid rgba(0,170,255,0.15)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Wallet size={18} color="#00aaff" />
                    <span style={{ fontSize: 14, fontWeight: 800, color: '#fff' }}>Estado de Flujo de Efectivo — Método Directo</span>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 10, color: '#9ca3af' }}>Saldo Final de Caja</div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: estadosFinancieros.flujoCaja.saldoFinal >= 0 ? '#00aaff' : '#ff003c' }}>${estadosFinancieros.flujoCaja.saldoFinal.toFixed(2)}</div>
                  </div>
                </div>
                <div style={{ padding: '14px 20px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
                  {[
                    {
                      label: '📦 Actividades Operativas', color: '#22c55e', total: estadosFinancieros.flujoCaja.flujoOperativo,
                      items: [
                        { name: '(+) Cobros de Clientes', val: estadosFinancieros.flujoCaja.cobrosClientes },
                        { name: '(-) Pagos a Proveedores', val: -estadosFinancieros.flujoCaja.pagosProveedores },
                        { name: '(-) Pagos de Sueldos', val: -estadosFinancieros.flujoCaja.pagosSueldos },
                        { name: '(-) Pago de Impuestos', val: -estadosFinancieros.flujoCaja.pagosImpuestos },
                      ]
                    },
                    {
                      label: '🏗️ Actividades de Inversión', color: '#f59e0b', total: estadosFinancieros.flujoCaja.flujoInversion,
                      items: [
                        { name: '(-) Compra Activos Fijos', val: -estadosFinancieros.flujoCaja.compraActivosFijos },
                        { name: '(+) Venta Activos Fijos', val: estadosFinancieros.flujoCaja.ventaActivosFijos },
                      ]
                    },
                    {
                      label: '🏦 Actividades de Financiamiento', color: '#c084fc', total: estadosFinancieros.flujoCaja.flujoFinanciamiento,
                      items: [
                        { name: '(+) Préstamos Recibidos', val: estadosFinancieros.flujoCaja.prestamosRecibidos },
                        { name: '(-) Pago de Préstamos', val: -estadosFinancieros.flujoCaja.pagoPrestamos },
                      ]
                    }
                  ].map(({ label, color, total, items }) => (
                    <div key={label} style={{ background: 'rgba(15,17,26,0.6)', borderRadius: 10, padding: '12px 14px', border: '1px solid rgba(255,255,255,0.05)' }}>
                      <div style={{ fontSize: 11, fontWeight: 800, color, marginBottom: 10 }}>{label}</div>
                      {items.map(it => (
                        <div key={it.name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#9ca3af', marginBottom: 4 }}>
                          <span>{it.name}</span>
                          <span style={{ fontFamily: 'monospace', color: it.val >= 0 ? '#e0e0e0' : '#ff6b6b' }}>{it.val >= 0 ? '' : ''}{Math.abs(it.val).toFixed(2)}</span>
                        </div>
                      ))}
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 800, color, borderTop: `1px solid ${color}44`, paddingTop: 6, marginTop: 6 }}>
                        <span>Flujo Neto</span><span style={{ fontFamily: 'monospace' }}>${total.toFixed(2)}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div style={{ padding: '0 20px 16px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                  <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 8, padding: '10px 14px', display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                    <span style={{ color: '#9ca3af' }}>Variación Neta de Efectivo</span>
                    <span style={{ fontFamily: 'monospace', fontWeight: 700, color: estadosFinancieros.flujoCaja.flujoNetoTotal >= 0 ? '#22c55e' : '#ff003c' }}>${estadosFinancieros.flujoCaja.flujoNetoTotal.toFixed(2)}</span>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 8, padding: '10px 14px', display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                    <span style={{ color: '#9ca3af' }}>(+) Saldo Inicial Caja/Bancos</span>
                    <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#e0e0e0' }}>${estadosFinancieros.flujoCaja.saldoInicial.toFixed(2)}</span>
                  </div>
                  <div style={{ background: 'rgba(0,170,255,0.1)', borderRadius: 8, padding: '10px 14px', display: 'flex', justifyContent: 'space-between', fontSize: 13, border: '1px solid rgba(0,170,255,0.3)' }}>
                    <span style={{ color: '#fff', fontWeight: 700 }}>Saldo Final de Caja</span>
                    <span style={{ fontFamily: 'monospace', fontWeight: 800, color: '#00aaff' }}>${estadosFinancieros.flujoCaja.saldoFinal.toFixed(2)}</span>
                  </div>
                </div>
              </div>

              {/* Nota del Agente */}
              <div style={{ background: 'rgba(138,43,226,0.05)', border: '1px solid rgba(138,43,226,0.2)', borderRadius: 10, padding: '12px 16px', fontSize: 12, color: '#9ca3af', lineHeight: 1.6 }}>
                <strong style={{ color: '#c084fc' }}>💡 Agente CPA:</strong> Estos estados financieros son generados automáticamente desde los asientos contables asentados en el Libro Diario conforme a NIIF para Pymes. Los estados fueron compilados el {estadosFinancieros.generadoEn}. La utilidad neta determinada ({estadosFinancieros.estadoResultados.utilidadNeta >= 0 ? 'ganancia' : 'pérdida'} de <strong style={{ color: estadosFinancieros.estadoResultados.utilidadNeta >= 0 ? '#22c55e' : '#ff003c' }}>${Math.abs(estadosFinancieros.estadoResultados.utilidadNeta).toFixed(2)}</strong>) debe reflejarse en la cuenta 3.3.03 del Balance General. Para declaraciones definitivas ante la Superintendencia de Compañías o el SRI, utiliza el botón "Excel 3 Hojas" y revisa con tu firma auditora.
              </div>
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '60px 20px', background: 'rgba(26,29,45,0.4)', borderRadius: 14, border: '1px dashed rgba(138,43,226,0.3)' }}>
              <BarChart3 size={46} color="#c084fc" style={{ margin: '0 auto 14px', opacity: 0.5 }} />
              <div style={{ fontSize: 15, fontWeight: 700, color: '#fff', marginBottom: 6 }}>Estados Financieros NIIF no generados aún</div>
              <div style={{ fontSize: 12, color: '#9ca3af', maxWidth: 450, margin: '0 auto 18px' }}>
                Selecciona el período deseado y haz clic en "Generar Estados" para que el Agente compile el Balance General, Estado de Resultados y Flujo de Efectivo automáticamente desde los asientos asentados.
              </div>
              <button onClick={handleGenerarEstados} disabled={loadingEstados}
                style={{ background: 'linear-gradient(135deg, #7c3aed, #4f46e5)', border: 'none', color: '#fff', fontWeight: 800, fontSize: 13, padding: '10px 24px', borderRadius: 10, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8, boxShadow: '0 4px 14px rgba(124,58,237,0.4)' }}>
                <BarChart3 size={16} /> Generar Estados Financieros NIIF
              </button>
            </div>
          )}
        </div>
      )}

      {/* ─── ÁREA 4: CONSULTOR SENIOR IA EMBEBIDO ─── */}
      {masterArea === 'ia' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <SeniorAgentChatModal
            empresaId={String(activeEmpresaId || '1')}
            embedded={true}
          />
        </div>
      )}

      {/* ─── MODAL: FORMULARIO 104 SRI ─── */}
      {showForm104Modal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(8px)',
          zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20
        }}>
          <div style={{
            background: 'linear-gradient(135deg, #0f111a, #1a1d2d)',
            border: '1px solid rgba(0,170,255,0.4)', borderRadius: 20,
            width: '100%', maxWidth: 780, maxHeight: '90vh', overflowY: 'auto',
            boxShadow: '0 30px 80px rgba(0,0,0,0.7), 0 0 40px rgba(0,170,255,0.15)',
            padding: 28
          }}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22, borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 16 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <FileText size={22} color="#00aaff" />
                  <h3 style={{ fontSize: 18, fontWeight: 800, color: '#fff', margin: 0 }}>
                    Formulario 104 — Sábana Oficial de Casilleros SRI
                  </h3>
                </div>
                <p style={{ fontSize: 12, color: '#9ca3af', margin: '4px 0 0' }}>
                  {form104Data?.razonSocial} • Período: {form104Data?.periodo}
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={handleCopiarForm104}
                  disabled={!form104Data}
                  style={{
                    background: copiado104 ? 'rgba(34,197,94,0.15)' : 'rgba(0,170,255,0.12)',
                    border: copiado104 ? '1px solid rgba(34,197,94,0.5)' : '1px solid rgba(0,170,255,0.4)',
                    color: copiado104 ? '#22c55e' : '#00e5ff',
                    padding: '8px 16px', borderRadius: 8, fontSize: 12, fontWeight: 700,
                    cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6
                  }}
                >
                  <Copy size={14} /> {copiado104 ? '✓ Copiado' : 'Copiar Todo'}
                </button>
                <button
                  onClick={() => setShowForm104Modal(false)}
                  style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#9ca3af', padding: '8px 12px', borderRadius: 8, cursor: 'pointer' }}
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Loading State */}
            {loadingForm104 ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '60px 20px', gap: 16 }}>
                <Loader2 size={40} color="#00aaff" className="animate-spin" />
                <div style={{ fontSize: 14, fontWeight: 700, color: '#fff' }}>Mapeando casilleros del Formulario 104...</div>
                <div style={{ fontSize: 12, color: '#9ca3af' }}>Calculando bases imponibles, IVA, crédito tributario y posición final</div>
              </div>
            ) : form104Data ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                {/* Helper para obtener valor de casillero por código */}
                {(() => {
                  const cas = (codigo: string) => form104Data.casilleros.find(c => c.codigo === codigo)?.valor ?? 0
                  return (
                    <>
                    {/* Sección A: Ventas */}
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 800, color: '#22c55e', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#22c55e', display: 'inline-block' }} />
                        A. Ventas / Ingresos
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                        {[
                          { codigo: '401', label: 'Ventas Locales 15%' },
                          { codigo: '402', label: 'Ventas Locales 5%' },
                          { codigo: '403', label: 'Ventas Locales 0%' },
                          { codigo: '411', label: 'IVA Ventas 15%' },
                          { codigo: '412', label: 'IVA Ventas 5%' },
                          { codigo: '499', label: 'Total Ventas Gravadas' },
                        ].map(({ codigo, label }) => (
                          <div key={codigo} style={{ background: 'rgba(34,197,94,0.05)', border: '1px solid rgba(34,197,94,0.15)', borderRadius: 8, padding: '10px 14px' }}>
                            <div style={{ fontSize: 10, fontWeight: 700, color: '#22c55e', fontFamily: 'monospace', marginBottom: 2 }}>CAS. {codigo}</div>
                            <div style={{ fontSize: 11, color: '#9ca3af', marginBottom: 4, lineHeight: 1.3 }}>{label}</div>
                            <div style={{ fontSize: 15, fontWeight: 800, color: '#fff' }}>${cas(codigo).toFixed(2)}</div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Sección B: Compras */}
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 800, color: '#00aaff', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#00aaff', display: 'inline-block' }} />
                        B. Compras / Crédito Tributario
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                        {[
                          { codigo: '500', label: 'Compras Locales 15%' },
                          { codigo: '501', label: 'Compras Locales 0%' },
                          { codigo: '519', label: 'Importaciones Gravadas' },
                          { codigo: '521', label: 'IVA en Compras 15%' },
                          { codigo: '563', label: 'Crédito Tributario Mes Anterior' },
                          { codigo: '599', label: 'Total Crédito Tributario' },
                        ].map(({ codigo, label }) => (
                          <div key={codigo} style={{ background: 'rgba(0,170,255,0.05)', border: '1px solid rgba(0,170,255,0.15)', borderRadius: 8, padding: '10px 14px' }}>
                            <div style={{ fontSize: 10, fontWeight: 700, color: '#00aaff', fontFamily: 'monospace', marginBottom: 2 }}>CAS. {codigo}</div>
                            <div style={{ fontSize: 11, color: '#9ca3af', marginBottom: 4, lineHeight: 1.3 }}>{label}</div>
                            <div style={{ fontSize: 15, fontWeight: 800, color: '#fff' }}>${cas(codigo).toFixed(2)}</div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Sección C: Liquidación Final */}
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 800, color: '#f59e0b', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#f59e0b', display: 'inline-block' }} />
                        C. Liquidación Final del IVA
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                        {[
                          { codigo: '601', label: 'IVA Causado', alerta: false },
                          { codigo: '605', label: 'IVA a Pagar este Mes', alerta: true },
                          { codigo: '607', label: 'Crédito Tributario a Favor', alerta: false },
                        ].map(({ codigo, label, alerta }) => {
                          const v = cas(codigo)
                          return (
                            <div key={codigo} style={{
                              background: alerta && v > 0 ? 'rgba(255,0,60,0.08)' : 'rgba(26,29,45,0.8)',
                              border: alerta && v > 0 ? '1px solid rgba(255,0,60,0.3)' : '1px solid rgba(255,255,255,0.08)',
                              borderRadius: 10, padding: '14px 16px'
                            }}>
                              <div style={{ fontSize: 10, fontWeight: 700, color: '#f59e0b', fontFamily: 'monospace', marginBottom: 2 }}>CAS. {codigo}</div>
                              <div style={{ fontSize: 11, color: '#9ca3af', marginBottom: 6 }}>{label}</div>
                              <div style={{ fontSize: 20, fontWeight: 800, color: alerta && v > 0 ? '#ff003c' : codigo === '607' && v > 0 ? '#22c55e' : '#fff' }}>
                                ${v.toFixed(2)}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                    </>
                  )
                })()}

                {/* Nota informativa */}
                <div style={{ background: 'rgba(0,229,255,0.05)', border: '1px solid rgba(0,229,255,0.2)', borderRadius: 10, padding: '12px 16px', fontSize: 12, color: '#9ca3af', lineHeight: 1.6 }}>
                  <strong style={{ color: '#00e5ff' }}>💡 Agente:</strong> Estos valores están calculados directamente desde los asientos contables asentados en la base de datos local (Libro Diario). Para declarar en el portal del SRI, accede a <strong style={{ color: '#fff' }}>servicios.sri.gob.ec</strong> → Declaraciones → Formulario 104, e ingresa los valores de cada casillero tal como aparecen aquí.
                </div>
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '40px 20px', color: '#9ca3af' }}>
                No se pudieron generar los datos del Formulario 104. Asegúrate de tener asientos contables asentados.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── MODAL: DICTAMEN EJECUTIVO WHATSAPP ─── */}
      {showBriefingModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(8px)',
          zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20
        }}>
          <div style={{
            background: 'linear-gradient(135deg, #0f111a, #0d1a12)',
            border: '1px solid rgba(34,197,94,0.4)', borderRadius: 20,
            width: '100%', maxWidth: 680, maxHeight: '90vh', overflowY: 'auto',
            boxShadow: '0 30px 80px rgba(0,0,0,0.7), 0 0 40px rgba(34,197,94,0.1)',
            padding: 28
          }}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22, borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 16 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <MessageSquare size={22} color="#4ade80" />
                  <h3 style={{ fontSize: 18, fontWeight: 800, color: '#fff', margin: 0 }}>
                    📲 Dictamen Ejecutivo para WhatsApp
                  </h3>
                </div>
                <p style={{ fontSize: 12, color: '#9ca3af', margin: '4px 0 0' }}>
                  Informe comprimido de posición fiscal y contable • Listo para enviar al cliente/directivo
                </p>
              </div>
              <button
                onClick={() => setShowBriefingModal(false)}
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#9ca3af', padding: '8px 12px', borderRadius: 8, cursor: 'pointer' }}
              >
                <X size={16} />
              </button>
            </div>

            {loadingBriefing ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '60px 20px', gap: 16 }}>
                <Loader2 size={40} color="#4ade80" className="animate-spin" />
                <div style={{ fontSize: 14, fontWeight: 700, color: '#fff' }}>Compilando Dictamen Ejecutivo...</div>
                <div style={{ fontSize: 12, color: '#9ca3af' }}>Analizando posición fiscal, IVA, retenciones y alertas de riesgo</div>
              </div>
            ) : briefingData ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>

                {/* Preview del Mensaje */}
                <div style={{ background: 'rgba(34,197,94,0.05)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: 12, padding: 18 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#4ade80', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }}>
                    Vista Previa del Mensaje WhatsApp
                  </div>
                  <pre style={{
                    fontFamily: "'Segoe UI', sans-serif", fontSize: 13, color: '#e0e0e0',
                    whiteSpace: 'pre-wrap', lineHeight: 1.7, margin: 0,
                    background: 'rgba(0,0,0,0.3)', borderRadius: 8, padding: 14,
                    maxHeight: 320, overflowY: 'auto',
                    border: '1px solid rgba(255,255,255,0.05)'
                  }}>
                    {generarMensajeWhatsApp(briefingData)}
                  </pre>
                </div>

                {/* KPIs Rápidos */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                  <div style={{ background: 'rgba(26,29,45,0.8)', borderRadius: 10, padding: '12px 14px', border: '1px solid rgba(255,255,255,0.06)' }}>
                    <div style={{ fontSize: 11, color: '#9ca3af' }}>Ventas del Mes</div>
                    <div style={{ fontSize: 16, fontWeight: 800, color: '#22c55e' }}>${briefingData.ventas.toFixed(2)}</div>
                  </div>
                  <div style={{ background: 'rgba(26,29,45,0.8)', borderRadius: 10, padding: '12px 14px', border: '1px solid rgba(255,255,255,0.06)' }}>
                    <div style={{ fontSize: 11, color: '#9ca3af' }}>IVA a Pagar / CT Favor</div>
                    <div style={{ fontSize: 16, fontWeight: 800, color: briefingData.ivaAPagar > 0 ? '#ff003c' : '#00e5ff' }}>
                      ${Math.abs(briefingData.ivaAPagar > 0 ? briefingData.ivaAPagar : briefingData.creditoIvaFavor).toFixed(2)}
                    </div>
                  </div>
                  <div style={{ background: 'rgba(26,29,45,0.8)', borderRadius: 10, padding: '12px 14px', border: '1px solid rgba(255,255,255,0.06)' }}>
                    <div style={{ fontSize: 11, color: '#9ca3af' }}>Vencimiento SRI</div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: briefingData.diasRestantes <= 5 ? '#ff003c' : briefingData.diasRestantes <= 10 ? '#f59e0b' : '#22c55e' }}>
                      {briefingData.diasRestantes <= 0 ? '🔴 Vencido' : `${briefingData.diasRestantes} días`}
                    </div>
                  </div>
                </div>

                {/* Campo de Teléfono + Acciones */}
                <div style={{ background: 'rgba(26,29,45,0.6)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 16 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#9ca3af', marginBottom: 10 }}>
                    Enviar por WhatsApp (opcional)
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      type="tel"
                      placeholder="593987654321 (número con código de país)"
                      value={whatsappPhone}
                      onChange={e => setWhatsappPhone(e.target.value)}
                      style={{
                        flex: 1, minWidth: 220, background: '#0f111a',
                        border: '1px solid rgba(255,255,255,0.15)', color: '#fff',
                        padding: '9px 14px', borderRadius: 8, fontSize: 13, outline: 'none'
                      }}
                    />
                    <button
                      onClick={handleEnviarWhatsApp}
                      style={{
                        background: 'linear-gradient(135deg, rgba(34,197,94,0.3), rgba(22,163,74,0.4))',
                        border: '1px solid rgba(34,197,94,0.5)', color: '#4ade80',
                        padding: '9px 18px', borderRadius: 8, fontWeight: 800, fontSize: 13,
                        cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6,
                        boxShadow: '0 2px 8px rgba(34,197,94,0.2)'
                      }}
                    >
                      <Send size={14} /> Abrir WhatsApp Web
                    </button>
                    <button
                      onClick={handleCopiarBriefing}
                      style={{
                        background: copiadoBriefing ? 'rgba(34,197,94,0.15)' : 'rgba(255,255,255,0.06)',
                        border: copiadoBriefing ? '1px solid rgba(34,197,94,0.4)' : '1px solid rgba(255,255,255,0.15)',
                        color: copiadoBriefing ? '#22c55e' : '#e0e0e0',
                        padding: '9px 14px', borderRadius: 8, fontWeight: 700, fontSize: 12,
                        cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6
                      }}
                    >
                      <Copy size={13} /> {copiadoBriefing ? '✓ Copiado' : 'Copiar Texto'}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '40px 20px', color: '#9ca3af' }}>
                No se pudo compilar el dictamen. Asegúrate de tener datos fiscales calculados.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── MODAL: FORMULARIO 103 SRI (RETENCIONES EN LA FUENTE) ─── */}
      {showForm103Modal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(8px)',
          zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20
        }}>
          <div style={{
            background: 'linear-gradient(135deg, #0f111a, #1a1712)',
            border: '1px solid rgba(245,158,11,0.4)', borderRadius: 20,
            width: '100%', maxWidth: 840, maxHeight: '90vh', overflowY: 'auto',
            boxShadow: '0 30px 80px rgba(0,0,0,0.7), 0 0 40px rgba(245,158,11,0.15)',
            padding: 28
          }}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22, borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 16 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <FileSpreadsheet size={22} color="#fbbf24" />
                  <h3 style={{ fontSize: 18, fontWeight: 800, color: '#fff', margin: 0 }}>
                    Formulario 103 — Retenciones en la Fuente SRI
                  </h3>
                </div>
                <p style={{ fontSize: 12, color: '#9ca3af', margin: '4px 0 0' }}>
                  {form103Data?.razonSocial} • RUC: {form103Data?.ruc} • Período: {form103Data?.periodo}
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={handleExportarForm103}
                  disabled={!form103Data}
                  style={{
                    background: 'rgba(245,158,11,0.15)',
                    border: '1px solid rgba(245,158,11,0.4)',
                    color: '#fbbf24',
                    padding: '8px 14px', borderRadius: 8, fontSize: 12, fontWeight: 700,
                    cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6
                  }}
                >
                  <Download size={14} /> Exportar Excel
                </button>
                <button
                  onClick={handleCopiarForm103}
                  disabled={!form103Data}
                  style={{
                    background: copiado103 ? 'rgba(34,197,94,0.15)' : 'rgba(255,255,255,0.08)',
                    border: copiado103 ? '1px solid rgba(34,197,94,0.5)' : '1px solid rgba(255,255,255,0.15)',
                    color: copiado103 ? '#22c55e' : '#fff',
                    padding: '8px 14px', borderRadius: 8, fontSize: 12, fontWeight: 700,
                    cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6
                  }}
                >
                  <Copy size={14} /> {copiado103 ? '✓ Copiado' : 'Copiar Todo'}
                </button>
                <button
                  onClick={() => setShowForm103Modal(false)}
                  style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#9ca3af', padding: '8px 12px', borderRadius: 8, cursor: 'pointer' }}
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Loading */}
            {loadingForm103 ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '60px 20px', gap: 16 }}>
                <Loader2 size={40} color="#fbbf24" className="animate-spin" />
                <div style={{ fontSize: 14, fontWeight: 700, color: '#fff' }}>Mapeando retenciones del Formulario 103...</div>
                <div style={{ fontSize: 12, color: '#9ca3af' }}>Calculando bases imponibles, porcentajes oficiales y valores retenidos</div>
              </div>
            ) : form103Data ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                {/* 3 KPIs Principales */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
                  <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: '12px 16px' }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: '#9ca3af', fontFamily: 'monospace' }}>CASILLERO 399</div>
                    <div style={{ fontSize: 11, color: '#9ca3af', margin: '2px 0 4px' }}>Total Base Imponible</div>
                    <div style={{ fontSize: 20, fontWeight: 800, color: '#fff' }}>${form103Data.totales.totalBaseImponible.toFixed(2)}</div>
                  </div>
                  <div style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)', borderRadius: 10, padding: '12px 16px' }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: '#fbbf24', fontFamily: 'monospace' }}>CASILLERO 499</div>
                    <div style={{ fontSize: 11, color: '#9ca3af', margin: '2px 0 4px' }}>Total Impuesto Retenido</div>
                    <div style={{ fontSize: 20, fontWeight: 800, color: '#fbbf24' }}>${form103Data.totales.totalImpuestoRetenido.toFixed(2)}</div>
                  </div>
                  <div style={{ background: form103Data.totales.totalPagar > 0 ? 'rgba(255,0,60,0.1)' : 'rgba(34,197,94,0.08)', border: form103Data.totales.totalPagar > 0 ? '1px solid rgba(255,0,60,0.3)' : '1px solid rgba(34,197,94,0.25)', borderRadius: 10, padding: '12px 16px' }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: form103Data.totales.totalPagar > 0 ? '#ff003c' : '#22c55e', fontFamily: 'monospace' }}>CASILLERO 899</div>
                    <div style={{ fontSize: 11, color: '#9ca3af', margin: '2px 0 4px' }}>Total a Pagar SRI</div>
                    <div style={{ fontSize: 20, fontWeight: 800, color: form103Data.totales.totalPagar > 0 ? '#ff003c' : '#22c55e' }}>${form103Data.totales.totalPagar.toFixed(2)}</div>
                  </div>
                </div>

                {/* Tabla de Casilleros */}
                <div style={{ background: 'rgba(15,17,26,0.7)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, overflow: 'hidden' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, textAlign: 'left' }}>
                    <thead>
                      <tr style={{ background: 'rgba(255,255,255,0.04)', color: '#9ca3af', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                        <th style={{ padding: '10px 12px', width: 70, textAlign: 'center' }}>Cas. Base</th>
                        <th style={{ padding: '10px 12px', width: 70, textAlign: 'center' }}>Cas. Ret.</th>
                        <th style={{ padding: '10px 12px' }}>Concepto de Retención SRI</th>
                        <th style={{ padding: '10px 12px', width: 80, textAlign: 'center' }}>Tarifa</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right', width: 120 }}>Base Imponible</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right', width: 120 }}>Valor Retenido</th>
                      </tr>
                    </thead>
                    <tbody>
                      {form103Data.casilleros.map((c, i) => {
                        const hasValue = c.baseImponible > 0 || c.valorRetenido > 0
                        return (
                          <tr key={i} style={{
                            borderBottom: '1px solid rgba(255,255,255,0.03)',
                            background: hasValue ? 'rgba(245,158,11,0.06)' : 'transparent'
                          }}>
                            <td style={{ padding: '8px 12px', textAlign: 'center', fontFamily: 'monospace', color: hasValue ? '#fbbf24' : '#6b7280', fontWeight: 700 }}>
                              {c.codigoBase}
                            </td>
                            <td style={{ padding: '8px 12px', textAlign: 'center', fontFamily: 'monospace', color: hasValue ? '#ff6b6b' : '#6b7280', fontWeight: 700 }}>
                              {c.codigoRetenido}
                            </td>
                            <td style={{ padding: '8px 12px', color: hasValue ? '#fff' : '#9ca3af', fontWeight: hasValue ? 600 : 400 }}>
                              {c.concepto}
                            </td>
                            <td style={{ padding: '8px 12px', textAlign: 'center', color: '#9ca3af', fontSize: 11 }}>
                              {c.porcentajeRetencion}
                            </td>
                            <td style={{ padding: '8px 12px', textAlign: 'right', fontFamily: 'monospace', color: hasValue ? '#fff' : '#6b7280' }}>
                              ${c.baseImponible.toFixed(2)}
                            </td>
                            <td style={{ padding: '8px 12px', textAlign: 'right', fontFamily: 'monospace', fontWeight: hasValue ? 800 : 400, color: c.valorRetenido > 0 ? '#ff6b6b' : '#6b7280' }}>
                              ${c.valorRetenido.toFixed(2)}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Nota de ayuda */}
                <div style={{ background: 'rgba(245,158,11,0.05)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: 10, padding: '12px 16px', fontSize: 12, color: '#9ca3af', lineHeight: 1.6 }}>
                  <strong style={{ color: '#fbbf24' }}>💡 Guía de Declaración SRI:</strong> Para ingresar esta declaración en el portal del SRI (<strong style={{ color: '#fff' }}>servicios.sri.gob.ec</strong>), dirígete a Declaraciones → Declaración de Impuestos → Formulario 103, y copia los casilleros de Base Imponible y Valor Retenido tal como figuran en esta sábana.
                </div>
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '40px 20px', color: '#9ca3af' }}>
                No se pudo generar la información del Formulario 103.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── MODAL: CONFIGURACIÓN DE DESPACHO PROACTIVO (WEBHOOK / WHATSAPP) ─── */}
      {showWebhookModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(8px)',
          zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20
        }}>
          <div style={{
            background: 'linear-gradient(135deg, #0f111a, #161226)',
            border: '1px solid rgba(168,85,247,0.4)', borderRadius: 20,
            width: '100%', maxWidth: 650, maxHeight: '90vh', overflowY: 'auto',
            boxShadow: '0 30px 80px rgba(0,0,0,0.7), 0 0 40px rgba(168,85,247,0.15)',
            padding: 28
          }}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 16 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Send size={22} color="#c084fc" />
                  <h3 style={{ fontSize: 18, fontWeight: 800, color: '#fff', margin: 0 }}>
                    🚀 Despacho Proactivo Autónomo (Webhooks & WhatsApp)
                  </h3>
                </div>
                <p style={{ fontSize: 12, color: '#9ca3af', margin: '4px 0 0' }}>
                  Conecta Tecont con n8n, Make, Zapier, Evolution API o tu servidor de mensajería
                </p>
              </div>
              <button
                onClick={() => setShowWebhookModal(false)}
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#9ca3af', padding: '8px 12px', borderRadius: 8, cursor: 'pointer' }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* URL del Webhook */}
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#c084fc', marginBottom: 6 }}>
                  Endpoint URL del Webhook (POST HTTP):
                </label>
                <input
                  type="url"
                  placeholder="https://n8n.miempresa.com/webhook/cpa-briefing"
                  value={webhookConfig.webhookUrl}
                  onChange={e => setWebhookConfig({ ...webhookConfig, webhookUrl: e.target.value })}
                  style={{
                    width: '100%', boxSizing: 'border-box', background: '#0f111a',
                    border: '1px solid rgba(168,85,247,0.3)', color: '#fff',
                    padding: '10px 14px', borderRadius: 8, fontSize: 13, outline: 'none'
                  }}
                />
              </div>

              {/* Bearer Token */}
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#9ca3af', marginBottom: 6 }}>
                  Bearer Token / API Key de Autorización (opcional):
                </label>
                <input
                  type="password"
                  placeholder="Bearer token o secreto de autenticación"
                  value={webhookConfig.bearerToken || ''}
                  onChange={e => setWebhookConfig({ ...webhookConfig, bearerToken: e.target.value })}
                  style={{
                    width: '100%', boxSizing: 'border-box', background: '#0f111a',
                    border: '1px solid rgba(255,255,255,0.1)', color: '#fff',
                    padding: '10px 14px', borderRadius: 8, fontSize: 13, outline: 'none'
                  }}
                />
              </div>

              {/* Teléfono & Destinatario */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#9ca3af', marginBottom: 6 }}>
                    Teléfono Destino (con código país):
                  </label>
                  <input
                    type="tel"
                    placeholder="593987654321"
                    value={webhookConfig.telefonoDestino}
                    onChange={e => setWebhookConfig({ ...webhookConfig, telefonoDestino: e.target.value })}
                    style={{
                      width: '100%', boxSizing: 'border-box', background: '#0f111a',
                      border: '1px solid rgba(255,255,255,0.1)', color: '#fff',
                      padding: '10px 14px', borderRadius: 8, fontSize: 13, outline: 'none'
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#9ca3af', marginBottom: 6 }}>
                    Nombre del Destinatario:
                  </label>
                  <input
                    type="text"
                    placeholder="Director General"
                    value={webhookConfig.nombreDestinatario}
                    onChange={e => setWebhookConfig({ ...webhookConfig, nombreDestinatario: e.target.value })}
                    style={{
                      width: '100%', boxSizing: 'border-box', background: '#0f111a',
                      border: '1px solid rgba(255,255,255,0.1)', color: '#fff',
                      padding: '10px 14px', borderRadius: 8, fontSize: 13, outline: 'none'
                    }}
                  />
                </div>
              </div>

              {/* Checkbox auto-despacho */}
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', background: 'rgba(255,255,255,0.03)', padding: '10px 14px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.06)' }}>
                <input
                  type="checkbox"
                  checked={webhookConfig.autoDespachoFinMes}
                  onChange={e => setWebhookConfig({ ...webhookConfig, autoDespachoFinMes: e.target.checked })}
                  style={{ width: 16, height: 16, accentColor: '#a855f7', cursor: 'pointer' }}
                />
                <span style={{ fontSize: 13, color: '#e0e0e0', fontWeight: 600 }}>
                  Despachar automáticamente el último día de cada mes (Scheduler del Agente)
                </span>
              </label>

              {webhookConfig.ultimoDespacho && (
                <div style={{ fontSize: 11, color: '#9ca3af' }}>
                  Último despacho exitoso registrado: <strong style={{ color: '#22c55e' }}>{webhookConfig.ultimoDespacho}</strong>
                </div>
              )}

              {/* Mensaje de estado */}
              {webhookStatus && (
                <div style={{
                  background: webhookStatus.tipo === 'ok' ? 'rgba(34,197,94,0.12)' : 'rgba(255,0,60,0.12)',
                  border: webhookStatus.tipo === 'ok' ? '1px solid rgba(34,197,94,0.4)' : '1px solid rgba(255,0,60,0.4)',
                  color: webhookStatus.tipo === 'ok' ? '#4ade80' : '#ff6b6b',
                  borderRadius: 8, padding: '10px 14px', fontSize: 12, fontWeight: 700
                }}>
                  {webhookStatus.mensaje}
                </div>
              )}

              {/* Acciones */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, flexWrap: 'wrap', gap: 10 }}>
                <button
                  onClick={handleTestPingWebhook}
                  disabled={probandoWebhook || !webhookConfig.webhookUrl}
                  style={{
                    background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.15)',
                    color: '#e0e0e0', padding: '9px 16px', borderRadius: 8, fontSize: 12, fontWeight: 700,
                    cursor: probandoWebhook ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', gap: 6
                  }}
                >
                  {probandoWebhook ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                  Probar Conexión (Ping)
                </button>

                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    onClick={handleGuardarWebhook}
                    style={{
                      background: 'rgba(168,85,247,0.2)', border: '1px solid rgba(168,85,247,0.5)',
                      color: '#c084fc', padding: '9px 18px', borderRadius: 8, fontSize: 12, fontWeight: 800,
                      cursor: 'pointer'
                    }}
                  >
                    Guardar Cambios
                  </button>

                  <button
                    onClick={handleEjecutarDespachoDirecto}
                    disabled={despachandoBriefing || !webhookConfig.webhookUrl}
                    style={{
                      background: 'linear-gradient(135deg, #a855f7, #7c3aed)',
                      border: 'none', color: '#fff', padding: '9px 20px', borderRadius: 8, fontSize: 12, fontWeight: 800,
                      cursor: despachandoBriefing ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', gap: 6,
                      boxShadow: '0 4px 14px rgba(168,85,247,0.3)'
                    }}
                  >
                    {despachandoBriefing ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                    Despachar Dictamen Ahora
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── PANEL INLINE: ESCUDO ANTI-EMPRESAS FANTASMAS (visible en pestaña fiscal) ─── */}
      {activeTab === 'fiscal' && (
        <div style={{
          background: 'rgba(15,17,26,0.8)',
          border: '1px solid rgba(255,0,60,0.25)',
          borderRadius: 14, padding: 20, marginTop: 4
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <ShieldAlert size={20} color="#ff003c" />
            <div>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#fff' }}>
                🛑 Escudo Anti-Empresas Fantasmas SRI
              </div>
              <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>
                Consulta si un RUC figura en el catastro oficial de contribuyentes sancionados / empresas fantasmas del SRI Ecuador.
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            <input
              type="text"
              placeholder="Ingresa RUC a verificar (ej: 1792345678001)"
              value={rucConsultaFantasma}
              onChange={e => setRucConsultaFantasma(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleConsultarRucFantasma()}
              style={{
                flex: 1, background: '#0f111a',
                border: '1px solid rgba(255,0,60,0.3)', color: '#fff',
                padding: '10px 14px', borderRadius: 8, fontSize: 13, outline: 'none'
              }}
            />
            <button
              onClick={handleConsultarRucFantasma}
              disabled={!rucConsultaFantasma}
              style={{
                background: rucConsultaFantasma ? 'rgba(255,0,60,0.15)' : 'rgba(255,255,255,0.05)',
                border: rucConsultaFantasma ? '1px solid rgba(255,0,60,0.4)' : '1px solid rgba(255,255,255,0.1)',
                color: rucConsultaFantasma ? '#ff6b6b' : '#666',
                padding: '10px 18px', borderRadius: 8, fontWeight: 700, fontSize: 13,
                cursor: rucConsultaFantasma ? 'pointer' : 'not-allowed',
                display: 'flex', alignItems: 'center', gap: 6
              }}
            >
              <Search size={15} /> Verificar RUC
            </button>
          </div>

          {resultadoConsultaFantasma.checked && (
            resultadoConsultaFantasma.encontrado ? (
              <div style={{
                background: 'rgba(255,0,60,0.08)', border: '1px solid rgba(255,0,60,0.4)',
                borderRadius: 10, padding: '14px 18px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <ShieldAlert size={18} color="#ff003c" />
                  <span style={{ fontSize: 14, fontWeight: 800, color: '#ff003c' }}>
                    ⛔ EMPRESA FANTASMA DETECTADA
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12 }}>
                  <div><span style={{ color: '#9ca3af' }}>RUC: </span><strong style={{ color: '#fff', fontFamily: 'monospace' }}>{resultadoConsultaFantasma.encontrado.ruc}</strong></div>
                  <div><span style={{ color: '#9ca3af' }}>Razón Social: </span><strong style={{ color: '#fff' }}>{resultadoConsultaFantasma.encontrado.razonSocial}</strong></div>
                  <div><span style={{ color: '#9ca3af' }}>Motivo: </span><strong style={{ color: '#ff003c' }}>{resultadoConsultaFantasma.encontrado.motivo}</strong></div>
                  {resultadoConsultaFantasma.encontrado.numeroResolucion && (
                    <div><span style={{ color: '#9ca3af' }}>Resolución: </span><strong style={{ color: '#f59e0b' }}>{resultadoConsultaFantasma.encontrado.numeroResolucion}</strong></div>
                  )}
                  {resultadoConsultaFantasma.encontrado.fechaPublicacion && (
                    <div><span style={{ color: '#9ca3af' }}>Fecha Publicación: </span><strong style={{ color: '#fff' }}>{resultadoConsultaFantasma.encontrado.fechaPublicacion}</strong></div>
                  )}
                </div>
                <div style={{ marginTop: 10, fontSize: 12, color: '#ff8888', background: 'rgba(255,0,0,0.06)', borderRadius: 6, padding: '8px 12px' }}>
                  ⚠️ <strong>Acción del Agente:</strong> Las facturas de este proveedor NO serán reconocidas como crédito tributario válido. El gasto puede ser objetado por el SRI y generar glosas. Se recomienda abstenerse de continuar operaciones con este proveedor.
                </div>
              </div>
            ) : (
              <div style={{
                background: 'rgba(34,197,94,0.06)', border: '1px solid rgba(34,197,94,0.3)',
                borderRadius: 10, padding: '14px 18px',
                display: 'flex', alignItems: 'center', gap: 10
              }}>
                <ShieldCheck size={20} color="#22c55e" />
                <div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: '#22c55e' }}>
                    ✅ RUC NO figura en catastro de empresas fantasmas
                  </div>
                  <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 2 }}>
                    El contribuyente <strong style={{ color: '#fff', fontFamily: 'monospace' }}>{rucConsultaFantasma}</strong> no está incluido en la lista de sancionados del SRI. Las facturas de este proveedor son válidas para crédito tributario.
                  </div>
                </div>
              </div>
            )
          )}
        </div>
      )}
    </div>
  )
}
