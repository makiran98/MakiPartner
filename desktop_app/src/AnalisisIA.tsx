import { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Sparkles, Upload, FileText, CheckCircle2,
  AlertTriangle, FileSearch, ArrowRightLeft,
  X, Loader2, Database, ShieldAlert, Zap, Info,
  Clock, Send, Bot, User, ChevronRight, Trash2
} from 'lucide-react'
import { analizarPorTipo, escanearCarpeta, type ResultadoAnalisis, getActiveModule } from './localAnalyzer'
import { useConfig } from './context/ConfigContext'
import { useT } from './context/i18nContext'

// ─── Tipos ────────────────────────────────────────────────────────────────────
type AnalisisTipo = 'factura' | 'banco' | 'contrato' | 'financiero' | 'comparador'

interface HistorialItem {
  id: string
  nombre: string
  tipo: string
  fecha: string
  estado: 'exito' | 'advertencia' | 'error'
  result: ResultadoAnalisis
}

interface ChatMsg {
  from: 'user' | 'ia'
  text: string
}

// ─── Componentes ──────────────────────────────────────────────────────────────
const btnStyle = {
  background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '8px 12px',
  color: '#d1d5db', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h3 style={{ color: '#fff', fontSize: 15, fontWeight: 700, margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: 8 }}>{children}</h3>
}



