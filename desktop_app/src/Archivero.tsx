// @ts-nocheck
/**
 * Archivero.tsx
 *
 * Módulo fusionado: Organizador Mágico + Centro de Reglas del Archivero
 * Trabaja 100% con algoritmos locales — sin IA externa, sin tokens.
 *
 * Pestañas:
 *  1. 🗂️ Organizador — Escanea carpetas, auto-clasifica, reorganiza físicamente
 *  2. ⚙️ Clasificador  — Sube carpetas de web y las enruta a los módulos correctos
 *  3. 📋 Reglas        — Configura parámetros fiscales, tolerancias y reglas proveedor→cuenta
 */

import { useState, useCallback, useRef, useEffect } from 'react'
import { getArchiveroEmpresaConfig, saveArchiveroEmpresaConfig } from './db/archiveroRepository'
import { motion, AnimatePresence } from 'framer-motion'
import {
  FolderOpen, Zap, CheckCircle2, AlertTriangle, XCircle,
  Building2, FileText, File, Loader2, FolderSymlink,
  RefreshCw, ExternalLink, BarChart3, BookOpen,
  ChevronDown, ChevronRight, Info, Settings, Save, Plus,
  Trash2, UploadCloud, Percent, FolderSearch, MonitorPlay,
  Sliders, Archive
} from 'lucide-react'
import { ejecutarOrganizadorMagico, type OrganizerProgress, type OrganizerResult, type ClassifiedFile } from './utils/magicOrganizer'
import { useConfig } from './context/ConfigContext'
import { useFiles } from './context/FilesContext'
import { useT } from './context/i18nContext'
import { useEmpresas } from './context/EmpresasContext'
import { clasificarDocumento } from './localAnalyzer'

const isElectron = typeof window !== 'undefined' && (window as any).makiElectron?.organizer

// ─── Tipos ─────────────────────────────────────────────────────────────────────
interface ReglaProveedor {
  id: string
  patron: string
  tipoBusqueda: 'ruc' | 'nombre'
  cuentaId: string
  cuentaNombre: string
  activa: boolean
}

interface ToleranciaConfig {
  ivaEsperadoPct: number
  toleranciaOutlierPct: number
  montoMinProveedorNuevo: number
  diasToleranciaFecha: number
  toleranciaConciliacionPct: number
  monedaBase: string
}

// ─── Constantes ────────────────────────────────────────────────────────────────
const PHASE_LABEL: Record<string, string> = {
  escaneando: 'Escaneando archivos del disco...',
  clasificando: 'Clasificando y registrando empresas...',
  registrando: 'Generando asientos del Libro Mayor...',
  reorganizando: 'Reorganizando archivos en carpetas...',
  completado: 'Escaneo y clasificación completados',
  error: 'Error durante la organización',
}

const PHASE_COLOR: Record<string, string> = {
  escaneando: '#f59e0b',
  clasificando: '#00aaff',
  registrando: '#8b5cf6',
  reorganizando: '#10b981',
  completado: '#22c55e',
  error: '#ef4444',
}

const CLASSIFICATION_ICON: Record<string, string> = {
  xml_factura: '🧾', xml_nomina: '👥', xml_retencion: '📋',
  pdf_factura: '📄', pdf_contrato: '📜', excel_banco: '🏦',
  excel_contabilidad: '📊', csv_datos: '📈', pdf_generico: '📝',
  imagen: '🖼️', desconocido: '📦',
}

const PLAN_CUENTAS_BASICO = [
  { id: '1.1.01', nombre: 'Caja' },
  { id: '1.1.02', nombre: 'Bancos' },
  { id: '1.1.06', nombre: 'Crédito Tributario IVA' },
  { id: '2.1.05', nombre: 'IVA por Pagar' },
  { id: '5.1.01', nombre: 'Sueldos y Salarios' },
  { id: '5.1.02', nombre: 'Servicios Profesionales' },
  { id: '5.1.03', nombre: 'Suministros de Oficina' },
  { id: '5.1.04', nombre: 'Arriendo Local Comercial' },
  { id: '5.1.05', nombre: 'Servicios Básicos' },
  { id: '5.1.06', nombre: 'Publicidad y Marketing' },
  { id: '4.1.01', nombre: 'Ventas / Ingresos Ordinarios' },
]

const IVA_POR_PAIS: Record<string, number> = {
  EC: 15, PE: 18, CO: 19, MX: 16, CL: 19, AR: 21, BO: 13, PY: 10, UY: 22,
}

const DEFAULTS_TOLERANCIAS: ToleranciaConfig = {
  ivaEsperadoPct: 15, toleranciaOutlierPct: 200,
  montoMinProveedorNuevo: 500, diasToleranciaFecha: 3,
  toleranciaConciliacionPct: 2, monedaBase: 'USD',
}


