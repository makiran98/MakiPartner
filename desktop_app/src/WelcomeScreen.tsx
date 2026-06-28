import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Shield, KeyRound, Wifi, ArrowLeft, Eye, EyeOff, Mail } from 'lucide-react'
import { useAuth } from './context/AuthContext'
import { useT } from './context/i18nContext'

type Step = 'email' | 'pin_jefe' | 'pin_empleado'

export default function WelcomeScreen({ inModal, onConnect }: { inModal?: boolean, onConnect?: () => void }) {
  const t = useT()
  const i = t.auth
  const { loginAsHost, loginAsClient, checkEmail } = useAuth()
  const [step, setStep] = useState<Step>('email')
  const [email, setEmail] = useState('')
  const [pin, setPin] = useState('')
  const [codigo, setCodigo] = useState('')
  const [showPin, setShowPin] = useState(false)
  const [error, setError] = useState('')
  const [searching, setSearching] = useState(false)

  const reset = () => { setError(''); setPin(''); setEmail(''); setCodigo('') }

  const handleEmailSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    const result = checkEmail(email)
    if (result === 'jefe') {
      setStep('pin_jefe')
    } else if (result === 'empleado') {
      setStep('pin_empleado')
    } else {
      setError(i.correoNoRegistrado)
    }
  }

  const handleHostLogin = (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    const ok = loginAsHost(email, pin)
    if (!ok) {
      setError(i.passIncorrecta)
      setPin('')
    } else {
      if (onConnect) onConnect()
    }
  }

  const handleClientLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSearching(true)
    await new Promise(r => setTimeout(r, 1500))
    setSearching(false)
    const ok = loginAsClient(codigo, email, pin)
    if (!ok) {
      setError(i.codigoIncorrecto)
      setPin('')
    } else {
      if (onConnect) onConnect()
    }
  }

  const baseInput: React.CSSProperties = {
    width: '100%', boxSizing: 'border-box',
    background: 'rgba(0,0,0,0.3)',
    border: '1px solid rgba(255,255,255,0.1)',
    color: '#fff', padding: '13px 16px 13px 42px',
    borderRadius: 10, fontSize: 14, outline: 'none',
    transition: 'border 0.2s',
  }

  const pinInput: React.CSSProperties = {
    ...baseInput,
    padding: '13px 42px 13px 42px',
    letterSpacing: '4px', fontWeight: 800,
    fontSize: 16, textAlign: 'center',
  }

  let containerStyle: React.CSSProperties = {
    position: 'fixed', inset: 0, background: '#0a0c10',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontFamily: "'Inter', system-ui, sans-serif", zIndex: 9999,
    overflow: 'hidden'
  }

  let bgOverlay = { position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 30% 30%, rgba(0,229,255,0.07) 0%, transparent 60%), radial-gradient(ellipse at 80% 80%, rgba(138,43,226,0.08) 0%, transparent 60%)', pointerEvents: 'none' } as React.CSSProperties

  if (inModal) {
    containerStyle = { width: '100%', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Inter', system-ui, sans-serif" }
    bgOverlay = {}
  }

  return (
    <div style={containerStyle}>
      {!inModal && (
        <>
          <div style={bgOverlay} />
          <div style={{ position: 'absolute', top: -100, left: -100, width: 400, height: 400, borderRadius: '50%', background: 'rgba(0,229,255,0.03)', filter: 'blur(80px)' }} />
          <div style={{ position: 'absolute', bottom: -100, right: -100, width: 500, height: 500, borderRadius: '50%', background: 'rgba(138,43,226,0.04)', filter: 'blur(100px)' }} />
        </>
      )}

      <AnimatePresence mode="wait">

        {/* ─── PASO 1: CORREO ELECTRÓNICO ─── */}
        {step === 'email' && (
          <motion.div key="email"
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }}
            style={{ width: 420, textAlign: 'center', position: 'relative' }}
          >
            <div style={{ marginBottom: 48 }}>
              <div style={{ fontSize: 10, color: '#00e5ff', letterSpacing: '0.5em', textTransform: 'uppercase', marginBottom: 8, opacity: 0.7 }}>{i.identificacion}</div>
              <div style={{ fontSize: 32, fontWeight: 900, background: 'linear-gradient(135deg, #00e5ff, #8a2be2)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', lineHeight: 1.1 }}>{i.conectaUsuario}</div>
            </div>
            
            <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 16, padding: 28, backdropFilter: 'blur(10px)' }}>
              <form onSubmit={handleEmailSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* Email */}
                <div>
                  <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.08em', textAlign: 'left' }}>{i.correo}</label>
                  <div style={{ position: 'relative' }}>
                    <Mail size={15} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
                    <input type="email" placeholder={i.correoPlaceholder} value={email} onChange={e => setEmail(e.target.value)} autoFocus required
                      style={baseInput} />
                  </div>
                </div>

                {error && <div style={{ color: '#ff003c', fontSize: 12, textAlign: 'center', fontWeight: 600 }}>{error}</div>}

                <motion.button type="submit" whileTap={{ scale: 0.97 }}
                  style={{ width: '100%', padding: '14px', background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', color: '#000', border: 'none', borderRadius: 10, fontSize: 14, fontWeight: 800, cursor: 'pointer', marginTop: 4 }}>
                  {i.continuar}
                </motion.button>
              </form>
              
              <div style={{ color: '#374151', fontSize: 11, textAlign: 'center', marginTop: 16 }}>
                {i.demoJefe} <strong style={{ color: '#6b7280' }}>jefe@despacho.com</strong><br/>
                {i.demoEmpleado} <strong style={{ color: '#6b7280' }}>maria@despacho.com</strong>
              </div>
            </div>

            <div style={{ marginTop: 32, color: '#374151', fontSize: 11, lineHeight: 1.6 }}>
              {i.sistemaP2P}
            </div>
          </motion.div>
        )}

        {/* ─── LOGIN JEFE ─── */}
        {step === 'pin_jefe' && (
          <motion.div key="pin_jefe"
            initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }}
            style={{ width: 420 }}
          >
            <button onClick={() => { setStep('email'); reset() }}
              style={{ background: 'transparent', border: 'none', color: '#6b7280', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, marginBottom: 32, padding: 0 }}>
              <ArrowLeft size={15} /> {i.volver}
            </button>

            <div style={{ textAlign: 'center', marginBottom: 36 }}>
              <div style={{ width: 80, height: 80, borderRadius: 22, background: 'rgba(0,229,255,0.08)', border: '1px solid rgba(0,229,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
                <Shield size={40} style={{ color: '#00e5ff' }} />
              </div>
              <h1 style={{ color: '#fff', fontSize: 24, fontWeight: 800, margin: '0 0 8px' }}>{i.holaJefe}</h1>
              <p style={{ color: '#6b7280', fontSize: 13, margin: 0 }}>{email}</p>
            </div>

            <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 16, padding: 28, backdropFilter: 'blur(10px)' }}>
              <form onSubmit={handleHostLogin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* Contraseña */}
                <div>
                  <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.08em', textAlign: 'left' }}>
                    <KeyRound size={11} style={{ display: 'inline', marginRight: 4, verticalAlign: 'middle' }} />{i.contrasena}
                  </label>
                  <div style={{ position: 'relative' }}>
                    <KeyRound size={15} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
                    <input type={showPin ? 'text' : 'password'} placeholder="••••••••" value={pin} onChange={e => setPin(e.target.value)} autoFocus required
                      style={{ ...baseInput, letterSpacing: showPin ? 'normal' : '2px', paddingRight: 40 }} />
                    <button type="button" onClick={() => setShowPin(v => !v)}
                      style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer', padding: 0 }}>
                      {showPin ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                {error && <div style={{ color: '#ff003c', fontSize: 12, textAlign: 'center', fontWeight: 600 }}>{error}</div>}

                <motion.button type="submit" whileTap={{ scale: 0.97 }}
                  style={{ width: '100%', padding: '14px', background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', color: '#000', border: 'none', borderRadius: 10, fontSize: 14, fontWeight: 800, cursor: 'pointer', marginTop: 4 }}>
                  {i.entrarDespacho}
                </motion.button>
              </form>
            </div>
          </motion.div>
        )}

        {/* ─── LOGIN EMPLEADO ─── */}
        {step === 'pin_empleado' && (
          <motion.div key="pin_empleado"
            initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }}
            style={{ width: 420 }}
          >
            <button onClick={() => { setStep('email'); reset() }}
              style={{ background: 'transparent', border: 'none', color: '#6b7280', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, marginBottom: 32, padding: 0 }}>
              <ArrowLeft size={15} /> {i.volver}
            </button>

            <div style={{ textAlign: 'center', marginBottom: 36 }}>
              <div style={{ width: 80, height: 80, borderRadius: 22, background: 'rgba(138,43,226,0.08)', border: '1px solid rgba(138,43,226,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
                <Wifi size={40} style={{ color: '#8a2be2' }} />
              </div>
              <h1 style={{ color: '#fff', fontSize: 24, fontWeight: 800, margin: '0 0 8px' }}>{i.conectarDespacho}</h1>
              <p style={{ color: '#6b7280', fontSize: 13, margin: 0 }}>{email}</p>
            </div>

            <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 16, padding: 28, backdropFilter: 'blur(10px)' }}>
              <form onSubmit={handleClientLogin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* Código de Despacho */}
                <div>
                  <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{i.codigoDespacho}</label>
                  <div style={{ position: 'relative' }}>
                    <Wifi size={15} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
                    <input type="text" placeholder="MAKI-890" value={codigo} onChange={e => setCodigo(e.target.value.toUpperCase())} required autoFocus
                      style={{ ...baseInput, letterSpacing: '3px', fontWeight: 700 }} />
                  </div>
                </div>

                {/* PIN */}
                <div>
                  <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                    <KeyRound size={11} style={{ display: 'inline', marginRight: 4, verticalAlign: 'middle' }} />{i.tuPin}
                  </label>
                  <div style={{ position: 'relative' }}>
                    <KeyRound size={15} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
                    <input type={showPin ? 'text' : 'password'} placeholder={i.pinPlaceholder} value={pin} onChange={e => setPin(e.target.value)} maxLength={6} required
                      style={pinInput} />
                    <button type="button" onClick={() => setShowPin(v => !v)}
                      style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer', padding: 0 }}>
                      {showPin ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                {error && <div style={{ color: '#ff003c', fontSize: 12, textAlign: 'center', fontWeight: 600 }}>{error}</div>}

                <motion.button type="submit" whileTap={{ scale: 0.97 }} disabled={searching}
                  style={{ width: '100%', padding: '14px', background: searching ? 'rgba(138,43,226,0.4)' : 'linear-gradient(90deg, #8a2be2, #00e5ff)', color: '#fff', border: 'none', borderRadius: 10, fontSize: 14, fontWeight: 800, cursor: searching ? 'not-allowed' : 'pointer', marginTop: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  {searching ? (
                    <>
                      <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 0.8, ease: 'linear' }}
                        style={{ width: 16, height: 16, border: '2px solid rgba(255,255,255,0.3)', borderTopColor: '#fff', borderRadius: '50%' }} />
                      {i.buscandoDespacho}
                    </>
                  ) : `${i.conectarDespacho} →`}
                </motion.button>
              </form>
            </div>
            
            <div style={{ marginTop: 16, background: 'rgba(0,229,255,0.04)', border: '1px solid rgba(0,229,255,0.1)', borderRadius: 10, padding: '12px 16px', color: '#6b7280', fontSize: 11, lineHeight: 1.6 }}>
              💡 <strong style={{ color: '#9ca3af' }}>{i.primeraVez}</strong> {i.primeraVezDesc1}<br />
              {i.primeraVezDesc2} <strong style={{ color: '#9ca3af' }}>{i.primeraVezDesc3}</strong>
            </div>
          </motion.div>
        )}

      </AnimatePresence>
    </div>
  )
}
