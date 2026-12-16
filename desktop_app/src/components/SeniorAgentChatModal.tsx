import { useState, useEffect, useRef } from 'react'
import {
  Sparkles, Send, X, Bot, User, BookOpen, Loader2
} from 'lucide-react'
import {
  obtenerContextoEmpresaVivo,
  procesarConsultaCpa,
  type MensajeChatAdvisor,
  type ContextoEmpresaVivo
} from '../services/seniorAiAdvisor'

interface SeniorAgentChatModalProps {
  empresaId: string | number
  onClose?: () => void
  embedded?: boolean
}

const PREGUNTAS_RAPIDAS = [
  '📊 ¿Cuál es mi posición fiscal y bancaria hoy?',
  '💼 ¿Qué porcentaje debo retener en honorarios profesionales?',
  '🛑 ¿Qué pasa si pago una factura de más de $1,000 en efectivo?',
  '🏷️ ¿Cuál es la diferencia entre RIMPE Emprendedor y Negocio Popular?',
  '👥 ¿Cómo se calculan las provisiones del IESS y 13ro/14to?',
  '🚗 ¿Cómo se deduce la compra de un vehículo para la empresa?'
]

export default function SeniorAgentChatModal({ empresaId, onClose, embedded = false }: SeniorAgentChatModalProps) {
  const [contexto, setContexto] = useState<ContextoEmpresaVivo | null>(null)
  const [_loadingContexto, setLoadingContexto] = useState(true)
  const [mensajes, setMensajes] = useState<MensajeChatAdvisor[]>([])
  const [inputTexto, setInputTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const chatEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    cargarContextoInicial()
  }, [empresaId])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [mensajes])

  const cargarContextoInicial = async () => {
    setLoadingContexto(true)
    try {
      const ctx = await obtenerContextoEmpresaVivo(empresaId)
      setContexto(ctx)

      // Mensaje de bienvenida inicial
      setMensajes([
        {
          id: 'bienvenida',
          emisor: 'agente',
          texto: `Hola, soy tu **Copiloto Contable**. Estoy trabajando con la empresa seleccionada **${ctx.nombre}** (RUC: \`${ctx.ruc}\`).\n\n` +
                 `El movimiento neto registrado en cuentas bancarias este mes es **${ctx.saldoBancos.toFixed(2)}** (no equivale a un saldo conciliado). La posición de IVA es: **${ctx.ivaPosicion}**.\n\n` +
                 `¿En qué puedo orientarte hoy? Puedes consultarme sobre retenciones, deducibilidad de gastos, obligaciones IESS, bancarización o pedirme un dictamen rápido.`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ])
    } catch (e) {
      console.warn('Error cargando contexto en chat:', e)
    } finally {
      setLoadingContexto(false)
    }
  }

  const handleEnviarMensaje = async (texto: string) => {
    const query = texto.trim()
    if (!query || !contexto || enviando) return

    const nuevoMsgUsuario: MensajeChatAdvisor = {
      id: `u-${Date.now()}`,
      emisor: 'usuario',
      texto: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }

    setMensajes(prev => [...prev, nuevoMsgUsuario])
    setInputTexto('')
    setEnviando(true)

    try {
      const res = await procesarConsultaCpa(query, contexto)
      const nuevoMsgAgente: MensajeChatAdvisor = {
        id: `a-${Date.now()}`,
        emisor: 'agente',
        texto: res.respuesta,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        fuenteLegal: res.fuenteLegal,
        accionSugerida: res.accionSugerida
      }
      setMensajes(prev => [...prev, nuevoMsgAgente])
    } catch (e: any) {
      setMensajes(prev => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          emisor: 'agente',
          texto: `Disculpa, ocurrió un error al analizar la consulta: ${e.message}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ])
    } finally {
      setEnviando(false)
    }
  }

  const chatCard = (
    <div style={{
      background: 'linear-gradient(135deg, #0f111a, #131726)',
      border: '1px solid rgba(0,229,255,0.35)', borderRadius: 16,
      width: '100%', height: embedded ? '680px' : '88vh', maxWidth: embedded ? '100%' : 760,
      boxShadow: embedded ? 'none' : '0 30px 90px rgba(0,0,0,0.8), 0 0 50px rgba(0,229,255,0.15)',
      display: 'flex', flexDirection: 'column', overflow: 'hidden'
    }}>
      {/* ─── HEADER ─── */}
      <div style={{
        padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.08)',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        background: 'rgba(15,17,26,0.6)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{
            width: 40, height: 40, borderRadius: 12,
            background: 'linear-gradient(135deg, rgba(0,229,255,0.2), rgba(138,43,226,0.3))',
            border: '1px solid rgba(0,229,255,0.4)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 0 15px rgba(0,229,255,0.25)'
          }}>
            <Bot size={22} color="#00e5ff" />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h3 style={{ fontSize: 15, fontWeight: 800, color: '#fff', margin: 0 }}>
                Copiloto Consultor IA — Contador CPA
              </h3>
              <span style={{ fontSize: 9, fontWeight: 800, background: 'rgba(34,197,94,0.15)', color: '#22c55e', border: '1px solid rgba(34,197,94,0.3)', padding: '2px 8px', borderRadius: 99 }}>
                ● EN LÍNEA
              </span>
            </div>
            <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>
              {contexto ? (
                <span>
                  Empresa: <strong style={{ color: '#fff' }}>{contexto.nombre}</strong> • {contexto.regimen} • {contexto.ivaPosicion}
                </span>
              ) : 'Cargando contexto contable...'}
            </div>
          </div>
        </div>

        {onClose && (
          <button
            onClick={onClose}
            style={{
              background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
              color: '#9ca3af', padding: '8px 12px', borderRadius: 8, cursor: 'pointer'
            }}
          >
            <X size={16} />
          </button>
        )}
      </div>

        {/* ─── CUERPO DEL CHAT ─── */}
        <div style={{
          flex: 1, padding: '20px 24px', overflowY: 'auto',
          display: 'flex', flexDirection: 'column', gap: 16
        }}>
          {mensajes.map(msg => (
            <div
              key={msg.id}
              style={{
                display: 'flex',
                justifyContent: msg.emisor === 'usuario' ? 'flex-end' : 'flex-start',
                gap: 10
              }}
            >
              {msg.emisor === 'agente' && (
                <div style={{
                  width: 32, height: 32, borderRadius: 8,
                  background: 'rgba(0,229,255,0.15)', border: '1px solid rgba(0,229,255,0.3)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                }}>
                  <Sparkles size={16} color="#00e5ff" />
                </div>
              )}

              <div style={{
                maxWidth: '82%',
                background: msg.emisor === 'usuario'
                  ? 'linear-gradient(135deg, rgba(0,229,255,0.2), rgba(0,119,255,0.25))'
                  : 'rgba(26,29,45,0.85)',
                border: msg.emisor === 'usuario'
                  ? '1px solid rgba(0,229,255,0.4)'
                  : '1px solid rgba(255,255,255,0.08)',
                borderRadius: 14,
                padding: '14px 18px',
                color: '#fff',
                fontSize: 13,
                lineHeight: 1.6,
                boxShadow: '0 4px 15px rgba(0,0,0,0.3)'
              }}>
                <div style={{ whiteSpace: 'pre-wrap' }}>
                  {msg.texto.split('\n').map((line, idx) => {
                    // Formato simple de negrita
                    const parts = line.split(/(\*\*.*?\*\*)/g)
                    return (
                      <div key={idx}>
                        {parts.map((part, partIdx) => part.startsWith('**') && part.endsWith('**')
                          ? <strong key={partIdx}>{part.slice(2, -2)}</strong>
                          : <span key={partIdx}>{part}</span>)}
                        {line.length === 0 ? '\u00a0' : null}
                      </div>
                    )
                  })}
                </div>

                {msg.fuenteLegal && (
                  <div style={{
                    marginTop: 10, paddingTop: 8,
                    borderTop: '1px solid rgba(255,255,255,0.08)',
                    fontSize: 11, color: '#f59e0b',
                    display: 'flex', alignItems: 'center', gap: 6
                  }}>
                    <BookOpen size={13} />
                    <span>Fuente Legal: {msg.fuenteLegal}</span>
                  </div>
                )}

                {msg.accionSugerida && (
                  <div style={{
                    marginTop: 8, background: 'rgba(34,197,94,0.08)',
                    border: '1px solid rgba(34,197,94,0.25)', borderRadius: 6,
                    padding: '6px 10px', fontSize: 11, color: '#4ade80'
                  }}>
                    💡 {msg.accionSugerida}
                  </div>
                )}

                <div style={{ textAlign: 'right', fontSize: 10, color: '#6b7280', marginTop: 6 }}>
                  {msg.timestamp}
                </div>
              </div>

              {msg.emisor === 'usuario' && (
                <div style={{
                  width: 32, height: 32, borderRadius: 8,
                  background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.15)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                }}>
                  <User size={16} color="#e0e0e0" />
                </div>
              )}
            </div>
          ))}

          {enviando && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#00e5ff', fontSize: 12 }}>
              <Loader2 size={16} className="animate-spin" />
              <span>El Agente está analizando la normativa y tus cuentas...</span>
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* ─── PREGUNTAS RÁPIDAS ─── */}
        <div style={{
          padding: '8px 24px', background: 'rgba(15,17,26,0.4)',
          borderTop: '1px solid rgba(255,255,255,0.04)',
          display: 'flex', gap: 8, overflowX: 'auto', whiteSpace: 'nowrap'
        }}>
          {PREGUNTAS_RAPIDAS.map((pr, idx) => (
            <button
              key={idx}
              onClick={() => handleEnviarMensaje(pr)}
              disabled={enviando}
              style={{
                background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
                color: '#9ca3af', padding: '5px 12px', borderRadius: 99,
                fontSize: 11, cursor: 'pointer', transition: 'all 0.2s', flexShrink: 0
              }}
              onMouseEnter={e => {
                e.currentTarget.style.color = '#00e5ff'
                e.currentTarget.style.borderColor = 'rgba(0,229,255,0.3)'
              }}
              onMouseLeave={e => {
                e.currentTarget.style.color = '#9ca3af'
                e.currentTarget.style.borderColor = 'rgba(255,255,255,0.08)'
              }}
            >
              {pr}
            </button>
          ))}
        </div>

        {/* ─── INPUT BAR ─── */}
        <div style={{
          padding: '16px 24px', borderTop: '1px solid rgba(255,255,255,0.08)',
          background: 'rgba(15,17,26,0.8)', display: 'flex', gap: 10, alignItems: 'center'
        }}>
          <input
            type="text"
            placeholder="Pregúntale al Contador Senior (ej: ¿cuánto debo retener en honorarios?, ¿puedo deducir esta compra?)"
            value={inputTexto}
            onChange={e => setInputTexto(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') handleEnviarMensaje(inputTexto)
            }}
            disabled={enviando}
            style={{
              flex: 1, background: '#0f111a',
              border: '1px solid rgba(0,229,255,0.3)', color: '#fff',
              padding: '12px 16px', borderRadius: 10, fontSize: 13, outline: 'none'
            }}
          />

          <button
            onClick={() => handleEnviarMensaje(inputTexto)}
            disabled={!inputTexto.trim() || enviando}
            style={{
              background: inputTexto.trim()
                ? 'linear-gradient(135deg, #00e5ff, #0077ff)'
                : 'rgba(255,255,255,0.05)',
              border: 'none', color: inputTexto.trim() ? '#000' : '#666',
              padding: '12px 18px', borderRadius: 10, fontWeight: 800,
              cursor: inputTexto.trim() && !enviando ? 'pointer' : 'not-allowed',
              display: 'flex', alignItems: 'center', gap: 6,
              boxShadow: inputTexto.trim() ? '0 4px 14px rgba(0,229,255,0.3)' : 'none'
            }}
          >
            <Send size={15} />
          </button>
        </div>
      </div>
  )

  if (embedded) return chatCard

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(10px)',
      zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20
    }}>
      {chatCard}
    </div>
  )
}
