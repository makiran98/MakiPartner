import { useState } from 'react'
import { Lock as LockIcon, ArrowLeft } from 'lucide-react'
import Activacion from './Activacion'

interface LockedFeatureProps {
  moduleName: string
  requiredPlan?: string
  onUnlock: () => void
}

export default function LockedFeature({ moduleName, onUnlock }: LockedFeatureProps) {
  const [showActivation, setShowActivation] = useState(false)

  if (showActivation) {
    return (
      <div style={{ height: '100%', width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
        <button 
          onClick={() => setShowActivation(false)}
          style={{ position: 'absolute', top: 20, left: 20, background: 'transparent', border: '1px solid rgba(255,255,255,0.1)', color: '#9ca3af', padding: '8px 16px', borderRadius: 8, cursor: 'pointer', zIndex: 10, display: 'flex', alignItems: 'center', gap: 8 }}
        >
          <ArrowLeft size={16} /> Volver
        </button>
        <Activacion onSuccess={onUnlock} />
      </div>
    )
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 40, textAlign: 'center' }}>
      
      <div style={{ 
        width: 120, height: 120, borderRadius: '50%', 
        background: 'radial-gradient(circle, rgba(0,170,255,0.15) 0%, transparent 70%)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        marginBottom: 24, position: 'relative'
      }}>
        <div style={{
          width: 80, height: 80, borderRadius: 24,
          background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(0,170,255,0.2)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 20px 40px rgba(0,0,0,0.4)', zIndex: 2
        }}>
          <LockIcon size={36} style={{ color: '#00aaff' }} />
        </div>
        
        {/* Decorative elements */}
        <div style={{ position: 'absolute', top: 10, right: 10, width: 8, height: 8, borderRadius: '50%', background: '#00aaff', boxShadow: '0 0 10px #00aaff' }} />
        <div style={{ position: 'absolute', bottom: 15, left: 15, width: 6, height: 6, borderRadius: '50%', background: '#ff003c', boxShadow: '0 0 10px #ff003c' }} />
      </div>

      <h2 style={{ color: '#fff', fontSize: 28, fontWeight: 900, marginBottom: 12, letterSpacing: '-0.5px' }}>
        Módulo Bloqueado
      </h2>
      
      <p style={{ color: '#9ca3af', fontSize: 15, maxWidth: 460, lineHeight: 1.6, marginBottom: 32 }}>
        El módulo de <strong style={{ color: '#fff' }}>{moduleName}</strong> es una característica avanzada reservada para suscriptores de los planes superiores.
      </p>

      <div style={{ display: 'flex', gap: 16 }}>
        <button onClick={() => setShowActivation(true)}
          style={{ 
            background: 'linear-gradient(135deg, #00aaff, #0055ff)', border: 'none',
            borderRadius: 12, padding: '0 24px', height: 48,
            color: '#000', fontSize: 14, fontWeight: 800, cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: 8,
            boxShadow: '0 10px 25px rgba(0,170,255,0.3)', transition: 'all 0.2s'
          }}>
          <LockIcon size={16} /> Activar Licencia
        </button>
        <button 
          style={{ 
            background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: 12, padding: '0 24px', height: 48,
            color: '#fff', fontSize: 14, fontWeight: 700, cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: 8, transition: 'all 0.2s'
          }}>
          <ArrowLeft size={16} /> Volver
        </button>
      </div>
    </div>
  )
}
