// @ts-nocheck
import { useState, useRef, useCallback, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Upload, X, FileSpreadsheet, AlertTriangle, CheckCircle2,
  ChevronDown, ChevronUp, Eye, EyeOff, Download,
  TrendingUp, Hash, Calendar, DollarSign, Users, Layers
} from 'lucide-react'
import { useFiles } from './context/FilesContext'
import { useT } from './context/i18nContext'
import { parsearFacturaXML } from './utils/xmlParser'
import { useEmpresas } from './context/EmpresasContext'
import { generarAsientoDesdeFacturaXML } from './utils/accountingEngine'

// ─── Tipos exportables (los usan Conciliacion, OCRFacturas, EstadosFinancieros)
export type TipoArchivo = 'ventas' | 'compras' | 'gastos' | 'nomina' | 'otro'
export type SeveridadAnomalia = 'alta' | 'media' | 'baja'
export type TipoAnomalia = 'duplicado' | 'salto_numeracion' | 'monto_atipico' | 'iva_incorrecto' | 'proveedor_nuevo_alto' | 'fecha_fuera_rango'

export interface ColumnaMapeo {
  campo: 'numero_doc' | 'fecha' | 'monto' | 'iva' | 'descripcion' | 'proveedor_cliente' | 'ignorar'
  columnaOriginal: string
  indice: number
}

export interface TransaccionImportada {
  id: string
  numero_doc?: string
  fecha?: string
  monto?: number
  iva?: number
  descripcion?: string
  proveedor_cliente?: string
  estadoContable?: 'borrador_creado' | 'pendiente_revision' | 'no_generado'
  observacionContable?: string
  raw: Record<string, string>
}

export interface AnomaliaDetectada {
  id: string
  tipo: TipoAnomalia
  severidad: SeveridadAnomalia
  descripcion: string
  filas: number[]
  estado: 'pendiente' | 'revisado' | 'ignorado'
}

export interface ResultadoImportacion {
  transacciones: TransaccionImportada[]
  anomalias: AnomaliaDetectada[]
  totalFilas: number
  tipoArchivo: TipoArchivo
  nombreArchivo: string
  fechaCarga: string
}

export interface ConfigReglas {
  toleranciaOutlierPct: number
  montoMinProveedorNuevo: number
  ivaEsperadoPct: number
  rangoFechasValido?: { desde: string; hasta: string }
}

export const CONFIG_DEFAULT: ConfigReglas = {
  toleranciaOutlierPct: 200,
  montoMinProveedorNuevo: 500,
  ivaEsperadoPct: 15,
}

// ─── Parsers ─────────────────────────────────────────────────────────────────
export function parseCSV(text: string): { headers: string[], rows: string[][] } {
  const lines = text.trim().split('\n').filter(l => l.trim())
  if (lines.length === 0) return { headers: [], rows: [] }
  const sep = lines[0].includes(';') ? ';' : ','
  const headers = lines[0].split(sep).map(h => h.trim().replace(/^"|"$/g, ''))
  const rows = lines.slice(1).map(l => l.split(sep).map(c => c.trim().replace(/^"|"$/g, '')))
  return { headers, rows }
}

export function normalizarFecha(s: string): string {
  if (!s) return ''
  s = s.trim()
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) { const [d,m,y]=s.split('/'); return `${y}-${m}-${d}` }
  if (/^\d{2}-\d{2}-\d{4}$/.test(s)) { const [d,m,y]=s.split('-'); return `${y}-${m}-${d}` }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  return s
}

export function normalizarMonto(s: string): number {
  if (!s) return 0
  return parseFloat(s.replace(/[^0-9.,-]/g,'').replace(',','.')) || 0
}

