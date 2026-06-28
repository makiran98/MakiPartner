import { useState, useRef } from 'react'
import {
  Building2, Plus, Search, Upload, Camera,
  Share2, Edit3, Trash2, X, Package,
  Monitor, Printer, Laptop, ChevronRight,
  Check, AlertTriangle, Sparkles, FileText, FileSpreadsheet
} from 'lucide-react'
import { motion } from 'framer-motion'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import * as XLSX from 'xlsx'
import { useEmpresas } from './context/EmpresasContext'
import { useConfig } from './context/ConfigContext'
import { getActiveModule } from './localAnalyzer'
import { useT } from './context/i18nContext'


// ─── Types ─────────────────────────────────────────────────────────────────────
interface ItemInventario {
  id: string
  nombre: string
  categoria: string
  cantidad: number
  valorUnitario: number
  unidadMedida?: string
  notas?: string
  estado: 'Bueno' | 'Regular' | 'Malo'
  ubicacion: string
  serial?: string
}

interface DocumentoInventario {
  id: string
  titulo: string
  fecha: string
  items: ItemInventario[]
  compartidoCon?: string[]
}

interface HistorialInventariosEmpresa {
  empresaId: number
  empresaNombre: string
  empresaRuc: string
  documentos: DocumentoInventario[]
}

// ─── Mock data ──────────────────────────────────────────────────────────────────


const HISTORIAL_INVENTARIOS_DEMO: HistorialInventariosEmpresa[] = [
  {
    empresaId: 1,
    empresaNombre: 'Tech Solutions S.A.',
    empresaRuc: '1792451230001',
    documentos: [
      {
        id: 'doc-1',
        titulo: 'Inventario de Apertura 2026',
        fecha: '2026-01-15',
        compartidoCon: ['María Rodríguez'],
        items: [
          { id: 'ts1', nombre: 'Servidor Dell PowerEdge', categoria: 'Servidor', cantidad: 2, valorUnitario: 4500, estado: 'Bueno', ubicacion: 'Sala de servidores', serial: 'SRV-TS001' },
          { id: 'ts2', nombre: 'Laptop HP Elitebook', categoria: 'Laptop', cantidad: 8, valorUnitario: 1200, estado: 'Bueno', ubicacion: 'Oficina principal' }
        ]
      },
      {
        id: 'doc-2',
        titulo: 'Inventario Junio 2026',
        fecha: '2026-06-20',
        compartidoCon: ['María Rodríguez', 'Carlos Mendoza'],
        items: [
          { id: 'ts3', nombre: 'Router Cisco ASA', categoria: 'Red', cantidad: 1, valorUnitario: 980, estado: 'Bueno', ubicacion: 'Sala de servidores', serial: 'CISCO-TS001' },
          { id: 'ts4', nombre: 'Monitor LG 27"', categoria: 'Monitor', cantidad: 10, valorUnitario: 350, estado: 'Bueno', ubicacion: 'Oficinas' },
          { id: 'ts5', nombre: 'UPS APC 1500VA', categoria: 'Energía', cantidad: 3, valorUnitario: 280, estado: 'Regular', ubicacion: 'Sala de servidores' }
        ]
      }
    ]
  },
  {
    empresaId: 2,
    empresaNombre: 'Importadora Delta Cía.',
    empresaRuc: '0990834761001',
    documentos: [
      {
        id: 'doc-3',
        titulo: 'Cierre Fiscal 2026',
        fecha: '2026-12-31',
        compartidoCon: ['Luis Paredes'],
        items: [
          { id: 'de1', nombre: 'Montacargas Toyota', categoria: 'Maquinaria', cantidad: 2, unidadMedida: 'Unidades', valorUnitario: 18000, estado: 'Bueno', ubicacion: 'Bodega' },
          { id: 'de2', nombre: 'Estanterías metálicas', categoria: 'Mobiliario', cantidad: 50, unidadMedida: 'Unidades', valorUnitario: 120, estado: 'Regular', ubicacion: 'Bodega' },
          { id: 'de3', nombre: 'Computadoras Escritorio', categoria: 'Computadora', cantidad: 5, unidadMedida: 'Unidades', valorUnitario: 650, estado: 'Bueno', ubicacion: 'Oficina' },
          { id: 'de4', nombre: 'Impresora Zebra (códigos)', categoria: 'Impresora', cantidad: 2, unidadMedida: 'Unidades', valorUnitario: 490, estado: 'Bueno', ubicacion: 'Bodega' },
        ]
      }
    ]
  }
]

