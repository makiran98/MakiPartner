import { useState, useRef, useEffect, useCallback } from 'react'
import { listarRrhhEmpresa, obtenerRrhhEmpresa, agregarRrhhEmpresa, guardarRrhhEmpresa, eliminarRrhhEmpresa } from './services/rrhhData'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Users, Calendar as CalendarIcon,
  FileText, Search,
  CheckCircle2, XCircle, ChevronRight, Check, X,
  Edit3, Trash2, UserCheck, UserX, Eye,
  Phone, Mail, MapPin, Briefcase, DollarSign, Upload,
  Calculator, Sparkles, Loader2, BookOpen, Download
} from 'lucide-react'
import { useAuth } from './context/AuthContext'
import { useNotif } from './context/NotifContext'
import { useConfig } from './context/ConfigContext'
import { useT } from './context/i18nContext'
import { useEmpresas } from './context/EmpresasContext'
import {
  calcularLiquidacionNominaMes,
  generarAsientoContableNomina,
  type ResumenNominaMes
} from './services/nominaAsientoGenerator'
import {
  descargarArchivoCash,
  prepararItemsNominaParaBanco,
  type BancoSoporteCash
} from './services/cashManagementGenerator'
import { calcularAportesIess } from './services/nominaEmployeeRules'
import { exigirEmpleadoDeEmpresa, filtrarRegistrosRrhhPorEmpresa } from './services/rrhhScope'
import { validarNovedadRrhh, validarSinSolapamientoNovedad, type NovedadRrhh } from './services/rrhhAttendance'
import { validarPerfilLaboralBasico } from './services/rrhhEmployeeProfile'
import { registrarAuditoriaRrhh } from './services/rrhhAudit'

// ─── Panel de Nómina Localizada ────────────────────────────────────────────────
function NominaLocalizada({ pais }: { pais: string }) {
  const [salario, setSalario] = useState('')
  const [fechaIngreso, setFechaIngreso] = useState('')
  const s = parseFloat(salario) || 0

  const calcEcuador = () => {
    const decimoTercero = s / 12
    const decimoCuarto = 482 / 12 // SBU oficial 2026
    const fecha = fechaIngreso ? new Date(`${fechaIngreso}T00:00:00`) : null
    const aniversario = fecha ? new Date(fecha) : null
    if (aniversario) aniversario.setFullYear(aniversario.getFullYear() + 1)
    const cumpleAnio = !!aniversario && !Number.isNaN(aniversario.getTime()) && aniversario <= new Date()
    const fondosReserva = cumpleAnio ? s * 0.0833 : 0
    const aportesIess = calcularAportesIess(s)
    const aporteTrabajador = aportesIess.personal
    const aportePatronal = aportesIess.patronal
    const neto = s - aporteTrabajador
    return { decimoTercero, decimoCuarto, fondosReserva, aporteTrabajador, aportePatronal, neto }
  }

  const calcColombia = () => {
    const primaMensual = s / 12
    const cesantiasMensual = s / 12
    const interesesCesantias = (s * 12) * 0.12 / 12
    const aporteEmpleado = s * 0.04  // salud
    const aporteEmpleadoPension = s * 0.04  // pensión
    const aportePatronal = s * 0.205  // salud + pensión + caja + SENA + ICBF + ARL
    const neto = s - aporteEmpleado - aporteEmpleadoPension
    return { primaMensual, cesantiasMensual, interesesCesantias, aporteEmpleado, aporteEmpleadoPension, aportePatronal, neto }
  }

  const calcPeru = () => {
    const ctsMensual = s / 12
    const gratificacionMensual = (s * 2) / 12
    const aporteAFP = s * 0.10 // AFP promedio
    const seguroEPS = s * 0.015
    const aportePatronal = s * 0.09 // EsSalud
    const neto = s - aporteAFP - seguroEPS
    return { ctsMensual, gratificacionMensual, aporteAFP, seguroEPS, aportePatronal, neto }
  }

  const calcMexico = () => {
    const aguinaldoDiario = s / 30 * 15 / 12
    const primaVacacionalDiario = s / 30 * 6 * 0.25 / 12
    const imssEmpleado = s * 0.0175
    const imssPatronal = s * 0.1795
    const infonavit = s * 0.05
    const neto = s - imssEmpleado
    return { aguinaldoDiario, primaVacacionalDiario, imssEmpleado, imssPatronal, infonavit, neto }
  }

  const fmt = (n: number) => n.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  const paisConfig: Record<string, { titulo: string; moneda: string; rows: { label: string; val: number; color: string }[]; neto: number }> = {
    ecuador: (() => { const c = calcEcuador(); return {
      titulo: '🇪🇨 Ecuador — IESS / SBU',
      moneda: 'USD',
      neto: c.neto,
      rows: [
        { label: 'Décimo Tercero (mensualizado)', val: c.decimoTercero, color: '#00aaff' },
        { label: 'Décimo Cuarto (mensualizado)', val: c.decimoCuarto, color: '#00aaff' },
        { label: 'Fondos de Reserva (8.33%, desde el segundo año)', val: c.fondosReserva, color: '#8b5cf6' },
        { label: 'Aporte IESS Empleado (9.45%)', val: c.aporteTrabajador, color: '#ef4444' },
        { label: 'Aporte Patronal IESS (11.15%)', val: c.aportePatronal, color: '#f59e0b' },
      ]
    }})(),
    colombia: (() => { const c = calcColombia(); return {
      titulo: '🇨🇴 Colombia — PILA / DIAN',
      moneda: 'COP',
      neto: c.neto,
      rows: [
        { label: 'Prima de Servicios (mensualizada)', val: c.primaMensual, color: '#00aaff' },
        { label: 'Cesantías (mensualizada)', val: c.cesantiasMensual, color: '#00aaff' },
        { label: 'Intereses sobre Cesantías', val: c.interesesCesantias, color: '#8b5cf6' },
        { label: 'Salud Empleado (4%)', val: c.aporteEmpleado, color: '#ef4444' },
        { label: 'Pensión Empleado (4%)', val: c.aporteEmpleadoPension, color: '#ef4444' },
        { label: 'Aportes Patronales (~20.5%)', val: c.aportePatronal, color: '#f59e0b' },
      ]
    }})(),
    peru: (() => { const c = calcPeru(); return {
      titulo: '🇵🇪 Perú — SUNAT / AFP',
      moneda: 'PEN',
      neto: c.neto,
      rows: [
        { label: 'CTS (mensualizado)', val: c.ctsMensual, color: '#00aaff' },
        { label: 'Gratificaciones (mensualizado)', val: c.gratificacionMensual, color: '#00aaff' },
        { label: 'AFP Empleado (~10%)', val: c.aporteAFP, color: '#ef4444' },
        { label: 'Seguro EPS (~1.5%)', val: c.seguroEPS, color: '#ef4444' },
        { label: 'EsSalud Patronal (9%)', val: c.aportePatronal, color: '#f59e0b' },
      ]
    }})(),
    mexico: (() => { const c = calcMexico(); return {
      titulo: '🇲🇽 México — IMSS / INFONAVIT',
      moneda: 'MXN',
      neto: c.neto,
      rows: [
        { label: 'Aguinaldo (mensualizado, 15 días)', val: c.aguinaldoDiario, color: '#00aaff' },
        { label: 'Prima Vacacional (mensualizada)', val: c.primaVacacionalDiario, color: '#00aaff' },
        { label: 'IMSS Empleado (~1.75%)', val: c.imssEmpleado, color: '#ef4444' },
        { label: 'IMSS Patronal (~17.95%)', val: c.imssPatronal, color: '#f59e0b' },
        { label: 'INFONAVIT Patronal (5%)', val: c.infonavit, color: '#f59e0b' },
      ]
    }})(),
    usa: {
      titulo: '🇺🇸 USA — IRS / FICA',
      moneda: 'USD',
      neto: s - s * 0.0765,
      rows: [
        { label: 'Social Security Employee (6.2%)', val: s * 0.062, color: '#ef4444' },
        { label: 'Medicare Employee (1.45%)', val: s * 0.0145, color: '#ef4444' },
        { label: 'FICA Employer Match (7.65%)', val: s * 0.0765, color: '#f59e0b' },
      ]
    }
  }

  const pc = paisConfig[pais] || paisConfig['ecuador']

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ background: 'rgba(0,170,255,0.05)', border: '1px solid rgba(0,170,255,0.15)', borderRadius: 12, padding: 20 }}>
        <div style={{ color: '#9ca3af', fontSize: 12, marginBottom: 8 }}>CALCULADORA DE BENEFICIOS SOCIALES</div>
        <h2 style={{ color: '#fff', fontWeight: 800, fontSize: 17, margin: '0 0 16px' }}>{pc.titulo}</h2>
        <div style={{ color: '#fbbf24', fontSize: 11, lineHeight: 1.5, marginBottom: 14 }}>Cálculo orientativo. No constituye liquidación laboral ni debe utilizarse para pagar o contabilizar. Los perfiles distintos de Ecuador son referencias aproximadas y no están validados como motor legal del módulo.</div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <div style={{ flex: 1 }}>
            <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 6 }}>SALARIO MENSUAL BRUTO ({pc.moneda})</label>
            <input
              type="number"
              value={salario}
              onChange={e => setSalario(e.target.value)}
              placeholder="Ej: 1200.00"
              style={{ width: '100%', boxSizing: 'border-box', background: '#111320', border: '1px solid rgba(0,170,255,0.25)', borderRadius: 8, padding: '12px 16px', color: '#fff', fontSize: 16, fontWeight: 700, outline: 'none' }}
            />
          </div>
        </div>
        {pais === 'ecuador' && (
          <div style={{ marginTop: 12 }}>
            <label style={{ display: 'block', color: '#9ca3af', fontSize: 11, marginBottom: 6 }}>
              Fecha de ingreso (para determinar si corresponde fondo de reserva)
            </label>
            <input type="date" value={fechaIngreso} onChange={e => setFechaIngreso(e.target.value)}
              style={{ width: '100%', boxSizing: 'border-box', background: '#111320', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, padding: '10px 12px', color: '#fff' }} />
          </div>
        )}
      </div>

      {s > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {pc.rows.map((row, i) => (
              <div key={i} style={{ background: 'rgba(26,29,45,0.8)', border: `1px solid ${row.color}20`, borderRadius: 10, padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: '#9ca3af', fontSize: 12 }}>{row.label}</span>
                <span style={{ color: row.color, fontWeight: 800, fontSize: 14, fontFamily: 'monospace' }}>{pc.moneda} {fmt(row.val)}</span>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 10, padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: '#9ca3af', fontSize: 12 }}>Salario Bruto</span>
              <span style={{ color: '#fff', fontWeight: 700, fontFamily: 'monospace' }}>{pc.moneda} {fmt(s)}</span>
            </div>
            <div style={{ background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: 10, padding: '20px 18px' }}>
              <div style={{ color: '#22c55e', fontSize: 11, fontWeight: 700, marginBottom: 6 }}>NETO A PAGAR (APROX.)</div>
              <div style={{ color: '#22c55e', fontWeight: 900, fontSize: 28, fontFamily: 'monospace' }}>{pc.moneda} {fmt(pc.neto)}</div>
            </div>
            <div style={{ background: 'rgba(139,92,246,0.08)', border: '1px solid rgba(139,92,246,0.2)', borderRadius: 10, padding: '14px 18px' }}>
              <div style={{ color: '#8b5cf6', fontSize: 11, fontWeight: 700, marginBottom: 4 }}>COSTO TOTAL EMPLEADOR</div>
              <div style={{ color: '#8b5cf6', fontWeight: 800, fontSize: 18, fontFamily: 'monospace' }}>{pc.moneda} {fmt(pc.rows.filter(r => r.color === '#f59e0b').reduce((sum, r) => sum + r.val, s))}</div>
              <div style={{ color: '#6b7280', fontSize: 11, marginTop: 4 }}>Salario + aportes patronales</div>
            </div>
            <div style={{ fontSize: 11, color: '#4b5563', lineHeight: 1.6, background: 'rgba(0,0,0,0.2)', borderRadius: 8, padding: '10px 14px' }}>
              ⚠️ Cálculo referencial. Consulte a un contador local para determinar los valores exactos según antigüedad, tipo de contrato y régimen tributario aplicable.
            </div>
          </div>
        </div>
      )}

      {s === 0 && (
        <div style={{ textAlign: 'center', padding: '40px 20px', color: '#4b5563' }}>
          <Calculator size={40} style={{ marginBottom: 12, opacity: 0.3 }} />
          <div style={{ fontSize: 14 }}>Ingresa el salario mensual bruto para ver el desglose de beneficios.</div>
        </div>
      )}
    </div>
  )
}

