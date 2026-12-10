import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { KeyRound, Wifi, ArrowLeft, Eye, EyeOff, User, Hash, UserPlus, LogIn, Mail, Send, CheckCircle2 } from 'lucide-react'
import { useAuth } from './context/AuthContext'

type AuthMode = 'login' | 'registro_jefe' | 'empleado' | 'vault' | 'ayuda_acceso'

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" style={{ display: 'inline-block', verticalAlign: 'middle' }}>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
      <path fill="none" d="M0 0h48v48H0z"/>
    </svg>
  )
}

export default function WelcomeScreen({ inModal, onConnect }: { inModal?: boolean; onConnect?: () => void }) {
  const {
    loginWithGoogle,
    loginWithEmail,
    registerWithEmail,
    sendPasswordReset,
    loginAsHost,
    loginAsClient,
    registerHost
  } = useAuth()

  // Modo activo: login | registro_jefe | empleado | vault | ayuda_acceso
  const [mode, setMode] = useState<AuthMode>('login')

  // Estados de formularios
  const [nombre, setNombre] = useState('')
  const [username, setUsername] = useState(() => {
    try {
      return localStorage.getItem('maki_remembered_email') || ''
    } catch {
      return ''
    }
  })
  const [pin, setPin] = useState('')
  const [codigoDespacho, setCodigoDespacho] = useState('')
  const [showPin, setShowPin] = useState(false)
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')
  const [searching, setSearching] = useState(false)
  const [resetEmail, setResetEmail] = useState(() => {
    try {
      return localStorage.getItem('maki_remembered_email') || ''
    } catch {
      return ''
    }
  })

  const resetForm = () => {
    setError('')
    setSuccessMsg('')
    setPin('')
    setShowPin(false)
  }

  // ─── LOGIN CON GOOGLE ───────────────────────────────────────────────────────
  const handleGoogleLogin = async (customCode?: any) => {
    setError('')
    setSearching(true)
    try {
      const validCode = (typeof customCode === 'string' && customCode.trim())
        ? customCode.trim().toUpperCase()
        : (codigoDespacho ? codigoDespacho.trim().toUpperCase() : undefined)

      // Timeout de seguridad a los 300 segundos (5 minutos) para dar tiempo al usuario de elegir su cuenta en el navegador
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('TIMEOUT')), 300000)
      )

      await Promise.race([loginWithGoogle(validCode), timeoutPromise])
      if (onConnect) onConnect()
    } catch (err: any) {
      console.error('[Login Google]', err)
      if (err.message === 'NUEVO_INTENTO') {
        // Un nuevo intento fue disparado, no mostrar error al usuario
        return
      }
      if (err.message === 'TIMEOUT') {
        setError('El acceso en el navegador tardó demasiado o fue cancelado. Intenta de nuevo.')
      } else if (err.code === 'auth/popup-closed-by-user') {
        setError('Ventana de acceso cerrada antes de completar.')
      } else if (err.code === 'auth/network-request-failed') {
        setError('Sin conexión a internet para conectar con Google.')
      } else {
        setError('Error con Google: ' + (err.message || 'Intenta de nuevo o regístrate con correo abajo.'))
      }
    } finally {
      setSearching(false)
    }
  }

  // ─── 1. INICIAR SESIÓN (Google / Correo Firebase / Local) ──────────────────
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    const input = username.trim()
    if (!input) {
      setError('Ingresa tu correo o nombre de usuario')
      return
    }
    if (!pin) {
      setError('Ingresa tu contraseña o PIN')
      return
    }

    try {
      localStorage.setItem('maki_remembered_email', input)
    } catch {}

    setSearching(true)

    // A. Si es un correo electrónico, intentar con Firebase primero
    const isEmail = input.includes('@')
    if (isEmail) {
      try {
        const ok = await loginWithEmail(input, pin)
        if (ok) {
          setSearching(false)
          if (onConnect) onConnect()
          return
        }
      } catch (fbErr: any) {
        console.warn('[Auth] Firebase login falló, intentando local:', fbErr.code)
        // Continuar al intento local si falló
      }
    }

    // B. Intentar como Jefe Local
    const hostOk = await loginAsHost(input.toLowerCase(), pin)
    if (hostOk) {
      setSearching(false)
      if (onConnect) onConnect()
      return
    }

    // C. Intentar como Empleado local
    const clientOk = await loginAsClient(input.toLowerCase(), pin)
    if (clientOk) {
      setSearching(false)
      if (onConnect) onConnect()
      return
    }

    setSearching(false)
    setError(
      isEmail
        ? 'Correo o contraseña incorrectos. Si no tienes cuenta, puedes crear tu despacho o entrar con Google.'
        : 'Usuario o contraseña/PIN incorrectos. Verifica tus datos o usa la pestaña correspondiente.'
    )
  }

  // ─── 2. REGISTRAR NUEVO DESPACHO (Jefe) ─────────────────────────────────────
  const handleRegisterHost = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    const n = nombre.trim()
    const u = username.trim()
    const c = codigoDespacho.trim().toUpperCase()

    if (!n || !u || !pin || !c) {
      setError('Todos los campos son obligatorios')
      return
    }

    if (pin.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres')
      return
    }

    try { localStorage.setItem('maki_remembered_email', u) } catch {}

    setSearching(true)

    // Si ingresó un email, registrar en Firebase Auth + Firestore
    if (u.includes('@')) {
      try {
        const ok = await registerWithEmail(n, u, pin, 'jefe', c)
        setSearching(false)
        if (ok) {
          if (onConnect) onConnect()
          return
        }
      } catch (fbErr: any) {
        setSearching(false)
        if (fbErr.code === 'auth/email-already-in-use') {
          setError('Este correo ya está registrado. Inicia sesión directamente.')
        } else if (fbErr.code === 'auth/weak-password') {
          setError('La contraseña es demasiado débil.')
        } else {
          setError('Error en registro: ' + (fbErr.message || 'Verifica los datos'))
        }
        return
      }
    }

    // Registro local tradicional (si usa nombre de usuario plano)
    const ok = await registerHost(n, u.toLowerCase(), pin, c)
    setSearching(false)

    if (ok) {
      if (onConnect) onConnect()
    } else {
      setError('No se pudo crear la cuenta local. El nombre de usuario ya podría estar registrado.')
    }
  }

  // ─── 3. ENTRAR COMO EMPLEADO (correo + PIN obligatorio) ────────────────────
  const handleClientLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    const emailLimpio = username.trim().toLowerCase()

    if (!emailLimpio || !emailLimpio.includes('@')) {
      setError('Ingresa tu correo electrónico registrado')
      return
    }
    if (!pin.trim()) {
      setError('El PIN es obligatorio para ingresar como empleado')
      return
    }

    try { localStorage.setItem('maki_remembered_email', emailLimpio) } catch {}

    setSearching(true)
    const localOk = await loginAsClient(emailLimpio, pin)
    setSearching(false)
    if (localOk) {
      if (onConnect) onConnect()
      return
    }

    setError('No se pudo autenticar al empleado. Verifica el correo y el PIN, o solicita al administrador que configure tu PIN.')
  }

  // ─── 4. RESTABLECER CONTRASEÑA ──────────────────────────────────────────────
  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSuccessMsg('')
    const cleanReset = resetEmail.trim()
    if (!cleanReset.includes('@')) {
      setError('Ingresa un correo electrónico válido')
      return
    }

    try { localStorage.setItem('maki_remembered_email', cleanReset) } catch {}

    setSearching(true)
    try {
      await sendPasswordReset(cleanReset)
      setSearching(false)
      setSuccessMsg('¡Correo enviado! Revisa tu bandeja de entrada o spam para restablecer tu contraseña.')
    } catch (err: any) {
      setSearching(false)
      if (err.code === 'auth/user-not-found') {
        setError('No existe ninguna cuenta registrada con este correo.')
      } else {
        setError('Error enviando correo: ' + (err.message || 'Intenta de nuevo'))
      }
    }
  }

  // Estilos de inputs
  const baseInput: React.CSSProperties = {
    width: '100%', boxSizing: 'border-box',
    background: 'rgba(0,0,0,0.4)',
    border: '1px solid rgba(255,255,255,0.1)',
    color: '#fff', padding: '12px 14px 12px 40px',
    borderRadius: 10, fontSize: 13.5, outline: 'none',
    transition: 'border 0.2s, background 0.2s',
  }

  let containerStyle: React.CSSProperties = {
    position: 'fixed', inset: 0, background: '#0a0c10',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontFamily: "'Inter', system-ui, sans-serif", zIndex: 9999,
    overflowY: 'auto'
  }

  let bgOverlay = {
    position: 'absolute', inset: 0,
    background: 'radial-gradient(ellipse at 30% 30%, rgba(0,170,255,0.08) 0%, transparent 60%), radial-gradient(ellipse at 80% 80%, rgba(138,43,226,0.08) 0%, transparent 60%)',
    pointerEvents: 'none'
  } as React.CSSProperties

  if (inModal) {
    containerStyle = { width: '100%', position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'stretch', fontFamily: "'Inter', system-ui, sans-serif" }
    bgOverlay = {}
  }

  return (
    <div style={containerStyle}>
      {!inModal && <div style={bgOverlay} />}

      <div style={{ width: '100%', maxWidth: 450, padding: inModal ? 0 : 20, boxSizing: 'border-box', position: 'relative', zIndex: 2, margin: 'auto' }}>
        
        {/* ─── BRANDING HEADER ─── */}
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <img src="/icon.png" alt="Tecont Logo" style={{ width: 52, height: 52, margin: '0 auto 10px', objectFit: 'contain', display: 'block' }} />
          <div style={{ fontSize: 10.5, color: '#00e5ff', letterSpacing: '0.4em', textTransform: 'uppercase', marginBottom: 4, opacity: 0.9, fontWeight: 700 }}>
            PLATAFORMA CONTABLE INTELIGENTE
          </div>
          <div style={{ fontSize: 32, fontWeight: 900, background: 'linear-gradient(90deg, #00e5ff, #a855f7)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', marginBottom: 4 }}>
            Tecont
          </div>
          <div style={{ fontSize: 11.5, color: '#9ca3af', letterSpacing: '0.06em', textTransform: 'uppercase', fontWeight: 600 }}>
            Tu contabilidad, tu mejor defensa
          </div>
        </div>

        {/* ─── PESTAÑAS DE NAVEGACIÓN (LOGIN / REGISTRO / EMPLEADO) ─── */}
        {mode !== 'vault' && mode !== 'ayuda_acceso' && (
          <div style={{
            display: 'flex', background: '#131622',
            padding: 4, borderRadius: 12, border: '1px solid rgba(255,255,255,0.08)',
            marginBottom: 18
          }}>
            <button
              onClick={() => { setMode('login'); resetForm() }}
              style={{
                flex: 1, padding: '9px 6px', border: 'none', borderRadius: 8,
                background: mode === 'login' ? 'linear-gradient(90deg, #00aaff, #0055ff)' : 'transparent',
                color: mode === 'login' ? '#000' : '#9ca3af',
                fontSize: 12, fontWeight: mode === 'login' ? 800 : 600,
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
                transition: 'background 0.15s'
              }}
            >
              <LogIn size={13} />
              <span>Iniciar Sesión</span>
            </button>

            <button
              onClick={() => { setMode('registro_jefe'); resetForm() }}
              style={{
                flex: 1, padding: '9px 6px', border: 'none', borderRadius: 8,
                background: mode === 'registro_jefe' ? 'linear-gradient(90deg, #00e5ff, #8a2be2)' : 'transparent',
                color: mode === 'registro_jefe' ? '#000' : '#9ca3af',
                fontSize: 12, fontWeight: mode === 'registro_jefe' ? 800 : 600,
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
                transition: 'background 0.15s'
              }}
            >
              <UserPlus size={13} />
              <span>Crear Despacho</span>
            </button>

            <button
              onClick={() => { setMode('empleado'); resetForm() }}
              style={{
                flex: 1, padding: '9px 6px', border: 'none', borderRadius: 8,
                background: mode === 'empleado' ? 'linear-gradient(90deg, #0055ff, #00aaff)' : 'transparent',
                color: mode === 'empleado' ? '#fff' : '#9ca3af',
                fontSize: 12, fontWeight: mode === 'empleado' ? 800 : 600,
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
                transition: 'background 0.15s'
              }}
            >
              <Wifi size={13} />
              <span>Soy Empleado</span>
            </button>
          </div>
        )}

        {/* ─── CONTENEDOR DE FORMULARIOS ─── */}
        <div style={{ background: '#181b2a', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 16, padding: 24, boxShadow: '0 10px 35px rgba(0,0,0,0.6)' }}>
          
          <AnimatePresence mode="wait">

            {/* ─── PESTAÑA 1: INICIAR SESIÓN ─── */}
            {mode === 'login' && (
              <motion.div
                key="login"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
              >
                {/* BOTÓN PROMINENTE GOOGLE SIGN-IN */}
                <div style={{ marginBottom: 18 }}>
                  <motion.button
                    type="button"
                    onClick={handleGoogleLogin}
                    whileHover={{ scale: 1.01, background: '#ffffff' }}
                    whileTap={{ scale: 0.98 }}
                    disabled={searching}
                    style={{
                      width: '100%',
                      padding: '12px 16px',
                      background: '#f8fafc',
                      color: '#1e293b',
                      border: '1px solid rgba(255,255,255,0.2)',
                      borderRadius: 10,
                      fontSize: 13.5,
                      fontWeight: 700,
                      cursor: searching ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 10,
                      boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <GoogleIcon />
                    <span>Continuar con Google</span>
                  </motion.button>
                </div>

                {/* DIVISOR */}
                <div style={{ display: 'flex', alignItems: 'center', margin: '18px 0', gap: 10 }}>
                  <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.1)' }} />
                  <span style={{ color: '#6b7280', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 600 }}>
                    o con correo / usuario
                  </span>
                  <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.1)' }} />
                </div>

                <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {/* Correo o Usuario */}
                  <div>
                    <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                      Correo Electrónico o Usuario
                    </label>
                    <div style={{ position: 'relative' }}>
                      <User size={14} style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
                      <input
                        type="text"
                        placeholder="ejemplo@despacho.com o usuario"
                        value={username}
                        onChange={e => setUsername(e.target.value.trim())}
                        autoFocus
                        required
                        style={baseInput}
                      />
                    </div>
                  </div>

                  {/* Contraseña / PIN */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                      <label style={{ color: '#9ca3af', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Contraseña</label>
                      <button
                        type="button"
                        onClick={() => { setMode('ayuda_acceso'); setResetEmail(username.includes('@') ? username : '') }}
                        style={{ background: 'none', border: 'none', color: '#00aaff', fontSize: 11, cursor: 'pointer', padding: 0 }}
                      >
                        ¿Olvidaste tu contraseña?
                      </button>
                    </div>
                    <div style={{ position: 'relative' }}>
                      <KeyRound size={14} style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
                      <input
                        type={showPin ? 'text' : 'password'}
                        placeholder="••••••••"
                        value={pin}
                        onChange={e => setPin(e.target.value)}
                        required
                        style={{ ...baseInput, paddingRight: 40, letterSpacing: showPin ? 'normal' : '2px' }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin(v => !v)}
                        style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer', padding: 0 }}
                      >
                        {showPin ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>

                  {error && (
                    <div style={{ color: '#ff4d4f', fontSize: 12, textAlign: 'center', fontWeight: 600, background: 'rgba(255,77,79,0.08)', border: '1px solid rgba(255,77,79,0.25)', borderRadius: 8, padding: '8px 10px' }}>
                      {error}
                    </div>
                  )}

                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.97 }}
                    disabled={searching}
                    style={{
                      width: '100%', padding: '13px',
                      background: searching ? 'rgba(0,170,255,0.4)' : 'linear-gradient(90deg, #00aaff, #0055ff)',
                      color: '#000', border: 'none', borderRadius: 10,
                      fontSize: 14, fontWeight: 800, cursor: searching ? 'not-allowed' : 'pointer',
                      marginTop: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8
                    }}
                  >
                    {searching ? (
                      <>
                        <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 0.8, ease: 'linear' }}
                          style={{ width: 15, height: 15, border: '2px solid rgba(0,0,0,0.3)', borderTopColor: '#000', borderRadius: '50%' }} />
                        Iniciando sesión...
                      </>
                    ) : (
                      'Entrar a Tecont →'
                    )}
                  </motion.button>
                </form>
              </motion.div>
            )}

            {/* ─── PESTAÑA 2: REGISTRAR NUEVO DESPACHO (JEFE) ─── */}
            {mode === 'registro_jefe' && (
              <motion.div
                key="registro_jefe"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
              >
                {/* BOTÓN GOOGLE PARA REGISTRO */}
                <div style={{ marginBottom: 16 }}>
                  <motion.button
                    type="button"
                    onClick={() => handleGoogleLogin(codigoDespacho)}
                    whileHover={{ scale: 1.01, background: '#ffffff' }}
                    whileTap={{ scale: 0.98 }}
                    disabled={searching}
                    style={{
                      width: '100%',
                      padding: '11px 16px',
                      background: '#f8fafc',
                      color: '#1e293b',
                      border: '1px solid rgba(255,255,255,0.2)',
                      borderRadius: 10,
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: searching ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 10,
                      boxShadow: '0 2px 8px rgba(0,0,0,0.2)'
                    }}
                  >
                    <GoogleIcon />
                    <span>Crear Despacho con Google</span>
                  </motion.button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', margin: '14px 0', gap: 10 }}>
                  <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.1)' }} />
                  <span style={{ color: '#6b7280', fontSize: 10.5, textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 600 }}>
                    o completar formulario
                  </span>
                  <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.1)' }} />
                </div>

                <form onSubmit={handleRegisterHost} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                  {/* Nombre completo */}
                  <div>
                    <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Nombre del Titular</label>
                    <div style={{ position: 'relative' }}>
                      <User size={14} style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
                      <input
                        type="text"
                        placeholder="Ej: Dennis Villagran"
                        value={nombre}
                        onChange={e => setNombre(e.target.value)}
                        autoFocus
                        required
                        style={baseInput}
                      />
                    </div>
                  </div>

                  {/* Correo electrónico */}
                  <div>
                    <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Correo Electrónico</label>
                    <div style={{ position: 'relative' }}>
                      <Mail size={14} style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
                      <input
                        type="email"
                        placeholder="contador@despacho.com"
                        value={username}
                        onChange={e => setUsername(e.target.value.trim())}
                        required
                        style={baseInput}
                      />
                    </div>
                  </div>

                  {/* Código de Despacho */}
                  <div>
                    <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Código de Despacho</label>
                    <div style={{ position: 'relative' }}>
                      <Hash size={14} style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
                      <input
                        type="text"
                        placeholder="Ej: MAKI-QUITO"
                        value={codigoDespacho}
                        onChange={e => setCodigoDespacho(e.target.value.toUpperCase().replace(/\s+/g, '-'))}
                        required
                        style={{ ...baseInput, fontFamily: 'monospace', fontWeight: 800, letterSpacing: '1px', color: '#00e5ff' }}
                      />
                    </div>
                    <p style={{ color: '#4b5563', fontSize: 10, margin: '3px 0 0' }}>Tus empleados usarán este código para conectarse a tu red.</p>
                  </div>

                  {/* Contraseña */}
                  <div>
                    <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Contraseña Maestra</label>
                    <div style={{ position: 'relative' }}>
                      <KeyRound size={14} style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
                      <input
                        type={showPin ? 'text' : 'password'}
                        placeholder="Mínimo 6 caracteres"
                        value={pin}
                        onChange={e => setPin(e.target.value)}
                        required
                        style={{ ...baseInput, paddingRight: 40, letterSpacing: showPin ? 'normal' : '2px' }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin(v => !v)}
                        style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer', padding: 0 }}
                      >
                        {showPin ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>

                  {error && (
                    <div style={{ color: '#ff4d4f', fontSize: 12, textAlign: 'center', fontWeight: 600, background: 'rgba(255,77,79,0.08)', border: '1px solid rgba(255,77,79,0.25)', borderRadius: 8, padding: '8px 10px' }}>
                      {error}
                    </div>
                  )}

                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.97 }}
                    disabled={searching}
                    style={{
                      width: '100%', padding: '13px',
                      background: searching ? 'rgba(0,229,255,0.4)' : 'linear-gradient(90deg, #00e5ff, #8a2be2)',
                      color: '#000', border: 'none', borderRadius: 10,
                      fontSize: 14, fontWeight: 800, cursor: searching ? 'not-allowed' : 'pointer',
                      marginTop: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8
                    }}
                  >
                    {searching ? 'Creando Despacho...' : 'Crear Despacho y Comenzar →'}
                  </motion.button>
                </form>
              </motion.div>
            )}

            {/* ─── PESTAÑA 3: ENTRAR COMO EMPLEADO (correo + PIN) ─── */}
            {mode === 'empleado' && (
              <motion.div
                key="empleado"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
              >
                <div style={{ marginBottom: 20, textAlign: 'center' }}>
                  <h2 style={{ color: '#fff', fontSize: 18, fontWeight: 800, margin: '0 0 6px' }}>Acceso de Empleado</h2>
                  <p style={{ color: '#6b7280', fontSize: 12, margin: 0, lineHeight: 1.5 }}>
                    Ingresa tu correo y el PIN asignado por el titular del despacho.
                  </p>
                </div>

                <form onSubmit={handleClientLogin} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {/* Correo del Empleado */}
                  <div>
                    <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                      Tu Correo Electrónico
                    </label>
                    <div style={{ position: 'relative' }}>
                      <Mail size={14} style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
                      <input
                        type="email"
                        placeholder="carlos@despacho.com"
                        value={username}
                        onChange={e => setUsername(e.target.value.trim())}
                        autoFocus
                        required
                        style={baseInput}
                      />
                    </div>
                    <p style={{ color: '#4b5563', fontSize: 11, margin: '5px 0 0' }}>
                      El titular del despacho registra tu correo y configura tu PIN de acceso.
                    </p>
                  </div>

                  <div>
                    <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.08em' }}>PIN de acceso</label>
                    <div style={{ position: 'relative' }}>
                      <KeyRound size={14} style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
                      <input type={showPin ? 'text' : 'password'} inputMode="numeric" autoComplete="current-password" placeholder="Ingresa tu PIN" value={pin} onChange={e => setPin(e.target.value)} required style={baseInput} />
                    </div>
                  </div>

                  {/* Info rápida */}
                  <div style={{ background: 'rgba(0,85,255,0.05)', border: '1px solid rgba(0,85,255,0.15)', borderRadius: 10, padding: '10px 14px' }}>
                    <div style={{ color: '#9ca3af', fontSize: 11, lineHeight: 1.7 }}>
                      💡 <strong style={{ color: '#fff' }}>Dentro de la app podrás configurar:</strong><br />
                      • <strong style={{ color: '#00aaff' }}>Código de Despacho</strong> — para conectarte a tu equipo<br />
                      • <strong style={{ color: '#00aaff' }}>PIN de acceso</strong> — obligatorio para ingresar
                    </div>
                  </div>

                  {error && (
                    <div style={{ color: '#ff4d4f', fontSize: 12, textAlign: 'center', fontWeight: 600, background: 'rgba(255,77,79,0.08)', border: '1px solid rgba(255,77,79,0.25)', borderRadius: 8, padding: '8px 10px' }}>
                      {error}
                    </div>
                  )}

                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.97 }}
                    disabled={searching}
                    style={{
                      width: '100%', padding: '13px',
                      background: searching ? 'rgba(0,85,255,0.4)' : 'linear-gradient(90deg, #0055ff, #00aaff)',
                      color: '#fff', border: 'none', borderRadius: 10,
                      fontSize: 14, fontWeight: 800, cursor: searching ? 'not-allowed' : 'pointer',
                      marginTop: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8
                    }}
                  >
                    {searching ? (
                      <>
                        <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 0.8, ease: 'linear' }}
                          style={{ width: 15, height: 15, border: '2px solid rgba(255,255,255,0.3)', borderTopColor: '#fff', borderRadius: '50%' }} />
                        Verificando...
                      </>
                    ) : (
                      'Entrar →'
                    )}
                  </motion.button>
                </form>
              </motion.div>
            )}

            {/* ─── AYUDA / RECUPERAR CONTRASEÑA ─── */}
            {mode === 'ayuda_acceso' && (
              <motion.div
                key="ayuda"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
              >
                <button
                  onClick={() => { setMode('login'); resetForm() }}
                  style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: '#9ca3af', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, padding: '6px 12px', borderRadius: 8, marginBottom: 16 }}
                >
                  <ArrowLeft size={13} /> Volver al Inicio
                </button>

                <div style={{ textAlign: 'center', marginBottom: 18 }}>
                  <div style={{ width: 56, height: 56, borderRadius: 16, background: 'rgba(0,229,255,0.1)', border: '1px solid rgba(0,229,255,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
                    <KeyRound size={26} style={{ color: '#00e5ff' }} />
                  </div>
                  <h3 style={{ color: '#fff', fontSize: 17, fontWeight: 800, margin: '0 0 4px' }}>Recuperación de Contraseña</h3>
                  <p style={{ color: '#6b7280', fontSize: 12, margin: 0 }}>Te enviaremos un enlace seguro a tu correo</p>
                </div>

                <form onSubmit={handlePasswordReset} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div>
                    <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Tu Correo Electrónico</label>
                    <div style={{ position: 'relative' }}>
                      <Mail size={14} style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
                      <input
                        type="email"
                        placeholder="tu-correo@despacho.com"
                        value={resetEmail}
                        onChange={e => setResetEmail(e.target.value.trim())}
                        required
                        style={baseInput}
                      />
                    </div>
                  </div>

                  {error && (
                    <div style={{ color: '#ff4d4f', fontSize: 12, textAlign: 'center', fontWeight: 600, background: 'rgba(255,77,79,0.08)', border: '1px solid rgba(255,77,79,0.25)', borderRadius: 8, padding: '8px 10px' }}>
                      {error}
                    </div>
                  )}

                  {successMsg && (
                    <div style={{ color: '#00e5ff', fontSize: 12, textAlign: 'center', fontWeight: 600, background: 'rgba(0,229,255,0.08)', border: '1px solid rgba(0,229,255,0.25)', borderRadius: 8, padding: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                      <CheckCircle2 size={16} />
                      <span>{successMsg}</span>
                    </div>
                  )}

                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.97 }}
                    disabled={searching}
                    style={{
                      width: '100%', padding: '12px',
                      background: 'linear-gradient(90deg, #00e5ff, #00aaff)',
                      color: '#000', border: 'none', borderRadius: 10,
                      fontSize: 13.5, fontWeight: 800, cursor: searching ? 'not-allowed' : 'pointer',
                      marginTop: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8
                    }}
                  >
                    {searching ? 'Enviando...' : (
                      <>
                        <Send size={14} />
                        <span>Enviar Enlace de Recuperación</span>
                      </>
                    )}
                  </motion.button>
                </form>

                <div style={{ marginTop: 18, borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 14 }}>
                  <div style={{ color: '#6499ff', fontSize: 11, fontWeight: 700, marginBottom: 4 }}>¿Eres empleado de un despacho?</div>
                  <p style={{ color: '#9ca3af', fontSize: 11.5, lineHeight: 1.5, margin: 0 }}>
                    Si accedes con usuario y PIN local, pídele al titular de tu despacho que restablezca tu PIN desde el módulo de Gestión de Equipo.
                  </p>
                </div>
              </motion.div>
            )}

          </AnimatePresence>

        </div>

        {/* Footer info */}
        <div style={{ marginTop: 18, color: '#4b5563', fontSize: 11, lineHeight: 1.5, textAlign: 'center' }}>
          Tecont • Autenticación Cifrada con Firebase & P2P Local
        </div>

      </div>
    </div>
  )
}