// ─── Motor de detección de anomalías (100% reglas deterministas) ──────────────
export function detectarAnomalias(txs: TransaccionImportada[], tipo: TipoArchivo, cfg: ConfigReglas): AnomaliaDetectada[] {
  const anomalias: AnomaliaDetectada[] = []
  let id = 0
  const nid = () => `anom-${++id}`

  // 1. Duplicados: mismo N° doc + monto
  const docMap = new Map<string, number[]>()
  txs.forEach((tx, i) => {
    if (!tx.numero_doc) return
    const key = `${tx.numero_doc.trim().toLowerCase().replace(/^0+/,'')}|${tx.monto}`
    const arr = docMap.get(key) || []; arr.push(i+2); docMap.set(key, arr)
  })
  docMap.forEach((filas, key) => {
    if (filas.length > 1) {
      const [doc] = key.split('|')
      anomalias.push({ id: nid(), tipo: 'duplicado', severidad: 'alta', descripcion: `Documento "${doc.toUpperCase()}" aparece ${filas.length} veces con el mismo monto`, filas, estado: 'pendiente' })
    }
  })

  // 2. Saltos en numeración
  const nums = txs.map((tx,i)=>({ n: parseInt((tx.numero_doc||'').replace(/\D/g,''),10), fila:i+2 })).filter(x=>!isNaN(x.n)&&x.n>0)
  if (nums.length > 2) {
    const ord = [...nums].sort((a,b)=>a.n-b.n)
    for (let i=1;i<ord.length;i++) {
      const diff = ord[i].n - ord[i-1].n
      if (diff > 1 && diff <= 50) anomalias.push({ id:nid(), tipo:'salto_numeracion', severidad:'media', descripcion:`Salto de numeración: faltan ${diff-1} comprobante(s) entre #${ord[i-1].n} y #${ord[i].n}`, filas:[ord[i].fila], estado:'pendiente' })
    }
  }

  // 3. Montos atípicos
  const montos = txs.map(tx=>Math.abs(tx.monto||0)).filter(m=>m>0)
  if (montos.length > 3) {
    const media = montos.reduce((a,b)=>a+b,0)/montos.length
    const desv = Math.sqrt(montos.map(m=>(m-media)**2).reduce((a,b)=>a+b,0)/montos.length)
    const lim = media + desv * (cfg.toleranciaOutlierPct/100) * 3
    txs.forEach((tx,i) => {
      const m = Math.abs(tx.monto||0)
      if (m>0&&m>lim) anomalias.push({ id:nid(), tipo:'monto_atipico', severidad:'alta', descripcion:`Monto inusual: $${m.toLocaleString('es-EC',{minimumFractionDigits:2})} (media: $${media.toFixed(2)})`, filas:[i+2], estado:'pendiente' })
    })
  }

  // 4. IVA mal calculado
  if (tipo==='compras'||tipo==='ventas') {
    txs.forEach((tx,i) => {
      if (tx.iva===undefined||tx.monto===undefined) return
      const esperado = parseFloat((tx.monto*cfg.ivaEsperadoPct/100).toFixed(2))
      const diff = Math.abs(tx.iva-esperado)
      if (diff>0.05) anomalias.push({ id:nid(), tipo:'iva_incorrecto', severidad:'alta', descripcion:`IVA declarado $${tx.iva.toFixed(2)} ≠ IVA calculado $${esperado.toFixed(2)} (diferencia: $${diff.toFixed(2)})`, filas:[i+2], estado:'pendiente' })
    })
  }

  // 5. Proveedor nuevo con monto elevado
  if (tipo==='compras'||tipo==='gastos') {
    const vistos = new Set<string>()
    txs.forEach((tx,i) => {
      if (!tx.proveedor_cliente) return
      const p = tx.proveedor_cliente.toLowerCase()
      const m = Math.abs(tx.monto||0)
      if (!vistos.has(p) && m>=cfg.montoMinProveedorNuevo) {
        anomalias.push({ id:nid(), tipo:'proveedor_nuevo_alto', severidad:'media', descripcion:`Proveedor nuevo "${tx.proveedor_cliente}" con monto elevado: $${m.toFixed(2)}`, filas:[i+2], estado:'pendiente' })
      }
      vistos.add(p)
    })
  }

  // 6. Fechas fuera de rango
  if (cfg.rangoFechasValido) {
    const { desde, hasta } = cfg.rangoFechasValido
    txs.forEach((tx,i) => {
      if (!tx.fecha) return
      const f = normalizarFecha(tx.fecha)
      if (f<desde||f>hasta) anomalias.push({ id:nid(), tipo:'fecha_fuera_rango', severidad:'baja', descripcion:`Fecha ${tx.fecha} fuera del período ${desde} → ${hasta}`, filas:[i+2], estado:'pendiente' })
    })
  }

  return anomalias
}

// ─── Constantes visuales ─────────────────────────────────────────────────────
export const TIPO_COLOR: Record<TipoAnomalia, string> = {
  duplicado:'#ff003c', salto_numeracion:'#f59e0b', monto_atipico:'#f97316',
  iva_incorrecto:'#ef4444', proveedor_nuevo_alto:'#8b5cf6', fecha_fuera_rango:'#6b7280'
}
export const TIPO_LABEL: Record<TipoAnomalia, string> = {
  duplicado:'Duplicado', salto_numeracion:'Salto Numeración', monto_atipico:'Monto Atípico',
  iva_incorrecto:'IVA Incorrecto', proveedor_nuevo_alto:'Proveedor Nuevo', fecha_fuera_rango:'Fecha Fuera de Rango'
}
const TIPO_ICON: Record<TipoAnomalia, React.ReactNode> = {
  duplicado:<Layers size={14}/>, salto_numeracion:<Hash size={14}/>, monto_atipico:<TrendingUp size={14}/>,
  iva_incorrecto:<DollarSign size={14}/>, proveedor_nuevo_alto:<Users size={14}/>, fecha_fuera_rango:<Calendar size={14}/>
}
export const TIPO_ARCHIVO_LABEL: Record<TipoArchivo, string> = {
  ventas:'Ventas', compras:'Compras', gastos:'Gastos', nomina:'Nómina', otro:'Otro'
}
export const CAMPO_LABEL: Record<string, string> = {
  numero_doc:'N° Documento', fecha:'Fecha', monto:'Monto / Subtotal',
  iva:'IVA', descripcion:'Descripción / Concepto', proveedor_cliente:'Proveedor / Cliente', ignorar:'Ignorar columna'
}

