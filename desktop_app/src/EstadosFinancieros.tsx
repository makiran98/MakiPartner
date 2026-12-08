// @ts-nocheck
import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Download, AlertTriangle, CheckCircle2, ChevronRight, Plus,
  Trash2, X, BookOpen, BarChart3, Scale, Loader2, RefreshCw
} from 'lucide-react'
import { useT } from './context/i18nContext'
import { useEmpresas } from './context/EmpresasContext'
import { calcularBalanceComprobacion } from './services/balanceComprobacion'
import { asegurarPlanCuentas } from './services/planCuentasSeeder'

// ─── Tipos ────────────────────────────────────────────────────────────────────
type CategoriaEF =
  | 'activo_corriente' | 'activo_no_corriente'
  | 'pasivo_corriente' | 'pasivo_no_corriente'
  | 'patrimonio'
  | 'ingresos' | 'costos' | 'gastos'
  | 'sin_mapear'

interface CuentaMapeo {
  id: string
  nombre: string
  saldoActual: number
  saldoAnterior: number
  categoria: CategoriaEF
}

interface PeriodoConfig {
  etiqueta: string
  desde: string
  hasta: string
}

const CATEGORIA_LABEL_DEFAULT: Record<CategoriaEF, string> = {
  activo_corriente: 'Activo Corriente',
  activo_no_corriente: 'Activo No Corriente',
  pasivo_corriente: 'Pasivo Corriente',
  pasivo_no_corriente: 'Pasivo No Corriente',
  patrimonio: 'Patrimonio',
  ingresos: 'Ingresos',
  costos: 'Costo de Ventas',
  gastos: 'Gastos Operativos',
  sin_mapear: 'Sin Clasificar'
}

const CATEGORIA_COLOR: Record<CategoriaEF, string> = {
  activo_corriente: '#00aaff',
  activo_no_corriente: '#0055ff',
  pasivo_corriente: '#f97316',
  pasivo_no_corriente: '#ef4444',
  patrimonio: '#8b5cf6',
  ingresos: '#22c55e',
  costos: '#f59e0b',
  gastos: '#ff003c',
  sin_mapear: '#6b7280'
}

// ─── Datos de demo (fallback si la empresa es nueva sin asientos) ──────────────
const CUENTAS_DEMO: CuentaMapeo[] = [
  { id: '1.1.01.01', nombre: 'Caja General y Bancos', saldoActual: 0, saldoAnterior: 0, categoria: 'activo_corriente' },
  { id: '1.1.02.01', nombre: 'Cuentas por Cobrar Clientes', saldoActual: 0, saldoAnterior: 0, categoria: 'activo_corriente' },
  { id: '2.1.01.01', nombre: 'Cuentas por Pagar Proveedores', saldoActual: 0, saldoAnterior: 0, categoria: 'pasivo_corriente' },
  { id: '4.1.01.01', nombre: 'Ventas de Bienes y Servicios', saldoActual: 0, saldoAnterior: 0, categoria: 'ingresos' },
  { id: '5.1.01.01', nombre: 'Costo de Ventas', saldoActual: 0, saldoAnterior: 0, categoria: 'costos' },
  { id: '5.2.01.01', nombre: 'Gastos Administrativos y Operativos', saldoActual: 0, saldoAnterior: 0, categoria: 'gastos' },
]

