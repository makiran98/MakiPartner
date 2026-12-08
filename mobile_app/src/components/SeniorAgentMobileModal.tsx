import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles, X, Send, Bot, Building2, Key, CheckCircle2,
  AlertTriangle, Loader2, HelpCircle, RefreshCw, ChevronRight, Shield
} from 'lucide-react';
import { EmpresaMobile } from '../types';
import {
  consultarAgenteSeniorMobile,
  getGeminiApiKey,
  setGeminiApiKey,
  testGeminiApiKey
} from '../services/geminiMobileAi';

interface Message {
  id: string;
  sender: 'user' | 'agent';
  text: string;
  timestamp: string;
}

interface SeniorAgentMobileModalProps {
  isOpen: boolean;
  onClose: () => void;
  empresas: EmpresaMobile[];
  activeEmpresaId?: string;
}

export const SeniorAgentMobileModal: React.FC<SeniorAgentMobileModalProps> = ({
  isOpen,
  onClose,
  empresas,
  activeEmpresaId
}) => {
  const [selectedEmpresaId, setSelectedEmpresaId] = useState<string>(activeEmpresaId || empresas[0]?.id || '');
  const [apiKey, setApiKey] = useState('');
  const [isConfigured, setIsConfigured] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);

  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      sender: 'agent',
      text: '¡Hola! Soy tu Agente Contable Senior IA. Experto en normativas del SRI del Ecuador (IVA 15%, retenciones en la fuente, RIMPE y validación tributaria). ¿En qué asesoría contable o cálculo tributario te apoyo?',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }
  ]);
  const [inputText, setInputText] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const key = getGeminiApiKey();
    setApiKey(key);
    setIsConfigured(!!key && key.length > 15);
  }, []);

  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isGenerating]);

  if (!isOpen) return null;

  const selectedEmpresa = empresas.find(e => e.id === selectedEmpresaId) || empresas[0];

  const handleSaveKey = async () => {
    if (!apiKey.trim()) {
      setKeyError('Ingresa una API Key válida.');
      return;
    }
    setTestingKey(true);
    setKeyError(null);

    const test = await testGeminiApiKey(apiKey.trim());
    setTestingKey(false);

    if (test.ok) {
      setGeminiApiKey(apiKey.trim());
      setIsConfigured(true);
      setShowConfig(false);
    } else {
      setKeyError(test.error || 'La clave ingresada no es válida.');
    }
  };

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputText).trim();
    if (!text || isGenerating) return;

    if (!isConfigured) {
      setShowConfig(true);
      return;
    }

    const userMsg: Message = {
      id: `u_${Date.now()}`,
      sender: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setMessages(prev => [...prev, userMsg]);
    setInputText('');
    setIsGenerating(true);

    const contexto = selectedEmpresa ? `Empresa: ${selectedEmpresa.razonSocial}, RUC: ${selectedEmpresa.ruc}, Régimen: ${selectedEmpresa.regimen || 'Régimen General'}` : undefined;

    const res = await consultarAgenteSeniorMobile(text, contexto);

    setIsGenerating(false);

    if (res.respuesta) {
      setMessages(prev => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          sender: 'agent',
          text: res.respuesta,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    } else {
      setMessages(prev => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          sender: 'agent',
          text: `⚠️ ${res.error || 'Ocurrió un error al procesar la consulta.'}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    }
  };

  const QUICK_QUESTIONS = [
    '¿Qué retención de IVA y Renta aplico a servicios profesionales?',
    '¿Cómo aplico la tarifa de IVA 15% vs 5% en construcción?',
    '¿Cuáles son las obligaciones del RIMPE Emprendedor?',
    '¿Qué sanciones aplican por declaraciones tardías al SRI?'
  ];

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(0,0,0,0.85)',
      backdropFilter: 'blur(8px)',
      zIndex: 9999,
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'flex-end',
      animation: 'fadeIn 0.2s ease-out'
    }}>
      <div style={{
        background: '#090d16',
        borderTop: '1px solid rgba(0, 229, 255, 0.3)',
        borderTopLeftRadius: '24px',
        borderTopRightRadius: '24px',
        height: '92vh',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden'
      }}>
        {/* Header del Modal */}
        <div style={{
          padding: '16px 18px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          background: 'rgba(255,255,255,0.02)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              width: 36,
              height: 36,
              borderRadius: '10px',
              background: 'linear-gradient(135deg, rgba(0,229,255,0.2), rgba(138,43,226,0.3))',
              border: '1px solid #00e5ff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Sparkles size={18} color="#00e5ff" />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '0.95rem', fontWeight: 800, color: '#fff' }}>Agente Senior IA</span>
                <span style={{
                  fontSize: '0.62rem',
                  fontWeight: 700,
                  color: isConfigured ? '#10b981' : '#f59e0b',
                  background: isConfigured ? 'rgba(16,185,129,0.15)' : 'rgba(245,158,11,0.15)',
                  padding: '2px 6px',
                  borderRadius: '999px',
                  border: `1px solid ${isConfigured ? 'rgba(16,185,129,0.3)' : 'rgba(245,158,11,0.3)'}`
                }}>
                  {isConfigured ? 'Online' : 'Configurar Clave'}
                </span>
              </div>
              <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>Consultas Fiscales SRI en Vivo</span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              onClick={() => setShowConfig(!showConfig)}
              style={{
                background: showConfig ? 'rgba(0,229,255,0.2)' : 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: '8px',
                padding: '6px 10px',
                color: '#00e5ff',
                fontSize: '0.72rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <Key size={12} />
              <span>API Key</span>
            </button>
            <button
              onClick={onClose}
              style={{
                background: 'rgba(255,255,255,0.08)',
                border: 'none',
                borderRadius: '50%',
                width: 32,
                height: 32,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                cursor: 'pointer'
              }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Panel de Configuración de Clave API (si se abre o si falta) */}
        {showConfig && (
          <div style={{
            padding: '14px 18px',
            background: 'rgba(0, 229, 255, 0.04)',
            borderBottom: '1px solid rgba(0, 229, 255, 0.2)'
          }}>
            <div style={{ fontSize: '0.78rem', color: '#00e5ff', fontWeight: 700, marginBottom: '6px' }}>
              Google Gemini API Key (Requerida para IA)
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                type="password"
                value={apiKey}
                onChange={e => setApiKey(e.target.value)}
                placeholder="AIzaSy..."
                style={{
                  flex: 1,
                  background: '#040711',
                  border: '1px solid rgba(255,255,255,0.15)',
                  borderRadius: '8px',
                  color: '#fff',
                  padding: '7px 12px',
                  fontSize: '0.75rem',
                  outline: 'none'
                }}
              />
              <button
                onClick={handleSaveKey}
                disabled={testingKey}
                style={{
                  background: '#00e5ff',
                  color: '#000',
                  fontWeight: 700,
                  border: 'none',
                  borderRadius: '8px',
                  padding: '7px 14px',
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                {testingKey ? <Loader2 size={13} className="spin" /> : 'Guardar'}
              </button>
            </div>
            {keyError && (
              <div style={{ color: '#ef4444', fontSize: '0.7rem', marginTop: '4px' }}>
                {keyError}
              </div>
            )}
          </div>
        )}

        {/* Selector de Cliente para Contexto Contable */}
        {empresas.length > 0 && (
          <div style={{
            padding: '8px 18px',
            background: 'rgba(255,255,255,0.02)',
            borderBottom: '1px solid rgba(255,255,255,0.05)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <Building2 size={13} color="#94a3b8" />
            <span style={{ fontSize: '0.7rem', color: '#94a3b8', whiteSpace: 'nowrap' }}>Contexto:</span>
            <select
              value={selectedEmpresaId}
              onChange={e => setSelectedEmpresaId(e.target.value)}
              style={{
                flex: 1,
                background: 'transparent',
                border: 'none',
                color: '#00e5ff',
                fontSize: '0.72rem',
                fontWeight: 600,
                outline: 'none',
                cursor: 'pointer'
              }}
            >
              {empresas.map(emp => (
                <option key={emp.id} value={emp.id} style={{ background: '#090d16', color: '#fff' }}>
                  {emp.razonSocial || emp.nombreComercial || emp.ruc}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Contenedor de Mensajes */}
        <div style={{
          flex: 1,
          overflowY: 'auto',
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px'
        }}>
          {messages.map(m => (
            <div
              key={m.id}
              style={{
                alignSelf: m.sender === 'user' ? 'flex-end' : 'flex-start',
                maxWidth: '85%',
                display: 'flex',
                flexDirection: 'column',
                gap: '2px'
              }}
            >
              <div style={{
                padding: '10px 14px',
                borderRadius: m.sender === 'user' ? '16px 16px 2px 16px' : '16px 16px 16px 2px',
                background: m.sender === 'user'
                  ? 'linear-gradient(135deg, #00b4d8, #0077b6)'
                  : 'rgba(255, 255, 255, 0.05)',
                border: m.sender === 'user'
                  ? 'none'
                  : '1px solid rgba(255, 255, 255, 0.1)',
                color: '#fff',
                fontSize: '0.82rem',
                lineHeight: 1.45,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word'
              }}>
                {m.text}
              </div>
              <span style={{
                fontSize: '0.62rem',
                color: '#64748b',
                alignSelf: m.sender === 'user' ? 'flex-end' : 'flex-start',
                padding: '0 4px'
              }}>
                {m.timestamp}
              </span>
            </div>
          ))}

          {isGenerating && (
            <div style={{
              alignSelf: 'flex-start',
              padding: '10px 14px',
              borderRadius: '16px 16px 16px 2px',
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid rgba(0, 229, 255, 0.2)',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              color: '#00e5ff',
              fontSize: '0.78rem'
            }}>
              <Loader2 size={14} className="spin" />
              <span>El Agente Senior está analizando la normativa...</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Píldoras de preguntas rápidas */}
        <div style={{
          padding: '6px 14px',
          display: 'flex',
          gap: '6px',
          overflowX: 'auto',
          borderTop: '1px solid rgba(255, 255, 255, 0.05)',
          background: 'rgba(0,0,0,0.2)'
        }}>
          {QUICK_QUESTIONS.map((q, idx) => (
            <button
              key={idx}
              onClick={() => handleSendMessage(q)}
              style={{
                whiteSpace: 'nowrap',
                background: 'rgba(0, 229, 255, 0.08)',
                border: '1px solid rgba(0, 229, 255, 0.25)',
                borderRadius: '999px',
                padding: '5px 11px',
                color: '#00e5ff',
                fontSize: '0.68rem',
                fontWeight: 600,
                cursor: 'pointer',
                flexShrink: 0
              }}
            >
              {q}
            </button>
          ))}
        </div>

        {/* Input Bar */}
        <div style={{
          padding: '12px 14px',
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          background: '#040711',
          display: 'flex',
          gap: '8px',
          alignItems: 'center'
        }}>
          <input
            type="text"
            value={inputText}
            onChange={e => setInputText(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') handleSendMessage();
            }}
            placeholder="Escribe tu consulta tributaria o contable..."
            style={{
              flex: 1,
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              borderRadius: '12px',
              padding: '10px 14px',
              color: '#fff',
              fontSize: '0.82rem',
              outline: 'none'
            }}
          />
          <button
            onClick={() => handleSendMessage()}
            disabled={!inputText.trim() || isGenerating}
            style={{
              width: 40,
              height: 40,
              borderRadius: '12px',
              background: inputText.trim() && !isGenerating
                ? 'linear-gradient(135deg, #00e5ff, #8a2be2)'
                : 'rgba(255, 255, 255, 0.08)',
              border: 'none',
              color: inputText.trim() && !isGenerating ? '#000' : '#64748b',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: inputText.trim() && !isGenerating ? 'pointer' : 'default'
            }}
          >
            <Send size={16} />
          </button>
        </div>
      </div>
    </div>
  );
};