// ─── AI Scan suggestions by category ──────────────────────────────────────────
const getAiItemsSugeridos = (empresaNombre: string) => {
  const nom = empresaNombre.toLowerCase()
  if (nom.includes('camaronera') || nom.includes('agro')) {
    return [
      { nombre: 'Balanceado Premium 40%', categoria: 'Insumos', cantidad: 150, unidadMedida: 'Sacos', valorUnitario: 35, estado: 'Bueno' as const, ubicacion: 'Bodega Principal' },
      { nombre: 'Larvas PL10', categoria: 'Materia Prima', cantidad: 500, unidadMedida: 'Millares', valorUnitario: 2, estado: 'Bueno' as const, ubicacion: 'Piscina 1' },
      { nombre: 'Bomba de Agua 15HP', categoria: 'Maquinaria', cantidad: 4, unidadMedida: 'Unidades', valorUnitario: 1200, estado: 'Regular' as const, ubicacion: 'Estación de Bombeo' }
    ]
  } else if (nom.includes('ropa') || nom.includes('boutique') || nom.includes('moda')) {
    return [
      { nombre: 'Camiseta Algodón Talla M', categoria: 'Mercadería', cantidad: 200, unidadMedida: 'Unidades', valorUnitario: 12, estado: 'Bueno' as const, ubicacion: 'Perchero A' },
      { nombre: 'Jeans Denim Talla 32', categoria: 'Mercadería', cantidad: 80, unidadMedida: 'Unidades', valorUnitario: 25, estado: 'Bueno' as const, ubicacion: 'Bodega 1' }
    ]
  } else if (nom.includes('farmacia') || nom.includes('medica')) {
    return [
      { nombre: 'Paracetamol 500mg', categoria: 'Medicamento', cantidad: 500, unidadMedida: 'Cajas', valorUnitario: 2.5, estado: 'Bueno' as const, ubicacion: 'Estante B2' },
      { nombre: 'Alcohol Antiséptico 500ml', categoria: 'Insumos', cantidad: 120, unidadMedida: 'Frascos', valorUnitario: 3, estado: 'Bueno' as const, ubicacion: 'Bodega Central' }
    ]
  } else if (nom.includes('micromercado') || nom.includes('supermercado')) {
    return [
      { nombre: 'Bebida Gaseosa 2L', categoria: 'Bebidas', cantidad: 100, unidadMedida: 'Unidades', valorUnitario: 2, estado: 'Bueno' as const, ubicacion: 'Góndola 1' },
      { nombre: 'Detergente Ropa 1Kg', categoria: 'Limpieza', cantidad: 40, unidadMedida: 'Fundas', valorUnitario: 4.5, estado: 'Bueno' as const, ubicacion: 'Pasillo 4' }
    ]
  } else {
    return [
      { nombre: 'Computadora de escritorio', categoria: 'Computadora', cantidad: 4, unidadMedida: 'Unidades', valorUnitario: 650, estado: 'Bueno' as const, ubicacion: 'Oficina principal' },
      { nombre: 'Silla ergonómica de oficina', categoria: 'Mobiliario', cantidad: 12, unidadMedida: 'Unidades', valorUnitario: 180, estado: 'Bueno' as const, ubicacion: 'Oficina principal' },
      { nombre: 'Escritorio ejecutivo', categoria: 'Mobiliario', cantidad: 6, unidadMedida: 'Unidades', valorUnitario: 320, estado: 'Bueno' as const, ubicacion: 'Gerencia' }
    ]
  }
}

const CAT_ICON: Record<string, React.ReactNode> = {
  'Servidor': <Monitor size={15} />, 'Laptop': <Laptop size={15} />, 'Computadora': <Monitor size={15} />,
  'Monitor': <Monitor size={15} />, 'Impresora': <Printer size={15} />, 'default': <Package size={15} />
}

const ESTADO_COLOR: Record<string, string> = {
  'Bueno': '#22c55e', 'Regular': '#f59e0b', 'Malo': '#ff003c'
}

// ─── Componentes auxiliares ────────────────────────────────────────────────────
function Badge({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span style={{ background: `${color}18`, color, border: `1px solid ${color}40`, padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700 }}>
      {children}
    </span>
  )
}

