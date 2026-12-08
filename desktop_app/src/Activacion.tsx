import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { Key, ShieldCheck, Loader2, AlertCircle } from 'lucide-react'
import { useT } from './context/i18nContext'

interface ActivacionProps {
  onSuccess: () => void
}

export default function Activacion({ onSuccess }: ActivacionProps) {
  const [keyInput, setKeyInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [machineId, setMachineId] = useState<string>('')
  const t = useT()
  const i = t.activacion

  useEffect(() => {
    const fetchMachineId = async () => {
      const isElectron = typeof window !== 'undefined' && !!(window as any).makiElectron
      if (isElectron) {
        const id = await (window as any).makiElectron.system.getMachineId()
        setMachineId(id.substring(0,8).toUpperCase())
      }
    }
    fetchMachineId()
  }, [])

  const handleActivate = async () => {
    if (!keyInput.trim()) {
      setError(i.errorValidacion)
      return
    }

    setLoading(true)
    setError(null)

    try {
      const isElectron = typeof window !== 'undefined' && !!(window as any).makiElectron
      if (!isElectron) {
        // En entorno de navegador (desarrollo), simular éxito
        setTimeout(() => onSuccess(), 1000)
        return
      }

      // 0. Claves Offline de Venta Directa Anti-Piratería (Ancladas al Hardware y con Fecha de Expiración)
      // Formato: MAKI-KEY-{PLAN}-{MACHINE_ID}-{YYYYMMDD}-LCS  (Ej: MAKI-KEY-EMP-A1B2C3-20270802-LCS)
      // Formato Perpetuo: MAKI-KEY-{PLAN}-{MACHINE_ID}-PERP-LCS
      const offlineKey = keyInput.trim().toUpperCase()
      if (offlineKey.startsWith('MAKI-KEY-') && offlineKey.endsWith('-LCS')) {

        // ── AUTO-ANCLAJE: Si la llave es UNIVERSAL, verificar si ya fue anclada a otra PC ──
        if (offlineKey.includes('-UNIVERSAL-')) {
          const ancladasKey = `license_anchor_${offlineKey}`
          const machineIdCompleto = await (window as any).makiElectron.system.getMachineId()
          const idAnclado = await (window as any).makiElectron.db.getConfig(ancladasKey)

          if (idAnclado && idAnclado !== machineIdCompleto) {
            // Esta llave ya fue activada en otra computadora
            throw new Error(
              'Esta licencia ya fue activada en otro equipo. ' +
              'Cada licencia es personal e intransferible. ' +
              'Contacta a soporte para obtener una nueva licencia.'
            )
          }

          if (!idAnclado) {
            // Primera activación: anclar esta llave a esta computadora para siempre
            await (window as any).makiElectron.db.setConfig(ancladasKey, machineIdCompleto)
          }
        } else {
          // Llave con Machine ID embebido: validar que coincida con esta PC
          if (!offlineKey.includes(`-${machineId}-`)) {
            throw new Error(`Esta licencia no es válida para este equipo. (ID requerido: ${machineId})`)
          }
        }

        // Extraer y validar la fecha de expiración
        const parts = offlineKey.split('-')
        if (parts.length >= 6) {
          const expPart = parts[4] // YYYYMMDD o PERP
          if (expPart !== 'PERP') {
            if (/^\d{8}$/.test(expPart)) {
              const year = parseInt(expPart.substring(0, 4))
              const month = parseInt(expPart.substring(4, 6)) - 1
              const day = parseInt(expPart.substring(6, 8))
              const expirationDate = new Date(year, month, day, 23, 59, 59)
              
              if (new Date() > expirationDate) {
                throw new Error(`Esta licencia expiró el ${expirationDate.toLocaleDateString()}. Renueva tu plan para continuar.`)
              }
            } else {
              throw new Error('Formato de fecha de expiración inválido.')
            }
          }
        } else {
          throw new Error('Formato de licencia incompleto.')
        }

        let planAsignado = 'independiente'
        if (offlineKey.includes('-PRO-')) planAsignado = 'pro'
        if (offlineKey.includes('-EMP-')) planAsignado = 'empresarial'

        await (window as any).makiElectron.db.setConfig('license_status', 'active')
        await (window as any).makiElectron.db.setConfig('license_key', offlineKey)
        await (window as any).makiElectron.db.setConfig('license_plan', planAsignado)
        
        setTimeout(() => onSuccess(), 1000)
        return
      }

      // Obtener el ID completo para la API de Lemon Squeezy
      const fullMachineId = await (window as any).makiElectron.system.getMachineId()

      // 1. Validar la clave en Lemon Squeezy
      const validateRes = await fetch('https://api.lemonsqueezy.com/v1/licenses/validate', {
        method: 'POST',
        headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ license_key: keyInput.trim() })
      })
      
      const validateData = await validateRes.json()
      
      if (!validateData.valid) {
        throw new Error(validateData.error || 'La clave ingresada no es válida o no existe.')
      }
      
      if (validateData.license_key.status !== 'active') {
        throw new Error('Esta licencia ha sido revocada, expiró o está inactiva.')
      }
      
      // 2. Activar la licencia (atarla a esta máquina)
      const activateRes = await fetch('https://api.lemonsqueezy.com/v1/licenses/activate', {
        method: 'POST',
        headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          license_key: keyInput.trim(),
          instance_name: `PC-${fullMachineId.substring(0,8)}` 
        })
      })
      
      const activateData = await activateRes.json()
      
      if (!activateData.activated) {
        // Puede fallar si ya alcanzó el límite de activaciones (ej. 1 PC)
        throw new Error(activateData.error || 'Esta clave ya alcanzó el límite de dispositivos permitidos.')
      }

      // 3. Determinar el plan comprado según el nombre del producto en Lemon Squeezy
      const productName: string = (validateData.meta?.product_name || '').toLowerCase()
      let detectedPlan = 'independiente'
      if (productName.includes('empresarial')) {
        detectedPlan = 'empresarial'
      } else if (productName.includes('pro')) {
        detectedPlan = 'pro'
      }

      // Guardar en la base de datos local
      await (window as any).makiElectron.db.setConfig('license_status', 'active')
      await (window as any).makiElectron.db.setConfig('license_key', keyInput.trim())
      await (window as any).makiElectron.db.setConfig('license_plan', detectedPlan)

      onSuccess()
    } catch (err: any) {
      setError(err.message || 'Error de conexión con el servidor de licencias.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <motion.div 
        initial={{ scale: 0.9, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }}
        style={{ position: 'relative', width: 460, background: 'rgba(26,29,45,0.95)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: 24, padding: '50px 40px 40px', display: 'flex', flexDirection: 'column', alignItems: 'center', boxShadow: '0 24px 48px rgba(0,0,0,0.5)' }}
      >
        <div style={{ position: 'absolute', top: -32, left: '50%', transform: 'translateX(-50%)', width: 64, height: 64, borderRadius: 16, background: '#1a1d2d', border: '1px solid rgba(0,170,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 16px rgba(0,0,0,0.4)' }}>
          <ShieldCheck size={32} color="#00aaff" />
        </div>
        
        <h1 style={{ color: '#fff', fontSize: 24, fontWeight: 900, margin: '0 0 16px 0', textAlign: 'center' }}>{i.titulo}</h1>
        <p style={{ color: '#9ca3af', fontSize: 14, textAlign: 'center', marginBottom: 32, lineHeight: 1.5 }}>
          {i.descripcion}
        </p>

        <div style={{ width: '100%', position: 'relative', marginBottom: 24 }}>
          <Key size={20} color="#00aaff" style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)' }} />
          <input 
            type="text" 
            placeholder={i.placeholder}
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value.toUpperCase())}
            style={{ width: '100%', padding: '16px 16px 16px 48px', boxSizing: 'border-box', background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, color: '#fff', fontSize: 16, outline: 'none', letterSpacing: '0.05em', fontFamily: 'monospace' }}
          />
        </div>

        {error && (
          <div style={{ width: '100%', background: 'rgba(220,38,38,0.1)', border: '1px solid rgba(220,38,38,0.3)', padding: 12, borderRadius: 8, marginBottom: 24, display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <AlertCircle size={18} color="#ef4444" style={{ flexShrink: 0, marginTop: 2 }} />
            <span style={{ color: '#ef4444', fontSize: 13, lineHeight: 1.4 }}>{error}</span>
          </div>
        )}

        <button 
          onClick={handleActivate}
          disabled={loading || !keyInput}
          style={{ width: '100%', padding: '16px', background: 'linear-gradient(90deg, #00aaff, #0055ff)', border: 'none', borderRadius: 12, color: '#000', fontSize: 16, fontWeight: 800, cursor: loading || !keyInput ? 'not-allowed' : 'pointer', opacity: loading || !keyInput ? 0.7 : 1, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10, boxShadow: '0 8px 24px rgba(0,170,255,0.2)' }}
        >
          {loading ? <Loader2 size={20} className="animate-spin" /> : i.boton}
        </button>

        {machineId && (
          <div style={{ marginTop: 20, fontSize: 11, color: '#6b7280', textAlign: 'center', letterSpacing: '0.05em' }}>
            ID DE EQUIPO: <span style={{ color: '#9ca3af', fontWeight: 600 }}>{machineId}</span>
          </div>
        )}
      </motion.div>
    </div>
  )
}
