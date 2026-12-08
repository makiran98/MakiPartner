// @ts-nocheck
import { useState, useRef, useEffect } from 'react'
import {
  Upload, Download, CheckCircle2, AlertCircle, Check, AlertTriangle, FileSpreadsheet, Play, Loader2, X, Search
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { clasificarParaConciliacion } from './localAnalyzer'
import { useT } from './context/i18nContext'
import { useFiles } from './context/FilesContext'
import ExcelJS from 'exceljs'
import { saveAs } from 'file-saver'
import { db, type ConciliacionBancariaEntity } from './db/database'
import { useEmpresas } from './context/EmpresasContext'
import { parsearEstadoCuentaBancario, parsearLibroMayorBancario } from './services/bankStatementParser'
import { conciliarMovimientos, filtrarMovimientosAlPeriodoBancario, normalizarFechaConciliacion, validarGrupoConciliacion } from './services/bankReconciliationEngine'

// ─── Tipos y Datos ────────────────────────────────────────────────────────────
interface ResumenConciliacion {
  archivosBanco: string[];
  archivosContables: string[];
  cantidadMovimientosBanco: number;
  cantidadMovimientosContables: number;
  periodoDesde: string | null;
  periodoHasta: string | null;
  cantidadMovimientosContablesFueraPeriodo: number;
  ingresosBanco: number;
  egresosBanco: number;
  netoBanco: number;
  ingresosContables: number;
  egresosContables: number;
  netoContable: number;
  diferenciaNeta: number;
}

interface MatchResult {
  id: string
  comprobanteBanco: string
  comprobanteContable: string
  fechaBanco: string
  fechaContable: string
  descripcion: string
  monto: number
  estado: 'perfecto' | 'parcial' | 'no_registrado' | 'por_revisar'
  detalles: string
  bancoId?: string
  contableId?: string
  grupoConfirmadoManualmente?: boolean
  tipoCoincidencia?: 'uno_a_uno' | 'uno_a_varios' | 'varios_a_uno'
  tipoIncidencia?: 'posible_duplicado_bancario' | 'posible_duplicado_contable'
  bancosRelacionados?: Array<{
    id: string
    referencia: string
    fecha: string
    descripcion: string
    monto: number
  }>
  contabilidadesRelacionadas?: Array<{
    id: string
    referencia: string
    fecha: string
    descripcion: string
    monto: number
  }>
  candidatosContables?: Array<{
    id: string
    referencia: string
    fecha: string
    descripcion: string
    monto: number
  }>
  candidatoSeleccionado?: string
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
          <div style={{ marginTop: 12, fontSize: 10, color: '#4b5563', fontWeight: 700, letterSpacing: '0.1em' }}>PDF · OCR local · CSV · EXCEL</div>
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
  const [validacionesSaldos, setValidacionesSaldos] = useState<string[]>([])
  const [resumenConciliacion, setResumenConciliacion] = useState<ResumenConciliacion | null>(null)
  const [guardandoBorrador, setGuardandoBorrador] = useState(false)
  const [conciliacionGuardadaId, setConciliacionGuardadaId] = useState<string | null>(null)
  const [historialVisible, setHistorialVisible] = useState(false)
  const [historialConciliaciones, setHistorialConciliaciones] = useState<ConciliacionBancariaEntity[]>([])
  const dirInputRef = useRef<HTMLInputElement>(null)

  const handleGuardarBorrador = async () => {
    if (!resultados.length || !resumenConciliacion) {
      alert('Primero realiza una conciliación para poder guardar el borrador.');
      return;
    }
    const empresaId = activeEmpresaId == null ? '' : String(activeEmpresaId);
    if (!empresaId) {
      alert('Selecciona una empresa antes de guardar la conciliación.');
      return;
    }

    setGuardandoBorrador(true);
    try {
      const registroExistente = conciliacionGuardadaId
        ? await db.conciliacionesBancarias.get(conciliacionGuardadaId)
        : undefined;
      const puedeActualizarRegistro = registroExistente?.empresaId === empresaId;
      const registro: ConciliacionBancariaEntity = {
        id: puedeActualizarRegistro ? registroExistente.id : crypto.randomUUID(),
        empresaId,
        fechaCreacion: puedeActualizarRegistro ? registroExistente.fechaCreacion : new Date().toISOString(),
        estado: 'borrador',
        archivosBanco: resumenConciliacion.archivosBanco,
        archivosContables: resumenConciliacion.archivosContables,
        validacionesSaldos,
        resumen: {
          cantidadMovimientosBanco: resumenConciliacion.cantidadMovimientosBanco,
          cantidadMovimientosContables: resumenConciliacion.cantidadMovimientosContables,
          ingresosBanco: resumenConciliacion.ingresosBanco,
          egresosBanco: resumenConciliacion.egresosBanco,
          netoBanco: resumenConciliacion.netoBanco,
          ingresosContables: resumenConciliacion.ingresosContables,
          egresosContables: resumenConciliacion.egresosContables,
          netoContable: resumenConciliacion.netoContable,
          diferenciaNeta: resumenConciliacion.diferenciaNeta,
          periodoDesde: resumenConciliacion.periodoDesde,
          periodoHasta: resumenConciliacion.periodoHasta,
          cantidadMovimientosContablesFueraPeriodo: resumenConciliacion.cantidadMovimientosContablesFueraPeriodo,
        },
        resultados: resultados.map(resultado => ({
          id: resultado.id,
          comprobanteBanco: resultado.comprobanteBanco,
          comprobanteContable: resultado.comprobanteContable,
          fechaBanco: resultado.fechaBanco,
          fechaContable: resultado.fechaContable,
          descripcion: resultado.descripcion,
          monto: resultado.monto,
          estado: resultado.estado,
          detalles: resultado.detalles,
          bancoId: resultado.bancoId,
          contableId: resultado.contableId,
          grupoConfirmadoManualmente: resultado.grupoConfirmadoManualmente,
          tipoCoincidencia: resultado.tipoCoincidencia,
          tipoIncidencia: resultado.tipoIncidencia,
          bancosRelacionados: resultado.bancosRelacionados?.map(item => ({ ...item })),
          contabilidadesRelacionadas: resultado.contabilidadesRelacionadas?.map(item => ({ ...item })),
          candidatosContables: resultado.candidatosContables?.map(candidato => ({ ...candidato })),
        })),
      };

      await db.conciliacionesBancarias.put(registro);
      setConciliacionGuardadaId(registro.id);
      alert('Borrador guardado en el historial local de la empresa. No se modificó ningún asiento contable.');
    } catch (error: any) {
      alert(`No se pudo guardar el borrador: ${error?.message || String(error)}`);
    } finally {
      setGuardandoBorrador(false);
    }
  };

  const handleAbrirHistorial = async () => {
    const empresaId = activeEmpresaId == null ? '' : String(activeEmpresaId);
    if (!empresaId) {
      alert('Selecciona una empresa para consultar su historial.');
      return;
    }
    try {
      const registros = await db.conciliacionesBancarias
        .where('empresaId')
        .equals(empresaId)
        .toArray();
      registros.sort((a, b) => b.fechaCreacion.localeCompare(a.fechaCreacion));
      setHistorialConciliaciones(registros);
      setHistorialVisible(true);
    } catch (error: any) {
      alert(`No se pudo consultar el historial: ${error?.message || String(error)}`);
    }
  };

  const handleAbrirConciliacionGuardada = (registro: ConciliacionBancariaEntity) => {
    setResultados(registro.resultados.map(resultado => ({ ...resultado })));
    setValidacionesSaldos([...registro.validacionesSaldos]);
    setResumenConciliacion({
      archivosBanco: [...registro.archivosBanco],
      archivosContables: [...registro.archivosContables],
      cantidadMovimientosBanco: registro.resumen.cantidadMovimientosBanco,
      cantidadMovimientosContables: registro.resumen.cantidadMovimientosContables,
      ingresosBanco: registro.resumen.ingresosBanco,
      egresosBanco: registro.resumen.egresosBanco,
      netoBanco: registro.resumen.netoBanco,
      ingresosContables: registro.resumen.ingresosContables,
      egresosContables: registro.resumen.egresosContables,
      netoContable: registro.resumen.netoContable,
      diferenciaNeta: registro.resumen.diferenciaNeta,
      periodoDesde: registro.resumen.periodoDesde ?? null,
      periodoHasta: registro.resumen.periodoHasta ?? null,
      cantidadMovimientosContablesFueraPeriodo: registro.resumen.cantidadMovimientosContablesFueraPeriodo ?? 0,
    });
    setFilesBanco([]);
    setFilesContable([]);
    setConciliacionGuardadaId(registro.id);
    setStep(3);
    setHistorialVisible(false);
  };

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

  const seleccionarCandidato = (resultadoId: string, candidatoId: string) => {
    setResultados(prev => prev.map(resultado =>
      resultado.id === resultadoId
        ? { ...resultado, candidatoSeleccionado: candidatoId }
        : resultado
    ));
  };

  const confirmarCoincidenciaManual = (resultadoId: string) => {
    setConciliacionGuardadaId(null);
    setResultados(prev => prev.map(resultado => {
      if (resultado.id !== resultadoId || !resultado.candidatoSeleccionado) return resultado;
      const candidato = resultado.candidatosContables?.find(
        item => item.id === resultado.candidatoSeleccionado
      );
      if (!candidato) return resultado;

      const yaAsignado = prev.some(otro =>
        otro.id !== resultadoId &&
        (otro.contableId === candidato.id ||
          otro.contabilidadesRelacionadas?.some(item => item.id === candidato.id)) &&
        (otro.estado === 'perfecto' || otro.estado === 'parcial')
      );
      if (yaAsignado) {
        return {
          ...resultado,
          detalles: 'Ese asiento ya está vinculado a otro movimiento. Elige un candidato diferente.',
        };
      }

      const fechaBanco = normalizarFechaConciliacion(resultado.fechaBanco);
      const fechaContable = normalizarFechaConciliacion(candidato.fecha);
      const fechaExacta = Boolean(fechaBanco && fechaContable && fechaBanco === fechaContable);

      return {
        ...resultado,
        comprobanteContable: candidato.referencia,
        contableId: candidato.id,
        fechaContable: candidato.fecha,
        estado: fechaExacta ? 'perfecto' : 'parcial',
        detalles: fechaExacta
          ? 'Coincidencia confirmada manualmente: importe y fecha iguales.'
          : 'Coincidencia confirmada manualmente: importe igual, fecha distinta. Revisar soporte.',
        candidatosContables: [],
        candidatoSeleccionado: undefined,
      };
    }));
  };

  // ─── Conciliación con movimientos estructurados ───────────────────────────
  const confirmarGrupoManual = (resultadoId: string) => {
    setConciliacionGuardadaId(null);
    setResultados(prev => prev.map(resultado => {
      if (resultado.id !== resultadoId || resultado.estado !== 'parcial' || !resultado.tipoCoincidencia) return resultado;
      const bancos = resultado.bancosRelacionados || [];
      const contabilidades = resultado.contabilidadesRelacionadas || [];
      if (resultado.tipoCoincidencia !== 'uno_a_varios' && resultado.tipoCoincidencia !== 'varios_a_uno') {
        return resultado;
      }
      const validacionGrupo = validarGrupoConciliacion(
        resultado.tipoCoincidencia,
        bancos,
        contabilidades,
      );

      if (!validacionGrupo.valido) {
        return { ...resultado, detalles: `No se pudo confirmar el grupo: ${validacionGrupo.mensaje}` };
      }

      const idsBanco = new Set(bancos.map(item => item.id));
      const idsContables = new Set(contabilidades.map(item => item.id));
      const yaAsignado = prev.some(otro => {
        if (otro.id === resultadoId || (otro.estado !== 'perfecto' && otro.estado !== 'parcial')) return false;
        const otrosBancos = new Set([
          otro.bancoId || '',
          ...(otro.bancosRelacionados || []).map(item => item.id),
        ]);
        const otrosContables = new Set([
          otro.contableId || '',
          ...(otro.contabilidadesRelacionadas || []).map(item => item.id),
        ]);
        return [...idsBanco].some(id => otrosBancos.has(id)) ||
          [...idsContables].some(id => otrosContables.has(id));
      });

      if (yaAsignado) {
        return { ...resultado, detalles: 'Una o más partidas ya están vinculadas a otra conciliación. No se confirmó el grupo.' };
      }

      return {
        ...resultado,
        estado: validacionGrupo.fechasCoinciden ? 'perfecto' : 'parcial',
        grupoConfirmadoManualmente: true,
        detalles: `${resultado.detalles} · Grupo revisado y confirmado manualmente; suma exacta y partidas verificadas.${validacionGrupo.fechasCoinciden ? ' Fechas coincidentes.' : ' Las fechas difieren; se conserva el estado parcial.'}`,
      };
    }));
  };

  const handleAnalyze = async () => {
    if (filesBanco.length === 0) return;
    setStep(2);
    setProgress(0);
    setResultados([]);
    setResumenConciliacion(null);
    setConciliacionGuardadaId(null);
    setValidacionesSaldos([]);
    const tick = setInterval(() => setProgress(p => Math.min(p + 8, 85)), 300);

    try {
      const advertencias: string[] = [];
      const validacionesSaldoActuales: string[] = [];
      const convertirArchivo = async (archivo: File, origen: 'banco' | 'contable') => {
        const resultado = origen === 'banco'
          ? await parsearEstadoCuentaBancario(archivo)
          : await parsearLibroMayorBancario(archivo);
        if (!resultado.ok || resultado.movimientos.length === 0) {
          const detalle = resultado.advertencias.join(' ');
          throw new Error(
            `${origen === 'banco' ? 'Estado bancario' : 'Libro mayor'} "${archivo.name}": ${detalle || 'no se encontraron movimientos estructurados.'}`
          );
        }
        if (resultado.advertencias.length) {
          advertencias.push(`${archivo.name}: ${resultado.advertencias.join(' ')}`);
        }
        if (resultado.validacionSaldos?.validable) {
          const validacion = resultado.validacionSaldos;
          validacionesSaldoActuales.push(
            `${archivo.name}: ${validacion.consistente ? 'saldos continuos' : 'inconsistencias detectadas'}; saldo inicial inferido ${fmtMonto(validacion.saldoInicialInferido || 0)}; último saldo mostrado ${fmtMonto(validacion.saldoFinalDocumento || 0)}; ${validacion.movimientosConSaldo} movimientos con saldo.`,
          );
        }
        return resultado.movimientos.map((movimiento, indice) => ({
          id: `${origen}:${archivo.name}:${archivo.size}:${archivo.lastModified}:${indice}`,
          fecha: movimiento.fecha,
          referencia: movimiento.referencia,
          descripcion: movimiento.descripcion,
          monto: movimiento.monto,
        }));
      };

      const movimientosBanco = (await Promise.all(
        filesBanco.map(archivo => convertirArchivo(archivo, 'banco'))
      )).flat();

      let movimientosContables: Array<{
        id: string;
        fecha: string;
        referencia: string;
        descripcion: string;
        monto: number;
      }> = [];

      if (filesContable.length > 0) {
        movimientosContables = (await Promise.all(
          filesContable.map(archivo => convertirArchivo(archivo, 'contable'))
        )).flat();
      } else {
        const empresaId = activeEmpresaId == null ? '' : String(activeEmpresaId);
        if (!empresaId) {
          throw new Error('Selecciona una empresa antes de conciliar contra el libro mayor local.');
        }

        const [asientos, cuentas] = await Promise.all([
          db.asientosContables.where('empresaId').equals(empresaId).toArray(),
          db.cuentasContables.where('empresaId').equals(empresaId).toArray(),
        ]);

        const cuentasBanco = cuentas.filter(cuenta =>
          /banco|institucion financiera/i.test(cuenta.nombre || '') ||
          /^1\.1\.02(?:\.|$)/.test(cuenta.codigo || '')
        );
        const cuentasUnicas = new Set(
          cuentasBanco.map(cuenta => String(cuenta.id || cuenta.codigo))
        );
        if (cuentasBanco.length === 0) {
          throw new Error('La empresa no tiene una cuenta bancaria identificable en su plan de cuentas. Revisa el nombre o código de la cuenta.');
        }
        if (cuentasUnicas.size > 1) {
          throw new Error('La empresa tiene varias cuentas bancarias. Para evitar mezclar movimientos, selecciona/exporta el libro mayor de una sola cuenta bancaria antes de conciliar.');
        }
        const codigosBanco = new Set(cuentasBanco.map(cuenta => cuenta.codigo));
        const idsBanco = new Set(cuentasBanco.map(cuenta => cuenta.id));

        movimientosContables = asientos
          .filter(asiento => asiento.estado === 'asentado')
          .flatMap(asiento =>
            (asiento.lineas || []).flatMap((linea, indice) => {
              const codigoLinea = String(linea.cuentaCodigo || '').trim();
              const esCuentaBanco =
                idsBanco.has(linea.cuentaId) ||
                Array.from(codigosBanco).some(codigo =>
                  codigoLinea === codigo || codigoLinea.startsWith(`${codigo}.`)
                );
              if (!esCuentaBanco) return [];

              const debe = Number(linea.debe || 0);
              const haber = Number(linea.haber || 0);
              if (!Number.isFinite(debe) || !Number.isFinite(haber) || (debe === 0 && haber === 0)) {
                return [];
              }

              return [{
                id: `asiento:${asiento.id || 'sin-id'}:${indice}`,
                fecha: asiento.fecha,
                referencia: asiento.documentoRef || '',
                descripcion: asiento.descripcion || linea.cuentaNombre || 'Movimiento de cuenta bancaria',
                // En una cuenta de activo, Debe aumenta el saldo y Haber lo reduce.
                monto: debe - haber,
              }];
            })
          );
      }

      if (movimientosBanco.length === 0) {
        throw new Error('No se extrajeron movimientos del estado bancario. No se generó ningún resultado.');
      }

      const filtroPeriodo = filtrarMovimientosAlPeriodoBancario(
        movimientosBanco,
        movimientosContables,
        3,
      );
      const cantidadMovimientosContablesFueraPeriodo = filtroPeriodo.movimientosFueraDePeriodo.length;
      movimientosContables = filtroPeriodo.movimientosIncluidos;
      if (cantidadMovimientosContablesFueraPeriodo > 0) {
        advertencias.push(
          `${cantidadMovimientosContablesFueraPeriodo} movimiento(s) del libro mayor quedaron fuera del período bancario ${filtroPeriodo.periodoDesde || 'sin fecha'} a ${filtroPeriodo.periodoHasta || 'sin fecha'} (tolerancia de 3 días). No se compararon ni se marcaron como faltantes.`,
        );
      }

      clearInterval(tick);
      setProgress(100);

      const sumarPositivos = (movimientos: Array<{ monto: number }>) =>
        movimientos.reduce((total, movimiento) => total + Math.max(0, Number(movimiento.monto) || 0), 0);
      const sumarNegativos = (movimientos: Array<{ monto: number }>) =>
        movimientos.reduce((total, movimiento) => total + Math.abs(Math.min(0, Number(movimiento.monto) || 0)), 0);
      const ingresosBanco = sumarPositivos(movimientosBanco);
      const egresosBanco = sumarNegativos(movimientosBanco);
      const ingresosContables = sumarPositivos(movimientosContables);
      const egresosContables = sumarNegativos(movimientosContables);
      const resumen = {
        archivosBanco: filesBanco.map(archivo => archivo.name),
        archivosContables: filesContable.map(archivo => archivo.name),
        cantidadMovimientosBanco: movimientosBanco.length,
        cantidadMovimientosContables: movimientosContables.length,
        periodoDesde: filtroPeriodo.periodoDesde,
        periodoHasta: filtroPeriodo.periodoHasta,
        cantidadMovimientosContablesFueraPeriodo,
        ingresosBanco,
        egresosBanco,
        netoBanco: ingresosBanco - egresosBanco,
        ingresosContables,
        egresosContables,
        netoContable: ingresosContables - egresosContables,
        diferenciaNeta: (ingresosBanco - egresosBanco) - (ingresosContables - egresosContables),
      };
      setResumenConciliacion(resumen);

      const cruces = conciliarMovimientos(movimientosBanco, movimientosContables, 3);
      const nuevosResultados: MatchResult[] = cruces.map(resultado => {
        const banco = resultado.banco;
        const contable = resultado.contabilidad;
        const bancosRelacionados = resultado.bancosRelacionados || (banco ? [banco] : []);
        const contabilidadesRelacionadas = resultado.contabilidadesRelacionadas || (contable ? [contable] : []);
        const fechaTexto = (fecha: string | Date | number | undefined) => {
          if (fecha instanceof Date) return fecha.toLocaleDateString('es-EC');
          return fecha == null ? '---' : String(fecha);
        };
        const referenciaTexto = (referencia: string | null | undefined, id: string | undefined) =>
          referencia?.trim() || (id ? `ID ${id}` : '---');
        const referenciasBanco = bancosRelacionados.map(item =>
          referenciaTexto(item.referencia, item.id)
        );
        const referenciasContables = contabilidadesRelacionadas.map(item =>
          referenciaTexto(item.referencia, item.id)
        );
        const esGrupoBanco = bancosRelacionados.length > 1;
        const esGrupoContable = contabilidadesRelacionadas.length > 1;
        const detalleGrupo = [
          esGrupoBanco ? `Movimientos bancarios: ${referenciasBanco.join(' + ')}` : '',
          esGrupoContable ? `Asientos contables: ${referenciasContables.join(' + ')}` : '',
        ].filter(Boolean).join(' | ');

        return {
          id: resultado.id,
          comprobanteBanco: esGrupoBanco
            ? `${bancosRelacionados.length} movimientos agrupados`
            : referenciaTexto(banco?.referencia, banco?.id),
          comprobanteContable: esGrupoContable
            ? `${contabilidadesRelacionadas.length} asientos agrupados`
            : referenciaTexto(contable?.referencia, contable?.id),
          fechaBanco: fechaTexto(banco?.fecha),
          fechaContable: fechaTexto(contable?.fecha),
          descripcion: banco?.descripcion || contable?.descripcion || 'Movimiento sin descripción',
          monto: esGrupoBanco
            ? bancosRelacionados.reduce((total, item) => total + Number(item.monto || 0), 0)
            : banco?.monto !== undefined ? Number(banco.monto) : Number(contable?.monto || 0),
          estado: resultado.estado,
          detalles: [resultado.observacion, detalleGrupo].filter(Boolean).join(' · '),
          bancoId: bancosRelacionados.length === 1 ? bancosRelacionados[0].id : undefined,
          contableId: esGrupoContable ? undefined : contable?.id,
          tipoCoincidencia: resultado.tipoCoincidencia,
          tipoIncidencia: resultado.tipoIncidencia,
          bancosRelacionados: resultado.tipoCoincidencia ? bancosRelacionados.map(item => ({
            id: item.id,
            referencia: referenciaTexto(item.referencia, item.id),
            fecha: fechaTexto(item.fecha),
            descripcion: item.descripcion || '',
            monto: Number(item.monto || 0),
          })) : undefined,
          contabilidadesRelacionadas: resultado.tipoCoincidencia ? contabilidadesRelacionadas.map(item => ({
            id: item.id,
            referencia: referenciaTexto(item.referencia, item.id),
            fecha: fechaTexto(item.fecha),
            descripcion: item.descripcion || '',
            monto: Number(item.monto || 0),
          })) : undefined,
          candidatosContables: (resultado.candidatosContables || [])
            .map(id => movimientosContables.find(movimiento => movimiento.id === id))
            .filter((movimiento): movimiento is NonNullable<typeof movimiento> => Boolean(movimiento))
            .map(movimiento => ({
              id: movimiento.id,
              referencia: movimiento.referencia || movimiento.id,
              fecha: String(movimiento.fecha),
              descripcion: movimiento.descripcion || '',
              monto: movimiento.monto,
            })),
        };
      });

      setResultados(nuevosResultados);
      setValidacionesSaldos(validacionesSaldoActuales);
      if (advertencias.length || validacionesSaldoActuales.length) {
        const seccionSaldos = validacionesSaldoActuales.length
          ? `\n\nValidación de continuidad de saldos:\n${validacionesSaldoActuales.join('\n')}`
          : '';
        const seccionAdvertencias = advertencias.length
          ? `Advertencias:\n${advertencias.join('\n')}`
          : 'No se detectaron advertencias de extracción.';
        alert(`Resumen de conciliación:\n\n${seccionAdvertencias}${seccionSaldos}`);
      } else if (movimientosContables.length === 0) {
        alert('Se importó el estado bancario, pero no se encontraron movimientos bancarios en el libro mayor local. Todos los movimientos del banco se muestran como pendientes; revisa la empresa y sus asientos asentados.');
      }
      setTimeout(() => setStep(3), 250);
    } catch (err: any) {
      clearInterval(tick);
      alert(`No fue posible completar la conciliación: ${err?.message || String(err)}`);
      setResultados([]);
      setValidacionesSaldos([]);
      setStep(1);
    }
  };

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

    // PERÍODO ANALIZADO Y CONTROL DE ALCANCE
    sheet.mergeCells('A4:I4')
    const periodoCell = sheet.getCell('A4')
    periodoCell.value = `Período bancario: ${resumenConciliacion?.periodoDesde || 'No determinado'} a ${resumenConciliacion?.periodoHasta || 'No determinado'} | Movimientos del mayor fuera del período no comparados: ${resumenConciliacion?.cantidadMovimientosContablesFueraPeriodo ?? 0}`
    periodoCell.font = { size: 9, color: { argb: 'FF475569' }, italic: true }
    periodoCell.alignment = { vertical: 'middle', horizontal: 'left' }
    sheet.getRow(4).height = 18

    // RESUMEN EJECUTIVO
    sheet.addRow([])
    sheet.mergeCells(`A5:I5`)
    const resHdr = sheet.getCell('A5')
    resHdr.value = 'RESUMEN EJECUTIVO'
    resHdr.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 }
    resHdr.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } }
    resHdr.alignment = { horizontal: 'center', vertical: 'middle' }
    sheet.getRow(5).height = 20

    const perfecto = resultados.filter(r => r.estado === 'perfecto').length
    const parcial = resultados.filter(r => r.estado === 'parcial').length
    const porRevisar = resultados.filter(r => r.estado === 'por_revisar').length
    const faltante = resultados.filter(r => r.estado === 'no_registrado').length
    const totalIng = resumenConciliacion?.ingresosBanco ?? 0
    const totalEg = resumenConciliacion?.egresosBanco ?? 0

    const mkRes = (label: string, qty: number, note: string, bg: string, fg: string) => {
      const rw = sheet.addRow([label, qty, note, '', '', '', '', '', ''])
      rw.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } }
      rw.getCell(1).font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 }
      rw.getCell(2).font = { bold: true, size: 14, color: { argb: fg } }
      rw.getCell(3).font = { color: { argb: 'FF374151' }, italic: true }
      rw.height = 20
    }
    mkRes('✓ VERIFICADOS (MATCH PERFECTO)', perfecto, 'Cruce exacto de monto y fecha entre banco y contabilidad', 'FF15803D', 'FF15803D')
    mkRes('⚠ PARCIALES (TOLERANCIA ≤3 DÍAS)', parcial, 'Monto coincide pero con diferencia de fechas permitida', 'FFB45309', 'FFB45309')
    mkRes('⌕ COINCIDENCIAS POR REVISAR', porRevisar, 'Hay varios asientos posibles: el contador debe elegir uno', 'FF7C3AED', 'FF7C3AED')
    mkRes('✗ FALTANTES / NO REGISTRADOS', faltante, 'Sólo aparecen en un lado — requieren revisión contable', 'FFB91C1C', 'FFB91C1C')

    if (validacionesSaldos.length > 0) {
      sheet.addRow([])
      const balanceHeader = sheet.addRow(['VALIDACIÓN DE CONTINUIDAD DE SALDOS'])
      sheet.mergeCells(`A${balanceHeader.number}:I${balanceHeader.number}`)
      balanceHeader.getCell(1).font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 }
      balanceHeader.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } }
      for (const resumen of validacionesSaldos) {
        const row = sheet.addRow([resumen])
        sheet.mergeCells(`A${row.number}:I${row.number}`)
        row.getCell(1).alignment = { wrapText: true, vertical: 'middle' }
        row.height = 26
      }
    }

    const totRow = sheet.addRow(['', '', '', '', '', `INGRESOS: $${totalIng.toLocaleString('es-EC',{minimumFractionDigits:2})}`, `EGRESOS: $${totalEg.toLocaleString('es-EC',{minimumFractionDigits:2})}`, `NETO BANCO: ${(totalIng-totalEg).toLocaleString('es-EC',{minimumFractionDigits:2})}`, ''])
    totRow.font = { bold: true, size: 11 }
    totRow.getCell(6).font = { bold: true, color: { argb: 'FF15803D' }, size: 11 }
    totRow.getCell(7).font = { bold: true, color: { argb: 'FFB91C1C' }, size: 11 }
    totRow.getCell(8).font = { bold: true, color: { argb: (totalIng - totalEg) >= 0 ? 'FF15803D' : 'FFB91C1C' }, size: 11 }
    totRow.height = 24
    const mayorRow = sheet.addRow([
      '', '', '', '', '',
      `INGRESOS MAYOR: ${(resumenConciliacion?.ingresosContables ?? 0).toLocaleString('es-EC',{minimumFractionDigits:2})}`,
      `EGRESOS MAYOR: ${(resumenConciliacion?.egresosContables ?? 0).toLocaleString('es-EC',{minimumFractionDigits:2})}`,
      `DIF. NETO: ${(resumenConciliacion?.diferenciaNeta ?? 0).toLocaleString('es-EC',{minimumFractionDigits:2})}`,
      '',
    ])
    mayorRow.font = { bold: true, size: 10 }
    mayorRow.getCell(6).font = { bold: true, color: { argb: 'FF15803D' } }
    mayorRow.getCell(7).font = { bold: true, color: { argb: 'FFB91C1C' } }
    mayorRow.getCell(8).font = { bold: true, color: { argb: (resumenConciliacion?.diferenciaNeta ?? 0) === 0 ? 'FF15803D' : 'FFB91C1C' } }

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

    const orden: Record<string, number> = { perfecto: 1, parcial: 2, por_revisar: 3, no_registrado: 4 }
    const ordenados = [...resultados].sort((a, b) => orden[a.estado] - orden[b.estado])

    ordenados.forEach(r => {
      const label = r.estado === 'perfecto' ? '✓ VERIFICADO' : r.estado === 'parcial' ? '⚠ PARCIAL' : r.estado === 'por_revisar' ? '⌕ POR REVISAR' : '✗ FALTANTE'
      const dataRow = sheet.addRow([
        label, r.comprobanteBanco || '-', r.comprobanteContable || '-',
        r.fechaBanco || '-', r.fechaContable || '-', r.descripcion || '-',
        r.monto > 0 ? r.monto : '', r.monto < 0 ? Math.abs(r.monto) : '', r.detalles || '-'
      ])
      dataRow.height = 20
      const bgArgb = r.estado === 'perfecto' ? 'FFF0FDF4' : r.estado === 'parcial' ? 'FFFEFCE8' : r.estado === 'por_revisar' ? 'FFF5F3FF' : 'FFFEF2F2'
      const fgArgb = r.estado === 'perfecto' ? 'FF15803D' : r.estado === 'parcial' ? 'FFB45309' : r.estado === 'por_revisar' ? 'FF7C3AED' : 'FFB91C1C'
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
              <FileDropZone title={"1. Estado de cuenta bancario (PDF con texto o escaneado · OCR local / CSV / Excel / TXT)"} files={filesBanco} setFiles={setFilesBanco} accept=".csv,.xlsx,.xls,.pdf,.txt" />
              <FileDropZone title={filesContable.length === 0 ? "2. Libro Mayor (Opcional - Usa BD Local si está vacío)" : "2. Libro Mayor (PDF con texto o escaneado · OCR local / CSV / Excel / TXT)"} files={filesContable} setFiles={setFilesContable} accept=".csv,.xlsx,.xls,.pdf,.txt" />
            </div>

            <div style={{ display: 'flex', gap: 16, justifyContent: 'center' }}>
              <button
                onClick={handleAbrirHistorial}
                style={{
                  background: 'rgba(255,255,255,0.05)', color: '#d1d5db', border: '1px solid rgba(255,255,255,0.12)',
                  padding: '16px 22px', borderRadius: 12, fontWeight: 700, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: 10, fontSize: 14
                }}
              >
                Historial de conciliaciones
              </button>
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
            
            {/* Header Resultados */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(26,29,45,0.8)', padding: '16px 24px', borderRadius: 12, border: '1px solid rgba(0,170,255,0.15)' }}>
              <div style={{ display: 'flex', gap: 24 }}>
                <div><div style={{ fontSize: 10, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{c.analizados}</div><div style={{ fontSize: 20, color: '#fff', fontWeight: 800 }}>{resultados.length}</div></div>
                <div><div style={{ fontSize: 10, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{c.perfectos}</div><div style={{ fontSize: 20, color: '#22c55e', fontWeight: 800 }}>{resultados.filter(r=>r.estado==='perfecto').length}</div></div>
                <div><div style={{ fontSize: 10, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{c.observaciones}</div><div style={{ fontSize: 20, color: '#f59e0b', fontWeight: 800 }}>{resultados.filter(r=>r.estado==='parcial' || r.estado==='por_revisar').length}</div></div>
                <div><div style={{ fontSize: 10, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{c.faltantes}</div><div style={{ fontSize: 20, color: '#ff003c', fontWeight: 800 }}>{resultados.filter(r=>r.estado==='no_registrado').length}</div></div>
              </div>
              
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <button
                  onClick={handleGuardarBorrador}
                  disabled={guardandoBorrador}
                  style={{ padding: '10px 14px', borderRadius: 8, border: '1px solid rgba(34,197,94,0.35)', background: 'rgba(34,197,94,0.08)', color: conciliacionGuardadaId ? '#86efac' : '#22c55e', fontWeight: 700, fontSize: 12, cursor: guardandoBorrador ? 'not-allowed' : 'pointer', opacity: guardandoBorrador ? 0.6 : 1 }}
                >
                  {guardandoBorrador ? 'Guardando...' : conciliacionGuardadaId ? 'Actualizar borrador' : 'Guardar borrador'}
                </button>
                <button
                  onClick={handleAbrirHistorial}
                  style={{ padding: '10px 14px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.12)', background: 'transparent', color: '#d1d5db', fontWeight: 600, fontSize: 12, cursor: 'pointer' }}
                >
                  Historial
                </button>
                <button onClick={() => { setStep(1); setFilesBanco([]); setFilesContable([]); setValidacionesSaldos([]); setResumenConciliacion(null); setConciliacionGuardadaId(null) }} style={{ padding: '10px 16px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'transparent', color: '#e0e0e0', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>
                  {c.nuevaConciliacion}
                </button>
                <button onClick={exportarExcel} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 20px', borderRadius: 8, border: 'none', background: 'linear-gradient(90deg, #22c55e, #16a34a)', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', boxShadow: '0 4px 14px rgba(34,197,94,0.3)' }}>
                  <Download size={16} /> Excel
                </button>
              </div>
            </div>

            {resumenConciliacion && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, padding: '12px 18px', borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
                <div style={{ color: '#d1d5db', fontSize: 12 }}>
                  <strong>Período bancario:</strong> {resumenConciliacion.periodoDesde || 'No determinado'} — {resumenConciliacion.periodoHasta || 'No determinado'}
                </div>
                <div style={{ color: resumenConciliacion.cantidadMovimientosContablesFueraPeriodo > 0 ? '#fbbf24' : '#9ca3af', fontSize: 12 }}>
                  <strong>{resumenConciliacion.cantidadMovimientosContablesFueraPeriodo}</strong> movimientos del mayor fuera del período no se compararon ni se marcaron como faltantes
                </div>
              </div>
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
                {resultados.map((row, idx) => {
                  const isGreen = row.estado === 'perfecto'
                  const isReview = row.estado === 'por_revisar'
                  const isOrange = row.estado === 'parcial' || isReview
                  const color = isGreen ? '#22c55e' : isReview ? '#a78bfa' : isOrange ? '#f59e0b' : '#ff003c'
                  const icon = isGreen ? <CheckCircle2 size={16} /> : isReview ? <Search size={16} /> : isOrange ? <AlertTriangle size={16} /> : <AlertCircle size={16} />
                  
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
                        {row.tipoIncidencia && (
                          <div style={{ display: 'inline-block', padding: '3px 7px', borderRadius: 5, background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.3)', color: '#fbbf24', fontSize: 9, fontWeight: 800, marginBottom: 6 }}>
                            {row.tipoIncidencia === 'posible_duplicado_bancario' ? 'POSIBLE DUPLICADO BANCARIO' : 'POSIBLE DUPLICADO CONTABLE'}
                          </div>
                        )}
                        <div style={{ display: 'inline-block', padding: '4px 8px', borderRadius: 6, background: `${color}15`, border: `1px solid ${color}30`, color, fontSize: 10, fontWeight: 700, marginBottom: 8 }}>
                          {row.detalles}
                        </div>
                        {row.tipoCoincidencia && (row.bancosRelacionados || []).length > 0 && (
                          <div style={{ padding: 8, marginBottom: 8, borderRadius: 6, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
                            <div style={{ color: '#93c5fd', fontSize: 10, fontWeight: 800, marginBottom: 5 }}>PARTIDAS DEL BANCO</div>
                            {row.bancosRelacionados?.map(item => (
                              <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 10, color: '#cbd5e1', padding: '2px 0' }}>
                                <span>{item.fecha} · {item.referencia} · {item.descripcion}</span>
                                <strong>{fmtMonto(item.monto)}</strong>
                              </div>
                            ))}
                          </div>
                        )}
                        {row.tipoCoincidencia && (row.contabilidadesRelacionadas || []).length > 0 && (
                          <div style={{ padding: 8, marginBottom: 8, borderRadius: 6, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
                            <div style={{ color: '#86efac', fontSize: 10, fontWeight: 800, marginBottom: 5 }}>PARTIDAS DEL LIBRO MAYOR</div>
                            {row.contabilidadesRelacionadas?.map(item => (
                              <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 10, color: '#cbd5e1', padding: '2px 0' }}>
                                <span>{item.fecha} · {item.referencia} · {item.descripcion}</span>
                                <strong>{fmtMonto(item.monto)}</strong>
                              </div>
                            ))}
                          </div>
                        )}
                        {row.estado === 'parcial' && row.tipoCoincidencia && !row.grupoConfirmadoManualmente && (
                          <button
                            onClick={() => confirmarGrupoManual(row.id)}
                            style={{ background: 'rgba(34,197,94,0.09)', color: '#86efac', border: '1px solid rgba(34,197,94,0.32)', padding: '5px 8px', borderRadius: 6, cursor: 'pointer', fontSize: 10, fontWeight: 800, marginBottom: 6 }}
                          >
                            Confirmar grupo revisado
                          </button>
                        )}
                        {isReview && row.candidatosContables && row.candidatosContables.length > 0 ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <select
                              value={row.candidatoSeleccionado || ''}
                              onChange={event => seleccionarCandidato(row.id, event.target.value)}
                              style={{ width: '100%', background: '#111827', color: '#e5e7eb', border: '1px solid rgba(167,139,250,0.45)', borderRadius: 6, padding: '6px 8px', fontSize: 11 }}
                            >
                              <option value="">Seleccionar asiento candidato...</option>
                              {row.candidatosContables.map(candidato => (
                                <option key={candidato.id} value={candidato.id}>
                                  {candidato.referencia} · {candidato.fecha} · {fmtMonto(candidato.monto)}
                                </option>
                              ))}
                            </select>
                            <button
                              disabled={!row.candidatoSeleccionado}
                              onClick={() => confirmarCoincidenciaManual(row.id)}
                              style={{ border: '1px solid rgba(167,139,250,0.4)', background: row.candidatoSeleccionado ? 'rgba(167,139,250,0.18)' : 'rgba(255,255,255,0.04)', color: row.candidatoSeleccionado ? '#c4b5fd' : '#6b7280', borderRadius: 6, padding: '5px 8px', fontSize: 10, cursor: row.candidatoSeleccionado ? 'pointer' : 'not-allowed' }}
                            >
                              Confirmar coincidencia manual
                            </button>
                          </div>
                        ) : row.grupoConfirmadoManualmente ? (
                          <div style={{ color: '#86efac', fontSize: 10 }}>
                            Grupo confirmado manualmente. No se modificó el libro mayor.
                          </div>
                        ) : !isGreen ? (
                          <div style={{ color: '#9ca3af', fontSize: 10 }}>
                            Revisión manual requerida. No se modificó el libro mayor.
                          </div>
                        ) : null}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

          </motion.div>
        )}
      </AnimatePresence>

      {historialVisible && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,0.72)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
          onClick={() => setHistorialVisible(false)}
        >
          <div
            style={{ width: 'min(900px, 100%)', maxHeight: '82vh', overflowY: 'auto', background: '#111827', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 16, padding: 24, boxShadow: '0 25px 80px rgba(0,0,0,0.5)' }}
            onClick={event => event.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 18 }}>
              <div>
                <h2 style={{ color: '#fff', fontSize: 19, fontWeight: 800 }}>Historial de conciliaciones</h2>
                <p style={{ color: '#9ca3af', fontSize: 12 }}>Borradores guardados localmente para la empresa seleccionada</p>
              </div>
              <button onClick={() => setHistorialVisible(false)} style={{ background: 'transparent', border: '1px solid rgba(255,255,255,0.14)', color: '#e5e7eb', padding: '8px 12px', borderRadius: 8, cursor: 'pointer' }}>
                Cerrar
              </button>
            </div>
            {historialConciliaciones.length === 0 ? (
              <div style={{ padding: 28, textAlign: 'center', color: '#9ca3af', border: '1px dashed rgba(255,255,255,0.16)', borderRadius: 12 }}>
                Todavía no hay conciliaciones guardadas para esta empresa.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {historialConciliaciones.map(registro => (
                  <button
                    key={registro.id}
                    onClick={() => handleAbrirConciliacionGuardada(registro)}
                    style={{ textAlign: 'left', display: 'grid', gridTemplateColumns: 'minmax(0, 1.6fr) repeat(3, minmax(90px, 1fr))', gap: 14, alignItems: 'center', width: '100%', padding: 14, borderRadius: 10, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', color: '#e5e7eb', cursor: 'pointer' }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>{new Date(registro.fechaCreacion).toLocaleString('es-EC')}</div>
                      <div style={{ color: '#9ca3af', fontSize: 11, marginTop: 4 }}>
                        Banco: {registro.archivosBanco.join(', ') || 'Base local'} · Mayor: {registro.archivosContables.join(', ') || 'Base local'}
                      </div>
                      <div style={{ color: '#86efac', fontSize: 10, marginTop: 5 }}>Borrador local</div>
                    </div>
                    <div>
                      <div style={{ color: '#9ca3af', fontSize: 10 }}>Movimientos banco</div>
                      <div style={{ fontSize: 14, fontWeight: 700 }}>{registro.resumen.cantidadMovimientosBanco}</div>
                    </div>
                    <div>
                      <div style={{ color: '#9ca3af', fontSize: 10 }}>Movimientos mayor</div>
                      <div style={{ fontSize: 14, fontWeight: 700 }}>{registro.resumen.cantidadMovimientosContables}</div>
                    </div>
                    <div>
                      <div style={{ color: '#9ca3af', fontSize: 10 }}>Diferencia neta</div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: registro.resumen.diferenciaNeta === 0 ? '#86efac' : '#fbbf24' }}>
                        {fmtMonto(registro.resumen.diferenciaNeta)}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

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
              🏦 <strong>Banco ({resumenConciliacion?.archivosBanco.length ?? filesBanco.length}):</strong> {(resumenConciliacion?.archivosBanco ?? filesBanco.map(f => f.name)).join(', ') || 'Base local'}
              &nbsp;&nbsp;|&nbsp;&nbsp;
              📒 <strong>Contabilidad ({resumenConciliacion?.archivosContables.length ?? filesContable.length}):</strong> {(resumenConciliacion?.archivosContables ?? filesContable.map(f => f.name)).join(', ') || 'Base local'}
            </span>
          </div>
        )}

        <div className="summary-box" style={{ marginBottom: 16, fontSize: 11 }}>
          <strong>Período del estado bancario:</strong> {resumenConciliacion?.periodoDesde || 'No determinado'} — {resumenConciliacion?.periodoHasta || 'No determinado'}
          <span style={{ marginLeft: 16 }}>Movimientos del mayor fuera del período no comparados: {resumenConciliacion?.cantidadMovimientosContablesFueraPeriodo ?? 0}</span>
        </div>

        {/* RESUMEN EJECUTIVO */}
        <div className="summary-box" style={{ display: 'flex', gap: 24, marginBottom: 20, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 13 }}><strong>Total Analizados:</strong> {resultados.length} registros</div>
          <div className="text-green" style={{ fontSize: 13 }}><strong>✓ Verificados:</strong> {resultados.filter(r=>r.estado==='perfecto').length}</div>
          <div className="text-orange" style={{ fontSize: 13 }}><strong>⚠ Parciales:</strong> {resultados.filter(r=>r.estado==='parcial').length}</div>
          <div style={{ fontSize: 13, color: '#7c3aed' }}><strong>⌕ Por revisar:</strong> {resultados.filter(r=>r.estado==='por_revisar').length}</div>
          <div className="text-red" style={{ fontSize: 13 }}><strong>✗ Faltantes:</strong> {resultados.filter(r=>r.estado==='no_registrado').length}</div>
          <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
            <span className="text-green" style={{ fontSize: 13, marginRight: 16 }}>
              <strong>Ingresos banco: </strong>${(resumenConciliacion?.ingresosBanco ?? 0).toLocaleString('es-EC',{minimumFractionDigits:2})}
            </span>
            <span className="text-red" style={{ fontSize: 13, marginRight: 16 }}>
              <strong>Egresos banco: </strong>${(resumenConciliacion?.egresosBanco ?? 0).toLocaleString('es-EC',{minimumFractionDigits:2})}
            </span>
            <span style={{ fontSize: 13, marginRight: 16 }}>
              <strong>Ingresos mayor: </strong>${(resumenConciliacion?.ingresosContables ?? 0).toLocaleString('es-EC',{minimumFractionDigits:2})}
            </span>
            <span style={{ fontSize: 13, marginRight: 16 }}>
              <strong>Egresos mayor: </strong>${(resumenConciliacion?.egresosContables ?? 0).toLocaleString('es-EC',{minimumFractionDigits:2})}
            </span>
            <span style={{ fontSize: 13 }}>
              <strong>Diferencia neta: </strong>${(resumenConciliacion?.diferenciaNeta ?? 0).toLocaleString('es-EC',{minimumFractionDigits:2})}
            </span>
          </div>
        </div>

        {validacionesSaldos.length > 0 && (
          <div className="summary-box" style={{ marginBottom: 16, fontSize: 11 }}>
            <strong>Validación de continuidad de saldos:</strong>
            <ul style={{ margin: '8px 0 0 18px' }}>
              {validacionesSaldos.map((resumen, indice) => <li key={indice}>{resumen}</li>)}
            </ul>
          </div>
        )}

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
              const o: Record<string,number> = { perfecto:1, parcial:2, por_revisar:3, no_registrado:4 }
              return o[a.estado] - o[b.estado]
            }).map((r, i) => (
              <tr key={i} className={r.estado === 'perfecto' ? 'row-green' : r.estado === 'parcial' ? 'row-orange' : r.estado === 'por_revisar' ? 'row-orange' : 'row-red'}>
                <td className={r.estado === 'perfecto' ? 'text-green' : r.estado === 'parcial' ? 'text-orange' : r.estado === 'por_revisar' ? 'text-orange' : 'text-red'}>
                  {r.estado === 'perfecto' ? '✓ VERIFICADO' : r.estado === 'parcial' ? '⚠ PARCIAL' : r.estado === 'por_revisar' ? '⌕ POR REVISAR' : '✗ FALTANTE'}
                </td>
                <td>{r.comprobanteBanco}</td>
                <td>{r.comprobanteContable}</td>
                <td>{r.fechaBanco}</td>
                <td>{r.fechaContable}</td>
                <td>{r.descripcion}</td>
                <td className="text-right text-green">{r.monto > 0 ? `$${r.monto.toFixed(2)}` : ''}</td>
                <td className="text-right text-red">{r.monto < 0 ? `$${Math.abs(r.monto).toFixed(2)}` : ''}</td>
                <td>{r.detalles}</td>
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