// ─── Panel de Contabilización Automática de Rol de Pagos (GAP G) ─────────────
function ContabilizadorNomina() {
  const { activeEmpresaId, empresas } = useEmpresas()
  const { currentUser } = useAuth()
  const [mes, setMes] = useState<number>(new Date().getMonth() + 1)
  const [anio, setAnio] = useState<number>(new Date().getFullYear())
  const [resumen, setResumen] = useState<ResumenNominaMes | null>(null)
  const [loading, setLoading] = useState(false)
  const [asentando, setAsentando] = useState(false)
  const [notif, setNotif] = useState<{ tipo: 'ok' | 'err'; mensaje: string } | null>(null)
  const [bancoCash, setBancoCash] = useState<BancoSoporteCash>('produbanco')
  const [cuentaDebitoEmpresa, setCuentaDebitoEmpresa] = useState('')
  const [descargandoCash, setDescargandoCash] = useState(false)

  const handleDescargarCash = async () => {
    if (currentUser?.role !== 'jefe') {
      setNotif({ tipo: 'err', mensaje: 'Solo la jefatura puede generar archivos bancarios de nómina.' })
      return
    }
    if (!activeEmpresaId) return
    if (!/^\d{1,11}$/.test(cuentaDebitoEmpresa.replace(/\D/g, ''))) {
      setNotif({ tipo: 'err', mensaje: 'Ingresa la cuenta bancaria de Produbanco de la empresa (máximo 11 dígitos).' })
      return
    }
    setDescargandoCash(true)
    try {
      const { items } = await prepararItemsNominaParaBanco(activeEmpresaId, mes, anio)
      if (items.length === 0) {
        setNotif({ tipo: 'err', mensaje: 'No hay colaboradores con saldo neto a liquidar en este período.' })
        return
      }
      const periodoStr = `${String(mes).padStart(2, '0')}_${anio}`
      descargarArchivoCash(bancoCash, items, cuentaDebitoEmpresa, true, periodoStr)
      await registrarAuditoriaRrhh({ actorId: currentUser?.id || currentUser?.email, actorName: currentUser?.nombre, action: 'exportar_archivo_bancario_nomina', empresaId: activeEmpresaId, recordId: `ROL-${anio}-${String(mes).padStart(2, '0')}` })
      setNotif({ tipo: 'ok', mensaje: `✅ Archivo Pagos Full TXT de Produbanco generado para ${items.length} colaboradores.` })
    } catch (e: any) {
      setNotif({ tipo: 'err', mensaje: `Error generando archivo bancario: ${e.message}` })
    } finally {
      setDescargandoCash(false)
    }
  }

  const empresaActual = empresas.find(e => String(e.id) === String(activeEmpresaId))

  const cargarNomina = async () => {
    if (!activeEmpresaId || currentUser?.role !== 'jefe') return
    setLoading(true)
    setNotif(null)
    try {
      const data = await calcularLiquidacionNominaMes(String(activeEmpresaId), mes, anio)
      setResumen(data)
    } catch (e: any) {
      setNotif({ tipo: 'err', mensaje: e.message || 'Error calculando nómina' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    cargarNomina()
  }, [activeEmpresaId, mes, anio])

  const handleAsentar = async () => {
    if (currentUser?.role !== 'jefe') {
      setNotif({ tipo: 'err', mensaje: 'Solo la jefatura puede generar borradores contables de nómina.' })
      return
    }
    if (!activeEmpresaId) return
    setAsentando(true)
    setNotif(null)
    try {
      const res = await generarAsientoContableNomina(String(activeEmpresaId), mes, anio, false)
      if (res.ok) {
        await registrarAuditoriaRrhh({ actorId: currentUser?.id || currentUser?.email, actorName: currentUser?.nombre, action: 'generar_borrador_contable_nomina', empresaId: activeEmpresaId, recordId: `ROL-${anio}-${String(mes).padStart(2, '0')}` })
        setNotif({ tipo: 'ok', mensaje: res.mensaje })
      } else {
        setNotif({ tipo: 'err', mensaje: res.mensaje })
      }
    } catch (e: any) {
      setNotif({ tipo: 'err', mensaje: e.message || 'Error al asentar la nómina' })
    } finally {
      setAsentando(false)
    }
  }

  if (currentUser?.role !== 'jefe') {
    return (
      <div style={{ padding: 24, border: '1px solid rgba(239,68,68,0.35)', borderRadius: 12, color: '#fca5a5' }}>
        Acceso restringido. La liquidación, los borradores contables y los archivos bancarios de nómina son funciones exclusivas de jefatura.
      </div>
    )
  }

  const fmt = (n: number) => n.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header con controles */}
      <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(0,170,255,0.2)', borderRadius: 14, padding: '20px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#00e5ff', fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
            <Sparkles size={14} /> Agente CPA · Asiento Contable Autónomo
          </div>
          <h2 style={{ color: '#fff', fontSize: 18, fontWeight: 800, margin: '6px 0 2px' }}>
            Liquidación y Rol de Pagos — {empresaActual?.nombre || 'Empresa Activa'}
          </h2>
          <div style={{ color: '#9ca3af', fontSize: 12 }}>
            Calcula una estimación y guarda un borrador. Requiere revisión de días trabajados, beneficios y fondos de reserva antes de asentarlo.
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {loading && <Loader2 size={16} className="animate-spin" style={{ color: '#00aaff' }} />}
          {/* Selector de Mes */}
          <select
            value={mes}
            onChange={e => setMes(Number(e.target.value))}
            style={{ background: '#111320', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '9px 12px', color: '#fff', fontSize: 13, outline: 'none', cursor: 'pointer' }}
          >
            {[
              'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
              'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
            ].map((m, i) => (
              <option key={i + 1} value={i + 1}>{m}</option>
            ))}
          </select>

          {/* Selector de Año */}
          <select
            value={anio}
            onChange={e => setAnio(Number(e.target.value))}
            style={{ background: '#111320', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '9px 12px', color: '#fff', fontSize: 13, outline: 'none', cursor: 'pointer' }}
          >
            {[2024, 2025, 2026, 2027].map(y => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>

          {/* Cuenta bancaria real de débito de la empresa */}
          <input
            value={cuentaDebitoEmpresa}
            onChange={e => setCuentaDebitoEmpresa(e.target.value.replace(/\D/g, '').slice(0, 11))}
            placeholder="Cuenta origen (máx. 11)"
            aria-label="Cuenta bancaria origen de la empresa"
            inputMode="numeric"
            style={{ width: 150, background: '#111320', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, padding: '9px 10px', color: '#fff', fontSize: 12 }}
          />

          {/* Selector de Banco Cash Management */}
          <div style={{ display: 'flex', alignItems: 'center', background: '#111320', border: '1px solid rgba(0,229,255,0.3)', borderRadius: 8, padding: '2px 8px' }}>
            <span style={{ fontSize: 11, color: '#00e5ff', fontWeight: 700, marginRight: 6 }}>BANCO:</span>
            <select
              value={bancoCash}
              onChange={e => setBancoCash(e.target.value as BancoSoporteCash)}
              style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: 12, fontWeight: 700, outline: 'none', cursor: 'pointer', padding: '6px 0' }}
            >
              <option value="pichincha" disabled style={{ background: '#1a1d2d' }}>Pichincha — plantilla pendiente</option>
              <option value="guayaquil" disabled style={{ background: '#1a1d2d' }}>Guayaquil — plantilla pendiente</option>
              <option value="produbanco" style={{ background: '#1a1d2d' }}>Produbanco (Pagos Full TXT · validar carga)</option>
            </select>
          </div>
          <div style={{ flexBasis: '100%', color: '#fbbf24', fontSize: 10, textAlign: 'right' }}>
            Estructura Produbanco Pagos Full basada en la guía pública; valida la carga en Banca Empresas antes de pagar y confirma los códigos bancarios vigentes con tu ejecutivo. Pichincha y Banco Guayaquil siguen bloqueados hasta integrar sus plantillas.
          </div>

          {/* Botón Descargar Cash Management */}
          <button
            onClick={handleDescargarCash}
            disabled={descargandoCash || !resumen || resumen.totalEmpleados === 0 || !/^\d{1,11}$/.test(cuentaDebitoEmpresa)}
            title="Genera un TXT basado en la guía pública de Pagos Full. La aceptación del banco debe probarse antes de usarlo para pagos reales."
            style={{
              background: 'rgba(0,229,255,0.12)',
              border: '1px solid rgba(0,229,255,0.4)',
              color: '#00e5ff',
              fontWeight: 700,
              fontSize: 12,
              padding: '9px 16px',
              borderRadius: 8,
              cursor: (descargandoCash || !resumen || resumen.totalEmpleados === 0) ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              transition: 'all 0.2s',
              opacity: (descargandoCash || !resumen || resumen.totalEmpleados === 0) ? 0.6 : 1
            }}
          >
            {descargandoCash ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            🏦 Descargar Pagos Full TXT
          </button>

          {/* Botón Asentar */}
          <button
            onClick={handleAsentar}
            disabled={asentando || !resumen || resumen.totalEmpleados === 0}
            style={{
              background: 'linear-gradient(90deg, #00aaff, #0055ff)',
              color: '#000',
              fontWeight: 800,
              fontSize: 13,
              padding: '10px 20px',
              borderRadius: 8,
              border: 'none',
              cursor: (asentando || !resumen || resumen.totalEmpleados === 0) ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              boxShadow: '0 4px 14px rgba(0,170,255,0.3)',
              opacity: (asentando || !resumen || resumen.totalEmpleados === 0) ? 0.6 : 1
            }}
          >
            {asentando ? <Loader2 size={16} className="animate-spin" /> : <BookOpen size={16} />}
            ⚡ Crear borrador contable
          </button>
        </div>
      </div>

      {/* Toast Notificación */}
      {notif && (
        <motion.div
          initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}
          style={{
            background: notif.tipo === 'ok' ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)',
            border: `1px solid ${notif.tipo === 'ok' ? '#22c55e' : '#ef4444'}`,
            borderRadius: 10,
            padding: '12px 18px',
            color: notif.tipo === 'ok' ? '#22c55e' : '#ef4444',
            fontWeight: 700,
            fontSize: 13,
            display: 'flex',
            alignItems: 'center',
            gap: 10
          }}
        >
          {notif.tipo === 'ok' ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
          {notif.mensaje}
        </motion.div>
      )}

      {/* Resumen KPI */}
      {resumen && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
          <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 18 }}>
            <div style={{ color: '#9ca3af', fontSize: 11, fontWeight: 700 }}>COLABORADORES ACTIVOS</div>
            <div style={{ color: '#fff', fontSize: 24, fontWeight: 900, marginTop: 4 }}>{resumen.totalEmpleados}</div>
            <div style={{ color: '#6b7280', fontSize: 11, marginTop: 2 }}>En nómina para este mes</div>
          </div>

          <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(0,170,255,0.2)', borderRadius: 12, padding: 18 }}>
            <div style={{ color: '#00aaff', fontSize: 11, fontWeight: 700 }}>SUELDOS BRUTOS</div>
            <div style={{ color: '#00aaff', fontSize: 24, fontWeight: 900, marginTop: 4, fontFamily: 'monospace' }}>${fmt(resumen.totalSalariosBrutos)}</div>
            <div style={{ color: '#6b7280', fontSize: 11, marginTop: 2 }}>Gasto operativo base (6.1.01)</div>
          </div>

          <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: 12, padding: 18 }}>
            <div style={{ color: '#f59e0b', fontSize: 11, fontWeight: 700 }}>IESS TOTAL POR PAGAR</div>
            <div style={{ color: '#f59e0b', fontSize: 24, fontWeight: 900, marginTop: 4, fontFamily: 'monospace' }}>${fmt(resumen.totalIessPorPagar)}</div>
            <div style={{ color: '#6b7280', fontSize: 11, marginTop: 2 }}>Patronal 12.15% + Personal 9.45%</div>
          </div>

          <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(139,92,246,0.2)', borderRadius: 12, padding: 18 }}>
            <div style={{ color: '#8b5cf6', fontSize: 11, fontWeight: 700 }}>PROVISIONES SOCIALES</div>
            <div style={{ color: '#8b5cf6', fontSize: 24, fontWeight: 900, marginTop: 4, fontFamily: 'monospace' }}>${fmt(resumen.totalDecimoTercero + resumen.totalDecimoCuarto + resumen.totalVacaciones)}</div>
            <div style={{ color: '#6b7280', fontSize: 11, marginTop: 2 }}>13ro + 14to + Vacaciones</div>
          </div>

          <div style={{ background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: 12, padding: 18 }}>
            <div style={{ color: '#22c55e', fontSize: 11, fontWeight: 700 }}>NETO LÍQUIDO A PAGAR</div>
            <div style={{ color: '#22c55e', fontSize: 24, fontWeight: 900, marginTop: 4, fontFamily: 'monospace' }}>${fmt(resumen.totalSueldoNeto)}</div>
            <div style={{ color: '#6b7280', fontSize: 11, marginTop: 2 }}>Pasivo a empleados (2.1.04)</div>
          </div>
        </div>
      )}

      {/* Detalle por Colaborador */}
      {resumen && resumen.detalles.length > 0 && (
        <div style={{ background: '#1a1d2d', border: '1px solid rgba(255,255,255,0.05)', borderRadius: 12, overflow: 'hidden' }}>
          <div style={{ padding: '14px 20px', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ color: '#fff', fontWeight: 700, fontSize: 13 }}>Desglose Individual de Nómina</span>
            <span style={{ color: '#9ca3af', fontSize: 12 }}>{resumen.nombreMes} {resumen.anio}</span>
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ background: 'rgba(0,0,0,0.2)', borderBottom: '1px solid rgba(255,255,255,0.05)', color: '#9ca3af', textAlign: 'left' }}>
                <th style={{ padding: '10px 16px' }}>COLABORADOR</th>
                <th style={{ padding: '10px 16px', textAlign: 'right' }}>SUELDO</th>
                <th style={{ padding: '10px 16px', textAlign: 'right' }}>IESS PERS. (9.45%)</th>
                <th style={{ padding: '10px 16px', textAlign: 'right' }}>IESS PATR. (12.15%)</th>
                <th style={{ padding: '10px 16px', textAlign: 'right' }}>13RO</th>
                <th style={{ padding: '10px 16px', textAlign: 'right' }}>14TO</th>
                <th style={{ padding: '10px 16px', textAlign: 'right' }}>VACACIONES</th>
                <th style={{ padding: '10px 16px', textAlign: 'right', color: '#22c55e' }}>NETO A COBRAR</th>
              </tr>
            </thead>
            <tbody>
              {resumen.detalles.map((d, i) => (
                <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.02)' }}>
                  <td style={{ padding: '12px 16px' }}>
                    <div style={{ color: '#fff', fontWeight: 600 }}>{d.nombre}</div>
                    <div style={{ color: '#6b7280', fontSize: 11 }}>{d.rol} · {d.departamento}</div>
                  </td>
                  <td style={{ padding: '12px 16px', textAlign: 'right', fontFamily: 'monospace', color: '#e0e0e0' }}>${fmt(d.salario)}</td>
                  <td style={{ padding: '12px 16px', textAlign: 'right', fontFamily: 'monospace', color: '#ef4444' }}>-${fmt(d.aportePersonalIess)}</td>
                  <td style={{ padding: '12px 16px', textAlign: 'right', fontFamily: 'monospace', color: '#f59e0b' }}>${fmt(d.aportePatronalIess)}</td>
                  <td style={{ padding: '12px 16px', textAlign: 'right', fontFamily: 'monospace', color: '#8b5cf6' }}>${fmt(d.decimoTercero)}</td>
                  <td style={{ padding: '12px 16px', textAlign: 'right', fontFamily: 'monospace', color: '#8b5cf6' }}>${fmt(d.decimoCuarto)}</td>
                  <td style={{ padding: '12px 16px', textAlign: 'right', fontFamily: 'monospace', color: '#8b5cf6' }}>${fmt(d.vacaciones)}</td>
                  <td style={{ padding: '12px 16px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#22c55e' }}>${fmt(d.sueldoNeto)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Vista Previa Partida Doble del Asiento */}
      {resumen && (
        <div style={{ background: '#111320', border: '1px solid rgba(0,229,255,0.2)', borderRadius: 12, padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#00e5ff', fontWeight: 700, fontSize: 13 }}>
              <BookOpen size={16} /> Estructura del Asiento en Libro Diario (NIIF / Partida Doble)
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: 6, padding: '4px 10px', color: '#22c55e', fontSize: 11, fontWeight: 700 }}>
              <CheckCircle2 size={13} /> Partida Doble Balanceada
            </div>
          </div>

          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', color: '#9ca3af', textAlign: 'left' }}>
                <th style={{ padding: '8px 12px' }}>CÓDIGO</th>
                <th style={{ padding: '8px 12px' }}>CUENTA CONTABLE</th>
                <th style={{ padding: '8px 12px', textAlign: 'right' }}>DEBE</th>
                <th style={{ padding: '8px 12px', textAlign: 'right' }}>HABER</th>
              </tr>
            </thead>
            <tbody>
              {/* DEBE */}
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                <td style={{ padding: '8px 12px', fontFamily: 'monospace', color: '#00aaff' }}>6.1.01</td>
                <td style={{ padding: '8px 12px', color: '#e0e0e0' }}>Sueldos Personal Administrativo</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', fontFamily: 'monospace', color: '#00aaff', fontWeight: 700 }}>${fmt(resumen.totalSalariosBrutos)}</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', color: '#6b7280' }}>—</td>
              </tr>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                <td style={{ padding: '8px 12px', fontFamily: 'monospace', color: '#00aaff' }}>6.1.02</td>
                <td style={{ padding: '8px 12px', color: '#e0e0e0' }}>Aporte Patronal IESS Administrativo (12.15%)</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', fontFamily: 'monospace', color: '#00aaff', fontWeight: 700 }}>${fmt(resumen.totalAportePatronal)}</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', color: '#6b7280' }}>—</td>
              </tr>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                <td style={{ padding: '8px 12px', fontFamily: 'monospace', color: '#00aaff' }}>6.1.03</td>
                <td style={{ padding: '8px 12px', color: '#e0e0e0' }}>Provisión Décimo Tercer Sueldo (1/12)</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', fontFamily: 'monospace', color: '#00aaff', fontWeight: 700 }}>${fmt(resumen.totalDecimoTercero)}</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', color: '#6b7280' }}>—</td>
              </tr>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                <td style={{ padding: '8px 12px', fontFamily: 'monospace', color: '#00aaff' }}>6.1.04</td>
                <td style={{ padding: '8px 12px', color: '#e0e0e0' }}>Provisión Décimo Cuarto Sueldo (1/12 SBU)</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', fontFamily: 'monospace', color: '#00aaff', fontWeight: 700 }}>${fmt(resumen.totalDecimoCuarto)}</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', color: '#6b7280' }}>—</td>
              </tr>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                <td style={{ padding: '8px 12px', fontFamily: 'monospace', color: '#00aaff' }}>6.1.05</td>
                <td style={{ padding: '8px 12px', color: '#e0e0e0' }}>Provisión Vacaciones (1/24)</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', fontFamily: 'monospace', color: '#00aaff', fontWeight: 700 }}>${fmt(resumen.totalVacaciones)}</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', color: '#6b7280' }}>—</td>
              </tr>

              {/* HABER */}
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                <td style={{ padding: '8px 12px', fontFamily: 'monospace', color: '#f59e0b' }}>2.1.05</td>
                <td style={{ padding: '8px 12px', color: '#e0e0e0', paddingLeft: 24 }}>↳ IESS por Pagar (Personal + Patronal)</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', color: '#6b7280' }}>—</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', fontFamily: 'monospace', color: '#f59e0b', fontWeight: 700 }}>${fmt(resumen.totalIessPorPagar)}</td>
              </tr>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                <td style={{ padding: '8px 12px', fontFamily: 'monospace', color: '#f59e0b' }}>2.1.06</td>
                <td style={{ padding: '8px 12px', color: '#e0e0e0', paddingLeft: 24 }}>↳ Décimo Tercer Sueldo por Pagar</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', color: '#6b7280' }}>—</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', fontFamily: 'monospace', color: '#f59e0b', fontWeight: 700 }}>${fmt(resumen.totalDecimoTercero)}</td>
              </tr>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                <td style={{ padding: '8px 12px', fontFamily: 'monospace', color: '#f59e0b' }}>2.1.07</td>
                <td style={{ padding: '8px 12px', color: '#e0e0e0', paddingLeft: 24 }}>↳ Décimo Cuarto Sueldo por Pagar</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', color: '#6b7280' }}>—</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', fontFamily: 'monospace', color: '#f59e0b', fontWeight: 700 }}>${fmt(resumen.totalDecimoCuarto)}</td>
              </tr>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                <td style={{ padding: '8px 12px', fontFamily: 'monospace', color: '#f59e0b' }}>2.1.08</td>
                <td style={{ padding: '8px 12px', color: '#e0e0e0', paddingLeft: 24 }}>↳ Vacaciones por Pagar</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', color: '#6b7280' }}>—</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', fontFamily: 'monospace', color: '#f59e0b', fontWeight: 700 }}>${fmt(resumen.totalVacaciones)}</td>
              </tr>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                <td style={{ padding: '8px 12px', fontFamily: 'monospace', color: '#22c55e' }}>2.1.04</td>
                <td style={{ padding: '8px 12px', color: '#e0e0e0', paddingLeft: 24 }}>↳ Sueldos y Beneficios Líquidos por Pagar</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', color: '#6b7280' }}>—</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', fontFamily: 'monospace', color: '#22c55e', fontWeight: 700 }}>${fmt(resumen.totalSueldoNeto)}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr style={{ borderTop: '2px solid rgba(255,255,255,0.15)', fontWeight: 900 }}>
                <td colSpan={2} style={{ padding: '12px', color: '#fff' }}>TOTALES CUADRADOS (PARTIDA DOBLE)</td>
                <td style={{ padding: '12px', textAlign: 'right', fontFamily: 'monospace', color: '#00aaff', fontSize: 14 }}>
                  ${fmt(resumen.totalCostoEmpresa)}
                </td>
                <td style={{ padding: '12px', textAlign: 'right', fontFamily: 'monospace', color: '#22c55e', fontSize: 14 }}>
                  ${fmt(resumen.totalCostoEmpresa)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {resumen && resumen.totalEmpleados === 0 && (
        <div style={{ textAlign: 'center', padding: '50px 20px', background: 'rgba(26,29,45,0.5)', borderRadius: 12, border: '1px dashed rgba(255,255,255,0.1)' }}>
          <Users size={40} style={{ color: '#6b7280', marginBottom: 12 }} />
          <div style={{ color: '#fff', fontWeight: 700, fontSize: 15 }}>No hay colaboradores activos con sueldo registrado</div>
          <div style={{ color: '#9ca3af', fontSize: 13, marginTop: 4 }}>Agrega empleados con salario en la pestaña 'Empleados' para generar el rol contable.</div>
        </div>
      )}
    </div>
  )
}

// ─── Types ─────────────────────────────────────────────────────────────────────
type RRHHTab = 'empleados' | 'vacaciones' | 'referencias' | 'asistencia' | 'nomina' | 'asientoNomina' | 'identidades'

interface Empleado {
  id: number; empresaId?: string; nombre: string; rol: string; departamento: string
  salario: string; estado: 'Activo' | 'Inactivo' | 'Postulante' | 'Entrevista' | 'Prueba'; avatar: string
  email?: string; telefono?: string; ciudad?: string
  identificacion?: string; codigoBanco?: string
  tipoCuentaBancaria?: 'AHO' | 'CTE'; numeroCuentaBancaria?: string
  contratoNombre?: string
  rrhhDocumentId?: string
  fechaIngreso?: string; fechaSalida?: string
  tipoContrato?: 'indefinido' | 'plazo_fijo' | 'ocasional' | 'jornada_parcial' | 'obra' | 'servicios' | 'otro'
  jornada?: 'completa' | 'parcial' | 'por_horas' | 'otra'
  horasSemanales?: number
  afiliacionIess?: 'afiliado' | 'pendiente' | 'no_aplica'
  regionLaboral?: 'sierra' | 'costa' | 'galapagos' | 'amazonia'
  decimoTerceroModalidad?: 'mensualizado' | 'acumulado'
  decimoCuartoModalidad?: 'mensualizado' | 'acumulado'
  fondoReservaModalidad?: 'mensualizado' | 'acumulado' | 'no_corresponde'
}

interface Vacacion {
  id: number; empresaId?: string; empleadoId?: number; empleado: string; fechas: string; dias: number; estado: string
}

interface Referencia {
  id: number; empresaId?: string; empleadoId?: number; empleado: string; doc: string; estado: string; fecha: string; archNombre?: string
}

// ─── Data ─────────────────────────────────────────────────────────────────────
// ─── Data inicial (movida a inicializarDB) ───────────────────────────────────



const ESTADO_COLORS: Record<string, { bg: string, text: string, avatarBg: string, avatarText: string }> = {
  Activo: { bg: 'rgba(34,197,94,0.1)', text: '#22c55e', avatarBg: 'rgba(0,170,255,0.12)', avatarText: '#00aaff' },
  Inactivo: { bg: 'rgba(239,68,68,0.1)', text: '#ef4444', avatarBg: 'rgba(255,255,255,0.06)', avatarText: '#6b7280' },
  Postulante: { bg: 'rgba(107,114,128,0.15)', text: '#9ca3af', avatarBg: 'rgba(255,255,255,0.06)', avatarText: '#9ca3af' },
  Entrevista: { bg: 'rgba(0,170,255,0.1)', text: '#00aaff', avatarBg: 'rgba(0,170,255,0.12)', avatarText: '#00aaff' },
  Prueba: { bg: 'rgba(245,158,11,0.1)', text: '#f59e0b', avatarBg: 'rgba(245,158,11,0.15)', avatarText: '#f59e0b' }
}



// ─── Helpers ──────────────────────────────────────────────────────────────────
const IS = { padding: '9px 12px', background: '#111320', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, color: '#fff', fontSize: 13, outline: 'none', width: '100%', boxSizing: 'border-box' as const }
const LS = { display: 'block' as const, color: '#9ca3af', fontSize: 11, marginBottom: 5 }

// ─── Dropdown Menu (acciones de fila) ─────────────────────────────────────────
function ActionMenu({ onView, onEdit, onToggle, onDelete, estado }: { onView: () => void; onEdit: () => void; onToggle: () => void; onDelete: () => void; estado: string }) {
  const t = useT()
  const r = t.rrhh
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h) }, [])
  const Item = ({ icon, label, color = '#e0e0e0', onClick }: any) => (
    <button onClick={() => { onClick(); setOpen(false) }} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 14px', width: '100%', background: 'transparent', border: 'none', color, fontSize: 13, cursor: 'pointer', textAlign: 'left' }}
      onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.05)'}
      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>{icon}{label}</button>
  )
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button onClick={() => setOpen(o => !o)} style={{ background: open ? 'rgba(255,255,255,0.08)' : 'transparent', border: `1px solid ${open ? 'rgba(255,255,255,0.15)' : 'transparent'}`, color: '#9ca3af', borderRadius: 6, padding: '5px 8px', cursor: 'pointer', fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }}>
        <span>··· {r.acciones}</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
            style={{ position: 'absolute', right: 0, top: '110%', background: '#1e2235', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, overflow: 'hidden', zIndex: 9999, minWidth: 180, boxShadow: '0 10px 30px rgba(0,0,0,0.5)' }}>
            <Item icon={<Eye size={14} />} label={r.verPerfil} onClick={onView} />
            <Item icon={<Edit3 size={14} />} label={t.common.editar} onClick={onEdit} />
            <Item icon={estado === 'Activo' ? <UserX size={14} /> : <UserCheck size={14} />} label={estado === 'Activo' ? r.desactivar : r.activar} color={estado === 'Activo' ? '#f59e0b' : '#22c55e'} onClick={onToggle} />
            <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', margin: '4px 0' }} />
            <Item icon={<Trash2 size={14} />} label={t.common.eliminar} color="#ff003c" onClick={onDelete} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ─── Modal Perfil Empleado ─────────────────────────────────────────────────────
