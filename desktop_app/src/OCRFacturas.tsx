// @ts-nocheck
import { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useFiles } from './context/FilesContext'
import {
  Upload, X, ChevronLeft, ChevronRight, CheckCircle2, AlertCircle,
  Edit3, Save, FileText, ZoomIn, ZoomOut, BookOpen, Plus, Trash2, Download
} from 'lucide-react'
import { useT } from './context/i18nContext'
import { extraerTexto } from './localAnalyzer'

// ─── Tipos ────────────────────────────────────────────────────────────────────
interface DatosFactura {
  proveedor: string
  ruc: string
  fecha: string
  subtotal: number | null
  iva: number | null
  total: number | null
  numero_factura: string
  tipo: 'compra' | 'venta'
}

interface CampoEstado {
  valor: string
  detectado: boolean   // true = extraído por OCR/texto, false = ingresado/corregido manualmente
}

interface FacturaCola {
  id: string
  archivo: File
  urlVisor: string
  extension: string
  estado: 'pendiente' | 'procesando' | 'listo' | 'error'
  datos: {
    proveedor: CampoEstado
    ruc: CampoEstado
    fecha: CampoEstado
    subtotal: CampoEstado
    iva: CampoEstado
    total: CampoEstado
    numero_factura: CampoEstado
    tipo: 'compra' | 'venta'
  }
  asientoSugerido: LineaAsiento[] | null
  cuentaSugeridaId: string | null
  confirmado: boolean
}

interface LineaAsiento {
  cuenta: string
  nombreCuenta: string
  debe: number
  haber: number
}

// Tabla interna de reglas proveedor→cuenta (en producción: SQLite via Electron)
interface ReglaProveedor {
  ruc: string
  nombrePatron: string   // patrón en nombre si no hay RUC
  cuentaId: string
  nombreCuenta: string
}

const PLAN_CUENTAS = [
  { id: '1.1.01', nombre: 'Caja' },
  { id: '1.1.02', nombre: 'Bancos' },
  { id: '1.1.06', nombre: 'Crédito Tributario IVA' },
  { id: '2.1.05', nombre: 'IVA por Pagar' },
  { id: '2.1.06', nombre: 'Retenciones en la Fuente por Pagar' },
  { id: '5.1.01', nombre: 'Sueldos y Salarios' },
  { id: '5.1.02', nombre: 'Servicios Profesionales' },
  { id: '5.1.03', nombre: 'Suministros de Oficina' },
  { id: '5.1.04', nombre: 'Arriendo Local Comercial' },
  { id: '5.1.05', nombre: 'Servicios Básicos (Agua/Luz/Internet)' },
  { id: '5.1.06', nombre: 'Publicidad y Marketing' },
  { id: '5.1.07', nombre: 'Mantenimiento y Reparaciones' },
  { id: '5.1.08', nombre: 'Transporte y Movilización' },
  { id: '5.1.09', nombre: 'Gastos Bancarios y Comisiones' },
  { id: '5.2.01', nombre: 'Costo de Ventas / Mercadería' },
  { id: '4.1.01', nombre: 'Ventas / Ingresos de Actividades Ordinarias' },
]

// Reglas precargadas de ejemplo
const REGLAS_INICIALES: ReglaProveedor[] = [
  { ruc: '1790016919001', nombrePatron: 'amazon', cuentaId: '5.1.06', nombreCuenta: 'Publicidad y Marketing' },
  { ruc: '', nombrePatron: 'suministros|papeleria|papelería|office', cuentaId: '5.1.03', nombreCuenta: 'Suministros de Oficina' },
  { ruc: '', nombrePatron: 'arriendo|arrendamiento|alquiler', cuentaId: '5.1.04', nombreCuenta: 'Arriendo Local Comercial' },
  { ruc: '', nombrePatron: 'cnt|claro|movistar|internet|telefon', cuentaId: '5.1.05', nombreCuenta: 'Servicios Básicos (Agua/Luz/Internet)' },
]

