import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Calculator, Percent, BarChart3
} from 'lucide-react'
import { fmt, inputStyle, labelStyle, ResultBox, SectionTitle, InfoCard } from './SharedCalcUI'

type PeruCalcTab = 'igv' | 'renta_mype' | 'renta_general' | 'detracciones'

function CalcIGV() {
  const [ventas, setVentas] = useState('')
  const [compras, setCompras] = useState('')
  const [percepciones, setPercepciones] = useState('')
  const [retenciones, setRetenciones] = useState('')
  const [saldoAnterior, setSaldoAnterior] = useState('')

  const v = parseFloat(ventas) || 0
  const c = parseFloat(compras) || 0
  const perc = parseFloat(percepciones) || 0
  const ret = parseFloat(retenciones) || 0
  const saldoAnt = parseFloat(saldoAnterior) || 0

  const igvVentas = v * 0.18
  const igvCompras = c * 0.18
  const igvBruto = igvVentas - igvCompras
  
  let totalPagar = igvBruto - perc - ret - saldoAnt
  const esSaldoAFavor = totalPagar < 0

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
      <div>
        <SectionTitle><BarChart3 size={16} style={{ color: '#00e5ff' }} /> Declaración Mensual IGV (18%)</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {[
            { l: 'Base Imponible Ventas Netas', v: ventas, set: setVentas },
            { l: 'Base Imponible Compras Netas', v: compras, set: setCompras },
            { l: 'Percepciones del Período', v: percepciones, set: setPercepciones },
            { l: 'Retenciones del Período', v: retenciones, set: setRetenciones },
            { l: 'Saldo a Favor del Período Anterior', v: saldoAnterior, set: setSaldoAnterior },
          ].map(f => (
            <div key={f.l}>
              <label style={labelStyle}>{f.l}</label>
              <input type="number" placeholder="0.00" value={f.v} onChange={e => f.set(e.target.value)} style={inputStyle} min={0} />
            </div>
          ))}
          <InfoCard text={`Tasa de IGV Vigente (18%): Incluye 16% de IGV y 2% de Impuesto de Promoción Municipal (IPM).`} />
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <SectionTitle>Liquidación IGV</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#d1d5db', fontSize: 13, padding: '5px 0' }}>
            <span>IGV Ventas (18%)</span><span style={{ color: '#22c55e', fontWeight: 700 }}>+ {fmt(igvVentas)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#d1d5db', fontSize: 13, padding: '5px 0' }}>
            <span>IGV Compras (Crédito Fiscal)</span><span style={{ color: '#ff003c', fontWeight: 700 }}>- {fmt(igvCompras)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#fff', fontSize: 14, fontWeight: 800, padding: '8px 0', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
            <span>Impuesto Resultante</span><span style={{ color: '#00e5ff' }}>{fmt(igvBruto)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#d1d5db', fontSize: 12, padding: '5px 0' }}>
            <span>(-) Saldo Anterior / Percep / Retenc</span><span>- {fmt(perc + ret + saldoAnt)}</span>
          </div>
        </div>

        <div style={{ background: esSaldoAFavor ? 'rgba(34,197,94,0.08)' : 'rgba(255,0,60,0.08)', border: `1px solid ${esSaldoAFavor ? 'rgba(34,197,94,0.25)' : 'rgba(255,0,60,0.25)'}`, borderRadius: 10, padding: '16px 18px' }}>
          <div style={{ color: '#9ca3af', fontSize: 11 }}>{esSaldoAFavor ? '✅ SALDO A FAVOR DEL CONTRIBUYENTE' : '⚠️ IMPUESTO A PAGAR (Tributo 1011)'}</div>
          <div style={{ color: esSaldoAFavor ? '#22c55e' : '#ff003c', fontSize: 26, fontWeight: 900, marginTop: 4 }}>{fmt(Math.abs(totalPagar))}</div>
        </div>
      </div>
    </div>
  )
}

function CalcRentaMype() {
  const [ingresos, setIngresos] = useState('')
  const [gastos, setGastos] = useState('')

  const ing = parseFloat(ingresos) || 0
  const gas = parseFloat(gastos) || 0
  const utilidad = Math.max(0, ing - gas)
  
  const UIT_2026 = 5150 // Ejemplo supuesto UIT
  const limite15UIT = 15 * UIT_2026
  
  let irCausado = 0
  if (utilidad <= limite15UIT) {
    irCausado = utilidad * 0.10
  } else {
    irCausado = (limite15UIT * 0.10) + ((utilidad - limite15UIT) * 0.295)
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
      <div>
        <SectionTitle><Calculator size={16} style={{ color: '#f97316' }} /> Renta Anual (Régimen MYPE Tributario)</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={labelStyle}>Ingresos Netos Anuales</label>
          <input type="number" placeholder="0.00" value={ingresos} onChange={e => setIngresos(e.target.value)} style={inputStyle} min={0} />
          
          <label style={labelStyle}>Gastos y Costos Deducibles</label>
          <input type="number" placeholder="0.00" value={gastos} onChange={e => setGastos(e.target.value)} style={inputStyle} min={0} />
          
          <InfoCard text={`Tramos MYPE 2026 (UIT S/${UIT_2026}):\n- Hasta 15 UIT: 10%\n- Más de 15 UIT: 29.5%`} />
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
         <SectionTitle>Liquidación Anual de Renta</SectionTitle>
         <ResultBox label="Utilidad Neta Imponible" value={fmt(utilidad)} color="#f59e0b" />
         <ResultBox label="Impuesto a la Renta (MYPE)" value={fmt(irCausado)} color="#ff003c" sub={utilidad > limite15UIT ? "Calculado en dos tramos (10% y 29.5%)" : "Tasa del 10% aplicada"} />
      </div>
    </div>
  )
}

function CalcDetracciones() {
  const [importe, setImporte] = useState('')
  const [tasa, setTasa] = useState('12')

  const val = parseFloat(importe) || 0
  const t = parseFloat(tasa) || 0
  const detraccion = val * (t / 100)

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
      <div>
        <SectionTitle><Percent size={16} style={{ color: '#22c55e' }} /> Cálculo de Detracciones (SPOT)</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={labelStyle}>Importe Total de la Operación (Soles)</label>
          <input type="number" placeholder="0.00" value={importe} onChange={e => setImporte(e.target.value)} style={inputStyle} min={0} />
          
          <label style={labelStyle}>Porcentaje de Detracción (%)</label>
          <select value={tasa} onChange={e => setTasa(e.target.value)} style={{ ...inputStyle, appearance: 'menulist' }}>
            <option value="12">12% - Otros Servicios / Intermediación Laboral</option>
            <option value="10">10% - Transporte de Carga / Arrendamiento</option>
            <option value="4">4% - Transporte de Pasajeros / Construcción</option>
            <option value="1.5">1.5% - Bienes del Anexo 1</option>
          </select>
          
          <InfoCard text="La detracción aplica si el importe de la operación supera los S/ 700.00 (para la mayoría de servicios)." />
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <SectionTitle>Monto a Depositar al Banco de la Nación</SectionTitle>
        <ResultBox label="Monto de Detracción (SPOT)" value={fmt(detraccion)} color="#22c55e" />
        <ResultBox label="Saldo a Pagar al Proveedor" value={fmt(val - detraccion)} color="#9ca3af" />
      </div>
    </div>
  )
}

const TABS: { id: PeruCalcTab; label: string; icon: React.ReactNode; color: string }[] = [
  { id: 'igv', label: 'IGV (18%)', icon: <BarChart3 size={15} />, color: '#00e5ff' },
  { id: 'renta_mype', label: 'Renta MYPE', icon: <Calculator size={15} />, color: '#f97316' },
  { id: 'detracciones', label: 'Detracciones (SPOT)', icon: <Percent size={15} />, color: '#22c55e' }
]

export default function PeruCalculators() {
  const [activeTab, setActiveTab] = useState<PeruCalcTab>('igv')

  const renderContent = () => {
    switch (activeTab) {
      case 'igv': return <CalcIGV />
      case 'renta_mype': return <CalcRentaMype />
      case 'detracciones': return <CalcDetracciones />
      default: return null
    }
  }

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#0a0c10', position: 'relative' }}>
      <header style={{ padding: '24px 28px', borderBottom: '1px solid rgba(255,255,255,0.05)', background: 'rgba(26,29,45,0.3)' }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: '#fff' }}>Calculadora SUNAT (Perú)</h1>
        <p style={{ margin: '6px 0 0', color: '#9ca3af', fontSize: 13 }}>Liquidación de impuestos, detracciones y renta anual.</p>
        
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
