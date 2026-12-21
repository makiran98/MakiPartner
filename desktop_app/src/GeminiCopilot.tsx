import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import {
  X, Sparkles, Send, Bot, Building2, Key, CheckCircle2,
  AlertTriangle, Copy, Loader2, HelpCircle, ExternalLink, Trash2
} from 'lucide-react'
import {
  getGeminiApiKey,
  setGeminiApiKey,
  removeGeminiApiKey,
  testGeminiApiKey,
  consultarGemini,
  auditarEmpresaConGemini
} from './services/geminiAi'
import { useEmpresas } from './context/EmpresasContext'
import { copyToClipboard } from './utils/clipboard'
import { compilarContextoFinancieroSenior } from './services/seniorFinancialContext'

type CopilotTab = 'chat' | 'auditoria' | 'config'

interface Message {
  id: string
  sender: 'user' | 'gemini'
  text: string
  timestamp: string
}

export default function GeminiCopilot({ onClose }: { onClose: () => void }) {
  const [activeTab, setActiveTab] = useState<CopilotTab>('chat')
  const { empresas, activeEmpresaId } = useEmpresas()

  // Estado API Key
  const [apiKey, setApiKey] = useState('')
  const [isConfigured, setIsConfigured] = useState(false)
  const [testingKey, setTestingKey] = useState(false)
  const [keyFeedback, setKeyFeedback] = useState<{ msg: string; type: 'success' | 'error' } | null>(null)
  const [showKey, setShowKey] = useState(false)

  // Estado Chat
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      sender: 'gemini',
      text: '¡Hola! Soy tu Copiloto Contable y Fiscal impulsado por Google Gemini. Puedo auditar tus empresas, resolver dudas tributarias, calcular retenciones o revisar normativas del SRI, SAT, SUNAT, DIAN e IRS. ¿En qué te ayudo hoy?',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }
  ])
  const [inputText, setInputText] = useState('')
  const [isGenerating, setIsGenerating] = useState(false)

  // Estado Auditoría
  const [selectedEmpresaId, setSelectedEmpresaId] = useState<string>(activeEmpresaId ? String(activeEmpresaId) : '')
  const [auditReport, setAuditReport] = useState<string>('')
  const [isAuditing, setIsAuditing] = useState(false)
  const [copiedReport, setCopiedReport] = useState(false)

  useEffect(() => {
    const key = getGeminiApiKey()
    setApiKey(key)
    setIsConfigured(!!key && key.length > 15)
  }, [])

  useEffect(() => {
    if (activeEmpresaId && !selectedEmpresaId) {
      setSelectedEmpresaId(String(activeEmpresaId))
    }
  }, [activeEmpresaId, selectedEmpresaId])

  // Guardar y probar API Key
  const handleSaveAndTestKey = async () => {
    if (!apiKey.trim()) {
      setKeyFeedback({ msg: 'Ingresa una API Key válida.', type: 'error' })
      return
    }

    setTestingKey(true)
    setKeyFeedback(null)

    const test = await testGeminiApiKey(apiKey.trim())
    setTestingKey(false)

    if (test.ok) {
      setGeminiApiKey(apiKey.trim())
      setIsConfigured(true)
      setKeyFeedback({ msg: '¡Conexión exitosa con Google Gemini! Clave guardada de forma segura.', type: 'success' })
      setTimeout(() => setKeyFeedback(null), 4000)
    } else {
      setKeyFeedback({ msg: test.error || 'La clave ingresada no es válida.', type: 'error' })
    }
  }

  const handleRemoveKey = () => {
    removeGeminiApiKey()
    setApiKey('')
    setIsConfigured(false)
    setKeyFeedback({ msg: 'Clave eliminada.', type: 'success' })
    setTimeout(() => setKeyFeedback(null), 2500)
  }

  // Enviar mensaje al chat
  const handleSendMessage = async (customPrompt?: string) => {
    const textToSend = (customPrompt || inputText).trim()
    if (!textToSend || isGenerating) return

    if (!isConfigured) {
      setActiveTab('config')
      setKeyFeedback({ msg: 'Por favor configura tu API Key de Gemini primero.', type: 'error' })
      return
    }

    const userMsg: Message = {
      id: Date.now().toString(),
      sender: 'user',
      text: textToSend,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }

    setMessages(prev => [...prev, userMsg])
    setInputText('')
    setIsGenerating(true)

    // Contexto financiero y contable en tiempo real de la empresa auditada (Fase 3)
    let context: string | undefined = undefined
    const empId = selectedEmpresaId || activeEmpresaId
    if (empId) {
      try {
        context = await compilarContextoFinancieroSenior(empId)
      } catch (err) {
        console.warn('Error compilando contexto financiero:', err)
      }
    }

    const result = await consultarGemini(textToSend, context)
    setIsGenerating(false)

    const botMsg: Message = {
      id: (Date.now() + 1).toString(),
      sender: 'gemini',
      text: result.respuesta || `⚠ ${result.error || 'No se pudo obtener respuesta.'}`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }

    setMessages(prev => [...prev, botMsg])
  }

  // Ejecutar auditoría de empresa
  const handleAuditarEmpresa = async () => {
    if (!selectedEmpresaId) return
    const emp = empresas.find(e => String(e.id) === selectedEmpresaId)
    if (!emp) return

    if (!isConfigured) {
      setActiveTab('config')
      setKeyFeedback({ msg: 'Por favor configura tu API Key de Gemini primero.', type: 'error' })
      return
    }

    setIsAuditing(true)
    setAuditReport('')

    const result = await auditarEmpresaConGemini(
      {
        nombre: emp.nombre,
        ruc: emp.ruc,
        tipo: emp.tipo,
        regimen: (emp as any).regimen,
        sector: (emp as any).sector,
        obligadoContabilidad: (emp as any).obligadoContabilidad
      },
      {
        facturasPendientes: (emp as any).pendientes || 0,
        totalIngresos: 0,
        totalGastos: 0
      }
    )

    setIsAuditing(false)
    if (result.informe) {
      setAuditReport(result.informe)
    } else {
      setAuditReport(`⚠ Error al auditar: ${result.error || 'No se pudo generar el informe.'}`)
    }
  }

  const QUICK_PROMPTS = [
    '¿Cómo aplico la retención en la fuente a servicios profesionales?',
    '¿Qué gastos son 100% deducibles para el impuesto a la renta?',
    'Explícame las sanciones por presentar declaraciones con retraso',
    'Consejos para conciliar cuentas bancarias con discrepancias'
  ]

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 99999,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(8px)',
      fontFamily: "'Inter', system-ui, sans-serif"
    }}>
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        style={{
          width: '94%', maxWidth: 780, height: '85vh', maxHeight: 720,
          background: '#0d101a', border: '1px solid rgba(138,43,226,0.3)',
          borderRadius: 20, display: 'flex', flexDirection: 'column',
          boxShadow: '0 25px 70px rgba(0,0,0,0.8), 0 0 40px rgba(138,43,226,0.15)',
          overflow: 'hidden'
        }}
      >
        {/* HEADER */}
        <div style={{
          padding: '16px 22px', borderBottom: '1px solid rgba(255,255,255,0.08)',
          background: 'linear-gradient(90deg, rgba(24,27,45,0.9), rgba(15,18,30,0.9))',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{
              width: 38, height: 38, borderRadius: 12,
              background: 'linear-gradient(135deg, #00e5ff, #8a2be2)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 0 15px rgba(0,229,255,0.4)'
            }}>
              <Sparkles size={20} style={{ color: '#fff' }} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <h2 style={{ color: '#fff', fontSize: 16, fontWeight: 800, margin: 0 }}>Copiloto Gemini AI</h2>
                <span style={{
                  fontSize: 10, padding: '2px 8px', borderRadius: 99, fontWeight: 700,
                  background: isConfigured ? 'rgba(34,197,94,0.15)' : 'rgba(245,158,11,0.15)',
                  color: isConfigured ? '#22c55e' : '#f59e0b',
                  border: `1px solid ${isConfigured ? 'rgba(34,197,94,0.3)' : 'rgba(245,158,11,0.3)'}`
                }}>
                  {isConfigured ? '● Conectado (Gemini 2.5 Flash)' : '○ Sin API Key'}
                </span>
              </div>
              <p style={{ color: '#6b7280', fontSize: 11.5, margin: '2px 0 0' }}>
                Asistente experto en contabilidad, auditoría fiscal y normativas tributarias
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            style={{
              background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
              color: '#9ca3af', width: 32, height: 32, borderRadius: 8,
              display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer'
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* PESTAÑAS */}
        <div style={{
          display: 'flex', gap: 6, padding: '10px 20px',
          background: 'rgba(0,0,0,0.25)', borderBottom: '1px solid rgba(255,255,255,0.05)'
        }}>
          <button
            onClick={() => setActiveTab('chat')}
            style={{
              padding: '8px 14px', borderRadius: 8, border: 'none',
              background: activeTab === 'chat' ? 'rgba(0,229,255,0.15)' : 'transparent',
              color: activeTab === 'chat' ? '#00e5ff' : '#9ca3af',
              fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: 6
            }}
          >
            <Bot size={14} /> Asesor Fiscal Chat
          </button>

          <button
            onClick={() => setActiveTab('auditoria')}
            style={{
              padding: '8px 14px', borderRadius: 8, border: 'none',
              background: activeTab === 'auditoria' ? 'rgba(138,43,226,0.2)' : 'transparent',
              color: activeTab === 'auditoria' ? '#c084fc' : '#9ca3af',
              fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: 6
            }}
          >
            <Building2 size={14} /> Auditor de Empresas
          </button>

          <button
            onClick={() => setActiveTab('config')}
            style={{
              padding: '8px 14px', borderRadius: 8, border: 'none',
              background: activeTab === 'config' ? 'rgba(255,255,255,0.1)' : 'transparent',
              color: activeTab === 'config' ? '#fff' : '#9ca3af',
              fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto'
            }}
          >
            <Key size={14} /> Configurar API Key
          </button>
        </div>

        {/* CONTENIDO DE PESTAÑAS */}
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>

          {/* ─── PESTAÑA 1: CHAT ASESOR ─── */}
          {activeTab === 'chat' && (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, padding: 18 }}>
              {/* LISTA DE MENSAJES */}
              <div style={{
                flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column',
                gap: 14, paddingRight: 6
              }}>
                {messages.map(msg => (
                  <div
                    key={msg.id}
                    style={{
                      display: 'flex',
                      justifyContent: msg.sender === 'user' ? 'flex-end' : 'flex-start',
                      gap: 8
                    }}
                  >
                    {msg.sender === 'gemini' && (
                      <div style={{
                        width: 28, height: 28, borderRadius: 8,
                        background: 'linear-gradient(135deg, #00e5ff, #8a2be2)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        flexShrink: 0, marginTop: 4
                      }}>
                        <Sparkles size={14} style={{ color: '#fff' }} />
                      </div>
                    )}
                    <div style={{
                      maxWidth: '82%',
                      background: msg.sender === 'user'
                        ? 'linear-gradient(90deg, #0055ff, #00aaff)'
                        : 'rgba(26,29,45,0.85)',
                      color: msg.sender === 'user' ? '#fff' : '#e2e8f0',
                      padding: '12px 16px',
                      borderRadius: msg.sender === 'user' ? '14px 14px 2px 14px' : '14px 14px 14px 2px',
                      border: msg.sender === 'user' ? 'none' : '1px solid rgba(255,255,255,0.08)',
                      fontSize: 13, lineHeight: 1.6, whiteSpace: 'pre-wrap'
                    }}>
                      {msg.text}
                      <div style={{
                        fontSize: 9.5, opacity: 0.6, textAlign: 'right', marginTop: 4
                      }}>
                        {msg.timestamp}
                      </div>
                    </div>
                  </div>
                ))}

                {isGenerating && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#00e5ff', fontSize: 12, fontStyle: 'italic' }}>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Gemini está analizando la normativa y calculando...</span>
                  </div>
                )}
              </div>

              {/* PROMPTS RÁPIDOS */}
              <div style={{ display: 'flex', gap: 6, overflowX: 'auto', padding: '10px 0', flexShrink: 0 }}>
                {QUICK_PROMPTS.map((qp, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleSendMessage(qp)}
                    disabled={isGenerating}
                    style={{
                      background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
                      color: '#94a3b8', borderRadius: 99, padding: '5px 12px', fontSize: 11,
                      whiteSpace: 'nowrap', cursor: 'pointer', transition: 'all 0.15s'
                    }}
                    onMouseEnter={e => (e.currentTarget.style.borderColor = '#00e5ff')}
                    onMouseLeave={e => (e.currentTarget.style.borderColor = 'rgba(255,255,255,0.08)')}
                  >
                    {qp}
                  </button>
                ))}
              </div>

              {/* INPUT DE ENVÍO */}
              <form
                onSubmit={e => { e.preventDefault(); handleSendMessage() }}
                style={{ display: 'flex', gap: 8, flexShrink: 0 }}
              >
                <input
                  type="text"
                  placeholder="Escribe tu consulta tributaria o contable para Gemini..."
                  value={inputText}
                  onChange={e => setInputText(e.target.value)}
                  disabled={isGenerating}
                  style={{
                    flex: 1, padding: '12px 16px', borderRadius: 12,
                    background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.12)',
                    color: '#fff', fontSize: 13, outline: 'none'
                  }}
                />
                <button
                  type="submit"
                  disabled={isGenerating || !inputText.trim()}
                  style={{
                    padding: '0 20px', borderRadius: 12, border: 'none',
                    background: 'linear-gradient(90deg, #00e5ff, #8a2be2)',
                    color: '#fff', fontWeight: 700, fontSize: 13,
                    cursor: (isGenerating || !inputText.trim()) ? 'not-allowed' : 'pointer',
                    display: 'flex', alignItems: 'center', gap: 6,
                    opacity: (isGenerating || !inputText.trim()) ? 0.5 : 1
                  }}
                >
                  <Send size={15} /> Enviar
                </button>
              </form>
            </div>
          )}

          {/* ─── PESTAÑA 2: AUDITOR DE EMPRESAS ─── */}
          {activeTab === 'auditoria' && (
            <div style={{ flex: 1, overflowY: 'auto', padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{
                background: 'rgba(138,43,226,0.08)', border: '1px solid rgba(138,43,226,0.25)',
                borderRadius: 12, padding: '14px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                flexWrap: 'wrap', gap: 12
              }}>
                <div>
                  <div style={{ color: '#c084fc', fontSize: 13, fontWeight: 800 }}>Seleccionar Empresa a Auditar</div>
                  <p style={{ color: '#9ca3af', fontSize: 11.5, margin: '2px 0 0' }}>
                    Gemini evaluará cumplimiento, obligaciones pendientes y sugerencias de optimización fiscal
                  </p>
                </div>

                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <select
                    value={selectedEmpresaId}
                    onChange={e => setSelectedEmpresaId(e.target.value)}
                    style={{
                      background: '#121522', border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff', padding: '9px 14px', borderRadius: 8, fontSize: 13, outline: 'none'
                    }}
                  >
                    <option value="">-- Elige una empresa --</option>
                    {empresas.map(emp => (
                      <option key={emp.id} value={emp.id}>
                        {emp.nombre} ({emp.ruc})
                      </option>
                    ))}
                  </select>

                  <button
                    onClick={handleAuditarEmpresa}
                    disabled={isAuditing || !selectedEmpresaId}
                    style={{
                      padding: '9px 16px', borderRadius: 8, border: 'none',
                      background: 'linear-gradient(90deg, #8a2be2, #00aaff)',
                      color: '#fff', fontSize: 13, fontWeight: 700,
                      cursor: (isAuditing || !selectedEmpresaId) ? 'not-allowed' : 'pointer',
                      display: 'flex', alignItems: 'center', gap: 8,
                      opacity: (isAuditing || !selectedEmpresaId) ? 0.5 : 1
                    }}
                  >
                    {isAuditing ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
                    <span>{isAuditing ? 'Auditando...' : 'Iniciar Auditoría'}</span>
                  </button>
                </div>
              </div>

              {/* RESULTADO DE AUDITORÍA */}
              {auditReport && (
                <div style={{
                  background: 'rgba(26,29,45,0.7)', border: '1px solid rgba(0,229,255,0.2)',
                  borderRadius: 14, padding: 20, position: 'relative'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <div style={{ color: '#00e5ff', fontSize: 12, fontWeight: 800, textTransform: 'uppercase' }}>
                      Informe de Auditoría Generado por Gemini AI
                    </div>
                    <button
                      onClick={() => {
                        copyToClipboard(auditReport)
                        setCopiedReport(true)
                        setTimeout(() => setCopiedReport(false), 2000)
                      }}
                      style={{
                        background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)',
                        color: copiedReport ? '#22c55e' : '#9ca3af', padding: '5px 10px',
                        borderRadius: 6, fontSize: 11, fontWeight: 600, cursor: 'pointer',
                        display: 'flex', alignItems: 'center', gap: 5
                      }}
                    >
                      {copiedReport ? <CheckCircle2 size={13} /> : <Copy size={13} />}
                      <span>{copiedReport ? '¡Copiado!' : 'Copiar Informe'}</span>
                    </button>
                  </div>

                  <div style={{
                    color: '#e2e8f0', fontSize: 13, lineHeight: 1.7,
                    whiteSpace: 'pre-wrap', maxHeight: 380, overflowY: 'auto'
                  }}>
                    {auditReport}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ─── PESTAÑA 3: CONFIGURACIÓN DE API KEY ─── */}
          {activeTab === 'config' && (
            <div style={{ flex: 1, overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div style={{
                background: 'rgba(0,229,255,0.04)', border: '1px solid rgba(0,229,255,0.18)',
                borderRadius: 14, padding: 18
              }}>
                <h3 style={{ color: '#00e5ff', fontSize: 15, fontWeight: 800, margin: '0 0 6px', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Key size={16} /> Clave API de Google Gemini (Gratis)
                </h3>
                <p style={{ color: '#9ca3af', fontSize: 12.5, lineHeight: 1.6, margin: 0 }}>
                  Para utilizar el copiloto con máxima potencia, introduce tu propia clave de Google AI Studio.
                  Es <strong style={{ color: '#fff' }}>100% gratuita</strong>, ofrece miles de consultas al día y garantiza que tus datos no tienen costo adicional de servidor.
                </p>
              </div>

              <div>
                <label style={{ display: 'block', color: '#cbd5e1', fontSize: 12, fontWeight: 700, marginBottom: 8 }}>
                  Google AI Studio API Key (Gemini)
                </label>
                <div style={{ display: 'flex', gap: 10 }}>
                  <input
                    type={showKey ? 'text' : 'password'}
                    placeholder="AIzaSy..."
                    value={apiKey}
                    onChange={e => setApiKey(e.target.value)}
                    style={{
                      flex: 1, padding: '12px 14px', borderRadius: 10,
                      background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.15)',
                      color: '#fff', fontSize: 13, outline: 'none'
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey(v => !v)}
                    style={{
                      padding: '0 14px', background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.1)', color: '#9ca3af',
                      borderRadius: 10, cursor: 'pointer', fontSize: 12
                    }}
                  >
                    {showKey ? 'Ocultar' : 'Mostrar'}
                  </button>
                </div>
              </div>

              {keyFeedback && (
                <div style={{
                  padding: '10px 14px', borderRadius: 8, fontSize: 12.5, fontWeight: 600,
                  display: 'flex', alignItems: 'center', gap: 8,
                  background: keyFeedback.type === 'success' ? 'rgba(34,197,94,0.1)' : 'rgba(255,0,60,0.1)',
                  color: keyFeedback.type === 'success' ? '#22c55e' : '#ff4d4f',
                  border: `1px solid ${keyFeedback.type === 'success' ? 'rgba(34,197,94,0.3)' : 'rgba(255,0,60,0.3)'}`
                }}>
                  {keyFeedback.type === 'success' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                  <span>{keyFeedback.msg}</span>
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 4 }}>
                <button
                  onClick={handleSaveAndTestKey}
                  disabled={testingKey || !apiKey.trim()}
                  style={{
                    flex: 2, padding: '12px 20px', borderRadius: 10, border: 'none',
                    background: 'linear-gradient(90deg, #00e5ff, #8a2be2)',
                    color: '#fff', fontSize: 13, fontWeight: 800,
                    cursor: (testingKey || !apiKey.trim()) ? 'not-allowed' : 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8
                  }}
                >
                  {testingKey ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                  <span>{testingKey ? 'Verificando con Google...' : 'Guardar y Probar Conexión'}</span>
                </button>

                {isConfigured && (
                  <button
                    onClick={handleRemoveKey}
                    style={{
                      padding: '12px 16px', borderRadius: 10,
                      background: 'rgba(255,0,60,0.1)', border: '1px solid rgba(255,0,60,0.25)',
                      color: '#ff4d4f', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                      display: 'flex', alignItems: 'center', gap: 6
                    }}
                  >
                    <Trash2 size={15} /> Eliminar
                  </button>
                )}
              </div>

              {/* GUÍA RÁPIDA DE OBTENCIÓN */}
              <div style={{
                marginTop: 'auto', background: 'rgba(255,255,255,0.02)',
                border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 16
              }}>
                <div style={{ color: '#94a3b8', fontSize: 12, fontWeight: 700, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <HelpCircle size={14} /> ¿Cómo obtener tu clave gratuita en 30 segundos?
                </div>
                <ol style={{ color: '#64748b', fontSize: 12, lineHeight: 1.6, paddingLeft: 18, margin: 0 }}>
                  <li>Entra en <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" style={{ color: '#00aaff', textDecoration: 'none', fontWeight: 600 }}>Google AI Studio (aistudio.google.com) <ExternalLink size={11} style={{ display: 'inline' }} /></a> con tu cuenta de Google.</li>
                  <li>Haz clic en el botón azul <strong>"Create API key"</strong>.</li>
                  <li>Selecciona tu proyecto <strong>makipartner</strong> o crea una clave rápida.</li>
                  <li>Copia la clave resultante y pégala arriba.</li>
                </ol>
              </div>
            </div>
          )}

        </div>
      </motion.div>
    </div>
  )
}
