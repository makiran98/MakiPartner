import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Building2, Shield, KeyRound, ArrowRight, CheckCircle2, Sparkles } from 'lucide-react'

interface OnboardingScreenProps {
  onComplete: () => void
}

const STEPS = [
  {
    id: 'bienvenida',
    icon: <Sparkles size={40} style={{ color: '#00aaff' }} />,
    title: 'Bienvenido a Tecont',
    subtitle: 'Tu contabilidad, tu mejor defensa.',
    description: 'Todo tu despacho en una sola app. Datos locales, conexión P2P con tu equipo y actualizaciones automáticas.',
    color: '#00aaff',
  },
  {
    id: 'cuenta',
    icon: <Shield size={40} style={{ color: '#00aaff' }} />,
    title: 'Crea tu cuenta de Jefe',
    subtitle: 'Tu despacho, tus reglas.',
    description: 'Regístrate con tu correo y crea una contraseña segura. Tus datos nunca salen de tu computadora.',
    color: '#00aaff',
  },
  {
    id: 'empresa',
    icon: <Building2 size={40} style={{ color: '#22c55e' }} />,
    title: 'Agrega tu primera empresa',
    subtitle: 'Todo empieza con un cliente.',
    description: 'Ve a "Mis Empresas" y registra tu primer cliente con su RUC. Desde ahí manejarás su contabilidad completa.',
    color: '#22c55e',
  },
  {
    id: 'licencia',
    icon: <KeyRound size={40} style={{ color: '#f59e0b' }} />,
    title: 'Activa tu licencia (opcional)',
    subtitle: 'Prueba gratis, crece cuando quieras.',
    description: 'Puedes usar el plan Básico gratis siempre. Cuando necesites Inventario, IA o Conciliación Bancaria, activa tu licencia premium desde Configuración.',
    color: '#f59e0b',
  },
]

export default function OnboardingScreen({ onComplete }: OnboardingScreenProps) {
  const [step, setStep] = useState(0)
  const current = STEPS[step]
  const isLast = step === STEPS.length - 1

  return (
    <div style={{
      position: 'fixed', inset: 0, background: '#0a0c10',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontFamily: "'Inter', system-ui, sans-serif", zIndex: 9999, overflow: 'hidden'
    }}>
      {/* Fondo decorativo */}
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 30% 30%, rgba(0,170,255,0.06) 0%, transparent 60%), radial-gradient(ellipse at 80% 80%, rgba(0,85,255,0.07) 0%, transparent 60%)', pointerEvents: 'none' }} />

      <div style={{ width: 480, position: 'relative' }}>

        {/* Indicador de pasos */}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginBottom: 40 }}>
          {STEPS.map((_, i) => (
            <div key={i} style={{
              height: 4, borderRadius: 99, transition: 'all 0.4s',
              width: i === step ? 32 : 16,
              background: i <= step ? current.color : 'rgba(255,255,255,0.1)'
            }} />
          ))}
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -30 }}
            transition={{ duration: 0.25 }}
            style={{ textAlign: 'center' }}
          >
            {/* Icono */}
            <div style={{
              width: 96, height: 96, borderRadius: 26,
              background: `${current.color}10`,
              border: `1px solid ${current.color}30`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 28px', boxShadow: `0 0 32px ${current.color}15`
            }}>
              {current.icon}
            </div>

            {/* Texto */}
            <div style={{ fontSize: 11, color: current.color, letterSpacing: '0.4em', textTransform: 'uppercase', marginBottom: 10, opacity: 0.8 }}>
              PASO {step + 1} DE {STEPS.length}
            </div>
            <h1 style={{ color: '#fff', fontSize: 26, fontWeight: 900, margin: '0 0 10px', letterSpacing: '-0.5px' }}>
              {current.title}
            </h1>
            <p style={{ color: '#9ca3af', fontSize: 14, margin: '0 0 8px', fontWeight: 600 }}>
              {current.subtitle}
            </p>
            <p style={{ color: '#4b5563', fontSize: 13, margin: '0 0 40px', lineHeight: 1.7 }}>
              {current.description}
            </p>
          </motion.div>
        </AnimatePresence>

        {/* Botones */}
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
          {step > 0 && (
            <button onClick={() => setStep(s => s - 1)}
              style={{ padding: '13px 24px', background: 'transparent', border: '1px solid rgba(255,255,255,0.1)', color: '#9ca3af', borderRadius: 10, cursor: 'pointer', fontSize: 14, fontWeight: 600 }}
            >
              Atrás
            </button>
          )}

          <motion.button
            whileTap={{ scale: 0.97 }}
            onClick={() => isLast ? onComplete() : setStep(s => s + 1)}
            style={{
              padding: '13px 32px',
              background: `linear-gradient(90deg, ${current.color}, ${current.color}cc)`,
              color: '#000', border: 'none', borderRadius: 10,
              fontSize: 14, fontWeight: 800, cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: 8,
              boxShadow: `0 8px 20px ${current.color}25`
            }}
          >
            {isLast ? (
              <><CheckCircle2 size={16} /> Comenzar ahora</>
            ) : (
              <>Siguiente <ArrowRight size={16} /></>
            )}
          </motion.button>
        </div>

        {/* Saltar onboarding */}
        {!isLast && (
          <button onClick={onComplete}
            style={{ display: 'block', margin: '20px auto 0', background: 'none', border: 'none', color: '#374151', cursor: 'pointer', fontSize: 12 }}
          >
            Saltar introducción
          </button>
        )}
      </div>
    </div>
  )
}