// ─── Modal Editar Item ─────────────────────────────────────────────────────────
function ModalEditarItem({ item, onSave, onClose }: { item: ItemInventario; onSave: (item: ItemInventario) => void; onClose: () => void }) {
  const t = useT()
  const i = t.inventario
  const [form, setForm] = useState({ ...item })
  const set = (k: keyof ItemInventario, v: any) => setForm(f => ({ ...f, [k]: v }))
  const inputStyle = { width: '100%', boxSizing: 'border-box' as const, padding: '9px 12px', background: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, color: '#fff', fontSize: 13, outline: 'none' }
  const labelStyle = { display: 'block' as const, color: '#9ca3af', fontSize: 12, marginBottom: 5 }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(5px)' }}>
      <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        style={{ background: '#1a1d2d', border: '1px solid rgba(0,229,255,0.2)', borderRadius: 14, padding: 28, width: 440, boxShadow: '0 30px 60px rgba(0,0,0,0.6)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700 }}>{i.editarActivo}</h3>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#9ca3af', cursor: 'pointer' }}><X size={18} /></button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div><label style={labelStyle}>{i.nombreActivo}</label><input style={inputStyle} value={form.nombre} onChange={e => set('nombre', e.target.value)} /></div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div><label style={labelStyle}>{i.categoria}</label><input style={inputStyle} value={form.categoria} onChange={e => set('categoria', e.target.value)} /></div>
            <div><label style={labelStyle}>{i.ubicacion}</label><input style={inputStyle} value={form.ubicacion} onChange={e => set('ubicacion', e.target.value)} /></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
            <div><label style={labelStyle}>{i.cantidad}</label><input type="number" style={inputStyle} value={form.cantidad} onChange={e => set('cantidad', parseInt(e.target.value)||1)} /></div>
            <div><label style={labelStyle}>{i.unidadEj}</label><input style={inputStyle} value={form.unidadMedida || ''} onChange={e => set('unidadMedida', e.target.value)} /></div>
            <div><label style={labelStyle}>{i.vUnitario}</label><input type="number" style={inputStyle} value={form.valorUnitario} onChange={e => set('valorUnitario', parseFloat(e.target.value)||0)} /></div>
          </div>
          <div><label style={labelStyle}>{i.notasAdicionales}</label><input style={inputStyle} value={form.notas || ''} onChange={e => set('notas', e.target.value)} /></div>
          <div>
            <label style={labelStyle}>{i.estado}</label>
            <select style={{ ...inputStyle, cursor: 'pointer' }} value={form.estado} onChange={e => set('estado', e.target.value as any)}>
              <option value="Bueno">{i.bueno}</option>
              <option value="Regular">{i.regular}</option>
              <option value="Malo">{i.malo}</option>
            </select>
          </div>
          <div><label style={labelStyle}>{i.numSerie}</label><input style={inputStyle} value={form.serial || ''} onChange={e => set('serial', e.target.value)} /></div>
          <button onClick={() => onSave(form)} style={{ width: '100%', padding: '12px', background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', color: '#000', border: 'none', borderRadius: 8, fontSize: 14, fontWeight: 700, cursor: 'pointer', marginTop: 4 }}>
            <Check size={15} style={{ display: 'inline', marginRight: 6 }} />{i.guardarCambios}
          </button>
        </div>
      </motion.div>
    </div>
  )
}

// ─── Modal Nuevo Item ──────────────────────────────────────────────────────────
function ModalNuevoItem({ onSave, onClose }: { onSave: (item: ItemInventario) => void; onClose: () => void }) {
  const t = useT()
  const i = t.inventario
  const [form, setForm] = useState<Partial<ItemInventario>>({ estado: 'Bueno', cantidad: 1, valorUnitario: 0 })
  const set = (k: keyof ItemInventario, v: any) => setForm(f => ({ ...f, [k]: v }))
  const inputStyle = { width: '100%', boxSizing: 'border-box' as const, padding: '9px 12px', background: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, color: '#fff', fontSize: 13, outline: 'none' }
  const labelStyle = { display: 'block' as const, color: '#9ca3af', fontSize: 12, marginBottom: 5 }
  const handleSave = () => {
    if (!form.nombre) return
    onSave({ id: Date.now().toString(), nombre: form.nombre!, categoria: form.categoria || 'Otro', cantidad: form.cantidad||1, valorUnitario: form.valorUnitario||0, unidadMedida: form.unidadMedida, notas: form.notas, estado: form.estado||'Bueno', ubicacion: form.ubicacion||'-', serial: form.serial })
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(5px)' }}>
      <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        style={{ background: '#1a1d2d', border: '1px solid rgba(0,229,255,0.2)', borderRadius: 14, padding: 28, width: 440, boxShadow: '0 30px 60px rgba(0,0,0,0.6)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700 }}>{i.nuevoActivo}</h3>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#9ca3af', cursor: 'pointer' }}><X size={18} /></button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div><label style={labelStyle}>{i.nombreActivo} *</label><input style={inputStyle} placeholder={i.ejNombreActivo} onChange={e => set('nombre', e.target.value)} /></div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div><label style={labelStyle}>{i.categoria}</label><input style={inputStyle} placeholder={i.ejCategoria} onChange={e => set('categoria', e.target.value)} /></div>
            <div><label style={labelStyle}>{i.ubicacion}</label><input style={inputStyle} placeholder={i.ejUbicacion} onChange={e => set('ubicacion', e.target.value)} /></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
            <div><label style={labelStyle}>{i.cantidad}</label><input type="number" style={inputStyle} defaultValue={1} onChange={e => set('cantidad', parseInt(e.target.value)||1)} /></div>
            <div><label style={labelStyle}>{i.unidadEj}</label><input style={inputStyle} placeholder={i.opcional} onChange={e => set('unidadMedida', e.target.value)} /></div>
            <div><label style={labelStyle}>{i.vUnitario}</label><input type="number" style={inputStyle} defaultValue={0} onChange={e => set('valorUnitario', parseFloat(e.target.value)||0)} /></div>
          </div>
          <div><label style={labelStyle}>{i.notasAdicionales}</label><input style={inputStyle} placeholder={i.opcional} onChange={e => set('notas', e.target.value)} /></div>
          <div>
            <label style={labelStyle}>{i.estado}</label>
            <select style={{ ...inputStyle, cursor: 'pointer' }} onChange={e => set('estado', e.target.value as any)}>
              <option value="Bueno">{i.bueno}</option><option value="Regular">{i.regular}</option><option value="Malo">{i.malo}</option>
            </select>
          </div>
          <div><label style={labelStyle}>{i.numSerie}</label><input style={inputStyle} onChange={e => set('serial', e.target.value)} /></div>
          <button onClick={handleSave} style={{ width: '100%', padding: '12px', background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', color: '#000', border: 'none', borderRadius: 8, fontSize: 14, fontWeight: 700, cursor: 'pointer', marginTop: 4 }}>
            {i.guardarActivo}
          </button>
        </div>
      </motion.div>
    </div>
  )
}

// ─── Modal Compartir ───────────────────────────────────────────────────────────
function ModalCompartir({ documento, onClose }: { documento: DocumentoInventario; onClose: () => void }) {
  const t = useT()
  const i = t.inventario
  const equipo = ['María Rodríguez', 'Carlos Mendoza', 'Ana Torres', 'Luis Paredes']
  const [seleccionados, setSeleccionados] = useState<string[]>(documento.compartidoCon || [])
  const [compartido, setCompartido] = useState(false)
  const toggle = (nombre: string) => setSeleccionados(s => s.includes(nombre) ? s.filter(x => x !== nombre) : [...s, nombre])
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(5px)' }}>
      <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        style={{ background: '#1a1d2d', border: '1px solid rgba(0,229,255,0.2)', borderRadius: 14, padding: 28, width: 400, boxShadow: '0 30px 60px rgba(0,0,0,0.6)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700 }}>{i.compartirDocumento}</h3>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#9ca3af', cursor: 'pointer' }}><X size={18} /></button>
        </div>
        <p style={{ color: '#6b7280', fontSize: 12, marginBottom: 20 }}>{i.seleccionaMiembros} <strong style={{ color: '#e0e0e0' }}>{documento.titulo}</strong>.</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
          {equipo.map(m => (
            <div key={m} onClick={() => toggle(m)} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 8, border: `1px solid ${seleccionados.includes(m) ? 'rgba(0,229,255,0.3)' : 'rgba(255,255,255,0.07)'}`, background: seleccionados.includes(m) ? 'rgba(0,229,255,0.06)' : 'rgba(0,0,0,0.15)', cursor: 'pointer', transition: 'all 0.15s' }}>
              <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'rgba(0,229,255,0.1)', color: '#00e5ff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700 }}>
                {m.substring(0, 2).toUpperCase()}
              </div>
              <span style={{ flex: 1, color: '#e0e0e0', fontSize: 13, fontWeight: 500 }}>{m}</span>
              {seleccionados.includes(m) && <Check size={15} style={{ color: '#00e5ff' }} />}
            </div>
          ))}
        </div>
        {compartido ? (
          <div style={{ textAlign: 'center', padding: '12px', background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: 8, color: '#22c55e', fontWeight: 700, fontSize: 13 }}>
            {i.compartidoExito} {seleccionados.length} {i.persona}
          </div>
        ) : (
          <button onClick={() => setCompartido(true)} style={{ width: '100%', padding: '12px', background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', color: '#000', border: 'none', borderRadius: 8, fontSize: 14, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <Share2 size={16} /> {i.compartirCon} {seleccionados.length} {i.persona}
          </button>
        )}
      </motion.div>
    </div>
  )
}

// ─── Modal Escáner IA ──────────────────────────────────────────────────────────
function ModalScanIA({ empresaNombre, onItemsDetectados, onClose }: { empresaNombre: string; onItemsDetectados: (items: ItemInventario[]) => void; onClose: () => void }) {
  const t = useT()
  const i = t.inventario
  const itemsIA = getAiItemsSugeridos(empresaNombre)
  const [fase, setFase] = useState<'drop' | 'scanning' | 'resultado'>('drop')
  const [preview, setPreview] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const [selectedItems, setSelectedItems] = useState<boolean[]>(itemsIA.map(() => true))
  const fileRef = useRef<HTMLInputElement>(null)

  const handleFile = (file: File) => {
    const url = URL.createObjectURL(file)
    setPreview(url)
    setFase('scanning')
    let p = 0
    const iv = setInterval(() => {
      p += Math.random() * 18
      if (p >= 100) { p = 100; clearInterval(iv); setTimeout(() => setFase('resultado'), 400) }
      setProgress(Math.min(p, 100))
    }, 200)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    const f = e.dataTransfer.files[0]
    if (f && f.type.startsWith('image/')) handleFile(f)
  }

  const handleImport = () => {
    const items = itemsIA
      .filter((_, i) => selectedItems[i])
      .map((s, i) => ({ ...s, id: `scan-${Date.now()}-${i}`, serial: undefined, notas: 'Importado vía Escáner IA' }))
    onItemsDetectados(items)
    onClose()
  }

  const toggleItem = (i: number) => setSelectedItems(s => { const c = [...s]; c[i] = !c[i]; return c })

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(6px)' }}>
      <motion.div initial={{ scale: 0.94, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        style={{ background: '#1a1d2d', border: '1px solid rgba(0,229,255,0.2)', borderRadius: 16, width: 520, maxHeight: '85vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 40px 80px rgba(0,0,0,0.7)' }}>

        {/* Header */}
        <div style={{ padding: '20px 24px', borderBottom: '1px solid rgba(255,255,255,0.07)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(0,0,0,0.2)' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={18} style={{ color: '#00e5ff' }} />
              <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700 }}>{i.escanearInventarioIA}</h3>
            </div>
            <p style={{ color: '#6b7280', fontSize: 12, marginTop: 3 }}>Empresa: <strong style={{ color: '#e0e0e0' }}>{empresaNombre}</strong></p>
          </div>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#9ca3af', cursor: 'pointer' }}><X size={18} /></button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: 24 }}>
          {/* FASE 1: DROP ZONE */}
          {fase === 'drop' && (
            <div
              onDrop={handleDrop}
              onDragOver={e => e.preventDefault()}
              onClick={() => fileRef.current?.click()}
              style={{ border: '2px dashed rgba(0,229,255,0.3)', borderRadius: 12, padding: '48px 24px', textAlign: 'center', cursor: 'pointer', background: 'rgba(0,229,255,0.02)', transition: 'all 0.2s' }}
            >
              <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={e => e.target.files?.[0] && handleFile(e.target.files[0])} />
              <Camera size={48} style={{ color: '#00e5ff', margin: '0 auto 16px', opacity: 0.6 }} />
              <div style={{ color: '#fff', fontWeight: 700, fontSize: 16, marginBottom: 8 }}>{i.subeFotoInv}</div>
              <p style={{ color: '#6b7280', fontSize: 13, lineHeight: 1.6, marginBottom: 20 }}>
                {i.tomaFotoDesc}
              </p>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'linear-gradient(90deg, rgba(0,229,255,0.1), rgba(138,43,226,0.1))', border: '1px solid rgba(0,229,255,0.2)', padding: '10px 20px', borderRadius: 8, color: '#00e5ff', fontWeight: 600, fontSize: 13 }}>
                <Upload size={16} /> {i.seleccionarImgArrastrar}
              </div>
              <div style={{ color: '#4b5563', fontSize: 11, marginTop: 16 }}>{i.formatosAceptados}</div>
            </div>
          )}

          {/* FASE 2: SCANNING */}
          {fase === 'scanning' && (
            <div style={{ textAlign: 'center', padding: '24px 0' }}>
              {preview && (
                <div style={{ position: 'relative', marginBottom: 24 }}>
                  <img src={preview} alt="preview" style={{ width: '100%', maxHeight: 200, objectFit: 'cover', borderRadius: 10, filter: 'brightness(0.4)' }} />
                  <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {[0, 1, 2].map(i => (
                        <motion.div key={i} animate={{ scale: [1, 1.4, 1], opacity: [0.4, 1, 0.4] }} transition={{ repeat: Infinity, duration: 1, delay: i * 0.2 }}
                          style={{ width: 10, height: 10, borderRadius: '50%', background: '#00e5ff' }} />
                      ))}
                    </div>
                    <div style={{ color: '#00e5ff', fontWeight: 700, fontSize: 14 }}>{i.analizandoImgIA}</div>
                    <div style={{ color: '#9ca3af', fontSize: 12 }}>{i.detectandoArticulos}</div>
                  </div>
                  {/* Scan line animation */}
                  <motion.div animate={{ top: ['10%', '90%', '10%'] }} transition={{ repeat: Infinity, duration: 2, ease: 'linear' }}
                    style={{ position: 'absolute', left: 0, right: 0, height: 2, background: 'linear-gradient(90deg, transparent, #00e5ff, transparent)', boxShadow: '0 0 8px #00e5ff' }} />
                </div>
              )}
              <div style={{ background: 'rgba(0,0,0,0.2)', borderRadius: 8, padding: '4px 6px', marginBottom: 8 }}>
                <motion.div style={{ height: 8, borderRadius: 6, background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', width: `${progress}%`, transition: 'width 0.2s' }} />
              </div>
              <div style={{ color: '#9ca3af', fontSize: 12 }}>{Math.round(progress)}% — {i.procesandoDatos}</div>
            </div>
          )}

          {/* FASE 3: RESULTADO */}
          {fase === 'resultado' && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: 8, padding: '10px 14px', marginBottom: 20 }}>
                <Sparkles size={16} style={{ color: '#22c55e' }} />
                <span style={{ color: '#22c55e', fontWeight: 700, fontSize: 13 }}>{i.iaDetectoArticulos.replace('IA detectó artículos', `IA detectó ${itemsIA.length} artículos`)}</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {itemsIA.map((item, i) => (
                  <div key={i} onClick={() => toggleItem(i)} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 8, border: `1px solid ${selectedItems[i] ? 'rgba(0,229,255,0.3)' : 'rgba(255,255,255,0.06)'}`, background: selectedItems[i] ? 'rgba(0,229,255,0.05)' : 'rgba(0,0,0,0.15)', cursor: 'pointer', transition: 'all 0.15s' }}>
                    <div style={{ width: 20, height: 20, borderRadius: 4, border: `2px solid ${selectedItems[i] ? '#00e5ff' : 'rgba(255,255,255,0.2)'}`, background: selectedItems[i] ? '#00e5ff' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      {selectedItems[i] && <Check size={12} style={{ color: '#000' }} />}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ color: '#fff', fontWeight: 600, fontSize: 13 }}>{item.nombre}</div>
                      <div style={{ color: '#6b7280', fontSize: 11 }}>{item.categoria} · {item.ubicacion}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ color: '#00e5ff', fontWeight: 700, fontSize: 13 }}>x{item.cantidad} <span style={{fontSize: 10, color:'#9ca3af'}}>{item.unidadMedida||''}</span></div>
                      <div style={{ color: '#9ca3af', fontSize: 11 }}>${item.valorUnitario.toLocaleString()} c/u</div>
                    </div>
                  </div>
                ))}
              </div>
              <button onClick={handleImport} style={{ width: '100%', marginTop: 20, padding: '13px', background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', color: '#000', border: 'none', borderRadius: 8, fontSize: 14, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <Check size={16} /> {i.importarArticulos.replace('artículo(s)', `${selectedItems.filter(Boolean).length} artículo(s)`)}
              </button>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  )
}

