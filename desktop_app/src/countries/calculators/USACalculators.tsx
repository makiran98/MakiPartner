import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Calculator, BarChart3
} from 'lucide-react'
import { fmt, fmtPct, inputStyle, labelStyle, ResultBox, SectionTitle, InfoCard } from './SharedCalcUI'

type USACalcTab = 'sales_tax' | 'income_tax'

function CalcSalesTax() {
  const [base, setBase] = useState('')
  const [stateRate, setStateRate] = useState('')
  const [localRate, setLocalRate] = useState('')

  const monto = parseFloat(base) || 0
  const state = parseFloat(stateRate) || 0
  const local = parseFloat(localRate) || 0

  const stateTaxAmount = monto * (state / 100)
  const localTaxAmount = monto * (local / 100)
  const totalTax = stateTaxAmount + localTaxAmount

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
      <div>
        <SectionTitle><BarChart3 size={16} style={{ color: '#00e5ff' }} /> Sales Tax Calculator</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={labelStyle}>Total Sales (Taxable)</label>
          <input type="number" placeholder="0.00" value={base} onChange={e => setBase(e.target.value)} style={inputStyle} min={0} />
          
          <label style={labelStyle}>State Sales Tax Rate (%)</label>
          <input type="number" placeholder="0.00" value={stateRate} onChange={e => setStateRate(e.target.value)} style={inputStyle} min={0} />

          <label style={labelStyle}>Local/County Sales Tax Rate (%)</label>
          <input type="number" placeholder="0.00" value={localRate} onChange={e => setLocalRate(e.target.value)} style={inputStyle} min={0} />

          <InfoCard text={`Sales tax in the US varies by State and sometimes by County/City. E.g., California base is 7.25%, but local taxes can push it over 10%.`} />
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <SectionTitle>Tax Breakdown</SectionTitle>
        <ResultBox label="State Tax Amount" value={fmt(stateTaxAmount)} color="#00e5ff" />
        <ResultBox label="Local Tax Amount" value={fmt(localTaxAmount)} color="#f97316" />
        <ResultBox label="Total Sales Tax to Remit" value={fmt(totalTax)} color="#22c55e" />
        <div style={{ background: 'rgba(255,255,255,0.03)', border: `1px solid rgba(255,255,255,0.1)`, borderRadius: 10, padding: '16px 18px', marginTop: 10 }}>
          <div style={{ color: '#9ca3af', fontSize: 11 }}>TOTAL INCLUDING TAX</div>
          <div style={{ color: '#fff', fontSize: 26, fontWeight: 900, marginTop: 4 }}>{fmt(monto + totalTax)}</div>
        </div>
      </div>
    </div>
  )
}

function CalcIncomeTax() {
  const [income, setIncome] = useState('')
  const [status, setStatus] = useState('single')
  
  const inc = parseFloat(income) || 0
  
  // Simplified Brackets for 2026 (Projections)
  const bracketsSingle = [
    { upTo: 11600, rate: 0.10, flat: 0 },
    { upTo: 47150, rate: 0.12, flat: 1160 },
    { upTo: 100525, rate: 0.22, flat: 5426 },
    { upTo: 191950, rate: 0.24, flat: 17168 },
    { upTo: 243725, rate: 0.32, flat: 39110 },
    { upTo: 609350, rate: 0.35, flat: 55678 },
    { upTo: Infinity, rate: 0.37, flat: 183646 }
  ]

  const bracketsMarried = [
    { upTo: 23200, rate: 0.10, flat: 0 },
    { upTo: 94300, rate: 0.12, flat: 2320 },
    { upTo: 201050, rate: 0.22, flat: 10852 },
    { upTo: 383900, rate: 0.24, flat: 34337 },
    { upTo: 487450, rate: 0.32, flat: 78221 },
    { upTo: 731200, rate: 0.35, flat: 111357 },
    { upTo: Infinity, rate: 0.37, flat: 196670 }
  ]

  const activeBrackets = status === 'single' ? bracketsSingle : bracketsMarried

  let tax = 0
  let prevUpTo = 0
  for (let b of activeBrackets) {
    if (inc > prevUpTo) {
      const taxableInBracket = Math.min(inc, b.upTo) - prevUpTo
      tax += taxableInBracket * b.rate
    }
    prevUpTo = b.upTo
  }

  const effectiveRate = inc > 0 ? (tax / inc) * 100 : 0

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
      <div>
        <SectionTitle><Calculator size={16} style={{ color: '#8a2be2' }} /> Federal Income Tax Estimator</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={labelStyle}>Taxable Income ($)</label>
          <input type="number" placeholder="0.00" value={income} onChange={e => setIncome(e.target.value)} style={inputStyle} min={0} />
          
          <label style={labelStyle}>Filing Status</label>
          <select value={status} onChange={e => setStatus(e.target.value)} style={{ ...inputStyle, appearance: 'menulist' }}>
            <option value="single">Single</option>
            <option value="married">Married Filing Jointly</option>
          </select>
          
          <InfoCard text={`This is a simplified estimation using standard IRS federal brackets. Does not include State Income Tax or FICA.`} />
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <SectionTitle>Estimated Tax Liability</SectionTitle>
        <ResultBox label="Total Federal Income Tax" value={fmt(tax)} color="#ff003c" />
        <ResultBox label="Effective Tax Rate" value={fmtPct(effectiveRate)} color="#9ca3af" />
        <ResultBox label="Net After Tax" value={fmt(inc - tax)} color="#22c55e" />
      </div>
    </div>
  )
}

const TABS: { id: USACalcTab; label: string; icon: React.ReactNode; color: string }[] = [
  { id: 'sales_tax', label: 'Sales Tax', icon: <BarChart3 size={15} />, color: '#00e5ff' },
  { id: 'income_tax', label: 'Income Tax', icon: <Calculator size={15} />, color: '#8a2be2' },
]

export default function USACalculators() {
  const [activeTab, setActiveTab] = useState<USACalcTab>('sales_tax')

  const renderContent = () => {
    switch (activeTab) {
      case 'sales_tax': return <CalcSalesTax />
      case 'income_tax': return <CalcIncomeTax />
      default: return null
    }
  }

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#0a0c10', position: 'relative' }}>
      <header style={{ padding: '24px 28px', borderBottom: '1px solid rgba(255,255,255,0.05)', background: 'rgba(26,29,45,0.3)' }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: '#fff' }}>IRS Calculators (USA)</h1>
        <p style={{ margin: '6px 0 0', color: '#9ca3af', fontSize: 13 }}>Federal Income Tax and State Sales Tax estimator.</p>
        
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
