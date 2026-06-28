import { useState, useRef, useEffect } from 'react'
import {
  Send, Search,
  Smile, Paperclip, Check, CheckCheck,
  Users, MessageSquare, Briefcase, Bell, Reply, Zap
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { useT } from './context/i18nContext'

// ─── Tipos ────────────────────────────────────────────────────────────────────
interface Mensaje {
  id: string
  autorId: string
  texto: string
  hora: string
  leido: boolean
  tipo: 'texto' | 'sistema' | 'archivo'
  contexto?: string // Referencia a un cliente o tarea específica
}

interface Contacto {
  id: string
  nombre: string
  rol: string
  avatar: string
  online: boolean
  ultimoVisto: string
  mensajesSinLeer: number
}

// ─── Datos de demo ─────────────────────────────────────────────────────────────


const CONTACTOS: Contacto[] = [
  { id: '1', nombre: 'María Rodríguez', rol: 'Asistente Contable',  avatar: 'MR', online: true,  ultimoVisto: 'En línea',      mensajesSinLeer: 2 },
  { id: '2', nombre: 'Carlos Mendoza',  rol: 'Analista Financiero', avatar: 'CM', online: true,  ultimoVisto: 'En línea',      mensajesSinLeer: 0 },
  { id: '3', nombre: 'Ana Torres',      rol: 'Auxiliar Contable',   avatar: 'AT', online: false, ultimoVisto: 'Hace 2 horas',  mensajesSinLeer: 0 },
  { id: '4', nombre: 'Luis Paredes',    rol: 'Revisor Fiscal',      avatar: 'LP', online: true,  ultimoVisto: 'En línea',      mensajesSinLeer: 1 },
]

const CHATS_DEMO: Record<string, Mensaje[]> = {
  '1': [
    { id: 'm1', autorId: '1', texto: 'Buenos días, ya revisé la conciliación de Andes S.A.', hora: '08:45', leido: true, tipo: 'texto', contexto: 'Andes S.A.' },
    { id: 'm2', autorId: 'yo', texto: 'Perfecto María, ¿encontraste alguna diferencia?', hora: '08:47', leido: true, tipo: 'texto' },
    { id: 'm3', autorId: '1', texto: 'Sí, hay una comisión bancaria de $45.20 que no está registrada en el libro.', hora: '08:49', leido: true, tipo: 'texto' },
    { id: 'm4', autorId: 'yo', texto: 'Ok, ya la marqué como excepción en el sistema. Gracias!', hora: '08:51', leido: true, tipo: 'texto' },
    { id: 's1', autorId: 'sistema', texto: 'María Rodríguez subió el archivo "Reporte_Andes_Final.pdf"', hora: '09:00', leido: true, tipo: 'sistema' },
    { id: 'm5', autorId: '1', texto: 'También, el cliente de Delta me preguntó por su declaración de IVA.', hora: '09:12', leido: false, tipo: 'texto', contexto: 'Delta Cía.' },
    { id: 'm6', autorId: '1', texto: '¿Le digo que está lista para el viernes?', hora: '09:13', leido: false, tipo: 'texto' },
  ],
  '2': [
    { id: 'c1', autorId: '2', texto: 'El análisis de Inversiones Norte está listo, te lo paso ahora.', hora: 'Ayer', leido: true, tipo: 'texto' },
    { id: 'c2', autorId: 'yo', texto: 'Excelente Carlos, lo reviso esta tarde.', hora: 'Ayer', leido: true, tipo: 'texto' },
  ],
  '3': [
    { id: 'a1', autorId: 'yo', texto: 'Ana, ¿cómo vas con el libro mayor de Andes?', hora: 'Lun', leido: true, tipo: 'texto' },
    { id: 'a2', autorId: '3', texto: 'Voy al 60%, lo termino mañana.', hora: 'Lun', leido: true, tipo: 'texto' },
  ],
  '4': [
    { id: 'l1', autorId: '4', texto: 'La auditoría de Andes S.A. necesita los estados del trimestre pasado.', hora: '10:30', leido: false, tipo: 'texto' },
  ],
}

// ─── Burbuja de mensaje ────────────────────────────────────────────────────────
function BurbujaMensaje({ msg, esPropio }: { msg: Mensaje; esPropio: boolean }) {
  const [hover, setHover] = useState(false)

  if (msg.tipo === 'sistema') {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', margin: '16px 0' }}>
        <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', padding: '6px 14px', borderRadius: 20, display: 'flex', alignItems: 'center', gap: 6, color: '#9ca3af', fontSize: 11 }}>
          <Bell size={12} />
          {msg.texto}
        </div>
      </div>
    )
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{ display: 'flex', justifyContent: esPropio ? 'flex-end' : 'flex-start', marginBottom: 12, position: 'relative' }}
    >
      {hover && !esPropio && (
        <button style={{ position: 'absolute', right: -30, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer' }} title="Responder">
          <Reply size={14} />
        </button>
      )}
      
      <div style={{ maxWidth: '68%' }}>
        <div style={{
          background: esPropio ? 'linear-gradient(135deg, rgba(0,229,255,0.15), rgba(138,43,226,0.15))' : 'rgba(26,29,45,0.9)',
          border: esPropio ? '1px solid rgba(0,229,255,0.25)' : '1px solid rgba(255,255,255,0.07)',
          borderRadius: esPropio ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
          padding: '10px 14px',
          color: '#e0e0e0', fontSize: 13, lineHeight: 1.5,
          position: 'relative',
        }}>
          {msg.contexto && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, color: '#00e5ff', marginBottom: 4, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              <Briefcase size={10} /> Ref: {msg.contexto}
            </div>
          )}
          {msg.texto}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 4, justifyContent: esPropio ? 'flex-end' : 'flex-start' }}>
          <span style={{ fontSize: 10, color: '#4b5563' }}>{msg.hora}</span>
          {esPropio && (msg.leido ? <CheckCheck size={11} style={{ color: '#00e5ff' }} /> : <Check size={11} style={{ color: '#4b5563' }} />)}
        </div>
      </div>
      
      {hover && esPropio && (
        <button style={{ position: 'absolute', left: -30, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer' }} title="Responder">
          <Reply size={14} />
        </button>
      )}
    </motion.div>
  )
}