// ─── Sub-componentes ───────────────────────────────────────────────────────────
function SectionCard({ title, subtitle, icon, color = '#00aaff', children, defaultOpen = true }: any) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div style={{ background: 'rgba(26,29,45,0.85)', border: `1px solid ${color}18`, borderRadius: 14, overflow: 'hidden' }}>
      <button onClick={() => setOpen((o: any) => !o)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '16px 20px', background: 'none', border: 'none', cursor: 'pointer', borderBottom: open ? `1px solid rgba(255,255,255,0.05)` : 'none' }}>
        <div style={{ width: 34, height: 34, borderRadius: 8, background: `${color}15`, border: `1px solid ${color}30`, display: 'flex', alignItems: 'center', justifyContent: 'center', color, flexShrink: 0 }}>{icon}</div>
        <div style={{ flex: 1, textAlign: 'left' }}>
          <div style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}>{title}</div>
          {subtitle && <div style={{ color: '#6b7280', fontSize: 12, marginTop: 2 }}>{subtitle}</div>}
        </div>
        {open ? <ChevronDown size={15} style={{ color: '#4b5563' }} /> : <ChevronRight size={15} style={{ color: '#4b5563' }} />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}>
            <div style={{ padding: '18px 20px' }}>{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function InputRow({ label, hint, children }: any) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '10px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ color: '#d1d5db', fontSize: 13, fontWeight: 600 }}>{label}</div>
        {hint && <div style={{ color: '#4b5563', fontSize: 11, marginTop: 2 }}>{hint}</div>}
      </div>
      <div style={{ flexShrink: 0 }}>{children}</div>
    </div>
  )
}

function NumInput({ value, onChange, min, max, suffix }: any) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <input type="number" value={value} min={min} max={max} onChange={e => onChange(parseFloat(e.target.value) || 0)} style={{ width: 90, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(0,170,255,0.2)', borderRadius: 8, padding: '7px 10px', color: '#e0e0e0', fontSize: 13, textAlign: 'right' }} />
      {suffix && <span style={{ color: '#6b7280', fontSize: 12 }}>{suffix}</span>}
    </div>
  )
}

