import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Calculator, Percent, FileText, BarChart3,
  Globe, Users, ChevronDown, ChevronUp,
  CheckCircle2, Info, Copy, RotateCcw
} from 'lucide-react'

// ─── Tipos ────────────────────────────────────────────────────────────────────
type CalcTab = 'retenciones' | 'iva' | 'anticipo' | 'conciliacion_pn' | 'conciliacion_soc' | 'isd' | 'rdep'

// ─── Tablas de Retención en la Fuente (Ecuador 2026) ─────────────────────────
const RETENCIONES = [
  {
    categoria: 'Servicios',
    items: [
      { concepto: 'Honorarios profesionales (personas naturales)', porcentaje: 10 },
      { concepto: 'Servicios predomina mano de obra (personas naturales)', porcentaje: 2 },
      { concepto: 'Servicios entre sociedades (predomina capital)', porcentaje: 1 },
      { concepto: 'Comisiones / mediación (personas naturales)', porcentaje: 2 },
      { concepto: 'Comisiones / mediación (sociedades)', porcentaje: 1 },
      { concepto: 'Publicidad y propaganda (agencias)', porcentaje: 1 },
      { concepto: 'Transporte privado de pasajeros o carga', porcentaje: 1 },
      { concepto: 'Seguros y reaseguros', porcentaje: 1 },
      { concepto: 'Regalías, derechos de autor, marcas y patentes', porcentaje: 5 },
      { concepto: 'Notarios y registradores de la propiedad', porcentaje: 8 },
      { concepto: 'Intereses pagados a IFIs del país', porcentaje: 1 },
      { concepto: 'Servicio de medios de comunicación', porcentaje: 1 },
      { concepto: 'Construcción de obra civil, minería e ingeniería (contratistas)', porcentaje: 1 },
      { concepto: 'Arrendamiento inmueble (persona natural)', porcentaje: 8 },
      { concepto: 'Arrendamiento inmueble (sociedad)', porcentaje: 8 },
    ]
  },
  {
    categoria: 'Bienes',
    items: [
      { concepto: 'Bienes muebles de naturaleza corporal (entre sociedades)', porcentaje: 1 },
      { concepto: 'Bienes muebles de naturaleza corporal (a persona natural)', porcentaje: 1 },
      { concepto: 'Compra de bienes de origen agrícola (cultivos de ciclo corto)', porcentaje: 1 },
    ]
  },
  {
    categoria: 'Pagos al Exterior',
    items: [
      { concepto: 'Dividendos pagados al exterior (renta gravada)', porcentaje: 10 },
      { concepto: 'Intereses de créditos externos (sin devengo local)', porcentaje: 22 },
      { concepto: 'Servicios técnicos / asistencia técnica / regalías al exterior', porcentaje: 22 },
      { concepto: 'Pagos a paraísos fiscales o regímenes preferentes', porcentaje: 35 },
    ]
  },
  {
    categoria: 'Relación de Dependencia',
    items: [
      { concepto: 'Empleados en relación de dependencia (RDEP) — Proyección anual IR', porcentaje: 0 },
    ]
  }
]

// ─── Tabla IR Personas Naturales 2026 ─────────────────────────────────────────
const TABLA_IR_PN = [
  { desde: 0,       hasta: 11902,  basaImp: 0,     porcentaje: 0,    fraccionBasica: 0 },
  { desde: 11902,   hasta: 15159,  basaImp: 0,     porcentaje: 5,    fraccionBasica: 11902 },
  { desde: 15159,   hasta: 19682,  basaImp: 163,   porcentaje: 10,   fraccionBasica: 15159 },
  { desde: 19682,   hasta: 26031,  basaImp: 615,   porcentaje: 12,   fraccionBasica: 19682 },
  { desde: 26031,   hasta: 34255,  basaImp: 1377,  porcentaje: 15,   fraccionBasica: 26031 },
  { desde: 34255,   hasta: 45407,  basaImp: 2611,  porcentaje: 20,   fraccionBasica: 34255 },
  { desde: 45407,   hasta: 60450,  basaImp: 4841,  porcentaje: 25,   fraccionBasica: 45407 },
  { desde: 60450,   hasta: 80605,  basaImp: 8602,  porcentaje: 30,   fraccionBasica: 60450 },
  { desde: 80605,   hasta: Infinity, basaImp: 14648, porcentaje: 35, fraccionBasica: 80605 },
]

