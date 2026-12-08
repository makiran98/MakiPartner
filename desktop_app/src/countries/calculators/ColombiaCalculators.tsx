import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Percent, BarChart3
} from 'lucide-react'
import { fmt, inputStyle, labelStyle, ResultBox, SectionTitle, InfoCard } from './SharedCalcUI'

type ColombiaCalcTab = 'iva' | 'retefuente' | 'renta'

function CalcIVAColombia() {
  const [ventas, setVentas] = useState('')
  const [compras, setCompras] = useState('')
  const [retencionesIVA, setRetencionesIVA] = useState('')
  const [saldoAnterior, setSaldoAnterior] = useState('')

  const v = parseFloat(ventas) || 0
  const c = parseFloat(compras) || 0
  const ret = parseFloat(retencionesIVA) || 0
  const saldoAnt = parseFloat(saldoAnterior) || 0

  const ivaVentas = v * 0.19
  const ivaCompras = c * 0.19
  const ivaBruto = ivaVentas - ivaCompras
  
  let totalPagar = ivaBruto - ret - saldoAnt
  const esSaldoAFavor = totalPagar < 0

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
      <div>
        <SectionTitle><BarChart3 size={16} style={{ color: '#00aaff' }} /> Declaración IVA (19%)</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {[
            { l: 'Total Ventas Gravadas (Base)', v: ventas, set: setVentas },
            { l: 'Total Compras Gravadas (Descontables)', v: compras, set: setCompras },
            { l: 'Retenciones de IVA que le practicaron', v: retencionesIVA, set: setRetencionesIVA },
            { l: 'Saldo a Favor Periodo Anterior', v: saldoAnterior, set: setSaldoAnterior },
          ].map(f => (
            <div key={f.l}>
              <label style={labelStyle}>{f.l}</label>
              <input type="number" placeholder="0.00" value={f.v} onChange={e => f.set(e.target.value)} style={inputStyle} min={0} />
            </div>
          ))}
          <InfoCard text={`Tasa General IVA Colombia: 19%. Recuerda que hay tarifas diferenciales (5% y exentos) que no están en este cálculo básico.`} />
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <SectionTitle>Liquidación IVA (DIAN)</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#d1d5db', fontSize: 13, padding: '5px 0' }}>
            <span>IVA Generado (19%)</span><span style={{ color: '#22c55e', fontWeight: 700 }}>+ {fmt(ivaVentas)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#d1d5db', fontSize: 13, padding: '5px 0' }}>
            <span>IVA Descontable (19%)</span><span style={{ color: '#ff003c', fontWeight: 700 }}>- {fmt(ivaCompras)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#fff', fontSize: 14, fontWeight: 800, padding: '8px 0', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
            <span>Impuesto a Cargo</span><span style={{ color: '#00aaff' }}>{fmt(ivaBruto)}</span>
          </div>
        </div>

        <ResultBox label="(-) Retenciones de IVA y Saldo Ant." value={fmt(ret + saldoAnt)} color="#6b7280" />

        <div style={{ background: esSaldoAFavor ? 'rgba(34,197,94,0.08)' : 'rgba(255,0,60,0.08)', border: `1px solid ${esSaldoAFavor ? 'rgba(34,197,94,0.25)' : 'rgba(255,0,60,0.25)'}`, borderRadius: 10, padding: '16px 18px' }}>
          <div style={{ color: '#9ca3af', fontSize: 11 }}>{esSaldoAFavor ? '✅ SALDO A FAVOR' : '⚠️ TOTAL A PAGAR (DIAN)'}</div>
          <div style={{ color: esSaldoAFavor ? '#22c55e' : '#ff003c', fontSize: 26, fontWeight: 900, marginTop: 4 }}>{fmt(Math.abs(totalPagar))}</div>
        </div>
      </div>
    </div>
  )
}

function CalcRetefuente() {
  const [base, setBase] = useState('')
  const [tasa, setTasa] = useState('11')
  
  const monto = parseFloat(base) || 0
  const t = parseFloat(tasa) || 0
  const retencion = monto * (t / 100)

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
      <div>
        <SectionTitle><Percent size={16} style={{ color: '#f97316' }} /> Retención en la Fuente (Renta)</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={labelStyle}>Valor de la Operación / Pago (Base)</label>
          <input type="number" placeholder="0.00" value={base} onChange={e => setBase(e.target.value)} style={inputStyle} min={0} />
          
          <label style={labelStyle}>Concepto y Tarifa</label>
          <select value={tasa} onChange={e => setTasa(e.target.value)} style={{ ...inputStyle, appearance: 'menulist' }}>
            <option value="11">Honorarios y comisiones - Persona Natural (11%)</option>
            <option value="10">Honorarios y comisiones - Persona Jurídica (10%)</option>
            <option value="4">Servicios en general - P. Jurídica (4%)</option>
            <option value="6">Servicios en general - P. Natural (6%)</option>
            <option value="2.5">Compras generales (2.5%)</option>
            <option value="3.5">Compras generales - P. Natural no declarante (3.5%)</option>
          </select>
          
          <InfoCard text={`Revisa las bases mínimas en UVT aplicables para el año fiscal en curso. Si el monto no supera la base mínima, no se retiene.`} />
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <SectionTitle>Liquidación de Retención</SectionTitle>
        <ResultBox label="Base Sujeta a Retención" value={fmt(monto)} color="#9ca3af" />
        <ResultBox label={`Valor a Retener (${t}%)`} value={fmt(retencion)} color="#f97316" />
        <ResultBox label="Valor Neto a Pagar" value={fmt(monto - retencion)} color="#22c55e" />
      </div>
    </div>
  )
}

const TABS: { id: ColombiaCalcTab; label: string; icon: React.ReactNode; color: string }[] = [
  { id: 'iva', label: 'IVA (19%)', icon: <BarChart3 size={15} />, color: '#00aaff' },
  { id: 'retefuente', label: 'Retefuente', icon: <Percent size={15} />, color: '#f97316' },
]

export default function ColombiaCalculators() {
  const [activeTab, setActiveTab] = useState<ColombiaCalcTab>('iva')

  const renderContent = () => {
    switch (activeTab) {
      case 'iva': return <CalcIVAColombia />
      case 'retefuente': return <CalcRetefuente />
      default: return null
    }
  }

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#0a0c10', position: 'relative' }}>
      <header style={{ padding: '24px 28px', borderBottom: '1px solid rgba(255,255,255,0.05)', background: 'rgba(26,29,45,0.3)' }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: '#fff' }}>Calculadora DIAN (Colombia)</h1>
        <p style={{ margin: '6px 0 0', color: '#9ca3af', fontSize: 13 }}>Liquidación de IVA y Retención en la Fuente.</p>
        
        <div style={{ display: 'flex', gap: 8, marginTop: 20 }}>
          {TABS.map(tab => {
            const isActive = activeTab === tab.id
            return (
              <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8, padding: '8px 16px', borderRadius: 20,
                  fontSize: 13, fontWeight: 600, cursor: 'pointer', transition: 'all 0.2s',
                  background: isActive ? `${tab.color}15` : 'rgba(255,255,255,0.03)',
                  border: `1px solid ${isActive ? `${tab.color}30` : 'transparent'}`,
                  color: isActive ? tab.color : '#9ca3af'
                }}>
                {tab.icon}
                {tab.label}
              </button>
            )
          })}
        </div>
      </header>
      
      <div style={{ flex: 1, padding: 28, overflowY: 'auto' }}>
        <AnimatePresence mode="wait">
          <motion.div key={activeTab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.2 }}>
            {renderContent()}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}