// ─── Componente Principal ─────────────────────────────────────────────────────
export default function AnalisisIA() {
  const { config } = useConfig()
  const t = useT()
  const i = t.ia
  const entidad = getActiveModule(config.pais).getEntidadTributaria()

  const [activeTab, setActiveTab] = useState<AnalisisTipo>('factura')
  const [file1, setFile1] = useState<File | null>(null)
  const [file2, setFile2] = useState<File | null>(null)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [result, setResult] = useState<ResultadoAnalisis | null>(null)
  const [isDrag, setIsDrag] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const file2Ref = useRef<HTMLInputElement>(null)

  // Historial (empieza vacío — solo se puebla con archivos reales)
  const [historial, setHistorial] = useState<HistorialItem[]>([])
  const [activeHistId, setActiveHistId] = useState<string | null>(null)
  const [isScanningFolder, setIsScanningFolder] = useState(false)
  const dirInputRef = useRef<HTMLInputElement>(null)

  // Chat
  const [chatMsgs, setChatMsgs] = useState<ChatMsg[]>([])
  const [chatInput, setChatInput] = useState('')
  const [isChatTyping, setIsChatTyping] = useState(false)
  const chatEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatMsgs, isChatTyping])

  const handleDrop = (e: React.DragEvent, isSecond: boolean = false) => {
    e.preventDefault(); setIsDrag(false)
    if (e.dataTransfer.files?.[0]) {
      if (isSecond) setFile2(e.dataTransfer.files[0])
      else setFile1(e.dataTransfer.files[0])
    }
  }

  const handleAnalyze = async () => {
    if (!file1 || (activeTab === 'comparador' && !file2)) return
    setIsAnalyzing(true)
    setResult(null)
    setChatMsgs([])
    setActiveHistId(null)

    try {
      const res = await analizarPorTipo(file1, activeTab, file2 ?? undefined)
      setResult(res)
      const newItem: HistorialItem = {
        id: `h${Date.now()}`,
        nombre: file1.name,
        tipo: activeTab,
        fecha: i.ahorita,
        estado: res.estado,
        result: res,
      }
      setHistorial(prev => [newItem, ...prev.slice(0, 9)])
    } catch (err: any) {
      alert(`${i.errorAnalizar} ${err.message}`)
    } finally {
      setIsAnalyzing(false)
    }
  }

  const handleScanFolder = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return
    setIsScanningFolder(true)

    try {
      const scanned = await escanearCarpeta(files)
      const newItems: HistorialItem[] = scanned.map((s, idx) => ({
        id: `h_scan_${Date.now()}_${idx}`,
        nombre: s.nombre,
        tipo: s.tipo,
        fecha: new Date().toLocaleDateString(),
        estado: s.estado,
        result: s.result
      }))
      setHistorial(prev => [...newItems, ...prev])
    } catch (err: any) {
      alert(`${i.errorEscanear} ${err.message}`)
    } finally {
      setIsScanningFolder(false)
    }
  }

  const reset = () => {
    setFile1(null); setFile2(null); setResult(null)
    setChatMsgs([]); setActiveHistId(null)
  }

  const loadFromHistory = (item: HistorialItem) => {
    setResult(item.result)
    setActiveTab(item.tipo as AnalisisTipo)
    setActiveHistId(item.id)
    setChatMsgs([])
    setFile1(null)
  }

  const removeFromHistory = (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    setHistorial(prev => prev.filter(h => h.id !== id))
    if (activeHistId === id) { setResult(null); setActiveHistId(null); setChatMsgs([]) }
  }

  const sendChat = () => {
    if (!chatInput.trim() || !result) return
    const q = chatInput.trim()
    setChatInput('')
    setChatMsgs(prev => [...prev, { from: 'user', text: q }])
    setIsChatTyping(true)

    setTimeout(() => {
      let reply = ''
      const texto = result.textoExtraido ?? ''
      const pregunta = q.toLowerCase()

      // Buscar línea relevante en el texto real del documento
      const lineas = texto.split('\n').map((l: string) => l.trim()).filter((l: string) => l.length > 10)
      const palavrasClave = pregunta.split(/\s+/).filter((w: string) => w.length > 3)
      const lineaRelevante = lineas.find((l: string) => palavrasClave.some((p: string) => l.toLowerCase().includes(p)))

      if (lineaRelevante) {
        reply = `${i.segunDoc} "${lineaRelevante.slice(0, 200)}"`
      } else if (result.detalles && result.detalles.length > 0) {
        // Usar los detalles reales del análisis
        const detalle = result.detalles.find((d: { tipo: string; titulo: string; desc: string }) =>
          palavrasClave.some((p: string) => d.titulo.toLowerCase().includes(p) || d.desc.toLowerCase().includes(p))
        ) || result.detalles[0]
        reply = `${detalle.titulo}: ${detalle.desc}`
      } else {
        reply = i.noInfoEspecifica
      }

      setChatMsgs(prev => [...prev, { from: 'ia', text: reply }])
      setIsChatTyping(false)
    }, 600)
  }

  const estadoColor = (e: string) => e === 'exito' ? '#22c55e' : e === 'error' ? '#ff003c' : '#f59e0b'
  const tipoIcon = (t: AnalisisTipo) => {
    if (t === 'factura') return <CheckCircle2 size={13} />
    if (t === 'banco') return <Database size={13} />
    if (t === 'contrato') return <ShieldAlert size={13} />
    if (t === 'financiero') return <FileSearch size={13} />
    return <ArrowRightLeft size={13} />
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, height: '100%', padding: '0 10px' }}>

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div style={{ flex: 1 }}>
          <h1 style={{ color: '#fff', fontSize: 24, fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
            <Sparkles size={24} style={{ color: '#8a2be2' }} />
            {i.agenteLocalDocs}
          </h1>
          <p style={{ color: '#6b7280', fontSize: 13, margin: '6px 0 0' }}>
            {i.descripcion.replace('validación,', `validación ${entidad},`).replace('100% local.', '100% local (sin IAs externas).')}
          </p>
          <div style={{ background: 'rgba(138,43,226,0.05)', borderLeft: '3px solid #8a2be2', padding: '10px 16px', borderRadius: '0 8px 8px 0', marginTop: 14, maxWidth: 760 }}>
            <p style={{ color: '#d1d5db', fontSize: 13, lineHeight: 1.5, margin: 0 }}>
              {i.descAgente}
            </p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 8, background: 'rgba(26,29,45,0.5)', borderRadius: 12, padding: 6, border: '1px solid rgba(255,255,255,0.06)' }}>
        {[
          { id: 'factura', l: i.facturas, i: <CheckCircle2 size={15}/>, c: '#00e5ff' },
          { id: 'banco', l: i.estadosCuenta, i: <Database size={15}/>, c: '#22c55e' },
          { id: 'contrato', l: i.contratos, i: <ShieldAlert size={15}/>, c: '#f59e0b' },
          { id: 'financiero', l: i.financieros, i: <FileSearch size={15}/>, c: '#ff003c' },
          { id: 'comparador', l: i.comparador, i: <ArrowRightLeft size={15}/>, c: '#8a2be2' },
        ].map(t => (
          <button key={t.id} onClick={() => { setActiveTab(t.id as AnalisisTipo); reset() }}
            style={{
              flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              padding: '10px 12px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700,
              background: activeTab === t.id ? `${t.c}12` : 'transparent',
              color: activeTab === t.id ? t.c : '#6b7280', transition: 'all 0.15s'
            }}>
            {t.i} {t.l}
          </button>
        ))}
      </div>

      {/* Cuerpo principal: 3 columnas */}
      <div style={{ display: 'grid', gridTemplateColumns: '220px 1fr 1fr', gap: 20, flex: 1, minHeight: 0 }}>

        {/* ─── Col 1: Historial ─── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <Clock size={14} style={{ color: '#8a2be2' }} />
            <span style={{ color: '#fff', fontSize: 13, fontWeight: 700 }}>{i.historial}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, overflowY: 'auto', flex: 1 }}>
            {historial.length === 0 && (
              <div style={{ color: '#4b5563', fontSize: 12, textAlign: 'center', padding: '20px 0' }}>{i.sinHistorial}</div>
            )}
            {historial.map(item => (
              <div key={item.id} onClick={() => loadFromHistory(item)}
                style={{
                  background: activeHistId === item.id ? 'rgba(138,43,226,0.1)' : 'rgba(26,29,45,0.8)',
                  border: `1px solid ${activeHistId === item.id ? 'rgba(138,43,226,0.4)' : 'rgba(255,255,255,0.05)'}`,
                  borderRadius: 10, padding: '10px 12px', cursor: 'pointer', transition: 'all 0.15s',
                  display: 'flex', flexDirection: 'column', gap: 5, position: 'relative'
                }}
                onMouseEnter={e => { if (activeHistId !== item.id) e.currentTarget.style.background = 'rgba(138,43,226,0.05)' }}
                onMouseLeave={e => { if (activeHistId !== item.id) e.currentTarget.style.background = 'rgba(26,29,45,0.8)' }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6, paddingRight: 20 }}>
                  <div style={{ color: estadoColor(item.estado), marginTop: 1, flexShrink: 0 }}>{tipoIcon(item.tipo as AnalisisTipo)}</div>
                  <span style={{ color: '#e0e0e0', fontSize: 11, fontWeight: 600, lineHeight: 1.3, wordBreak: 'break-all' }}>{item.nombre}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#4b5563', fontSize: 10 }}>{item.fecha}</span>
                  <span style={{ fontSize: 9, fontWeight: 800, color: estadoColor(item.estado), background: `${estadoColor(item.estado)}12`, padding: '2px 6px', borderRadius: 4 }}>
                    {item.estado === 'exito' ? 'OK' : item.estado === 'error' ? 'ERROR' : 'ALERTA'}
                  </span>
                </div>
                <button onClick={e => removeFromHistory(item.id, e)}
                  style={{ position: 'absolute', top: 8, right: 8, background: 'transparent', border: 'none', cursor: 'pointer', color: '#374151', padding: 2, borderRadius: 4, display: 'flex' }}
                  onMouseEnter={e => e.currentTarget.style.color = '#ff003c'}
                  onMouseLeave={e => e.currentTarget.style.color = '#374151'}
                >
                  <Trash2 size={11} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* ─── Col 2: Dropzone + Botón Analizar ─── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <SectionTitle>{i.subir}</SectionTitle>

          <div
            onDragOver={e => { e.preventDefault(); setIsDrag(true) }}
            onDragLeave={() => setIsDrag(false)}
            onDrop={e => handleDrop(e)}
            onClick={() => !file1 && fileRef.current?.click()}
            style={{
              background: isDrag ? 'rgba(138,43,226,0.08)' : (file1 ? 'rgba(34,197,94,0.05)' : 'rgba(0,0,0,0.3)'),
              border: `2px dashed ${isDrag ? '#8a2be2' : (file1 ? '#22c55e' : 'rgba(255,255,255,0.15)')}`,
              borderRadius: 16, height: activeTab === 'comparador' ? 160 : 260,
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              cursor: file1 ? 'default' : 'pointer', transition: 'all 0.2s'
            }}>
            {file1 ? (
              <div style={{ textAlign: 'center' }}>
                <FileText size={40} style={{ color: '#22c55e', margin: '0 auto 12px' }} />
                <h4 style={{ color: '#fff', fontSize: 14, margin: '0 0 6px' }}>{i.archivoCargado}</h4>
                <p style={{ color: '#9ca3af', fontSize: 12, margin: '0 0 14px' }}>{file1.name}</p>
                <button onClick={e => { e.stopPropagation(); setFile1(null); setResult(null); setChatMsgs([]) }} style={btnStyle}><X size={13}/> {i.cambiar}</button>
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: 20 }}>
                <Upload size={40} style={{ color: isDrag ? '#8a2be2' : '#6b7280', margin: '0 auto 12px', opacity: 0.6 }} />
                <h4 style={{ color: '#fff', fontSize: 15, margin: '0 0 6px' }}>{i.arrastrar}</h4>
                <p style={{ color: '#9ca3af', fontSize: 12, margin: 0 }}>{i.soportaFormatos}</p>
              </div>
            )}
            <input type="file" ref={fileRef} onChange={e => { if (e.target.files?.[0]) setFile1(e.target.files[0]) }} style={{ display: 'none' }} accept=".pdf,.png,.jpg,.jpeg,.xml" />
          </div>

          <div style={{ marginTop: 8 }}>
            <input 
              type="file" 
              ref={dirInputRef} 
              onChange={handleScanFolder} 
              style={{ display: 'none' }} 
              {...{ webkitdirectory: "", directory: "" } as any} 
            />
            <button 
              onClick={() => dirInputRef.current?.click()}
              disabled={isScanningFolder}
              style={{
                width: '100%', padding: '12px', background: 'rgba(138,43,226,0.1)', color: '#c47aff', 
                border: '1px solid rgba(138,43,226,0.3)', borderRadius: 12, fontWeight: 700, 
                cursor: isScanningFolder ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8
              }}
            >
              {isScanningFolder ? <Loader2 size={16} className="animate-spin" /> : <Database size={16} />}
              {isScanningFolder ? i.escaneandoMultiples : i.autoEscanear}
            </button>
          </div>

          {activeTab === 'comparador' && (
            <div
              onDragOver={e => e.preventDefault()}
              onDrop={e => handleDrop(e, true)}
              onClick={() => !file2 && file2Ref.current?.click()}
              style={{
                background: file2 ? 'rgba(34,197,94,0.05)' : 'rgba(0,0,0,0.3)',
                border: `2px dashed ${file2 ? '#22c55e' : 'rgba(255,255,255,0.15)'}`,
                borderRadius: 16, height: 140,
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                cursor: file2 ? 'default' : 'pointer', transition: 'all 0.2s'
              }}>
              {file2 ? (
                <div style={{ textAlign: 'center' }}>
                  <FileText size={28} style={{ color: '#22c55e', margin: '0 auto 10px' }} />
                  <p style={{ color: '#9ca3af', fontSize: 12, margin: '0 0 10px' }}>{file2.name}</p>
                  <button onClick={e => { e.stopPropagation(); setFile2(null); setResult(null) }} style={{...btnStyle, padding: '4px 8px'}}><X size={13}/> {i.cambiar}</button>
                </div>
              ) : (
                <div style={{ textAlign: 'center' }}>
                  <h4 style={{ color: '#fff', fontSize: 13, margin: '0 0 6px' }}>{i.arrastraSegundo}</h4>
                  <p style={{ color: '#9ca3af', fontSize: 11, margin: 0 }}>{i.paraComparar}</p>
                </div>
              )}
              <input type="file" ref={file2Ref} onChange={e => { if (e.target.files?.[0]) setFile2(e.target.files[0]) }} style={{ display: 'none' }} accept=".pdf,.png,.jpg,.jpeg,.xml" />
            </div>
          )}

          <button onClick={handleAnalyze} disabled={!file1 || (activeTab === 'comparador' && !file2) || isAnalyzing}
            style={{
              padding: '15px', background: (!file1 || (activeTab === 'comparador' && !file2)) ? 'rgba(255,255,255,0.05)' : 'linear-gradient(90deg, #00e5ff, #8a2be2)',
              color: (!file1 || (activeTab === 'comparador' && !file2)) ? '#6b7280' : '#000',
              border: 'none', borderRadius: 12, fontSize: 14, fontWeight: 800, cursor: (!file1 || (activeTab === 'comparador' && !file2)) ? 'not-allowed' : 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 6
            }}>
            {isAnalyzing ? <><Loader2 size={17} className="animate-spin" /> {i.procesandoLocal}</> : <><Zap size={17} /> {i.iniciarAnalisis}</>}
          </button>

          {activeHistId && (
            <div style={{ background: 'rgba(138,43,226,0.06)', border: '1px solid rgba(138,43,226,0.2)', borderRadius: 10, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 8 }}>
              <ChevronRight size={14} style={{ color: '#8a2be2' }} />
              <span style={{ color: '#9ca3af', fontSize: 12 }}>{i.mostrandoHistorial}</span>
            </div>
          )}
        </div>

        {/* ─── Col 3: Resultados + Chat ─── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minHeight: 0 }}>
          <SectionTitle>{i.resultado}</SectionTitle>

          {/* Panel de resultados */}
          <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 14, padding: 20, overflowY: 'auto', flex: result ? '0 0 auto' : 1 }}>
            {!isAnalyzing && !result && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', opacity: 0.5, padding: '30px 0' }}>
                <Sparkles size={42} style={{ color: '#8a2be2', marginBottom: 14 }} />
                <h4 style={{ color: '#fff', fontSize: 15, margin: '0 0 8px' }}>{i.esperandoDoc}</h4>
                <p style={{ color: '#9ca3af', fontSize: 12, maxWidth: 260, lineHeight: 1.5 }}>
                  {i.subeDocChat}
                </p>
              </div>
            )}

            {isAnalyzing && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '30px 0' }}>
                <div style={{ position: 'relative', width: 70, height: 70, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                  <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 2, ease: 'linear' }}
                    style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: '3px solid transparent', borderTopColor: '#00e5ff', borderRightColor: '#8a2be2' }} />
                  <Sparkles size={28} style={{ color: '#fff' }} />
                </div>
                <h4 style={{ color: '#fff', fontSize: 15, margin: '0 0 6px' }}>{i.analizando}</h4>
                <p style={{ color: '#9ca3af', fontSize: 12, margin: 0 }}>{i.aplicandoAlgoritmos}</p>
              </div>
            )}

            {result && !isAnalyzing && (
              <AnimatePresence>
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div style={{
                    background: result.estado === 'exito' ? 'rgba(34,197,94,0.1)' : result.estado === 'error' ? 'rgba(255,0,60,0.1)' : 'rgba(245,158,11,0.1)',
                    border: `1px solid ${result.estado === 'exito' ? 'rgba(34,197,94,0.3)' : result.estado === 'error' ? 'rgba(255,0,60,0.3)' : 'rgba(245,158,11,0.3)'}`,
                    borderRadius: 12, padding: 16
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                      {result.estado === 'exito' && <CheckCircle2 size={20} style={{ color: '#22c55e' }} />}
                      {result.estado === 'error' && <AlertTriangle size={20} style={{ color: '#ff003c' }} />}
                      {result.estado === 'advertencia' && <AlertTriangle size={20} style={{ color: '#f59e0b' }} />}
                      <h3 style={{ color: '#fff', fontSize: 14, margin: 0 }}>{result.titulo}</h3>
                    </div>
                    <p style={{ color: '#d1d5db', fontSize: 13, margin: 0, lineHeight: 1.5 }}>{result.resumen}</p>
                  </div>

                  <div>
                    <h4 style={{ color: '#9ca3af', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', margin: '0 0 10px' }}>{i.hallazgos}</h4>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {result.detalles.map((d, i) => {
                        const col = d.tipo === 'error' ? '#ff003c' : d.tipo === 'warning' ? '#f59e0b' : d.tipo === 'success' ? '#22c55e' : '#00e5ff'
                        const bg = d.tipo === 'error' ? 'rgba(255,0,60,0.05)' : d.tipo === 'warning' ? 'rgba(245,158,11,0.05)' : d.tipo === 'success' ? 'rgba(34,197,94,0.05)' : 'rgba(0,229,255,0.05)'
                        return (
                          <div key={i} style={{ background: bg, borderLeft: `3px solid ${col}`, padding: '10px 14px', borderRadius: '0 8px 8px 0' }}>
                            <h5 style={{ color: '#fff', fontSize: 12, margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: 6 }}>
                              {d.tipo === 'error' ? <X size={13} style={{color: col}}/> : d.tipo === 'success' ? <CheckCircle2 size={13} style={{color: col}}/> : <Info size={13} style={{color: col}}/>}
                              {d.titulo}
                            </h5>
                            <p style={{ color: '#9ca3af', fontSize: 11, margin: 0, lineHeight: 1.5 }}>{d.desc}</p>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </motion.div>
              </AnimatePresence>
            )}
          </div>

          {/* Chat con el documento */}
          {result && !isAnalyzing && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
              style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, background: 'rgba(10,12,16,0.6)', border: '1px solid rgba(138,43,226,0.2)', borderRadius: 14 }}>
              {/* Chat header */}
              <div style={{ padding: '12px 16px', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Bot size={16} style={{ color: '#8a2be2' }} />
                <span style={{ color: '#fff', fontWeight: 700, fontSize: 13 }}>{i.chatDoc}</span>
                <span style={{ color: '#4b5563', fontSize: 11, marginLeft: 4 }}>{i.hazmePregunta}</span>
              </div>

              {/* Mensajes */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                {chatMsgs.length === 0 && (
                  <div style={{ color: '#4b5563', fontSize: 12, textAlign: 'center', padding: '16px 0', lineHeight: 1.6 }}>
                    {i.preguntameAlgo}<br/>
                    <span style={{ fontSize: 11 }}>{i.ejPreguntas}</span>
                  </div>
                )}
                {chatMsgs.map((msg, i) => (
                  <div key={i} style={{ display: 'flex', gap: 8, justifyContent: msg.from === 'user' ? 'flex-end' : 'flex-start' }}>
                    {msg.from === 'ia' && (
                      <div style={{ width: 26, height: 26, borderRadius: '50%', background: 'rgba(138,43,226,0.15)', border: '1px solid rgba(138,43,226,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 2 }}>
                        <Bot size={13} style={{ color: '#8a2be2' }} />
                      </div>
                    )}
                    <div style={{
                      maxWidth: '80%', padding: '9px 13px', borderRadius: msg.from === 'user' ? '12px 12px 4px 12px' : '12px 12px 12px 4px',
                      background: msg.from === 'user' ? 'rgba(0,229,255,0.1)' : 'rgba(138,43,226,0.08)',
                      border: `1px solid ${msg.from === 'user' ? 'rgba(0,229,255,0.2)' : 'rgba(138,43,226,0.15)'}`,
                      color: '#e0e0e0', fontSize: 12, lineHeight: 1.5
                    }}>
                      {msg.text}
                    </div>
                    {msg.from === 'user' && (
                      <div style={{ width: 26, height: 26, borderRadius: '50%', background: 'rgba(0,229,255,0.1)', border: '1px solid rgba(0,229,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 2 }}>
                        <User size={13} style={{ color: '#00e5ff' }} />
                      </div>
                    )}
                  </div>
                ))}
                {isChatTyping && (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <div style={{ width: 26, height: 26, borderRadius: '50%', background: 'rgba(138,43,226,0.15)', border: '1px solid rgba(138,43,226,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Bot size={13} style={{ color: '#8a2be2' }} />
                    </div>
                    <div style={{ background: 'rgba(138,43,226,0.08)', border: '1px solid rgba(138,43,226,0.15)', borderRadius: '12px 12px 12px 4px', padding: '10px 14px', display: 'flex', gap: 4 }}>
                      {[0,1,2].map(j => (
                        <motion.div key={j} animate={{ y: [0, -4, 0] }} transition={{ repeat: Infinity, duration: 0.6, delay: j * 0.15 }}
                          style={{ width: 5, height: 5, borderRadius: '50%', background: '#8a2be2' }} />
                      ))}
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Input del chat */}
              <div style={{ padding: '12px 14px', borderTop: '1px solid rgba(255,255,255,0.05)', display: 'flex', gap: 8 }}>
                <input
                  value={chatInput}
                  onChange={e => setChatInput(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && sendChat()}
                  placeholder={i.chatPlaceholder}
                  style={{
                    flex: 1, background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.08)',
                    borderRadius: 8, padding: '9px 12px', color: '#fff', fontSize: 12, outline: 'none'
                  }}
                />
                <button onClick={sendChat} disabled={!chatInput.trim() || isChatTyping}
                  style={{
                    background: chatInput.trim() ? 'linear-gradient(135deg, #8a2be2, #00e5ff)' : 'rgba(255,255,255,0.05)',
                    border: 'none', borderRadius: 8, padding: '9px 14px', cursor: chatInput.trim() ? 'pointer' : 'not-allowed',
                    color: chatInput.trim() ? '#000' : '#374151', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12
                  }}>
                  <Send size={14} /> {i.enviar}
                </button>
              </div>
            </motion.div>
          )}
        </div>

      </div>
    </div>
  )
}