// ─── AnomaliaCard (exportable para reusar en Conciliacion) ───────────────────
export function AnomaliaCard({ a, onUpdate }: { a: AnomaliaDetectada, onUpdate: (id:string, estado:AnomaliaDetectada['estado'])=>void }) {
  const t = useT().importador
  const lbl = t?.labels
  const cats = t?.categorias
  const TIPO_LABEL_T: Record<TipoAnomalia, string> = {
    duplicado: t?.anomalias?.duplicado || TIPO_LABEL.duplicado,
    salto_numeracion: t?.anomalias?.saltoNumeracion || TIPO_LABEL.salto_numeracion,
    monto_atipico: t?.anomalias?.montoAtipico || TIPO_LABEL.monto_atipico,
    iva_incorrecto: 'IVA',
    proveedor_nuevo_alto: t?.anomalias?.duplicado ? (t.anomalias as any)?.proveedorNuevo || 'New Vendor' : 'Proveedor Nuevo',
    fecha_fuera_rango: t?.anomalias?.fechaFueraRango || TIPO_LABEL.fecha_fuera_rango
  }
  const TIPO_ARCHIVO_LABEL_T: Record<TipoArchivo, string> = {
    ventas: cats?.ventas || 'Ventas',
    compras: cats?.compras || 'Compras',
    gastos: cats?.gastos || 'Gastos',
    nomina: cats?.nomina || 'Nómina',
    otro: cats?.otro || 'Otro',
  }
  const col = TIPO_COLOR[a.tipo]
  return (
    <motion.div layout initial={{opacity:0,y:8}} animate={{opacity:1,y:0}}
      style={{ background:'rgba(26,29,45,0.8)', border:`1px solid ${col}30`, borderRadius:12, padding:'14px 18px', display:'flex', alignItems:'flex-start', gap:12, opacity:a.estado==='ignorado'?0.45:1 }}
    >
      <div style={{ flexShrink:0, width:32, height:32, borderRadius:8, background:`${col}15`, border:`1px solid ${col}40`, display:'flex', alignItems:'center', justifyContent:'center', color:col }}>
        {TIPO_ICON[a.tipo]}
      </div>
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:4, flexWrap:'wrap' }}>
          <span style={{ fontSize:11, fontWeight:800, color:col, background:`${col}15`, border:`1px solid ${col}30`, padding:'2px 8px', borderRadius:4, letterSpacing:'0.08em', textTransform:'uppercase' }}>{TIPO_LABEL_T[a.tipo]}</span>
          <span style={{ fontSize:11, color:'#6b7280' }}>{lbl?.filasTxt || 'Filas:'} {a.filas.join(', ')}</span>
        {a.severidad==='alta' && <span style={{ fontSize:10, fontWeight:700, color:'#ff003c', background:'rgba(255,0,60,0.1)', padding:'1px 6px', borderRadius:3, border:'1px solid rgba(255,0,60,0.2)' }}>{lbl?.alta || 'ALTA'}</span>}
        </div>
        <p style={{ color:'#d1d5db', fontSize:13, margin:0 }}>{a.descripcion}</p>
      </div>
      <div style={{ display:'flex', gap:6, flexShrink:0 }}>
        {a.estado==='pendiente' && (<>
          <button onClick={()=>onUpdate(a.id,'revisado')} style={{ background:'rgba(34,197,94,0.1)', border:'1px solid rgba(34,197,94,0.3)', borderRadius:6, padding:'5px 10px', color:'#22c55e', fontSize:11, fontWeight:700, cursor:'pointer' }}>✓ {lbl?.revisado || 'Revisado'}</button>
          <button onClick={()=>onUpdate(a.id,'ignorado')} style={{ background:'rgba(255,255,255,0.05)', border:'1px solid rgba(255,255,255,0.1)', borderRadius:6, padding:'5px 10px', color:'#6b7280', fontSize:11, cursor:'pointer' }}>{lbl?.ignorar || 'Ignorar'}</button>
        </>)}
        {a.estado==='revisado' && <span style={{ color:'#22c55e', fontSize:11, fontWeight:700 }}>✓ {lbl?.revisado || 'Revisado'}</span>}
        {a.estado==='ignorado' && <button onClick={()=>onUpdate(a.id,'pendiente')} style={{ background:'none', border:'none', color:'#6b7280', fontSize:11, cursor:'pointer' }}>{lbl?.restaurar || 'Restaurar'}</button>}
      </div>
    </motion.div>
  )
}