function ModalPerfil({ emp, onClose, onEdit }: { emp: Empleado; onClose: () => void; onEdit: () => void }) {
  const t = useT()
  const r = t.rrhh
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(5px)' }}>
      <motion.div initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.96, opacity: 0 }}
        style={{ background: '#1a1d2d', border: '1px solid rgba(0,170,255,0.2)', borderRadius: 16, width: 480, overflow: 'hidden', boxShadow: '0 40px 80px rgba(0,0,0,0.6)' }}>
        {/* Banner */}
        <div style={{ height: 80, background: 'linear-gradient(135deg, rgba(0,170,255,0.15), rgba(0,85,255,0.25))', position: 'relative' }}>
          <button onClick={onClose} style={{ position: 'absolute', top: 12, right: 12, background: 'rgba(0,0,0,0.3)', border: 'none', color: '#fff', borderRadius: '50%', width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><X size={15} /></button>
        </div>
        <div style={{ padding: '0 28px 28px', marginTop: -32, position: 'relative' }}>
          <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'rgba(0,170,255,0.15)', border: '3px solid #1a1d2d', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 800, color: '#00aaff', marginBottom: 12 }}>{emp.avatar}</div>
          <h2 style={{ color: '#fff', fontSize: 20, fontWeight: 800, marginBottom: 4 }}>{emp.nombre}</h2>
          <p style={{ color: '#00aaff', fontSize: 13, marginBottom: 20 }}><span>{emp.rol}</span> · <span>{emp.departamento}</span></p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 20 }}>
            {[
              { icon: <Mail size={13} />, label: r.email, val: emp.email || '—' },
              { icon: <Phone size={13} />, label: r.telefono, val: emp.telefono || '—' },
              { icon: <MapPin size={13} />, label: r.ciudad, val: emp.ciudad || '—' },
              { icon: <DollarSign size={13} />, label: r.salario, val: emp.salario },
              { icon: <Briefcase size={13} />, label: r.contrato, val: emp.contratoNombre ? 'Nombre histórico; archivo no almacenado' : r.sinArchivo },
              { icon: <UserCheck size={13} />, label: r.estado, val: emp.estado },
            ].map((f, i) => (
              <div key={i}>
                <div style={{ color: '#6b7280', fontSize: 11, display: 'flex', alignItems: 'center', gap: 5, marginBottom: 3 }}>{f.icon} {f.label}</div>
                <div style={{ color: f.label === r.estado ? (ESTADO_COLORS[emp.estado]?.text || '#f59e0b') : '#e0e0e0', fontSize: 13, fontWeight: 500 }}><span>{f.val}</span></div>
              </div>
            ))}
          </div>
          <button onClick={onEdit} style={{ width: '100%', padding: '11px', background: 'linear-gradient(90deg, #00aaff, #0055ff)', color: '#000', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
            <Edit3 size={14} style={{ display: 'inline', marginRight: 6 }} />{r.editarEmpleado}
          </button>
        </div>
      </motion.div>
    </div>
  )
}