// ─── Modal Nuevo Documento ─────────────────────────────────────────────────────
function ModalNuevoDocumento({ onSave, onClose }: { onSave: (titulo: string) => void; onClose: () => void }) {
  const t = useT()
  const i = t.inventario
  const [titulo, setTitulo] = useState('')
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(5px)' }}>
      <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        style={{ background: '#1a1d2d', border: '1px solid rgba(0,229,255,0.2)', borderRadius: 14, padding: 28, width: 400, boxShadow: '0 30px 60px rgba(0,0,0,0.6)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700 }}>{i.nuevoDocInventario}</h3>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#9ca3af', cursor: 'pointer' }}><X size={18} /></button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={{ display: 'block', color: '#9ca3af', fontSize: 12, marginBottom: 5 }}>{i.tituloReporteEj}</label>
            <input 
              style={{ width: '100%', boxSizing: 'border-box', padding: '9px 12px', background: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, color: '#fff', fontSize: 13, outline: 'none' }} 
              placeholder="Inventario..." 
              value={titulo} 
              onChange={e => setTitulo(e.target.value)} 
              autoFocus
            />
          </div>
          <button 
            onClick={() => { if(titulo.trim()) onSave(titulo) }} 
            style={{ width: '100%', padding: '12px', background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', color: '#000', border: 'none', borderRadius: 8, fontSize: 14, fontWeight: 700, cursor: 'pointer', marginTop: 4 }}>
            {i.crearDocumento}
          </button>
        </div>
      </motion.div>
    </div>
  )
}

// ─── Vista Detalle Documento ───────────────────────────────────────────────────
function VistaDetalleDocumento({ documento, empresaNombre, empresaRuc, color, onUpdate, onBack }: { documento: DocumentoInventario; empresaNombre: string; empresaRuc: string; color: string; onUpdate: (doc: DocumentoInventario) => void; onBack: () => void }) {
  const t = useT()
  const i = t.inventario
  const { config } = useConfig()
  const idFiscal = getActiveModule(config.pais).getIdentificadorFiscalNombre()
  const [busqueda, setBusqueda] = useState('')
  const [editItem, setEditItem] = useState<ItemInventario | null>(null)
  const [showNuevo, setShowNuevo] = useState(false)
  const [showCompartir, setShowCompartir] = useState(false)
  const [showScan, setShowScan] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  const totalValor = documento.items.reduce((s, i) => s + i.valorUnitario * i.cantidad, 0)
  const totalItems = documento.items.reduce((s, i) => s + i.cantidad, 0)

  const filtrados = documento.items.filter(i =>
    i.nombre.toLowerCase().includes(busqueda.toLowerCase()) ||
    i.categoria.toLowerCase().includes(busqueda.toLowerCase()) ||
    i.ubicacion.toLowerCase().includes(busqueda.toLowerCase())
  )

  const handleSaveEdit = (item: ItemInventario) => {
    onUpdate({ ...documento, items: documento.items.map(i => i.id === item.id ? item : i) })
    setEditItem(null)
  }

  const handleNuevo = (item: ItemInventario) => {
    onUpdate({ ...documento, items: [...documento.items, item] })
    setShowNuevo(false)
  }

  const handleDelete = (id: string) => {
    onUpdate({ ...documento, items: documento.items.filter(i => i.id !== id) })
    setConfirmDelete(null)
  }

  const handleScanImport = (items: ItemInventario[]) => {
    onUpdate({ ...documento, items: [...documento.items, ...items] })
  }

  const handleExportPDF = () => {
    const doc = new jsPDF()
    doc.setFontSize(18)
    doc.text(`${documento.titulo} - ${empresaNombre}`, 14, 20)
    doc.setFontSize(11)
    doc.setTextColor(100)
    doc.text(`${idFiscal}: ${empresaRuc} | Fecha Reporte: ${documento.fecha}`, 14, 28)
    
    autoTable(doc, {
      startY: 35,
      head: [['Activo', 'Categoría', 'Ubicación', 'Unidades', 'V. Unit.', 'Total', 'Estado']],
      body: documento.items.map(i => [
        i.nombre, i.categoria, i.ubicacion, 
        `${i.cantidad} ${i.unidadMedida || 'u'}`, 
        `$${i.valorUnitario}`, 
        `$${i.cantidad * i.valorUnitario}`, 
        i.estado
      ]),
    })
    doc.save(`${documento.titulo.replace(/\s+/g, '_')}_${empresaNombre.replace(/\s+/g, '_')}.pdf`)
  }

  const handleExportExcel = () => {
    const data = documento.items.map(i => ({
      Nombre: i.nombre,
      Categoría: i.categoria,
      Ubicación: i.ubicacion,
      Cantidad: i.cantidad,
      'Unidad Medida': i.unidadMedida || 'Unidades',
      'Valor Unitario': i.valorUnitario,
      Total: i.cantidad * i.valorUnitario,
      Estado: i.estado,
      'N° Serie': i.serial || '',
      Notas: i.notas || ''
    }))
    const ws = XLSX.utils.json_to_sheet(data)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, "Inventario")
    XLSX.writeFile(wb, `${documento.titulo.replace(/\s+/g, '_')}_${empresaNombre.replace(/\s+/g, '_')}.xlsx`)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0, height: '100%' }}>
      {editItem && <ModalEditarItem item={editItem} onSave={handleSaveEdit} onClose={() => setEditItem(null)} />}
      {showNuevo && <ModalNuevoItem onSave={handleNuevo} onClose={() => setShowNuevo(false)} />}
      {showCompartir && <ModalCompartir documento={documento} onClose={() => setShowCompartir(false)} />}
      {showScan && <ModalScanIA empresaNombre={empresaNombre} onItemsDetectados={handleScanImport} onClose={() => setShowScan(false)} />}

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <button onClick={onBack} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#9ca3af', borderRadius: 8, padding: '8px 14px', cursor: 'pointer', fontSize: 12 }}>← {i.volver}</button>
          <div style={{ width: 40, height: 40, borderRadius: 10, background: `${color}18`, border: `1px solid ${color}40`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <FileText size={20} style={{ color: color }} />
          </div>
          <div>
            <h1 style={{ color: '#fff', fontSize: 20, fontWeight: 800 }}>{documento.titulo}</h1>
            <p style={{ color: '#6b7280', fontSize: 11 }}>{empresaNombre} · {i.fecha}: {documento.fecha}</p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={handleExportExcel} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.2)', color: '#22c55e', borderRadius: 8, padding: '9px 12px', cursor: 'pointer', fontSize: 13, fontWeight: 600 }} title={`${i.exportar} Excel`}>
            <FileSpreadsheet size={15} />
          </button>
          <button onClick={handleExportPDF} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(255,0,60,0.08)', border: '1px solid rgba(255,0,60,0.2)', color: '#ff003c', borderRadius: 8, padding: '9px 12px', cursor: 'pointer', fontSize: 13, fontWeight: 600 }} title={`${i.exportar} PDF`}>
            <FileText size={15} />
          </button>
          <button onClick={() => setShowScan(true)} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(0,229,255,0.08)', border: '1px solid rgba(0,229,255,0.2)', color: '#00e5ff', borderRadius: 8, padding: '9px 16px', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
            <Camera size={15} /> {i.escanearInventarioIA.replace(' Inventario ', ' ')}
          </button>
          <button onClick={() => setShowCompartir(true)} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(138,43,226,0.08)', border: '1px solid rgba(138,43,226,0.2)', color: '#8a2be2', borderRadius: 8, padding: '9px 16px', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
            <Share2 size={15} /> {i.compartir}
          </button>
          <button onClick={() => setShowNuevo(true)} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', color: '#000', border: 'none', borderRadius: 8, padding: '9px 16px', cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>
            <Plus size={15} /> {i.nuevoActivo.replace('+ ', '')}
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14, marginBottom: 20 }}>
        {[
          { label: i.totalArticulos, value: filtrados.length === documento.items.length ? documento.items.length : `${filtrados.length}/${documento.items.length}`, color: '#00e5ff' },
          { label: i.totalUnidades, value: totalItems, color: '#8a2be2' },
          { label: i.valorTotalEstimado, value: `$${totalValor.toLocaleString()}`, color: '#22c55e' },
          { label: i.compartidoConEtiqueta, value: (documento.compartidoCon?.length || 0) + ' ' + i.persona, color: '#f59e0b' },
        ].map((k, idx) => (
          <div key={idx} style={{ background: 'rgba(26,29,45,0.9)', border: `1px solid ${k.color}20`, borderRadius: 10, padding: '14px 18px' }}>
            <div style={{ color: '#6b7280', fontSize: 11, marginBottom: 6 }}>{k.label}</div>
            <div style={{ color: k.color, fontSize: 22, fontWeight: 800 }}>{k.value}</div>
          </div>
        ))}
      </div>

      {/* Buscador */}
      <div style={{ position: 'relative', marginBottom: 16 }}>
        <Search size={15} style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
        <input type="text" placeholder={i.buscarActivoCatUb} value={busqueda} onChange={e => setBusqueda(e.target.value)}
          style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, padding: '10px 14px 10px 38px', color: '#fff', fontSize: 13, outline: 'none' }} />
      </div>

      {/* Tabla */}
      <div style={{ background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, overflow: 'hidden', flex: 1 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: 'rgba(0,0,0,0.2)', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
              {[i.nombre.toUpperCase(), i.categoria.toUpperCase(), i.ubicacion.toUpperCase(), i.cantidad.substring(0,4).toUpperCase()+'.', i.valor.toUpperCase(), 'TOTAL', i.estado.toUpperCase(), ''].map((h, idx) => (
                <th key={idx} style={{ padding: '13px 16px', textAlign: 'left', color: '#9ca3af', fontSize: 11, fontWeight: 600, letterSpacing: '0.06em' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtrados.length === 0 && (
              <tr><td colSpan={8} style={{ padding: 32, textAlign: 'center', color: '#6b7280' }}>{i.noActivos}</td></tr>
            )}
            {filtrados.map(item => (
              <tr key={item.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.02)', transition: 'background 0.15s' }}
                onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,229,255,0.02)'}
                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                <td style={{ padding: '14px 16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 30, height: 30, borderRadius: 7, background: 'rgba(0,229,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#00e5ff' }}>
                      {CAT_ICON[item.categoria] || CAT_ICON.default}
                    </div>
                    <div>
                      <div style={{ color: '#fff', fontWeight: 600, fontSize: 13 }}>{item.nombre}</div>
                      {item.serial && <div style={{ color: '#6b7280', fontSize: 10 }}>S/N: {item.serial}</div>}
                    </div>
                  </div>
                </td>
                <td style={{ padding: '14px 16px', color: '#9ca3af', fontSize: 12 }}>{item.categoria}</td>
                <td style={{ padding: '14px 16px', color: '#9ca3af', fontSize: 12 }}>{item.ubicacion}</td>
                <td style={{ padding: '14px 16px', color: '#e0e0e0', fontWeight: 700, fontSize: 14 }}>{item.cantidad}</td>
                <td style={{ padding: '14px 16px', color: '#9ca3af', fontSize: 12 }}>${item.valorUnitario.toLocaleString()}</td>
                <td style={{ padding: '14px 16px', color: '#00e5ff', fontWeight: 700, fontSize: 13 }}>${(item.valorUnitario * item.cantidad).toLocaleString()}</td>
                <td style={{ padding: '14px 16px' }}><Badge color={ESTADO_COLOR[item.estado]}>{item.estado}</Badge></td>
                <td style={{ padding: '14px 16px' }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button onClick={() => setEditItem(item)} style={{ background: 'rgba(0,229,255,0.08)', border: '1px solid rgba(0,229,255,0.15)', color: '#00e5ff', borderRadius: 6, padding: '5px 10px', cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}><Edit3 size={13} /></button>
                    {confirmDelete === item.id ? (
                      <button onClick={() => handleDelete(item.id)} style={{ background: 'rgba(255,0,60,0.15)', border: '1px solid rgba(255,0,60,0.3)', color: '#ff003c', borderRadius: 6, padding: '5px 10px', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>{i.eliminarQ}</button>
                    ) : (
                      <button onClick={() => setConfirmDelete(item.id)} style={{ background: 'rgba(255,0,60,0.05)', border: '1px solid rgba(255,0,60,0.1)', color: '#ff003c', borderRadius: 6, padding: '5px 10px', cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}><Trash2 size={13} /></button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ─── Vista Lista de Documentos (Nivel 2) ───────────────────────────────────────
function VistaDetalleEmpresa({ 
  empresa, 
  documentos, 
  onBack, 
  onSelectDoc 
}: { 
  empresa: { id: number; nombre: string; ruc: string; color: string }; 
  documentos: DocumentoInventario[]; 
  onBack: () => void; 
  onSelectDoc: (d: DocumentoInventario) => void 
}) {
  const t = useT()
  const i = t.inventario
  const { config } = useConfig()
  const idFiscal = getActiveModule(config.pais).getIdentificadorFiscalNombre()

  const [showNuevo, setShowNuevo] = useState(false)

  const handleCrearDocumento = (titulo: string) => {
    const nuevo: DocumentoInventario = {
      id: `doc-${Date.now()}`,
      titulo,
      fecha: new Date().toLocaleDateString('es-EC'),
      items: []
    }
    // Note: handleUpdate needs to be passed down or handled via parent
    setShowNuevo(false)
    onSelectDoc(nuevo)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, height: '100%' }}>
      {showNuevo && <ModalNuevoDocumento onSave={handleCrearDocumento} onClose={() => setShowNuevo(false)} />}
      
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <button onClick={onBack} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#9ca3af', borderRadius: 8, padding: '8px 14px', cursor: 'pointer', fontSize: 12 }}>← {i.volver}</button>
          <div style={{ width: 40, height: 40, borderRadius: 10, background: `${empresa.color}18`, border: `1px solid ${empresa.color}40`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Building2 size={20} style={{ color: empresa.color }} />
          </div>
          <div>
            <h1 style={{ color: '#fff', fontSize: 20, fontWeight: 800 }}>{i.docInventario}</h1>
            <p style={{ color: '#6b7280', fontSize: 11 }}>{empresa.nombre} • {idFiscal}: {empresa.ruc}</p>
          </div>
        </div>
        <button onClick={() => setShowNuevo(true)} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', color: '#000', border: 'none', borderRadius: 8, padding: '9px 16px', cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>
          <Plus size={15} /> {i.nuevoReporte}
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 16 }}>
        {documentos.map(doc => {
          const totalItems = doc.items.reduce((s, i) => s + i.cantidad, 0)
          const totalValor = doc.items.reduce((s, i) => s + i.valorUnitario * i.cantidad, 0)
          return (
            <motion.div key={doc.id} whileHover={{ y: -4 }} onClick={() => onSelectDoc(doc)}
              style={{ background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: '20px', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ width: 36, height: 36, borderRadius: 10, background: 'rgba(0,229,255,0.1)', color: '#00e5ff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <FileText size={18} />
                </div>
                <div style={{ color: '#9ca3af', fontSize: 11 }}>{doc.fecha}</div>
              </div>
              <div>
                <div style={{ color: '#fff', fontWeight: 700, fontSize: 15, marginBottom: 4 }}>{doc.titulo}</div>
                <div style={{ display: 'flex', gap: 12, color: '#6b7280', fontSize: 12 }}>
                  <span>{doc.items.length} {i.tiposActivos}</span>
                  <span>·</span>
                  <span>{totalItems} {i.unidadesMin}</span>
                </div>
              </div>
              <div style={{ marginTop: 'auto', paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ color: '#22c55e', fontWeight: 800, fontSize: 14 }}>${totalValor.toLocaleString()}</div>
                {doc.compartidoCon && doc.compartidoCon.length > 0 && (
                  <Badge color="#8a2be2">{doc.compartidoCon.length} {i.persona}</Badge>
                )}
              </div>
            </motion.div>
          )
        })}
        {documentos.length === 0 && (
          <div style={{ gridColumn: '1 / -1', padding: 40, textAlign: 'center', background: 'rgba(26,29,45,0.5)', border: '1px dashed rgba(255,255,255,0.1)', borderRadius: 12, color: '#6b7280' }}>
            {i.noReportesEmpresa.split('. ').map((s, idx) => <span key={idx}>{s}{idx === 0 && <br/>}</span>)}
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Componente principal ──────────────────────────────────────────────────────
export default function Inventario() {
  const t = useT()
  const i = t.inventario
  const { empresas, activeEmpresaId, setActiveEmpresaId } = useEmpresas()
  const { config } = useConfig()
  const idFiscal = getActiveModule(config.pais).getIdentificadorFiscalNombre()
  const empresasLista = empresas.map((e, idx) => {
    const colors = ['#00e5ff', '#f59e0b', '#22c55e', '#ff003c', '#8a2be2', '#a78bfa']
    return { id: e.id, nombre: e.nombre, ruc: e.ruc, color: colors[idx % colors.length] }
  })

  const [inventarios, setInventarios] = useState<HistorialInventariosEmpresa[]>(HISTORIAL_INVENTARIOS_DEMO)
  const empresaSeleccionada = activeEmpresaId ? empresasLista.find(e => e.id === activeEmpresaId) || null : null
  const [documentoSeleccionado, setDocumentoSeleccionado] = useState<DocumentoInventario | null>(null)
  const [busqueda, setBusqueda] = useState('')

  const handleUpdateHistorial = (historial: HistorialInventariosEmpresa) => {
    setInventarios(prev => {
      const exists = prev.some(i => i.empresaId === historial.empresaId)
      if (exists) return prev.map(i => i.empresaId === historial.empresaId ? historial : i)
      return [...prev, historial]
    })
  }

  const handleUpdateDocumento = (docActualizado: DocumentoInventario) => {
    if (!empresaSeleccionada) return
    const hist = inventarios.find(i => i.empresaId === empresaSeleccionada.id) || {
      empresaId: empresaSeleccionada.id, empresaNombre: empresaSeleccionada.nombre, empresaRuc: empresaSeleccionada.ruc, documentos: []
    }
    const nuevoHist = { ...hist, documentos: hist.documentos.map(d => d.id === docActualizado.id ? docActualizado : d) }
    handleUpdateHistorial(nuevoHist)
    setDocumentoSeleccionado(docActualizado)
  }

  const crearEmpresaHistorial = (empresa: typeof empresasLista[0]) => {
    const nuevo: HistorialInventariosEmpresa = {
      empresaId: empresa.id, empresaNombre: empresa.nombre, empresaRuc: empresa.ruc, documentos: []
    }
    setInventarios(prev => [...prev, nuevo])
    setActiveEmpresaId(empresa.id)
  }

  if (documentoSeleccionado && empresaSeleccionada) {
    return (
      <VistaDetalleDocumento
        documento={documentoSeleccionado}
        empresaNombre={empresaSeleccionada.nombre}
        empresaRuc={empresaSeleccionada.ruc}
        color={empresaSeleccionada.color}
        onUpdate={handleUpdateDocumento}
        onBack={() => setDocumentoSeleccionado(null)}
      />
    )
  }

  if (empresaSeleccionada) {
    const historial = inventarios.find(i => i.empresaId === empresaSeleccionada.id) || {
      empresaId: empresaSeleccionada.id, empresaNombre: empresaSeleccionada.nombre, empresaRuc: empresaSeleccionada.ruc, documentos: []
    }
    return (
      <VistaDetalleEmpresa
        documentos={historial.documentos}
        empresa={empresaSeleccionada}
        onBack={() => { setActiveEmpresaId(null); setDocumentoSeleccionado(null); }}
        onSelectDoc={setDocumentoSeleccionado}
      />
    )
  }

  const empresasFiltradas = empresasLista.filter(e =>
    e.nombre.toLowerCase().includes(busqueda.toLowerCase()) || e.ruc.includes(busqueda)
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ color: '#fff', fontSize: 24, fontWeight: 800, marginBottom: 4 }}>{i.inventarioEmpresa}</h1>
          <p style={{ color: '#6b7280', fontSize: 13 }}>{i.gestionaEscaneaInv}</p>
        </div>
      </div>

      {/* Buscador */}
      <div style={{ position: 'relative' }}>
        <Search size={16} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
        <input type="text" placeholder={i.buscarActivoCatUb.replace('activo, categoría o ubicación', `empresa o ${idFiscal}`)} value={busqueda} onChange={e => setBusqueda(e.target.value)}
          style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(0,229,255,0.15)', borderRadius: 10, padding: '12px 16px 12px 42px', color: '#e0e0e0', fontSize: 14, outline: 'none' }} />
      </div>

      {/* Lista de empresas */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {empresasFiltradas.map(empresa => {
          const inv = inventarios.find(i => i.empresaId === empresa.id)
          const totalDocs = inv?.documentos.length || 0
          const tieneInventario = totalDocs > 0
          return (
            <motion.div key={empresa.id} whileHover={{ x: 4 }}
              style={{ background: 'rgba(26,29,45,0.9)', border: `1px solid ${tieneInventario ? empresa.color + '30' : 'rgba(255,255,255,0.06)'}`, borderRadius: 12, padding: '18px 22px', cursor: 'pointer', transition: 'border-color 0.2s' }}
              onClick={() => inv ? setActiveEmpresaId(empresa.id) : crearEmpresaHistorial(empresa)}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <div style={{ width: 46, height: 46, borderRadius: 12, background: `${empresa.color}15`, border: `1px solid ${empresa.color}35`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Building2 size={22} style={{ color: empresa.color }} />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ color: '#fff', fontWeight: 700, fontSize: 15, marginBottom: 3 }}>{empresa.nombre}</div>
                  <div style={{ color: '#6b7280', fontSize: 12 }}>{idFiscal}: {empresa.ruc}</div>
                </div>
                {tieneInventario ? (
                  <div style={{ display: 'flex', gap: 24, alignItems: 'center' }}>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ color: '#00e5ff', fontWeight: 800, fontSize: 18 }}>{totalDocs}</div>
                      <div style={{ color: '#6b7280', fontSize: 10 }}>{i.reportes}</div>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#6b7280', fontSize: 13 }}>
                    <AlertTriangle size={15} style={{ color: '#f59e0b' }} />
                    <span>{i.sinInvCrear}</span>
                  </div>
                )}
                <ChevronRight size={18} style={{ color: '#4b5563' }} />
              </div>
            </motion.div>
          )
        })}
      </div>
    </div>
  )
}
