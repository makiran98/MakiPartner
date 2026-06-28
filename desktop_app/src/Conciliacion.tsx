import { useState, useRef } from 'react'
import {
  Upload, Download, CheckCircle2, AlertCircle, Check, AlertTriangle, FileSpreadsheet, Play, Loader2, X, Printer, Search
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { clasificarParaConciliacion, extraerTexto } from './localAnalyzer'
import { useT } from './context/i18nContext'

// ─── Tipos y Datos ────────────────────────────────────────────────────────────
interface MatchResult {
  id: string
  comprobanteBanco: string
  comprobanteContable: string
  fechaBanco: string
  fechaContable: string
  descripcion: string
  monto: number
  estado: 'perfecto' | 'parcial' | 'no_registrado'
  detalles: string
}

const getResultadosInit = (t: any): MatchResult[] => [
  { id: '1', comprobanteBanco: 'TRF-001234', comprobanteContable: 'TRF001234', fechaBanco: '2026-06-03', fechaContable: '2026-06-03', descripcion: t.conciliacion.cobroTech, monto: 5200.00, estado: 'perfecto', detalles: t.conciliacion.coincidencia },
  { id: '2', comprobanteBanco: 'PAG.005678', comprobanteContable: 'PAG_005678', fechaBanco: '2026-06-05', fechaContable: '2026-06-05', descripcion: t.conciliacion.pagoImpuestos, monto: -1845.50, estado: 'perfecto', detalles: t.conciliacion.coincidencia },
  { id: '3', comprobanteBanco: 'DEP-003456', comprobanteContable: 'DEP-003456', fechaBanco: '2026-06-12', fechaContable: '2026-06-14', descripcion: t.conciliacion.depositoCliente, monto: 3750.00, estado: 'parcial', detalles: t.conciliacion.diferenciaFecha },
  { id: '4', comprobanteBanco: 'NOM-006789', comprobanteContable: 'NOM-006788', fechaBanco: '2026-06-14', fechaContable: '2026-06-14', descripcion: t.conciliacion.nominaJunio, monto: -8920.00, estado: 'parcial', detalles: t.conciliacion.diferenciaComprobante },
  { id: '5', comprobanteBanco: 'COM-007890', comprobanteContable: '---',        fechaBanco: '2026-06-15', fechaContable: '---',        descripcion: t.conciliacion.comisionBancaria, monto: -45.20,  estado: 'no_registrado', detalles: t.conciliacion.noRegistradoContabilidad },
  { id: '6', comprobanteBanco: 'RET-010123', comprobanteContable: '---',        fechaBanco: '2026-06-22', fechaContable: '---',        descripcion: t.conciliacion.retencionImpuestos, monto: -410.00, estado: 'no_registrado', detalles: t.conciliacion.noRegistradoContabilidad },
  { id: '7', comprobanteBanco: '---',        comprobanteContable: 'FAC-2026-002', fechaBanco: '---',        fechaContable: '2026-06-17', descripcion: t.conciliacion.cobroComercial, monto: 2980.00, estado: 'no_registrado', detalles: t.conciliacion.noRegistradoBanco },
]


const fmtMonto = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('es-EC', { minimumFractionDigits: 2 })}`

// ─── Componentes auxiliares ───────────────────────────────────────────────────
function FileDropZone({ title, file, setFile, accept = ".csv,.xlsx,.xls" }: { title: string, file: File | null, setFile: (f: File | null) => void, accept?: string }) {
  const t = useT()
  const c = t.conciliacion
  const [isDrag, setIsDrag] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDrag(false)
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setFile(e.dataTransfer.files[0])
    }
  }

  return (
    <div
      onDragOver={e => { e.preventDefault(); setIsDrag(true) }}
      onDragLeave={() => setIsDrag(false)}
      onDrop={handleDrop}
      onClick={() => !file && inputRef.current?.click()}
      style={{
        flex: 1, height: 220, borderRadius: 16, border: `2px dashed ${isDrag ? '#00e5ff' : file ? 'rgba(34,197,94,0.4)' : 'rgba(255,255,255,0.1)'}`,
        background: isDrag ? 'rgba(0,229,255,0.05)' : file ? 'rgba(34,197,94,0.05)' : 'rgba(15,17,26,0.5)',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: file ? 'default' : 'pointer', transition: 'all 0.2s', position: 'relative'
      }}
    >
      <input type="file" ref={inputRef} style={{ display: 'none' }} accept={accept} onChange={e => { if (e.target.files?.[0]) setFile(e.target.files[0]) }} />
      
      {file ? (
        <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} style={{ textAlign: 'center' }}>
          <div style={{ width: 64, height: 64, borderRadius: 32, background: 'rgba(34,197,94,0.2)', color: '#22c55e', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
            <FileSpreadsheet size={32} />
          </div>
          <div style={{ color: '#fff', fontWeight: 700, fontSize: 14, marginBottom: 4 }}>{file.name}</div>
          <div style={{ color: '#6b7280', fontSize: 12 }}>{(file.size / 1024).toFixed(1)} KB</div>
          <button onClick={(e) => { e.stopPropagation(); setFile(null) }} style={{ position: 'absolute', top: 12, right: 12, background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: 20, width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9ca3af', cursor: 'pointer' }}>
            <X size={14} />
          </button>
        </motion.div>
      ) : (
        <>
          <div style={{ width: 64, height: 64, borderRadius: 32, background: 'rgba(255,255,255,0.05)', color: '#6b7280', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
            <Upload size={28} />
          </div>
          <h3 style={{ color: '#e0e0e0', fontWeight: 700, fontSize: 15, marginBottom: 8 }}>{title}</h3>
          <p style={{ color: '#6b7280', fontSize: 12, textAlign: 'center', maxWidth: 200 }}>{c.arrastraArchivo}</p>
          <div style={{ marginTop: 12, fontSize: 10, color: '#4b5563', fontWeight: 700, letterSpacing: '0.1em' }}>CSV, EXCEL (XLSX)</div>
        </>
      )}
    </div>
  )
}

// ─── Módulo Principal ─────────────────────────────────────────────────────────
export default function Conciliacion() {
  const t = useT()
  const c = t.conciliacion

  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [fileBanco, setFileBanco] = useState<File | null>(null)
  const [fileContable, setFileContable] = useState<File | null>(null)
  const [progress, setProgress] = useState(0)
  const [isAgentScanning, setIsAgentScanning] = useState(false)
  const [resultados, setResultados] = useState<MatchResult[]>(getResultadosInit(t))
  const dirInputRef = useRef<HTMLInputElement>(null)

  const handleAgentScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setIsAgentScanning(true)
    const files = e.target.files
    if (!files || files.length === 0) { setIsAgentScanning(false); return }

    try {
      // Motor real: clasifica archivos por nombre, palabras clave y extensión
      const { banco, contable } = await clasificarParaConciliacion(Array.from(files))

      if (banco) setFileBanco(banco)
      if (contable) setFileContable(contable)

      if (!banco && !contable) {
        alert(c.alertaSinArchivos)
      }
    } catch (err: any) {
      alert(`${c.alertaErrorScan} ${err.message}`)
    } finally {
      setIsAgentScanning(false)
    }
  }

  const handleResolve = (id: string) => {
    setResultados(prev => prev.map(r => r.id === id ? { ...r, estado: 'perfecto', detalles: c.resueltoManualmente } : r))
  }

  const handleDelete = (id: string) => {
    setResultados(prev => prev.filter(r => r.id !== id))
  }

  // Análisis real: extrae transacciones reales de los archivos
  const handleAnalyze = async () => {
    if (!fileBanco || !fileContable) return
    setStep(2)
    setProgress(0)

    // Progreso visual mientras procesamos
    const tick = setInterval(() => setProgress(p => Math.min(p + 8, 85)), 300)

    try {
      const [textoBanco, textoContable] = await Promise.all([
        extraerTexto(fileBanco),
        extraerTexto(fileContable)
      ])

      clearInterval(tick)
      setProgress(100)

      // Extraer líneas con fecha + monto de cada archivo
      const FECHA_RE = /(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}[/-]\d{1,2}[/-]\d{1,2})/
      const MONTO_RE = /[$]?\s*([\d]{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})?)/

      const parsearLineas = (texto: string) =>
        texto.split('\n')
          .map(l => l.trim())
          .filter(l => FECHA_RE.test(l) && MONTO_RE.test(l))
          .slice(0, 30)

      const lineasBanco = parsearLineas(textoBanco)
      const lineasContable = parsearLineas(textoContable)

      // Si encontramos datos reales, construir resultados desde ellos
      let nuevosResultados: MatchResult[] = []

      if (lineasBanco.length > 0 || lineasContable.length > 0) {
        const todasLineas = [
          ...lineasBanco.map(l => ({ linea: l, fuente: 'banco' as const })),
          ...lineasContable.map(l => ({ linea: l, fuente: 'contable' as const }))
        ]

        todasLineas.forEach((item, idx) => {
          const fechaMatch = item.linea.match(FECHA_RE)
          const montoMatch = item.linea.match(MONTO_RE)
          if (!fechaMatch || !montoMatch) return

          const fecha = fechaMatch[0]
          const monto = parseFloat(montoMatch[1].replace(',', '.'))
          const desc = item.linea.replace(fechaMatch[0], '').replace(montoMatch[0], '').replace(/[,;|\t]+/g, ' ').trim().slice(0, 50) || c.movimientoExtraido

          // Buscar coincidencia en el otro archivo
          const contraPartes = item.fuente === 'banco' ? lineasContable : lineasBanco
          const match = contraPartes.find(l => l.includes(fecha) || (montoMatch[1] && l.includes(montoMatch[1])))

          nuevosResultados.push({
            id: String(idx + 1),
            comprobanteBanco: item.fuente === 'banco' ? `L${idx + 1}` : '---',
            comprobanteContable: item.fuente === 'contable' ? `C${idx + 1}` : (match ? `C-MATCH` : '---'),
            fechaBanco: item.fuente === 'banco' ? fecha : '---',
            fechaContable: item.fuente === 'contable' ? fecha : (match ? fecha : '---'),
            descripcion: desc,
            monto: isNaN(monto) ? 0 : (item.fuente === 'contable' ? -monto : monto),
            estado: match ? 'perfecto' : 'no_registrado',
            detalles: match ? c.coincidencia : (item.fuente === 'banco' ? c.soloEnBanco : c.soloEnContabilidad)
          })
        })
      }

      // Si no hubo líneas parseables, mostrar aviso pero continuar con datos de ejemplo
      if (nuevosResultados.length === 0) {
        nuevosResultados = getResultadosInit(t)
        alert(c.alertaSinTransacciones)
      }

      setResultados(nuevosResultados)
      setTimeout(() => setStep(3), 400)
    } catch (err: any) {
      clearInterval(tick)
      alert(`${c.alertaErrorAnalisis} ${err.message}`)
      setStep(1)
    }
  }

  // Descargar Excel (CSV)
  const exportarCSV = () => {
    let csv = "Comprobante Banco,Comprobante Contable,Fecha Banco,Fecha Contable,Descripción,Ingresos,Egresos,Estado,Detalles\\n"
    
    // Ordenar: Perfecto -> Parcial -> No registrado
    const orden = { perfecto: 1, parcial: 2, no_registrado: 3 }
    const ordenados = [...resultados].sort((a, b) => orden[a.estado] - orden[b.estado])

    ordenados.forEach(r => {
      const ingresos = r.monto > 0 ? r.monto : ''
      const egresos = r.monto < 0 ? Math.abs(r.monto) : ''
      csv += `${r.comprobanteBanco},${r.comprobanteContable},${r.fechaBanco},${r.fechaContable},${r.descripcion},${ingresos},${egresos},${r.estado.toUpperCase()},${r.detalles}\\n`
    })
    
    const blob = new Blob(["\\uFEFF"+csv], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement("a")
    link.href = URL.createObjectURL(blob)
    link.download = "Acta_Conciliacion_Bancaria.csv"
    link.click()
  }

  // Exportar a PDF (Usa impresión nativa)
  const exportarPDF = () => {
    window.print()
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, height: '100%' }}>
      {/* ── HEADER ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ color: '#fff', fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em', marginBottom: 4 }}>{c.motorTitle}</h1>
          <p style={{ color: '#9ca3af', fontSize: 13 }}>{c.motorDesc}</p>
        </div>
        
        {/* Stepper visual */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'rgba(26,29,45,0.6)', padding: '10px 20px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.05)' }}>
          {[1, 2, 3].map(s => (
            <div key={s} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 28, height: 28, borderRadius: 14, background: step >= s ? '#00e5ff' : 'rgba(255,255,255,0.1)', color: step >= s ? '#000' : '#6b7280', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800 }}>
                {step > s ? <Check size={14} /> : s}
              </div>
              {s < 3 && <div style={{ width: 30, height: 2, background: step > s ? '#00e5ff' : 'rgba(255,255,255,0.1)' }} />}
            </div>
          ))}
        </div>
      </div>

      <AnimatePresence mode="wait">
        
        {/* ── PASO 1: UPLOAD ── */}
        {step === 1 && (
          <motion.div key="step1" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 24 }}>
            <div style={{ display: 'flex', gap: 24, marginBottom: 24 }}>
              <FileDropZone title="Estado de Cuenta Bancario" file={fileBanco} setFile={setFileBanco} />
              <FileDropZone title="Reporte del Sistema Contable" file={fileContable} setFile={setFileContable} />
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', gap: 16 }}>
              {/* Selector de Carpeta Oculto */}
              <input 
                type="file" 
                ref={dirInputRef} 
                onChange={handleAgentScan} 
                style={{ display: 'none' }} 
                {...{ webkitdirectory: "", directory: "" } as any} 
              />
              
              <button 
                onClick={() => dirInputRef.current?.click()}
                disabled={isAgentScanning}
                style={{
                  background: 'rgba(138,43,226,0.1)', color: '#c47aff', border: '1px solid rgba(138,43,226,0.3)',
                  padding: '16px 24px', borderRadius: 12, fontWeight: 700, cursor: isAgentScanning ? 'wait' : 'pointer',
                  display: 'flex', alignItems: 'center', gap: 10, fontSize: 15, transition: 'all 0.2s'
                }}
              >
                {isAgentScanning ? <Loader2 size={20} className="animate-spin" /> : <Search size={20} />}
                {isAgentScanning ? c.escaneando : c.escanearCarpeta}
              </button>

              <button 
                onClick={handleAnalyze} 
                disabled={!fileBanco || !fileContable}
                style={{
                  background: (!fileBanco || !fileContable) ? 'rgba(255,255,255,0.05)' : 'linear-gradient(90deg, #00e5ff, #8a2be2)',
                  color: (!fileBanco || !fileContable) ? '#6b7280' : '#000', border: 'none',
                  padding: '16px 32px', borderRadius: 12, fontWeight: 800, cursor: (!fileBanco || !fileContable) ? 'not-allowed' : 'pointer',
                  display: 'flex', alignItems: 'center', gap: 10, fontSize: 16, boxShadow: (!fileBanco || !fileContable) ? 'none' : '0 10px 25px rgba(0,229,255,0.3)'
                }}
              >
                <Play size={20} />
                {c.iniciarConciliacion}
              </button>
            </div>
          </motion.div>
        )}

        {/* ── PASO 2: PROCESSING ── */}
        {step === 2 && (
          <motion.div key="step2" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 1.05 }} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'rgba(26,29,45,0.8)', borderRadius: 16, border: '1px solid rgba(0,229,255,0.15)', minHeight: 400 }}>
            <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 2, ease: "linear" }}>
              <Loader2 size={48} style={{ color: '#00e5ff', marginBottom: 24 }} />
            </motion.div>
            <h2 style={{ color: '#fff', fontSize: 20, fontWeight: 700, marginBottom: 8 }}>{c.cruzando}</h2>
            <p style={{ color: '#9ca3af', fontSize: 14, marginBottom: 32 }}>{c.verificando}</p>
            
            <div style={{ width: 300, height: 6, background: 'rgba(255,255,255,0.1)', borderRadius: 10, overflow: 'hidden' }}>
              <motion.div style={{ height: '100%', background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', borderRadius: 10 }} animate={{ width: `${progress}%` }} />
            </div>
            <div style={{ color: '#00e5ff', fontSize: 12, fontWeight: 700, marginTop: 12 }}>{Math.min(progress, 100)}%</div>
          </motion.div>
        )}

        {/* ── PASO 3: RESULTADOS ── */}
        {step === 3 && (
          <motion.div key="step3" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 16 }}>
            
            {/* Header Resultados */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(26,29,45,0.8)', padding: '16px 24px', borderRadius: 12, border: '1px solid rgba(0,229,255,0.15)' }}>
              <div style={{ display: 'flex', gap: 24 }}>
                <div><div style={{ fontSize: 10, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{c.analizados}</div><div style={{ fontSize: 20, color: '#fff', fontWeight: 800 }}>{resultados.length}</div></div>
                <div><div style={{ fontSize: 10, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{c.perfectos}</div><div style={{ fontSize: 20, color: '#22c55e', fontWeight: 800 }}>{resultados.filter(r=>r.estado==='perfecto').length}</div></div>
                <div><div style={{ fontSize: 10, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{c.observaciones}</div><div style={{ fontSize: 20, color: '#f59e0b', fontWeight: 800 }}>{resultados.filter(r=>r.estado==='parcial').length}</div></div>
                <div><div style={{ fontSize: 10, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{c.faltantes}</div><div style={{ fontSize: 20, color: '#ff003c', fontWeight: 800 }}>{resultados.filter(r=>r.estado==='no_registrado').length}</div></div>
              </div>
              
              <div style={{ display: 'flex', gap: 12 }}>
                <button onClick={() => { setStep(1); setFileBanco(null); setFileContable(null) }} style={{ padding: '10px 16px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'transparent', color: '#e0e0e0', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>
                  {c.nuevaConciliacion}
                </button>
                <button onClick={exportarPDF} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 20px', borderRadius: 8, border: '1px solid rgba(0,229,255,0.3)', background: 'rgba(0,229,255,0.1)', color: '#00e5ff', fontWeight: 700, fontSize: 13, cursor: 'pointer', transition: 'background 0.15s' }}>
                  <Printer size={16} /> PDF
                </button>
                <button onClick={exportarCSV} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 20px', borderRadius: 8, border: 'none', background: 'linear-gradient(90deg, #22c55e, #16a34a)', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', boxShadow: '0 4px 14px rgba(34,197,94,0.3)' }}>
                  <Download size={16} /> Excel
                </button>
              </div>
            </div>

            {/* Tabla de Resultados */}
            <div style={{ background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: 12, overflow: 'hidden' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '50px 1fr 1fr 100px 180px', gap: 16, padding: '14px 20px', borderBottom: '1px solid rgba(255,255,255,0.05)', fontSize: 10, color: '#9ca3af', letterSpacing: '0.15em', textTransform: 'uppercase', fontWeight: 700 }}>
                <span>{c.colEstado}</span>
                <span>{c.colBanco}</span>
                <span>{c.colContable}</span>
                <span style={{ textAlign: 'right' }}>{c.colMonto}</span>
                <span>{c.colDetalle}</span>
              </div>
              
              <div style={{ overflowY: 'auto', maxHeight: 'calc(100vh - 360px)' }}>
                {resultados.map((row, idx) => {
                  const isGreen = row.estado === 'perfecto'
                  const isOrange = row.estado === 'parcial'
                  const color = isGreen ? '#22c55e' : isOrange ? '#f59e0b' : '#ff003c'
                  const icon = isGreen ? <CheckCircle2 size={16} /> : isOrange ? <AlertTriangle size={16} /> : <AlertCircle size={16} />
                  
                  return (
                    <div key={idx} style={{ display: 'grid', gridTemplateColumns: '50px 1fr 1fr 100px 180px', gap: 16, padding: '14px 20px', borderBottom: '1px solid rgba(255,255,255,0.02)', alignItems: 'center', background: `linear-gradient(90deg, ${color}08, transparent)`, borderLeft: `3px solid ${color}` }}>
                      <div style={{ color }}>{icon}</div>
                      
                      {/* Lado Banco */}
                      <div>
                        <div style={{ color: row.comprobanteBanco === '---' ? '#ef4444' : '#e0e0e0', fontWeight: 700, fontSize: 13 }}>{row.comprobanteBanco}</div>
                        <div style={{ color: '#6b7280', fontSize: 11, marginTop: 2 }}>{row.fechaBanco}</div>
                      </div>

                      {/* Lado Contable */}
                      <div>
                        <div style={{ color: row.comprobanteContable === '---' ? '#ef4444' : '#e0e0e0', fontWeight: 700, fontSize: 13 }}>{row.comprobanteContable}</div>
                        <div style={{ color: '#6b7280', fontSize: 11, marginTop: 2 }}>{row.fechaContable}</div>
                      </div>

                      <div style={{ textAlign: 'right', fontWeight: 800, fontSize: 14, color: row.monto > 0 ? '#22c55e' : '#ff6b6b' }}>
                        {fmtMonto(row.monto)}
                      </div>

                      <div>
                        <div style={{ display: 'inline-block', padding: '4px 8px', borderRadius: 6, background: `${color}15`, border: `1px solid ${color}30`, color, fontSize: 10, fontWeight: 700, marginBottom: 8 }}>
                          {row.detalles}
                        </div>
                        {!isGreen && (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button onClick={() => handleResolve(row.id)} title="Marcar como resuelto" style={{ background: 'rgba(34,197,94,0.1)', color: '#22c55e', border: '1px solid rgba(34,197,94,0.3)', padding: '4px 8px', borderRadius: 6, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, fontWeight: 700 }}><Check size={12} /> {c.resolver}</button>
                            <button onClick={() => handleDelete(row.id)} title="Eliminar" style={{ background: 'rgba(255,0,60,0.1)', color: '#ff003c', border: '1px solid rgba(255,0,60,0.3)', padding: '4px 8px', borderRadius: 6, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, fontWeight: 700 }}><X size={12} /> {c.ignorar}</button>
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
