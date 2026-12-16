// @ts-nocheck
import { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Lock as LockIcon, Unlock, Eye, EyeOff, ShieldCheck, AlertTriangle } from 'lucide-react'
import { unlockDatabase } from './db/database'

interface LockScreenProps {
  onUnlocked: () => void
}

export default function LockScreen({ onUnlocked }: LockScreenProps) {
  const [password, setPassword] = useState('')
  const [showPwd, setShowPwd] = useState(false)
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle')
  const [errorMsg, setErrorMsg] = useState('')
  const [attempts, setAttempts] = useState(0)
  const [shake, setShake] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const isElectron = !!(window as any).makiElectron

  useEffect(() => {
    if (!isElectron) {
      onUnlocked()
      return
    }
    

  }, [])

  const triggerShake = () => {
    setShake(true)
    setTimeout(() => setShake(false), 600)
  }

  const handleUnlock = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!password.trim()) { triggerShake(); setErrorMsg('Ingresa tu contraseña maestra'); return }
    setStatus('loading'); setErrorMsg('')
    try {
      const electron = (window as any).makiElectron

      // Validar primero la contraseña contra SQLite en Electron. No abrir Dexie
      // con una clave que SQLite ya rechazó: el middleware Dexie puede detectar
      // un cambio de clave y ejecutar su flujo de migración.
      if (electron?.db?.unlock) {
        const sqliteResult = await electron.db.unlock(password)
        if (!sqliteResult?.ok) {
          const newAttempts = attempts + 1
          setAttempts(newAttempts)
          setStatus('error')
          if (sqliteResult?.error === 'wrong_password') {
            setErrorMsg(`Contraseña incorrecta. Intento ${newAttempts} de 5.`)
          } else {
            setErrorMsg(sqliteResult?.error || 'Error al abrir la base de datos')
          }
          if (newAttempts >= 5) setErrorMsg('Demasiados intentos fallidos. Reinicia la aplicación.')
          triggerShake(); setPassword(''); setTimeout(() => inputRef.current?.focus(), 100)
          return
        }
      }

      // Solo una vez validada SQLite, desbloquear IndexedDB cifrada.
      await unlockDatabase(password)
      setStatus('idle')
      onUnlocked()
    } catch (err: any) {
      setStatus('error'); setErrorMsg('Error al desbloquear: ' + (err?.message || err)); triggerShake()
    }
  }

  const locked = attempts >= 5

  return (
    <div style={{
      position: 'fixed', inset: 0,
      background: 'radial-gradient(ellipse at top, #0a0f1e 0%, #060810 100%)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 9999, flexDirection: 'column'
    }}>
      {/* Ambient glow */}
      <div style={{
        position: 'absolute', top: '20%', left: '50%', transform: 'translateX(-50%)',
        width: 500, height: 500,
        background: 'radial-gradient(circle, rgba(0,170,255,0.06) 0%, transparent 70%)',
        pointerEvents: 'none'
      }} />

      <motion.div
        animate={shake ? { x: [-10, 10, -8, 8, -4, 4, 0] } : { x: 0 }}
        transition={{ duration: 0.5 }}
        style={{ width: '100%', maxWidth: 420, padding: '0 20px', zIndex: 1 }}
      >
        {/* Icon */}
        <div style={{ textAlign: 'center', marginBottom: 40 }}>
          <motion.div
            initial={{ scale: 0, rotate: -180 }} animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 200, damping: 20 }}
            style={{
              width: 88, height: 88, borderRadius: 24,
              background: 'linear-gradient(135deg, rgba(0,170,255,0.15), rgba(0,85,255,0.15))',
              border: '1px solid rgba(0,170,255,0.3)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 20px', boxShadow: '0 0 60px rgba(0,170,255,0.15)'
            }}
          >
            <LockIcon size={40} color="#00aaff" />
          </motion.div>
          <motion.h1 initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}
            style={{ color: '#fff', fontSize: 26, fontWeight: 900, margin: '0 0 6px', letterSpacing: '-0.5px' }}>
            Tecont
          </motion.h1>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }}
            style={{ color: '#4b5563', fontSize: 13, margin: 0 }}>
            Introduce tu contraseña maestra para desbloquear
          </motion.p>
        </div>

        {/* Card */}
        <motion.div
          initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }}
          style={{
            background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(0,170,255,0.15)',
            borderRadius: 20, padding: 32, backdropFilter: 'blur(20px)',
            boxShadow: '0 30px 80px rgba(0,0,0,0.6)'
          }}
        >
          <form onSubmit={handleUnlock}>
            <div style={{ marginBottom: 20 }}>
              <label style={{
                display: 'block', color: '#9ca3af', fontSize: 11, fontWeight: 700,
                textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 10
              }}>Contraseña Maestra</label>
              <div style={{ position: 'relative' }}>
                <input
                  ref={inputRef}
                  type={showPwd ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  disabled={locked || status === 'loading'}
                  placeholder="••••••••••••"
                  style={{
                    width: '100%', boxSizing: 'border-box', height: 50,
                    background: '#0d0f1a',
                    border: `1px solid ${status === 'error' ? 'rgba(255,0,60,0.5)' : 'rgba(255,255,255,0.1)'}`,
                    borderRadius: 12, color: '#fff', fontSize: 18,
                    padding: '0 48px 0 18px', outline: 'none',
                    letterSpacing: password && !showPwd ? '0.3em' : '0',
                    transition: 'border-color 0.2s', fontFamily: 'monospace'
                  }}
                />
                <button type="button" onClick={() => setShowPwd(v => !v)}
                  style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer', padding: 0, display: 'flex' }}>
                  {showPwd ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <AnimatePresence>
              {errorMsg && (
                <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 8,
                    background: 'rgba(255,0,60,0.08)', border: '1px solid rgba(255,0,60,0.2)',
                    borderRadius: 10, padding: '10px 14px', marginBottom: 16, color: '#ff6b6b', fontSize: 12
                  }}>
                  <AlertTriangle size={14} />{errorMsg}
                </motion.div>
              )}
            </AnimatePresence>

            <button type="submit"
              disabled={locked || status === 'loading' || !password}
              style={{
                width: '100%', height: 50, borderRadius: 12, border: 'none',
                background: locked ? 'rgba(255,0,60,0.2)' : status === 'loading' ? 'rgba(0,170,255,0.3)' : 'linear-gradient(135deg, #00aaff, #0055ff)',
                color: locked ? '#ff003c' : '#000',
                fontWeight: 800, fontSize: 14, cursor: locked ? 'not-allowed' : 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
                transition: 'all 0.2s', letterSpacing: '0.05em'
              }}>
              {status === 'loading' ? (
                <><motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 0.8, ease: 'linear' }}
                  style={{ width: 18, height: 18, border: '2px solid rgba(255,255,255,0.3)', borderTopColor: '#fff', borderRadius: '50%' }} />Verificando...</>
              ) : locked ? (
                <><AlertTriangle size={16} /> Bloqueado</>
              ) : (
                <><Unlock size={16} /> Desbloquear</>
              )}
            </button>
          </form>
        </motion.div>

        {/* Security note */}
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }}
          style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'center', marginTop: 24, color: '#374151', fontSize: 11 }}>
          <ShieldCheck size={13} />
          Cifrado AES-256 · Base de datos local · 100% offline
        </motion.div>
      </motion.div>
    </div>
  )
}
