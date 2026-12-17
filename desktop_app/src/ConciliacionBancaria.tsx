// @ts-nocheck
import { useState, useRef, useEffect } from 'react'
import {
  Upload, Download, CheckCircle2, AlertCircle, Check, AlertTriangle, FileSpreadsheet, Play, Loader2, X, Search, Sparkles
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { clasificarParaConciliacion } from './localAnalyzer'
import { useT } from './context/i18nContext'
import { useFiles } from './context/FilesContext'
import ExcelJS from 'exceljs'
import { db } from './db/database'
import { sqliteRecords } from './db/sqliteRecords'

const usaSQLiteEscritorio = () => typeof window !== 'undefined' && !!(window as any).makiElectron?.db?.records
import { useEmpresas } from './context/EmpresasContext'
import { parsearEstadoCuentaBancario, detectarDuplicadosEntreArchivos, filtrarMovimientosCuentaBancaria, detectarCodigosCuentaBancaria, evaluarCuentaContableUnica, detectarCuentaPadreYSubcuentas } from './services/bankStatementParser'
import { conciliarMovimientos } from './services/bankReconciliationEngine'

// ─── Tipos y Datos ────────────────────────────────────────────────────────────
interface ResumenLecturaArchivo {
  origen: 'Banco' | 'Libro Mayor' | 'Libro Diario local'
  archivo: string
  banco: string
  totalMovimientos: number
  filasLeidas?: number
  filasProcesadas?: number
  filasOmitidas?: number
  filasPendientes?: number
  filasAmbiguas?: number
  movimientosCuentaBanco?: number
  totalDebitosCuentaBanco?: number
  totalCreditosCuentaBanco?: number
  cuentasContablesBanco?: string[]
  totalDebitos: number
  totalCreditos: number
  advertencias: string[]
  controlesSaldo?: Array<{
    hoja?: string
    filaSaldoInicial?: number
    filaSaldoFinal?: number
    saldoInicial?: number
    saldoFinal?: number
    resultado: { estado: 'correcto' | 'requiere_revision' | 'no_verificable'; totalCreditos: number; totalDebitos: number; saldoFinalCalculado?: number; diferencia?: number; motivo: string }
  }>
}

interface MatchResult {
  id: string
  comprobanteBanco: string
  comprobanteContable: string
  fechaBanco: string
  fechaContable: string
  descripcion: string
  monto: number
  cuentaCodigo?: string
  estado: 'perfecto' | 'parcial' | 'no_registrado'
  detalles: string
  esGastoBancario?: boolean
  comprobantesContables?: string[]
  /** Archivos de extracto que aportan los movimientos de esta coincidencia. */
  archivosBanco?: string[]
  /** Archivos de Libro Mayor que aportan los asientos de esta coincidencia. */
  archivosContables?: string[]
  revisadoManualmente?: boolean
  ignorado?: boolean
}

const fmtMonto = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('es-EC', { minimumFractionDigits: 2 })}`

// ─── Componentes auxiliares ───────────────────────────────────────────────────
function FileDropZone({ title, files, setFiles, accept = ".csv,.xlsx,.xls,.pdf" }: { title: string, files: File[], setFiles: (f: File[]) => void, accept?: string }) {
  const t = useT()
  const c = t.conciliacion
  const [isDrag, setIsDrag] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDrag(false)
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      setFiles([...files, ...Array.from(e.dataTransfer.files)])
    }
  }

  const handleRemove = (e: React.MouseEvent, index: number) => {
    e.stopPropagation()
    const newFiles = [...files]
    newFiles.splice(index, 1)
    setFiles(newFiles)
  }

  return (
    <div
      onDragOver={e => { e.preventDefault(); setIsDrag(true) }}
      onDragLeave={() => setIsDrag(false)}
      onDrop={handleDrop}
      onClick={() => inputRef.current?.click()}
      style={{
        flex: 1, minHeight: 220, borderRadius: 16, border: `2px dashed ${isDrag ? '#00aaff' : files.length > 0 ? 'rgba(34,197,94,0.4)' : 'rgba(255,255,255,0.1)'}`,
        background: isDrag ? 'rgba(0,170,255,0.05)' : files.length > 0 ? 'rgba(34,197,94,0.05)' : 'rgba(15,17,26,0.5)',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'all 0.2s', position: 'relative', padding: 20
      }}
    >
      <input type="file" ref={inputRef} style={{ display: 'none' }} multiple accept={accept} onChange={e => { if (e.target.files?.length) setFiles([...files, ...Array.from(e.target.files)]) }} />
      
      {files.length > 0 ? (
        <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} style={{ width: '100%' }}>
          <div style={{ textAlign: 'center', marginBottom: 12, color: '#22c55e', fontWeight: 700 }}>
            {files.length} Documentos cargados
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 120, overflowY: 'auto', paddingRight: 5 }}>
            {files.map((f, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(0,0,0,0.2)', padding: '6px 12px', borderRadius: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden' }}>
                  <FileSpreadsheet size={16} color="#22c55e" />
                  <span style={{ color: '#fff', fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 150 }}>{f.name}</span>
                </div>
                <button onClick={(e) => handleRemove(e, i)} style={{ background: 'transparent', border: 'none', color: '#ff6b6b', cursor: 'pointer', padding: 4 }}>
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
          <div style={{ textAlign: 'center', marginTop: 12, fontSize: 11, color: '#9ca3af' }}>Clic o arrastra para añadir más</div>
        </motion.div>
      ) : (
        <>
          <div style={{ width: 64, height: 64, borderRadius: 32, background: 'rgba(255,255,255,0.05)', color: '#6b7280', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
            <Upload size={28} />
          </div>
          <h3 style={{ color: '#e0e0e0', fontWeight: 700, fontSize: 15, marginBottom: 8, textAlign: 'center' }}>{title}</h3>
          <p style={{ color: '#6b7280', fontSize: 12, textAlign: 'center', maxWidth: 200 }}>{c.arrastraArchivo} (Múltiples permitidos)</p>
          <div style={{ marginTop: 12, fontSize: 10, color: '#4b5563', fontWeight: 700, letterSpacing: '0.1em' }}>PDF, CSV, EXCEL</div>
        </>
      )}
    </div>
  )
}

// ─── Módulo Principal ─────────────────────────────────────────────────────────
export default function ConciliacionBancaria() {
  const t = useT()
  const c = t.conciliacion
  const { files, clearCategory } = useFiles()
  const { activeEmpresaId } = useEmpresas()

  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [filesBanco, setFilesBanco] = useState<File[]>([])
  const [filesContable, setFilesContable] = useState<File[]>([])
  
  // ─── LÓGICA DE INGESTA DESDE EL CONTEXTO ───
  useEffect(() => {
    let changed = false
    if (files.bancoCruce.length > 0) {
      setFilesBanco(prev => [...prev, ...files.bancoCruce])
      clearCategory('bancoCruce')
      changed = true
    }
    if (files.contableCruce.length > 0) {
      setFilesContable(prev => [...prev, ...files.contableCruce])
      clearCategory('contableCruce')
      changed = true
    }
  }, [files.bancoCruce, files.contableCruce, clearCategory])
  const [progress, setProgress] = useState(0)
  const [isAgentScanning, setIsAgentScanning] = useState(false)
  const [resultados, setResultados] = useState<MatchResult[]>([])
  const [advertenciasLectura, setAdvertenciasLectura] = useState<string[]>([])
  const [resumenLecturaArchivos, setResumenLecturaArchivos] = useState<ResumenLecturaArchivo[]>([])
  const dirInputRef = useRef<HTMLInputElement>(null)

  const handleAgentScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setIsAgentScanning(true)
    const scannedFiles = e.target.files
    if (!scannedFiles || scannedFiles.length === 0) { setIsAgentScanning(false); return }

    try {
      const { banco, contable } = await clasificarParaConciliacion(Array.from(scannedFiles))
      if (banco) setFilesBanco(prev => [...prev, banco])
      if (contable) setFilesContable(prev => [...prev, contable])

      if (!banco && !contable) {
        alert(c.alertaSinArchivos)
      }
    } catch (err: any) {
      alert(`${c.alertaErrorScan} ${err.message}`)
    } finally {
      setIsAgentScanning(false)
    }
  }

  const handleResolve = (id: string) => {
    // La revisión humana no convierte una diferencia en coincidencia exacta.
    // Conservamos el estado matemático y registramos la revisión por separado.
    setResultados(prev => prev.map(r => r.id === id
      ? { ...r, revisadoManualmente: true }
      : r))
  }

  const handleDelete = (id: string) => {
    // Ignorar no elimina el movimiento: se conserva para auditoría y puede restaurarse.
    setResultados(prev => prev.map(r => r.id === id ? { ...r, ignorado: !r.ignorado } : r))
  }

  // ─── Funciones de Normalización Matemática ───
  const parseDateToTime = (dateStr: string) => {
    const parts = dateStr.split(/[-/]/)
    if (parts.length === 3) {
      // YYYY-MM-DD
      if (parts[0].length === 4) return new Date(`${parts[0]}-${parts[1]}-${parts[2]}T00:00:00`).getTime()
      // DD-MM-YYYY
      return new Date(`${parts[2]}-${parts[1]}-${parts[0]}T00:00:00`).getTime() 
    }
    return 0
  }

  // Análisis real: Motor Heurístico Matemático y Multi-Archivo
  const handleAnalyze = async () => {
    if (filesBanco.length === 0) return
    if (!activeEmpresaId) {
      alert('Selecciona una empresa antes de ejecutar la conciliación bancaria.')
      return
    }
    setStep(2)
    setResultados([])
    setProgress(0)
    setAdvertenciasLectura([])
    setResumenLecturaArchivos([])
    const tick = setInterval(() => setProgress(p => Math.min(p + 8, 85)), 300)
    let nuevosResultados: MatchResult[] = []

    try {
      // 1. El estado de cuenta se lee con el parser estructurado (PDF/CSV/Excel/TXT).
      // No se usa extracción de texto plano como respaldo para evitar importes ambiguos.

      // Leer todos los archivos del Libro Mayor de forma independiente.
      // Un archivo dañado no debe descartar los movimientos válidos de otros.
      let movimientosContablesBD: any[] | null = null
      let movimientosContablesArchivo: any[] | null = null
      const advertenciasLecturaContable: string[] = []
      const resumenLecturaNuevos: ResumenLecturaArchivo[] = []

      // La cuenta bancaria se identifica por nombre y tipo en el plan de la empresa.
      // Los dos semilleros históricos del proyecto asignan códigos distintos a Bancos;
      // no se debe asumir que 1.1.02 o 1.1.03 es universal.
      const targetEmpresaId = String(activeEmpresaId)
      const cuentasPlanEmpresa = usaSQLiteEscritorio()
        ? await sqliteRecords.list<any>('cuentasContables', targetEmpresaId)
        : await db.cuentasContables
            .where('empresaId')
            .equals(targetEmpresaId)
            .toArray()
      const codigosCuentaBancaria = detectarCodigosCuentaBancaria(cuentasPlanEmpresa)
      if (codigosCuentaBancaria.length === 0) {
        throw new Error(
          'No se identificó ninguna cuenta bancaria en el plan contable de la empresa. ' +
          'Verifica que exista una cuenta de tipo Activo con nombre Bancos, Banco o Cuenta bancaria. ' +
          'No se utilizará un código fijo para evitar conciliar Cuentas por Cobrar u otra cuenta por error.'
        )
      }
      const esCodigoCuentaBancaria = (valor: string) => {
        const codigo = String(valor || '').trim().match(/^\d+(?:\.\d+)+/)?.[0] || ''
        return codigosCuentaBancaria.some(base => codigo === base || codigo.startsWith(base + '.'))
      }

      if (filesContable.length > 0) {
        movimientosContablesArchivo = []
        for (const [fileIndex, file] of filesContable.entries()) {
          try {
            const resultadoLibro = await parsearEstadoCuentaBancario(file, 'libro')
            resumenLecturaNuevos.push({
              origen: 'Libro Mayor',
              archivo: file.name,
              banco: resultadoLibro.banco,
              totalMovimientos: resultadoLibro.totalMovimientos,
              filasLeidas: resultadoLibro.filasLeidas,
              filasProcesadas: resultadoLibro.filasProcesadas,
              filasOmitidas: resultadoLibro.filasOmitidas,
              filasPendientes: resultadoLibro.filasPendientes,
              filasAmbiguas: resultadoLibro.filasAmbiguas,
              totalDebitos: resultadoLibro.totalDebitos,
              totalCreditos: resultadoLibro.totalCreditos,
              advertencias: resultadoLibro.advertencias || [],
            })
            if (!resultadoLibro.ok || resultadoLibro.movimientos.length === 0) {
              const detalle = resultadoLibro.advertencias?.join(' ') || 'No se reconocieron filas de movimientos.'
              advertenciasLecturaContable.push(file.name + ': ' + detalle)
              continue
            }

            // Un Libro Mayor completo contiene muchas cuentas. Solo se concilian
            // movimientos de las cuentas bancarias identificadas en el plan de la empresa; nunca se mezclan
            // cuentas por cobrar, proveedores, ingresos, gastos u otras.
            const filtradoCuenta = filtrarMovimientosCuentaBancaria(resultadoLibro.movimientos, codigosCuentaBancaria)
            if (filtradoCuenta.sinCodigo === resultadoLibro.movimientos.length) {
              advertenciasLecturaContable.push(
                file.name + ': no se detectó una columna Código de cuenta/Cuenta contable. ' +
                'No se importó para evitar mezclar cuentas ajenas a Bancos. ' +
                'Incluye el código de cuenta en el Libro Mayor.'
              )
              continue
            }
            const movimientosBancoLibro = filtradoCuenta.movimientos
            resumenLecturaNuevos[resumenLecturaNuevos.length - 1].movimientosCuentaBanco = movimientosBancoLibro.length
            resumenLecturaNuevos[resumenLecturaNuevos.length - 1].totalDebitosCuentaBanco = filtradoCuenta.totalDebitos
            resumenLecturaNuevos[resumenLecturaNuevos.length - 1].totalCreditosCuentaBanco = filtradoCuenta.totalCreditos
            resumenLecturaNuevos[resumenLecturaNuevos.length - 1].cuentasContablesBanco = filtradoCuenta.cuentas
            if (filtradoCuenta.excluidos > 0) {
              advertenciasLecturaContable.push(
                file.name + ': se excluyeron ' + filtradoCuenta.excluidos +
                ' filas que no pertenecen a las cuentas bancarias (' + codigosCuentaBancaria.join(', ') + ') ni sus subcuentas; ' +
                filtradoCuenta.sinCodigo + ' no tenían código de cuenta.'
              )
            }
            if (movimientosBancoLibro.length === 0) {
              advertenciasLecturaContable.push(
                file.name + ': se detectaron códigos contables, pero no contiene movimientos de las cuentas bancarias (' + codigosCuentaBancaria.join(', ') + ') ni sus subcuentas.'
              )
              continue
            }
            movimientosBancoLibro.forEach(movimiento => {
              movimientosContablesArchivo!.push({
                archivoOrigen: `${file.name} (#${fileIndex + 1})`,
                linea: movimiento.fecha + ' ' + movimiento.referencia + ' ' + movimiento.descripcion + ' ' + movimiento.monto,
                fechaRaw: movimiento.fecha,
                fechaTime: parseDateToTime(movimiento.fecha),
                montoNum: movimiento.monto,
                desc: movimiento.descripcion,
                comprobante: movimiento.referencia,
                cuentaCodigo: movimiento.cuentaCodigo
              })
            })
          } catch (error: any) {
            const mensaje = error?.message || 'No se pudo leer el archivo.'
            advertenciasLecturaContable.push(file.name + ': ' + mensaje)
            resumenLecturaNuevos.push({
              origen: 'Libro Mayor',
              archivo: file.name,
              banco: 'No detectado',
              totalMovimientos: 0,
              totalDebitos: 0,
              totalCreditos: 0,
              advertencias: [mensaje],
            })
          }
        }

        if (movimientosContablesArchivo.length === 0) {
          throw new Error(
            'No se pudo leer ningún archivo del Libro Mayor. ' +
            advertenciasLecturaContable.join(' ')
          )
        }
      } else {
        // Solo se leen asientos asentados de la empresa activa y sus cuentas bancarias del plan contable.
        const asientosEmpresa = usaSQLiteEscritorio()
          ? await sqliteRecords.list<any>('asientosContables', targetEmpresaId)
          : await db.asientosContables
              .where('empresaId')
              .equals(targetEmpresaId)
              .toArray()

        movimientosContablesBD = asientosEmpresa
          .filter(a => a.estado === 'asentado')
          .flatMap(a => (a.lineas || [])
            .filter(linea => {
              const codigoCuenta = String(linea.cuentaCodigo || '').trim()
              return esCodigoCuentaBancaria(codigoCuenta)
            })
            .map(linea => {
              const debe = Number(linea.debe) || 0
              const haber = Number(linea.haber) || 0
              const montoNum = Math.round((debe - haber) * 100) / 100
              if (!montoNum) return null
              return {
                linea: `${a.fecha} ${a.documentoRef || a.id || 'ASIENTO'} ${a.descripcion} ${montoNum}`,
                fechaRaw: String(a.fecha || ''),
                fechaTime: parseDateToTime(String(a.fecha || '')),
                montoNum,
                desc: String(a.descripcion || 'Movimiento contable').slice(0, 100),
                // Mantener la referencia real del comprobante. No añadir sufijos
                // por posición: eso impide cruzarla con la referencia del banco.
                comprobante: String(a.documentoRef || a.id || 'ASIENTO'),
                cuentaCodigo: String(linea.cuentaCodigo || '').trim()
              }
            })
            .filter(Boolean))

        const movimientosLibroLocal = movimientosContablesBD
        resumenLecturaNuevos.push({
          origen: 'Libro Diario local',
          archivo: 'Base de datos · cuentas bancarias ' + codigosCuentaBancaria.join(', '),
          banco: 'Plan contable de la empresa',
          totalMovimientos: movimientosLibroLocal.length,
          movimientosCuentaBanco: movimientosLibroLocal.length,
          totalDebitos: Math.round(movimientosLibroLocal.filter(item => item.montoNum < 0).reduce((suma, item) => suma + Math.abs(item.montoNum), 0) * 100) / 100,
          totalCreditos: Math.round(movimientosLibroLocal.filter(item => item.montoNum > 0).reduce((suma, item) => suma + item.montoNum, 0) * 100) / 100,
          advertencias: movimientosLibroLocal.length === 0
            ? ['No hay movimientos asentados en las cuentas bancarias detectadas (' + codigosCuentaBancaria.join(', ') + '). Revisa el Libro Mayor y los códigos de cuenta.']
            : [],
        })
        if (movimientosLibroLocal.length === 0) {
          advertenciasLecturaContable.push('La base local no contiene movimientos asentados en las cuentas bancarias detectadas (' + codigosCuentaBancaria.join(', ') + ') ni sus subcuentas.')
        }
      }

      clearInterval(tick)
      setProgress(100)

      const parsedBanco: any[] = []
      const advertenciasLecturaBanco: string[] = []

      for (const [fileIndex, file] of filesBanco.entries()) {
        try {
          const res = await parsearEstadoCuentaBancario(file, 'banco')
          resumenLecturaNuevos.push({
            origen: 'Banco',
            archivo: file.name,
            banco: res.banco,
            totalMovimientos: res.totalMovimientos,
            filasLeidas: res.filasLeidas,
            filasProcesadas: res.filasProcesadas,
            filasOmitidas: res.filasOmitidas,
            filasPendientes: res.filasPendientes,
            filasAmbiguas: res.filasAmbiguas,
            totalDebitos: res.totalDebitos,
            totalCreditos: res.totalCreditos,
            advertencias: res.advertencias || [],
            controlesSaldo: res.controlesSaldo,
          })
          if (res.advertencias?.length) {
            advertenciasLecturaBanco.push(file.name + ': ' + res.advertencias.join(' '))
          }
          if (res.ok && res.movimientos.length > 0) {
            res.movimientos.forEach(movimiento => {
              parsedBanco.push({
                archivoOrigen: `${file.name} (#${fileIndex + 1})`,
                linea: `${movimiento.fecha} ${movimiento.referencia} ${movimiento.descripcion} ${movimiento.monto}`,
                fechaRaw: movimiento.fecha,
                fechaTime: parseDateToTime(movimiento.fecha),
                montoNum: movimiento.monto,
                desc: movimiento.descripcion,
                comprobante: movimiento.referencia,
                esGastoBancario: movimiento.esGastoBancario
              })
            })
          } else if (!res.advertencias?.length) {
            advertenciasLecturaBanco.push(file.name + ': no se detectaron movimientos legibles.')
          }
        } catch (error: any) {
          const mensaje = error?.message || 'No se pudo leer el archivo.'
          advertenciasLecturaBanco.push(file.name + ': ' + mensaje)
          resumenLecturaNuevos.push({
            origen: 'Banco',
            archivo: file.name,
            banco: 'No detectado',
            totalMovimientos: 0,
            totalDebitos: 0,
            totalCreditos: 0,
            advertencias: [mensaje],
          })
        }
      }

      // No mezclar extractos de bancos distintos en una sola conciliación:
      // el Libro Mayor solo identifica cuentas contables, no permite inferir
      // de forma segura qué banco corresponde a cada subcuenta.
      const bancosIdentificados = [...new Set(
        resumenLecturaNuevos
          .filter(item => item.origen === 'Banco')
          .map(item => String(item.banco || '').trim())
          .filter(banco => banco && banco !== 'Extracto Bancario General' && banco !== 'No detectado')
      )]
      if (bancosIdentificados.length > 1) {
        const advertencia = 'Se detectaron varios bancos (' + bancosIdentificados.join(', ') + '). La conciliación conjunta se detuvo para evitar cruzar movimientos de bancos distintos. Procesa cada banco por separado hasta asociar explícitamente cada cuenta bancaria con su subcuenta del Libro Mayor.'
        setAdvertenciasLectura([...advertenciasLecturaBanco, ...advertenciasLecturaContable, advertencia])
        setResumenLecturaArchivos(resumenLecturaNuevos)
        setResultados([])
        alert(advertencia)
        setStep(1)
        return
      }

      advertenciasLecturaBanco.push(...detectarDuplicadosEntreArchivos(parsedBanco, 'Estados de cuenta bancarios'))
      advertenciasLecturaContable.push(...detectarDuplicadosEntreArchivos(movimientosContablesArchivo || [], 'Archivos del Libro Mayor'))
      setAdvertenciasLectura([...advertenciasLecturaBanco, ...advertenciasLecturaContable])
      setResumenLecturaArchivos(resumenLecturaNuevos)

      const parsedContable = movimientosContablesBD !== null
        ? movimientosContablesBD
        : (movimientosContablesArchivo || [])

      // Cada extracto debe quedar asociado explícitamente a una subcuenta
      // cuando el Libro Mayor contiene más de una. Nunca inferir la cuenta
      // bancaria a partir del nombre del banco, del importe o de la referencia.
      const validacionCuentaContable = evaluarCuentaContableUnica(parsedContable)
      const existeCuentaPadreYSubcuentas = detectarCuentaPadreYSubcuentas(validacionCuentaContable.cuentas)
      if (existeCuentaPadreYSubcuentas) {
        throw new Error(
          'El Libro Mayor contiene movimientos tanto en una cuenta bancaria padre como en sus subcuentas. ' +
          'No se puede saber si la cuenta padre es un resumen o contiene asientos propios; separa o depura el Libro Mayor antes de conciliar para evitar duplicar movimientos.'
        )
      }
      if (validacionCuentaContable.cuentas.length > 1) {
        const cuentasDisponibles = [...validacionCuentaContable.cuentas].sort()
        const archivosExtracto = [...new Set(parsedBanco.map(item => item.archivoOrigen).filter(Boolean))]
        const asignaciones = new Map<string, string>()
        for (const archivo of archivosExtracto) {
          const opciones = cuentasDisponibles.map((codigo, indice) => (indice + 1) + '. ' + codigo).join('\n')
          const respuesta = window.prompt(
            'ASOCIAR EXTRACTO A SUBCUENTA\n\nArchivo: ' + archivo +
            '\n\nSelecciona la subcuenta del Libro Mayor para este extracto.\n' + opciones +
            '\n\nEscribe únicamente el número. Si no conoces la cuenta, pulsa Cancelar; no se ejecutará la conciliación.'
          )
          if (respuesta === null) {
            throw new Error('Asociación de subcuentas cancelada. No se ejecutó ninguna conciliación.')
          }
          const indice = Number(respuesta.trim()) - 1
          if (!Number.isInteger(indice) || indice < 0 || indice >= cuentasDisponibles.length) {
            throw new Error('Selección inválida para el archivo ' + archivo + '. No se ejecutó la conciliación.')
          }
          asignaciones.set(archivo, cuentasDisponibles[indice])
        }
        if (asignaciones.size !== archivosExtracto.length || archivosExtracto.length === 0) {
          throw new Error('No se pudo asociar cada extracto a una subcuenta. No se ejecutó la conciliación.')
        }
        parsedBanco.forEach(movimiento => {
          const cuentaAsignada = asignaciones.get(movimiento.archivoOrigen)
          if (!cuentaAsignada) throw new Error('Falta la subcuenta del extracto ' + movimiento.archivoOrigen + '.')
          movimiento.cuentaCodigo = cuentaAsignada
        })
        advertenciasLecturaBanco.push(
          'Asociación manual aplicada por archivo: ' +
          [...asignaciones.entries()].map(([archivo, cuenta]) => archivo + ' → ' + cuenta).join('; ') +
          '. Verifica esta relación con el contador antes de aprobar la conciliación.'
        )
      } else if (validacionCuentaContable.cuentas.length === 1) {
        // Si el Libro Mayor contiene una sola cuenta bancaria, asociarla al
        // extracto completo para conservarla en el resultado y en los ajustes.
        const cuentaUnica = validacionCuentaContable.cuentas[0]
        parsedBanco.forEach(movimiento => { movimiento.cuentaCodigo = cuentaUnica })
      } else if (!validacionCuentaContable.esUnica) {
        const advertencia = 'No se pudo identificar una subcuenta bancaria contable válida. No se ejecutó la conciliación.'
        setAdvertenciasLectura([...advertenciasLecturaBanco, ...advertenciasLecturaContable, advertencia])
        setResumenLecturaArchivos(resumenLecturaNuevos)
        setResultados([])
        alert(advertencia)
        setStep(1)
        return
      }

      // Refrescar advertencias después de la asociación manual para que
      // el contador pueda ver qué subcuenta se asignó a cada extracto.
      setAdvertenciasLectura([...advertenciasLecturaBanco, ...advertenciasLecturaContable])

      if (parsedBanco.length === 0) {
        setResultados([])
        const detalle = advertenciasLecturaBanco.length
          ? '\n' + advertenciasLecturaBanco.join('\n')
          : ''
        alert('No se pudo extraer ningún movimiento del estado de cuenta. No se generó una conciliación para evitar resultados incorrectos.' + detalle + '\nSi el PDF es una imagen escaneada, todavía requiere OCR.')
        setStep(1)
        return
      }

        // 3. Ejecutar motor determinista de conciliación (monto, fecha y referencia).
      nuevosResultados = conciliarMovimientos(parsedBanco, parsedContable, {
        toleranciaDias: 3,
        toleranciaMonto: 0.01
      })

      if (nuevosResultados.length === 0) {
        setResultados([])
        alert('No se detectaron movimientos bancarios válidos. Comprueba que el PDF tenga texto legible o que el CSV/Excel incluya fecha e importe.')
        setStep(1)
        return
      }

      setResultados(nuevosResultados)
      setTimeout(() => setStep(3), 400)
    } catch (err: any) {
      clearInterval(tick)
      setResultados([])
      alert(`${c.alertaErrorAnalisis} ${err.message}`)
      setStep(1)
    }
  }

  const [gastosAsentadosNotif, setGastosAsentadosNotif] = useState<string | null>(null)
  const [isAsentando, setIsAsentando] = useState(false)

  // ─── Auto-contabilización segura de cargos bancarios identificados ──────────
  const normalizarFechaAsiento = (fecha: string) => {
    if (!fecha || fecha === '---') throw new Error('El movimiento no tiene fecha válida.')
    if (/^\d{4}-\d{2}-\d{2}/.test(fecha)) return fecha.slice(0, 10)
    const partes = fecha.split(/[/-]/)
    if (partes.length === 3) {
      const anio = partes[2].length === 2 ? '20' + partes[2] : partes[2]
      return anio + '-' + partes[1].padStart(2, '0') + '-' + partes[0].padStart(2, '0')
    }
    throw new Error('Formato de fecha no reconocido: ' + fecha)
  }

  const obtenerCuentasParaGastoBancario = async (empresaId: string, item: MatchResult) => {
    const cuentas = usaSQLiteEscritorio()
      ? await sqliteRecords.list<any>('cuentasContables', empresaId)
      : await db.cuentasContables.where('empresaId').equals(empresaId).toArray()
    const codigosBanco = detectarCodigosCuentaBancaria(cuentas)
    const codigoMovimiento = String(item.cuentaCodigo || '').trim().match(/^\d+(?:\.\d+)+/)?.[0] || ''
    const cuentaBanco = codigoMovimiento
      ? cuentas.find(cuenta => String(cuenta.codigo) === codigoMovimiento && cuenta.tipo === 'activo')
      : (codigosBanco.length === 1
          ? cuentas.find(cuenta => String(cuenta.codigo) === codigosBanco[0])
          : undefined)
    const descripcionNorm = String(item.descripcion || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    const cuentaGasto = cuentas.find(cuenta => {
      if (cuenta.tipo !== 'gasto') return false
      const nombre = String(cuenta.nombre || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      return descripcionNorm.includes('comision')
        ? nombre.includes('comision')
        : /(gastos? bancarios?|servicios? bancarios?|mantenimiento.*banc)/.test(nombre)
    })
    if (!cuentaBanco || !cuentaGasto) {
      throw new Error(
        'No se pudo determinar una cuenta bancaria y una cuenta de gasto bancaria específicas para este movimiento. ' +
        'Verifica el código de cuenta del extracto y configura una cuenta de gasto para comisiones/servicios bancarios. ' +
        'No se contabilizará automáticamente en una cuenta genérica.'
      )
    }
    return { cuentaBanco, cuentaGasto }
  }

  // Identificador determinista para que dos clics/ventanas simultáneas no
  // puedan insertar el mismo ajuste bancario con IDs distintos.
  const generarIdAsiento = (empresaId: string, fecha: string, referencia: string, monto: number) => {
    const source = [empresaId, fecha, referencia, monto.toFixed(2)].join('|')
    let first = 2166136261
    let second = 2246822519
    for (let index = 0; index < source.length; index++) {
      const code = source.charCodeAt(index)
      first = Math.imul(first ^ code, 16777619)
      second = Math.imul(second ^ (code + index), 3266489917)
    }
    return 'AJUSTE-BANCO-' + (first >>> 0).toString(16) + (second >>> 0).toString(16)
  }

  const crearDatosAsientoBancario = async (item: MatchResult, empresaId: string) => {
    if (!item.esGastoBancario || item.monto >= 0) {
      throw new Error('Solo se pueden contabilizar cargos bancarios identificados por el analizador.')
    }
    const montoAbs = Math.round(Math.abs(item.monto) * 100) / 100
    if (!montoAbs) throw new Error('El importe del movimiento no es válido.')
    const fechaAsiento = normalizarFechaAsiento(item.fechaBanco)
    const { cuentaBanco, cuentaGasto } = await obtenerCuentasParaGastoBancario(empresaId, item)
    const referencia = item.comprobanteBanco && item.comprobanteBanco !== '---'
      ? item.comprobanteBanco
      : 'ND-AUTO-' + item.id

    return {
      id: generarIdAsiento(empresaId, fechaAsiento, referencia, montoAbs),
      empresaId,
      fecha: fechaAsiento,
      descripcion: 'AJUSTE BANCARIO: ' + item.descripcion + ' (' + referencia + ')',
      documentoRef: referencia,
      lineas: [
        {
          cuentaId: String(cuentaGasto.id || cuentaGasto.codigo),
          cuentaCodigo: cuentaGasto.codigo,
          cuentaNombre: cuentaGasto.nombre,
          debe: montoAbs,
          haber: 0
        },
        {
          cuentaId: String(cuentaBanco.id || cuentaBanco.codigo),
          cuentaCodigo: cuentaBanco.codigo,
          cuentaNombre: cuentaBanco.nombre,
          debe: 0,
          haber: montoAbs
        }
      ],
      total: montoAbs,
      estado: 'asentado' as const
    }
  }

  const asientoBancarioYaExiste = async (empresaId: string, fecha: string, referencia: string, monto: number) => {
    const coincide = (asiento: any) =>
      asiento.fecha === fecha &&
      asiento.documentoRef === referencia &&
      Math.abs(Number(asiento.total || 0) - monto) < 0.005 &&
      String(asiento.descripcion || '').startsWith('AJUSTE BANCARIO:')
    if (usaSQLiteEscritorio()) {
      return (await sqliteRecords.list<any>('asientosContables', empresaId)).find(coincide) || null
    }
    return db.asientosContables.where('empresaId').equals(empresaId).filter(coincide).first()
  }

  const handleCrearAsientoGastoBancario = async (item: MatchResult) => {
    try {
      if (!activeEmpresaId) throw new Error('Selecciona una empresa antes de contabilizar.')
      const empresaId = String(activeEmpresaId)
      const datos = await crearDatosAsientoBancario(item, empresaId)
      // Comprobar duplicado y guardar en una sola transacción para evitar que
      // dos clics simultáneos creen el mismo ajuste bancario.
      const guardado = usaSQLiteEscritorio()
        ? await (async () => {
            const duplicado = await asientoBancarioYaExiste(empresaId, datos.fecha, datos.documentoRef, datos.total)
            if (duplicado) return { duplicado }
            await sqliteRecords.add('asientosContables', datos, empresaId)
            return { duplicado: null }
          })()
        : await db.transaction('rw', db.asientosContables, async () => {
            const duplicado = await asientoBancarioYaExiste(empresaId, datos.fecha, datos.documentoRef, datos.total)
            if (duplicado) return { duplicado }
            await db.asientosContables.add(datos)
            return { duplicado: null }
          })
      if (guardado.duplicado) {
        setResultados(prev => prev.map(r => r.id === item.id ? {
          ...r,
          estado: 'parcial',
          comprobanteContable: guardado.duplicado!.documentoRef || item.comprobanteBanco,
          detalles: 'Ya existe un asiento bancario automático con fecha, referencia e importe idénticos; no se duplicó.'
        } : r))
        alert('Este movimiento ya tiene un asiento bancario registrado. No se creó un duplicado.')
        return
      }

      setResultados(prev => prev.map(r => r.id === item.id ? {
        ...r,
        estado: 'parcial',
        comprobanteContable: datos.documentoRef,
        detalles: 'Asiento creado en Diario; pendiente de volver a ejecutar la conciliación para confirmar el cruce bancario.'
      } : r))

      window.dispatchEvent(new CustomEvent('maki_db_reload', { detail: { source: 'conciliacion_bancaria_item' } }))
      setGastosAsentadosNotif('Asiento creado con las cuentas contables de esta empresa y partida doble balanceada.')
      setTimeout(() => setGastosAsentadosNotif(null), 5000)
    } catch (err: any) {
      alert('No se pudo contabilizar el movimiento: ' + err.message)
    }
  }

  const handleAutoAsentarGastosBancarios = async () => {
    const gastosFaltantes = resultados.filter(r =>
      !r.ignorado && r.estado === 'no_registrado' && r.monto < 0 && r.esGastoBancario === true
    )
    if (gastosFaltantes.length === 0) {
      alert('No hay comisiones o cargos bancarios identificados pendientes de contabilizar.')
      return
    }
    if (!activeEmpresaId) {
      alert('Selecciona una empresa antes de contabilizar.')
      return
    }

    setIsAsentando(true)
    try {
      const empresaId = String(activeEmpresaId)
      let creados = 0
      let duplicados = 0
      const referenciasContables = new Map<string, string>()
      const idsCreados = new Set<string>()

      if (usaSQLiteEscritorio()) {
        // Se calcula todo primero y se inserta en una única transacción SQLite.
        // La lista local también evita duplicados entre movimientos del mismo lote.
        const existentes = await sqliteRecords.list<any>('asientosContables', empresaId)
        const pendientes: any[] = []
        const coincide = (a: any, b: any) =>
          a.fecha === b.fecha &&
          a.documentoRef === b.documentoRef &&
          Math.abs(Number(a.total || 0) - Number(b.total || 0)) < 0.005 &&
          String(a.descripcion || '').startsWith('AJUSTE BANCARIO:')
        for (const item of gastosFaltantes) {
          const datos = await crearDatosAsientoBancario(item, empresaId)
          const duplicado = [...existentes, ...pendientes].find(a => coincide(a, datos))
          if (duplicado) {
            duplicados++
            referenciasContables.set(item.id, duplicado.documentoRef || datos.documentoRef)
            continue
          }
          pendientes.push(datos)
          creados++
          idsCreados.add(item.id)
          referenciasContables.set(item.id, datos.documentoRef)
        }
        if (pendientes.length) await sqliteRecords.addMany('asientosContables', pendientes, empresaId)
      } else {
        await db.transaction('rw', db.asientosContables, db.cuentasContables, async () => {
          for (const item of gastosFaltantes) {
            const datos = await crearDatosAsientoBancario(item, empresaId)
            const duplicado = await asientoBancarioYaExiste(empresaId, datos.fecha, datos.documentoRef, datos.total)
            if (duplicado) {
              duplicados++
              referenciasContables.set(item.id, duplicado.documentoRef || datos.documentoRef)
              continue
            }
            await db.asientosContables.add(datos)
            creados++
            idsCreados.add(item.id)
            referenciasContables.set(item.id, datos.documentoRef)
          }
        })
      }

      setResultados(prev => prev.map(r => {
        const referenciaContable = referenciasContables.get(r.id)
        if (!referenciaContable) return r
        const yaExistia = !idsCreados.has(r.id)
        return {
          ...r,
          estado: 'parcial',
          comprobanteContable: referenciaContable,
          detalles: yaExistia
            ? 'El asiento automático ya existía con fecha, referencia e importe idénticos; no se duplicó.'
             : 'Asiento creado en Diario; pendiente de volver a ejecutar la conciliación para confirmar el cruce bancario.'
        }
      }))

      window.dispatchEvent(new CustomEvent('maki_db_reload', { detail: { source: 'conciliacion_bancaria' } }))
      setGastosAsentadosNotif(
        creados + ' asiento(s) creados.' + (duplicados ? ' ' + duplicados + ' movimiento(s) ya existían y no se duplicaron.' : '')
      )
      setTimeout(() => setGastosAsentadosNotif(null), 6000)
    } catch (err: any) {
      alert('Error al contabilizar cargos bancarios: ' + err.message)
    } finally {
      setIsAsentando(false)
    }
  }


  // ─── Exportar Excel PROFESIONAL COMPLETO ───────────────────────────────────
  const exportarExcel = async () => {
    const workbook = new ExcelJS.Workbook()
    workbook.creator = 'MakiPartner'
    workbook.created = new Date()
    const sheet = workbook.addWorksheet('Conciliación Bancaria', {
      pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true }
    })

    // TÍTULO PRINCIPAL
    sheet.mergeCells('A1:I1')
    const titleCell = sheet.getCell('A1')
    titleCell.value = 'REPORTE DE CONCILIACIÓN BANCARIA'
    titleCell.font = { size: 18, bold: true, color: { argb: 'FFFFFFFF' }, name: 'Calibri' }
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } }
    titleCell.alignment = { vertical: 'middle', horizontal: 'center' }
    sheet.getRow(1).height = 36

    sheet.mergeCells('A2:I2')
    const subCell = sheet.getCell('A2')
    subCell.value = 'Sistema Contable IA · MakiPartner  |  Motor Heurístico Local'
    subCell.font = { size: 11, italic: true, color: { argb: 'FF00AAFF' }, name: 'Calibri' }
    subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } }
    subCell.alignment = { vertical: 'middle', horizontal: 'center' }
    sheet.getRow(2).height = 22

    sheet.mergeCells('A3:I3')
    const dateCell = sheet.getCell('A3')
    dateCell.value = `Fecha de Emisión: ${new Date().toLocaleDateString('es-EC', { year: 'numeric', month: 'long', day: 'numeric' })}   |   Total Registros: ${resultados.length}`
    dateCell.font = { size: 10, color: { argb: 'FF6B7280' } }
    dateCell.alignment = { horizontal: 'right' }
    sheet.getRow(3).height = 18

    // RESUMEN EJECUTIVO
    sheet.addRow([])
    sheet.mergeCells(`A5:I5`)
    const resHdr = sheet.getCell('A5')
    resHdr.value = 'RESUMEN EJECUTIVO'
    resHdr.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 }
    resHdr.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } }
    resHdr.alignment = { horizontal: 'center', vertical: 'middle' }
    sheet.getRow(5).height = 20

    const activos = resultados.filter(r => !r.ignorado)
    const perfecto = activos.filter(r => r.estado === 'perfecto').length
    const parcial = activos.filter(r => r.estado === 'parcial').length
    const faltante = activos.filter(r => r.estado === 'no_registrado').length
    const totalIng = activos.filter(r => r.monto > 0).reduce((s, r) => s + r.monto, 0)
    const totalEg = activos.filter(r => r.monto < 0).reduce((s, r) => s + Math.abs(r.monto), 0)

    const mkRes = (label: string, qty: number, note: string, bg: string, fg: string) => {
      const rw = sheet.addRow([label, qty, note, '', '', '', '', '', ''])
      rw.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } }
      rw.getCell(1).font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 }
      rw.getCell(2).font = { bold: true, size: 14, color: { argb: fg } }
      rw.getCell(3).font = { color: { argb: 'FF374151' }, italic: true }
      rw.height = 20
    }
    mkRes('✓ VERIFICADOS (MATCH PERFECTO)', perfecto, 'Cruce exacto de monto y fecha entre banco y contabilidad', 'FF15803D', 'FF15803D')
    mkRes('⚠ COINCIDENCIAS PARCIALES / AGRUPADAS', parcial, 'Importes y fechas compatibles; referencia o agrupación requiere revisión contable', 'FFB45309', 'FFB45309')
    mkRes('✗ FALTANTES / NO REGISTRADOS', faltante, 'Sólo aparecen en un lado — requieren revisión contable', 'FFB91C1C', 'FFB91C1C')
    mkRes('IGNORADOS (CONSERVADOS)', resultados.filter(r => r.ignorado).length, 'Excluidos del resumen, pero conservados en el detalle para auditoría', 'FF475569', 'FF475569')

    const totRow = sheet.addRow(['', '', '', '', '', `INGRESOS: $${totalIng.toLocaleString('es-EC',{minimumFractionDigits:2})}`, `EGRESOS: $${totalEg.toLocaleString('es-EC',{minimumFractionDigits:2})}`, `DIFERENCIA: $${(totalIng-totalEg).toLocaleString('es-EC',{minimumFractionDigits:2})}`, ''])
    totRow.font = { bold: true, size: 11 }
    totRow.getCell(6).font = { bold: true, color: { argb: 'FF15803D' }, size: 11 }
    totRow.getCell(7).font = { bold: true, color: { argb: 'FFB91C1C' }, size: 11 }
    totRow.getCell(8).font = { bold: true, color: { argb: (totalIng - totalEg) >= 0 ? 'FF15803D' : 'FFB91C1C' }, size: 11 }
    totRow.height = 24

    // TABLA DETALLADA
    sheet.addRow([])
    const hdrRow = sheet.addRow(['ESTADO', 'COMP. BANCO', 'COMP. CONTABLE', 'FECHA BANCO', 'FECHA CONT.', 'DESCRIPCIÓN', 'INGRESOS (+)', 'EGRESOS (-)', 'OBSERVACIONES'])
    hdrRow.height = 26
    hdrRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 }
    hdrRow.eachCell(cell => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF111827' } }
      cell.border = { bottom: { style: 'medium', color: { argb: 'FF00AAFF' } } }
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
    })

    const orden: Record<string, number> = { perfecto: 1, parcial: 2, no_registrado: 3 }
    const ordenados = [...resultados].sort((a, b) => orden[a.estado] - orden[b.estado])

    ordenados.forEach(r => {
      const label = r.ignorado ? 'IGNORADO (CONSERVADO)' : r.estado === 'perfecto' ? '✓ VERIFICADO' : r.estado === 'parcial' ? '⚠ PARCIAL' : '✗ FALTANTE'
      const dataRow = sheet.addRow([
        label, r.comprobanteBanco || '-', r.comprobanteContable || '-',
        r.fechaBanco || '-', r.fechaContable || '-', r.descripcion || '-',
        r.monto > 0 ? r.monto : '', r.monto < 0 ? Math.abs(r.monto) : '', r.detalles || '-'
      ])
      dataRow.height = 20
      const bgArgb = r.ignorado ? 'FFF1F5F9' : r.estado === 'perfecto' ? 'FFF0FDF4' : r.estado === 'parcial' ? 'FFFEFCE8' : 'FFFEF2F2'
      const fgArgb = r.ignorado ? 'FF475569' : r.estado === 'perfecto' ? 'FF15803D' : r.estado === 'parcial' ? 'FFB45309' : 'FFB91C1C'
      dataRow.eachCell(cell => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } }
        cell.border = { bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } } }
        cell.alignment = { vertical: 'middle', wrapText: true }
      })
      dataRow.getCell(1).font = { bold: true, color: { argb: fgArgb } }
      dataRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' }
      dataRow.getCell(7).numFmt = '"$"#,##0.00'; dataRow.getCell(7).font = { color: { argb: 'FF15803D' }, bold: true }
      dataRow.getCell(8).numFmt = '"$"#,##0.00'; dataRow.getCell(8).font = { color: { argb: 'FFB91C1C' }, bold: true }
    })

    // PIE
    sheet.addRow([])
    const pieRow = sheet.addRow(['Reporte generado automáticamente por el Motor Heurístico IA de MakiPartner. Documento Confidencial.'])
    sheet.mergeCells(`A${pieRow.number}:I${pieRow.number}`)
    pieRow.getCell(1).font = { italic: true, color: { argb: 'FF9CA3AF' }, size: 9 }
    pieRow.getCell(1).alignment = { horizontal: 'center' }

    // ANCHOS
    sheet.getColumn(1).width = 22; sheet.getColumn(2).width = 18; sheet.getColumn(3).width = 18
    sheet.getColumn(4).width = 14; sheet.getColumn(5).width = 14; sheet.getColumn(6).width = 42
    sheet.getColumn(7).width = 16; sheet.getColumn(8).width = 16; sheet.getColumn(9).width = 42

    // HOJA DE CONTROL DE SALDOS POR ARCHIVO Y HOJA
    const balanceSheet = workbook.addWorksheet('Control de saldos', {
      pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true }
    })
    balanceSheet.mergeCells('A1:N1')
    balanceSheet.getCell('A1').value = 'CONTROL DE SALDOS INICIALES Y FINALES'
    balanceSheet.getCell('A1').font = { bold: true, size: 16, color: { argb: 'FFFFFFFF' } }
    balanceSheet.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } }
    balanceSheet.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' }
    balanceSheet.getRow(1).height = 30
    balanceSheet.mergeCells('A2:N2')
    balanceSheet.getCell('A2').value = 'Los saldos no detectados o no verificables requieren revisión; no se infieren a partir de los movimientos.'
    balanceSheet.getCell('A2').font = { italic: true, size: 10, color: { argb: 'FF92400E' } }
    balanceSheet.getCell('A2').alignment = { wrapText: true }
    balanceSheet.getRow(2).height = 28

    const balanceHeaders = [
      'ORIGEN', 'ARCHIVO', 'BANCO', 'HOJA', 'ESTADO',
      'SALDO INICIAL', 'SALDO FINAL DECLARADO', 'SALDO FINAL CALCULADO',
      'DIFERENCIA', 'CRÉDITOS', 'DÉBITOS',
      'FILA SALDO INICIAL', 'FILA SALDO FINAL', 'OBSERVACIÓN'
    ]
    const balanceHeader = balanceSheet.addRow(balanceHeaders)
    balanceHeader.height = 32
    balanceHeader.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 }
    balanceHeader.eachCell(cell => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } }
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
      cell.border = { bottom: { style: 'medium', color: { argb: 'FF00AAFF' } } }
    })

    let balanceRows = 0
    resumenLecturaArchivos.filter(item => item.origen === 'Banco').forEach(item => {
      const controls = item.controlesSaldo || []
      if (controls.length === 0) {
        balanceSheet.addRow([
          item.origen, item.archivo, item.banco || '-', '-', 'NO VERIFICABLE',
          null, null, null, null, null, null, null, null,
          'El parser no proporcionó un control de saldos para este archivo.'
        ])
        balanceRows++
        return
      }
      controls.forEach(control => {
        const result = control.resultado
        const row = balanceSheet.addRow([
          item.origen, item.archivo, item.banco || '-', control.hoja || '(archivo completo)',
          result.estado.replace('_', ' ').toUpperCase(),
          control.saldoInicial ?? null, control.saldoFinal ?? null,
          result.saldoFinalCalculado ?? null, result.diferencia ?? null,
          result.totalCreditos, result.totalDebitos,
          control.filaSaldoInicial ?? null, control.filaSaldoFinal ?? null,
          result.motivo || ''
        ])
        const correct = result.estado === 'correcto'
        row.getCell(5).font = { bold: true, color: { argb: correct ? 'FF15803D' : 'FFB45309' } }
        row.eachCell(cell => {
          cell.alignment = { vertical: 'middle', wrapText: true }
          cell.border = { bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } } }
        })
        for (const column of [6, 7, 8, 9, 10, 11]) {
          row.getCell(column).numFmt = '"$"#,##0.00;[Red]-"$"#,##0.00'
        }
        balanceRows++
      })
    })
    if (balanceRows === 0) {
      balanceSheet.addRow(['-', '-', '-', '-', 'SIN DATOS', null, null, null, null, null, null, null, null, 'No se importaron archivos bancarios con controles de saldo.'])
    }
    balanceSheet.columns = [
      { width: 18 }, { width: 30 }, { width: 20 }, { width: 20 }, { width: 20 },
      { width: 17 }, { width: 20 }, { width: 20 }, { width: 16 }, { width: 16 },
      { width: 16 }, { width: 16 }, { width: 16 }, { width: 58 }
    ]
    balanceSheet.views = [{ state: 'frozen', ySplit: 3 }]
    balanceSheet.autoFilter = { from: 'A3', to: `N${Math.max(3, balanceSheet.rowCount)}` }

    const buffer = await workbook.xlsx.writeBuffer()
    saveAs(new Blob([buffer]), `Reporte_Conciliacion_MakiPartner_${new Date().toISOString().slice(0,10)}.xlsx`)
  }


  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, height: '100%' }}>
      {/* ── HEADER ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ color: '#fff', fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em', marginBottom: 4 }}>{c.motorTitle}</h1>
          <p style={{ color: '#9ca3af', fontSize: 13 }}>{c.motorDesc}</p>
        </div>
        
        {/* Stepper visual */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'rgba(26,29,45,0.6)', padding: '10px 20px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.05)' }}>
          {[1, 2, 3].map(s => (
            <div key={s} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 28, height: 28, borderRadius: 14, background: step >= s ? '#00aaff' : 'rgba(255,255,255,0.1)', color: step >= s ? '#000' : '#6b7280', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800 }}>
                {step > s ? <Check size={14} /> : s}
              </div>
              {s < 3 && <div style={{ width: 30, height: 2, background: step > s ? '#00aaff' : 'rgba(255,255,255,0.1)' }} />}
            </div>
          ))}
        </div>
      </div>

      <AnimatePresence mode="wait">
        
        {/* ── PASO 1: UPLOAD ── */}
        {step === 1 && (
          <motion.div key="step1" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 24 }}>
            <div style={{ display: 'flex', gap: 24, marginBottom: 24 }}>
              <FileDropZone title={"1. Comprobantes de Banco (PDF/CSV)"} files={filesBanco} setFiles={setFilesBanco} accept=".csv,.xlsx,.xls,.pdf,.txt" />
              <FileDropZone title={filesContable.length === 0 ? "2. Libro Mayor (Opcional - Usa BD Local si está vacío)" : "2. Libro Mayor (Excel/CSV)"} files={filesContable} setFiles={setFilesContable} accept=".csv,.xlsx,.xls,.pdf,.txt" />
            </div>

            <div style={{ display: 'flex', gap: 16, justifyContent: 'center' }}>
              <input type="file" ref={dirInputRef} style={{ display: 'none' }} webkitdirectory="" directory="" onChange={handleAgentScan} />
              <button 
                onClick={() => dirInputRef.current?.click()} 
                style={{
                  background: 'rgba(255,255,255,0.05)', color: '#00aaff', border: '1px solid rgba(0,170,255,0.3)',
                  padding: '16px 24px', borderRadius: 12, fontWeight: 700, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, transition: 'all 0.2s'
                }}
              >
                {isAgentScanning ? <Loader2 size={20} className="animate-spin" /> : <Search size={20} />}
                {isAgentScanning ? c.escaneando : c.escanearCarpeta}
              </button>

              <button 
                onClick={handleAnalyze} 
                disabled={filesBanco.length === 0}
                style={{
                  background: (filesBanco.length === 0) ? 'rgba(255,255,255,0.05)' : 'linear-gradient(90deg, #00aaff, #0055ff)',
                  color: (filesBanco.length === 0) ? '#6b7280' : '#000', border: 'none',
                  padding: '16px 32px', borderRadius: 12, fontWeight: 800, cursor: (filesBanco.length === 0) ? 'not-allowed' : 'pointer',
                  display: 'flex', alignItems: 'center', gap: 10, fontSize: 16, boxShadow: (filesBanco.length === 0) ? 'none' : '0 10px 25px rgba(0,170,255,0.3)'
                }}
              >
                <Play size={20} />
                {filesContable.length === 0 ? '⚡ Cruzar con Libro Diario Local' : c.iniciarConciliacion}
              </button>
            </div>
          </motion.div>
        )}

        {/* ── PASO 2: PROCESSING ── */}
        {step === 2 && (
          <motion.div key="step2" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 1.05 }} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'rgba(26,29,45,0.8)', borderRadius: 16, border: '1px solid rgba(0,170,255,0.15)', minHeight: 400 }}>
            <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 2, ease: "linear" }}>
              <Loader2 size={48} style={{ color: '#00aaff', marginBottom: 24 }} />
            </motion.div>
            <h2 style={{ color: '#fff', fontSize: 20, fontWeight: 700, marginBottom: 8 }}>{c.cruzando}</h2>
            <p style={{ color: '#9ca3af', fontSize: 14, marginBottom: 16 }}>{c.verificando}</p>
            <div style={{ display: 'flex', gap: 24, marginBottom: 32 }}>
              <div style={{ textAlign: 'center', background: 'rgba(0,170,255,0.1)', padding: '8px 20px', borderRadius: 10, border: '1px solid rgba(0,170,255,0.2)' }}>
                <div style={{ fontSize: 10, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Banco</div>
                <div style={{ fontSize: 20, color: '#00aaff', fontWeight: 800 }}>{filesBanco.length} archivos</div>
              </div>
              <div style={{ textAlign: 'center', background: 'rgba(34,197,94,0.1)', padding: '8px 20px', borderRadius: 10, border: '1px solid rgba(34,197,94,0.2)' }}>
                <div style={{ fontSize: 10, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Contabilidad</div>
                <div style={{ fontSize: 20, color: '#22c55e', fontWeight: 800 }}>{filesContable.length > 0 ? `${filesContable.length} archivos` : 'Base de Datos'}</div>
              </div>
            </div>
            <div style={{ width: 300, height: 6, background: 'rgba(255,255,255,0.1)', borderRadius: 10, overflow: 'hidden' }}>
              <motion.div style={{ height: '100%', background: 'linear-gradient(90deg, #00aaff, #0055ff)', borderRadius: 10 }} animate={{ width: `${progress}%` }} />
            </div>
            <div style={{ color: '#00aaff', fontSize: 12, fontWeight: 700, marginTop: 12 }}>{Math.min(progress, 100)}%</div>
          </motion.div>
        )}

        {/* ── PASO 3: RESULTADOS ── */}
        {step === 3 && (
          <motion.div key="step3" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 16 }}>
            
            {resumenLecturaArchivos.length > 0 && (
              <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: 14 }}>
                <div style={{ color: '#fff', fontWeight: 800, fontSize: 12, marginBottom: 9 }}>Diagnóstico de lectura por archivo</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {resumenLecturaArchivos.map((item, indice) => (
                    <div key={indice} style={{ display: 'grid', gridTemplateColumns: 'minmax(130px, 1.4fr) minmax(100px, 1fr) repeat(2, minmax(85px, 0.7fr))', gap: 10, padding: '8px 0', borderTop: '1px solid rgba(255,255,255,0.05)', alignItems: 'center' }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ color: item.origen === 'Banco' ? '#38bdf8' : '#86efac', fontSize: 10, fontWeight: 800 }}>{item.origen}</div>
                        <div style={{ color: '#e5e7eb', fontSize: 11, overflowWrap: 'anywhere' }}>{item.archivo}</div>
                        <div style={{ color: '#64748b', fontSize: 10 }}>{item.banco}</div>
                        {item.advertencias.length > 0 && <div style={{ color: '#fbbf24', fontSize: 10 }}>{item.advertencias.join(' ')}</div>}
                      </div>
                      <div>
                        <div><div style={{ color: '#64748b', fontSize: 9 }}>MOVIMIENTOS EXTRAÍDOS</div><div style={{ color: '#fff', fontSize: 14, fontWeight: 800 }}>{item.totalMovimientos}</div></div>
                        {item.origen === 'Libro Mayor' && <>
                          <div style={{ color: '#86efac', fontSize: 9 }}>En cuenta(s) bancaria(s): {item.movimientosCuentaBanco ?? 0}</div>
                          <div style={{ color: '#86efac', fontSize: 9 }}>Solo Bancos — Débitos: {item.totalDebitosCuentaBanco === undefined ? '—' : fmtMonto(-item.totalDebitosCuentaBanco)} · Créditos: {item.totalCreditosCuentaBanco === undefined ? '—' : fmtMonto(item.totalCreditosCuentaBanco)}</div>
                          {item.cuentasContablesBanco?.length ? <div style={{ color: '#94a3b8', fontSize: 9 }}>Códigos: {item.cuentasContablesBanco.join(', ')}</div> : null}
                        </>}
                        <div style={{ color: '#94a3b8', fontSize: 9, marginTop: 3 }}>Leídas: {item.filasLeidas ?? '—'} · Procesadas: {item.filasProcesadas ?? '—'}</div>
                        <div style={{ color: (item.filasOmitidas || item.filasPendientes || item.filasAmbiguas) ? '#fbbf24' : '#64748b', fontSize: 9 }}>Omitidas: {item.filasOmitidas ?? '—'} · Pendientes: {item.filasPendientes ?? '—'} · Ambiguas: {item.filasAmbiguas ?? '—'}</div>
                        {item.controlesSaldo?.map((control, controlIndex) => (
                          <div key={controlIndex} style={{ marginTop: 5, padding: '5px 7px', borderRadius: 5, background: 'rgba(0,0,0,0.18)' }}>
                            <div style={{ color: control.resultado.estado === 'correcto' ? '#86efac' : '#fbbf24', fontSize: 9, fontWeight: 800 }}>
                              SALDOS {control.hoja ? '· ' + control.hoja : ''}: {control.resultado.estado.replace('_', ' ').toUpperCase()}
                            </div>
                            <div style={{ color: '#cbd5e1', fontSize: 9 }}>
                              Inicial: {control.saldoInicial === undefined ? 'No detectado' : fmtMonto(control.saldoInicial)} · Final declarado: {control.saldoFinal === undefined ? 'No detectado' : fmtMonto(control.saldoFinal)}
                            </div>
                            {control.resultado.saldoFinalCalculado !== undefined && (
                              <div style={{ color: '#cbd5e1', fontSize: 9 }}>
                                Final calculado: {fmtMonto(control.resultado.saldoFinalCalculado)} · Diferencia: {fmtMonto(control.resultado.diferencia ?? 0)}
                              </div>
                            )}
                            <div style={{ color: '#94a3b8', fontSize: 9 }}>
                              Créditos: {fmtMonto(control.resultado.totalCreditos)} · Débitos: {fmtMonto(-control.resultado.totalDebitos)}
                            </div>
                            <div style={{ color: '#94a3b8', fontSize: 9 }}>{control.resultado.motivo}</div>
                          </div>
                        ))}
                      </div>
                      <div><div style={{ color: '#64748b', fontSize: 9 }}>DÉBITOS IMPORTADOS</div><div style={{ color: '#fca5a5', fontSize: 12, fontWeight: 700 }}>{fmtMonto(-item.totalDebitos)}</div></div>
                      <div><div style={{ color: '#64748b', fontSize: 9 }}>CRÉDITOS IMPORTADOS</div><div style={{ color: '#86efac', fontSize: 12, fontWeight: 700 }}>{fmtMonto(item.totalCreditos)}</div></div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {advertenciasLectura.length > 0 && (
              <div role="alert" style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)', borderRadius: 10, padding: '12px 16px', color: '#fbbf24', fontSize: 12 }}>
                <strong>Lectura parcial: revisa estos archivos.</strong>
                <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>
                  {advertenciasLectura.map((advertencia, indice) => <li key={indice}>{advertencia}</li>)}
                </ul>
                <div style={{ marginTop: 7, color: '#d1d5db' }}>Los resultados se calcularon solo con los movimientos extraídos correctamente. Comprueba que no falten páginas o períodos.</div>
              </div>
            )}

            {/* Header Resultados */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(26,29,45,0.8)', padding: '16px 24px', borderRadius: 12, border: '1px solid rgba(0,170,255,0.15)' }}>
              <div style={{ display: 'flex', gap: 24 }}>
                <div><div style={{ fontSize: 10, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{c.analizados}</div><div style={{ fontSize: 20, color: '#fff', fontWeight: 800 }}>{resultados.filter(r=>!r.ignorado).length}</div></div>
                <div><div style={{ fontSize: 10, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{c.perfectos}</div><div style={{ fontSize: 20, color: '#22c55e', fontWeight: 800 }}>{resultados.filter(r=>!r.ignorado && r.estado==='perfecto').length}</div></div>
                <div><div style={{ fontSize: 10, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{c.observaciones}</div><div style={{ fontSize: 20, color: '#f59e0b', fontWeight: 800 }}>{resultados.filter(r=>!r.ignorado && r.estado==='parcial').length}</div></div>
                <div><div style={{ fontSize: 10, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{c.faltantes}</div><div style={{ fontSize: 20, color: '#ff003c', fontWeight: 800 }}>{resultados.filter(r=>!r.ignorado && r.estado==='no_registrado').length}</div></div>
                <div><div style={{ fontSize: 10, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Ignorados</div><div style={{ fontSize: 20, color: '#94a3b8', fontWeight: 800 }}>{resultados.filter(r=>r.ignorado).length}</div></div>
              </div>
              
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                {resultados.some(r => !r.ignorado && r.estado === 'no_registrado' && r.monto < 0 && r.esGastoBancario === true) && (
                  <button
                    onClick={handleAutoAsentarGastosBancarios}
                    disabled={isAsentando}
                    title="Crea automáticamente los asientos de débito por comisiones y notas bancarias en el Libro Diario con partida doble balanceada"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '10px 18px',
                      borderRadius: 8,
                      border: '1px solid rgba(0,229,255,0.4)',
                      background: 'linear-gradient(90deg, #00aaff, #0055ff)',
                      color: '#000',
                      fontWeight: 800,
                      fontSize: 13,
                      cursor: isAsentando ? 'not-allowed' : 'pointer',
                      boxShadow: '0 4px 14px rgba(0,170,255,0.25)',
                    }}
                  >
                    {isAsentando ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                    ⚡ Asentar Comisiones en Diario
                  </button>
                )}
                <button onClick={() => { setStep(1); setFilesBanco([]); setFilesContable([]) }} style={{ padding: '10px 16px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'transparent', color: '#e0e0e0', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>
                  {c.nuevaConciliacion}
                </button>
                <button onClick={exportarExcel} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 20px', borderRadius: 8, border: 'none', background: 'linear-gradient(90deg, #22c55e, #16a34a)', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', boxShadow: '0 4px 14px rgba(34,197,94,0.3)' }}>
                  <Download size={16} /> Excel
                </button>
              </div>
            </div>

            {/* Notificación Toast PLUS */}
            {gastosAsentadosNotif && (
              <motion.div
                initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                style={{ background: 'rgba(0,170,255,0.15)', border: '1px solid #00aaff', borderRadius: 10, padding: '12px 18px', color: '#00e5ff', fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', gap: 10 }}
              >
                <Sparkles size={18} />
                {gastosAsentadosNotif}
              </motion.div>
            )}

            {/* Tabla de Resultados */}
            <div style={{ background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: 12, overflow: 'hidden' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '50px 1fr 1fr 100px 180px', gap: 16, padding: '14px 20px', borderBottom: '1px solid rgba(255,255,255,0.05)', fontSize: 10, color: '#9ca3af', letterSpacing: '0.15em', textTransform: 'uppercase', fontWeight: 700 }}>
                <span>{c.colEstado}</span>
                <span>{c.colBanco}</span>
                <span>{c.colContable}</span>
                <span style={{ textAlign: 'right' }}>{c.colMonto}</span>
                <span>{c.colDetalle}</span>
              </div>
              
              <div style={{ overflowY: 'auto', maxHeight: 'calc(100vh - 360px)' }}>
                {resultados.length === 0 ? (
                  <div style={{ padding: 28, color: '#9ca3af', textAlign: 'center' }}>
                    No hay movimientos para mostrar. Vuelve a cargar el extracto y ejecuta el análisis.
                  </div>
                ) : resultados.map((row, idx) => {
                  const isGreen = row.estado === 'perfecto'
                  const isOrange = row.estado === 'parcial'
                  const color = row.ignorado ? '#64748b' : isGreen ? '#22c55e' : isOrange ? '#f59e0b' : '#ff003c'
                  const icon = isGreen ? <CheckCircle2 size={16} /> : isOrange ? <AlertTriangle size={16} /> : <AlertCircle size={16} />
                  
                  return (
                    <div key={idx} style={{ display: 'grid', gridTemplateColumns: '50px 1fr 1fr 100px 180px', gap: 16, padding: '14px 20px', borderBottom: '1px solid rgba(255,255,255,0.02)', alignItems: 'center', background: `linear-gradient(90deg, ${color}08, transparent)`, borderLeft: `3px solid ${color}` }}>
                      <div style={{ color }}>{icon}</div>
                      
                      {/* Lado Banco */}
                      <div>
                        <div style={{ color: row.comprobanteBanco === '---' ? '#ef4444' : '#e0e0e0', fontWeight: 700, fontSize: 13 }}>{row.comprobanteBanco}</div>
                        <div style={{ color: '#6b7280', fontSize: 11, marginTop: 2 }}>{row.fechaBanco}</div>
                      </div>

                      {/* Lado Contable */}
                      <div>
                        <div style={{ color: row.comprobanteContable === '---' ? '#ef4444' : '#e0e0e0', fontWeight: 700, fontSize: 13 }}>{row.comprobanteContable}</div>
                        <div style={{ color: '#6b7280', fontSize: 11, marginTop: 2 }}>{row.fechaContable}</div>
                      </div>

                      <div style={{ textAlign: 'right', fontWeight: 800, fontSize: 14, color: row.monto > 0 ? '#22c55e' : '#ff6b6b' }}>
                        {fmtMonto(row.monto)}
                      </div>

                      <div>
                        {row.ignorado && <div style={{ color: '#94a3b8', fontSize: 10, fontWeight: 800, marginBottom: 6 }}>IGNORADO · CONSERVADO PARA AUDITORÍA</div>}
                        <div style={{ display: 'inline-block', padding: '4px 8px', borderRadius: 6, background: `${color}15`, border: `1px solid ${color}30`, color, fontSize: 10, fontWeight: 700, marginBottom: 8 }}>
                          {row.detalles}
                        </div>
                        {row.revisadoManualmente && (
                          <div style={{ color: '#60a5fa', fontSize: 10, fontWeight: 700, marginBottom: 6 }}>
                            REVISADO MANUALMENTE · El estado de conciliación no cambia
                          </div>
                        )}
                        {!row.ignorado && !isGreen && (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {row.estado === 'no_registrado' && row.monto < 0 && row.esGastoBancario === true && (
                              <button
                                onClick={() => handleCrearAsientoGastoBancario(row)}
                                title="Auto-contabilizar gasto/comisión bancaria en Libro Diario con partida doble"
                                style={{
                                  background: 'linear-gradient(90deg, rgba(0,170,255,0.2), rgba(0,85,255,0.2))',
                                  color: '#00e5ff',
                                  border: '1px solid rgba(0,229,255,0.4)',
                                  padding: '4px 8px',
                                  borderRadius: 6,
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  fontSize: 10,
                                  fontWeight: 800
                                }}
                              >
                                <Sparkles size={11} /> Auto-Contabilizar
                              </button>
                            )}
                            <button onClick={() => handleResolve(row.id)} disabled={row.revisadoManualmente} title="Registrar revisión manual sin alterar el resultado automático" style={{ opacity: row.revisadoManualmente ? 0.55 : 1, background: 'rgba(34,197,94,0.1)', color: '#22c55e', border: '1px solid rgba(34,197,94,0.3)', padding: '4px 8px', borderRadius: 6, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, fontWeight: 700 }}><Check size={12} /> {row.revisadoManualmente ? 'Revisado' : 'Marcar revisado'}</button>
                            <button onClick={() => handleDelete(row.id)} title="Ignorar conservando el registro" style={{ background: 'rgba(100,116,139,0.1)', color: '#94a3b8', border: '1px solid rgba(100,116,139,0.3)', padding: '4px 8px', borderRadius: 6, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, fontWeight: 700 }}><X size={12} /> Ignorar</button>
                          </div>
                        )}
                        {row.ignorado && <button onClick={() => handleDelete(row.id)} title="Restaurar movimiento" style={{ background: 'rgba(34,197,94,0.1)', color: '#22c55e', border: '1px solid rgba(34,197,94,0.3)', padding: '4px 8px', borderRadius: 6, cursor: 'pointer', fontSize: 10, fontWeight: 700 }}>Restaurar</button>}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

          </motion.div>
        )}
      </AnimatePresence>

      {/* ── REPORTE IMPRIMIBLE (Solo visible al imprimir PDF) ── */}
      <div id="printable-report" className="d-print-block" style={{ display: 'none', background: '#fff', color: '#000', padding: 40, fontFamily: 'Arial, sans-serif' }}>
        <style>
          {`
            @media print {
              body * { visibility: hidden !important; }
              #printable-report, #printable-report * { visibility: visible !important; }
              #printable-report { display: block !important; position: absolute; left: 0; top: 0; width: 100%; height: auto; z-index: 9999; background: white !important; padding: 30px !important; }
              .print-table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 10px; }
              .print-table th { background-color: #111827 !important; color: #ffffff !important; font-weight: bold; padding: 8px 6px; text-align: left; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
              .print-table td { padding: 6px; text-align: left; border-bottom: 1px solid #e5e7eb; }
              .print-table tr.row-green td { background-color: #f0fdf4 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
              .print-table tr.row-orange td { background-color: #fefce8 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
              .print-table tr.row-red td { background-color: #fef2f2 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
              .text-right { text-align: right !important; }
              .text-green { color: #15803d !important; font-weight: bold; }
              .text-red { color: #b91c1c !important; font-weight: bold; }
              .text-orange { color: #b45309 !important; font-weight: bold; }
              .summary-box { background: #f8fafc !important; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
              @page { size: landscape; margin: 1cm; }
            }
          `}
        </style>

        {/* ENCABEZADO PRINCIPAL */}
        <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '3px solid #111827', paddingBottom: 16, marginBottom: 20, alignItems: 'flex-start' }}>
          <div>
            <div style={{ fontSize: 10, color: '#6b7280', fontWeight: 'bold', letterSpacing: 2, marginBottom: 4 }}>MAKI PARTNER · SISTEMA CONTABLE IA</div>
            <h1 style={{ margin: 0, fontSize: 24, color: '#111827', fontWeight: 'bold' }}>REPORTE DE CONCILIACIÓN BANCARIA</h1>
            <p style={{ margin: '4px 0 0', color: '#6b7280', fontSize: 11 }}>Motor Heurístico Local · Procesamiento 100% Privado</p>
          </div>
          <div style={{ textAlign: 'right', fontSize: 11 }}>
            <p style={{ margin: 0, color: '#6b7280' }}>Fecha de Emisión:</p>
            <p style={{ margin: '2px 0 8px', fontWeight: 'bold', fontSize: 13 }}>{new Date().toLocaleDateString('es-EC', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
            <p style={{ margin: 0, color: '#6b7280' }}>Firma Autorizada:</p>
            <p style={{ margin: '2px 0 0' }}>________________________________</p>
          </div>
        </div>

        {/* ARCHIVOS ANALIZADOS */}
        {(filesBanco.length > 0 || filesContable.length > 0) && (
          <div className="summary-box" style={{ marginBottom: 16, fontSize: 11 }}>
            <strong>Documentos Analizados:</strong>
            <span style={{ marginLeft: 12 }}>
              🏦 <strong>Banco ({filesBanco.length}):</strong> {filesBanco.map(f => f.name).join(', ')}
              &nbsp;&nbsp;|&nbsp;&nbsp;
              📒 <strong>Contabilidad ({filesContable.length}):</strong> {filesContable.map(f => f.name).join(', ')}
            </span>
          </div>
        )}

        {/* RESUMEN EJECUTIVO */}
        <div className="summary-box" style={{ display: 'flex', gap: 24, marginBottom: 20, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 13 }}><strong>Total Analizados:</strong> {resultados.filter(r=>!r.ignorado).length} registros</div>
          <div className="text-green" style={{ fontSize: 13 }}><strong>✓ Verificados:</strong> {resultados.filter(r=>!r.ignorado && r.estado==='perfecto').length}</div>
          <div className="text-orange" style={{ fontSize: 13 }}><strong>⚠ Parciales:</strong> {resultados.filter(r=>!r.ignorado && r.estado==='parcial').length}</div>
          <div className="text-red" style={{ fontSize: 13 }}><strong>✗ Faltantes:</strong> {resultados.filter(r=>!r.ignorado && r.estado==='no_registrado').length}</div>
          <div style={{ fontSize: 13 }}><strong>Ignorados (conservados):</strong> {resultados.filter(r=>r.ignorado).length}</div>
          <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
            <span className="text-green" style={{ fontSize: 13, marginRight: 16 }}>
              <strong>Ingresos: </strong>${resultados.filter(r=>!r.ignorado && r.monto>0).reduce((s,r)=>s+r.monto,0).toLocaleString('es-EC',{minimumFractionDigits:2})}
            </span>
            <span className="text-red" style={{ fontSize: 13 }}>
              <strong>Egresos: </strong>${resultados.filter(r=>!r.ignorado && r.monto<0).reduce((s,r)=>s+Math.abs(r.monto),0).toLocaleString('es-EC',{minimumFractionDigits:2})}
            </span>
          </div>
        </div>

        {/* TABLA PRINCIPAL */}
        <table className="print-table">
          <thead>
            <tr>
              <th style={{ width: '11%' }}>ESTADO</th>
              <th style={{ width: '9%' }}>COMP. BANCO</th>
              <th style={{ width: '9%' }}>COMP. CONT.</th>
              <th style={{ width: '8%' }}>F. BANCO</th>
              <th style={{ width: '8%' }}>F. CONT.</th>
              <th style={{ width: '24%' }}>DESCRIPCIÓN</th>
              <th className="text-right" style={{ width: '9%' }}>INGRESOS (+)</th>
              <th className="text-right" style={{ width: '9%' }}>EGRESOS (-)</th>
              <th style={{ width: '13%' }}>OBSERVACIONES</th>
            </tr>
          </thead>
          <tbody>
            {[...resultados].sort((a,b) => {
              const o: Record<string,number> = { perfecto:1, parcial:2, no_registrado:3 }
              return o[a.estado] - o[b.estado]
            }).map((r, i) => (
              <tr key={i} className={r.estado === 'perfecto' ? 'row-green' : r.estado === 'parcial' ? 'row-orange' : 'row-red'}>
                <td className={r.ignorado ? '' : r.estado === 'perfecto' ? 'text-green' : r.estado === 'parcial' ? 'text-orange' : 'text-red'}>
                  {r.ignorado ? 'IGNORADO (CONSERVADO)' : r.estado === 'perfecto' ? '✓ VERIFICADO' : r.estado === 'parcial' ? '⚠ PARCIAL' : '✗ FALTANTE'}
                </td>
                <td>{r.comprobanteBanco}</td>
                <td>{r.comprobanteContable}</td>
                <td>{r.fechaBanco}</td>
                <td>{r.fechaContable}</td>
                <td>{r.descripcion}</td>
                <td className="text-right text-green">{r.monto > 0 ? `$${r.monto.toFixed(2)}` : ''}</td>
                <td className="text-right text-red">{r.monto < 0 ? `$${Math.abs(r.monto).toFixed(2)}` : ''}</td>
                <td>{r.ignorado ? 'Excluido del resumen por decisión del usuario; registro conservado.' : r.detalles}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* FIRMA / PIE */}
        <div style={{ marginTop: 40, display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #e5e7eb', paddingTop: 20 }}>
          <div style={{ fontSize: 10, color: '#9ca3af', maxWidth: '60%' }}>
            Este documento fue generado automáticamente por el Motor Heurístico IA de MakiPartner.<br/>
            Procesamiento 100% local — los datos nunca salen del equipo del usuario. Documento Confidencial.
          </div>
          <div style={{ textAlign: 'right', fontSize: 11 }}>
            <p style={{ margin: 0, color: '#6b7280', marginBottom: 24 }}>Firma y Sello Contador:</p>
            <p style={{ margin: 0 }}>________________________________</p>
            <p style={{ margin: '4px 0 0', color: '#6b7280', fontSize: 10 }}>Nombre y Número de Matrícula</p>
          </div>
        </div>
      </div>
    </div>
  )
}