// ─── Modal Editar Empleado ─────────────────────────────────────────────────────
function ModalEditarEmpleado({ emp, empresas, onSave, onClose }: { emp: Empleado; empresas: Array<{ id?: string | number; nombre: string }>; onSave: (e: Empleado) => void; onClose: () => void }) {
  const t = useT()
  const r = t.rrhh
  const [form, setForm] = useState({ ...emp })
  const set = (k: keyof Empleado, v: any) => setForm(f => ({ ...f, [k]: v }))
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(5px)' }}>
      <motion.div initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.96, opacity: 0 }}
        style={{ background: '#1a1d2d', border: '1px solid rgba(0,170,255,0.2)', borderRadius: 14, width: 480, maxHeight: '88vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 30px 60px rgba(0,0,0,0.6)' }}>
        <div style={{ padding: '18px 24px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ color: '#fff', fontWeight: 700, fontSize: 15 }}>{t.common.editar} — {emp.nombre}</h3>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#9ca3af', cursor: 'pointer' }}><X size={18} /></button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div><label style={LS}>{r.nombre}</label><input style={IS} value={form.nombre} onChange={e => set('nombre', e.target.value)} /></div>
            <div><label style={LS}>{r.rol}</label><input style={IS} value={form.rol} onChange={e => set('rol', e.target.value)} /></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div><label style={LS}>{r.departamento}</label><input style={IS} value={form.departamento} onChange={e => set('departamento', e.target.value)} /></div>
            <div><label style={LS}>{r.salario}</label><input style={IS} value={form.salario} onChange={e => set('salario', e.target.value)} /></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div><label style={LS}>{r.email}</label><input style={IS} value={form.email || ''} onChange={e => set('email', e.target.value)} /></div>
            <div><label style={LS}>{r.telefono}</label><input style={IS} value={form.telefono || ''} onChange={e => set('telefono', e.target.value)} /></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div><label style={LS}>{r.ciudad}</label><input style={IS} value={form.ciudad || ''} onChange={e => set('ciudad', e.target.value)} /></div>
            <div>
              <label style={LS}>{r.estado}</label>
              <select style={{ ...IS, cursor: 'pointer' }} value={form.estado} onChange={e => set('estado', e.target.value as any)}>
                <option value="Activo">{r.activo}</option>
                <option value="Inactivo">{r.inactivo}</option>
                <option value="Postulante">{r.postulante}</option>
                <option value="Entrevista">{r.entrevista}</option>
                <option value="Prueba">{r.prueba}</option>
              </select>
            </div>
          </div>
          <div>
            <label style={LS}>Empresa asignada para nómina</label>
            <select style={{ ...IS, cursor: 'pointer' }} value={form.empresaId || ''} onChange={e => set('empresaId', e.target.value)}>
              <option value="">Sin empresa asignada — excluido de nómina</option>
              {empresas.map(empresa => <option key={empresa.id} value={String(empresa.id)}>{empresa.nombre}</option>)}
            </select>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div><label style={LS}>Cédula / RUC para pago</label><input style={IS} value={form.identificacion || ''} onChange={e => set('identificacion', e.target.value)} /></div>
            <div>
              <label style={LS}>Código de banco destino (Produbanco: 4 dígitos)</label>
              <input style={IS} value={form.codigoBanco || ''} onChange={e => set('codigoBanco', e.target.value.replace(/\D/g, '').slice(0, 4))} />
              <div style={{ color: '#fbbf24', fontSize: 10, marginTop: 4 }}>Códigos: 0036 Produbanco · 0034 Amazonas · 0010 Pichincha · 0017 Guayaquil. No usar 0034 para Produbanco.</div>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={LS}>Tipo de cuenta bancaria</label>
              <select style={{ ...IS, cursor: 'pointer' }} value={form.tipoCuentaBancaria || ''} onChange={e => set('tipoCuentaBancaria', e.target.value)}>
                <option value="">Selecciona tipo</option>
                <option value="AHO">Ahorros</option>
                <option value="CTE">Corriente</option>
              </select>
            </div>
            <div><label style={LS}>Número de cuenta bancaria</label><input style={IS} value={form.numeroCuentaBancaria || ''} onChange={e => set('numeroCuentaBancaria', e.target.value)} /></div>
          </div>
          <div>
            <label style={LS}>{r.contrato}</label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: 'rgba(0,170,255,0.04)', border: '1px dashed rgba(0,170,255,0.25)', borderRadius: 7, cursor: 'pointer', color: '#9ca3af', fontSize: 12 }}>
              <Upload size={15} style={{ color: '#00aaff' }} />
              <span>{form.contratoNombre || r.seleccionarArchivo}</span>
              <input type="file" accept=".pdf,.doc,.docx" style={{ display: 'none' }} disabled aria-label="Carga de contrato deshabilitada hasta integrar almacenamiento privado" />
            </label>
            <div style={{ color: '#f59e0b', fontSize: 10, marginTop: 5 }}>Carga deshabilitada: el almacenamiento privado y los permisos de descarga aún no están implementados.</div>
          </div>
          <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 14 }}>
            <div style={{ color: '#00aaff', fontSize: 12, fontWeight: 800, marginBottom: 10 }}>EXPEDIENTE LABORAL — ECUADOR</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div><label style={LS}>Fecha de ingreso</label><input type="date" style={IS} value={form.fechaIngreso || ''} onChange={e => set('fechaIngreso', e.target.value)} /></div>
              <div><label style={LS}>Fecha de salida</label><input type="date" style={IS} value={form.fechaSalida || ''} min={form.fechaIngreso || undefined} onChange={e => set('fechaSalida', e.target.value)} /></div>
              <div><label style={LS}>Tipo de contrato</label><select style={IS} value={form.tipoContrato || ''} onChange={e => set('tipoContrato', e.target.value)}><option value="">Pendiente de confirmar</option><option value="indefinido">Indefinido</option><option value="plazo_fijo">Plazo fijo</option><option value="ocasional">Ocasional</option><option value="jornada_parcial">Jornada parcial</option><option value="obra">Por obra</option><option value="servicios">Servicios</option><option value="otro">Otro</option></select></div>
              <div><label style={LS}>Jornada</label><select style={IS} value={form.jornada || ''} onChange={e => set('jornada', e.target.value)}><option value="">Pendiente de confirmar</option><option value="completa">Completa</option><option value="parcial">Parcial</option><option value="por_horas">Por horas</option><option value="otra">Otra</option></select></div>
              <div><label style={LS}>Horas semanales</label><input type="number" min="1" max="168" style={IS} value={form.horasSemanales ?? ''} onChange={e => set('horasSemanales', e.target.value === '' ? undefined : Number(e.target.value))} /></div>
              <div><label style={LS}>Afiliación IESS</label><select style={IS} value={form.afiliacionIess || ''} onChange={e => set('afiliacionIess', e.target.value)}><option value="">Pendiente</option><option value="afiliado">Afiliado</option><option value="pendiente">En trámite</option><option value="no_aplica">No aplica (confirmar)</option></select></div>
              <div><label style={LS}>Región laboral</label><select style={IS} value={form.regionLaboral || ''} onChange={e => set('regionLaboral', e.target.value)}><option value="">Pendiente</option><option value="sierra">Sierra</option><option value="costa">Costa</option><option value="amazonia">Amazonía</option><option value="galapagos">Galápagos</option></select></div>
              <div><label style={LS}>Décimo tercero</label><select style={IS} value={form.decimoTerceroModalidad || ''} onChange={e => set('decimoTerceroModalidad', e.target.value)}><option value="">Pendiente</option><option value="mensualizado">Mensualizado</option><option value="acumulado">Acumulado</option></select></div>
              <div><label style={LS}>Décimo cuarto</label><select style={IS} value={form.decimoCuartoModalidad || ''} onChange={e => set('decimoCuartoModalidad', e.target.value)}><option value="">Pendiente</option><option value="mensualizado">Mensualizado</option><option value="acumulado">Acumulado</option></select></div>
              <div><label style={LS}>Fondo de reserva</label><select style={IS} value={form.fondoReservaModalidad || ''} onChange={e => set('fondoReservaModalidad', e.target.value)}><option value="">Pendiente</option><option value="mensualizado">Mensualizado</option><option value="acumulado">Acumulado</option><option value="no_corresponde">No corresponde (validar)</option></select></div>
            </div>
            <div style={{ color: '#fbbf24', fontSize: 10, marginTop: 8 }}>Los campos vacíos permanecen pendientes; no se infieren datos de empleados históricos.</div>
          </div>
          <button onClick={() => onSave(form)} style={{ width: '100%', padding: '12px', background: 'linear-gradient(90deg, #00aaff, #0055ff)', color: '#000', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', marginTop: 4 }}>
            <Check size={15} style={{ display: 'inline', marginRight: 6 }} />{r.guardar}
          </button>
        </div>
      </motion.div>
    </div>
  )
}

// ─── Modal Nuevo Registro ──────────────────────────────────────────────────────
function ModalNuevo({ tab, empleadosNombres, empresas, empresaInicialId, onSave, onClose }: { tab: RRHHTab; empleadosNombres: Array<{ id: number; nombre: string; departamento?: string }>; empresas: Array<{ id?: string | number; nombre: string }>; empresaInicialId: string; onSave: (data: any) => void; onClose: () => void }) {
  const t = useT()
  const r = t.rrhh
  const [form, setForm] = useState<any>({ estado: 'Faltante', fase: 'postulantes', estado_emp: 'Activo', empresaId: empresaInicialId })
  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }))
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(5px)' }}>
      <motion.div initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.96, opacity: 0 }}
        style={{ background: '#1a1d2d', border: '1px solid rgba(0,170,255,0.2)', borderRadius: 14, width: 460, maxHeight: '88vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 30px 60px rgba(0,0,0,0.6)' }}>
        <div style={{ padding: '18px 24px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ color: '#fff', fontWeight: 700, fontSize: 15 }}>
            <span>+ {r.nuevo} {tab === 'empleados' ? r.tabEmpleados : tab === 'vacaciones' ? r.tabVacaciones : tab === 'referencias' ? r.tabReferencias : 'Asistencia y novedades'}</span>
          </h3>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#9ca3af', cursor: 'pointer' }}><X size={18} /></button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {tab === 'empleados' && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div><label style={LS}>{r.nombre} *</label><input style={IS} placeholder="Juan Pérez" onChange={e => set('nombre', e.target.value)} /></div>
                <div><label style={LS}>{r.departamento}</label><input style={IS} placeholder="Contabilidad" onChange={e => set('departamento', e.target.value)} /></div>
              </div>
              <div>
                <label style={LS}>Empresa asignada para nómina</label>
                <select style={{ ...IS, cursor: 'pointer' }} value={form.empresaId || ''} onChange={e => set('empresaId', e.target.value)}>
                  <option value="">Sin empresa asignada — excluido de nómina</option>
                  {empresas.map(empresa => <option key={empresa.id} value={String(empresa.id)}>{empresa.nombre}</option>)}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div><label style={LS}>Cédula / RUC para pago</label><input style={IS} onChange={e => set('identificacion', e.target.value)} /></div>
                <div>
                  <label style={LS}>Código de banco destino (Produbanco: 4 dígitos)</label>
                  <input style={IS} onChange={e => set('codigoBanco', e.target.value.replace(/\D/g, '').slice(0, 4))} />
                  <div style={{ color: '#fbbf24', fontSize: 10, marginTop: 4 }}>Códigos: 0036 Produbanco · 0034 Amazonas · 0010 Pichincha · 0017 Guayaquil. No usar 0034 para Produbanco.</div>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={LS}>Tipo de cuenta bancaria</label>
                  <select style={{ ...IS, cursor: 'pointer' }} onChange={e => set('tipoCuentaBancaria', e.target.value)}>
                    <option value="">Selecciona tipo</option>
                    <option value="AHO">Ahorros</option>
                    <option value="CTE">Corriente</option>
                  </select>
                </div>
                <div><label style={LS}>Número de cuenta bancaria</label><input style={IS} onChange={e => set('numeroCuentaBancaria', e.target.value)} /></div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div><label style={LS}>{r.salario}</label><input style={IS} placeholder="$800" onChange={e => set('salario', e.target.value)} /></div>
                <div><label style={LS}>{r.email}</label><input style={IS} type="email" onChange={e => set('email', e.target.value)} /></div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div><label style={LS}>{r.telefono}</label><input style={IS} onChange={e => set('telefono', e.target.value)} /></div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={LS}>{r.estadoInicial}</label>
                  <select style={{ ...IS, cursor: 'pointer' }} onChange={e => set('estado', e.target.value)}>
                    <option value="Activo">{r.activo}</option>
                    <option value="Inactivo">{r.inactivo}</option>
                    <option value="Postulante">{r.postulante}</option>
                    <option value="Entrevista">{r.entrevista}</option>
                    <option value="Prueba">{r.prueba}</option>
                  </select>
                </div>
                <div>
                  <label style={LS}>{r.contrato}</label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: 'rgba(0,170,255,0.04)', border: '1px dashed rgba(0,170,255,0.25)', borderRadius: 7, cursor: 'pointer', color: '#9ca3af', fontSize: 12 }}>
                    <Upload size={15} style={{ color: '#00aaff' }} /><span>{form.contratoNombre ? form.contratoNombre.substring(0,10)+'...' : r.seleccionarArchivo}</span>
                    <input type="file" accept=".pdf,.doc,.docx" style={{ display: 'none' }} onChange={e => { const file = e.target.files?.[0]; if (file) { set('contratoNombre', file.name); set('contratoFile', file) } }} />
                  </label>
                  <div style={{ color: '#f59e0b', fontSize: 10, marginTop: 5 }}>Carga deshabilitada por seguridad: no se guardan adjuntos laborales hasta integrar almacenamiento privado y permisos.</div>
                </div>
              </div>
              <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 14 }}>
                <div style={{ color: '#00aaff', fontSize: 12, fontWeight: 800, marginBottom: 10 }}>EXPEDIENTE LABORAL — ECUADOR</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div><label style={LS}>Fecha de ingreso</label><input type="date" style={IS} onChange={e => set('fechaIngreso', e.target.value)} /></div>
                  <div><label style={LS}>Fecha de salida</label><input type="date" style={IS} onChange={e => set('fechaSalida', e.target.value)} /></div>
                  <div><label style={LS}>Tipo de contrato</label><select style={IS} onChange={e => set('tipoContrato', e.target.value)}><option value="">Pendiente de confirmar</option><option value="indefinido">Indefinido</option><option value="plazo_fijo">Plazo fijo</option><option value="ocasional">Ocasional</option><option value="jornada_parcial">Jornada parcial</option><option value="obra">Por obra</option><option value="servicios">Servicios</option><option value="otro">Otro</option></select></div>
                  <div><label style={LS}>Jornada</label><select style={IS} onChange={e => set('jornada', e.target.value)}><option value="">Pendiente de confirmar</option><option value="completa">Completa</option><option value="parcial">Parcial</option><option value="por_horas">Por horas</option><option value="otra">Otra</option></select></div>
                  <div><label style={LS}>Horas semanales</label><input type="number" min="1" max="168" style={IS} onChange={e => set('horasSemanales', e.target.value === '' ? undefined : Number(e.target.value))} /></div>
                  <div><label style={LS}>Afiliación IESS</label><select style={IS} onChange={e => set('afiliacionIess', e.target.value)}><option value="">Pendiente</option><option value="afiliado">Afiliado</option><option value="pendiente">En trámite</option><option value="no_aplica">No aplica (confirmar)</option></select></div>
                  <div><label style={LS}>Región laboral</label><select style={IS} onChange={e => set('regionLaboral', e.target.value)}><option value="">Pendiente</option><option value="sierra">Sierra</option><option value="costa">Costa</option><option value="amazonia">Amazonía</option><option value="galapagos">Galápagos</option></select></div>
                  <div><label style={LS}>Décimo tercero</label><select style={IS} onChange={e => set('decimoTerceroModalidad', e.target.value)}><option value="">Pendiente</option><option value="mensualizado">Mensualizado</option><option value="acumulado">Acumulado</option></select></div>
                  <div><label style={LS}>Décimo cuarto</label><select style={IS} onChange={e => set('decimoCuartoModalidad', e.target.value)}><option value="">Pendiente</option><option value="mensualizado">Mensualizado</option><option value="acumulado">Acumulado</option></select></div>
                  <div><label style={LS}>Fondo de reserva</label><select style={IS} onChange={e => set('fondoReservaModalidad', e.target.value)}><option value="">Pendiente</option><option value="mensualizado">Mensualizado</option><option value="acumulado">Acumulado</option><option value="no_corresponde">No corresponde (validar)</option></select></div>
                </div>
              </div>
              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: 8, cursor: 'pointer', color: '#fff', fontSize: 13, marginTop: 4 }}>
                  <input type="checkbox" checked={form.crearAcceso || false} onChange={e => set('crearAcceso', e.target.checked)} style={{ cursor: 'pointer' }} />
                  <span>{r.acceso}</span>
                </label>
              </div>

              {form.crearAcceso && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, padding: 14, background: 'rgba(0,170,255,0.05)', border: '1px dashed rgba(0,170,255,0.2)', borderRadius: 8 }}>
                  <div>
                    <label style={{ ...LS, color: '#00aaff' }}>{r.pin}</label>
                    <input style={{ ...IS, background: 'rgba(0,0,0,0.4)', letterSpacing: 2 }} type="password" maxLength={6} placeholder="Ej. 1234" value={form.pinAcceso || ''} onChange={e => set('pinAcceso', e.target.value)} />
                  </div>
                </div>
              )}
            </>
          )}

          {tab === 'vacaciones' && (
            <>
              <div>
                <label style={LS}>{r.empleado} *</label>
                <select style={{ ...IS, cursor: 'pointer' }} onChange={e => { const emp = empleadosNombres.find(item => String(item.id) === e.target.value); set('empleadoId', emp?.id); set('empleado', emp?.nombre || '') }}>
                  <option value="">— Seleccionar —</option>
                  {empleadosNombres.map(emp => <option key={emp.id} value={String(emp.id)}>{emp.nombre}{emp.departamento ? ` — ${emp.departamento}` : ''}</option>)}
                </select>
              </div>
              <div><label style={LS}>{r.rangofechas}</label><input style={IS} placeholder="Ej. 15 Sep - 25 Sep 2026" onChange={e => set('fechas', e.target.value)} /></div>
              <div><label style={LS}>{r.totalDias}</label><input type="number" style={IS} min={1} defaultValue={1} onChange={e => set('dias', parseInt(e.target.value) || 1)} /></div>
            </>
          )}

          {tab === 'asistencia' && (
            <>
              <div><label style={LS}>Empleado *</label><select style={IS} value={form.empleadoId || ''} onChange={e => set('empleadoId', Number(e.target.value) || '')}><option value="">Selecciona empleado</option>{empleadosNombres.map(emp => <option key={emp.id} value={emp.id}>{emp.nombre} — {emp.departamento || 'Sin departamento'}</option>)}</select></div>
              <div><label style={LS}>Tipo de novedad</label><select style={IS} value={form.tipo || 'asistencia'} onChange={e => set('tipo', e.target.value)}><option value="asistencia">Asistencia</option><option value="ausencia">Ausencia</option><option value="permiso">Permiso</option><option value="horas_extra">Horas extra</option></select></div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}><div><label style={LS}>Fecha inicio *</label><input type="date" style={IS} value={form.fechaInicio || ''} onChange={e => set('fechaInicio', e.target.value)} /></div><div><label style={LS}>Fecha fin *</label><input type="date" style={IS} value={form.fechaFin || ''} onChange={e => set('fechaFin', e.target.value)} /></div></div>
              <div><label style={LS}>Horas (0 a 24)</label><input type="number" min="0" max="24" step="0.25" style={IS} value={form.horas ?? 0} onChange={e => set('horas', Number(e.target.value))} /></div>
              <div><label style={LS}>Motivo / observación *</label><textarea style={{ ...IS, minHeight: 76, resize: 'vertical' }} value={form.motivo || ''} onChange={e => set('motivo', e.target.value)} /></div>
              <div style={{ color: '#fbbf24', fontSize: 10 }}>La novedad queda pendiente de aprobación. Los recargos y descuentos legales no se calculan automáticamente hasta validar la normativa y los parámetros del período.</div>
            </>
          )}
          {tab === 'referencias' && (
            <>
              <div>
                <label style={LS}>{r.empleado} *</label>
                <select style={{ ...IS, cursor: 'pointer' }} value={form.empleadoId ? String(form.empleadoId) : ''} onChange={e => { const emp = empleadosNombres.find(item => String(item.id) === e.target.value); set('empleadoId', emp?.id); set('empleado', emp?.nombre || '') }}>
                  <option value="">— Seleccionar —</option>
                  {empleadosNombres.map(emp => <option key={emp.id} value={String(emp.id)}>{emp.nombre}{emp.departamento ? ` — ${emp.departamento}` : ''}</option>)}
                </select>
              </div>
              <div><label style={LS}>{t.recursosHumanos?.tipoDoc || 'Tipo'} *</label><input style={IS} placeholder="Ej. Antecedentes Penales, Título..." onChange={e => set('doc', e.target.value)} /></div>
              <div>
                <label style={LS}>{r.estadoDoc}</label>
                <select style={{ ...IS, cursor: 'pointer' }} onChange={e => set('estado', e.target.value)}>
                  <option value="Faltante">{r.faltante}</option><option value="Verificado">{r.verificado}</option>
                </select>
              </div>
              <div>
                <label style={LS}>{r.subirDocumento}</label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: 'rgba(0,170,255,0.04)', border: '1px dashed rgba(0,170,255,0.25)', borderRadius: 7, cursor: 'pointer', color: '#9ca3af', fontSize: 12 }}>
                  <Upload size={15} style={{ color: '#00aaff' }} /><span>{form.archNombre || r.seleccionarArchivo}</span>
                  <input type="file" accept=".pdf,image/*" style={{ display: 'none' }} onChange={e => { if (e.target.files?.[0]) set('archNombre', e.target.files[0].name) }} />
                </label>
                <div style={{ color: '#f59e0b', fontSize: 10, marginTop: 5 }}>Este campo conserva solo el nombre histórico. Los archivos reales se gestionan en Identidades laborales, dentro del expediente cifrado.</div>
              </div>
            </>
          )}

          <button onClick={() => onSave(form)} style={{ width: '100%', padding: '12px', background: 'linear-gradient(90deg, #00aaff, #0055ff)', color: '#000', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', marginTop: 4 }}>
            <span>{r.guardarRegistro}</span>
          </button>
        </div>
      </motion.div>
    </div>
  )
}