// ─── Tab Unificado: Organizador de Archivos (Electron nativo + Web) ──────────
function TabOrganizador() {
  // Estado Electron (nativo)
  const [rootPath, setRootPath] = useState<string | null>(null)
  const [progress, setProgress] = useState<OrganizerProgress | null>(null)
  const [result, setResult] = useState<OrganizerResult | null>(null)
  const [isRunning, setIsRunning] = useState(false)
  const [expandedCompanies, setExpandedCompanies] = useState<Set<string>>(new Set())
  const [approvedDocuments, setApprovedDocuments] = useState<Set<string>>(new Set())
  const abortRef = useRef(false)

  // Estado Web (clasificador de carpetas)
  const { addFiles } = useFiles()
  const [isScanning, setIsScanning] = useState(false)
  const [scanResult, setScanResult] = useState<{ ocr: number; importador: number; banco: number; contable: number; sinClasificar: number } | null>(null)
  const dirInputRef = useRef<HTMLInputElement>(null)

  const pickFolder = useCallback(async () => {
    if (!isElectron) return
    const picked = await (window as any).makiElectron.organizer.selectRootFolder()
    if (picked) { setRootPath(picked); setResult(null); setProgress(null) }
  }, [])

  const runOrganizer = useCallback(async (moverArchivos = false) => {
    if (!rootPath || !isElectron) return
    if (moverArchivos && !window.confirm('¿Confirmas mover únicamente los archivos sin alertas ni duplicados a los destinos propuestos? Los archivos con errores o duplicados se conservarán en su ubicación actual.')) return
    setIsRunning(true); setResult(null); abortRef.current = false
    try {
      const res = await ejecutarOrganizadorMagico(rootPath, moverArchivos, (p) => setProgress({ ...p }), Array.from(approvedDocuments))
      setResult(res)
    } catch (e: any) {
      setProgress(prev => prev ? { ...prev, fase: 'error', actual: e.message } : null)
    } finally { setIsRunning(false) }
  }, [rootPath, approvedDocuments])

  const toggleCompany = (name: string) => {
    setExpandedCompanies(prev => {
      const s = new Set(prev); s.has(name) ? s.delete(name) : s.add(name); return s
    })
  }

  const handleDirectoryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files
    if (!fileList || fileList.length === 0) return
    const arr = Array.from(fileList)
    e.target.value = ''
    setIsScanning(true)
    setScanResult(null)

    const toOCR: File[] = []
    const toImportador: File[] = []
    const toBanco: File[] = []
    const toContable: File[] = []
    let sinClasificar = 0

    try {
      // Procesamiento local secuencial: evita saturar memoria con PDFs grandes.
      for (const file of arr) {
        const name = file.name.toLowerCase()
        const ext = name.split('.').pop() || ''
        try {
          const resultado = await clasificarDocumento(file)
          if (resultado.tipo === 'banco') {
            toBanco.push(file)
          } else if (resultado.tipo === 'financiero') {
            toContable.push(file)
          } else if (
            resultado.tipo === 'factura' &&
            (resultado.estado !== 'advertencia' || /factura|gasto|compra|ticket|recibo|ride/i.test(name))
          ) {
            toOCR.push(file)
          } else if (
            ['csv', 'xlsx', 'xls'].includes(ext) &&
            /venta|compra|retencion|rol|nomina/i.test(name)
          ) {
            toImportador.push(file)
          } else {
            sinClasificar++
          }
        } catch (error) {
          console.warn('[Archivero] No se pudo clasificar:', file.name, error)
          sinClasificar++
        }
      }

      if (toOCR.length) addFiles('facturasOCR', toOCR)
      if (toImportador.length) addFiles('importador', toImportador)
      if (toBanco.length) addFiles('bancoCruce', toBanco)
      if (toContable.length) addFiles('contableCruce', toContable)
      setScanResult({
        ocr: toOCR.length,
        importador: toImportador.length,
        banco: toBanco.length,
        contable: toContable.length,
        sinClasificar,
      })
    } finally {
      setIsScanning(false)
    }
  }

  // ─── Render: App de escritorio (Electron) ────────────────────────────────────
  if (isElectron) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Paso 1: Seleccionar carpeta */}
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(0,229,255,0.15)', borderRadius: 14, padding: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(0,229,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#00e5ff', fontWeight: 900, fontSize: 14 }}>1</div>
            <div style={{ color: '#fff', fontWeight: 700, fontSize: 15 }}>Seleccionar Carpeta Raíz</div>
          </div>
          <div
            onClick={pickFolder}
            style={{ minHeight: 110, borderRadius: 12, border: '2px dashed rgba(0,229,255,0.25)', background: 'rgba(0,229,255,0.03)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', gap: 10, transition: 'all 0.2s', padding: 20 }}
            onMouseEnter={e => { (e.currentTarget as any).style.borderColor = 'rgba(0,229,255,0.5)' }}
            onMouseLeave={e => { (e.currentTarget as any).style.borderColor = 'rgba(0,229,255,0.25)' }}
          >
            {rootPath
              ? <><FolderOpen size={30} style={{ color: '#00e5ff' }} /><div style={{ color: '#00e5ff', fontWeight: 700, fontSize: 13 }}>{rootPath}</div><div style={{ color: '#6b7280', fontSize: 12 }}>Clic para cambiar</div></>
              : <><FolderOpen size={36} style={{ color: '#374151' }} /><div style={{ color: '#9ca3af', fontWeight: 600 }}>Seleccionar carpeta raíz del contador</div><div style={{ color: '#4b5563', fontSize: 12 }}>Puede contener facturas de múltiples empresas</div></>}
          </div>
        </div>

        {/* Paso 2: Ejecutar */}
        {rootPath && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: 14, padding: 24 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(245,158,11,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#f59e0b', fontWeight: 900, fontSize: 14 }}>2</div>
                <div style={{ color: '#fff', fontWeight: 700, fontSize: 15 }}>Ejecutar Organización Automática</div>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                {result && <button onClick={() => runOrganizer(true)} disabled={isRunning || result.archivos.every(f => !f.destinoPropuesto || f.error || f.duplicado || (f.requiereRevision && !approvedDocuments.has(f.fullPath)))} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.35)', borderRadius: 8, color: '#34d399', fontSize: 12, cursor: 'pointer' }}>Aprobar y reorganizar</button>}
                {result && <button onClick={() => { setResult(null); setProgress(null) }} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#9ca3af', fontSize: 12, cursor: 'pointer' }}><RefreshCw size={13} /> Reiniciar</button>}
                <button onClick={() => runOrganizer(false)} disabled={isRunning} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 20px', background: isRunning ? 'rgba(245,158,11,0.2)' : 'linear-gradient(90deg,#f59e0b,#ef4444)', border: 'none', borderRadius: 10, color: '#fff', fontWeight: 800, fontSize: 14, cursor: isRunning ? 'wait' : 'pointer' }}>
                  {isRunning ? <><Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> Procesando...</> : <><Zap size={16} /> Organizar Todo</>}
                </button>
              </div>
            </div>
            {progress && (
              <div style={{ background: 'rgba(0,0,0,0.3)', borderRadius: 10, padding: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                  <div style={{ width: 10, height: 10, borderRadius: 5, background: PHASE_COLOR[progress.fase] || '#fff', boxShadow: `0 0 8px ${PHASE_COLOR[progress.fase]}` }} />
                  <span style={{ color: '#fff', fontWeight: 700, fontSize: 13 }}>{PHASE_LABEL[progress.fase] || progress.fase}</span>
                </div>
                <div style={{ background: 'rgba(255,255,255,0.08)', borderRadius: 6, height: 8, overflow: 'hidden', marginBottom: 8 }}>
                  <motion.div animate={{ width: `${progress.total > 0 ? Math.round((progress.procesado / progress.total) * 100) : 0}%` }} transition={{ type: 'spring', stiffness: 120 }} style={{ height: '100%', background: PHASE_COLOR[progress.fase] || '#00e5ff', borderRadius: 6 }} />
                </div>
                {progress.actual && <div style={{ color: '#6b7280', fontSize: 11, fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{progress.actual}</div>}
              </div>
            )}
          </motion.div>
        )}

        {/* Resultados */}
        {result && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: 14, padding: 24 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
              <CheckCircle2 size={22} style={{ color: '#22c55e' }} />
              <div>
                <div style={{ color: '#22c55e', fontWeight: 800, fontSize: 15 }}>{result.archivosMovidos > 0 ? 'Reorganización ejecutada con aprobación' : 'Escaneo completado · sin modificar archivos'}</div>
                <div style={{ color: '#6b7280', fontSize: 12 }}>{result.totalArchivos} archivos · {result.empresasCatalog.size} empresas identificadas</div>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 10, marginBottom: 16 }}>
              {[
                { label: 'Archivos Movidos', value: result.archivosMovidos, color: '#22c55e' },
                { label: 'Empresas identificadas', value: result.empresasCatalog.size, color: '#00aaff' },
                { label: 'Asientos creados', value: result.asientosGenerados, color: '#8b5cf6' },
                { label: 'Sin clasificar', value: result.archivos.filter(f => f.classification === 'desconocido').length, color: '#f59e0b' },
                { label: 'Sin empresa', value: result.archivos.filter(f => !f.empresaRuc).length, color: '#f97316' },
              ].map(s => (
                <div key={s.label} style={{ background: `${s.color}0d`, border: `1px solid ${s.color}25`, borderRadius: 10, padding: '12px 16px', textAlign: 'center' }}>
                  <div style={{ fontSize: 22, fontWeight: 900, color: s.color }}>{s.value}</div>
                  <div style={{ fontSize: 11, color: '#6b7280', marginTop: 4 }}>{s.label}</div>
                </div>
              ))}
            </div>
            {[...Array.from(result.empresasCatalog.entries()).map(([ruc, company]) => ({ name: company.nombre, files: result.archivos.filter(f => f.empresaRuc === ruc) })), { name: 'Sin empresa asignada', files: result.archivos.filter(f => !f.empresaRuc) }].filter(company => company.files.length > 0).map(company => (
              <div key={company.name} style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(0,229,255,0.1)', borderRadius: 10, marginBottom: 8, overflow: 'hidden' }}>
                <button onClick={() => toggleCompany(company.name)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', background: 'none', border: 'none', cursor: 'pointer' }}>
                  <Building2 size={16} style={{ color: '#00aaff', flexShrink: 0 }} />
                  <div style={{ flex: 1, textAlign: 'left' }}>
                    <div style={{ color: '#fff', fontWeight: 700, fontSize: 13 }}>{company.name}</div>
                    <div style={{ color: '#6b7280', fontSize: 11 }}>{company.files.length} documentos</div>
                  </div>
                  {expandedCompanies.has(company.name) ? <ChevronDown size={14} style={{ color: '#4b5563' }} /> : <ChevronRight size={14} style={{ color: '#4b5563' }} />}
                </button>
                {expandedCompanies.has(company.name) && (
                  <div style={{ padding: '0 16px 12px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {company.files.slice(0, 20).map((f: ClassifiedFile, i: number) => (
                      <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 8px', background: 'rgba(255,255,255,0.02)', borderRadius: 6 }}>
                        <span style={{ fontSize: 14 }}>{CLASSIFICATION_ICON[f.classification] || '📦'}</span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ color: '#d1d5db', fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</div>
                          {f.propuestaCuentaEstado === 'propuesta' && <div style={{ color: '#a78bfa', fontSize: 10 }}>Cuenta sugerida: {f.propuestaCuentaCodigo} · {f.propuestaCuentaNombre} (pendiente de aprobación)</div>}
                          {f.propuestaCuentaEstado === 'cuenta_no_existente' && <div style={{ color: '#f59e0b', fontSize: 10 }}>Regla coincide, pero la cuenta no existe en el plan de esta empresa.</div>}
                          {f.confianzaExtraccion && <div style={{ color: '#a78bfa', fontSize: 10 }}>Confianza OCR — RUC: {Math.round(f.confianzaExtraccion.ruc * 100)}% · N.º: {Math.round(f.confianzaExtraccion.numero * 100)}% · Fecha: {Math.round(f.confianzaExtraccion.fecha * 100)}% · Total: {Math.round(f.confianzaExtraccion.total * 100)}%</div>}
                          {f.asientosCoincidentesPendientes?.length ? <div style={{ color: '#f59e0b', fontSize: 10 }}>Posible coincidencia en libro contable: {f.asientosCoincidentesPendientes.join(', ')}. Verificar proveedor y comprobante; no se marca como duplicado.</div> : null}
                          {f.requiereRevision && <button onClick={() => setApprovedDocuments(prev => { const next = new Set(prev); next.add(f.fullPath); return next })} disabled={approvedDocuments.has(f.fullPath)} style={{ marginTop: 4, padding: '4px 8px', borderRadius: 6, border: '1px solid rgba(167,139,250,.35)', background: approvedDocuments.has(f.fullPath) ? 'rgba(34,197,94,.12)' : 'rgba(167,139,250,.1)', color: approvedDocuments.has(f.fullPath) ? '#4ade80' : '#c4b5fd', fontSize: 10, cursor: approvedDocuments.has(f.fullPath) ? 'default' : 'pointer' }}>{approvedDocuments.has(f.fullPath) ? 'Revisión aprobada en esta sesión' : 'Confirmo revisión de datos extraídos'}</button>}
                          {f.destinoPropuesto && <div style={{ color: '#6b7280', fontSize: 10, overflowWrap: 'anywhere' }}>Destino propuesto: {f.destinoPropuesto}</div>}
                          {f.numeroComprobante && <div style={{ color: '#9ca3af', fontSize: 10 }}>Comprobante: {f.numeroComprobante}{f.fechaEmision ? ' · ' + f.fechaEmision : ''}{typeof f.importeTotal === 'number' ? ' · Total: ' + f.importeTotal.toFixed(2) : ''}</div>}
                          {f.duplicado && <div style={{ color: '#f59e0b', fontSize: 10 }}>Posible duplicado fiscal de: {f.duplicadoDe}. Revisión manual; no se elimina.</div>}
                        </div>
                        
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </motion.div>
        )}
      </div>
    )
  }

  // ─── Render: Navegador web (clasificador de carpetas) ─────────────────────────
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '12px 16px', background: 'rgba(0,170,255,0.06)', border: '1px solid rgba(0,170,255,0.2)', borderRadius: 10 }}>
        <Info size={16} style={{ color: '#00aaff', flexShrink: 0, marginTop: 1 }} />
        <p style={{ color: '#9ca3af', fontSize: 13, lineHeight: 1.5, margin: 0 }}>
          Selecciona una carpeta desde el explorador de archivos. El sistema clasificará por nombre y extensión y preparará los archivos para revisión antes de enviarlos a sus módulos correspondientes (OCR Facturas, Importador, Banco, Contable).
        </p>
      </div>
      <input type="file" ref={dirInputRef} onChange={handleDirectoryUpload} style={{ display: 'none' }} {...{ webkitdirectory: '', directory: '' } as any} />
      <div onClick={() => !isScanning && dirInputRef.current?.click()} style={{ height: 200, borderRadius: 16, border: '2px dashed rgba(0,170,255,0.3)', background: 'rgba(0,170,255,0.05)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: isScanning ? 'wait' : 'pointer', transition: 'all 0.2s', gap: 12 }}>
        {isScanning
          ? <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 2, ease: 'linear' }}><MonitorPlay size={48} style={{ color: '#00aaff' }} /></motion.div>
          : <div style={{ width: 72, height: 72, borderRadius: 36, background: 'rgba(0,170,255,0.1)', color: '#00aaff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><UploadCloud size={36} /></div>}
        <span style={{ color: '#fff', fontWeight: 800, fontSize: 14 }}>{isScanning ? 'Clasificando documentos...' : 'Seleccionar Carpeta'}</span>
        <span style={{ color: '#9ca3af', fontSize: 12 }}>{isScanning ? 'Clasificación preliminar por nombre y extensión...' : 'El sistema enrutará cada archivo al módulo correcto'}</span>
      </div>
      {scanResult && (
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 10 }}>
          {[
            { label: 'En cola OCR Facturas', value: scanResult.ocr, color: '#8b5cf6' },
            { label: 'A Importador', value: scanResult.importador, color: '#f59e0b' },
            { label: 'A Banco', value: scanResult.banco, color: '#22c55e' },
            { label: 'A Contable', value: scanResult.contable, color: '#00aaff' },
            { label: 'Sin clasificar', value: scanResult.sinClasificar, color: '#f59e0b' },
          ].map(s => (
            <div key={s.label} style={{ background: `${s.color}10`, border: `1px solid ${s.color}30`, borderRadius: 12, padding: 16, textAlign: 'center' }}>
              <div style={{ fontSize: 24, fontWeight: 900, color: s.color }}>{s.value}</div>
              <div style={{ fontSize: 12, color: '#6b7280', marginTop: 4, fontWeight: 600 }}>{s.label}</div>
            </div>
          ))}
          <div style={{ gridColumn: '1 / -1', padding: 14, background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.25)', borderRadius: 10 }}>
            <p style={{ color: '#22c55e', fontSize: 13, fontWeight: 700, margin: 0 }}><CheckCircle2 size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />Archivos separados en colas de procesamiento; OCR e importación aún requieren revisión y ejecución</p>
          </div>
        </motion.div>
      )}
    </div>
  )
}

// ─── Tab: Reglas y Configuración ───────────────────────────────────────────────
function TabReglas() {
  const { config } = useConfig()
  const { activeEmpresaId, empresas } = useEmpresas()
  const empresaActual = empresas.find(empresa => empresa.id === activeEmpresaId)
  const paisActual = config.pais || 'EC'
  const [stored, setStored] = useState<any>(undefined)
  useEffect(() => {
    let cancelled = false
    if (!activeEmpresaId) {
      setStored(null)
      return () => { cancelled = true }
    }
    setStored(undefined)
    getArchiveroEmpresaConfig(activeEmpresaId)
      .then(value => { if (!cancelled) setStored(value) })
      .catch(error => {
        console.error('[Archivero] No se pudo cargar la configuración SQLite:', error)
        if (!cancelled) setStored(null)
      })
    return () => { cancelled = true }
  }, [activeEmpresaId])
  const [tolerancias, setToleranacias] = useState<ToleranciaConfig>(() => ({
    ...DEFAULTS_TOLERANCIAS,
    ivaEsperadoPct: IVA_POR_PAIS[({ ecuador: 'EC', peru: 'PE', colombia: 'CO', mexico: 'MX' } as Record<string, string>)[paisActual] || 'EC'] || 15,
  }))
  const [reglas, setReglas] = useState<ReglaProveedor[]>([])
  useEffect(() => {
    if (stored === undefined) return
    const ivaPorDefecto = IVA_POR_PAIS[({ ecuador: 'EC', peru: 'PE', colombia: 'CO', mexico: 'MX' } as Record<string, string>)[paisActual] || 'EC'] || 15
    setToleranacias({ ...DEFAULTS_TOLERANCIAS, ivaEsperadoPct: ivaPorDefecto, ...(stored?.tolerancias || {}) })
    setReglas(Array.isArray(stored?.reglas) ? stored.reglas.filter((r: any) =>
      r && typeof r.id === 'string' && typeof r.patron === 'string' &&
      (r.tipoBusqueda === 'ruc' || r.tipoBusqueda === 'nombre') &&
      typeof r.cuentaId === 'string' && typeof r.cuentaNombre === 'string' &&
      typeof r.activa === 'boolean'
    ) as ReglaProveedor[] : [])
  }, [stored, paisActual])
  const [saved, setSaved] = useState(false)
  const [showNuevaRegla, setShowNuevaRegla] = useState(false)
  const [nuevaRegla, setNuevaRegla] = useState<Omit<ReglaProveedor, 'id'>>({ patron: '', tipoBusqueda: 'nombre', cuentaId: '5.1.03', cuentaNombre: 'Suministros de Oficina', activa: true })

  const guardar = async () => {
    if (!activeEmpresaId) {
      window.alert('Selecciona una empresa antes de guardar sus reglas contables.')
      return
    }
    try {
      await saveArchiveroEmpresaConfig({
        id: String(activeEmpresaId),
        empresaId: activeEmpresaId,
        tolerancias,
        reglas: reglas as unknown as Array<Record<string, unknown>>,
        updatedAt: new Date().toISOString(),
      })
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
    } catch (error) {
      console.error('[Archivero] No se pudo guardar la configuración de empresa:', error)
      window.alert('No se pudo guardar la configuración del Archivero para esta empresa.')
    }
  }
  const agregarRegla = () => {
    const patron = nuevaRegla.patron.trim()
    if (!patron) return
    try {
      new RegExp(patron, 'i')
    } catch {
      window.alert('El patrón debe ser una expresión regular válida.')
      return
    }
    const cuenta = PLAN_CUENTAS_BASICO.find(c => c.id === nuevaRegla.cuentaId)
    setReglas(prev => [...prev, { ...nuevaRegla, patron, id: `r-${Date.now()}`, cuentaNombre: cuenta?.nombre || nuevaRegla.cuentaNombre }])
    setNuevaRegla({ patron: '', tipoBusqueda: 'nombre', cuentaId: '5.1.03', cuentaNombre: '', activa: true })
    setShowNuevaRegla(false)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ color: '#9ca3af', fontSize: 12 }}>Reglas y tolerancias exclusivas de: <strong style={{ color: '#fff' }}>{empresaActual?.nombre || 'Selecciona una empresa'}</strong></div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 6 }}>
        <button onClick={guardar} style={{ display: 'flex', alignItems: 'center', gap: 6, background: saved ? '#22c55e' : 'linear-gradient(90deg,#00aaff,#0055ff)', border: 'none', borderRadius: 8, padding: '8px 18px', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
          {saved ? <><CheckCircle2 size={14} /> Guardado</> : <><Save size={14} /> Guardar Configuración</>}
        </button>
      </div>

      <SectionCard title="Parámetros Fiscales" subtitle={`País activo: ${paisActual} · IVA configurado: ${tolerancias.ivaEsperadoPct}%`} icon={<Percent size={16} />} color="#00aaff">
        <InputRow label="IVA por Defecto (%)" hint="Valor de referencia; no se aplica automáticamente a documentos ni asientos.">
          <NumInput value={tolerancias.ivaEsperadoPct} onChange={(v: any) => setToleranacias((t: any) => ({ ...t, ivaEsperadoPct: v }))} suffix="%" />
        </InputRow>
        <InputRow label="Moneda Base" hint="Se asume esta moneda si no se detecta otra.">
          <div style={{ color: '#fff', fontSize: 13, background: 'rgba(255,255,255,0.05)', padding: '6px 12px', borderRadius: 6 }}>{tolerancias.monedaBase}</div>
        </InputRow>
      </SectionCard>

      <SectionCard title="Tolerancias y Anomalías" subtitle="Controla qué se considera atípico" icon={<Sliders size={16} />} color="#f59e0b">
        <InputRow label="Umbral Atípico (%)" hint="Parámetro guardado; su evaluación automática está pendiente de integración.">
          <NumInput value={tolerancias.toleranciaOutlierPct} onChange={(v: any) => setToleranacias((t: any) => ({ ...t, toleranciaOutlierPct: v }))} suffix="%" />
        </InputRow>
        <InputRow label="Tolerancia de Fechas" hint="Parámetro guardado; aún no modifica la conciliación bancaria.">
          <NumInput value={tolerancias.diasToleranciaFecha} onChange={(v: any) => setToleranacias((t: any) => ({ ...t, diasToleranciaFecha: v }))} suffix="días" />
        </InputRow>
      </SectionCard>

      <SectionCard title="Reglas: Proveedor → Cuenta Contable" subtitle={`${reglas.filter(r => r.activa).length} reglas activas`} icon={<BookOpen size={16} />} color="#8b5cf6">
        <p style={{ color: '#9ca3af', fontSize: 11, lineHeight: 1.5, margin: '0 0 10px' }}>
          Estas reglas se guardan localmente. La aplicación automática al crear propuestas contables está pendiente de integración y no genera asientos por sí sola.
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {reglas.map(r => (
            <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', background: r.activa ? 'rgba(139,92,246,0.06)' : 'rgba(255,255,255,0.02)', border: `1px solid ${r.activa ? 'rgba(139,92,246,0.2)' : 'rgba(255,255,255,0.06)'}`, borderRadius: 8, opacity: r.activa ? 1 : 0.5 }}>
              <span style={{ fontSize: 10, fontWeight: 700, color: r.tipoBusqueda === 'ruc' ? '#00aaff' : '#8b5cf6', background: r.tipoBusqueda === 'ruc' ? 'rgba(0,170,255,0.1)' : 'rgba(139,92,246,0.1)', border: `1px solid ${r.tipoBusqueda === 'ruc' ? 'rgba(0,170,255,0.25)' : 'rgba(139,92,246,0.25)'}`, padding: '2px 7px', borderRadius: 4 }}>{r.tipoBusqueda}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: '#d1d5db', fontSize: 12, fontFamily: 'monospace' }}>{r.patron}</div>
                <div style={{ color: '#6b7280', fontSize: 11 }}>{r.cuentaId} · {r.cuentaNombre}</div>
              </div>
              <button onClick={() => setReglas(prev => prev.map(x => x.id === r.id ? { ...x, activa: !x.activa } : x))} title={r.activa ? 'Desactivar regla' : 'Activar regla'} style={{ background: r.activa ? 'rgba(34,197,94,0.08)' : 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 6, padding: '4px 7px', color: r.activa ? '#22c55e' : '#9ca3af', cursor: 'pointer', fontSize: 10, flexShrink: 0 }}>{r.activa ? 'Activa' : 'Inactiva'}</button>
              <button onClick={() => setReglas(prev => prev.filter(x => x.id !== r.id))} title="Eliminar regla" style={{ background: 'rgba(255,0,60,0.08)', border: '1px solid rgba(255,0,60,0.2)', borderRadius: 6, width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ff6680', cursor: 'pointer', flexShrink: 0 }}><Trash2 size={12} /></button>
            </div>
          ))}

          {showNuevaRegla && (
            <div style={{ padding: 14, background: 'rgba(139,92,246,0.06)', border: '1px solid rgba(139,92,246,0.2)', borderRadius: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <select value={nuevaRegla.tipoBusqueda} onChange={e => setNuevaRegla(prev => ({ ...prev, tipoBusqueda: e.target.value as 'ruc' | 'nombre' }))} style={{ background: '#1a1d2d', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '8px 12px', color: '#fff', fontSize: 13 }}>
                <option value="nombre">Buscar por nombre de proveedor</option>
                <option value="ruc">Buscar por RUC</option>
              </select>
              <input placeholder="Patrón (expresión regular)" value={nuevaRegla.patron} onChange={e => setNuevaRegla(prev => ({ ...prev, patron: e.target.value }))} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '8px 12px', color: '#fff', fontSize: 13, fontFamily: 'monospace' }} />
              <select value={nuevaRegla.cuentaId} onChange={e => setNuevaRegla(prev => ({ ...prev, cuentaId: e.target.value }))} style={{ background: '#1a1d2d', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '8px 12px', color: '#fff', fontSize: 13 }}>
                {PLAN_CUENTAS_BASICO.map(c => <option key={c.id} value={c.id}>{c.id} — {c.nombre}</option>)}
              </select>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={agregarRegla} style={{ flex: 1, padding: '8px', background: 'rgba(139,92,246,0.2)', border: '1px solid rgba(139,92,246,0.4)', borderRadius: 8, color: '#a78bfa', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Agregar Regla</button>
                <button onClick={() => setShowNuevaRegla(false)} style={{ padding: '8px 14px', background: 'transparent', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#6b7280', cursor: 'pointer' }}>Cancelar</button>
              </div>
            </div>
          )}

          {!showNuevaRegla && (
            <button onClick={() => setShowNuevaRegla(true)} style={{ width: '100%', padding: 12, background: 'rgba(255,255,255,0.03)', border: '1px dashed rgba(255,255,255,0.15)', borderRadius: 8, color: '#8b5cf6', fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <Plus size={14} /> Agregar Nueva Regla
            </button>
          )}
        </div>
      </SectionCard>
    </div>
  )
}

// ─── Componente Principal ──────────────────────────────────────────────────────
export default function Archivero() {
  const { activeEmpresaId } = useEmpresas()
  const [activeTab, setActiveTab] = useState<'organizador' | 'reglas'>('organizador')

  const tabs = [
    { id: 'organizador', label: '🗂️ Organizador de Archivos', color: '#00e5ff' },
    { id: 'reglas',      label: '⚙️ Reglas y Configuración', color: '#8b5cf6' },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, height: '100%' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <div style={{ width: 48, height: 48, borderRadius: 14, background: 'linear-gradient(135deg,rgba(0,229,255,0.15),rgba(139,92,246,0.15))', border: '1px solid rgba(0,229,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Archive size={24} style={{ color: '#00e5ff' }} />
        </div>
        <div>
          <h1 style={{ color: '#fff', fontWeight: 900, fontSize: 22, margin: 0 }}>Archivero</h1>
          <p style={{ color: '#6b7280', fontSize: 13, margin: '4px 0 0' }}>Organización automática de documentos · Centro de reglas contables — 100% algoritmos locales</p>
        </div>
      </div>

      {/* Tabs internos */}
      <div style={{ display: 'flex', gap: 6, borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 12 }}>
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            style={{ padding: '10px 20px', borderRadius: 10, border: 'none', background: activeTab === tab.id ? `${tab.color}18` : 'transparent', color: activeTab === tab.id ? tab.color : '#9ca3af', fontWeight: activeTab === tab.id ? 700 : 500, fontSize: 13, cursor: 'pointer', transition: 'all 0.2s', outline: 'none' }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Contenido */}
      <div style={{ flex: 1, overflowY: 'auto' }}>
        <AnimatePresence mode="wait">
          <motion.div key={activeTab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
            {activeTab === 'organizador' && <TabOrganizador />}
            {activeTab === 'reglas' && <TabReglas key={activeEmpresaId || 'sin-empresa'} />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}
