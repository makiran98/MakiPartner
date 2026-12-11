import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Users, Calendar, FileText,
  Clock, TrendingDown, Award, Briefcase,
  Copy, CheckCircle2, Info, AlertTriangle
} from 'lucide-react'

// ─── Constantes Legales Ecuador 2026 ─────────────────────────────────────────
const SBU = 482           // SBU Ecuador 2026 — Acuerdo MDT-2025-195 (vigente desde 01/01/2026)
const IESS_PATRON = 0.1115  // 11.15%
const IESS_IND = 0.0945     // 9.45%
const FONDO_RES = 0.0833    // 8.33%
const DECIMO_4TO = SBU      // $482

type LaboralTab = 'rol' | 'decimos' | 'utilidades' | 'liquidacion_renuncia' | 'liquidacion_despido' | 'horas_extra' | 'fondo_reserva'

// ─── Helpers ──────────────────────────────────────────────────────────────────
const fmt = (n: number) => `$${Math.abs(n).toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const inputStyle: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box',
  padding: '11px 14px', background: 'rgba(0,0,0,0.25)',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: 8, color: '#fff', fontSize: 14, outline: 'none'
}
const labelStyle: React.CSSProperties = {
  display: 'block', color: '#9ca3af', fontSize: 11,
  marginBottom: 5, textTransform: 'uppercase' as const, letterSpacing: '0.06em'
}
const selectStyle: React.CSSProperties = { ...inputStyle, appearance: 'none' as const }

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h3 style={{ color: '#fff', fontSize: 15, fontWeight: 700, margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: 8 }}>{children}</h3>
}

function InfoCard({ text }: { text: string }) {
  return (
    <div style={{ background: 'rgba(0,170,255,0.04)', border: '1px solid rgba(0,170,255,0.1)', borderRadius: 8, padding: '10px 14px', display: 'flex', gap: 8, alignItems: 'flex-start' }}>
      <Info size={14} style={{ color: '#00aaff', flexShrink: 0, marginTop: 1 }} />
      <span style={{ color: '#6b7280', fontSize: 12, lineHeight: 1.6 }}>{text}</span>
    </div>
  )
}

function LegalTag({ text }: { text: string }) {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
      <CheckCircle2 size={12} style={{ color: '#22c55e', flexShrink: 0, marginTop: 2 }} />
      <span style={{ color: '#6b7280', fontSize: 11 }}>{text}</span>
    </div>
  )
}

function RowResult({ label, value, color = '#d1d5db', bold = false, border = true }: { label: string; value: string; color?: string; bold?: boolean; border?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 0', borderBottom: border ? '1px solid rgba(255,255,255,0.04)' : 'none' }}>
      <span style={{ color: '#9ca3af', fontSize: 12 }}>{label}</span>
      <span style={{ color, fontSize: bold ? 15 : 13, fontWeight: bold ? 800 : 600 }}>{value}</span>
    </div>
  )
}

function ResultBox({ label, value, color = '#00aaff', sub }: { label: string; value: string; color?: string; sub?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div style={{ background: `${color}08`, border: `1px solid ${color}25`, borderRadius: 10, padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      <div>
        <div style={{ color: '#9ca3af', fontSize: 11 }}>{label}</div>
        <div style={{ color, fontSize: 22, fontWeight: 800, marginTop: 2 }}>{value}</div>
        {sub && <div style={{ color: '#6b7280', fontSize: 11, marginTop: 2 }}>{sub}</div>}
      </div>
      <button onClick={() => { navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
        style={{ background: 'transparent', border: 'none', color: copied ? '#22c55e' : '#6b7280', cursor: 'pointer', padding: 6 }}>
        {copied ? <CheckCircle2 size={15} /> : <Copy size={15} />}
      </button>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// ─── ROL DE PAGOS MENSUAL ─────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
function RolPagos() {
  const [nombre, setNombre] = useState('')
  const [sueldo, setSueldo] = useState('')
  const [horasExtra50, setHorasExtra50] = useState('0')
  const [horasExtra100, setHorasExtra100] = useState('0')
  const [comisiones, setComisiones] = useState('0')
  const [otrosIngresos, setOtrosIngresos] = useState('0')
  const [anticipos, setAnticipos] = useState('0')
  const [otrosEgresos, setOtrosEgresos] = useState('0')

  const s = parseFloat(sueldo) || 0
  const valorHora = s / 240  // 30 días × 8 horas

  // Ingresos
  const incHE50 = (parseFloat(horasExtra50) || 0) * valorHora * 1.5
  const incHE100 = (parseFloat(horasExtra100) || 0) * valorHora * 2
  const incComisiones = parseFloat(comisiones) || 0
  const incOtros = parseFloat(otrosIngresos) || 0
  const totalIngresos = s + incHE50 + incHE100 + incComisiones + incOtros

  // Egresos
  const iessInd = totalIngresos * IESS_IND
  const anticiposV = parseFloat(anticipos) || 0
  const otrosEgresosV = parseFloat(otrosEgresos) || 0
  const totalEgresos = iessInd + anticiposV + otrosEgresosV

  const sueldoNeto = totalIngresos - totalEgresos

  // Beneficios mensuales acumulados
  const decimo13Mensual = s / 12
  const decimo14Mensual = DECIMO_4TO / 12
  const fondoReservaMensual = s * FONDO_RES
  const iessPatronal = totalIngresos * IESS_PATRON
  const costoTotal = totalIngresos + iessPatronal + decimo13Mensual + decimo14Mensual + fondoReservaMensual

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
      {/* Datos */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <SectionTitle><Users size={16} style={{ color: '#00aaff' }} /> Datos del Empleado</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={labelStyle}>Nombre del Empleado</label>
            <input type="text" placeholder="Ej. María Rodríguez" value={nombre} onChange={e => setNombre(e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Sueldo Base Mensual ($)</label>
            <input type="number" placeholder="482.00" value={sueldo} onChange={e => setSueldo(e.target.value)} style={inputStyle} min={SBU} />
          </div>

          <div style={{ height: 1, background: 'rgba(255,255,255,0.06)' }} />
          <div style={{ color: '#9ca3af', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Ingresos Adicionales</div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={labelStyle}>Horas Extra 50% (horas)</label>
              <input type="number" placeholder="0" value={horasExtra50} onChange={e => setHorasExtra50(e.target.value)} style={inputStyle} min={0} />
            </div>
            <div>
              <label style={labelStyle}>Horas Extra 100% (horas)</label>
              <input type="number" placeholder="0" value={horasExtra100} onChange={e => setHorasExtra100(e.target.value)} style={inputStyle} min={0} />
            </div>
          </div>
          <div>
            <label style={labelStyle}>Comisiones / Bonos ($)</label>
            <input type="number" placeholder="0.00" value={comisiones} onChange={e => setComisiones(e.target.value)} style={inputStyle} min={0} />
          </div>
          <div>
            <label style={labelStyle}>Otros Ingresos ($)</label>
            <input type="number" placeholder="0.00" value={otrosIngresos} onChange={e => setOtrosIngresos(e.target.value)} style={inputStyle} min={0} />
          </div>

          <div style={{ height: 1, background: 'rgba(255,255,255,0.06)' }} />
          <div style={{ color: '#9ca3af', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Descuentos Adicionales</div>

          <div>
            <label style={labelStyle}>Anticipos de Quincena ($)</label>
            <input type="number" placeholder="0.00" value={anticipos} onChange={e => setAnticipos(e.target.value)} style={inputStyle} min={0} />
          </div>
          <div>
            <label style={labelStyle}>Otros Descuentos ($)</label>
            <input type="number" placeholder="0.00" value={otrosEgresos} onChange={e => setOtrosEgresos(e.target.value)} style={inputStyle} min={0} />
          </div>
        </div>
      </div>

      {/* Rol impreso */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <SectionTitle><FileText size={16} style={{ color: '#0055ff' }} /> Rol de Pagos — {nombre || 'Empleado'}</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 20 }}>

          {/* Ingresos */}
          <div style={{ marginBottom: 14 }}>
            <div style={{ color: '#22c55e', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>INGRESOS</div>
            <RowResult label="Sueldo Base" value={fmt(s)} color="#d1d5db" />
            {incHE50 > 0 && <RowResult label={`Horas Extra 50% (${horasExtra50}h × ${fmt(valorHora * 1.5)}/h)`} value={fmt(incHE50)} color="#f59e0b" />}
            {incHE100 > 0 && <RowResult label={`Horas Extra 100% (${horasExtra100}h × ${fmt(valorHora * 2)}/h)`} value={fmt(incHE100)} color="#f59e0b" />}
            {incComisiones > 0 && <RowResult label="Comisiones / Bonos" value={fmt(incComisiones)} color="#d1d5db" />}
            {incOtros > 0 && <RowResult label="Otros Ingresos" value={fmt(incOtros)} color="#d1d5db" />}
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderTop: '1px solid rgba(255,255,255,0.08)', marginTop: 4 }}>
              <span style={{ color: '#22c55e', fontWeight: 700, fontSize: 13 }}>TOTAL INGRESOS</span>
              <span style={{ color: '#22c55e', fontWeight: 800, fontSize: 15 }}>{fmt(totalIngresos)}</span>
            </div>
          </div>

          {/* Egresos */}
          <div style={{ marginBottom: 14 }}>
            <div style={{ color: '#ff003c', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>DESCUENTOS</div>
            <RowResult label={`IESS Individual (${(IESS_IND * 100).toFixed(2)}%)`} value={`- ${fmt(iessInd)}`} color="#ff003c" />
            {anticiposV > 0 && <RowResult label="Anticipos de Quincena" value={`- ${fmt(anticiposV)}`} color="#ff003c" />}
            {otrosEgresosV > 0 && <RowResult label="Otros Descuentos" value={`- ${fmt(otrosEgresosV)}`} color="#ff003c" />}
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderTop: '1px solid rgba(255,255,255,0.08)', marginTop: 4 }}>
              <span style={{ color: '#ff003c', fontWeight: 700, fontSize: 13 }}>TOTAL DESCUENTOS</span>
              <span style={{ color: '#ff003c', fontWeight: 800, fontSize: 15 }}>{fmt(totalEgresos)}</span>
            </div>
          </div>

          {/* Neto */}
          <div style={{ background: 'rgba(0,170,255,0.06)', border: '1px solid rgba(0,170,255,0.2)', borderRadius: 10, padding: '14px 18px' }}>
            <div style={{ color: '#9ca3af', fontSize: 11 }}>SUELDO NETO A RECIBIR</div>
            <div style={{ color: '#00aaff', fontSize: 30, fontWeight: 900, marginTop: 4 }}>{fmt(sueldoNeto)}</div>
          </div>
        </div>

        {/* Costo empleador */}
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 16 }}>
          <div style={{ color: '#9ca3af', fontSize: 11, textTransform: 'uppercase', marginBottom: 10 }}>COSTO TOTAL EMPLEADOR (Mensual)</div>
          <RowResult label="Sueldo Bruto" value={fmt(totalIngresos)} />
          <RowResult label={`IESS Patronal (${(IESS_PATRON * 100).toFixed(2)}%)`} value={fmt(iessPatronal)} color="#f59e0b" />
          <RowResult label="Décimo Tercero (acumulado)" value={fmt(decimo13Mensual)} color="#0055ff" />
          <RowResult label="Décimo Cuarto (acumulado)" value={fmt(decimo14Mensual)} color="#0055ff" />
          <RowResult label="Fondo de Reserva (8.33%)" value={fmt(fondoReservaMensual)} color="#0055ff" />
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderTop: '1px solid rgba(255,255,255,0.08)', marginTop: 4 }}>
            <span style={{ color: '#fff', fontWeight: 700, fontSize: 13 }}>COSTO REAL TOTAL</span>
            <span style={{ color: '#fff', fontWeight: 900, fontSize: 16 }}>{fmt(costoTotal)}</span>
          </div>
        </div>
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// ─── DÉCIMO TERCERO Y CUARTO ──────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
function Decimos() {
  const [sueldoMensual, setSueldoMensual] = useState('')
  const [mesesTrabajados, setMesesTrabajados] = useState('12')
  const [diasTrabajados, setDiasTrabajados] = useState('0')
  const [region, setRegion] = useState<'sierra' | 'costa'>('sierra')

  const s = parseFloat(sueldoMensual) || 0
  const meses = parseFloat(mesesTrabajados) || 0
  const dias = parseFloat(diasTrabajados) || 0
  const totalDias = meses * 30 + dias

  // Décimo Tercero: proporcional a días trabajados en el período (1 dic - 30 nov)
  const decimo3Proporcional = s * (totalDias / 360)
  const decimo3Completo = s  // Si trabajó el año completo

  // Décimo Cuarto: proporcional al período regional
  // Sierra: 1 agosto - 31 julio | Costa: 1 marzo - 28 febrero
  const decimo4Proporcional = DECIMO_4TO * (totalDias / 360)
  const decimo4Completo = DECIMO_4TO

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
      <div>
        <SectionTitle><Award size={16} style={{ color: '#f59e0b' }} /> Datos del Período</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={labelStyle}>Sueldo mensual promedio del período ($)</label>
            <input type="number" placeholder="482.00" value={sueldoMensual} onChange={e => setSueldoMensual(e.target.value)} style={inputStyle} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={labelStyle}>Meses completos</label>
              <select value={mesesTrabajados} onChange={e => setMesesTrabajados(e.target.value)} style={selectStyle}>
                {[...Array(13)].map((_, i) => <option key={i} value={i}>{i} {i === 1 ? 'mes' : 'meses'}</option>)}
              </select>
            </div>
            <div>
              <label style={labelStyle}>Días adicionales</label>
              <input type="number" placeholder="0" min={0} max={29} value={diasTrabajados} onChange={e => setDiasTrabajados(e.target.value)} style={inputStyle} />
            </div>
          </div>
          <div>
            <label style={labelStyle}>Región (para Décimo Cuarto)</label>
            <div style={{ display: 'flex', gap: 8 }}>
              {[{ id: 'sierra', l: 'Sierra / Oriente (ago-jul)' }, { id: 'costa', l: 'Costa / Galápagos (mar-feb)' }].map(r => (
                <button key={r.id} onClick={() => setRegion(r.id as typeof region)}
                  style={{ flex: 1, padding: '9px 8px', borderRadius: 8, border: `1px solid ${region === r.id ? 'rgba(245,158,11,0.4)' : 'rgba(255,255,255,0.08)'}`, background: region === r.id ? 'rgba(245,158,11,0.08)' : 'transparent', color: region === r.id ? '#f59e0b' : '#6b7280', fontWeight: 700, fontSize: 11, cursor: 'pointer' }}>
                  {r.l}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div style={{ marginTop: 14, background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 16 }}>
          <div style={{ color: '#9ca3af', fontSize: 11, textTransform: 'uppercase', marginBottom: 10 }}>Base Legal</div>
          <LegalTag text="Décimo Tercero: Art. 111 Código del Trabajo. Una remuneración mensual. Período: 1 dic - 30 nov. Pago: hasta el 24 de diciembre." />
          <div style={{ marginTop: 8 }} />
          <LegalTag text="Décimo Cuarto: Art. 113 Código del Trabajo. Un Salario Básico Unificado ($482). Período regional. Puede pagarse mensualmente (acumulación)." />
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <SectionTitle>Cálculo de Décimos</SectionTitle>

        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 18 }}>
          <div style={{ color: '#f59e0b', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', marginBottom: 12 }}>DÉCIMO TERCERO</div>
          <RowResult label="Sueldo base del período" value={fmt(s)} />
          <RowResult label="Días laborados" value={`${totalDias} / 360 días`} />
          <RowResult label="Fórmula" value={`${fmt(s)} × ${totalDias}/360`} />
          <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', margin: '8px 0' }} />
          <ResultBox label="Décimo Tercero Proporcional" value={fmt(decimo3Proporcional)} color="#f59e0b" sub={`Si trabajó el año completo: ${fmt(decimo3Completo)}`} />

          <div style={{ background: 'rgba(245,158,11,0.06)', border: '1px solid rgba(245,158,11,0.15)', borderRadius: 8, padding: '10px 12px', marginTop: 10 }}>
            <div style={{ color: '#9ca3af', fontSize: 10, textTransform: 'uppercase', marginBottom: 4 }}>Acumulación mensual (provisión)</div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#d1d5db', fontSize: 12 }}>Por mes: {fmt(s / 12)}</span>
              <span style={{ color: '#d1d5db', fontSize: 12 }}>Por día: {fmt(s / 360)}</span>
            </div>
          </div>
        </div>

        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 18 }}>
          <div style={{ color: '#0055ff', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', marginBottom: 12 }}>DÉCIMO CUARTO — {region === 'sierra' ? 'SIERRA/ORIENTE' : 'COSTA/GALÁPAGOS'}</div>
          <RowResult label="SBU 2026" value={fmt(DECIMO_4TO)} />
          <RowResult label="Días laborados" value={`${totalDias} / 360 días`} />
          <RowResult label="Fórmula" value={`$${DECIMO_4TO} × ${totalDias}/360`} />
          <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', margin: '8px 0' }} />
          <ResultBox label="Décimo Cuarto Proporcional" value={fmt(decimo4Proporcional)} color="#0055ff" sub={`Año completo: ${fmt(decimo4Completo)}`} />

          <div style={{ background: 'rgba(0,85,255,0.06)', border: '1px solid rgba(0,85,255,0.15)', borderRadius: 8, padding: '10px 12px', marginTop: 10 }}>
            <div style={{ color: '#9ca3af', fontSize: 10, textTransform: 'uppercase', marginBottom: 4 }}>Acumulación mensual (provisión)</div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#d1d5db', fontSize: 12 }}>Por mes: {fmt(DECIMO_4TO / 12)}</span>
              <span style={{ color: '#d1d5db', fontSize: 12 }}>Por día: {fmt(DECIMO_4TO / 360)}</span>
            </div>
          </div>
        </div>

        <ResultBox label="TOTAL DÉCIMOS (3ro + 4to)" value={fmt(decimo3Proporcional + decimo4Proporcional)} color="#22c55e" sub="Suma de ambos décimos proporcionales" />
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// ─── FONDO DE RESERVA ─────────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
function FondoReserva() {
  const [sueldo, setSueldo] = useState('')
  const [modos, setModos] = useState<'iess' | 'mensual'>('mensual')
  const [mesesAntiguedad, setMesesAntiguedad] = useState('24')

  const s = parseFloat(sueldo) || 0
  const meses = parseFloat(mesesAntiguedad) || 0
  const fondoMensual = s * FONDO_RES
  const fondoAcumulado = fondoMensual * Math.max(0, meses - 12) // Aplica desde mes 13

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
      <div>
        <SectionTitle><Calendar size={16} style={{ color: '#22c55e' }} /> Fondo de Reserva</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={labelStyle}>Remuneración mensual ($)</label>
            <input type="number" placeholder="482.00" value={sueldo} onChange={e => setSueldo(e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Antigüedad en la empresa (meses)</label>
            <input type="number" placeholder="24" value={mesesAntiguedad} onChange={e => setMesesAntiguedad(e.target.value)} style={inputStyle} min={0} />
          </div>
          <div>
            <label style={{ ...labelStyle, marginBottom: 8 }}>Modalidad de Pago</label>
            <div style={{ display: 'flex', gap: 8 }}>
              {[{ id: 'mensual', l: 'Pago Mensual Directo' }, { id: 'iess', l: 'Acumulado en IESS' }].map(m => (
                <button key={m.id} onClick={() => setModos(m.id as typeof modos)}
                  style={{ flex: 1, padding: '9px 8px', borderRadius: 8, border: `1px solid ${modos === m.id ? 'rgba(34,197,94,0.4)' : 'rgba(255,255,255,0.08)'}`, background: modos === m.id ? 'rgba(34,197,94,0.08)' : 'transparent', color: modos === m.id ? '#22c55e' : '#6b7280', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                  {m.l}
                </button>
              ))}
            </div>
          </div>
        </div>
        <InfoCard text="El Fondo de Reserva aplica desde el segundo año de trabajo (a partir del mes 13). Equivale al 8.33% de la remuneración. El trabajador puede optar por recibirlo mensualmente o acumularlo en el IESS." />
        <div style={{ marginTop: 12, background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 16 }}>
          <LegalTag text="Art. 196 Código del Trabajo: Aplica a partir del primer mes del segundo año de servicio." />
          <div style={{ marginTop: 6 }} />
          <LegalTag text="Si se paga mensualmente, el empleador no deposita al IESS. El trabajador lo recibe en su rol." />
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <SectionTitle>Resultado</SectionTitle>
        {meses < 13 ? (
          <div style={{ background: 'rgba(245,158,11,0.06)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: 12, padding: 20, textAlign: 'center' }}>
            <AlertTriangle size={32} style={{ color: '#f59e0b', marginBottom: 10, display: 'block', margin: '0 auto 10px' }} />
            <div style={{ color: '#f59e0b', fontWeight: 700, fontSize: 14 }}>Fondo de Reserva no aplica aún</div>
            <div style={{ color: '#6b7280', fontSize: 12, marginTop: 6 }}>El empleado tiene {meses} meses. El fondo aplica a partir del mes 13 de trabajo continuo.</div>
            <div style={{ color: '#9ca3af', fontSize: 12, marginTop: 8 }}>Faltan {Math.max(0, 13 - meses)} meses para que aplique.</div>
          </div>
        ) : (
          <>
            <ResultBox label="Fondo de Reserva Mensual (8.33%)" value={fmt(fondoMensual)} color="#22c55e" sub={`8.33% × ${fmt(s)}`} />
            <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <RowResult label="Sueldo base" value={fmt(s)} />
              <RowResult label="Porcentaje Fondo Reserva" value="8.33%" color="#22c55e" />
              <RowResult label="Meses con derecho" value={`${Math.max(0, meses - 12)} meses`} />
              <RowResult label="Fondo acumulado estimado" value={fmt(fondoAcumulado)} color="#00aaff" bold />
            </div>
            {modos === 'mensual'
              ? <InfoCard text={`En modalidad mensual: el trabajador recibe ${fmt(fondoMensual)} extra en su rol cada mes. No se deposita al IESS.`} />
              : <InfoCard text={`En modalidad IESS: el empleador deposita ${fmt(fondoMensual)} mensualmente en la cuenta de fondo de reserva del IESS a nombre del trabajador.`} />
            }
          </>
        )}
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// ─── UTILIDADES ───────────────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
function Utilidades() {
  const [utilidadesLiquidas, setUtilidadesLiquidas] = useState('')
  const [diasTrabajados, setDiasTrabajados] = useState('')
  const [diasTotalesEmpresa, setDiasTotalesEmpresa] = useState('')
  const [cargas, setCargas] = useState('0')
  const [totalCargasEmpresa, setTotalCargasEmpresa] = useState('0')


  const util = parseFloat(utilidadesLiquidas) || 0
  const dias = parseFloat(diasTrabajados) || 0
  const diasTot = parseFloat(diasTotalesEmpresa) || 0
  const cargasF = parseFloat(cargas) || 0
  const totalCargasF = parseFloat(totalCargasEmpresa) || 0


  const pool10 = util * 0.10
  const pool5 = util * 0.05

  // 10% distribuido proporcional a días trabajados
  const util10 = diasTot > 0 ? pool10 * (dias / diasTot) : 0

  // 5% distribuido proporcional a cargas familiares ponderadas por sueldo
  // Simplificado: proporcional al número de cargas de este empleado vs total cargas empresa
  const util5 = totalCargasF > 0 ? pool5 * (cargasF / totalCargasF) : 0

  const totalUtilidades = util10 + util5

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
      <div>
        <SectionTitle><TrendingDown size={16} style={{ color: '#22c55e' }} /> Datos para Utilidades</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={labelStyle}>Utilidades Líquidas de la Empresa ($)</label>
            <input type="number" placeholder="0.00" value={utilidadesLiquidas} onChange={e => setUtilidadesLiquidas(e.target.value)} style={inputStyle} />
          </div>
          <div style={{ height: 1, background: 'rgba(255,255,255,0.06)' }} />
          <div style={{ color: '#9ca3af', fontSize: 11, textTransform: 'uppercase' }}>10% — Distribución por días</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={labelStyle}>Días trabajados (este empleado)</label>
              <input type="number" placeholder="360" value={diasTrabajados} onChange={e => setDiasTrabajados(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Total días trabajados (toda empresa)</label>
              <input type="number" placeholder="3600" value={diasTotalesEmpresa} onChange={e => setDiasTotalesEmpresa(e.target.value)} style={inputStyle} />
            </div>
          </div>
          <div style={{ height: 1, background: 'rgba(255,255,255,0.06)' }} />
          <div style={{ color: '#9ca3af', fontSize: 11, textTransform: 'uppercase' }}>5% — Distribución por cargas familiares</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={labelStyle}>Cargas familiares (este empleado)</label>
              <input type="number" placeholder="2" value={cargas} onChange={e => setCargas(e.target.value)} style={inputStyle} min={0} />
            </div>
            <div>
              <label style={labelStyle}>Total cargas familiares (empresa)</label>
              <input type="number" placeholder="20" value={totalCargasEmpresa} onChange={e => setTotalCargasEmpresa(e.target.value)} style={inputStyle} min={0} />
            </div>
          </div>
        </div>
        <div style={{ marginTop: 12 }}>
          <LegalTag text="Art. 97 Código del Trabajo: 15% de utilidades líquidas. 10% proporcional a días trabajados. 5% proporcional a cargas familiares (cónyuge e hijos)." />
          <div style={{ marginTop: 6 }} />
          <LegalTag text="El pago debe realizarse dentro de los 15 días siguientes a la fecha de liquidación de utilidades del ejercicio anterior." />
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <SectionTitle>Cálculo de Utilidades</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <RowResult label="Utilidades líquidas totales" value={fmt(util)} color="#d1d5db" />
          <RowResult label="Pool 10% (por días trabajados)" value={fmt(pool10)} color="#22c55e" />
          <RowResult label="Pool 5% (por cargas familiares)" value={fmt(pool5)} color="#0055ff" />
        </div>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ color: '#9ca3af', fontSize: 11, textTransform: 'uppercase', marginBottom: 4 }}>Para ESTE empleado:</div>
          <RowResult label={`10% × (${dias}/${diasTot} días)`} value={fmt(util10)} color="#22c55e" />
          <RowResult label={`5% × (${cargasF}/${totalCargasF} cargas)`} value={fmt(util5)} color="#0055ff" />
        </div>
        <ResultBox label="TOTAL UTILIDADES A RECIBIR" value={fmt(totalUtilidades)} color="#22c55e" sub={`10%: ${fmt(util10)} + 5%: ${fmt(util5)}`} />
        <InfoCard text="Si el empleado no trabajó el año completo, se aplica el proporcional de días. El pago de utilidades no es parte del sueldo para efectos de beneficios sociales." />
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// ─── LIQUIDACIÓN POR RENUNCIA ─────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
function LiquidacionRenuncia() {
  const [sueldo, setSueldo] = useState('')
  const [meses, setMeses] = useState('')
  const [dias, setDias] = useState('0')
  const [vacacionesPend, setVacacionesPend] = useState('0')

  const s = parseFloat(sueldo) || 0
  const m = parseFloat(meses) || 0
  const d = parseFloat(dias) || 0
  const vacP = parseFloat(vacacionesPend) || 0
  const anios = (m * 30 + d) / 360
  const valorDia = s / 30

  // Desahucio: 25% de la última remuneración por cada año de servicio
  const desahucio = s * 0.25 * anios

  // Décimos proporcionales
  const decimo3Prop = s * ((m % 12 * 30 + d) / 360)
  const decimo4Prop = DECIMO_4TO * ((m % 12 * 30 + d) / 360)



  // Vacaciones pendientes (días)
  const valorVacaciones = vacP * (s / 30)

  // Fondos de reserva acumulado proporcional al período pendiente
  const fondoReservaCalc = anios > 1 ? s * FONDO_RES : 0

  const total = desahucio + decimo3Prop + decimo4Prop + valorVacaciones + (anios > 1 ? fondoReservaCalc : 0)

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
      <div>
        <SectionTitle><Briefcase size={16} style={{ color: '#f97316' }} /> Datos del Empleado</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={labelStyle}>Última Remuneración Mensual ($)</label>
            <input type="number" placeholder="482.00" value={sueldo} onChange={e => setSueldo(e.target.value)} style={inputStyle} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={labelStyle}>Meses trabajados total</label>
              <input type="number" placeholder="24" value={meses} onChange={e => setMeses(e.target.value)} style={inputStyle} min={0} />
            </div>
            <div>
              <label style={labelStyle}>Días adicionales</label>
              <input type="number" placeholder="0" value={dias} onChange={e => setDias(e.target.value)} style={inputStyle} min={0} max={29} />
            </div>
          </div>
          <div>
            <label style={labelStyle}>Vacaciones pendientes (días)</label>
            <input type="number" placeholder="0" value={vacacionesPend} onChange={e => setVacacionesPend(e.target.value)} style={inputStyle} min={0} />
          </div>
        </div>
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <LegalTag text="Desahucio (Art. 184 CT): 25% de la última remuneración por cada año de servicio. Solo aplica en renuncia voluntaria." />
          <LegalTag text="Vacaciones no gozadas: se pagan proporcionales al período pendiente (Art. 69-76 CT)." />
          <LegalTag text="Décimos y fondos de reserva: se liquidan proporcionales al período trabajado sin pagar." />
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <SectionTitle>Liquidación por Renuncia Voluntaria</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <RowResult label={`Tiempo de servicio`} value={`${m} meses y ${d} días (${anios.toFixed(2)} años)`} />
          <RowResult label="Valor por día" value={fmt(valorDia)} />
        </div>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', gap: 7 }}>
          <RowResult label={`Desahucio (25% × ${anios.toFixed(2)} años)`} value={fmt(desahucio)} color="#f97316" bold />
          <RowResult label="Décimo Tercero proporcional" value={fmt(decimo3Prop)} color="#f59e0b" />
          <RowResult label="Décimo Cuarto proporcional" value={fmt(decimo4Prop)} color="#0055ff" />
          <RowResult label={`Vacaciones pendientes (${vacP} días)`} value={fmt(valorVacaciones)} color="#00aaff" />
          {anios > 1 && <RowResult label="Fondo de Reserva (si no se pagó mensual)" value={fmt(fondoReservaCalc)} color="#22c55e" />}
          <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', margin: '4px 0' }} />
          <RowResult label="TOTAL LIQUIDACIÓN" value={fmt(total)} color="#fff" bold border={false} />
        </div>
        <ResultBox label="VALOR TOTAL A PAGAR" value={fmt(total)} color="#f97316" sub="Renuncia Voluntaria con Desahucio" />
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// ─── LIQUIDACIÓN POR DESPIDO ──────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
function LiquidacionDespido() {
  const [sueldo, setSueldo] = useState('')
  const [meses, setMeses] = useState('')
  const [dias, setDias] = useState('0')
  const [vacacionesPend, setVacacionesPend] = useState('0')

  const s = parseFloat(sueldo) || 0
  const m = parseFloat(meses) || 0
  const d = parseFloat(dias) || 0
  const vacP = parseFloat(vacacionesPend) || 0
  const anios = (m * 30 + d) / 360

  // Indemnización por despido intempestivo (Art. 188 CT)
  let indemnizacion = 0
  if (anios <= 3) {
    indemnizacion = s * 3  // 3 meses de remuneración si < 3 años
  } else {
    // 1 mes por año a partir del 4to año, máximo 25 meses
    indemnizacion = Math.min(s * anios, s * 25)
  }

  // Desahucio: 25% de la última remuneración por cada año (aplica también en despido)
  const desahucio = s * 0.25 * anios

  const decimo3Prop = s * ((m % 12 * 30 + d) / 360)
  const decimo4Prop = DECIMO_4TO * ((m % 12 * 30 + d) / 360)
  const valorVacaciones = vacP * (s / 30)
  const fondoReserva = anios > 1 ? s * FONDO_RES : 0

  const total = indemnizacion + desahucio + decimo3Prop + decimo4Prop + valorVacaciones + fondoReserva

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
      <div>
        <SectionTitle><AlertTriangle size={16} style={{ color: '#ff003c' }} /> Datos del Empleado</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={labelStyle}>Última Remuneración Mensual ($)</label>
            <input type="number" placeholder="482.00" value={sueldo} onChange={e => setSueldo(e.target.value)} style={inputStyle} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={labelStyle}>Meses trabajados total</label>
              <input type="number" placeholder="24" value={meses} onChange={e => setMeses(e.target.value)} style={inputStyle} min={0} />
            </div>
            <div>
              <label style={labelStyle}>Días adicionales</label>
              <input type="number" placeholder="0" value={dias} onChange={e => setDias(e.target.value)} style={inputStyle} min={0} max={29} />
            </div>
          </div>
          <div>
            <label style={labelStyle}>Vacaciones pendientes (días)</label>
            <input type="number" placeholder="0" value={vacacionesPend} onChange={e => setVacacionesPend(e.target.value)} style={inputStyle} min={0} />
          </div>
        </div>
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <LegalTag text="Indemnización (Art. 188 CT): Si hasta 3 años → 3 meses de sueldo. Si más de 3 años → 1 mes por año, máximo 25 meses." />
          <LegalTag text="Desahucio: 25% de la última remuneración por cada año de servicio." />
          <LegalTag text="Adicionalmente se pagan décimos proporcionales, vacaciones y fondo de reserva pendientes." />
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <SectionTitle>Liquidación por Despido Intempestivo</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', gap: 7 }}>
          <RowResult label="Tiempo de servicio" value={`${m} meses y ${d} días`} />
          <RowResult label={anios <= 3 ? `Indemnización (hasta 3 años = 3 meses)` : `Indemnización (${anios.toFixed(1)} años × 1 mes)`} value={fmt(indemnizacion)} color="#ff003c" bold />
          <RowResult label={`Desahucio (25% × ${anios.toFixed(2)} años)`} value={fmt(desahucio)} color="#f97316" />
          <RowResult label="Décimo Tercero proporcional" value={fmt(decimo3Prop)} color="#f59e0b" />
          <RowResult label="Décimo Cuarto proporcional" value={fmt(decimo4Prop)} color="#0055ff" />
          <RowResult label={`Vacaciones pendientes (${vacP} días)`} value={fmt(valorVacaciones)} color="#00aaff" />
          {anios > 1 && <RowResult label="Fondo de Reserva pendiente" value={fmt(fondoReserva)} color="#22c55e" />}
          <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', margin: '4px 0' }} />
        </div>
        <ResultBox label="TOTAL LIQUIDACIÓN POR DESPIDO" value={fmt(total)} color="#ff003c" sub={`Incl. indemnización ${fmt(indemnizacion)} + desahucio ${fmt(desahucio)}`} />
        <div style={{ background: 'rgba(255,0,60,0.06)', border: '1px solid rgba(255,0,60,0.2)', borderRadius: 8, padding: '12px 14px' }}>
          <div style={{ color: '#ff003c', fontWeight: 700, fontSize: 12, marginBottom: 6 }}>⚠️ Importante</div>
          <div style={{ color: '#6b7280', fontSize: 11, lineHeight: 1.6 }}>
            El empleador tiene 24 horas para el pago de la liquidación. Si no paga, el Inspector de Trabajo puede ordenar el pago inmediato más recargos. La indemnización tiene máximo de 25 meses de remuneración.
          </div>
        </div>
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// ─── HORAS EXTRAS ─────────────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
function HorasExtras() {
  const [sueldo, setSueldo] = useState('')
  const [horas50, setHoras50] = useState('')
  const [horas100, setHoras100] = useState('')
  const [diasTrabajados, setDiasTrabajados] = useState('30')

  const s = parseFloat(sueldo) || 0
  const h50 = parseFloat(horas50) || 0
  const h100 = parseFloat(horas100) || 0
  const diasT = parseFloat(diasTrabajados) || 30

  const valorHora = s / (diasT * 8)  // Días trabajados × 8 horas jornada ordinaria
  const valorHoraNormal = s / 240

  const valorExtra50 = valorHora * 1.5
  const valorExtra100 = valorHora * 2

  const totalExtra50 = h50 * valorExtra50
  const totalExtra100 = h100 * valorExtra100
  const totalExtras = totalExtra50 + totalExtra100

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
      <div>
        <SectionTitle><Clock size={16} style={{ color: '#f59e0b' }} /> Datos para Horas Extra</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={labelStyle}>Sueldo mensual ($)</label>
            <input type="number" placeholder="482.00" value={sueldo} onChange={e => setSueldo(e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Días trabajados en el mes (jornada ordinaria)</label>
            <input type="number" placeholder="30" value={diasTrabajados} onChange={e => setDiasTrabajados(e.target.value)} style={inputStyle} min={1} max={31} />
          </div>
          <div style={{ height: 1, background: 'rgba(255,255,255,0.06)' }} />

          {/* Horas Suplementarias — 50% */}
          <div style={{ background: 'rgba(245,158,11,0.05)', border: '1px solid rgba(245,158,11,0.15)', borderRadius: 10, padding: 14 }}>
            <div style={{ color: '#f59e0b', fontWeight: 700, fontSize: 12, marginBottom: 8 }}>HORAS SUPLEMENTARIAS (+50%)</div>
            <div style={{ color: '#6b7280', fontSize: 11, marginBottom: 10 }}>Lunes a sábado, jornada nocturna (19h00 - 06h00) o después de la jornada ordinaria. Máximo 4 horas/día, 12 horas/semana.</div>
            <label style={labelStyle}>Cantidad de horas</label>
            <input type="number" placeholder="0" value={horas50} onChange={e => setHoras50(e.target.value)} style={inputStyle} min={0} max={48} />
          </div>

          {/* Horas Extraordinarias — 100% */}
          <div style={{ background: 'rgba(255,0,60,0.05)', border: '1px solid rgba(255,0,60,0.15)', borderRadius: 10, padding: 14 }}>
            <div style={{ color: '#ff003c', fontWeight: 700, fontSize: 12, marginBottom: 8 }}>HORAS EXTRAORDINARIAS (+100%)</div>
            <div style={{ color: '#6b7280', fontSize: 11, marginBottom: 10 }}>Sábados, domingos y feriados. Requieren autorización del Inspector de Trabajo.</div>
            <label style={labelStyle}>Cantidad de horas</label>
            <input type="number" placeholder="0" value={horas100} onChange={e => setHoras100(e.target.value)} style={inputStyle} min={0} />
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <SectionTitle>Cálculo de Horas Extra</SectionTitle>

        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <RowResult label="Sueldo base" value={fmt(s)} />
          <RowResult label="Valor hora ordinaria" value={fmt(valorHoraNormal)} color="#00aaff" />
          <RowResult label={`Valor hora extra 50%`} value={fmt(valorExtra50)} color="#f59e0b" />
          <RowResult label={`Valor hora extra 100%`} value={fmt(valorExtra100)} color="#ff003c" />
        </div>

        {h50 > 0 && (
          <div style={{ background: 'rgba(245,158,11,0.06)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: 12, padding: 16 }}>
            <div style={{ color: '#f59e0b', fontWeight: 700, fontSize: 12, marginBottom: 8 }}>Horas Suplementarias</div>
            <RowResult label={`${h50} horas × ${fmt(valorExtra50)}`} value={fmt(totalExtra50)} color="#f59e0b" bold />
          </div>
        )}

        {h100 > 0 && (
          <div style={{ background: 'rgba(255,0,60,0.06)', border: '1px solid rgba(255,0,60,0.2)', borderRadius: 12, padding: 16 }}>
            <div style={{ color: '#ff003c', fontWeight: 700, fontSize: 12, marginBottom: 8 }}>Horas Extraordinarias</div>
            <RowResult label={`${h100} horas × ${fmt(valorExtra100)}`} value={fmt(totalExtra100)} color="#ff003c" bold />
          </div>
        )}

        <ResultBox label="TOTAL HORAS EXTRA DEL MES" value={fmt(totalExtras)} color="#f59e0b" sub={`Suplementarias: ${fmt(totalExtra50)} + Extraordinarias: ${fmt(totalExtra100)}`} />
        <ResultBox label="SUELDO TOTAL (Base + Extras)" value={fmt(s + totalExtras)} color="#22c55e" />

        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 16 }}>
          <div style={{ color: '#9ca3af', fontSize: 11, textTransform: 'uppercase', marginBottom: 8 }}>Base Legal</div>
          <LegalTag text="Art. 55 CT: Horas suplementarias (50%) máximo 4 al día y 12 a la semana." />
          <div style={{ marginTop: 6 }} />
          <LegalTag text="Art. 55 CT: Horas extraordinarias (100%) en sábados, domingos y días de descanso obligatorio." />
          <div style={{ marginTop: 6 }} />
          <LegalTag text="Las horas extra forman parte de la remuneración para efectos de IESS, décimos y fondo de reserva." />
        </div>
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// ─── COMPONENTE PRINCIPAL ─────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
const TABS_LABORAL: { id: LaboralTab; label: string; icon: React.ReactNode; color: string }[] = [
  { id: 'rol',                  label: 'Rol de Pagos',   icon: <FileText size={14} />,     color: '#00aaff' },
  { id: 'decimos',              label: 'Décimos',         icon: <Award size={14} />,        color: '#f59e0b' },
  { id: 'fondo_reserva',        label: 'Fondo Reserva',  icon: <Calendar size={14} />,     color: '#22c55e' },
  { id: 'utilidades',           label: 'Utilidades',      icon: <TrendingDown size={14} />, color: '#0055ff' },
  { id: 'horas_extra',          label: 'Horas Extra',     icon: <Clock size={14} />,        color: '#f97316' },
  { id: 'liquidacion_renuncia', label: 'Liq. Renuncia',  icon: <Briefcase size={14} />,    color: '#f97316' },
  { id: 'liquidacion_despido',  label: 'Liq. Despido',   icon: <AlertTriangle size={14} />,color: '#ff003c' },
]

export default function CalculadoraLaboral() {
  const [activeTab, setActiveTab] = useState<LaboralTab>('rol')

  const renderContent = () => {
    switch (activeTab) {
      case 'rol':                  return <RolPagos />
      case 'decimos':              return <Decimos />
      case 'fondo_reserva':        return <FondoReserva />
      case 'utilidades':           return <Utilidades />
      case 'horas_extra':          return <HorasExtras />
      case 'liquidacion_renuncia': return <LiquidacionRenuncia />
      case 'liquidacion_despido':  return <LiquidacionDespido />
    }
  }

  const sbu = SBU
  const iessP = (IESS_PATRON * 100).toFixed(2)
  const iessI = (IESS_IND * 100).toFixed(2)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ color: '#fff', fontSize: 24, fontWeight: 800, margin: 0 }}>Calculadoras Laborales</h1>
          <p style={{ color: '#6b7280', fontSize: 13, margin: '6px 0 0' }}>
            IESS · MRL · Código del Trabajo Ecuador · Normativa 2026
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <div style={{ background: 'rgba(0,170,255,0.06)', border: '1px solid rgba(0,170,255,0.15)', borderRadius: 8, padding: '7px 12px', textAlign: 'center' }}>
            <div style={{ color: '#6b7280', fontSize: 9, textTransform: 'uppercase' }}>SBU 2026</div>
            <div style={{ color: '#00aaff', fontWeight: 800, fontSize: 14 }}>${sbu}</div>
          </div>
          <div style={{ background: 'rgba(0,85,255,0.06)', border: '1px solid rgba(0,85,255,0.15)', borderRadius: 8, padding: '7px 12px', textAlign: 'center' }}>
            <div style={{ color: '#6b7280', fontSize: 9, textTransform: 'uppercase' }}>IESS Patronal</div>
            <div style={{ color: '#0055ff', fontWeight: 800, fontSize: 14 }}>{iessP}%</div>
          </div>
          <div style={{ background: 'rgba(245,158,11,0.06)', border: '1px solid rgba(245,158,11,0.15)', borderRadius: 8, padding: '7px 12px', textAlign: 'center' }}>
            <div style={{ color: '#6b7280', fontSize: 9, textTransform: 'uppercase' }}>IESS Personal</div>
            <div style={{ color: '#f59e0b', fontWeight: 800, fontSize: 14 }}>{iessI}%</div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 4, background: 'rgba(26,29,45,0.5)', borderRadius: 12, padding: 4, border: '1px solid rgba(255,255,255,0.06)', flexWrap: 'wrap' }}>
        {TABS_LABORAL.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            style={{
              flex: 1, minWidth: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
              padding: '9px 8px', borderRadius: 9, border: 'none', cursor: 'pointer', fontSize: 11, fontWeight: 700,
              background: activeTab === tab.id ? `${tab.color}12` : 'transparent',
              color: activeTab === tab.id ? tab.color : '#6b7280',
              boxShadow: activeTab === tab.id ? `inset 0 0 0 1px ${tab.color}30` : 'none',
              transition: 'all 0.18s', whiteSpace: 'nowrap'
            }}>
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {/* Contenido */}
      <div style={{ flex: 1 }}>
        <AnimatePresence mode="wait">
          <motion.div key={activeTab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            {renderContent()}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}