// ─── TabButton ─────────────────────────────────────────────────────────────────
function TabButton({ active, icon, label, onClick }: any) {
  return (
    <button onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px', width: '100%', border: 'none', background: active ? 'rgba(0,170,255,0.1)' : 'transparent', color: active ? '#00aaff' : '#9ca3af', fontWeight: active ? 700 : 500, borderRadius: 8, cursor: 'pointer', transition: 'all 0.2s', borderLeft: `3px solid ${active ? '#00aaff' : 'transparent'}`, textAlign: 'left', fontSize: 13 }}>
      {icon}<span>{label}</span>
    </button>
  )
}

// ─── Componente Principal ──────────────────────────────────────────────────────

function RrhhIdentityDocuments({ employeeId, active }: { employeeId?: string; active: boolean }) {
  const api = (window as any).makiElectron?.db?.rrhhDocuments
  const [documents, setDocuments] = useState<any[]>([])
  const [file, setFile] = useState<File | null>(null)
  const [category, setCategory] = useState('documentos')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const load = async () => {
    if (!api) return
    try {
      const rows = await api.list(employeeId)
      setDocuments(Array.isArray(rows) ? rows : [])
    } catch (error: any) { setNotice(error?.message || 'No se pudieron consultar los documentos privados.') }
  }
  useEffect(() => { void load() }, [employeeId, active])

  const upload = async () => {
    if (!file || !api || !active) return
    if (file.size < 1 || file.size > 50 * 1024 * 1024) {
      setNotice('El archivo debe pesar entre 1 byte y 50 MiB.')
      return
    }
    const extension = file.name.split('.').pop()?.toLowerCase()
    const mimeTypes: Record<string, string> = {
      pdf: 'application/pdf', doc: 'application/msword',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png'
    }
    const mimeType = file.type || mimeTypes[extension || ''] || ''
    setBusy(true); setNotice('')
    try {
      await api.upload({
        ...(employeeId ? { employeeId } : {}), fileName: file.name, category, mimeType,
        buffer: new Uint8Array(await file.arrayBuffer())
      })
      setFile(null)
      setNotice('Documento cifrado y guardado en el expediente privado.')
      await load()
    } catch (error: any) { setNotice(error?.message || 'No se pudo guardar el documento.') }
    finally { setBusy(false) }
  }

  const download = async (documentId: string) => {
    if (!api) return
    setBusy(true)
    try {
      const result = await api.read(documentId)
      const bytes = new Uint8Array(result.buffer)
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: result.metadata.mimeType })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url; anchor.download = result.metadata.fileName; anchor.click()
      URL.revokeObjectURL(url)
    } catch (error: any) { setNotice(error?.message || 'No se pudo descargar el documento.') }
    finally { setBusy(false) }
  }

  const remove = async (documentId: string) => {
    if (!api || !window.confirm('¿Eliminar definitivamente este documento del expediente privado?')) return
    setBusy(true)
    try { await api.remove(documentId); setNotice('Documento eliminado.'); await load() }
    catch (error: any) { setNotice(error?.message || 'No se pudo eliminar el documento.') }
    finally { setBusy(false) }
  }

  return (
    <div style={{ marginTop: 12, padding: 12, background: 'rgba(0,0,0,0.18)', borderRadius: 8, minWidth: 250 }}>
      <div style={{ color: '#dbeafe', fontSize: 12, fontWeight: 700, marginBottom: 8 }}>Expediente documental privado</div>
      {!active && <div style={{ color: '#fbbf24', fontSize: 11, marginBottom: 8 }}>Ficha inactiva: solo jefatura puede consultar o retirar documentos; no se permiten nuevas cargas.</div>}
      {active && <>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <select value={category} onChange={e => setCategory(e.target.value)} style={{ ...IS, width: 145 }}>
            <option value="documentos">Documentos</option><option value="contratos">Contratos</option>
            <option value="certificados">Certificados</option><option value="identificacion">Identificación</option>
          </select>
          <input type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" onChange={e => setFile(e.target.files?.[0] || null)} style={{ color: '#9ca3af', fontSize: 11, maxWidth: 210 }} />
          <button disabled={!file || busy} onClick={() => void upload()} style={{ padding: '7px 10px', background: '#00aaff', color: '#06101a', border: 0, borderRadius: 6, fontWeight: 700, cursor: busy ? 'wait' : 'pointer' }}>Cifrar y guardar</button>
        </div>
        <div style={{ color: '#6b7280', fontSize: 10, marginTop: 5 }}>PDF, DOC, DOCX, JPG o PNG · máximo 50 MiB · cifrado en reposo. Aviso: almacenamiento local aún no incluido en respaldo ni sincronización.</div>
      </>}
      <div style={{ marginTop: 8 }}>
          {documents.map(doc => <div key={doc.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '7px 0', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
            <div style={{ minWidth: 0 }}><div style={{ color: '#e5e7eb', fontSize: 11, overflowWrap: 'anywhere' }}>{doc.fileName}</div><div style={{ color: '#6b7280', fontSize: 10 }}>{doc.category} · {(doc.size / 1024).toFixed(1)} KiB</div></div>
            <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
              <button disabled={busy} onClick={() => void download(doc.id)} style={{ padding: '5px 7px', color: '#7dd3fc', background: 'transparent', border: '1px solid rgba(125,211,252,0.25)', borderRadius: 5, cursor: 'pointer' }}>Abrir</button>
              {employeeId && <button disabled={busy} onClick={() => void remove(doc.id)} style={{ padding: '5px 7px', color: '#fca5a5', background: 'transparent', border: '1px solid rgba(252,165,165,0.25)', borderRadius: 5, cursor: 'pointer' }}>Eliminar</button>}
            </div>
          </div>)}
          {documents.length === 0 && <div style={{ color: '#6b7280', fontSize: 11 }}>No hay documentos guardados.</div>}
      </div>
      {notice && <div role="status" style={{ color: '#fbbf24', fontSize: 11, marginTop: 8 }}>{notice}</div>}
    </div>
  )
}

function IdentidadesLaborales({ empresas }: { empresas: Array<{ id?: string | number; nombre: string }> }) {
  const [identities, setIdentities] = useState<any[]>([])
  const [users, setUsers] = useState<any[]>([])
  const [companyId, setCompanyId] = useState('')
  const [userId, setUserId] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [legacyId, setLegacyId] = useState('')
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState('')
  const api = (window as any).makiElectron?.db?.rrhhIdentity

  const load = async () => {
    if (!api) { setNotice('Esta función requiere la aplicación de escritorio actualizada.'); return }
    setLoading(true)
    try {
      const [rows, candidates] = await Promise.all([api.list(), api.listEligibleUsers()])
      setIdentities(Array.isArray(rows) ? rows : [])
      setUsers(Array.isArray(candidates) ? candidates : [])
    } catch (error: any) { setNotice(error?.message || 'No se pudieron cargar las identidades.') }
    finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [])

  const assign = async () => {
    if (!companyId || !userId || displayName.trim().length < 2) {
      setNotice('Selecciona empresa, cuenta y nombre laboral válido.')
      return
    }
    setLoading(true); setNotice('')
    try {
      await api.assign({ companyId, userId, displayName: displayName.trim(), ...(legacyId.trim() ? { legacyEmployeeId: legacyId.trim() } : {}) })
      setUserId(''); setDisplayName(''); setLegacyId('')
      setNotice('Vínculo laboral asignado. La referencia histórica es solo informativa.')
      await load()
    } catch (error: any) { setNotice(error?.message || 'No se pudo asignar la identidad.') }
    finally { setLoading(false) }
  }
  const revoke = async (employeeId: string) => {
    if (!window.confirm('¿Revocar el vínculo de acceso? La ficha canónica se conservará.')) return
    setLoading(true); setNotice('')
    try { await api.revoke(employeeId); setNotice('Vínculo revocado; la ficha se conserva.'); await load() }
    catch (error: any) { setNotice(error?.message || 'No se pudo revocar el vínculo.') }
    finally { setLoading(false) }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ background: '#1a1d2d', border: '1px solid rgba(0,170,255,0.2)', borderRadius: 12, padding: 20 }}>
        <h3 style={{ color: '#fff', fontSize: 16, margin: '0 0 8px' }}>Vincular cuenta a ficha laboral</h3>
        <p style={{ color: '#9ca3af', fontSize: 12, lineHeight: 1.6 }}>Solo se muestran cuentas locales activas con rol empleado. La asignación es manual; no se emparejan personas por correo ni por nombre. La referencia histórica opcional no verifica ni migra registros de Dexie.</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 12, marginTop: 14 }}>
          <div><label style={LS}>Empresa SQLite</label><select style={IS} value={companyId} onChange={e => setCompanyId(e.target.value)}><option value="">Seleccionar empresa</option>{empresas.map(e => <option key={e.id} value={String(e.id)}>{e.nombre}</option>)}</select></div>
          <div><label style={LS}>Cuenta de empleado</label><select style={IS} value={userId} onChange={e => { setUserId(e.target.value); const u = users.find(x => x.id === e.target.value); setDisplayName(u?.nombre || '') }}><option value="">Seleccionar cuenta activa</option>{users.map(u => <option key={u.id} value={u.id}>{u.nombre} · {u.email}</option>)}</select></div>
          <div><label style={LS}>Nombre en ficha laboral</label><input style={IS} value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="Nombre confirmado por jefatura" /></div>
          <div><label style={LS}>ID histórico (opcional)</label><input style={IS} value={legacyId} onChange={e => setLegacyId(e.target.value)} placeholder="Referencia manual; no se verifica" /></div>
        </div>
        <button disabled={loading} onClick={() => void assign()} style={{ marginTop: 14, padding: '10px 16px', background: '#00aaff', color: '#06101a', border: 0, borderRadius: 7, fontWeight: 800, cursor: loading ? 'wait' : 'pointer' }}>Asignar vínculo</button>
        <button disabled={loading} onClick={() => void load()} style={{ marginLeft: 8, padding: '10px 16px', background: 'transparent', color: '#9ca3af', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 7, cursor: 'pointer' }}>Actualizar</button>
        {notice && <div role="status" style={{ color: '#fbbf24', fontSize: 12, marginTop: 12 }}>{notice}</div>}
      </div>
      <div style={{ background: '#1a1d2d', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, overflow: 'hidden' }}>
        <div style={{ padding: 16, color: '#fff', fontWeight: 700 }}>Fichas canónicas ({identities.length})</div>
        {identities.length === 0 && <div style={{ padding: 18, color: '#9ca3af', fontSize: 12 }}>No hay identidades canónicas registradas.</div>}
        {identities.map(row => <div key={row.employee_id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: 14, borderTop: '1px solid rgba(255,255,255,0.05)' }}>
          <div style={{ flex: 1, minWidth: 0 }}><div style={{ color: '#fff', fontWeight: 700, fontSize: 13 }}>{row.display_name}</div><div style={{ color: '#9ca3af', fontSize: 11 }}>{row.company_name} · {row.account_name || 'Sin cuenta vinculada'} · {row.status === 'active' ? 'Activa' : 'Inactiva'}</div><div style={{ color: '#6b7280', fontSize: 10 }}>ID canónico: {row.employee_id}{row.legacy_employee_id ? ' · Ref. histórica: ' + row.legacy_employee_id : ''}</div><RrhhIdentityDocuments employeeId={row.employee_id} active={row.status === 'active'} /></div>
          {row.status === 'active' && <button disabled={loading} onClick={() => void revoke(row.employee_id)} style={{ padding: '7px 10px', color: '#ef4444', background: 'transparent', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 6, cursor: 'pointer' }}>Revocar</button>}
        </div>)}
      </div>
    </div>
  )
}