// ─── Modal de Mapeo de Columnas (exportable) ──────────────────────────────────
export function ModalMapeo({ headers, onConfirm, onCancel }: { headers:string[], onConfirm:(m:ColumnaMapeo[])=>void, onCancel:()=>void }) {
  const t = useT().importador
  const campos: ColumnaMapeo['campo'][] = ['numero_doc','fecha','monto','iva','descripcion','proveedor_cliente','ignorar']
  const [asig, setAsig] = useState<ColumnaMapeo[]>(() =>
    headers.map((h,i) => {
      const hl = h.toLowerCase()
      let campo: ColumnaMapeo['campo'] = 'ignorar'
      if (/num|doc|ref|comprobante|factura|serie|voucher|transacc/i.test(hl)) campo='numero_doc'
      else if (/fecha|date|fec/i.test(hl)) campo='fecha'
      else if (/monto|total|importe|valor|subtotal|amount/i.test(hl)) campo='monto'
      else if (/iva|gst|tax|impuesto/i.test(hl)) campo='iva'
      else if (/desc|concepto|detalle|glosa/i.test(hl)) campo='descripcion'
      else if (/prov|client|razon|nombre|empresa|tercero/i.test(hl)) campo='proveedor_cliente'
      return { campo, columnaOriginal:h, indice:i }
    })
  )
  return (
    <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.78)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:9999, backdropFilter:'blur(8px)' }}>
      <motion.div initial={{scale:0.93,opacity:0}} animate={{scale:1,opacity:1}}
        style={{ background:'linear-gradient(145deg,#0d1117,#161b22)', border:'1px solid rgba(0,170,255,0.2)', borderRadius:20, width:580, maxHeight:'80vh', display:'flex', flexDirection:'column', boxShadow:'0 32px 80px rgba(0,0,0,0.8)' }}
      >
        <div style={{ padding:'22px 28px 18px', borderBottom:'1px solid rgba(255,255,255,0.06)' }}>
          <h2 style={{ color:'#fff', fontWeight:800, fontSize:17, margin:0 }}>{t?.labels?.mapeoColumnas || 'Mapeo de Columnas'}</h2>
          <p style={{ color:'#6b7280', fontSize:13, margin:'6px 0 0' }}>{t?.labels?.mapeoDesc || 'El sistema detectó automáticamente los campos más comunes. Corrige si es necesario.'}</p>
        </div>
        <div style={{ flex:1, overflowY:'auto', padding:'18px 28px' }}>
          {asig.map((a,idx)=>(
            <div key={idx} style={{ display:'flex', alignItems:'center', gap:12, marginBottom:10 }}>
              <div style={{ flex:1, background:'rgba(255,255,255,0.04)', borderRadius:8, padding:'8px 12px', fontSize:13, color:'#9ca3af', border:'1px solid rgba(255,255,255,0.08)', fontFamily:'monospace' }}>{a.columnaOriginal}</div>
              <span style={{ color:'#4b5563', fontSize:18 }}>→</span>
              <select value={a.campo} onChange={e=>{ const n=[...asig]; n[idx]={...a,campo:e.target.value as ColumnaMapeo['campo']}; setAsig(n) }}
                style={{ flex:1, background:'#0d1117', border:'1px solid rgba(0,170,255,0.2)', borderRadius:8, padding:'8px 12px', color:a.campo==='ignorar'?'#4b5563':'#e0e0e0', fontSize:13, cursor:'pointer' }}
              >
                {campos.map(c=>(
                  <option key={c} value={c}>
                    {c === 'iva' ? (t?.columnas?.iva || CAMPO_LABEL[c]) : 
                     c === 'descripcion' ? (t?.columnas?.descripcion || CAMPO_LABEL[c]) :
                     c === 'proveedor_cliente' ? (t?.columnas?.proveedorCliente || CAMPO_LABEL[c]) :
                     CAMPO_LABEL[c]}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
        <div style={{ padding:'16px 28px', borderTop:'1px solid rgba(255,255,255,0.06)', display:'flex', gap:10 }}>
          <button onClick={onCancel} style={{ flex:1, padding:12, borderRadius:10, border:'1px solid rgba(255,255,255,0.1)', background:'rgba(255,255,255,0.04)', color:'#9ca3af', fontWeight:600, cursor:'pointer', fontSize:14 }}>{t?.labels?.cancelar || 'Cancelar'}</button>
          <button onClick={()=>onConfirm(asig)} style={{ flex:2, padding:12, borderRadius:10, border:'none', background:'linear-gradient(90deg,#00aaff,#0055ff)', color:'#fff', fontWeight:800, cursor:'pointer', fontSize:14 }}>
            {t?.labels?.confirmarMapeo || 'Confirmar Mapeo e Importar'}
          </button>
        </div>
      </motion.div>
    </div>
  )
}

// ─── Componente Principal (página standalone) ─────────────────────────────────
interface ImportadorGeneralProps {
  onResultado?: (r: ResultadoImportacion) => void
  configReglas?: ConfigReglas
  modoEmbebido?: boolean
  tipoForzado?: TipoArchivo
}

export default function ImportadorGeneral({ onResultado, configReglas=CONFIG_DEFAULT, modoEmbebido=false, tipoForzado }: ImportadorGeneralProps) {
  const t2 = useT().importador
  const lbl2 = t2?.labels
  const cats2 = t2?.categorias
  const { files, clearCategory } = useFiles()
  const { empresas, activeEmpresaId } = useEmpresas()
  const [file, setFile] = useState<File|null>(null)
  const activeEmpresa = empresas.find(e => e.id?.toString() === activeEmpresaId?.toString())

  
  useEffect(() => {
    if (files.importador.length > 0) {
      setFile(files.importador[0])
      clearCategory('importador')
    }
  }, [files.importador, clearCategory])

  const [tipoArchivo, setTipoArchivo] = useState<TipoArchivo>(tipoForzado||'compras')
  const [headers, setHeaders] = useState<string[]>([])
  const [rawRows, setRawRows] = useState<string[][]>([])
  const [mapeo, setMapeo] = useState<ColumnaMapeo[]>([])
  const [showMapeo, setShowMapeo] = useState(false)
  const [resultado, setResultado] = useState<ResultadoImportacion|null>(null)
  const [filtroTipo, setFiltroTipo] = useState<TipoAnomalia|'todos'>('todos')
  const [filtroEstado, setFiltroEstado] = useState<'todos'|'pendiente'|'revisado'>('pendiente')
  const [showTabla, setShowTabla] = useState(false)
  const [isDrag, setIsDrag] = useState(false)
  const [procesando, setProcesando] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const procesarLoteXML = async (filesToProcess: File[]) => {
    setFile(filesToProcess[0])
    setProcesando(true)
    const txs: TransaccionImportada[] = []
    
    for (let i = 0; i < filesToProcess.length; i++) {
      try {
        const xmlData = await parsearFacturaXML(filesToProcess[i])
        // Crear la fila de importación primero: leer el XML no significa que
        // el asiento contable haya sido generado o aprobado.
        const transaccion: TransaccionImportada = {
          id: `tx-xml-${i}`,
          numero_doc: xmlData.numeroDoc,
          fecha: xmlData.fechaEmision ? normalizarFecha(xmlData.fechaEmision) : undefined,
          monto: xmlData.subtotal,
          iva: xmlData.totalImpuestos,
          proveedor_cliente: xmlData.emisorNombre || xmlData.receptorNombre,
          descripcion: xmlData.items.map(it => it.descripcion).join('; ') || 'Factura Electrónica',
          raw: {
            Origen: xmlData.origen,
            Moneda: xmlData.moneda,
            Total: xmlData.total.toString(),
            RUC_RFC: xmlData.emisorRuc || xmlData.receptorRuc
          }
        }

        if (activeEmpresa?.id) {
          try {
            const borradorCreado = await generarAsientoDesdeFacturaXML(
              activeEmpresa.id.toString(),
              activeEmpresa.ruc,
              xmlData,
            );
            transaccion.estadoContable = borradorCreado ? 'borrador_creado' : 'pendiente_revision';
            transaccion.observacionContable = borradorCreado
              ? 'Borrador contable guardado. Requiere revisión y aprobación del contador; todavía no está asentado.'
              : 'No se creó el borrador contable. Revisa país/moneda, plan de cuentas, desglose de IVA, referencia duplicada e importes.';
          } catch (error: any) {
            transaccion.estadoContable = 'pendiente_revision';
            transaccion.observacionContable = `El XML se leyó, pero el servicio contable no pudo crear un borrador: ${error?.message || String(error)}`;
          }
        } else {
          transaccion.estadoContable = 'no_generado';
          transaccion.observacionContable = 'XML leído, pero no se creó asiento porque no hay una empresa activa seleccionada.';
        }
        txs.push(transaccion);

      } catch(e) {
        console.error('Error parseando XML:', filesToProcess[i].name, e)
      }
    }
    
    setMapeo([
      { campo: 'numero_doc', columnaOriginal: 'Documento', indice: 0 },
      { campo: 'fecha', columnaOriginal: 'Fecha', indice: 1 },
      { campo: 'proveedor_cliente', columnaOriginal: 'Emisor / Receptor', indice: 2 },
      { campo: 'descripcion', columnaOriginal: 'Detalle', indice: 3 },
      { campo: 'monto', columnaOriginal: 'Subtotal', indice: 4 },
      { campo: 'iva', columnaOriginal: 'Impuestos', indice: 5 },
    ]);

    const anomalias = detectarAnomalias(txs, tipoForzado||tipoArchivo, configReglas)
    const res: ResultadoImportacion = { 
      transacciones: txs, 
      anomalias, 
      totalFilas: txs.length, 
      tipoArchivo: tipoForzado||tipoArchivo, 
      nombreArchivo: filesToProcess.length > 1 ? `Lote de ${filesToProcess.length} facturas XML` : filesToProcess[0].name, 
      fechaCarga: new Date().toISOString() 
    }
    setResultado(res)
    setProcesando(false)
    onResultado?.(res)
  }

  const leerArchivo = useCallback(async (f: File) => {
    if (f.name.toLowerCase().endsWith('.xml')) {
      procesarLoteXML([f])
      return
    }
    setFile(f)
    const text = await f.text()
    const { headers:h, rows:r } = parseCSV(text)
    setHeaders(h); setRawRows(r); setShowMapeo(true); setResultado(null)
  }, [])

  const handleDrop = (e: React.DragEvent) => { 
    e.preventDefault(); 
    setIsDrag(false);
    
    const droppedFiles = Array.from(e.dataTransfer.files)
    if (droppedFiles.length === 0) return

    const xmlFiles = droppedFiles.filter(f => f.name.toLowerCase().endsWith('.xml'))
    if (xmlFiles.length > 0) {
      procesarLoteXML(xmlFiles)
    } else {
      leerArchivo(droppedFiles[0])
    }
  }

  const confirmarMapeo = async (mc: ColumnaMapeo[]) => {
    setMapeo(mc); setShowMapeo(false); setProcesando(true)
    await new Promise(r=>setTimeout(r,600))
    const txs: TransaccionImportada[] = rawRows.map((row,i)=>{
      const tx: TransaccionImportada = { id:`tx-${i}`, raw:{} }
      mc.forEach(m=>{ const v=row[m.indice]||''; tx.raw[m.columnaOriginal]=v; if(m.campo==='ignorar')return; if(m.campo==='monto')tx.monto=normalizarMonto(v); else if(m.campo==='iva')tx.iva=normalizarMonto(v); else if(m.campo==='fecha')tx.fecha=normalizarFecha(v); else if(m.campo==='numero_doc')tx.numero_doc=v.trim(); else if(m.campo==='descripcion')tx.descripcion=v.trim(); else if(m.campo==='proveedor_cliente')tx.proveedor_cliente=v.trim() })
      return tx
    })
    const anomalias = detectarAnomalias(txs, tipoForzado||tipoArchivo, configReglas)
    const res: ResultadoImportacion = { transacciones:txs, anomalias, totalFilas:txs.length, tipoArchivo:tipoForzado||tipoArchivo, nombreArchivo:file?.name||'', fechaCarga:new Date().toISOString() }
    setResultado(res); setProcesando(false); onResultado?.(res)
  }

  const actualizarAnomalia = (id:string, estado:AnomaliaDetectada['estado']) => {
    if(!resultado) return
    setResultado({ ...resultado, anomalias:resultado.anomalias.map(a=>a.id===id?{...a,estado}:a) })
  }
  const reset = () => { setFile(null); setResultado(null); setHeaders([]); setRawRows([]); setMapeo([]) }

  const anomaliasFiltradas = resultado?.anomalias.filter(a=>{
    if(filtroTipo!=='todos'&&a.tipo!==filtroTipo) return false
    if(filtroEstado==='pendiente'&&a.estado!=='pendiente') return false
    if(filtroEstado==='revisado'&&a.estado!=='revisado') return false
    return true
  })||[]

  const conteos = resultado ? Object.fromEntries((Object.keys(TIPO_LABEL) as TipoAnomalia[]).map(t=>[t,resultado.anomalias.filter(a=>a.tipo===t).length])) : {}

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:20, height:'100%' }}>
      {!modoEmbebido && (
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
          <div>
            <h1 style={{ color:'#fff', fontWeight:900, fontSize:20, margin:0 }}>{lbl2?.importadorGeneral || 'Importador General'}</h1>
            <p style={{ color:'#6b7280', fontSize:13, margin:'4px 0 0' }}>{lbl2?.motorDesc || 'Motor de importación + detección de anomalías · 100% local · Sin IA'}</p>
          </div>
          {resultado && <button onClick={reset} style={{ display:'flex', alignItems:'center', gap:8, background:'rgba(255,255,255,0.05)', border:'1px solid rgba(255,255,255,0.1)', borderRadius:8, padding:'8px 14px', color:'#9ca3af', fontSize:13, cursor:'pointer' }}><Upload size={14}/> {lbl2?.nuevo || 'Nuevo'}</button>}
        </div>
      )}

      {!tipoForzado&&!resultado&&(
        <div style={{ display:'flex', gap:8 }}>
          {(Object.keys(TIPO_ARCHIVO_LABEL) as TipoArchivo[]).map(t=>(  
            <button key={t} onClick={()=>setTipoArchivo(t)} style={{ flex:1, padding:'10px 4px', borderRadius:10, border:`1px solid ${tipoArchivo===t?'rgba(0,170,255,0.5)':'rgba(255,255,255,0.08)'}`, background:tipoArchivo===t?'rgba(0,170,255,0.1)':'rgba(15,17,26,0.5)', color:tipoArchivo===t?'#00aaff':'#6b7280', fontSize:12, fontWeight:tipoArchivo===t?700:500, cursor:'pointer', transition:'all 0.18s' }}>
              {(cats2 as any)?.[t] || TIPO_ARCHIVO_LABEL[t]}
            </button>
          ))}
        </div>
      )}

      {!file&&!procesando&&(
        <div onDragOver={e=>{e.preventDefault();setIsDrag(true)}} onDragLeave={()=>setIsDrag(false)} onDrop={handleDrop} onClick={()=>fileRef.current?.click()}
          style={{ flex:1, minHeight:220, borderRadius:18, border:`2px dashed ${isDrag?'#00aaff':'rgba(255,255,255,0.1)'}`, background:isDrag?'rgba(0,170,255,0.04)':'rgba(15,17,26,0.5)', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', cursor:'pointer', transition:'all 0.2s', gap:14 }}
        >
          <input type="file" ref={fileRef} multiple style={{ display:'none' }} accept=".csv,.xlsx,.xls,.txt,.xml" onChange={e=>{
            const files = Array.from(e.target.files||[])
            const xmlFiles = files.filter(f => f.name.toLowerCase().endsWith('.xml'))
            if (xmlFiles.length > 0) procesarLoteXML(xmlFiles)
            else if (files[0]) leerArchivo(files[0])
          }}/>
          <div style={{ width:72, height:72, borderRadius:'50%', background:'rgba(0,170,255,0.08)', border:'1px dashed rgba(0,170,255,0.3)', display:'flex', alignItems:'center', justifyContent:'center', color:'#00aaff' }}><Upload size={30}/></div>
          <div style={{ textAlign:'center' }}>
            <div style={{ color:'#e0e0e0', fontWeight:700, fontSize:15, marginBottom:6 }}>{lbl2?.arrastra || 'Arrastra tu archivo de'} {(cats2 as any)?.[tipoForzado||tipoArchivo] || TIPO_ARCHIVO_LABEL[tipoForzado||tipoArchivo]}</div>
            <div style={{ color:'#6b7280', fontSize:13 }}>{lbl2?.csvOExcel || 'CSV, Excel o múltiples XML (.xml) · haz clic para seleccionar'}</div>
          </div>
        </div>
      )}

      {procesando&&(
        <div style={{ flex:1, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:16 }}>
          <div style={{ width:64, height:64, border:'3px solid rgba(0,170,255,0.15)', borderTop:'3px solid #00aaff', borderRadius:'50%', animation:'spin 0.8s linear infinite' }}/>
          <div style={{ color:'#9ca3af', fontSize:14 }}>{lbl2?.analizando || 'Analizando transacciones...'}</div>
          <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
        </div>
      )}

      <AnimatePresence>
        {showMapeo&&<ModalMapeo headers={headers} onConfirm={confirmarMapeo} onCancel={()=>{setShowMapeo(false);setFile(null)}}/>}
      </AnimatePresence>

      {resultado&&!procesando&&(
        <div style={{ display:'flex', flexDirection:'column', gap:16, flex:1 }}>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:12 }}>
            {[
              { label: lbl2?.transacciones || 'Transacciones', value:resultado.totalFilas, color:'#00aaff', icon:<FileSpreadsheet size={18}/> },
              { label: lbl2?.anomalias || 'Anomalías', value:resultado.anomalias.length, color:'#f59e0b', icon:<AlertTriangle size={18}/> },
              { label: lbl2?.altaSeveridad || 'Alta Severidad', value:resultado.anomalias.filter(a=>a.severidad==='alta').length, color:'#ff003c', icon:<AlertTriangle size={18}/> },
              { label: lbl2?.revisadas || 'Revisadas', value:resultado.anomalias.filter(a=>a.estado==='revisado').length, color:'#22c55e', icon:<CheckCircle2 size={18}/> },
            ].map(({label,value,color,icon})=>(
              <div key={label} style={{ background:'rgba(26,29,45,0.9)', border:`1px solid ${color}20`, borderRadius:12, padding:'16px 18px' }}>
                <div style={{ color, marginBottom:8 }}>{icon}</div>
                <div style={{ color:'#fff', fontWeight:800, fontSize:26 }}>{value}</div>
                <div style={{ color:'#6b7280', fontSize:12 }}>{label}</div>
              </div>
            ))}
          </div>

          {(resultado.transacciones.some(tx => tx.estadoContable)) && (
            <div style={{ display:'flex', gap:12, flexWrap:'wrap', background:'rgba(26,29,45,0.65)', border:'1px solid rgba(255,255,255,0.06)', borderRadius:10, padding:12 }}>
              <div style={{ color:'#86efac', fontSize:12, fontWeight:700 }}>Borradores creados: {resultado.transacciones.filter(tx => tx.estadoContable === 'borrador_creado').length}</div>
              <div style={{ color:'#fbbf24', fontSize:12, fontWeight:700 }}>Requieren revisión: {resultado.transacciones.filter(tx => tx.estadoContable === 'pendiente_revision').length}</div>
              <div style={{ color:'#9ca3af', fontSize:12, fontWeight:700 }}>Sin empresa activa: {resultado.transacciones.filter(tx => tx.estadoContable === 'no_generado').length}</div>
            </div>
          )}

          <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
            <button onClick={()=>setFiltroTipo('todos')} style={{ padding:'5px 12px', borderRadius:20, border:`1px solid ${filtroTipo==='todos'?'rgba(0,170,255,0.5)':'rgba(255,255,255,0.08)'}`, background:filtroTipo==='todos'?'rgba(0,170,255,0.12)':'rgba(15,17,26,0.5)', color:filtroTipo==='todos'?'#00aaff':'#6b7280', fontSize:12, cursor:'pointer' }}>
              Todos ({resultado.anomalias.length})
            </button>
            {(Object.keys(conteos) as TipoAnomalia[]).filter(t=>(conteos[t]||0)>0).map(t=>(
              <button key={t} onClick={()=>setFiltroTipo(t===filtroTipo?'todos':t)} style={{ display:'flex', alignItems:'center', gap:5, padding:'5px 12px', borderRadius:20, border:`1px solid ${filtroTipo===t?TIPO_COLOR[t]+'80':'rgba(255,255,255,0.08)'}`, background:filtroTipo===t?TIPO_COLOR[t]+'15':'rgba(15,17,26,0.5)', color:filtroTipo===t?TIPO_COLOR[t]:'#6b7280', fontSize:12, cursor:'pointer' }}>
                {TIPO_LABEL[t]} ({conteos[t]})
              </button>
            ))}
            <div style={{ marginLeft:'auto', display:'flex', gap:6 }}>
              {(['todos','pendiente','revisado'] as const).map(e=>(
                <button key={e} onClick={()=>setFiltroEstado(e)} style={{ padding:'5px 10px', borderRadius:6, border:`1px solid ${filtroEstado===e?'rgba(0,170,255,0.4)':'rgba(255,255,255,0.08)'}`, background:filtroEstado===e?'rgba(0,170,255,0.08)':'transparent', color:filtroEstado===e?'#00aaff':'#6b7280', fontSize:11, cursor:'pointer' }}>
                  {e==='todos'?(lbl2?.todos||'Todos'):e==='pendiente'?(lbl2?.pendientes||'Pendientes'):(lbl2?.revisadas||'Revisadas')}
                </button>
              ))}
            </div>
          </div>

          <div style={{ flex:1, overflowY:'auto', display:'flex', flexDirection:'column', gap:8 }}>
            <AnimatePresence>
              {anomaliasFiltradas.length===0
                ? <motion.div initial={{opacity:0}} animate={{opacity:1}} style={{ textAlign:'center', padding:'48px 0', color:'#6b7280' }}><CheckCircle2 size={40} style={{ margin:'0 auto 12px', color:'#22c55e', opacity:0.6 }}/><div style={{ fontSize:14, fontWeight:600 }}>{lbl2?.sinAnomalias || 'Sin anomalías en esta vista'}</div></motion.div>
                : anomaliasFiltradas.map(a=><AnomaliaCard key={a.id} a={a} onUpdate={actualizarAnomalia}/>)
              }
            </AnimatePresence>
          </div>

          <div style={{ background:'rgba(26,29,45,0.8)', border:'1px solid rgba(255,255,255,0.06)', borderRadius:12, overflow:'hidden' }}>
            <button onClick={()=>setShowTabla(s=>!s)} style={{ width:'100%', display:'flex', alignItems:'center', gap:10, padding:'14px 18px', background:'none', border:'none', cursor:'pointer', color:'#9ca3af', fontSize:13, fontWeight:600 }}>
              {showTabla?<EyeOff size={15}/>:<Eye size={15}/>} {showTabla?(lbl2?.ocultarTabla||'Ocultar'):(lbl2?.verTabla||'Ver')} {lbl2?.tablaTransacciones || 'tabla de'} {resultado.totalFilas} {lbl2?.filas || ''}
              <span style={{ marginLeft:'auto' }}>{showTabla?<ChevronUp size={14}/>:<ChevronDown size={14}/>}</span>
            </button>
            <AnimatePresence>
              {showTabla&&(
                <motion.div initial={{height:0}} animate={{height:'auto'}} exit={{height:0}} style={{ overflow:'hidden' }}>
                  <div style={{ overflowX:'auto', maxHeight:260 }}>
                    <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
                      <thead>
                        <tr style={{ background:'rgba(0,0,0,0.2)' }}>
                          <th style={{ padding:'8px 12px', textAlign:'left', color:'#6b7280', fontWeight:700, borderBottom:'1px solid rgba(255,255,255,0.06)' }}>#</th>
                          <th style={{ padding:'8px 12px', textAlign:'left', color:'#6b7280', fontWeight:700, borderBottom:'1px solid rgba(255,255,255,0.06)', whiteSpace:'nowrap' }}>Estado contable</th>
                          {mapeo.filter(m=>m.campo!=='ignorar').map(m=>(
                            <th key={m.indice} style={{ padding:'8px 12px', textAlign:'left', color:'#6b7280', fontWeight:700, borderBottom:'1px solid rgba(255,255,255,0.06)', whiteSpace:'nowrap' }}>{CAMPO_LABEL[m.campo]}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {resultado.transacciones.slice(0,50).map((tx,i)=>(
                          <tr key={tx.id} style={{ borderBottom:'1px solid rgba(255,255,255,0.03)' }}>
                            <td style={{ padding:'7px 12px', color:'#4b5563' }}>{i+2}</td>
                            <td style={{ padding:'7px 12px', minWidth:190 }}>
                              <div style={{
                                color: tx.estadoContable === 'borrador_creado' ? '#86efac' : tx.estadoContable === 'pendiente_revision' ? '#fbbf24' : '#9ca3af',
                                fontSize: 11,
                                fontWeight: 800,
                              }}>
                                {tx.estadoContable === 'borrador_creado'
                                  ? 'Borrador creado'
                                  : tx.estadoContable === 'pendiente_revision'
                                    ? 'Revisión requerida'
                                    : tx.estadoContable === 'no_generado'
                                      ? 'Sin empresa activa'
                                      : 'No aplica'}
                              </div>
                              {tx.observacionContable && (
                                <div style={{ color:'#9ca3af', fontSize:10, marginTop:4, maxWidth:280, whiteSpace:'normal' }}>
                                  {tx.observacionContable}
                                </div>
                              )}
                            </td>
                            {mapeo.filter(m=>m.campo!=='ignorar').map(m=>{
                              const val=(tx as any)[m.campo]
                              return <td key={m.indice} style={{ padding:'7px 12px', color:'#d1d5db', maxWidth:200, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{m.campo==='monto'||m.campo==='iva'?(val!==undefined?`$${Number(val).toFixed(2)}`:'—'):(val||'—')}</td>
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {resultado.totalFilas>50&&<div style={{ padding:'8px 12px', color:'#6b7280', fontSize:11 }}>{lbl2?.mostrandoPrimeras || 'Mostrando primeras 50 de'} {resultado.totalFilas} {lbl2?.filas || 'filas'}</div>}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div style={{ display:'flex', gap:10 }}>
            <button onClick={reset} style={{ flex:1, padding:12, borderRadius:10, border:'1px solid rgba(255,255,255,0.1)', background:'rgba(255,255,255,0.04)', color:'#9ca3af', fontWeight:600, cursor:'pointer', fontSize:13 }}>{lbl2?.nuevoArchivo || 'Nuevo Archivo'}</button>
            <button style={{ flex:2, padding:12, borderRadius:10, border:'none', background:'linear-gradient(90deg,#00aaff,#0055ff)', color:'#fff', fontWeight:800, cursor:'pointer', fontSize:13, display:'flex', alignItems:'center', justifyContent:'center', gap:8 }}>
              <Download size={15}/> {lbl2?.exportarReporte || 'Exportar Reporte de Anomalías'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