// ─── Componente principal ──────────────────────────────────────────────────────
export default function Comunicaciones() {
  const [contactoActivo, setContactoActivo] = useState<Contacto>(CONTACTOS[0])
  const [chats, setChats] = useState<Record<string, Mensaje[]>>(CHATS_DEMO)
  const [input, setInput] = useState('')
  const [busqueda, setBusqueda] = useState('')
  
  // UI States
  const [showEmojis, setShowEmojis] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const bottomRef = useRef<HTMLDivElement>(null)

  const mensajesActivos = chats[contactoActivo.id] ?? []

  // Handlers
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const nuevo: Mensaje = {
      id: `msg-${Date.now()}`,
      autorId: 'sistema',
      texto: `Tú subiste el archivo "${file.name}"`,
      hora: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      leido: true,
      tipo: 'sistema'
    }
    setChats(prev => ({
      ...prev,
      [contactoActivo.id]: [...(prev[contactoActivo.id] ?? []), nuevo]
    }))
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const onEmojiSelect = (emoji: string) => {
    setInput(prev => prev + emoji)
    setShowEmojis(false)
  }

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [contactoActivo.id, mensajesActivos.length])

  // Marcar como leídos al abrir chat
  useEffect(() => {
    setChats(prev => ({
      ...prev,
      [contactoActivo.id]: (prev[contactoActivo.id] ?? []).map(m => ({ ...m, leido: true }))
    }))
  }, [contactoActivo.id])

  const enviarMensaje = () => {
    if (!input.trim()) return
    const nuevo: Mensaje = {
      id: `msg-${Date.now()}`,
      autorId: 'yo',
      texto: input.trim(),
      hora: new Date().toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' }),
      leido: false,
      tipo: 'texto',
    }
    setChats(prev => ({ ...prev, [contactoActivo.id]: [...(prev[contactoActivo.id] ?? []), nuevo] }))
    setInput('')

    // Respuesta automática simulada
    setTimeout(() => {
      const respuesta: Mensaje = {
        id: `rsp-${Date.now()}`,
        autorId: contactoActivo.id,
        texto: '👍 Entendido, lo reviso de inmediato.',
        hora: new Date().toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' }),
        leido: false,
        tipo: 'texto',
      }
      setChats(prev => ({ ...prev, [contactoActivo.id]: [...(prev[contactoActivo.id] ?? []), respuesta] }))
    }, 1500)
  }

  const contactosFiltrados = CONTACTOS.filter(c =>
    c.nombre.toLowerCase().includes(busqueda.toLowerCase())
  )

  const totalSinLeer = CONTACTOS.reduce((s, c) => s + c.mensajesSinLeer, 0)

  const t = useT()
  const com = (t as any).comunicaciones || {}
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '280px 1fr', gap: 0, flex: 1, minHeight: 0, background: 'transparent', overflow: 'hidden' }}>

      {/* ── SIDEBAR CONTACTOS ── */}
      <div style={{ borderRight: '1px solid rgba(255,255,255,0.06)', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        {/* Header */}
        <div style={{ padding: '16px 16px 12px', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ color: '#fff', fontWeight: 700, fontSize: 15 }}>{com.mensajes || 'Messages'}</h3>
            {totalSinLeer > 0 && (
              <span style={{ background: '#00e5ff', color: '#000', fontSize: 11, fontWeight: 900, padding: '1px 7px', borderRadius: 99 }}>{totalSinLeer}</span>
            )}
          </div>
          <div style={{ position: 'relative' }}>
            <Search size={12} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: '#4b5563' }} />
            <input type="text" placeholder="Buscar..." value={busqueda} onChange={e => setBusqueda(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(15,17,26,0.8)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 8, padding: '7px 10px 7px 28px', color: '#e0e0e0', fontSize: 12, outline: 'none' }} />
          </div>
        </div>

        {/* Lista de contactos */}
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {contactosFiltrados.map(c => {
            const msgs = chats[c.id] ?? []
            const ultimo = msgs[msgs.length - 1]
            const activo = contactoActivo.id === c.id
            return (
              <div
                key={c.id}
                onClick={() => setContactoActivo(c)}
                style={{ display: 'flex', gap: 10, padding: '12px 14px', cursor: 'pointer', transition: 'background 0.12s', background: activo ? 'rgba(0,229,255,0.06)' : 'transparent', borderLeft: activo ? '3px solid #00e5ff' : '3px solid transparent' }}
                onMouseEnter={e => { if (!activo) e.currentTarget.style.background = 'rgba(255,255,255,0.02)' }}
                onMouseLeave={e => { if (!activo) e.currentTarget.style.background = 'transparent' }}
              >
                {/* Avatar */}
                <div style={{ position: 'relative', flexShrink: 0 }}>
                  <div style={{ width: 40, height: 40, borderRadius: '50%', background: activo ? 'rgba(0,229,255,0.15)' : 'rgba(255,255,255,0.06)', border: `2px solid ${activo ? 'rgba(0,229,255,0.4)' : 'transparent'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, color: activo ? '#00e5ff' : '#6b7280' }}>
                    {c.avatar}
                  </div>
                  <div style={{ position: 'absolute', bottom: 0, right: 0, width: 10, height: 10, borderRadius: '50%', background: c.online ? '#22c55e' : '#374151', border: '2px solid #1a1d2d', boxShadow: c.online ? '0 0 6px #22c55e' : 'none' }} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                    <span style={{ color: activo ? '#fff' : '#e0e0e0', fontWeight: activo ? 700 : 500, fontSize: 13 }}>{c.nombre}</span>
                    {ultimo && <span style={{ color: '#4b5563', fontSize: 10 }}>{ultimo.hora}</span>}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ color: '#6b7280', fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                      {ultimo ? ultimo.texto.substring(0, 30) + (ultimo.texto.length > 30 ? '…' : '') : c.rol}
                    </span>
                    {c.mensajesSinLeer > 0 && (
                      <span style={{ background: '#00e5ff', color: '#000', fontSize: 10, fontWeight: 900, padding: '1px 6px', borderRadius: 99, marginLeft: 6, flexShrink: 0 }}>{c.mensajesSinLeer}</span>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* Estado del equipo */}
        <div style={{ padding: '10px 14px', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
            <Users size={12} style={{ color: '#4b5563' }} />
            <span style={{ color: '#6b7280', fontSize: 11 }}>{CONTACTOS.filter(c => c.online).length} {com.de || 'of'} {CONTACTOS.length} {com.enLinea || 'online'}</span>
          </div>
          <div style={{ display: 'flex', gap: 4 }}>
            {CONTACTOS.map(c => (
              <div key={c.id} title={c.nombre} style={{ width: 8, height: 8, borderRadius: '50%', background: c.online ? '#22c55e' : '#374151', boxShadow: c.online ? '0 0 4px #22c55e' : 'none' }} />
            ))}
          </div>
        </div>
      </div>

      {/* ── ÁREA DE CHAT ── */}
      <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, position: 'relative' }}>
        
        {/* Header del chat */}
        <div style={{ padding: '12px 20px', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ position: 'relative' }}>
            <div style={{ width: 38, height: 38, borderRadius: '50%', background: 'rgba(0,229,255,0.1)', border: '2px solid rgba(0,229,255,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, color: '#00e5ff' }}>
              {contactoActivo.avatar}
            </div>
            <div style={{ position: 'absolute', bottom: 0, right: 0, width: 9, height: 9, borderRadius: '50%', background: contactoActivo.online ? '#22c55e' : '#374151', border: '2px solid #1a1d2d', boxShadow: contactoActivo.online ? '0 0 5px #22c55e' : 'none' }} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}>{contactoActivo.nombre}</div>
            <div style={{ color: contactoActivo.online ? '#22c55e' : '#6b7280', fontSize: 11 }}>{contactoActivo.ultimoVisto} · {contactoActivo.rol}</div>
          </div>
        </div>

        {/* Mensajes */}
        <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '20px 24px', boxSizing: 'border-box' }}>
          {mensajesActivos.length === 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 12, color: '#4b5563' }}>
              <MessageSquare size={36} style={{ opacity: 0.3 }} />
              <p style={{ fontSize: 13 }}>{com.iniciaConversacion ? com.iniciaConversacion.replace('{nombre}', contactoActivo.nombre) : `Start a conversation with ${contactoActivo.nombre}`}</p>
            </div>
          ) : (
            <>
              {mensajesActivos.map(msg => (
                <BurbujaMensaje key={msg.id} msg={msg} esPropio={msg.autorId === 'yo'} />
              ))}
              <div ref={bottomRef} />
            </>
          )}
        </div>

        {/* Input de mensaje */}
        <div style={{ padding: '12px 20px', borderTop: '1px solid rgba(255,255,255,0.05)', display: 'flex', flexDirection: 'column', gap: 8, boxSizing: 'border-box' }}>
          
          {/* Acciones Rápidas */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingBottom: 4 }}>
            {(com.accionesRapidas ? com.accionesRapidas : ['Request report', 'Review reconciliation', 'All clear?']).map((accion: string) => (
              <button 
                key={accion} 
                onClick={() => setInput(accion)}
                style={{ background: 'rgba(0,229,255,0.05)', border: '1px solid rgba(0,229,255,0.15)', color: '#00e5ff', padding: '4px 12px', borderRadius: 12, fontSize: 11, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, transition: 'background 0.15s' }}
                onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,229,255,0.1)'}
                onMouseLeave={e => e.currentTarget.style.background = 'rgba(0,229,255,0.05)'}
              >
                <Zap size={10} /> {accion}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', position: 'relative' }}>
            <input type="file" ref={fileInputRef} onChange={handleFileUpload} style={{ display: 'none' }} />
            <button 
              onClick={() => fileInputRef.current?.click()}
              style={{ width: 34, height: 34, borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)', color: '#6b7280', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, transition: 'color 0.15s' }}
              onMouseEnter={e => e.currentTarget.style.color = '#fff'}
              onMouseLeave={e => e.currentTarget.style.color = '#6b7280'}
              title="Adjuntar archivo"
            >
              <Paperclip size={15} />
            </button>
            <div style={{ flex: 1, position: 'relative' }}>
              <input
                type="text"
                placeholder={com.escribirA ? com.escribirA.replace('{nombre}', contactoActivo.nombre) : `Write to ${contactoActivo.nombre}...`}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviarMensaje() } }}
                style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(15,17,26,0.9)', border: '1px solid rgba(0,229,255,0.15)', borderRadius: 10, padding: '11px 40px 11px 14px', color: '#e0e0e0', fontSize: 13, outline: 'none', fontFamily: 'inherit', transition: 'border-color 0.15s' }}
                onFocus={e => e.target.style.borderColor = 'rgba(0,229,255,0.4)'}
                onBlur={e => e.target.style.borderColor = 'rgba(0,229,255,0.15)'}
              />
              <button 
                onClick={() => setShowEmojis(!showEmojis)}
                style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: showEmojis ? '#00e5ff' : '#4b5563', cursor: 'pointer', transition: 'color 0.15s' }}
                onMouseEnter={e => e.currentTarget.style.color = '#00e5ff'}
                onMouseLeave={e => { if(!showEmojis) e.currentTarget.style.color = '#4b5563' }}
              >
                <Smile size={18} />
              </button>
              
              {/* Emoji Picker Popup */}
              <AnimatePresence>
                {showEmojis && (
                  <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} style={{ position: 'absolute', bottom: '100%', right: 0, marginBottom: 10, background: '#1a1d2d', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, padding: 12, display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8, zIndex: 50, boxShadow: '0 10px 30px rgba(0,0,0,0.5)' }}>
                    {['😀','😂','🥰','😎','🤔','👍','🙌','🚀','💼','🔥','📈','✅'].map(emoji => (
                      <button key={emoji} onClick={() => { onEmojiSelect(emoji); setShowEmojis(false); }} style={{ background: 'transparent', border: 'none', fontSize: 20, cursor: 'pointer', transition: 'transform 0.1s' }} onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.2)'} onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}>
                        {emoji}
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <button
              onClick={enviarMensaje}
              disabled={!input.trim()}
              style={{ width: 40, height: 40, borderRadius: 10, background: input.trim() ? 'linear-gradient(135deg, #00e5ff, #8a2be2)' : 'rgba(255,255,255,0.04)', border: 'none', color: input.trim() ? '#000' : '#4b5563', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: input.trim() ? 'pointer' : 'not-allowed', flexShrink: 0, transition: 'all 0.2s' }}
            >
              <Send size={15} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