// ─── Helpers ──────────────────────────────────────────────────────────────────
const fmt = (n: number, comp?: boolean) => {
  const abs = Math.abs(n)
  const str = `$${abs.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  return comp ? (n < 0 ? `(${str})` : str) : (n < 0 ? `-${str}` : str)
}

const suma = (cuentas: CuentaMapeo[], campo: 'saldoActual'|'saldoAnterior') =>
  cuentas.reduce((s, c) => s + c[campo], 0)

// ─── SubComponente: Sección del estado financiero ────────────────────────────
function SeccionEF({ titulo, cuentas, campo, color, mostrarComparativo, nivel = 0 }: {
  titulo: string, cuentas: CuentaMapeo[], campo: 'saldoActual'|'saldoAnterior',
  color: string, mostrarComparativo: boolean, nivel?: number
}) {
  const total = suma(cuentas, campo)
  const totalAnt = suma(cuentas, 'saldoAnterior')
  const [expandido, setExpandido] = useState(true)

  if (cuentas.length === 0) return null

  return (
    <div style={{ marginBottom: 4 }}>
      <button onClick={() => setExpandido(e => !e)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', background: `${color}0a`, border: `1px solid ${color}20`, borderRadius: 8, cursor: 'pointer', marginBottom: expandido ? 4 : 0 }}>
        <ChevronRight size={14} style={{ color, transform: expandido ? 'rotate(90deg)' : 'none', transition: 'transform 0.18s', flexShrink: 0 }} />
        <span style={{ color, fontWeight: 700, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.08em', flex: 1, textAlign: 'left' }}>{titulo}</span>
        <span style={{ color, fontWeight: 800, fontSize: 14 }}>{fmt(total)}</span>
        {mostrarComparativo && <span style={{ color: totalAnt===0?'#6b7280':total>totalAnt?'#22c55e':'#ff6680', fontSize: 11, marginLeft: 8, minWidth: 60, textAlign: 'right' }}>vs {fmt(totalAnt)}</span>}
      </button>
      <AnimatePresence>
        {expandido && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}>
            {cuentas.map(c => (
              <div key={c.id} style={{ display: 'flex', alignItems: 'center', padding: '7px 14px 7px 36px', borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                <span style={{ color: '#6b7280', fontSize: 11, fontFamily: 'monospace', minWidth: 60 }}>{c.id}</span>
                <span style={{ color: '#d1d5db', fontSize: 13, flex: 1 }}>{c.nombre}</span>
                <span style={{ color: c[campo] < 0 ? '#f97316' : '#e0e0e0', fontSize: 13, fontWeight: 600, minWidth: 100, textAlign: 'right' }}>{fmt(c[campo], true)}</span>
                {mostrarComparativo && <span style={{ color: '#6b7280', fontSize: 11, minWidth: 100, textAlign: 'right' }}>{fmt(c.saldoAnterior, true)}</span>}
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ─── Componente Principal ─────────────────────────────────────────────────────
export default function EstadosFinancieros() {
  const t = useT()
  const e = t.estadosFinancieros
  const { activeEmpresaId } = useEmpresas()
  const cats = (e as any)?.categorias || {}
  const CATEGORIA_LABEL: Record<CategoriaEF, string> = {
    activo_corriente: cats.activo_corriente || CATEGORIA_LABEL_DEFAULT.activo_corriente,
    activo_no_corriente: cats.activo_no_corriente || CATEGORIA_LABEL_DEFAULT.activo_no_corriente,
    pasivo_corriente: cats.pasivo_corriente || CATEGORIA_LABEL_DEFAULT.pasivo_corriente,
    pasivo_no_corriente: cats.pasivo_no_corriente || CATEGORIA_LABEL_DEFAULT.pasivo_no_corriente,
    patrimonio: cats.patrimonio || CATEGORIA_LABEL_DEFAULT.patrimonio,
    ingresos: cats.ingresos || CATEGORIA_LABEL_DEFAULT.ingresos,
    costos: cats.costos || CATEGORIA_LABEL_DEFAULT.costos,
    gastos: cats.gastos || CATEGORIA_LABEL_DEFAULT.gastos,
    sin_mapear: cats.sin_mapear || CATEGORIA_LABEL_DEFAULT.sin_mapear,
  }

  const [cuentas, setCuentas] = useState<CuentaMapeo[]>([])
  const [loading, setLoading] = useState(false)
  const [pestana, setPestana] = useState<'balance'|'resultados'>('balance')
  const [mostrarComparativo, setMostrarComparativo] = useState(true)
  const [showMapeo, setShowMapeo] = useState(false)
  const [exportando, setExportando] = useState(false)
  const [exportMsg, setExportMsg] = useState<string|null>(null)

  const hoy = new Date()
  const nombreMeses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']
  const [periodo] = useState<PeriodoConfig>({
    etiqueta: `${nombreMeses[hoy.getMonth()]} ${hoy.getFullYear()}`,
    desde: `${hoy.getFullYear()}-01-01`,
    hasta: `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).getDate()).padStart(2, '0')}`
  })

  const cargarCuentasDesdeDB = async () => {
    if (!activeEmpresaId) { setCuentas([]); return }
    setLoading(true)
    try {
      await asegurarPlanCuentas(activeEmpresaId)
      const res = await calcularBalanceComprobacion(activeEmpresaId, hoy.getFullYear(), hoy.getMonth() + 1)
      
      const mapeadas: CuentaMapeo[] = res.lineas
        .filter(l => l.movimientoDebe > 0 || l.movimientoHaber > 0 || l.saldoDeudorFinal > 0 || l.saldoAcreedor2 > 0)
        .map(l => {
          let cat: CategoriaEF = 'sin_mapear'
          const cod = l.codigo || ''
          if (cod.startsWith('1.1')) cat = 'activo_corriente'
          else if (cod.startsWith('1.2') || cod.startsWith('1')) cat = 'activo_no_corriente'
          else if (cod.startsWith('2.1')) cat = 'pasivo_corriente'
          else if (cod.startsWith('2.2') || cod.startsWith('2')) cat = 'pasivo_no_corriente'
          else if (cod.startsWith('3')) cat = 'patrimonio'
          else if (cod.startsWith('4')) cat = 'ingresos'
          else if (cod.startsWith('5.1') || l.tipo === 'costo') cat = 'costos'
          else if (cod.startsWith('5.2') || cod.startsWith('5') || l.tipo === 'gasto') cat = 'gastos'

          let saldo = 0
          if (['activo_corriente', 'activo_no_corriente', 'costos', 'gastos'].includes(cat)) {
            saldo = l.saldoDeudorFinal || (l.movimientoDebe - l.movimientoHaber)
          } else {
            saldo = l.saldoAcreedor2 || (l.movimientoHaber - l.movimientoDebe)
          }

          return {
            id: l.codigo,
            nombre: l.nombre,
            saldoActual: Math.abs(saldo),
            saldoAnterior: 0,
            categoria: cat
          }
        })

      // Nunca conservar ni mostrar datos de demostración como saldos reales.
      setCuentas(mapeadas)
    } catch (err) {
      setCuentas([])
      console.warn('Error cargando cuentas reales para Estados Financieros:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    cargarCuentasDesdeDB()
  }, [activeEmpresaId])

  useEffect(() => {
    const handleReload = () => cargarCuentasDesdeDB()
    window.addEventListener('maki_db_reload', handleReload)
    return () => window.removeEventListener('maki_db_reload', handleReload)
  }, [activeEmpresaId])

  const handleExport = async () => {
    if (exportando) return
    setExportando(true)
    setExportMsg(null)
    try {
      const maki = (window as any).makiElectron
      if (maki?.window?.printToPDF) {
        const result = await maki.window.printToPDF()
        if (result?.ok) {
          setExportMsg('✓ PDF guardado correctamente')
        } else if (result?.reason !== 'cancelado') {
          setExportMsg('Error al exportar: ' + (result?.reason || 'desconocido'))
        }
      } else {
        // Fallback para desarrollo (navegador)
        window.print()
      }
    } catch (err: any) {
      setExportMsg('Error: ' + err.message)
    } finally {
      setExportando(false)
      setTimeout(() => setExportMsg(null), 4000)
    }
  }

  // ── Agregados por categoría
  const porCat = (cat: CategoriaEF) => cuentas.filter(c => c.categoria === cat)

  // Balance General
  const totalActivoCorriente  = suma(porCat('activo_corriente'), 'saldoActual')
  const totalActivoNoCorriente = suma(porCat('activo_no_corriente'), 'saldoActual')
  const totalActivo = totalActivoCorriente + totalActivoNoCorriente

  const totalPasivoCorriente   = suma(porCat('pasivo_corriente'), 'saldoActual')
  const totalPasivoNoCorriente = suma(porCat('pasivo_no_corriente'), 'saldoActual')
  const totalPasivo = totalPasivoCorriente + totalPasivoNoCorriente

  const totalPatrimonio = suma(porCat('patrimonio'), 'saldoActual')
  const totalPasivoPatrimonio = totalPasivo + totalPatrimonio
  const diferenciaCuadre = Math.abs(totalActivo - totalPasivoPatrimonio)
  const cuadra = diferenciaCuadre < 0.02

  // Estado de Resultados
  const totalIngresos  = suma(porCat('ingresos'), 'saldoActual')
  const totalCostos    = suma(porCat('costos'), 'saldoActual')
  const utilidadBruta  = totalIngresos - totalCostos
  const totalGastos    = suma(porCat('gastos'), 'saldoActual')
  const utilidadNeta   = utilidadBruta - totalGastos

  // Anteriores para comparativo
  const totalIngresosAnt = suma(porCat('ingresos'), 'saldoAnterior')
  const totalCostosAnt   = suma(porCat('costos'), 'saldoAnterior')
  const totalGastosAnt   = suma(porCat('gastos'), 'saldoAnterior')
  const utilidadNetaAnt  = totalIngresosAnt - totalCostosAnt - totalGastosAnt

  const sinMapear = cuentas.filter(c => c.categoria === 'sin_mapear')

  const cambiarCategoria = (id: string, cat: CategoriaEF) => {
    setCuentas(prev => prev.map(c => c.id === id ? { ...c, categoria: cat } : c))
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, height: '100%' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <h1 style={{ color: '#fff', fontWeight: 900, fontSize: 20, margin: 0 }}>{e.titulo}</h1>
          <p style={{ color: '#6b7280', fontSize: 13, margin: '4px 0 0' }}>{e.generadoDesde} · {periodo.etiqueta} · {periodo.desde} → {periodo.hasta}</p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={cargarCuentasDesdeDB} disabled={loading} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '8px 14px', color: '#00e5ff', fontSize: 13, cursor: loading ? 'wait' : 'pointer' }}>
            {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} {loading ? 'Cargando...' : 'Actualizar'}
          </button>
          <button onClick={() => setMostrarComparativo(c => !c)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: mostrarComparativo ? 'rgba(0,170,255,0.12)' : 'rgba(255,255,255,0.05)', border: `1px solid ${mostrarComparativo ? 'rgba(0,170,255,0.4)' : 'rgba(255,255,255,0.1)'}`, borderRadius: 8, padding: '8px 14px', color: mostrarComparativo ? '#00aaff' : '#9ca3af', fontSize: 13, cursor: 'pointer' }}>
            <BarChart3 size={14} /> {e.comparativo}
          </button>
          <button onClick={() => setShowMapeo(true)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: sinMapear.length > 0 ? 'rgba(245,158,11,0.1)' : 'rgba(255,255,255,0.05)', border: `1px solid ${sinMapear.length > 0 ? 'rgba(245,158,11,0.4)' : 'rgba(255,255,255,0.1)'}`, borderRadius: 8, padding: '8px 14px', color: sinMapear.length > 0 ? '#f59e0b' : '#9ca3af', fontSize: 13, cursor: 'pointer' }}>
            <BookOpen size={14} /> {e.mapeo} {sinMapear.length > 0 && `(${sinMapear.length} ${e.sinClasif})`}
          </button>
          <button onClick={handleExport} disabled={exportando} style={{ display: 'flex', alignItems: 'center', gap: 8, background: exportando ? 'rgba(0,170,255,0.3)' : 'linear-gradient(90deg,#00aaff,#0055ff)', border: 'none', borderRadius: 8, padding: '8px 18px', color: '#fff', fontWeight: 700, fontSize: 13, cursor: exportando ? 'wait' : 'pointer', opacity: exportando ? 0.7 : 1 }}>
            <Download size={14} /> {exportando ? 'Generando...' : e.exportar}
          </button>
        </div>
      </div>

      {/* Mensaje de feedback exportación */}
      {exportMsg && (
        <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
          style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', background: exportMsg.startsWith('✓') ? 'rgba(34,197,94,0.08)' : 'rgba(255,0,60,0.08)', border: `1px solid ${exportMsg.startsWith('✓') ? 'rgba(34,197,94,0.3)' : 'rgba(255,0,60,0.3)'}`, borderRadius: 8 }}
        >
          <span style={{ color: exportMsg.startsWith('✓') ? '#22c55e' : '#ff003c', fontWeight: 600, fontSize: 13 }}>{exportMsg}</span>
        </motion.div>
      )}

      {/* Alerta si no cuadra */}
      {!cuadra && pestana === 'balance' && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
          style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 18px', background: 'rgba(255,0,60,0.08)', border: '1px solid rgba(255,0,60,0.3)', borderRadius: 10 }}
        >
          <AlertTriangle size={18} style={{ color: '#ff003c', flexShrink: 0 }} />
          <div>
            <span style={{ color: '#ff003c', fontWeight: 700, fontSize: 14 }}>{e.balanceNoCuadra}</span>
            <span style={{ color: '#9ca3af', fontSize: 13, marginLeft: 8 }}>{e.diferenciaDe} ${diferenciaCuadre.toFixed(2)} {e.revisaCuentas}</span>
          </div>
        </motion.div>
      )}

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 4, background: 'rgba(26,29,45,0.8)', padding: 4, borderRadius: 10, border: '1px solid rgba(255,255,255,0.06)', width: 'fit-content' }}>
        {([['balance',e.balanceGeneral,'⚖️'],['resultados',e.estadoResultados,'📊']] as const).map(([id, label, emoji]) => (
          <button key={id} onClick={() => setPestana(id)} style={{ padding: '8px 20px', borderRadius: 8, border: 'none', background: pestana === id ? 'rgba(0,170,255,0.15)' : 'transparent', color: pestana === id ? '#00aaff' : '#6b7280', fontWeight: pestana === id ? 700 : 500, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
            {emoji} {label}
          </button>
        ))}
      </div>

      {!loading && cuentas.length === 0 && (
        <div role="status" style={{ padding: '14px 18px', background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)', borderRadius: 10 }}>
          <div style={{ color: '#f59e0b', fontWeight: 700, fontSize: 13 }}>Sin movimientos contables para este período</div>
          <div style={{ color: '#9ca3af', fontSize: 12, marginTop: 4 }}>Este reporte no muestra saldos de demostración. Registra o importa asientos reales y actualiza el informe.</div>
        </div>
      )}

      {/* Contenido */}
      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {pestana === 'balance' ? (
          <>
            {/* Encabezado columnas */}
            {mostrarComparativo && (
              <div style={{ display: 'flex', padding: '0 14px 0 36px' }}>
                <div style={{ flex: 1 }} />
                <div style={{ color: '#9ca3af', fontSize: 11, fontWeight: 700, minWidth: 100, textAlign: 'right', textTransform: 'uppercase' }}>{periodo.etiqueta}</div>
                <div style={{ color: '#6b7280', fontSize: 11, fontWeight: 600, minWidth: 100, textAlign: 'right', textTransform: 'uppercase' }}>{e.periodoAnt}</div>
              </div>
            )}

            {/* ACTIVOS */}
            <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(0,170,255,0.1)', borderRadius: 12, overflow: 'hidden', padding: '14px 0' }}>
              <div style={{ padding: '0 14px 10px', display: 'flex', alignItems: 'center', gap: 8, borderBottom: '1px solid rgba(255,255,255,0.05)', marginBottom: 10 }}>
                <Scale size={16} style={{ color: '#00aaff' }} />
                <span style={{ color: '#fff', fontWeight: 800, fontSize: 14, textTransform: 'uppercase', letterSpacing: '0.1em' }}>{e.activos}</span>
                <span style={{ marginLeft: 'auto', color: '#00aaff', fontWeight: 800, fontSize: 16 }}>{fmt(totalActivo)}</span>
              </div>
              <SeccionEF titulo={e.activos} cuentas={porCat('activo_corriente')} campo="saldoActual" color="#00aaff" mostrarComparativo={mostrarComparativo} />
              <div style={{ display: 'flex', padding: '8px 14px', borderTop: '1px solid rgba(0,170,255,0.12)' }}>
                <span style={{ color: '#6b7280', fontSize: 11, flex: 1 }}>{e.totalActivoCorriente}</span>
                <span style={{ color: '#00aaff', fontWeight: 700 }}>{fmt(totalActivoCorriente)}</span>
              </div>
              <SeccionEF titulo={e.activos} cuentas={porCat('activo_no_corriente')} campo="saldoActual" color="#0055ff" mostrarComparativo={mostrarComparativo} />
              <div style={{ display: 'flex', padding: '8px 14px', borderTop: '1px solid rgba(0,85,255,0.12)' }}>
                <span style={{ color: '#6b7280', fontSize: 11, flex: 1 }}>{e.totalActivoNoCorriente}</span>
                <span style={{ color: '#0055ff', fontWeight: 700 }}>{fmt(totalActivoNoCorriente)}</span>
              </div>
            </div>

            {/* PASIVOS + PATRIMONIO */}
            <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(249,115,22,0.1)', borderRadius: 12, overflow: 'hidden', padding: '14px 0' }}>
              <div style={{ padding: '0 14px 10px', display: 'flex', alignItems: 'center', gap: 8, borderBottom: '1px solid rgba(255,255,255,0.05)', marginBottom: 10 }}>
                <Scale size={16} style={{ color: '#f97316' }} />
                <span style={{ color: '#fff', fontWeight: 800, fontSize: 14, textTransform: 'uppercase', letterSpacing: '0.1em' }}>{e.pasivosPatrimonio}</span>
                <span style={{ marginLeft: 'auto', color: cuadra ? '#22c55e' : '#ff003c', fontWeight: 800, fontSize: 16 }}>{fmt(totalPasivoPatrimonio)}</span>
              </div>
              <SeccionEF titulo={CATEGORIA_LABEL.pasivo_corriente} cuentas={porCat('pasivo_corriente')} campo="saldoActual" color="#f97316" mostrarComparativo={mostrarComparativo} />
              <SeccionEF titulo={CATEGORIA_LABEL.pasivo_no_corriente} cuentas={porCat('pasivo_no_corriente')} campo="saldoActual" color="#ef4444" mostrarComparativo={mostrarComparativo} />
              <div style={{ display: 'flex', padding: '8px 14px', borderTop: '1px solid rgba(249,115,22,0.12)' }}>
                <span style={{ color: '#6b7280', fontSize: 11, flex: 1 }}>{e.totalPasivos}</span>
                <span style={{ color: '#f97316', fontWeight: 700 }}>{fmt(totalPasivo)}</span>
              </div>
              <SeccionEF titulo={CATEGORIA_LABEL.patrimonio} cuentas={porCat('patrimonio')} campo="saldoActual" color="#8b5cf6" mostrarComparativo={mostrarComparativo} />
              <div style={{ display: 'flex', padding: '8px 14px', borderTop: '1px solid rgba(139,92,246,0.2)' }}>
                <span style={{ color: '#6b7280', fontSize: 11, flex: 1 }}>{e.totalPatrimonio}</span>
                <span style={{ color: '#8b5cf6', fontWeight: 700 }}>{fmt(totalPatrimonio)}</span>
              </div>
            </div>

            {/* Línea de cuadre */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 18px', background: cuadra ? 'rgba(34,197,94,0.06)' : 'rgba(255,0,60,0.06)', border: `1px solid ${cuadra ? 'rgba(34,197,94,0.25)' : 'rgba(255,0,60,0.25)'}`, borderRadius: 10 }}>
              {cuadra ? <CheckCircle2 size={18} style={{ color: '#22c55e' }} /> : <AlertTriangle size={18} style={{ color: '#ff003c' }} />}
              <span style={{ color: cuadra ? '#22c55e' : '#ff003c', fontWeight: 700 }}>
                {cuadra ? `${e.balanceCuadra} ${fmt(totalActivo)}` : `${e.diferencia} ${fmt(diferenciaCuadre)}`}
              </span>
            </div>
          </>
        ) : (
          // Estado de Resultados
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {mostrarComparativo && (
              <div style={{ display: 'flex', padding: '0 14px 0 36px' }}>
                <div style={{ flex: 1 }} />
                <div style={{ color: '#9ca3af', fontSize: 11, fontWeight: 700, minWidth: 120, textAlign: 'right', textTransform: 'uppercase' }}>{periodo.etiqueta}</div>
                <div style={{ color: '#6b7280', fontSize: 11, fontWeight: 600, minWidth: 120, textAlign: 'right', textTransform: 'uppercase' }}>{e.periodoAnt}</div>
              </div>
            )}

            <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(34,197,94,0.1)', borderRadius: 12, overflow: 'hidden', padding: '14px 0' }}>
              <SeccionEF titulo={CATEGORIA_LABEL.ingresos} cuentas={porCat('ingresos')} campo="saldoActual" color="#22c55e" mostrarComparativo={mostrarComparativo} />
              <div style={{ display: 'flex', padding: '8px 14px', borderTop: '1px solid rgba(34,197,94,0.15)', margin: '4px 0' }}>
                <span style={{ color: '#9ca3af', fontSize: 12, flex: 1, fontWeight: 700 }}>{e.totalIngresos}</span>
                <span style={{ color: '#22c55e', fontWeight: 800, fontSize: 15 }}>{fmt(totalIngresos)}</span>
                {mostrarComparativo && <span style={{ color: '#6b7280', fontSize: 12, minWidth: 120, textAlign: 'right' }}>{fmt(totalIngresosAnt)}</span>}
              </div>

              <SeccionEF titulo={CATEGORIA_LABEL.costos} cuentas={porCat('costos')} campo="saldoActual" color="#f59e0b" mostrarComparativo={mostrarComparativo} />

              {/* Utilidad Bruta */}
              <div style={{ display: 'flex', alignItems: 'center', padding: '10px 14px', background: 'rgba(34,197,94,0.05)', borderTop: '1px solid rgba(34,197,94,0.12)', borderBottom: '1px solid rgba(255,255,255,0.04)', margin: '4px 0' }}>
                <span style={{ color: '#fff', fontSize: 13, fontWeight: 800, flex: 1 }}>{e.utilidadBruta}</span>
                <span style={{ color: utilidadBruta >= 0 ? '#22c55e' : '#ff003c', fontWeight: 800, fontSize: 15 }}>{fmt(utilidadBruta)}</span>
                {mostrarComparativo && <span style={{ color: '#6b7280', fontSize: 12, minWidth: 120, textAlign: 'right' }}>{fmt(totalIngresosAnt - totalCostosAnt)}</span>}
              </div>

              <SeccionEF titulo={CATEGORIA_LABEL.gastos} cuentas={porCat('gastos')} campo="saldoActual" color="#ff003c" mostrarComparativo={mostrarComparativo} />
              <div style={{ display: 'flex', padding: '8px 14px', borderTop: '1px solid rgba(255,0,60,0.15)', margin: '4px 0' }}>
                <span style={{ color: '#9ca3af', fontSize: 12, flex: 1, fontWeight: 700 }}>{e.totalGastos}</span>
                <span style={{ color: '#ff003c', fontWeight: 800, fontSize: 15 }}>{fmt(totalGastos)}</span>
                {mostrarComparativo && <span style={{ color: '#6b7280', fontSize: 12, minWidth: 120, textAlign: 'right' }}>{fmt(totalGastosAnt)}</span>}
              </div>
            </div>

            {/* Utilidad Neta */}
            <div style={{ display: 'flex', alignItems: 'center', padding: '18px 20px', background: utilidadNeta >= 0 ? 'rgba(34,197,94,0.08)' : 'rgba(255,0,60,0.08)', border: `2px solid ${utilidadNeta >= 0 ? 'rgba(34,197,94,0.35)' : 'rgba(255,0,60,0.35)'}`, borderRadius: 12 }}>
              <div style={{ flex: 1 }}>
                <div style={{ color: '#9ca3af', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 4 }}>{e.utilidadNeta}</div>
                <div style={{ color: utilidadNeta >= 0 ? '#22c55e' : '#ff003c', fontWeight: 900, fontSize: 28 }}>{fmt(utilidadNeta)}</div>
              </div>
              {mostrarComparativo && (
                <div style={{ textAlign: 'right' }}>
                  <div style={{ color: '#6b7280', fontSize: 11, marginBottom: 4 }}>{e.periodoAnterior}</div>
                  <div style={{ color: '#9ca3af', fontWeight: 700, fontSize: 18 }}>{fmt(utilidadNetaAnt)}</div>
                  <div style={{ color: utilidadNeta > utilidadNetaAnt ? '#22c55e' : '#ff6680', fontSize: 11, marginTop: 2 }}>
                    {utilidadNeta > utilidadNetaAnt ? '▲' : '▼'} {Math.abs(((utilidadNeta - utilidadNetaAnt) / Math.abs(utilidadNetaAnt)) * 100).toFixed(1)}% {e.vsPeriodoAnt}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modal Mapeo de Plan de Cuentas */}
      <AnimatePresence>
        {showMapeo && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.78)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, backdropFilter: 'blur(8px)' }}>
            <motion.div initial={{ scale: 0.93, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.93, opacity: 0 }}
              style={{ background: 'linear-gradient(145deg,#0d1117,#161b22)', border: '1px solid rgba(0,170,255,0.2)', borderRadius: 20, width: 680, maxHeight: '85vh', display: 'flex', flexDirection: 'column', boxShadow: '0 32px 80px rgba(0,0,0,0.8)' }}
            >
              <div style={{ padding: '22px 28px 18px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center' }}>
                <div>
                  <h2 style={{ color: '#fff', fontWeight: 800, fontSize: 17, margin: 0 }}>{e.mapeoPlanCuentas}</h2>
                  <p style={{ color: '#6b7280', fontSize: 12, margin: '5px 0 0' }}>{e.asignaCuenta}</p>
                </div>
                <button onClick={() => setShowMapeo(false)} style={{ marginLeft: 'auto', background: 'rgba(255,255,255,0.06)', border: 'none', borderRadius: 8, width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9ca3af', cursor: 'pointer' }}><X size={16} /></button>
              </div>
              <div style={{ flex: 1, overflowY: 'auto', padding: '18px 28px' }}>
                {/* Sin mapear primero */}
                {sinMapear.length > 0 && (
                  <div style={{ marginBottom: 16 }}>
                    <div style={{ color: '#f59e0b', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>⚠ {e.sinClasificar} ({sinMapear.length})</div>
                    {sinMapear.map(c => (
                      <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: 'rgba(245,158,11,0.06)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: 8, marginBottom: 6 }}>
                        <span style={{ color: '#9ca3af', fontSize: 11, fontFamily: 'monospace', minWidth: 55 }}>{c.id}</span>
                        <span style={{ color: '#e0e0e0', fontSize: 13, flex: 1 }}>{c.nombre}</span>
                        <select value={c.categoria} onChange={e => cambiarCategoria(c.id, e.target.value as CategoriaEF)}
                          style={{ background: '#0d1117', border: '1px solid rgba(0,170,255,0.2)', borderRadius: 6, padding: '5px 8px', color: '#e0e0e0', fontSize: 12, cursor: 'pointer' }}
                        >
                          {(Object.keys(CATEGORIA_LABEL) as CategoriaEF[]).map(cat => <option key={cat} value={cat}>{CATEGORIA_LABEL[cat]}</option>)}
                        </select>
                      </div>
                    ))}
                  </div>
                )}
                {/* Resto de cuentas ya mapeadas */}
                {(Object.keys(CATEGORIA_LABEL) as CategoriaEF[]).filter(cat => cat !== 'sin_mapear').map(cat => {
                  const cuentasCat = cuentas.filter(c => c.categoria === cat)
                  if (cuentasCat.length === 0) return null
                  return (
                    <div key={cat} style={{ marginBottom: 12 }}>
                      <div style={{ color: CATEGORIA_COLOR[cat], fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>{CATEGORIA_LABEL[cat]} ({cuentasCat.length})</div>
                      {cuentasCat.map(c => (
                        <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 12px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 8, marginBottom: 4 }}>
                          <span style={{ color: '#6b7280', fontSize: 11, fontFamily: 'monospace', minWidth: 55 }}>{c.id}</span>
                          <span style={{ color: '#d1d5db', fontSize: 13, flex: 1 }}>{c.nombre}</span>
                          <select value={c.categoria} onChange={e => cambiarCategoria(c.id, e.target.value as CategoriaEF)}
                            style={{ background: '#0d1117', border: `1px solid ${CATEGORIA_COLOR[cat]}30`, borderRadius: 6, padding: '5px 8px', color: '#e0e0e0', fontSize: 12, cursor: 'pointer' }}
                          >
                            {(Object.keys(CATEGORIA_LABEL) as CategoriaEF[]).map(cat2 => <option key={cat2} value={cat2}>{CATEGORIA_LABEL[cat2]}</option>)}
                          </select>
                        </div>
                      ))}
                    </div>
                  )
                })}
              </div>
              <div style={{ padding: '14px 28px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                <button onClick={() => setShowMapeo(false)} style={{ width: '100%', padding: 12, borderRadius: 10, border: 'none', background: 'linear-gradient(90deg,#00aaff,#0055ff)', color: '#fff', fontWeight: 800, cursor: 'pointer' }}>{e.guardarCerrar}</button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}