// ─── Extracción de texto de archivos (simulación OCR heurístico) ──────────────
// En producción: usa Electron IPC para llamar a Tesseract.js local
function extraerDatosDeTexto(texto: string): Partial<Record<keyof DatosFactura, string>> {
  const resultado: Partial<Record<keyof DatosFactura, string>> = {}

  // RUC (Ecuador: 13 dígitos, Perú: 11 dígitos, etc.)
  const rucMatch = texto.match(/\b(\d{10,13})\b/)
  if (rucMatch) resultado.ruc = rucMatch[1]

  // N° de Factura
  const facMatch = texto.match(/(?:fac|factura|invoice|n[°º]\.?|comprobante)[:\s#]*([0-9\-]{5,20})/i)
  if (facMatch) resultado.numero_factura = facMatch[1]

  // Fecha
  const fechaMatch = texto.match(/(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/)
  if (fechaMatch) resultado.fecha = fechaMatch[1]

  // Subtotal
  const subtotalMatch = texto.match(/(?:subtotal|base\s+imponible|base)[:\s]*\$?\s*([\d,\.]+)/i)
  if (subtotalMatch) resultado.subtotal = subtotalMatch[1].replace(',', '.')

  // IVA
  const ivaMatch = texto.match(/(?:iva|i\.v\.a|impuesto)[:\s]*\$?\s*([\d,\.]+)/i)
  if (ivaMatch) resultado.iva = ivaMatch[1].replace(',', '.')

  // Total
  const totalMatch = texto.match(/(?:total|total\s+a\s+pagar|amount\s+due)[:\s]*\$?\s*([\d,\.]+)/i)
  if (totalMatch) resultado.total = totalMatch[1].replace(',', '.')

  return resultado
}

function buscarCuentaSugerida(datos: { proveedor: string, ruc: string }, reglas: ReglaProveedor[]): ReglaProveedor | null {
  for (const r of reglas) {
    if (r.ruc && datos.ruc && datos.ruc.includes(r.ruc)) return r
    if (r.nombrePatron && new RegExp(r.nombrePatron, 'i').test(datos.proveedor)) return r
  }
  return null
}

function construirAsiento(datos: FacturaCola['datos'], cuentaGastoId: string, cuentaGastoNombre: string, ivaPct: number): LineaAsiento[] {
  const subtotal = parseFloat(datos.subtotal.valor) || 0
  const iva = parseFloat(datos.iva.valor) || parseFloat((subtotal * ivaPct / 100).toFixed(2))
  const total = parseFloat(datos.total.valor) || (subtotal + iva)

  if (datos.tipo === 'compra') {
    return [
      { cuenta: cuentaGastoId, nombreCuenta: cuentaGastoNombre, debe: subtotal, haber: 0 },
      { cuenta: '1.1.06', nombreCuenta: 'Crédito Tributario IVA', debe: iva, haber: 0 },
      { cuenta: '1.1.02', nombreCuenta: 'Bancos', debe: 0, haber: total },
    ]
  } else {
    return [
      { cuenta: '1.1.02', nombreCuenta: 'Bancos', debe: total, haber: 0 },
      { cuenta: '4.1.01', nombreCuenta: 'Ventas / Ingresos', debe: 0, haber: subtotal },
      { cuenta: '2.1.05', nombreCuenta: 'IVA por Pagar', debe: 0, haber: iva },
    ]
  }
}

// ─── Componente ───────────────────────────────────────────────────────────────
export default function OCRFacturas() {
  const t = useT()
  const { files, clearCategory } = useFiles()
  const [cola, setCola] = useState<FacturaCola[]>([])
  const [indiceActivo, setIndiceActivo] = useState(0)
  const [reglas, setReglas] = useState<ReglaProveedor[]>(REGLAS_INICIALES)
  const [zoom, setZoom] = useState(1)
  const [showReglas, setShowReglas] = useState(false)
  const [editandoCuenta, setEditandoCuenta] = useState(false)
  const [nuevaCuentaId, setNuevaCuentaId] = useState('')
  const [ivaPct] = useState(15)
  const fileRef = useRef<HTMLInputElement>(null)

  // ─── LÓGICA DE INGESTA DESDE EL CONTEXTO ───
  useEffect(() => {
    if (files.facturasOCR.length > 0) {
      agregarArchivos(files.facturasOCR)
      clearCategory('facturasOCR')
    }
  }, [files.facturasOCR])

  const facturaActiva = cola[indiceActivo] || null

  const agregarArchivos = async (archivos: FileList | File[]) => {
    const arr = Array.from(archivos)
    const nuevas: FacturaCola[] = await Promise.all(arr.map(async (f, i) => {
      const url = URL.createObjectURL(f)
      const ext = f.name.split('.').pop()?.toLowerCase() || ''
      let datosExtraidos: Partial<Record<keyof DatosFactura, string>> = {}

      // Extraemos texto (soporta TXT, CSV, PDF y ahora JPG/PNG vía Tesseract)
      const texto = await extraerTexto(f)
      if (texto && !texto.includes('No se pudo extraer texto')) {
        datosExtraidos = extraerDatosDeTexto(texto)
      }

      const defaults = (campo: keyof DatosFactura): CampoEstado => ({
        valor: (datosExtraidos[campo] as string) || '',
        detectado: !!(datosExtraidos[campo])
      })

      return {
        id: `fac-${Date.now()}-${i}`,
        archivo: f, urlVisor: url, extension: ext,
        estado: 'listo' as const,
        datos: {
          proveedor: { valor: '', detectado: false },
          ruc: defaults('ruc'),
          fecha: defaults('fecha'),
          subtotal: defaults('subtotal'),
          iva: defaults('iva'),
          total: defaults('total'),
          numero_factura: defaults('numero_factura'),
          tipo: 'compra'
        },
        asientoSugerido: null,
        cuentaSugeridaId: null,
        confirmado: false
      }
    }))
    setCola(prev => [...prev, ...nuevas])
    setIndiceActivo(cola.length)
  }

  const actualizarCampo = (campo: string, valor: string) => {
    setCola(prev => prev.map((f, i) => i !== indiceActivo ? f : {
      ...f,
      datos: { ...f.datos, [campo]: { valor, detectado: false } },
      asientoSugerido: null  // resetear asiento al editar
    }))
  }

  const generarAsiento = () => {
    if (!facturaActiva) return
    const d = facturaActiva.datos
    const regla = buscarCuentaSugerida({ proveedor: d.proveedor.valor, ruc: d.ruc.valor }, reglas)
    const cuentaId = regla?.cuentaId || '5.1.03'
    const cuentaNombre = regla?.nombreCuenta || 'Suministros de Oficina'
    const asiento = construirAsiento(d, cuentaId, cuentaNombre, ivaPct)
    setCola(prev => prev.map((f, i) => i !== indiceActivo ? f : { ...f, asientoSugerido: asiento, cuentaSugeridaId: cuentaId }))
    setEditandoCuenta(false)
  }

  const cambiarCuentaAsiento = (nuevoCuentaId: string) => {
    if (!facturaActiva) return
    const cuenta = PLAN_CUENTAS.find(c => c.id === nuevoCuentaId)
    if (!cuenta) return
    const asiento = construirAsiento(facturaActiva.datos, nuevoCuentaId, cuenta.nombre, ivaPct)
    // Guardar regla para este proveedor/RUC
    const d = facturaActiva.datos
    if (d.ruc.valor || d.proveedor.valor) {
      setReglas(prev => {
        const nuevas = prev.filter(r => !(r.ruc && r.ruc === d.ruc.valor))
        return [...nuevas, { ruc: d.ruc.valor, nombrePatron: d.proveedor.valor.toLowerCase(), cuentaId: nuevoCuentaId, nombreCuenta: cuenta.nombre }]
      })
    }
    setCola(prev => prev.map((f, i) => i !== indiceActivo ? f : { ...f, asientoSugerido: asiento, cuentaSugeridaId: nuevoCuentaId }))
    setEditandoCuenta(false)
  }

  const exportarExcel = async () => {
    if (cola.length === 0) return
    const ExcelJS = await import('exceljs')
    const { saveAs } = await import('file-saver')
    
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('Facturas')
    
    ws.columns = [
      { header: 'Archivo', key: 'archivo', width: 25 },
      { header: 'Tipo', key: 'tipo', width: 10 },
      { header: 'Proveedor', key: 'proveedor', width: 30 },
      { header: 'RUC', key: 'ruc', width: 15 },
      { header: 'No. Factura', key: 'factura', width: 20 },
      { header: 'Fecha', key: 'fecha', width: 12 },
      { header: 'Subtotal', key: 'subtotal', width: 12 },
      { header: 'IVA', key: 'iva', width: 12 },
      { header: 'Total', key: 'total', width: 12 },
      { header: 'Cuenta Contable', key: 'cuenta', width: 20 },
      { header: 'Estado', key: 'estado', width: 12 }
    ]

    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0055FF' } }

    cola.forEach(f => {
      const d = f.datos
      ws.addRow({
        archivo: f.archivo.name,
        tipo: d.tipo === 'compra' ? 'Compra' : 'Venta',
        proveedor: d.proveedor.valor,
        ruc: d.ruc.valor,
        factura: d.numero_factura.valor,
        fecha: d.fecha.valor,
        subtotal: d.subtotal.valor,
        iva: d.iva.valor,
        total: d.total.valor,
        cuenta: f.cuentaSugeridaId || '',
        estado: f.confirmado ? 'Confirmado' : 'Pendiente'
      })
    })

    const buffer = await wb.xlsx.writeBuffer()
    saveAs(new Blob([buffer]), `Facturas_${new Date().getTime()}.xlsx`)
  }

  const confirmarFactura = () => {
    setCola(prev => prev.map((f, i) => i !== indiceActivo ? f : { ...f, confirmado: true }))
    if (indiceActivo < cola.length - 1) setIndiceActivo(i => i + 1)
  }

  const totalDebeMayor = facturaActiva?.asientoSugerido?.reduce((s, l) => s + l.debe, 0) || 0
  const totalHaberMayor = facturaActiva?.asientoSugerido?.reduce((s, l) => s + l.haber, 0) || 0
  const cuadra = Math.abs(totalDebeMayor - totalHaberMayor) < 0.02

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0, height: '100%' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
        <div>
          <h1 style={{ color: '#fff', fontWeight: 900, fontSize: 20, margin: 0 }}>{t.hub?.ocrFacturas || 'OCR de Facturas'}</h1>
          <p style={{ color: '#6b7280', fontSize: 13, margin: '4px 0 0' }}>{t.ia?.descripcion || 'Extracción de datos + asiento contable sugerido por reglas · Sin IA · Sin nube'}</p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={() => setShowReglas(true)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '8px 14px', color: '#9ca3af', fontSize: 13, cursor: 'pointer' }}>
            <BookOpen size={14} /> {t.ocrFacturas?.reglas || 'Reglas'} ({reglas.length})
          </button>
          <button onClick={exportarExcel} disabled={cola.length === 0} style={{ display: 'flex', alignItems: 'center', gap: 6, background: cola.length > 0 ? 'rgba(34,197,94,0.15)' : 'rgba(255,255,255,0.05)', border: `1px solid ${cola.length > 0 ? 'rgba(34,197,94,0.3)' : 'rgba(255,255,255,0.1)'}`, borderRadius: 8, padding: '8px 14px', color: cola.length > 0 ? '#22c55e' : '#6b7280', fontSize: 13, cursor: cola.length > 0 ? 'pointer' : 'not-allowed', fontWeight: 600 }}>
            <Download size={14} /> Exportar Excel
          </button>
          <button onClick={() => fileRef.current?.click()} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'linear-gradient(90deg,#00aaff,#0055ff)', border: 'none', borderRadius: 8, padding: '8px 18px', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
            <Upload size={14} /> {t.ocrFacturas?.agregarFacturas || 'Agregar Facturas'}
          </button>
          <input ref={fileRef} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.txt,.csv" style={{ display: 'none' }} onChange={e => { if (e.target.files) agregarArchivos(e.target.files) }} />
        </div>
      </div>

      {cola.length === 0 ? (
        // Estado vacío
        <div onDragOver={e => { e.preventDefault() }} onDrop={e => { e.preventDefault(); agregarArchivos(e.dataTransfer.files) }} onClick={() => fileRef.current?.click()}
          style={{ flex: 1, borderRadius: 18, border: '2px dashed rgba(255,255,255,0.1)', background: 'rgba(15,17,26,0.5)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', gap: 16 }}
        >
          <div style={{ width: 80, height: 80, borderRadius: '50%', background: 'rgba(0,170,255,0.08)', border: '1px dashed rgba(0,170,255,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#00aaff' }}>
            <FileText size={34} />
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ color: '#e0e0e0', fontWeight: 700, fontSize: 15, marginBottom: 8 }}>{t.ocrFacturas?.arrastraFacturas || 'Arrastra tus facturas aquí'}</div>
            <div style={{ color: '#6b7280', fontSize: 13 }}>{t.ocrFacturas?.arrastraFormatos || 'PDF, JPG, PNG · El sistema extrae automáticamente los datos clave'}</div>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 16, flex: 1, minHeight: 0 }}>
          {/* Barra lateral: cola de facturas */}
          <div style={{ width: 200, display: 'flex', flexDirection: 'column', gap: 6, overflowY: 'auto', flexShrink: 0 }}>
            {cola.map((f, i) => (
              <button key={f.id} onClick={() => setIndiceActivo(i)} style={{ background: i === indiceActivo ? 'rgba(0,170,255,0.1)' : 'rgba(26,29,45,0.8)', border: `1px solid ${i === indiceActivo ? 'rgba(0,170,255,0.4)' : 'rgba(255,255,255,0.06)'}`, borderRadius: 10, padding: '10px 12px', textAlign: 'left', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 }}>
                <FileText size={14} style={{ color: i === indiceActivo ? '#00aaff' : '#4b5563', flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ color: i === indiceActivo ? '#e0e0e0' : '#9ca3af', fontSize: 11, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.archivo.name}</div>
                  <div style={{ fontSize: 10, color: f.confirmado ? '#22c55e' : '#6b7280', marginTop: 2 }}>{f.confirmado ? `✓ ${t.common?.confirmar || 'Confirmado'}` : f.datos.tipo === 'compra' ? (t.activos?.compra || 'Compra') : (t.activos?.venta || 'Venta')}</div>
                </div>
              </button>
            ))}
            <button onClick={() => fileRef.current?.click()} style={{ padding: '8px', borderRadius: 8, border: '1px dashed rgba(255,255,255,0.1)', background: 'transparent', color: '#6b7280', fontSize: 11, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'center' }}>
              <Plus size={12} /> {t.common?.agregarMas || 'Agregar más'}
            </button>
          </div>

          {/* Visor */}
          <div style={{ flex: 1, background: 'rgba(15,17,26,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 14, display: 'flex', flexDirection: 'column', overflow: 'hidden', minWidth: 0 }}>
            <div style={{ padding: '10px 14px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ color: '#9ca3af', fontSize: 12, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{facturaActiva?.archivo.name}</span>
              <button onClick={() => setZoom(z => Math.max(0.5, z - 0.2))} style={{ background: 'rgba(255,255,255,0.05)', border: 'none', borderRadius: 5, width: 24, height: 24, color: '#9ca3af', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ZoomOut size={12}/></button>
              <span style={{ color: '#6b7280', fontSize: 11 }}>{Math.round(zoom*100)}%</span>
              <button onClick={() => setZoom(z => Math.min(2, z + 0.2))} style={{ background: 'rgba(255,255,255,0.05)', border: 'none', borderRadius: 5, width: 24, height: 24, color: '#9ca3af', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ZoomIn size={12}/></button>
            </div>
            <div style={{ flex: 1, overflow: 'auto', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 16 }}>
              {facturaActiva && ['jpg','jpeg','png'].includes(facturaActiva.extension) ? (
                <img src={facturaActiva.urlVisor} alt="Factura" style={{ maxWidth: '100%', transform: `scale(${zoom})`, transformOrigin: 'top center', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8 }} />
              ) : (
                <div style={{ color: '#4b5563', textAlign: 'center', paddingTop: 40 }}>
                  <FileText size={48} style={{ marginBottom: 12 }} />
                  <div style={{ fontSize: 13 }}>Vista previa no disponible para este formato.<br/>Completa los campos a la derecha manualmente.</div>
                </div>
              )}
            </div>
          </div>

          {/* Panel derecho: campos + asiento */}
          {facturaActiva && (
            <div style={{ width: 320, display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto', flexShrink: 0 }}>
              {/* Tipo: compra / venta */}
              <div style={{ display: 'flex', gap: 8 }}>
                {(['compra','venta'] as const).map(tt => (
                  <button key={tt} onClick={() => setCola(p=>p.map((f,i)=>i!==indiceActivo?f:{...f,datos:{...f.datos,tipo:tt},asientoSugerido:null}))}
                    style={{ flex:1, padding:'8px', borderRadius:8, border:`1px solid ${facturaActiva.datos.tipo===tt?'rgba(0,170,255,0.5)':'rgba(255,255,255,0.08)'}`, background:facturaActiva.datos.tipo===tt?'rgba(0,170,255,0.1)':'rgba(15,17,26,0.5)', color:facturaActiva.datos.tipo===tt?'#00aaff':'#6b7280', fontSize:12, fontWeight:facturaActiva.datos.tipo===tt?700:500, cursor:'pointer' }}
                  >{tt === 'compra' ? `📥 ${t.activos?.compra || 'Compra'}` : `📤 ${t.activos?.venta || 'Venta'}`}</button>
                ))}
              </div>

              {/* Campos extraídos */}
              {[
                { key: 'proveedor', label: 'Proveedor / Razón Social' },
                { key: 'ruc', label: 'RUC / Identificación Fiscal' },
                { key: 'numero_factura', label: 'N° de Factura / Comprobante' },
                { key: 'fecha', label: 'Fecha de Emisión' },
                { key: 'subtotal', label: 'Subtotal (Base Imponible)' },
                { key: 'iva', label: `IVA (${ivaPct}%)` },
                { key: 'total', label: 'Total' },
              ].map(({ key, label }) => {
                const campo = (facturaActiva.datos as any)[key] as CampoEstado
                return (
                  <div key={key}>
                    <label style={{ color: '#6b7280', fontSize: 11, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 }}>
                      {label}
                      {campo.detectado && <span style={{ color: '#22c55e', fontSize: 10, background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.2)', padding: '1px 5px', borderRadius: 3 }}>auto</span>}
                      {!campo.detectado && campo.valor && <span style={{ color: '#f59e0b', fontSize: 10, background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.2)', padding: '1px 5px', borderRadius: 3 }}>manual</span>}
                    </label>
                    <input
                      value={campo.valor}
                      onChange={e => actualizarCampo(key, e.target.value)}
                      style={{ width: '100%', background: 'rgba(255,255,255,0.04)', border: `1px solid ${campo.detectado ? 'rgba(34,197,94,0.25)' : 'rgba(255,255,255,0.1)'}`, borderRadius: 8, padding: '8px 12px', color: '#e0e0e0', fontSize: 13, boxSizing: 'border-box' }}
                      placeholder={`Ingresa ${label.toLowerCase()}...`}
                    />
                  </div>
                )
              })}

              {/* Botón generar asiento */}
              {!facturaActiva.asientoSugerido && (
                <button onClick={generarAsiento} style={{ padding: '12px', borderRadius: 10, border: 'none', background: 'linear-gradient(90deg,#00c896,#0055ff)', color: '#000', fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>
                  ⚡ Generar Asiento Contable Sugerido
                </button>
              )}

              {/* Asiento sugerido */}
              {facturaActiva.asientoSugerido && (
                <div style={{ background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(0,170,255,0.15)', borderRadius: 12, overflow: 'hidden' }}>
                  <div style={{ padding: '12px 14px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ flex: 1, color: '#fff', fontWeight: 700, fontSize: 13 }}>{t.ia?.asientoSugerido || 'Asiento Contable Sugerido'}</div>
                    <button onClick={() => setEditandoCuenta(!editandoCuenta)} style={{ background: 'rgba(255,255,255,0.06)', border: 'none', borderRadius: 5, padding: '4px 8px', color: '#9ca3af', fontSize: 11, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Edit3 size={11} /> {t.common?.editar || 'Editar cuenta'}
                    </button>
                  </div>

                  {editandoCuenta && (
                    <div style={{ padding: '10px 14px', borderBottom: '1px solid rgba(255,255,255,0.06)', background: 'rgba(0,0,0,0.2)' }}>
                      <label style={{ color: '#6b7280', fontSize: 11, fontWeight: 600, display: 'block', marginBottom: 6 }}>{t.documentos?.seleccionarCuenta || 'Seleccionar cuenta de gasto/ingreso:'}</label>
                      <select value={nuevaCuentaId || facturaActiva.cuentaSugeridaId || ''} onChange={e => setNuevaCuentaId(e.target.value)}
                        style={{ width: '100%', background: '#0d1117', border: '1px solid rgba(0,170,255,0.2)', borderRadius: 8, padding: '8px', color: '#e0e0e0', fontSize: 12, marginBottom: 8 }}
                      >
                        <option value="">-- {t.documentos?.seleccionarCuenta || 'Selecciona una cuenta'} --</option>
                        {PLAN_CUENTAS.map(c => <option key={c.id} value={c.id}>{c.id} · {c.nombre}</option>)}
                      </select>
                      <button onClick={() => nuevaCuentaId && cambiarCuentaAsiento(nuevaCuentaId)} style={{ width: '100%', padding: '8px', borderRadius: 8, border: 'none', background: 'rgba(0,170,255,0.15)', color: '#00aaff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                        <Save size={12} style={{ marginRight: 6 }} />{t.common?.aplicar || 'Aplicar y guardar regla'}
                      </button>
                    </div>
                  )}

                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr style={{ background: 'rgba(0,0,0,0.2)' }}>
                        <th style={{ padding: '6px 10px', textAlign: 'left', color: '#6b7280', fontWeight: 600 }}>Cuenta</th>
                        <th style={{ padding: '6px 10px', textAlign: 'right', color: '#6b7280', fontWeight: 600 }}>Debe</th>
                        <th style={{ padding: '6px 10px', textAlign: 'right', color: '#6b7280', fontWeight: 600 }}>Haber</th>
                      </tr>
                    </thead>
                    <tbody>
                      {facturaActiva.asientoSugerido.map((l, i) => (
                        <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                          <td style={{ padding: '7px 10px' }}>
                            <div style={{ color: '#e0e0e0', fontWeight: 600 }}>{l.cuenta}</div>
                            <div style={{ color: '#6b7280', fontSize: 10 }}>{l.nombreCuenta}</div>
                          </td>
                          <td style={{ padding: '7px 10px', textAlign: 'right', color: l.debe > 0 ? '#00c896' : '#4b5563' }}>
                            {l.debe > 0 ? `$${l.debe.toFixed(2)}` : '—'}
                          </td>
                          <td style={{ padding: '7px 10px', textAlign: 'right', color: l.haber > 0 ? '#f59e0b' : '#4b5563' }}>
                            {l.haber > 0 ? `$${l.haber.toFixed(2)}` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr style={{ background: cuadra ? 'rgba(34,197,94,0.05)' : 'rgba(255,0,60,0.05)', borderTop: `1px solid ${cuadra ? 'rgba(34,197,94,0.2)' : 'rgba(255,0,60,0.3)'}` }}>
                        <td style={{ padding: '7px 10px', color: cuadra ? '#22c55e' : '#ff003c', fontWeight: 700, fontSize: 11 }}>{cuadra ? '✓ Cuadra' : '✗ No cuadra'}</td>
                        <td style={{ padding: '7px 10px', textAlign: 'right', color: '#e0e0e0', fontWeight: 700 }}>${totalDebeMayor.toFixed(2)}</td>
                        <td style={{ padding: '7px 10px', textAlign: 'right', color: '#e0e0e0', fontWeight: 700 }}>${totalHaberMayor.toFixed(2)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

              {/* Botones de acción */}
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => setIndiceActivo(i => Math.max(0, i-1))} disabled={indiceActivo===0} style={{ background:'rgba(255,255,255,0.05)', border:'1px solid rgba(255,255,255,0.08)', borderRadius:8, padding:'10px', color:'#9ca3af', cursor:'pointer', display:'flex', alignItems:'center' }}>
                  <ChevronLeft size={16}/>
                </button>
                <button onClick={confirmarFactura} disabled={!facturaActiva.asientoSugerido || !cuadra}
                  style={{ flex:1, padding:'11px', borderRadius:8, border:'none', background: facturaActiva.confirmado?'rgba(34,197,94,0.15)':'linear-gradient(90deg,#00c896,#0055ff)', color: facturaActiva.confirmado?'#22c55e':'#000', fontWeight:800, fontSize:13, cursor:facturaActiva.asientoSugerido&&cuadra?'pointer':'not-allowed', display:'flex', alignItems:'center', justifyContent:'center', gap:6 }}
                >
                  {facturaActiva.confirmado ? <><CheckCircle2 size={14}/> {t.common?.confirmar || 'Confirmado'}</> : `✓ ${t.common?.confirmar || 'Confirmar'}`}
                </button>
                <button onClick={() => setIndiceActivo(i => Math.min(cola.length-1, i+1))} disabled={indiceActivo===cola.length-1} style={{ background:'rgba(255,255,255,0.05)', border:'1px solid rgba(255,255,255,0.08)', borderRadius:8, padding:'10px', color:'#9ca3af', cursor:'pointer', display:'flex', alignItems:'center' }}>
                  <ChevronRight size={16}/>
                </button>
              </div>

              <div style={{ textAlign: 'center', color: '#4b5563', fontSize: 11 }}>
                Factura {indiceActivo+1} {t.common?.de || 'de'} {cola.length} · {cola.filter(f=>f.confirmado).length} {t.common?.confirmar || 'confirmadas'}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal Reglas */}
      <AnimatePresence>
        {showReglas && (
          <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.78)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:9999, backdropFilter:'blur(8px)' }}>
            <motion.div initial={{scale:0.93,opacity:0}} animate={{scale:1,opacity:1}} exit={{scale:0.93,opacity:0}}
              style={{ background:'linear-gradient(145deg,#0d1117,#161b22)', border:'1px solid rgba(0,170,255,0.2)', borderRadius:20, width:620, maxHeight:'80vh', display:'flex', flexDirection:'column', boxShadow:'0 32px 80px rgba(0,0,0,0.8)' }}
            >
              <div style={{ padding:'22px 28px 18px', borderBottom:'1px solid rgba(255,255,255,0.06)', display:'flex', alignItems:'center' }}>
                <div>
                  <h2 style={{ color:'#fff', fontWeight:800, fontSize:17, margin:0 }}>{t.documentos?.reglasProveedorCuenta || 'Reglas Proveedor → Cuenta'}</h2>
                  <p style={{ color:'#6b7280', fontSize:12, margin:'5px 0 0' }}>{t.documentos?.reglasExplicacion || 'Cada vez que corriges la cuenta de un proveedor, la regla se guarda aquí automáticamente.'}</p>
                </div>
                <button onClick={()=>setShowReglas(false)} style={{ marginLeft:'auto', background:'rgba(255,255,255,0.06)', border:'none', borderRadius:8, width:32, height:32, display:'flex', alignItems:'center', justifyContent:'center', color:'#9ca3af', cursor:'pointer' }}><X size={16}/></button>
              </div>
              <div style={{ flex:1, overflowY:'auto', padding:'18px 28px' }}>
                {reglas.length===0 ? (
                  <div style={{ textAlign:'center', color:'#4b5563', padding:'40px 0' }}>{t.documentos?.sinReglas || 'No hay reglas guardadas aún.'}</div>
                ) : reglas.map((r,i)=>(
                  <div key={i} style={{ display:'flex', alignItems:'center', gap:12, padding:'10px 12px', background:'rgba(255,255,255,0.03)', borderRadius:8, border:'1px solid rgba(255,255,255,0.06)', marginBottom:8 }}>
                    <div style={{ flex:1 }}>
                      <div style={{ color:'#e0e0e0', fontSize:13, fontWeight:600 }}>{r.ruc || r.nombrePatron || '(sin nombre)'}</div>
                      <div style={{ color:'#6b7280', fontSize:11 }}>{r.cuentaId} · {r.nombreCuenta}</div>
                    </div>
                    <button onClick={()=>setReglas(p=>p.filter((_,j)=>j!==i))} style={{ background:'rgba(255,0,60,0.1)', border:'1px solid rgba(255,0,60,0.2)', borderRadius:6, width:28, height:28, display:'flex', alignItems:'center', justifyContent:'center', color:'#ff6680', cursor:'pointer' }}>
                      <Trash2 size={12}/>
                    </button>
                  </div>
                ))}
              </div>
              <div style={{ padding:'14px 28px', borderTop:'1px solid rgba(255,255,255,0.06)' }}>
                <button onClick={()=>setShowReglas(false)} style={{ width:'100%', padding:12, borderRadius:10, border:'none', background:'linear-gradient(90deg,#00aaff,#0055ff)', color:'#fff', fontWeight:800, cursor:'pointer' }}>{t.common?.cerrar || 'Cerrar'}</button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}
