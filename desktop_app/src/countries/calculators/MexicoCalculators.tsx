import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Calculator, BarChart3, Percent
} from 'lucide-react'
import { fmt, fmtPct, inputStyle, labelStyle, ResultBox, SectionTitle, InfoCard } from './SharedCalcUI'

type MexCalcTab = 'iva' | 'isr'

function CalcIVA() {
  const [base, setBase] = useState('')
  const [zona, setZona] = useState('general')

  const monto = parseFloat(base) || 0
  const tasa = zona === 'fronteriza' ? 0.08 : 0.16
  const iva = monto * tasa

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
      <div>
        <SectionTitle><Percent size={16} style={{ color: '#00aaff' }} /> Calculadora de IVA (México)</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={labelStyle}>Monto Base (Subtotal antes de IVA)</label>
          <input type="number" placeholder="0.00" value={base} onChange={e => setBase(e.target.value)} style={inputStyle} min={0} />
          
          <label style={labelStyle}>Tasa de IVA / Zona</label>
          <select value={zona} onChange={e => setZona(e.target.value)} style={{ ...inputStyle, cursor: 'pointer', appearance: 'auto' }}>
            <option value="general">Tasa General (16%)</option>
            <option value="fronteriza">Zona Fronteriza (8%)</option>
          </select>

          <InfoCard text="En México, la tasa general de IVA es del 16%, pero existe un estímulo fiscal del 8% aplicable en la Región Fronteriza Norte y Sur." />
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <SectionTitle>Desglose de Impuestos</SectionTitle>
        <ResultBox label="Subtotal" value={fmt(monto)} color="#9ca3af" />
        <ResultBox label={`IVA Calculado (${fmtPct(tasa * 100)})`} value={fmt(iva)} color="#f97316" />
        <div style={{ background: 'rgba(255,255,255,0.03)', border: `1px solid rgba(255,255,255,0.1)`, borderRadius: 10, padding: '16px 18px', marginTop: 10 }}>
          <div style={{ color: '#9ca3af', fontSize: 11 }}>TOTAL (CON IVA)</div>
          <div style={{ color: '#fff', fontSize: 26, fontWeight: 900, marginTop: 4 }}>{fmt(monto + iva)}</div>
        </div>
      </div>
    </div>
  )
}

function CalcISR() {
  const [ingreso, setIngreso] = useState('')
  
  const ing = parseFloat(ingreso) || 0
  
  // Tablas simplificadas ISR (Aproximadas para fines educativos)
  // Limite Inferior, Cuota Fija, Porcentaje
  const tablasMensual = [
    { lim: 0, cuota: 0, pct: 0.0192 },
    { lim: 746.05, cuota: 14.32, pct: 0.064 },
    { lim: 6332.06, cuota: 371.83, pct: 0.1088 },
    { lim: 11128.02, cuota: 893.63, pct: 0.16 },
    { lim: 12935.83, cuota: 1182.88, pct: 0.1792 },
    { lim: 15487.72, cuota: 1640.18, pct: 0.2136 },
    { lim: 31236.50, cuota: 5004.12, pct: 0.2352 },
    { lim: 49233.01, cuota: 9236.89, pct: 0.3 },
    { lim: 93993.91, cuota: 22665.17, pct: 0.32 },
    { lim: 125325.21, cuota: 32691.18, pct: 0.34 },
    { lim: 375975.62, cuota: 117912.32, pct: 0.35 }
  ]

  let isr = 0
  let excedente = 0
  let cuotaFija = 0
  let pct = 0

  const tabla = tablasMensual
  for (let i = tabla.length - 1; i >= 0; i--) {
    if (ing > tabla[i].lim) {
      excedente = ing - tabla[i].lim
      cuotaFija = tabla[i].cuota
      pct = tabla[i].pct
      isr = cuotaFija + (excedente * pct)
      break
    }
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
      <div>
        <SectionTitle><BarChart3 size={16} style={{ color: '#00aaff' }} /> ISR Personas Físicas</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={labelStyle}>Ingreso Gravable (Mensual)</label>
          <input type="number" placeholder="0.00" value={ingreso} onChange={e => setIngreso(e.target.value)} style={inputStyle} min={0} />
          
          <InfoCard text="Cálculo basado en las tarifas de ISR para Personas Físicas (Pagos provisionales mensuales). Resta el límite inferior, multiplica el excedente por el % correspondiente y suma la cuota fija." />
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <SectionTitle>Desglose ISR</SectionTitle>
        <ResultBox label="Base Gravable" value={fmt(ing)} color="#9ca3af" />
        <ResultBox label="Cuota Fija Aplicable" value={fmt(cuotaFija)} color="#00aaff" />
        <ResultBox label={`Excedente al Límite Inf.`} value={fmt(excedente)} color="#00aaff" />
        <ResultBox label={`Tasa Marginal`} value={fmtPct(pct * 100)} color="#eab308" />
        <div style={{ background: 'rgba(34,197,94,0.1)', border: `1px solid rgba(34,197,94,0.3)`, borderRadius: 10, padding: '16px 18px', marginTop: 10 }}>
          <div style={{ color: '#22c55e', fontSize: 11, fontWeight: 700 }}>ISR RETENIDO / A PAGAR</div>
          <div style={{ color: '#22c55e', fontSize: 26, fontWeight: 900, marginTop: 4 }}>{fmt(isr)}</div>
        </div>
        <div style={{ color: '#9ca3af', fontSize: 13, textAlign: 'right' }}>Ingreso Neto Aprox: <strong style={{ color: '#fff' }}>{fmt(ing - isr)}</strong></div>
      </div>
    </div>
  )
}

export default function MexicoCalculators() {
  const [activeTab, setActiveTab] = useState<MexCalcTab>('iva')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 24, borderBottom: '1px solid rgba(255,255,255,0.06)', paddingBottom: 16 }}>
        <button onClick={() => setActiveTab('iva')} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 18px', borderRadius: 10, border: 'none', background: activeTab === 'iva' ? 'rgba(0,170,255,0.15)' : 'transparent', color: activeTab === 'iva' ? '#00aaff' : '#9ca3af', fontWeight: activeTab === 'iva' ? 700 : 500, cursor: 'pointer', transition: 'all 0.2s' }}>
          <Percent size={15} /> IVA
        </button>
        <button onClick={() => setActiveTab('isr')} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 18px', borderRadius: 10, border: 'none', background: activeTab === 'isr' ? 'rgba(0,170,255,0.15)' : 'transparent', color: activeTab === 'isr' ? '#00aaff' : '#9ca3af', fontWeight: activeTab === 'isr' ? 700 : 500, cursor: 'pointer', transition: 'all 0.2s' }}>
          <Calculator size={15} /> ISR
        </button>
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={activeTab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.15 }}>
          {activeTab === 'iva' && <CalcIVA />}
          {activeTab === 'isr' && <CalcISR />}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