// ─── Helpers ──────────────────────────────────────────────────────────────────
const fmt = (n: number) => `$${n.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const fmtPct = (n: number) => `${n.toFixed(2)}%`

function calcIRPN(base: number) {
  const tramo = TABLA_IR_PN.find(t => base >= t.desde && base < (t.hasta === Infinity ? 1e12 : t.hasta))
  if (!tramo) return 0
  return tramo.basaImp + (base - tramo.fraccionBasica) * (tramo.porcentaje / 100)
}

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

function ResultBox({ label, value, color = '#00e5ff', sub }: { label: string; value: string; color?: string; sub?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div style={{ background: `${color}08`, border: `1px solid ${color}25`, borderRadius: 10, padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      <div>
        <div style={{ color: '#9ca3af', fontSize: 11 }}>{label}</div>
        <div style={{ color, fontSize: 22, fontWeight: 800, marginTop: 2 }}>{value}</div>
        {sub && <div style={{ color: '#6b7280', fontSize: 11, marginTop: 2 }}>{sub}</div>}
      </div>
      <button onClick={() => { navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
        style={{ background: 'transparent', border: 'none', color: copied ? '#22c55e' : '#6b7280', cursor: 'pointer', padding: 6 }} title="Copiar">
        {copied ? <CheckCircle2 size={15} /> : <Copy size={15} />}
      </button>
    </div>
  )
}

function InfoCard({ text }: { text: string }) {
  return (
    <div style={{ background: 'rgba(0,229,255,0.04)', border: '1px solid rgba(0,229,255,0.1)', borderRadius: 8, padding: '10px 14px', display: 'flex', gap: 8, alignItems: 'flex-start' }}>
      <Info size={14} style={{ color: '#00e5ff', flexShrink: 0, marginTop: 1 }} />
      <span style={{ color: '#6b7280', fontSize: 12, lineHeight: 1.6 }}>{text}</span>
    </div>
  )
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h3 style={{ color: '#fff', fontSize: 15, fontWeight: 700, margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: 8 }}>{children}</h3>
}

// ══════════════════════════════════════════════════════════════════════════════
// ─── CALCULADORA 1: RETENCIONES EN LA FUENTE ─────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
function CalcRetenciones() {
  const [base, setBase] = useState('')
  const [pct, setPct] = useState<number | null>(null)
  const [concepto, setConcepto] = useState('')
  const [openCat, setOpenCat] = useState<string | null>('Servicios')
  const [busqueda, setBusqueda] = useState('')

  const monto = parseFloat(base) || 0
  const retencion = pct !== null ? monto * (pct / 100) : 0
  const neto = monto - retencion

  const categoriasFiltradas = RETENCIONES.map(cat => ({
    ...cat,
    items: cat.items.filter(i => i.concepto.toLowerCase().includes(busqueda.toLowerCase()))
  })).filter(cat => busqueda ? cat.items.length > 0 : true)

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
      {/* Tabla de selección */}
      <div>
        <SectionTitle><Percent size={16} style={{ color: '#00e5ff' }} /> Tabla de Retenciones 2026</SectionTitle>
        <div style={{ position: 'relative', marginBottom: 12 }}>
          <input type="text" placeholder="Buscar concepto de retención..."
            value={busqueda} onChange={e => setBusqueda(e.target.value)}
            style={{ ...inputStyle, paddingLeft: 36 }} />
          <Percent size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
        </div>
        <div style={{ maxHeight: 460, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {categoriasFiltradas.map(cat => (
            <div key={cat.categoria}>
              <button onClick={() => setOpenCat(openCat === cat.categoria ? null : cat.categoria)}
                style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(0,229,255,0.05)', border: '1px solid rgba(0,229,255,0.1)', borderRadius: 8, padding: '9px 14px', cursor: 'pointer', color: '#00e5ff', fontWeight: 700, fontSize: 12 }}>
                {cat.categoria}
                {openCat === cat.categoria ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              <AnimatePresence>
                {(openCat === cat.categoria || busqueda) && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                    style={{ overflow: 'hidden' }}>
                    <div style={{ paddingTop: 4, display: 'flex', flexDirection: 'column', gap: 3 }}>
                      {cat.items.map(item => (
                        <button key={item.concepto}
                          onClick={() => { setPct(item.porcentaje); setConcepto(item.concepto) }}
                          style={{
                            width: '100%', textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                            padding: '9px 14px', background: pct === item.porcentaje && concepto === item.concepto ? 'rgba(0,229,255,0.08)' : 'rgba(26,29,45,0.8)',
                            border: `1px solid ${pct === item.porcentaje && concepto === item.concepto ? 'rgba(0,229,255,0.3)' : 'rgba(255,255,255,0.05)'}`,
                            borderRadius: 7, cursor: 'pointer', transition: 'all 0.15s'
                          }}>
                          <span style={{ color: '#d1d5db', fontSize: 12, lineHeight: 1.4 }}>{item.concepto}</span>
                          <span style={{ color: item.porcentaje >= 10 ? '#ff003c' : item.porcentaje >= 5 ? '#f59e0b' : '#22c55e', fontWeight: 800, fontSize: 13, flexShrink: 0, marginLeft: 10 }}>
                            {item.porcentaje === 0 ? 'RDEP' : `${item.porcentaje}%`}
                          </span>
                        </button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>
      </div>

      {/* Calculadora */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <SectionTitle><Calculator size={16} style={{ color: '#8a2be2' }} /> Calcular Retención</SectionTitle>

        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20 }}>
          {pct !== null ? (
            <div style={{ background: 'rgba(0,229,255,0.05)', border: '1px solid rgba(0,229,255,0.15)', borderRadius: 8, padding: '10px 14px', marginBottom: 16 }}>
              <div style={{ color: '#9ca3af', fontSize: 10, textTransform: 'uppercase' }}>Concepto seleccionado</div>
              <div style={{ color: '#fff', fontSize: 13, fontWeight: 600, marginTop: 3 }}>{concepto}</div>
              <div style={{ color: '#00e5ff', fontWeight: 800, fontSize: 18, marginTop: 4 }}>{pct}%</div>
            </div>
          ) : (
            <InfoCard text="← Selecciona un concepto de la tabla para calcular la retención automáticamente." />
          )}

          <div style={{ marginTop: 14 }}>
            <label style={labelStyle}>Monto base del pago ($)</label>
            <input type="number" placeholder="0.00" value={base} onChange={e => setBase(e.target.value)} style={inputStyle} min={0} />
          </div>

          {pct !== null && monto > 0 && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <ResultBox label="Valor a Retener" value={fmt(retencion)} color="#ff003c" sub={`${pct}% de ${fmt(monto)}`} />
              <ResultBox label="Pago Neto al Beneficiario" value={fmt(neto)} color="#22c55e" sub={`Monto bruto menos retención`} />
              <div style={{ background: 'rgba(26,29,45,0.6)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 8, padding: '12px 14px' }}>
                <div style={{ color: '#9ca3af', fontSize: 11, marginBottom: 8 }}>RESUMEN DEL COMPROBANTE</div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#d1d5db', fontSize: 13, marginBottom: 4 }}>
                  <span>Base imponible</span><span>{fmt(monto)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#d1d5db', fontSize: 13, marginBottom: 4 }}>
                  <span>% Retención</span><span style={{ color: '#ff003c', fontWeight: 700 }}>{pct}%</span>
                </div>
                <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', margin: '8px 0' }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#fff', fontSize: 14, fontWeight: 800 }}>
                  <span>Retención a aplicar</span><span style={{ color: '#ff003c' }}>{fmt(retencion)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#fff', fontSize: 14, fontWeight: 800, marginTop: 4 }}>
                  <span>Pago neto</span><span style={{ color: '#22c55e' }}>{fmt(neto)}</span>
                </div>
              </div>
            </motion.div>
          )}
        </div>

        <InfoCard text="Las retenciones en la fuente son anticipos del Impuesto a la Renta. El comprobante de retención debe emitirse dentro de los 5 días hábiles de recibido el comprobante de venta." />
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// ─── CALCULADORA 2: IVA ───────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
function CalcIVA() {
  const [modo, setModo] = useState<'saldo' | 'credito'>('saldo')
  // Saldo a pagar
  const [ivaVentas, setIvaVentas] = useState('')
  const [ivaCompras, setIvaCompras] = useState('')
  const [retencionesRec, setRetencionesRec] = useState('')
  const [anticipoIva, setAnticipioIva] = useState('')
  // Crédito tributario
  const [ventasGravadas, setVentasGravadas] = useState('')
  const [ventasTotales, setVentasTotales] = useState('')
  const [ivaComprasCred, setIvaComprasCred] = useState('')



  // Cálculo saldo
  const ivaV = parseFloat(ivaVentas) || 0
  const ivaC = parseFloat(ivaCompras) || 0
  const retRec = parseFloat(retencionesRec) || 0
  const ant = parseFloat(anticipoIva) || 0

  const saldoAntesDeducciones = ivaV - ivaC
  const saldoFinal = saldoAntesDeducciones - retRec - ant
  const esFavor = saldoFinal < 0

  // Cálculo crédito tributario proporcional
  const vG = parseFloat(ventasGravadas) || 0
  const vT = parseFloat(ventasTotales) || 0
  const ivaCP = parseFloat(ivaComprasCred) || 0
  const proporcion = vT > 0 ? vG / vT : 0
  const creditoTrib = ivaCP * proporcion
  const noDeducible = ivaCP - creditoTrib

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', gap: 8 }}>
        {[{ id: 'saldo', label: 'Saldo IVA a Pagar / Favor' }, { id: 'credito', label: 'Crédito Tributario Proporcional' }].map(m => (
          <button key={m.id} onClick={() => setModo(m.id as typeof modo)}
            style={{ flex: 1, padding: '10px 16px', borderRadius: 8, border: `1px solid ${modo === m.id ? 'rgba(0,229,255,0.4)' : 'rgba(255,255,255,0.08)'}`, background: modo === m.id ? 'rgba(0,229,255,0.08)' : 'transparent', color: modo === m.id ? '#00e5ff' : '#6b7280', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
            {m.label}
          </button>
        ))}
      </div>

      {modo === 'saldo' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <SectionTitle><BarChart3 size={16} style={{ color: '#00e5ff' }} /> Datos del Período</SectionTitle>
            <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={labelStyle}>IVA en Ventas del período (IVA cobrado)</label>
                <input type="number" placeholder="0.00" value={ivaVentas} onChange={e => setIvaVentas(e.target.value)} style={inputStyle} min={0} />
              </div>
              <div>
                <label style={labelStyle}>IVA en Compras del período (Crédito tributario)</label>
                <input type="number" placeholder="0.00" value={ivaCompras} onChange={e => setIvaCompras(e.target.value)} style={inputStyle} min={0} />
              </div>
              <div>
                <label style={labelStyle}>Retenciones de IVA recibidas (70%, 30%, 100%)</label>
                <input type="number" placeholder="0.00" value={retencionesRec} onChange={e => setRetencionesRec(e.target.value)} style={inputStyle} min={0} />
              </div>
              <div>
                <label style={labelStyle}>Anticipo de IVA pagado / Saldo a favor anterior</label>
                <input type="number" placeholder="0.00" value={anticipoIva} onChange={e => setAnticipioIva(e.target.value)} style={inputStyle} min={0} />
              </div>
            </div>
            <InfoCard text={`Tarifa IVA vigente: 15% (desde 2026). IVA 0% aplica para bienes básicos y servicios exentos según Ley de Régimen Tributario Interno.`} />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <SectionTitle>Resultado del Período</SectionTitle>
            <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#d1d5db', fontSize: 13, padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                <span>IVA en Ventas</span><span style={{ color: '#22c55e', fontWeight: 700 }}>+ {fmt(ivaV)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#d1d5db', fontSize: 13, padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                <span>Crédito Tributario (Compras)</span><span style={{ color: '#ff003c', fontWeight: 700 }}>- {fmt(ivaC)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#d1d5db', fontSize: 13, padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                <span>Retenciones Recibidas</span><span style={{ color: '#ff003c', fontWeight: 700 }}>- {fmt(retRec)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#d1d5db', fontSize: 13, padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                <span>Anticipo / Saldo Favor Anterior</span><span style={{ color: '#ff003c', fontWeight: 700 }}>- {fmt(ant)}</span>
              </div>
              <div style={{ background: esFavor ? 'rgba(34,197,94,0.08)' : 'rgba(255,0,60,0.08)', border: `1px solid ${esFavor ? 'rgba(34,197,94,0.25)' : 'rgba(255,0,60,0.25)'}`, borderRadius: 10, padding: '14px 18px', marginTop: 6 }}>
                <div style={{ color: '#9ca3af', fontSize: 11 }}>{esFavor ? '✅ SALDO A FAVOR (Crédito para próximo período)' : '⚠️ VALOR A PAGAR AL SRI'}</div>
                <div style={{ color: esFavor ? '#22c55e' : '#ff003c', fontSize: 28, fontWeight: 900, marginTop: 4 }}>{fmt(Math.abs(saldoFinal))}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {modo === 'credito' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <SectionTitle>Datos para el Crédito Proporcional</SectionTitle>
            <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={labelStyle}>Total Ventas Gravadas con IVA 15% ($)</label>
                <input type="number" placeholder="0.00" value={ventasGravadas} onChange={e => setVentasGravadas(e.target.value)} style={inputStyle} min={0} />
              </div>
              <div>
                <label style={labelStyle}>Total Ventas (Gravadas + Exentas + Tarifa 0%)</label>
                <input type="number" placeholder="0.00" value={ventasTotales} onChange={e => setVentasTotales(e.target.value)} style={inputStyle} min={0} />
              </div>
              <div>
                <label style={labelStyle}>Total IVA en Compras del período</label>
                <input type="number" placeholder="0.00" value={ivaComprasCred} onChange={e => setIvaComprasCred(e.target.value)} style={inputStyle} min={0} />
              </div>
            </div>
            <InfoCard text="Cuando el contribuyente realiza actividades gravadas y no gravadas, solo puede usar como crédito tributario la parte proporcional al volumen de ventas gravadas." />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <SectionTitle>Resultado del Crédito Proporcional</SectionTitle>
            <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <ResultBox label="Proporción de Ventas Gravadas" value={fmtPct(proporcion * 100)} color="#00e5ff" />
              <ResultBox label="Crédito Tributario Aplicable" value={fmt(creditoTrib)} color="#22c55e" sub={`${fmtPct(proporcion * 100)} × ${fmt(ivaCP)}`} />
              <ResultBox label="IVA No Deducible (Costo/Gasto)" value={fmt(noDeducible)} color="#f59e0b" sub="Se registra como gasto del período" />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// ─── CALCULADORA 3: ANTICIPO IR ───────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
function CalcAnticipoIR() {
  const [tipo, setTipo] = useState<'sociedad' | 'pn'>('sociedad')
  // Sociedad
  const [patrimonio, setPatrimonio] = useState('')
  const [costos, setCostos] = useState('')
  const [activos, setActivos] = useState('')
  const [ingresos, setIngresos] = useState('')
  const [retencionesAnt, setRetencionesAnt] = useState('')
  // PN
  const [irCausadoPrev, setIrCausadoPrev] = useState('')
  const [retencionesPrevPN, setRetencionesPrevPN] = useState('')

  // Fórmula sociedad: 0.2%*patrimonio + 0.2%*costos + 0.4%*activos + 0.4%*ingresos
  const pat = parseFloat(patrimonio) || 0
  const cos = parseFloat(costos) || 0
  const act = parseFloat(activos) || 0
  const ing = parseFloat(ingresos) || 0
  const ret = parseFloat(retencionesAnt) || 0
  const anticipoSoc = (pat * 0.002) + (cos * 0.002) + (act * 0.004) + (ing * 0.004)
  const saldoSoc = anticipoSoc - ret
  const cuota1Soc = saldoSoc > 0 ? saldoSoc / 2 : 0 // Julio
  const cuota2Soc = saldoSoc > 0 ? saldoSoc / 2 : 0 // Septiembre

  // Fórmula PN: 50% IR causado - retenciones ejercicio anterior
  const irPrev = parseFloat(irCausadoPrev) || 0
  const retPN = parseFloat(retencionesPrevPN) || 0
  const anticipoPN = (irPrev * 0.5) - retPN
  const cuotaPN1 = anticipoPN > 0 ? anticipoPN / 2 : 0

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', gap: 8 }}>
        {[{ id: 'sociedad', label: 'Sociedad (Fórmula 4 variables)' }, { id: 'pn', label: 'Persona Natural' }].map(t => (
          <button key={t.id} onClick={() => setTipo(t.id as typeof tipo)}
            style={{ flex: 1, padding: '10px 16px', borderRadius: 8, border: `1px solid ${tipo === t.id ? 'rgba(138,43,226,0.4)' : 'rgba(255,255,255,0.08)'}`, background: tipo === t.id ? 'rgba(138,43,226,0.08)' : 'transparent', color: tipo === t.id ? '#8a2be2' : '#6b7280', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
            {t.label}
          </button>
        ))}
      </div>

      {tipo === 'sociedad' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
          <div>
            <SectionTitle>Datos del Ejercicio Anterior</SectionTitle>
            <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[
                { label: 'Patrimonio Total', val: patrimonio, set: setPatrimonio, pct: '0.2%' },
                { label: 'Total Costos y Gastos Deducibles', val: costos, set: setCostos, pct: '0.2%' },
                { label: 'Activo Total', val: activos, set: setActivos, pct: '0.4%' },
                { label: 'Total Ingresos Gravables', val: ingresos, set: setIngresos, pct: '0.4%' },
                { label: 'Retenciones en la Fuente recibidas (año anterior)', val: retencionesAnt, set: setRetencionesAnt, pct: '—' },
              ].map(f => (
                <div key={f.label}>
                  <label style={labelStyle}>{f.label} <span style={{ color: '#00e5ff' }}>({f.pct})</span></label>
                  <input type="number" placeholder="0.00" value={f.val} onChange={e => f.set(e.target.value)} style={inputStyle} min={0} />
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <SectionTitle>Cálculo del Anticipo</SectionTitle>
            <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {[
                { label: '0.2% × Patrimonio', val: pat * 0.002 },
                { label: '0.2% × Costos y Gastos', val: cos * 0.002 },
                { label: '0.4% × Activos Totales', val: act * 0.004 },
                { label: '0.4% × Ingresos Gravables', val: ing * 0.004 },
              ].map(r => (
                <div key={r.label} style={{ display: 'flex', justifyContent: 'space-between', color: '#d1d5db', fontSize: 13, padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                  <span>{r.label}</span><span style={{ color: '#00e5ff', fontWeight: 700 }}>{fmt(r.val)}</span>
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#d1d5db', fontSize: 13, padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                <span>(-) Retenciones recibidas</span><span style={{ color: '#ff003c', fontWeight: 700 }}>- {fmt(ret)}</span>
              </div>
              <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', margin: '6px 0' }} />
              <ResultBox label="Anticipo IR Total" value={fmt(anticipoSoc)} color="#8a2be2" />
              <ResultBox label="Saldo a pagar (Anticipo - Retenciones)" value={fmt(Math.max(saldoSoc, 0))} color="#f59e0b" />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 4 }}>
                <div style={{ background: 'rgba(0,229,255,0.05)', border: '1px solid rgba(0,229,255,0.15)', borderRadius: 8, padding: '12px 14px' }}>
                  <div style={{ color: '#6b7280', fontSize: 10, textTransform: 'uppercase' }}>1ª Cuota — Julio</div>
                  <div style={{ color: '#00e5ff', fontSize: 18, fontWeight: 800, marginTop: 4 }}>{fmt(cuota1Soc)}</div>
                </div>
                <div style={{ background: 'rgba(138,43,226,0.05)', border: '1px solid rgba(138,43,226,0.15)', borderRadius: 8, padding: '12px 14px' }}>
                  <div style={{ color: '#6b7280', fontSize: 10, textTransform: 'uppercase' }}>2ª Cuota — Sep.</div>
                  <div style={{ color: '#8a2be2', fontSize: 18, fontWeight: 800, marginTop: 4 }}>{fmt(cuota2Soc)}</div>
                </div>
              </div>
            </div>
            <InfoCard text="El anticipo mínimo para sociedades es la suma de las 4 variables. Si el IR causado es menor al anticipo, la diferencia constituye crédito tributario." />
          </div>
        </div>
      )}

      {tipo === 'pn' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
          <div>
            <SectionTitle>Datos de la Persona Natural</SectionTitle>
            <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={labelStyle}>IR Causado en el ejercicio anterior ($)</label>
                <input type="number" placeholder="0.00" value={irCausadoPrev} onChange={e => setIrCausadoPrev(e.target.value)} style={inputStyle} min={0} />
              </div>
              <div>
                <label style={labelStyle}>Retenciones en la fuente recibidas (año anterior)</label>
                <input type="number" placeholder="0.00" value={retencionesPrevPN} onChange={e => setRetencionesPrevPN(e.target.value)} style={inputStyle} min={0} />
              </div>
            </div>
            <InfoCard text="Fórmula: Anticipo = (50% × IR Causado) - Retenciones en la Fuente del ejercicio anterior. Si el resultado es negativo, no hay anticipo a pagar." />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <SectionTitle>Cálculo</SectionTitle>
            <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#d1d5db', fontSize: 13, padding: '6px 0' }}>
                <span>50% del IR Causado</span><span style={{ color: '#00e5ff', fontWeight: 700 }}>{fmt(irPrev * 0.5)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#d1d5db', fontSize: 13, padding: '6px 0' }}>
                <span>(-) Retenciones recibidas</span><span style={{ color: '#ff003c', fontWeight: 700 }}>- {fmt(retPN)}</span>
              </div>
              <ResultBox label="Anticipo a Pagar" value={fmt(Math.max(anticipoPN, 0))} color="#8a2be2" />
              {anticipoPN > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div style={{ background: 'rgba(0,229,255,0.05)', border: '1px solid rgba(0,229,255,0.15)', borderRadius: 8, padding: '12px 14px' }}>
                    <div style={{ color: '#6b7280', fontSize: 10, textTransform: 'uppercase' }}>1ª Cuota — Jul</div>
                    <div style={{ color: '#00e5ff', fontSize: 18, fontWeight: 800, marginTop: 4 }}>{fmt(cuotaPN1)}</div>
                  </div>
                  <div style={{ background: 'rgba(138,43,226,0.05)', border: '1px solid rgba(138,43,226,0.15)', borderRadius: 8, padding: '12px 14px' }}>
                    <div style={{ color: '#6b7280', fontSize: 10, textTransform: 'uppercase' }}>2ª Cuota — Sep</div>
                    <div style={{ color: '#8a2be2', fontSize: 18, fontWeight: 800, marginTop: 4 }}>{fmt(cuotaPN1)}</div>
                  </div>
                </div>
              )}
              {anticipoPN <= 0 && <div style={{ background: 'rgba(34,197,94,0.06)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: 8, padding: 12, color: '#22c55e', fontSize: 13, fontWeight: 600 }}>✅ No hay anticipo a pagar. Las retenciones superan el 50% del IR causado.</div>}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// ─── CALCULADORA 4: ISD ───────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
function CalcISD() {
  const [monto, setMonto] = useState('')
  const [exento, setExento] = useState(false)
  const [tipoExencion, setTipoExencion] = useState('')

  const TASA_ISD = 0.05
  const val = parseFloat(monto) || 0
  const isd = exento ? 0 : val * TASA_ISD

  const exenciones = [
    'Pagos al exterior por importaciones de bienes',
    'Pagos de créditos externos registrados en BCE',
    'Pagos por dividendos a personas naturales residentes en Ecuador',
    'Pagos de capital e intereses de deuda externa pública',
    'Pagos realizados por personas naturales hasta $1.422 anuales',
    'Remesas de ecuatorianos en el exterior para gastos de manutención',
    'Pagos para estudios en el exterior (visa de estudiante)',
    'Pagos para tratamientos médicos en el exterior',
  ]

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
      <div>
        <SectionTitle><Globe size={16} style={{ color: '#f59e0b' }} /> Impuesto a la Salida de Divisas</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={labelStyle}>Monto a transferir al exterior ($)</label>
            <input type="number" placeholder="0.00" value={monto} onChange={e => setMonto(e.target.value)} style={inputStyle} min={0} />
          </div>
          <div>
            <label style={{ ...labelStyle, marginBottom: 10 }}>¿Aplica exención?</label>
            <div style={{ display: 'flex', gap: 8 }}>
              {[{ v: false, l: 'No aplica exención' }, { v: true, l: 'Sí, está exento' }].map(o => (
                <button key={String(o.v)} onClick={() => setExento(o.v)}
                  style={{ flex: 1, padding: '9px 12px', borderRadius: 8, border: `1px solid ${exento === o.v ? (o.v ? 'rgba(34,197,94,0.4)' : 'rgba(255,0,60,0.4)') : 'rgba(255,255,255,0.08)'}`, background: exento === o.v ? (o.v ? 'rgba(34,197,94,0.08)' : 'rgba(255,0,60,0.08)') : 'transparent', color: exento === o.v ? (o.v ? '#22c55e' : '#ff003c') : '#6b7280', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                  {o.l}
                </button>
              ))}
            </div>
          </div>
          {exento && (
            <div>
              <label style={labelStyle}>Tipo de exención</label>
              <select value={tipoExencion} onChange={e => setTipoExencion(e.target.value)}
                style={{ ...inputStyle, appearance: 'none' }}>
                <option value="">Selecciona el motivo...</option>
                {exenciones.map(e => <option key={e} value={e}>{e}</option>)}
              </select>
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <SectionTitle>Resultado</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#d1d5db', fontSize: 13, padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
            <span>Monto base</span><span style={{ fontWeight: 700 }}>{fmt(val)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#d1d5db', fontSize: 13, padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
            <span>Tasa ISD</span><span style={{ color: '#f59e0b', fontWeight: 700 }}>5%</span>
          </div>
          <ResultBox label={exento ? '✅ ISD — EXENTO' : '⚠️ Valor ISD a Pagar'} value={fmt(isd)} color={exento ? '#22c55e' : '#f59e0b'} sub={exento ? `Exento: ${tipoExencion || 'motivo no especificado'}` : 'Retener y declarar en formulario 109'} />
          <ResultBox label="Monto neto transferido" value={fmt(val - isd)} color="#00e5ff" />
        </div>
        <InfoCard text="El ISD grava transferencias, traslados, envíos o retiros de divisas al exterior. Tasa: 5%. Debe declararse en el formulario 109 de forma mensual." />

        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 16 }}>
          <div style={{ color: '#9ca3af', fontSize: 11, textTransform: 'uppercase', marginBottom: 10 }}>Principales Exenciones ISD</div>
          {exenciones.slice(0, 4).map(e => (
            <div key={e} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 6 }}>
              <CheckCircle2 size={12} style={{ color: '#22c55e', marginTop: 2, flexShrink: 0 }} />
              <span style={{ color: '#6b7280', fontSize: 11 }}>{e}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// ─── CALCULADORA 5: RDEP ─────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
function CalcRDEP() {
  const [ingresoMensual, setIngresoMensual] = useState('')
  const [mesesRestantes, setMesesRestantes] = useState('12')
  const [gastosPers, setGastosPers] = useState('')
  const [iessInd, setIessInd] = useState('')

  const salario = parseFloat(ingresoMensual) || 0

  const gP = parseFloat(gastosPers) || 0
  const iessI = parseFloat(iessInd) || 0

  const ingresosAnuales = salario * 12
  const decimo13 = salario
  const decimo14 = 460 // SBU 2026
  const totalIngresoAnual = ingresosAnuales + decimo13 + decimo14
  const aportIESSAnual = iessI > 0 ? iessI * 12 : ingresosAnuales * 0.0945
  const baseImponible = Math.max(0, totalIngresoAnual - aportIESSAnual - gP)
  const irAnual = calcIRPN(baseImponible)
  const irMensual = irAnual / 12
  const retencionMes = Math.max(0, irMensual)

  const tramo = TABLA_IR_PN.find(t => baseImponible >= t.desde && baseImponible < (t.hasta === Infinity ? 1e12 : t.hasta))

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
      <div>
        <SectionTitle><Users size={16} style={{ color: '#00e5ff' }} /> Datos del Empleado (RDEP)</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={labelStyle}>Ingreso mensual bruto ($)</label>
            <input type="number" placeholder="0.00" value={ingresoMensual} onChange={e => setIngresoMensual(e.target.value)} style={inputStyle} min={0} />
          </div>
          <div>
            <label style={labelStyle}>Meses restantes del año</label>
            <select value={mesesRestantes} onChange={e => setMesesRestantes(e.target.value)} style={{ ...inputStyle, appearance: 'none' }}>
              {[1,2,3,4,5,6,7,8,9,10,11,12].map(m => <option key={m} value={m}>{m} {m === 1 ? 'mes' : 'meses'}</option>)}
            </select>
          </div>
          <div>
            <label style={labelStyle}>Aporte IESS individual mensual (9.45%) - opcional si difiere</label>
            <input type="number" placeholder={`${(salario * 0.0945).toFixed(2)} (calculado auto)`} value={iessInd} onChange={e => setIessInd(e.target.value)} style={inputStyle} min={0} />
          </div>
          <div>
            <label style={labelStyle}>Gastos personales deducibles proyectados anuales ($)</label>
            <input type="number" placeholder="0.00" value={gastosPers} onChange={e => setGastosPers(e.target.value)} style={inputStyle} min={0} />
          </div>
        </div>
        <InfoCard text="El RDEP se calcula proyectando el ingreso anual, restando gastos deducibles y aporte IESS, aplicando la tabla IR, y dividiendo entre 12 meses para obtener la retención mensual." />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <SectionTitle>Proyección RDEP Anual</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', gap: 7 }}>
          {[
            { l: 'Ingresos anuales (sueldo × 12)', v: ingresosAnuales, c: '#d1d5db' },
            { l: '+ Décimo Tercero', v: decimo13, c: '#d1d5db' },
            { l: '+ Décimo Cuarto (SBU $460)', v: decimo14, c: '#d1d5db' },
            { l: '(-) Aporte IESS Individual', v: -aportIESSAnual, c: '#ff003c' },
            { l: '(-) Gastos Personales Deducibles', v: -gP, c: '#ff003c' },
          ].map(r => (
            <div key={r.l} style={{ display: 'flex', justifyContent: 'space-between', color: r.c, fontSize: 12, padding: '5px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
              <span>{r.l}</span><span style={{ fontWeight: 700 }}>{r.v < 0 ? `- ${fmt(Math.abs(r.v))}` : fmt(r.v)}</span>
            </div>
          ))}
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#fff', fontSize: 13, fontWeight: 800, padding: '8px 0', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
            <span>Base Imponible</span><span style={{ color: '#00e5ff' }}>{fmt(baseImponible)}</span>
          </div>
          {tramo && (
            <div style={{ background: 'rgba(0,229,255,0.04)', border: '1px solid rgba(0,229,255,0.1)', borderRadius: 6, padding: '8px 12px', fontSize: 11, color: '#6b7280' }}>
              Tramo IR: {fmtPct(tramo.porcentaje)} sobre el excedente de {fmt(tramo.fraccionBasica)}
            </div>
          )}
        </div>
        <ResultBox label="IR Causado Anual" value={fmt(irAnual)} color="#f59e0b" />
        <ResultBox label="Retención Mensual RDEP" value={fmt(retencionMes)} color="#ff003c" sub="Valor a retener cada mes al empleado" />
        <ResultBox label="Ingreso Neto Mensual estimado" value={fmt(Math.max(0, salario - (salario * 0.0945) - retencionMes))} color="#22c55e" sub="Después de IESS individual y retención IR" />
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// ─── COMPONENTE PRINCIPAL ─────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
const TABS: { id: CalcTab; label: string; icon: React.ReactNode; color: string }[] = [
  { id: 'retenciones',    label: 'Retenciones',    icon: <Percent size={15} />,    color: '#ff003c' },
  { id: 'iva',            label: 'IVA',             icon: <BarChart3 size={15} />,  color: '#00e5ff' },
  { id: 'anticipo',       label: 'Anticipo IR',     icon: <Calculator size={15} />, color: '#8a2be2' },
  { id: 'isd',            label: 'ISD',             icon: <Globe size={15} />,      color: '#f59e0b' },
  { id: 'rdep',           label: 'RDEP',            icon: <Users size={15} />,      color: '#22c55e' },
  { id: 'conciliacion_pn', label: 'Conciliación PN', icon: <FileText size={15} />, color: '#f97316' },
]

// Conciliación IR personas naturales — simplificada
function CalcConciliacionPN() {
  const [ingresos, setIngresos] = useState('')
  const [gastosPersonales, setGastosPersonales] = useState('')
  const [iessAnual, setIessAnual] = useState('')
  const [retencionesRecibidas, setRetencionesRecibidas] = useState('')
  const [anticipoPagado, setAnticipoP] = useState('')

  const ing = parseFloat(ingresos) || 0
  const gP = parseFloat(gastosPersonales) || 0
  const iess = parseFloat(iessAnual) || 0
  const ret = parseFloat(retencionesRecibidas) || 0
  const ant = parseFloat(anticipoPagado) || 0

  const baseImp = Math.max(0, ing - gP - iess)
  const irCausado = calcIRPN(baseImp)
  const saldoPagar = irCausado - ret - ant
  const tramo = TABLA_IR_PN.find(t => baseImp >= t.desde && baseImp < (t.hasta === Infinity ? 1e12 : t.hasta))

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
      <div>
        <SectionTitle><FileText size={16} style={{ color: '#f97316' }} /> Datos IR Anual — Persona Natural</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {[
            { l: 'Total Ingresos Gravados del año', v: ingresos, set: setIngresos },
            { l: 'Gastos Personales Deducibles (máx. según tabla SRI)', v: gastosPersonales, set: setGastosPersonales },
            { l: 'Aporte IESS Personal anual (9.45%)', v: iessAnual, set: setIessAnual },
            { l: 'Retenciones en la Fuente recibidas en el año', v: retencionesRecibidas, set: setRetencionesRecibidas },
            { l: 'Anticipo de IR pagado (julio y septiembre)', v: anticipoPagado, set: setAnticipoP },
          ].map(f => (
            <div key={f.l}>
              <label style={labelStyle}>{f.l}</label>
              <input type="number" placeholder="0.00" value={f.v} onChange={e => f.set(e.target.value)} style={inputStyle} min={0} />
            </div>
          ))}
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <SectionTitle>Conciliación IR Anual</SectionTitle>
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', gap: 7 }}>
          {[
            { l: 'Total Ingresos Gravados', v: ing },
            { l: '(-) Gastos Personales', v: -gP },
            { l: '(-) Aporte IESS Personal', v: -iess },
          ].map(r => (
            <div key={r.l} style={{ display: 'flex', justifyContent: 'space-between', color: '#d1d5db', fontSize: 12, padding: '5px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
              <span>{r.l}</span><span style={{ fontWeight: 700, color: r.v < 0 ? '#ff003c' : '#d1d5db' }}>{r.v < 0 ? `- ${fmt(Math.abs(r.v))}` : fmt(r.v)}</span>
            </div>
          ))}
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#fff', fontSize: 13, fontWeight: 800, padding: '8px 0', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
            <span>Base Imponible</span><span style={{ color: '#00e5ff' }}>{fmt(baseImp)}</span>
          </div>
          {tramo && <div style={{ background: 'rgba(0,229,255,0.04)', border: '1px solid rgba(0,229,255,0.1)', borderRadius: 6, padding: '8px 12px', fontSize: 11, color: '#6b7280' }}>Tramo: {fmtPct(tramo.porcentaje)} | Base: {fmt(tramo.fraccionBasica)} | Imp. base: {fmt(tramo.basaImp)}</div>}
        </div>
        <ResultBox label="IR Causado" value={fmt(irCausado)} color="#f97316" />
        <ResultBox label="(-) Retenciones + Anticipo" value={fmt(ret + ant)} color="#6b7280" />
        <div style={{ background: saldoPagar <= 0 ? 'rgba(34,197,94,0.08)' : 'rgba(255,0,60,0.08)', border: `1px solid ${saldoPagar <= 0 ? 'rgba(34,197,94,0.25)' : 'rgba(255,0,60,0.25)'}`, borderRadius: 10, padding: '16px 18px' }}>
          <div style={{ color: '#9ca3af', fontSize: 11 }}>{saldoPagar <= 0 ? '✅ SALDO A FAVOR DEL CONTRIBUYENTE' : '⚠️ IMPUESTO A PAGAR (Formulario 102)'}</div>
          <div style={{ color: saldoPagar <= 0 ? '#22c55e' : '#ff003c', fontSize: 26, fontWeight: 900, marginTop: 4 }}>{fmt(Math.abs(saldoPagar))}</div>
        </div>
      </div>
    </div>
  )
}

export default function EcuadorCalculators() {
  const [activeTab, setActiveTab] = useState<CalcTab>('retenciones')

  const renderContent = () => {
    switch (activeTab) {
      case 'retenciones':     return <CalcRetenciones />
      case 'iva':             return <CalcIVA />
      case 'anticipo':        return <CalcAnticipoIR />
      case 'isd':             return <CalcISD />
      case 'rdep':            return <CalcRDEP />
      case 'conciliacion_pn': return <CalcConciliacionPN />
    }
  }



  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, height: '100%' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ color: '#fff', fontSize: 24, fontWeight: 800, margin: 0 }}>Calculadora Tributaria SRI</h1>
          <p style={{ color: '#6b7280', fontSize: 13, margin: '6px 0 0' }}>
            Herramientas de cálculo tributario · Normativa Ecuador 2026 · Tablas actualizadas
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div style={{ background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: 8, padding: '6px 12px', display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#22c55e', boxShadow: '0 0 5px #22c55e' }} />
            <span style={{ color: '#22c55e', fontSize: 11, fontWeight: 700 }}>IVA 15% VIGENTE</span>
          </div>
          <button onClick={() => {}} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '7px 12px', color: '#9ca3af', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
            <RotateCcw size={13} /> Limpiar
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 4, background: 'rgba(26,29,45,0.5)', borderRadius: 12, padding: 4, border: '1px solid rgba(255,255,255,0.06)' }}>
        {TABS.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            style={{
              flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              padding: '9px 8px', borderRadius: 9, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700,
              background: activeTab === tab.id ? `${tab.color}12` : 'transparent',
              color: activeTab === tab.id ? tab.color : '#6b7280',
              boxShadow: activeTab === tab.id ? `inset 0 0 0 1px ${tab.color}30` : 'none',
              transition: 'all 0.18s'
            }}>
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {/* Contenido */}
      <div style={{ flex: 1, overflowY: 'auto' }}>
        <AnimatePresence mode="wait">
          <motion.div key={activeTab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            {renderContent()}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}