export function RecursosHumanosLegacy() {
  const { config } = useConfig()
  const t = useT()
  const r = t.rrhh
  const currencySymbol = config.pais === 'peru' ? 'S/' : config.pais === 'colombia' ? 'COP$' : '$'

  const TABS = [
    { id: 'empleados',    label: r.tabEmpleados,     icon: <Users size={17} /> },
    { id: 'vacaciones',   label: r.tabVacaciones,    icon: <CalendarIcon size={17} /> },
    { id: 'referencias',  label: r.tabReferencias,   icon: <FileText size={17} /> },
    { id: 'asistencia',   label: 'Asistencia y novedades', icon: <CalendarIcon size={17} /> },
    { id: 'nomina',       label: 'Nómina Local',     icon: <Calculator size={17} /> },
    { id: 'asientoNomina',label: 'Contabilizar Rol', icon: <Sparkles size={17} style={{ color: '#00e5ff' }} /> },
    { id: 'identidades',   label: 'Identidades laborales', icon: <UserCheck size={17} /> },
  ] as const

  const [activeTab, setActiveTab] = useState<RRHHTab>('empleados')
  const [busqueda, setBusqueda] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [perfilEmp, setPerfilEmp] = useState<Empleado | null>(null)
  const [editEmp, setEditEmp] = useState<Empleado | null>(null)

  const { addTeamMember, currentUser } = useAuth()
  const { addNotif } = useNotif()
  const { activeEmpresaId, empresas } = useEmpresas()
  useEffect(() => {
    if (currentUser && currentUser.role !== 'jefe' && activeTab !== 'vacaciones' && activeTab !== 'asistencia') setActiveTab('vacaciones')
  }, [currentUser?.role, activeTab])
  const [empleadosDBTodos, setEmpleadosDBTodos] = useState<Empleado[]>([])
  const [vacacionesTodos, setVacacionesTodos] = useState<Vacacion[]>([])
  const [referenciasTodas, setReferenciasTodas] = useState<Referencia[]>([])
  const [novedadesTodas, setNovedadesTodas] = useState<NovedadRrhh[]>([])
  const [rrhhDataReady, setRrhhDataReady] = useState(false)
  const [rrhhDataError, setRrhhDataError] = useState('')
  const rrhhLoadSequence = useRef(0)

  // En Electron cada consulta llega a SQLite con empresaId explícito.
  // En web se mantiene Dexie, pero también se consulta solo la empresa activa.
  const reloadRrhhData = useCallback(async () => {
    const requestId = ++rrhhLoadSequence.current
    setRrhhDataError('')
    setEmpleadosDBTodos([])
    setVacacionesTodos([])
    setReferenciasTodas([])
    setNovedadesTodas([])
    if (!activeEmpresaId) {
      setEmpleadosDBTodos([])
      setVacacionesTodos([])
      setReferenciasTodas([])
      setNovedadesTodas([])
      setRrhhDataReady(true)
      return
    }
    setRrhhDataReady(false)
    setRrhhDataError('')
    const companyId = String(activeEmpresaId)
    const [employees, vacations, references, attendance] = await Promise.all([
      listarRrhhEmpresa<Empleado & Record<string, any>>('empleadosCliente', companyId, currentUser?.role === 'jefe'),
      listarRrhhEmpresa<Vacacion & Record<string, any>>('vacacionesCliente', companyId, currentUser?.role === 'jefe'),
      listarRrhhEmpresa<Referencia & Record<string, any>>('referenciasCliente', companyId, currentUser?.role === 'jefe'),
      listarRrhhEmpresa<NovedadRrhh & Record<string, any>>('asistenciaNovedades', companyId, currentUser?.role === 'jefe'),
    ])
    if (requestId !== rrhhLoadSequence.current) return
    setEmpleadosDBTodos(employees as Empleado[])
    setVacacionesTodos(vacations as Vacacion[])
    setReferenciasTodas(references as Referencia[])
    setNovedadesTodas(attendance as NovedadRrhh[])
    setRrhhDataReady(true)
  }, [activeEmpresaId, currentUser?.role, currentUser?.id, currentUser?.email])

  useEffect(() => {
    let active = true
    reloadRrhhData().catch(error => {
      console.error('[RRHH] No se pudo cargar la empresa activa desde SQLite/Dexie:', error)
      if (active) {
        setEmpleadosDBTodos([])
        setVacacionesTodos([])
        setReferenciasTodas([])
        setNovedadesTodas([])
        setRrhhDataReady(false)
        setRrhhDataError(error instanceof Error ? error.message : 'RRHH_DATA_UNAVAILABLE')
      }
    })
    return () => { active = false }
  }, [reloadRrhhData])

  // La capa de datos ya devuelve únicamente la empresa activa.
  const empleadosDB = empleadosDBTodos
  const currencySymbol = config.pais === 'peru' ? 'S/' : config.pais === 'colombia' ? 'COP$' : '$'
  const empleados = empleadosDB.map(emp => ({
    ...emp,
    salario: (emp.salario || '').replace('$', currencySymbol)
  }))

  // Los registros históricos sin empresa nunca se asignan automáticamente.
  const vacaciones = filtrarRegistrosRrhhPorEmpresa(vacacionesTodos, activeEmpresaId ?? undefined)
  const referencias = filtrarRegistrosRrhhPorEmpresa(referenciasTodas, activeEmpresaId ?? undefined)
  const novedades = filtrarRegistrosRrhhPorEmpresa(novedadesTodas, activeEmpresaId ?? undefined) as NovedadRrhh[]
  const empleadoPropio = empleadosDBTodos.find(emp => emp.email?.toLowerCase() === currentUser?.email.toLowerCase() && String(emp.empresaId || '') === String(activeEmpresaId || ''))
  const empleadosVisibles = currentUser?.role === 'jefe' ? empleados : empleados.filter(emp => emp.id === empleadoPropio?.id)
  const vacacionesVisibles = currentUser?.role === 'jefe' ? vacaciones : vacaciones.filter(item => item.empleadoId === empleadoPropio?.id)
  const novedadesVisibles = currentUser?.role === 'jefe' ? novedades : novedades.filter(item => item.empleadoId === empleadoPropio?.id)
  const rrhhNotifSeen = useRef<{ initialized: boolean; empresaId?: string; vacaciones: Set<number>; vacacionesEstados: Map<number, string>; novedades: Set<string>; estados: Map<string, string> }>({
    initialized: false, vacaciones: new Set(), vacacionesEstados: new Map(), novedades: new Set(), estados: new Map()
  })
  useEffect(() => {
    if (!rrhhDataReady || !activeEmpresaId) return
    const seen = rrhhNotifSeen.current
    if (!seen.initialized || seen.empresaId !== String(activeEmpresaId)) {
      seen.vacaciones.clear(); seen.vacacionesEstados.clear(); seen.novedades.clear(); seen.estados.clear()
      seen.empresaId = String(activeEmpresaId)
      vacacionesTodos.filter(item => String(item.empresaId || '') === String(activeEmpresaId)).forEach(item => { seen.vacaciones.add(item.id); seen.vacacionesEstados.set(item.id, item.estado) })
      novedadesTodas.filter(item => String(item.empresaId || '') === String(activeEmpresaId)).forEach(item => {
        if (item.id) seen.novedades.add(item.id)
        if (item.id) seen.estados.set(item.id, item.estado)
      })
      seen.initialized = true
      return
    }
    for (const item of vacacionesTodos) {
      if (String(item.empresaId || '') !== String(activeEmpresaId) || seen.vacaciones.has(item.id)) continue
      seen.vacaciones.add(item.id)
      seen.vacacionesEstados.set(item.id, item.estado)
      if (item.estado === 'pendiente' && (currentUser?.role === 'jefe' || item.empleadoId === empleadoPropio?.id)) {
        addNotif({ type: 'sistema', title: 'Nueva solicitud de vacaciones', message: item.empleado + ' · ' + item.dias + ' día(s) · ' + item.fechas, icon: '🏖️' })
      }
    }
    for (const item of vacacionesTodos) {
      if (String(item.empresaId || '') !== String(activeEmpresaId) || !seen.vacaciones.has(item.id)) continue
      const previous = seen.vacacionesEstados.get(item.id)
      if (previous === 'pendiente' && item.estado !== 'pendiente' && item.empleadoId === empleadoPropio?.id) {
        addNotif({ type: 'sistema', title: item.estado === 'aprobado' ? 'Vacaciones aprobadas' : 'Vacaciones rechazadas', message: item.empleado + ' · ' + item.fechas, icon: item.estado === 'aprobado' ? '🏖️' : '⚠️' })
      }
      seen.vacacionesEstados.set(item.id, item.estado)
    }
    for (const item of novedadesTodas) {
      if (String(item.empresaId || '') !== String(activeEmpresaId)) continue
      const id = item.id || ''
      if (id && !seen.novedades.has(id)) {
        seen.novedades.add(id)
        if (item.estado === 'pendiente' && (currentUser?.role === 'jefe' || item.empleadoId === empleadoPropio?.id)) {
          addNotif({ type: 'sistema', title: 'Nueva novedad de asistencia', message: item.tipo.replace('_', ' ') + ' · ' + item.fechaInicio + ' · ' + (empleadosDBTodos.find(emp => emp.id === item.empleadoId)?.nombre || 'Empleado'), icon: '🗓️' })
        }
      }
      if (id) {
        const previous = seen.estados.get(id)
        if (previous === 'pendiente' && item.estado !== 'pendiente' && item.empleadoId === empleadoPropio?.id) {
          addNotif({ type: 'sistema', title: item.estado === 'aprobado' ? 'Solicitud aprobada' : 'Solicitud rechazada', message: item.tipo.replace('_', ' ') + ' · ' + item.fechaInicio, icon: item.estado === 'aprobado' ? '✅' : '⚠️' })
        }
        seen.estados.set(id, item.estado)
      }
    }
  }, [rrhhDataReady, vacacionesTodos, novedadesTodas, activeEmpresaId, currentUser, empleadoPropio?.id, empleadosDBTodos, addNotif])

  // Handlers
  const handleSave = async (data: any) => {
    try {
    if (currentUser?.role !== 'jefe' && !['vacaciones', 'asistencia'].includes(activeTab)) throw new Error('Tu rol solo permite registrar tus propias solicitudes de vacaciones y novedades de asistencia.')
    if (activeTab === 'empleados') {
      validarPerfilLaboralBasico({ fechaIngreso: data.fechaIngreso || undefined, fechaSalida: data.fechaSalida || undefined, horasSemanales: data.horasSemanales === '' || data.horasSemanales == null ? undefined : Number(data.horasSemanales) })
      if (!activeEmpresaId || String(data.empresaId || activeEmpresaId) !== String(activeEmpresaId)) {
        window.alert('Selecciona la empresa activa para registrar el empleado.')
        return
      }
      if (data.crearAcceso && (
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(data.email || '').trim()) ||
        !/^\d{4,6}$/.test(String(data.pinAcceso || ''))
      )) {
        window.alert('Para crear acceso debes indicar un correo válido y un PIN de 4 a 6 dígitos. No se asignan PIN predeterminados.')
        return
      }
      const generatedEmail = data.email || `user${Date.now()}@despacho.com`
      let usuarioCreado: any = null
      if (data.crearAcceso) {
        usuarioCreado = await addTeamMember({
          nombre: data.nombre || 'Nuevo',
          email: generatedEmail,
          role: 'empleado_full',
          pin: data.pinAcceso
        })
      }
      const nuevoEmpleadoId = await agregarRrhhEmpresa('empleadosCliente', {
        nombre: data.nombre || 'Nuevo',
        rol: data.rol || '-',
        departamento: data.departamento || '-',
        salario: (data.salario || '0').replace('$', currencySymbol),
        estado: data.estado || 'Activo',
        avatar: (data.nombre || 'NN').substring(0, 2).toUpperCase(),
        email: generatedEmail,
        empresaId: String(data.empresaId || activeEmpresaId || ''),
        identificacion: data.identificacion,
        codigoBanco: data.codigoBanco,
        tipoCuentaBancaria: data.tipoCuentaBancaria,
        numeroCuentaBancaria: data.numeroCuentaBancaria,
        telefono: data.telefono,
        contratoNombre: data.contratoNombre,
        fechaIngreso: data.fechaIngreso || undefined,
        fechaSalida: data.fechaSalida || undefined,
        tipoContrato: data.tipoContrato || undefined,
        jornada: data.jornada || undefined,
        horasSemanales: data.horasSemanales === '' || data.horasSemanales == null ? undefined : Number(data.horasSemanales),
        afiliacionIess: data.afiliacionIess || undefined,
        regionLaboral: data.regionLaboral || undefined,
        decimoTerceroModalidad: data.decimoTerceroModalidad || undefined,
        decimoCuartoModalidad: data.decimoCuartoModalidad || undefined,
        fondoReservaModalidad: data.fondoReservaModalidad || undefined
      }, String(activeEmpresaId), currentUser?.role === 'jefe')
      const rrhhApi = (window as any).makiElectron?.rrhh
      if (rrhhApi?.createEmployeeIdentity) {
        try {
          const companyId = String(activeEmpresaId)
          const identity = await rrhhApi.createEmployeeIdentity({
            companyId,
            displayName: data.nombre || 'Nuevo',
            legacyEmployeeId: String(nuevoEmpleadoId)
          })
          if (usuarioCreado?.id) {
            await rrhhApi.assignIdentity({
              userId: String(usuarioCreado.id),
              companyId,
              displayName: data.nombre || 'Nuevo',
              legacyEmployeeId: String(nuevoEmpleadoId)
            })
          }
          if (data.contratoFile) {
            const uploaded = await rrhhApi.uploadDocument({
              employeeId: identity.employee_id,
              fileName: data.contratoFile.name,
              category: 'contratos',
              mimeType: data.contratoFile.type,
              buffer: await data.contratoFile.arrayBuffer()
            })
            const employeeRow = await obtenerRrhhEmpresa<Empleado & Record<string, any>>('empleadosCliente', nuevoEmpleadoId, String(activeEmpresaId), currentUser?.role === 'jefe')
            if (!employeeRow) throw new Error('RRHH_EMPLOYEE_SCOPE_NOT_FOUND')
            await guardarRrhhEmpresa('empleadosCliente', { ...employeeRow, rrhhDocumentId: uploaded.id }, String(activeEmpresaId), currentUser?.role === 'jefe')
          }
        } catch (error: any) {
          console.error('[RRHH] No se pudo completar el expediente privado:', error)
          window.alert('El empleado se guardó, pero no se pudo completar el vínculo seguro o el contrato: ' + (error?.message || 'Error desconocido'))
        }
      } else if (data.contratoFile || usuarioCreado) {
        window.alert('El empleado se guardó localmente, pero el servicio privado de RRHH no está disponible en esta sesión.')
      }
      await registrarAuditoriaRrhh({ actorId: currentUser?.id || currentUser?.email, actorName: currentUser?.nombre, action: 'crear_expediente', empresaId: activeEmpresaId, recordId: nuevoEmpleadoId })
    } else if (activeTab === 'vacaciones') {
      const empleadoPropio = currentUser?.role === 'jefe' ? undefined : empleadosDBTodos.find(emp => emp.email?.toLowerCase() === currentUser?.email.toLowerCase() && String(emp.empresaId || '') === String(activeEmpresaId || ''))
      const empleado = exigirEmpleadoDeEmpresa(empleadosDBTodos, currentUser?.role === 'jefe' ? Number(data.empleadoId) : empleadoPropio?.id, activeEmpresaId ?? undefined)
      const dias = Number(data.dias)
      if (!Number.isInteger(dias) || dias < 1 || dias > 365) throw new Error('Los días de vacaciones deben ser un número entero entre 1 y 365.')
      const solicitudId = await agregarRrhhEmpresa('vacacionesCliente', { empresaId: String(activeEmpresaId), empleadoId: Number(empleado.id), empleado: empleado.nombre, fechas: data.fechas || '-', dias, estado: 'pendiente' }, String(activeEmpresaId), currentUser?.role === 'jefe')
      await registrarAuditoriaRrhh({ actorId: currentUser?.id || currentUser?.email, actorName: currentUser?.nombre, action: 'solicitar_vacaciones', empresaId: activeEmpresaId, recordId: solicitudId })
    } else if (activeTab === 'asistencia') {
      const empleadoPropio = currentUser?.role === 'jefe' ? undefined : empleadosDBTodos.find(emp => emp.email?.toLowerCase() === currentUser?.email.toLowerCase() && String(emp.empresaId || '') === String(activeEmpresaId || ''))
      const empleado = exigirEmpleadoDeEmpresa(empleadosDBTodos, currentUser?.role === 'jefe' ? Number(data.empleadoId) : empleadoPropio?.id, activeEmpresaId ?? undefined)
      const entrada = validarNovedadRrhh({ empresaId: String(activeEmpresaId), empleadoId: Number(empleado.id), tipo: data.tipo || 'asistencia', fechaInicio: String(data.fechaInicio || ''), fechaFin: String(data.fechaFin || ''), horas: Number(data.horas || 0), motivo: String(data.motivo || '') })
      const existentes = await listarRrhhEmpresa<NovedadRrhh & Record<string, any>>('asistenciaNovedades', String(activeEmpresaId), currentUser?.role === 'jefe')
      validarSinSolapamientoNovedad(entrada, existentes)
      const ahora = new Date().toISOString()
      const novedadId = crypto.randomUUID()
      await agregarRrhhEmpresa('asistenciaNovedades', { ...entrada, id: novedadId, estado: 'pendiente', creadoEn: ahora, actualizadoEn: ahora }, String(activeEmpresaId), currentUser?.role === 'jefe')
      await registrarAuditoriaRrhh({ actorId: currentUser?.id || currentUser?.email, actorName: currentUser?.nombre, action: 'registrar_novedad', empresaId: activeEmpresaId, recordId: novedadId })
    } else if (activeTab === 'referencias') {
      const empleado = exigirEmpleadoDeEmpresa(empleadosDBTodos, Number(data.empleadoId), activeEmpresaId ?? undefined)
      if (!String(data.doc || '').trim()) throw new Error('Indica el tipo de documento que se va a verificar.')
      const referenciaId = await agregarRrhhEmpresa('referenciasCliente', { empresaId: String(activeEmpresaId), empleadoId: Number(empleado.id), empleado: empleado.nombre, doc: String(data.doc).trim(), estado: data.estado || 'Faltante', fecha: data.estado === 'Verificado' ? new Date().toLocaleDateString('es-EC') : '-', archNombre: data.archNombre }, String(activeEmpresaId), currentUser?.role === 'jefe')
      await registrarAuditoriaRrhh({ actorId: currentUser?.id || currentUser?.email, actorName: currentUser?.nombre, action: 'crear_referencia', empresaId: activeEmpresaId, recordId: referenciaId })
    }
    await reloadRrhhData()
    setShowModal(false)
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'No se pudo guardar el registro de Recursos Humanos.')
    }
  }

  const handleDownloadContract = async (emp: Empleado) => {
    if (!emp.rrhhDocumentId) {
      window.alert('Este contrato todavía no está guardado en el expediente privado.')
      return
    }
    try {
      const record = await (window as any).makiElectron?.rrhh?.readDocument(emp.rrhhDocumentId)
      if (!record?.buffer || !record?.metadata) throw new Error('No se pudo recuperar el documento.')
      const blob = new Blob([new Uint8Array(record.buffer)], { type: record.metadata.mimeType || 'application/octet-stream' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = record.metadata.fileName || emp.contratoNombre || 'contrato'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error: any) {
      window.alert('No se pudo descargar el contrato privado: ' + (error?.message || 'Error desconocido'))
    }
  }

  const handleSaveEdit = async (emp: Empleado) => {
    try {
    if (currentUser?.role !== 'jefe') throw new Error('Solo el jefe puede editar expedientes laborales.')
    validarPerfilLaboralBasico({ fechaIngreso: emp.fechaIngreso, fechaSalida: emp.fechaSalida, horasSemanales: emp.horasSemanales })
    const existente = await obtenerRrhhEmpresa<Empleado & Record<string, any>>('empleadosCliente', emp.id, String(activeEmpresaId), currentUser?.role === 'jefe')
    if (!existente || String(existente.empresaId || '') !== String(activeEmpresaId || '')) {
      window.alert('No se puede editar una ficha que no pertenece a la empresa activa.')
      return
    }
    if (String(emp.empresaId || '') !== String(existente.empresaId || '')) {
      window.alert('El traslado de empleados entre empresas requiere un proceso específico; no se permite desde la edición de ficha.')
      return
    }
    await guardarRrhhEmpresa('empleadosCliente', emp as any, String(activeEmpresaId), currentUser?.role === 'jefe')
    await reloadRrhhData()
    await registrarAuditoriaRrhh({ actorId: currentUser?.id || currentUser?.email, actorName: currentUser?.nombre, action: 'editar_expediente', empresaId: activeEmpresaId, recordId: emp.id })
    setEditEmp(null)
    if (perfilEmp?.id === emp.id) setPerfilEmp(emp)
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'No se pudo validar el expediente laboral.')
    }
  }

  const handleToggle = async (id: number) => {
    if (currentUser?.role !== 'jefe') return
    const emp = await obtenerRrhhEmpresa<Empleado & Record<string, any>>('empleadosCliente', id, String(activeEmpresaId), currentUser?.role === 'jefe')
    if (!emp || String(emp.empresaId || '') !== String(activeEmpresaId || '')) return
    await guardarRrhhEmpresa('empleadosCliente', { ...emp, estado: emp.estado === 'Activo' ? 'Inactivo' : 'Activo' }, String(activeEmpresaId), currentUser?.role === 'jefe')
    await reloadRrhhData()
    await registrarAuditoriaRrhh({ actorId: currentUser?.id || currentUser?.email, actorName: currentUser?.nombre, action: emp.estado === 'Activo' ? 'desactivar_empleado' : 'reactivar_empleado', empresaId: activeEmpresaId, recordId: id })
  }
  const handleDelete = async (id: number) => {
    if (currentUser?.role !== 'jefe') return
    try {
      const companyId = String(activeEmpresaId || '')
      const [emp, linkedVacations, linkedReferences, linkedAttendance] = await Promise.all([
        obtenerRrhhEmpresa<Empleado & Record<string, any>>('empleadosCliente', id, companyId, currentUser?.role === 'jefe'),
        listarRrhhEmpresa<Vacacion & Record<string, any>>('vacacionesCliente', companyId, currentUser?.role === 'jefe'),
        listarRrhhEmpresa<Referencia & Record<string, any>>('referenciasCliente', companyId, currentUser?.role === 'jefe'),
        listarRrhhEmpresa<NovedadRrhh & Record<string, any>>('asistenciaNovedades', companyId, currentUser?.role === 'jefe'),
      ])
      if (!emp) return
      const linked = linkedVacations.some(item => item.empleadoId === id) ||
        linkedReferences.some(item => item.empleadoId === id) ||
        linkedAttendance.some(item => item.empleadoId === id)
      if (linked) throw new Error('La ficha tiene vacaciones, documentos o novedades de asistencia vinculados. Desactívala para conservar la trazabilidad.')
      await eliminarRrhhEmpresa('empleadosCliente', id, companyId, currentUser?.role === 'jefe')
      await reloadRrhhData()
      await registrarAuditoriaRrhh({ actorId: currentUser?.id || currentUser?.email, actorName: currentUser?.nombre, action: 'eliminar_expediente', empresaId: activeEmpresaId, recordId: id })
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'No se pudo eliminar la ficha.')
    }
  }

  // Filtros
  const b = busqueda.toLowerCase()
  const empFilt = empleados.filter(e => e.nombre.toLowerCase().includes(b) || e.rol.toLowerCase().includes(b) || e.departamento.toLowerCase().includes(b))
  const vacFilt = vacacionesVisibles.filter(v => v.empleado.toLowerCase().includes(b))
  const refFilt = referencias.filter(r => r.empleado.toLowerCase().includes(b) || r.doc.toLowerCase().includes(b))

  const empleadosNombres = empleados.filter(e => currentUser?.role === 'jefe' || e.email?.toLowerCase() === currentUser?.email.toLowerCase()).map(e => ({ id: e.id, nombre: e.nombre, departamento: e.departamento }))

  return (
    <div style={{ flex: 1, display: 'flex', width: '100%', background: '#0a0c10', position: 'relative', minHeight: 0 }}>
      {/* Modals */}
      <AnimatePresence>
        {showModal && <ModalNuevo key="nuevo" tab={activeTab} empleadosNombres={empleadosNombres} empresas={empresas} empresaInicialId={String(activeEmpresaId || '')} onSave={handleSave} onClose={() => setShowModal(false)} />}
        {perfilEmp && <ModalPerfil key="perfil" emp={perfilEmp} onClose={() => setPerfilEmp(null)} onEdit={() => { setEditEmp(perfilEmp); setPerfilEmp(null) }} />}
        {editEmp && <ModalEditarEmpleado key="editar" emp={editEmp} empresas={empresas} onSave={handleSaveEdit} onClose={() => setEditEmp(null)} />}
      </AnimatePresence>

      {rrhhDataError && <div role="alert" style={{ position: 'absolute', zIndex: 20, top: 12, left: 240, right: 16, padding: 12, borderRadius: 8, background: 'rgba(127,29,29,.9)', color: '#fee2e2' }}>
        {rrhhDataError === 'RRHH_IDENTITY_REQUIRED'
          ? 'Tu usuario no tiene una identidad laboral activa vinculada a esta empresa. Solicita al contador que revise el vínculo de RRHH.'
          : rrhhDataError === 'RRHH_MIGRATION_REQUIRED'
            ? 'La jefatura debe abrir primero RRHH para migrar el expediente de esta empresa. No se muestran datos de otros empleados.'
            : 'No se pudieron cargar los registros de RRHH. La migración se detuvo para proteger los datos: ' + rrhhDataError}
      </div>}
      {!rrhhDataError && currentUser?.role !== 'jefe' && rrhhDataReady && !empleadoPropio && <div role="status" style={{ position: 'absolute', zIndex: 20, top: 12, left: 240, right: 16, padding: 12, borderRadius: 8, background: 'rgba(120,53,15,.9)', color: '#ffedd5' }}>
        La jefatura debe abrir primero este módulo para migrar y verificar los registros de esta empresa. No se muestran datos de otros empleados.
      </div>}

      {/* Sidebar RRHH */}
      <div style={{ width: 220, borderRight: '1px solid rgba(255,255,255,0.07)', background: 'rgba(15,17,26,0.5)', padding: '24px 14px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ color: '#9ca3af', fontSize: 11, fontWeight: 700, letterSpacing: '0.15em', marginBottom: 12, paddingLeft: 14 }}>{r.titulo.toUpperCase()}</div>
        {(currentUser?.role === 'jefe' ? TABS : TABS.filter(tab => tab.id === 'vacaciones' || tab.id === 'asistencia')).map(tab => (
          <TabButton key={tab.id} active={activeTab === tab.id} icon={tab.icon} label={tab.label} onClick={() => setActiveTab(tab.id as RRHHTab)} />
        ))}
        {/* Stats */}
        <div style={{ marginTop: 'auto', padding: '14px', background: 'rgba(0,0,0,0.2)', borderRadius: 10, border: '1px solid rgba(255,255,255,0.05)' }}>
          <div style={{ fontSize: 11, color: '#6b7280', marginBottom: 8 }}>{r.resumen}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {[
              { label: r.activos, val: empleadosVisibles.filter(e => e.estado === 'Activo').length, color: '#22c55e' },
              { label: r.candidatos, val: empleadosVisibles.filter(e => ['Postulante', 'Entrevista', 'Prueba'].includes(e.estado)).length, color: '#00aaff' },
              { label: r.vacacionesPendientes, val: vacacionesVisibles.filter(v => v.estado === 'pendiente').length, color: '#f59e0b' },
              { label: r.docsFaltantes, val: currentUser?.role === 'jefe' ? referencias.filter(x => x.estado === 'Faltante').length : 0, color: '#ff003c' },
            ].map((s, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: '#9ca3af', fontSize: 11 }}>{s.label}</span>
                <span style={{ color: s.color, fontWeight: 700, fontSize: 13 }}>{s.val}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Contenido */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Header */}
        <div style={{ padding: '20px 28px', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(10,12,16,0.8)', backdropFilter: 'blur(8px)', flexShrink: 0 }}>
          <div>
            <h1 style={{ color: '#fff', fontSize: 22, fontWeight: 800 }}>{TABS.find(t => t.id === activeTab)?.label}</h1>
            <p style={{ color: '#6b7280', fontSize: 12, marginTop: 3 }}>{r.gestiona}</p>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <div style={{ position: 'relative' }}>
              <Search size={15} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
              <input type="text" placeholder={r.buscar} value={busqueda} onChange={e => setBusqueda(e.target.value)}
                style={{ background: '#1a1d2d', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, padding: '9px 14px 9px 34px', color: '#fff', fontSize: 13, outline: 'none', width: 200 }} />
            </div>
            <button onClick={() => setShowModal(true)} style={{ background: 'linear-gradient(90deg, #00aaff, #0055ff)', color: '#000', border: 'none', borderRadius: 8, padding: '9px 18px', fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
              {r.nuevo}
            </button>
          </div>
        </div>

        {/* Main scroll */}
        <div style={{ flex: 1, overflowY: 'auto', padding: 28 }}>
          <AnimatePresence mode="wait">
            <motion.div key={activeTab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.18 }}>


              {/* IDENTIDADES LABORALES — asignación explícita de cuenta SQLite */}
              {activeTab === 'identidades' && currentUser?.role === 'jefe' && (
                <IdentidadesLaborales empresas={empresas} />
              )}
              {/* EMPLEADOS */}
              {activeTab === 'empleados' && (
                <div style={{ background: '#1a1d2d', borderRadius: 12, border: '1px solid rgba(255,255,255,0.05)', overflow: 'visible' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: 'rgba(0,0,0,0.2)', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                        {[r.empleado.toUpperCase(), r.rolDepto.toUpperCase(), r.salario.toUpperCase(), r.contrato.toUpperCase(), r.estado.toUpperCase(), r.acciones.toUpperCase()].map((h, i) => (
                          <th key={i} style={{ padding: '14px 20px', textAlign: 'left', color: '#9ca3af', fontSize: 11, fontWeight: 600, letterSpacing: '0.06em' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {empFilt.length === 0 && <tr><td colSpan={6} style={{ padding: 24, textAlign: 'center', color: '#6b7280' }}>{r.sinResultados}</td></tr>}
                      {empFilt.map(e => (
                        <tr key={e.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.02)', transition: 'background 0.15s' }}
                          onMouseEnter={ev => ev.currentTarget.style.background = 'rgba(0,170,255,0.02)'}
                          onMouseLeave={ev => ev.currentTarget.style.background = 'transparent'}>
                          <td style={{ padding: '14px 20px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                              <div style={{ width: 36, height: 36, borderRadius: '50%', background: ESTADO_COLORS[e.estado]?.avatarBg || 'rgba(255,255,255,0.06)', color: ESTADO_COLORS[e.estado]?.avatarText || '#6b7280', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 12, flexShrink: 0 }}>{e.avatar}</div>
                              <div>
                                <div style={{ color: '#fff', fontWeight: 600, fontSize: 13 }}>{e.nombre}</div>
                                {e.email && <div style={{ color: '#6b7280', fontSize: 10 }}>{e.email}</div>}
                              </div>
                            </div>
                          </td>
                          <td style={{ padding: '14px 20px' }}>
                            <div style={{ color: '#e0e0e0', fontSize: 13 }}>{e.rol}</div>
                            <div style={{ color: '#6b7280', fontSize: 11 }}>{e.departamento}</div>
                          </td>
                          <td style={{ padding: '14px 20px', color: '#00aaff', fontWeight: 700, fontSize: 13 }} className="monto-discreto">{e.salario}</td>
                          <td style={{ padding: '14px 20px' }}>
                            {e.contratoNombre
                              ? <button onClick={() => handleDownloadContract(e)} style={{ fontSize: 11, color: e.rrhhDocumentId ? '#22c55e' : '#f59e0b', background: 'rgba(34,197,94,0.1)', padding: '3px 8px', borderRadius: 10, display: 'flex', alignItems: 'center', gap: 4, width: 'fit-content', border: 'none', cursor: 'pointer' }}><Download size={11} />{e.contratoNombre.substring(0, 14)}{e.contratoNombre.length > 14 ? '…' : ''}</button>
                              : <span style={{ fontSize: 11, color: '#f59e0b' }}>{r.sinArchivo}</span>}
                          </td>
                          <td style={{ padding: '14px 20px' }}>
                            <span style={{ background: ESTADO_COLORS[e.estado]?.bg || 'rgba(255,255,255,0.1)', color: ESTADO_COLORS[e.estado]?.text || '#fff', padding: '4px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700 }}>{e.estado}</span>
                          </td>
                          <td style={{ padding: '14px 20px' }}>
                            <ActionMenu
                              estado={e.estado}
                              onView={() => setPerfilEmp(e)}
                              onEdit={() => setEditEmp(e)}
                              onToggle={() => handleToggle(e.id)}
                              onDelete={() => handleDelete(e.id)}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {currentUser?.role !== 'jefe' && activeTab === 'vacaciones' && <RrhhIdentityDocuments active />}

              {/* VACACIONES */}
              {activeTab === 'vacaciones' && (
                <div style={{ background: '#1a1d2d', borderRadius: 12, border: '1px solid rgba(255,255,255,0.05)', overflow: 'hidden' }}>
                  {vacFilt.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: '#6b7280' }}>{r.sinResultados}</div>}
                  {vacFilt.map(v => (
                    <div key={v.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 24px', borderBottom: '1px solid rgba(255,255,255,0.03)', transition: 'background 0.15s' }}
                      onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.02)'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                        <div style={{ width: 38, height: 38, borderRadius: '50%', background: 'rgba(0,85,255,0.1)', color: '#0055ff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 12 }}>
                          {v.empleado.substring(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}>{v.empleado}</div>
                          <div style={{ color: '#9ca3af', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, marginTop: 3 }}>
                            <CalendarIcon size={12} /> {v.fechas} · {v.dias} días
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        {v.estado === 'pendiente' && currentUser?.role === 'jefe' ? (
                          <>
                            <button onClick={async () => { if (currentUser?.role !== 'jefe') return; const record = await obtenerRrhhEmpresa<Vacacion & Record<string, any>>('vacacionesCliente', v.id, String(activeEmpresaId), currentUser?.role === 'jefe'); if (record && record.empleadoId && empleadosDBTodos.some(emp => emp.id === record.empleadoId)) { await guardarRrhhEmpresa('vacacionesCliente', { ...record, estado: 'aprobado' }, String(activeEmpresaId), currentUser?.role === 'jefe'); await reloadRrhhData(); await registrarAuditoriaRrhh({ actorId: currentUser?.id || currentUser?.email, actorName: currentUser?.nombre, action: 'aprobar_vacaciones', empresaId: activeEmpresaId, recordId: v.id }) } }} style={{ background: 'rgba(34,197,94,0.1)', color: '#22c55e', border: '1px solid rgba(34,197,94,0.3)', padding: '8px 16px', borderRadius: 7, fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}><Check size={14} /> {r.aprobar}</button>
                            <button onClick={async () => { if (currentUser?.role !== 'jefe') return; const record = await obtenerRrhhEmpresa<Vacacion & Record<string, any>>('vacacionesCliente', v.id, String(activeEmpresaId), currentUser?.role === 'jefe'); if (record && record.empleadoId && empleadosDBTodos.some(emp => emp.id === record.empleadoId)) { await guardarRrhhEmpresa('vacacionesCliente', { ...record, estado: 'rechazado' }, String(activeEmpresaId), currentUser?.role === 'jefe'); await reloadRrhhData(); await registrarAuditoriaRrhh({ actorId: currentUser?.id || currentUser?.email, actorName: currentUser?.nombre, action: 'rechazar_vacaciones', empresaId: activeEmpresaId, recordId: v.id }) } }} style={{ background: 'rgba(239,68,68,0.1)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.3)', padding: '8px 16px', borderRadius: 7, fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}><XCircle size={14} /> {r.denegar}</button>
                          </>
                        ) : (
                          <span style={{ color: v.estado === 'aprobado' ? '#22c55e' : '#ef4444', fontSize: 12, fontWeight: 700, background: v.estado === 'aprobado' ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)', padding: '6px 14px', borderRadius: 20, display: 'flex', alignItems: 'center', gap: 6 }}>
                            {v.estado === 'aprobado' ? <CheckCircle2 size={13} /> : <XCircle size={13} />} <span>{v.estado.toUpperCase()}</span>
                          </span>
                        )}
                        <button onClick={async () => { if (currentUser?.role !== 'jefe') return; const record = await obtenerRrhhEmpresa<Vacacion & Record<string, any>>('vacacionesCliente', v.id, String(activeEmpresaId), currentUser?.role === 'jefe'); if (record && record.empleadoId && empleadosDBTodos.some(emp => emp.id === record.empleadoId)) { await eliminarRrhhEmpresa('vacacionesCliente', v.id, String(activeEmpresaId)); await reloadRrhhData(); await registrarAuditoriaRrhh({ actorId: currentUser?.id || currentUser?.email, actorName: currentUser?.nombre, action: 'eliminar_solicitud_vacaciones', empresaId: activeEmpresaId, recordId: v.id }) } }} style={{ background: 'transparent', border: 'none', color: '#4b5563', cursor: 'pointer', padding: 4 }}><Trash2 size={14} /></button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* REFERENCIAS */}
              {activeTab === 'referencias' && (
                <div style={{ background: '#1a1d2d', borderRadius: 12, border: '1px solid rgba(255,255,255,0.05)', overflow: 'hidden' }}>
                  {refFilt.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: '#6b7280' }}>{r.sinResultados}</div>}
                  {refFilt.map(rItem => (
                    <div key={rItem.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 24px', borderBottom: '1px solid rgba(255,255,255,0.03)', transition: 'background 0.15s' }}
                      onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.02)'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                        <div style={{ width: 38, height: 38, background: rItem.estado === 'Verificado' ? 'rgba(34,197,94,0.1)' : 'rgba(245,158,11,0.1)', borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', color: rItem.estado === 'Verificado' ? '#22c55e' : '#f59e0b' }}>
                          <FileText size={18} />
                        </div>
                        <div>
                          <div style={{ color: '#fff', fontWeight: 600, fontSize: 14 }}>{rItem.doc}</div>
                          <div style={{ color: '#6b7280', fontSize: 12, marginTop: 3 }}>{rItem.empleado}</div>
                          {rItem.archNombre && <div style={{ fontSize: 10, color: '#f59e0b', display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }}><Upload size={10} /> Nombre registrado · archivo pendiente: {rItem.archNombre}</div>}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                        <span style={{ color: '#9ca3af', fontSize: 12 }}>{rItem.fecha}</span>
                        <span style={{ color: rItem.estado === 'Verificado' ? '#22c55e' : '#f59e0b', fontSize: 12, fontWeight: 700, background: rItem.estado === 'Verificado' ? 'rgba(34,197,94,0.1)' : 'rgba(245,158,11,0.1)', padding: '4px 12px', borderRadius: 20, cursor: 'pointer' }}
                          onClick={async () => { if (currentUser?.role !== 'jefe') return; const record = await obtenerRrhhEmpresa<Referencia & Record<string, any>>('referenciasCliente', rItem.id, String(activeEmpresaId), currentUser?.role === 'jefe'); if (record && record.empleadoId && empleadosDBTodos.some(emp => emp.id === record.empleadoId)) { await guardarRrhhEmpresa('referenciasCliente', { ...record, estado: rItem.estado === 'Verificado' ? 'Faltante' : 'Verificado', fecha: rItem.estado !== 'Verificado' ? new Date().toLocaleDateString('es-EC') : '-' }, String(activeEmpresaId), currentUser?.role === 'jefe'); await reloadRrhhData(); await registrarAuditoriaRrhh({ actorId: currentUser?.id || currentUser?.email, actorName: currentUser?.nombre, action: rItem.estado === 'Verificado' ? 'marcar_documento_faltante' : 'verificar_documento', empresaId: activeEmpresaId, recordId: rItem.id }) } }}>
                          {rItem.estado === 'Verificado' ? r.verificado : r.faltante}
                        </span>
                        <button onClick={async () => { if (currentUser?.role !== 'jefe') return; const record = await obtenerRrhhEmpresa<Referencia & Record<string, any>>('referenciasCliente', rItem.id, String(activeEmpresaId), currentUser?.role === 'jefe'); if (record && record.empleadoId && empleadosDBTodos.some(emp => emp.id === record.empleadoId)) { await eliminarRrhhEmpresa('referenciasCliente', rItem.id, String(activeEmpresaId), currentUser?.role === 'jefe'); await reloadRrhhData(); await registrarAuditoriaRrhh({ actorId: currentUser?.id || currentUser?.email, actorName: currentUser?.nombre, action: 'eliminar_referencia', empresaId: activeEmpresaId, recordId: rItem.id }) } }} style={{ background: 'transparent', border: 'none', color: '#4b5563', cursor: 'pointer' }}><Trash2 size={14} /></button>
                        <ChevronRight size={14} style={{ color: '#6b7280' }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* ASISTENCIA Y NOVEDADES */}
              {activeTab === 'asistencia' && (
                <div style={{ background: '#1a1d2d', borderRadius: 12, border: '1px solid rgba(255,255,255,0.05)', overflow: 'hidden' }}>
                  {novedadesVisibles.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: '#6b7280' }}>No hay novedades registradas para esta empresa.</div>}
                  {novedadesVisibles.slice().sort((a,b) => b.fechaInicio.localeCompare(a.fechaInicio)).map(item => (
                    <div key={item.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                      <div>
                        <div style={{ color: '#fff', fontWeight: 700, fontSize: 13 }}>{empleadosDBTodos.find(emp => emp.id === item.empleadoId && String(emp.empresaId || '') === String(activeEmpresaId || ''))?.nombre || 'Empleado no disponible'} · {item.tipo.replace('_', ' ')}</div>
                        <div style={{ color: '#9ca3af', fontSize: 11, marginTop: 4 }}>{item.fechaInicio}{item.fechaFin !== item.fechaInicio ? ' — ' + item.fechaFin : ''} · {item.horas} h · {item.motivo}</div>
                        <div style={{ color: item.estado === 'aprobado' ? '#22c55e' : item.estado === 'rechazado' ? '#ef4444' : '#f59e0b', fontSize: 10, marginTop: 4 }}>ESTADO: {item.estado.toUpperCase()}</div>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {item.estado === 'pendiente' && currentUser?.role === 'jefe' && <>
                          <button onClick={async () => { const row = await obtenerRrhhEmpresa<NovedadRrhh & Record<string, any>>('asistenciaNovedades', item.id!, String(activeEmpresaId), currentUser?.role === 'jefe'); if (currentUser?.role === 'jefe' && row && empleadosDBTodos.some(emp => emp.id === row.empleadoId)) { await guardarRrhhEmpresa('asistenciaNovedades', { ...row, estado: 'aprobado', aprobadoPor: currentUser!.id, actualizadoEn: new Date().toISOString() }, String(activeEmpresaId), currentUser?.role === 'jefe'); await reloadRrhhData(); await registrarAuditoriaRrhh({ actorId: currentUser?.id || currentUser?.email, actorName: currentUser?.nombre, action: 'aprobar_novedad', empresaId: activeEmpresaId, recordId: item.id }) } }} style={{ ...IS, width: 'auto', color: '#22c55e', cursor: 'pointer' }}>Aprobar</button>
                          <button onClick={async () => { const row = await obtenerRrhhEmpresa<NovedadRrhh & Record<string, any>>('asistenciaNovedades', item.id!, String(activeEmpresaId), currentUser?.role === 'jefe'); if (currentUser?.role === 'jefe' && row && empleadosDBTodos.some(emp => emp.id === row.empleadoId)) { await guardarRrhhEmpresa('asistenciaNovedades', { ...row, estado: 'rechazado', actualizadoEn: new Date().toISOString() }, String(activeEmpresaId), currentUser?.role === 'jefe'); await reloadRrhhData(); await registrarAuditoriaRrhh({ actorId: currentUser?.id || currentUser?.email, actorName: currentUser?.nombre, action: 'rechazar_novedad', empresaId: activeEmpresaId, recordId: item.id }) } }} style={{ ...IS, width: 'auto', color: '#ef4444', cursor: 'pointer' }}>Rechazar</button>
                        </>}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* NÓMINA LOCALIZADA */}
              {activeTab === 'nomina' && (
                <NominaLocalizada pais={config.pais || 'ecuador'} />
              )}

              {/* CONTABILIZACIÓN AUTÓNOMA DE ROL DE PAGOS */}
              {activeTab === 'asientoNomina' && (
                <ContabilizadorNomina />
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}


// V1: la ruta visible usa exclusivamente el dominio de personal interno del despacho.
export { default } from './RecursosHumanosInterno'
