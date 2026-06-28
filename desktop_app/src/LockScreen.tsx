import { useState } from 'react'
import { motion } from 'framer-motion'
import { Lock, Unlock } from 'lucide-react'
import { useConfig } from './context/ConfigContext'
import { useT } from './context/i18nContext'

interface LockScreenProps {
  onUnlock: () => void
}

export default function LockScreen({ onUnlock }: LockScreenProps) {
  const { config } = useConfig()
  const t = useT()
  const i = t.auth
  const [pin, setPin] = useState('')
  const [error, setError] = useState(false)

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault()
    // En un entorno real, validar contra hash guardado en OPFS
    if (pin === '1234') { 
      setError(false)
      onUnlock()
    } else {
      setError(true)
      setPin('')
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#0a0c10', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}>
      
      {/* Fondo estético */}
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(circle at 50% -20%, rgba(0,229,255,0.1), transparent 70%)', opacity: 0.6 }} />

      <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.3 }}
        style={{ width: 400, padding: 40, background: 'rgba(26,29,45,0.6)', borderRadius: 24, border: '1px solid rgba(255,255,255,0.05)', backdropFilter: 'blur(20px)', textAlign: 'center', position: 'relative' }}>
        
        <div style={{ width: 80, height: 80, borderRadius: 24, background: error ? 'rgba(255,0,60,0.1)' : 'rgba(0,229,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px', transition: 'all 0.3s' }}>
          {error ? <Lock size={40} style={{ color: '#ff003c' }} /> : <Unlock size={40} style={{ color: '#00e5ff' }} />}
        </div>

        <h1 style={{ color: '#fff', fontSize: 24, fontWeight: 800, margin: '0 0 8px', letterSpacing: '-0.5px' }}>{i.appBloqueada}</h1>
        <p style={{ color: '#9ca3af', fontSize: 13, margin: '0 0 32px' }}>
          {i.appBloqueadaDesc1}{config.inactividadMinutos}{i.appBloqueadaDesc2}
        </p>

        <form onSubmit={handleUnlock}>
          <div style={{ position: 'relative', marginBottom: 24 }}>
            <input 
              type="password" 
              placeholder={i.ingresaPin} 
              value={pin}
              onChange={e => setPin(e.target.value)}
              autoFocus
              style={{ 
                width: '100%', background: '#0f111a', border: `1px solid ${error ? '#ff003c' : 'rgba(255,255,255,0.1)'}`, 
                color: '#fff', padding: '16px 20px', borderRadius: 12, fontSize: 16, outline: 'none', 
                textAlign: 'center', letterSpacing: '4px', fontWeight: 800, transition: 'all 0.3s'
              }} 
            />
            {error && <div style={{ color: '#ff003c', fontSize: 11, marginTop: 8, fontWeight: 600 }}>{i.pinIncorrecto}</div>}
          </div>

          <button type="submit" style={{ width: '100%', background: 'linear-gradient(90deg, #00e5ff, #00bfff)', color: '#000', padding: 16, borderRadius: 12, fontWeight: 800, fontSize: 14, cursor: 'pointer', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <Unlock size={18} /> {i.desbloquearSistema}
          </button>
        </form>

      </motion.div>
    </div>
  )
}
