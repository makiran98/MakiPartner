import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Upload, ChevronLeft, ChevronRight, CheckCircle2, AlertCircle,
  FileText, ZoomIn, ZoomOut, Download, Plus, Loader2
} from 'lucide-react'
import { useFiles } from './context/FilesContext'
import { db } from './db/database'
import { useEmpresas } from './context/EmpresasContext'
import { useT } from './context/i18nContext'
import { extraerTexto } from './localAnalyzer'
import { parsearImporteOCR } from './services/ocrAmountParser'
import { construirLineasAsientoMovil } from './services/invoiceJournalBuilder'
import { registrarBorradorEscaneoMovil } from './services/mobileInvoiceAccounting'
import type { MobileScanItem } from './services/mobileRelay'

interface CampoEstado {
  valor: string
  detectado: boolean
}

interface LineaAsiento {
  codigo: string
  nombre: string
  debe: number
  haber: number
}

interface FacturaCola {
  id: string
  archivo: File
  urlVisor: string
  extension: string
  datos: {
    proveedor: CampoEstado
    ruc: CampoEstado
    fecha: CampoEstado
    subtotal: CampoEstado
    iva: CampoEstado
    total: CampoEstado
    numero_factura: CampoEstado
    concepto: CampoEstado
    tipo: '' | 'compra' | 'venta'
  }
  asientoSugerido: LineaAsiento[] | null
  advertencias: string[]
  error: string
  asientoId?: string
  mensajeGuardado?: string
  confirmado: boolean
}


function extraerDatosDeTexto(texto: string): Partial<Record<string, string>> {
  const resultado: Partial<Record<string, string>> = {}
  const rucMatch = texto.match(/\b(\d{10,13})\b/)
  if (rucMatch) resultado.ruc = rucMatch[1]

  const facturaMatch = texto.match(/(?:fac|factura|invoice|n[°º]\.?|comprobante)[:\s#]*([0-9\-]{5,20})/i)
  if (facturaMatch) resultado.numero_factura = facturaMatch[1]

  const fechaMatch = texto.match(/(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4})/)
  if (fechaMatch) resultado.fecha = fechaMatch[1]

  const subtotalMatch = texto.match(/(?:subtotal|base\s+imponible|base)[:\s]*\$?\s*([\d,.]+)/i)
  if (subtotalMatch) resultado.subtotal = subtotalMatch[1]

  const ivaMatch = texto.match(/(?:iva|i\.v\.a|impuesto)[:\s]*\$?\s*([\d,.]+)/i)
  if (ivaMatch) resultado.iva = ivaMatch[1]

  const totalMatch = texto.match(/(?:total\s+a\s+pagar|amount\s+due|total)[:\s]*\$?\s*([\d,.]+)/i)
  if (totalMatch) resultado.total = totalMatch[1]

  return resultado
}

const fmt = (valor: number) => `${valor.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

function fechaOCRISO(value: string): string {
  const raw = value.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw
  const match = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (match) {
    const day = Number(match[1]), month = Number(match[2]), year = Number(match[3])
    const date = new Date(Date.UTC(year, month - 1, day))
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) throw new Error('La fecha OCR no es válida.')
    return year + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0')
  }
  throw new Error('La fecha OCR debe revisarse antes de enviarla al inventario.')
}

export default function OCRFacturas() {
  const t = useT()
  const { files, clearCategory } = useFiles()
  const { empresas, activeEmpresaId } = useEmpresas()
  const [cola, setCola] = useState<FacturaCola[]>([])
  const [indiceActivo, setIndiceActivo] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [confirmando, setConfirmando] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const objectUrls = useRef<string[]>([])

  const empresaActiva = useMemo(
    () => empresas.find(empresa => empresa.id === activeEmpresaId) || null,
    [empresas, activeEmpresaId]
  )
  const facturaActiva = cola[indiceActivo] || null
  const totalDebe = facturaActiva?.asientoSugerido?.reduce((sum, linea) => sum + linea.debe, 0) || 0
  const totalHaber = facturaActiva?.asientoSugerido?.reduce((sum, linea) => sum + linea.haber, 0) || 0
  const cuadra = !!facturaActiva?.asientoSugerido && Math.abs(totalDebe - totalHaber) <= 0.01

  useEffect(() => {
    if (files.facturasOCR.length > 0) {
      void agregarArchivos(files.facturasOCR)
      clearCategory('facturasOCR')
    }
  }, [files.facturasOCR])

  useEffect(() => () => {
    objectUrls.current.forEach(url => URL.revokeObjectURL(url))
    objectUrls.current = []
  }, [])

  const agregarArchivos = async (archivos: FileList | File[]) => {
    const nuevas = await Promise.all(Array.from(archivos).map(async (archivo, indice) => {
      const urlVisor = URL.createObjectURL(archivo)
      objectUrls.current.push(urlVisor)
      const extension = archivo.name.split('.').pop()?.toLowerCase() || ''
      let detectados: Partial<Record<string, string>> = {}

      try {
        const texto = await extraerTexto(archivo)
        if (texto && !texto.includes('No se pudo extraer texto')) {
          detectados = extraerDatosDeTexto(texto)
        }
      } catch (error) {
        console.warn('[OCRFacturas] No se pudo extraer texto:', error)
      }

      const campo = (key: string): CampoEstado => ({
        valor: detectados[key] || '',
        detectado: !!detectados[key],
      })

      return {
        id: `ocr-${Date.now()}-${indice}-${Math.random().toString(36).slice(2, 7)}`,
        archivo,
        urlVisor,
        extension,
        datos: {
          proveedor: { valor: '', detectado: false },
          ruc: campo('ruc'),
          fecha: campo('fecha'),
          subtotal: campo('subtotal'),
          iva: campo('iva'),
          total: campo('total'),
          numero_factura: campo('numero_factura'),
          concepto: { valor: '', detectado: false },
          tipo: '' as const,
        },
        asientoSugerido: null,
        advertencias: [],
        error: '',
        confirmado: false,
      } satisfies FacturaCola
    }))

    setIndiceActivo(cola.length)
    setCola(prev => [...prev, ...nuevas])
  }

  const actualizarCampo = (campo: Exclude<keyof FacturaCola['datos'], 'tipo'>, valor: string) => {
    setCola(prev => prev.map((item, indice) => indice !== indiceActivo ? item : ({
      ...item,
      datos: { ...item.datos, [campo]: { valor, detectado: false } },
      asientoSugerido: null,
      advertencias: [],
      error: '',
    })))
  }

  const actualizarTipo = (tipo: 'compra' | 'venta') => {
    setCola(prev => prev.map((item, indice) => indice !== indiceActivo ? item : ({
      ...item,
      datos: { ...item.datos, tipo },
      asientoSugerido: null,
      advertencias: [],
      error: '',
    })))
  }

  const construirPreview = (): boolean => {
    if (!facturaActiva) return false
    if (!activeEmpresaId || !empresaActiva?.ruc) {
      setCola(prev => prev.map((item, indice) => indice === indiceActivo
        ? { ...item, error: 'Selecciona una empresa activa con RUC registrado antes de generar el asiento.' }
        : item))
      return false
    }

    const datos = facturaActiva.datos
    if (!datos.tipo) {
      setCola(prev => prev.map((item, indice) => indice === indiceActivo
        ? { ...item, error: 'Selecciona expresamente si el comprobante es una compra o una venta.' }
        : item))
      return false
    }
    if (!datos.proveedor.valor.trim()) {
      setCola(prev => prev.map((item, indice) => indice === indiceActivo
        ? { ...item, error: 'Ingresa el nombre del proveedor o cliente para dejar trazabilidad del comprobante.' }
        : item))
      return false
    }

    const resultado = construirLineasAsientoMovil({
      tipoComprobante: datos.tipo === 'compra' ? 'Factura Compra' : 'Factura Venta',
      numeroComprobante: datos.numero_factura.valor,
      fechaEmision: datos.fecha.valor,
      emisorRuc: datos.tipo === 'compra' ? datos.ruc.valor : empresaActiva.ruc,
      subtotal: parsearImporteOCR(datos.subtotal.valor),
      iva: parsearImporteOCR(datos.iva.valor),
      total: parsearImporteOCR(datos.total.valor),
      notas: datos.concepto.valor,
    }, empresaActiva.ruc)

    if (!resultado.ok) {
      setCola(prev => prev.map((item, indice) => indice === indiceActivo
        ? { ...item, asientoSugerido: null, advertencias: [], error: resultado.error || 'No se pudo construir el asiento.' }
        : item))
      return false
    }

    setCola(prev => prev.map((item, indice) => indice !== indiceActivo ? item : ({
      ...item,
      asientoSugerido: resultado.lineas.map(linea => ({
        codigo: linea.codigo,
        nombre: linea.nombreEsperado,
        debe: linea.debe,
        haber: linea.haber,
      })),
      advertencias: resultado.advertencias,
      error: '',
    })))
    return true
  }

  const confirmarFactura = async () => {
    if (!facturaActiva || facturaActiva.confirmado || confirmando) return
    if (!facturaActiva.asientoSugerido && !construirPreview()) return
    // React actualiza el estado de forma asíncrona; reconstruimos el asiento
    // con los mismos datos antes de persistirlo y no confiamos en el preview.
    if (!activeEmpresaId || !empresaActiva?.ruc) return

    const datos = facturaActiva.datos
    let fechaInventario: string
    try { fechaInventario = fechaOCRISO(datos.fecha.valor) } catch (error) {
      const mensaje = error instanceof Error ? error.message : String(error)
      setCola(prev => prev.map((item, indice) => indice !== indiceActivo ? item : ({ ...item, error: mensaje })))
      return
    }
    if (!datos.numero_factura.valor.trim()) {
      setCola(prev => prev.map((item, indice) => indice !== indiceActivo ? item : ({ ...item, error: 'Ingresa o corrige el número de comprobante antes de confirmar.' })))
      return
    }
    const ocrDocumentoRef = (datos.ruc.valor.trim() || empresaActiva.ruc) + '-' + datos.numero_factura.valor.trim()
    const ocrExistente = await db.inventarioFacturasOCR.where('[empresaId+documentoRef]').equals([activeEmpresaId, ocrDocumentoRef]).first()
    if (ocrExistente) {
      setCola(prev => prev.map((item, indice) => indice !== indiceActivo ? item : ({ ...item, confirmado: true, asientoId: ocrExistente.asientoId, error: ocrExistente.estado === 'aplicada' ? 'Esta factura ya fue aplicada al inventario; no se duplicó.' : 'Esta factura ya está en la bandeja de inventario; no se creó otro borrador.' })))
      return
    }
    const scan: MobileScanItem = {
      id: facturaActiva.id,
      codigoDespacho: 'OCR_FACTURAS',
      empresaId: activeEmpresaId,
      empresaNombre: empresaActiva.nombre,
      ruc: empresaActiva.ruc,
      tipoComprobante: datos.tipo === 'compra' ? 'Factura Compra' : 'Factura Venta',
      numeroComprobante: datos.numero_factura.valor,
      fecha: fechaInventario,
      fechaEmision: fechaInventario,
      subtotal: parsearImporteOCR(datos.subtotal.valor),
      iva: parsearImporteOCR(datos.iva.valor),
      total: parsearImporteOCR(datos.total.valor),
      emisorRuc: datos.tipo === 'compra' ? datos.ruc.valor : empresaActiva.ruc,
      emisorNombre: datos.proveedor.valor,
      notas: datos.concepto.valor,
      status: 'pendiente',
      scannedAt: new Date().toISOString(),
    }

    setConfirmando(true)
    try {
      const resultado = await registrarBorradorEscaneoMovil(scan)
      if (!resultado.ok || !resultado.asientoId) {
        setCola(prev => prev.map((item, indice) => indice !== indiceActivo ? item : ({
          ...item,
          error: '',
        mensajeGuardado: resultado.mensaje,
        })))
        return
      }

      // La cabecera OCR se envía a la bandeja de inventario, pero no genera stock.
      // El usuario debe asociar manualmente cada línea a un producto y confirmar cantidades.
      await db.inventarioFacturasOCR.put({
        id: 'ocrinv-' + facturaActiva.id,
        empresaId: activeEmpresaId,
        numeroComprobante: datos.numero_factura.valor.trim(),
        documentoRef: ocrDocumentoRef,
        tipo: datos.tipo,
        fecha: fechaInventario,
        total: parsearImporteOCR(datos.total.valor),
        proveedorRuc: datos.ruc.valor.trim(),
        proveedorNombre: datos.proveedor.valor.trim(),
        asientoId: resultado.asientoId,
        archivoNombre: facturaActiva.archivo.name,
        estado: 'pendiente',
        creadoEn: new Date().toISOString(),
      })

      setCola(prev => prev.map((item, indice) => indice !== indiceActivo ? item : ({
        ...item,
        confirmado: true,
        asientoId: resultado.asientoId,
        error: resultado.mensaje,
        advertencias: [...item.advertencias, ...resultado.advertencias],
      })))

      if (indiceActivo < cola.length - 1) setIndiceActivo(indiceActivo + 1)
    } catch (error) {
      const mensaje = error instanceof Error ? error.message : String(error)
      setCola(prev => prev.map((item, indice) => indice !== indiceActivo ? item : ({
        ...item,
        error: `No se completó el guardado OCR / bandeja de inventario: ${mensaje}`,
      })))
    } finally {
      setConfirmando(false)
    }
  }

  const exportarExcel = async () => {
    if (cola.length === 0) return
    const ExcelJS = await import('exceljs')
    const { saveAs } = await import('file-saver')
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('Facturas')

    ws.columns = [
      { header: 'Archivo', key: 'archivo', width: 25 },
      { header: 'Tipo', key: 'tipo', width: 14 },
      { header: 'Tercero', key: 'tercero', width: 30 },
      { header: 'RUC / ID', key: 'ruc', width: 17 },
      { header: 'No. Factura', key: 'factura', width: 22 },
      { header: 'Fecha', key: 'fecha', width: 14 },
      { header: 'Subtotal', key: 'subtotal', width: 14 },
      { header: 'IVA', key: 'iva', width: 12 },
      { header: 'Total', key: 'total', width: 14 },
      { header: 'Cuentas sugeridas', key: 'cuenta', width: 38 },
      { header: 'Estado de Diario', key: 'estado', width: 28 },
    ]
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0055FF' } }

    cola.forEach(item => {
      const datos = item.datos
      ws.addRow({
        archivo: item.archivo.name,
        tipo: datos.tipo || 'Pendiente de clasificar',
        tercero: datos.proveedor.valor,
        ruc: datos.ruc.valor,
        factura: datos.numero_factura.valor,
        fecha: datos.fecha.valor,
        subtotal: parsearImporteOCR(datos.subtotal.valor) || 0,
        iva: parsearImporteOCR(datos.iva.valor) || 0,
        total: parsearImporteOCR(datos.total.valor) || 0,
        cuenta: (item.asientoSugerido || []).map(linea => `${linea.codigo} ${linea.nombre}`).join('; '),
        estado: item.confirmado ? `Borrador guardado: ${item.asientoId || ''}` : item.error || 'Pendiente de revisión',
      })
    })

    const buffer = await wb.xlsx.writeBuffer()
    saveAs(new Blob([buffer]), `Facturas_${Date.now()}.xlsx`)
  }

  const eliminarFactura = (indice: number) => {
    const item = cola[indice]
    if (item) {
      URL.revokeObjectURL(item.urlVisor)
      objectUrls.current = objectUrls.current.filter(url => url !== item.urlVisor)
    }
    setCola(prev => prev.filter((_, index) => index !== indice))
    setIndiceActivo(actual => Math.max(0, Math.min(actual >= indice ? actual - 1 : actual, cola.length - 2)))
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0, height: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ color: '#fff', fontWeight: 900, fontSize: 20, margin: 0 }}>{t.hub?.ocrFacturas || 'OCR de Facturas'}</h1>
          <p style={{ color: '#6b7280', fontSize: 13, margin: '4px 0 0' }}>
            Extrae datos, revisa la clasificación y guarda un borrador real en el Diario General.
          </p>
          <p style={{ color: empresaActiva ? '#38bdf8' : '#f87171', fontSize: 11, margin: '5px 0 0' }}>
            Empresa activa: {empresaActiva?.nombre || 'No seleccionada'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={exportarExcel} disabled={cola.length === 0} style={{ display: 'flex', alignItems: 'center', gap: 6, background: cola.length > 0 ? 'rgba(34,197,94,0.15)' : 'rgba(255,255,255,0.05)', border: `1px solid ${cola.length > 0 ? 'rgba(34,197,94,0.3)' : 'rgba(255,255,255,0.1)'}`, borderRadius: 8, padding: '8px 14px', color: cola.length > 0 ? '#22c55e' : '#6b7280', fontSize: 13, cursor: cola.length > 0 ? 'pointer' : 'not-allowed', fontWeight: 600 }}>
            <Download size={14} /> Exportar Excel
          </button>
          <button onClick={() => fileRef.current?.click()} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'linear-gradient(90deg,#00aaff,#0055ff)', border: 'none', borderRadius: 8, padding: '8px 18px', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
            <Upload size={14} /> {t.ocrFacturas?.agregarFacturas || 'Agregar Facturas'}
          </button>
          <input ref={fileRef} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.txt,.csv" style={{ display: 'none' }} onChange={event => { if (event.target.files) void agregarArchivos(event.target.files) }} />
        </div>
      </div>

      {cola.length === 0 ? (
        <div
          onDragOver={event => event.preventDefault()}
          onDrop={event => { event.preventDefault(); void agregarArchivos(event.dataTransfer.files) }}
          onClick={() => fileRef.current?.click()}
          style={{ flex: 1, borderRadius: 18, border: '2px dashed rgba(255,255,255,0.1)', background: 'rgba(15,17,26,0.5)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', gap: 16 }}
        >
          <div style={{ width: 80, height: 80, borderRadius: '50%', background: 'rgba(0,170,255,0.08)', border: '1px dashed rgba(0,170,255,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#00aaff' }}>
            <FileText size={34} />
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ color: '#e0e0e0', fontWeight: 700, fontSize: 15, marginBottom: 8 }}>{t.ocrFacturas?.arrastraFacturas || 'Arrastra tus facturas aquí'}</div>
            <div style={{ color: '#6b7280', fontSize: 13 }}>PDF, JPG, PNG, TXT o CSV. Revisa manualmente los campos detectados antes de guardar.</div>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 16, flex: 1, minHeight: 0 }}>
          <div style={{ width: 200, display: 'flex', flexDirection: 'column', gap: 6, overflowY: 'auto', flexShrink: 0 }}>
            {cola.map((item, indice) => (
              <div key={item.id} style={{ display: 'flex', alignItems: 'stretch', gap: 4 }}>
                <button onClick={() => setIndiceActivo(indice)} style={{ flex: 1, background: indice === indiceActivo ? 'rgba(0,170,255,0.1)' : 'rgba(26,29,45,0.8)', border: `1px solid ${indice === indiceActivo ? 'rgba(0,170,255,0.4)' : 'rgba(255,255,255,0.06)'}`, borderRadius: 10, padding: '10px 12px', textAlign: 'left', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 }}>
                  {item.confirmado ? <CheckCircle2 size={14} style={{ color: '#22c55e', flexShrink: 0 }} /> : <FileText size={14} style={{ color: indice === indiceActivo ? '#00aaff' : '#4b5563', flexShrink: 0 }} />}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ color: indice === indiceActivo ? '#e0e0e0' : '#9ca3af', fontSize: 11, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.archivo.name}</div>
                    <div style={{ fontSize: 10, color: item.confirmado ? '#22c55e' : item.error ? '#f87171' : '#6b7280', marginTop: 2 }}>
                      {item.confirmado ? 'Borrador guardado' : item.error ? 'Revisar datos' : item.datos.tipo || 'Tipo pendiente'}
                    </div>
                  </div>
                </button>
                {!item.confirmado && <button onClick={() => eliminarFactura(indice)} title="Quitar factura" style={{ padding: '0 7px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.18)', borderRadius: 7, color: '#f87171', cursor: 'pointer' }}>×</button>}
              </div>
            ))}
            <button onClick={() => fileRef.current?.click()} style={{ padding: 8, borderRadius: 8, border: '1px dashed rgba(255,255,255,0.1)', background: 'transparent', color: '#6b7280', fontSize: 11, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'center' }}>
              <Plus size={12} /> Agregar más
            </button>
          </div>

          <div style={{ flex: 1, background: 'rgba(15,17,26,0.8)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 14, display: 'flex', flexDirection: 'column', overflow: 'hidden', minWidth: 0 }}>
            <div style={{ padding: '10px 14px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ color: '#9ca3af', fontSize: 12, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{facturaActiva?.archivo.name}</span>
              <button onClick={() => setZoom(value => Math.max(0.5, value - 0.2))} style={{ background: 'rgba(255,255,255,0.05)', border: 'none', borderRadius: 5, width: 24, height: 24, color: '#9ca3af', cursor: 'pointer' }}><ZoomOut size={12} /></button>
              <span style={{ color: '#6b7280', fontSize: 11 }}>{Math.round(zoom * 100)}%</span>
              <button onClick={() => setZoom(value => Math.min(2, value + 0.2))} style={{ background: 'rgba(255,255,255,0.05)', border: 'none', borderRadius: 5, width: 24, height: 24, color: '#9ca3af', cursor: 'pointer' }}><ZoomIn size={12} /></button>
            </div>
            <div style={{ flex: 1, overflow: 'auto', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 16 }}>
              {facturaActiva && ['jpg', 'jpeg', 'png'].includes(facturaActiva.extension) ? (
                <img src={facturaActiva.urlVisor} alt="Factura" style={{ maxWidth: '100%', transform: `scale(${zoom})`, transformOrigin: 'top center', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8 }} />
              ) : (
                <div style={{ color: '#4b5563', textAlign: 'center', paddingTop: 40 }}>
                  <FileText size={48} style={{ marginBottom: 12 }} />
                  <div style={{ fontSize: 13 }}>Vista previa no disponible para este formato. Completa los campos a la derecha manualmente.</div>
                </div>
              )}
            </div>
          </div>

          {facturaActiva && (
            <div style={{ width: 340, display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto', flexShrink: 0 }}>
              <div style={{ display: 'flex', gap: 8 }}>
                {(['compra', 'venta'] as const).map(tipo => (
                  <button key={tipo} disabled={facturaActiva.confirmado} onClick={() => actualizarTipo(tipo)} style={{ flex: 1, padding: 8, borderRadius: 8, border: `1px solid ${facturaActiva.datos.tipo === tipo ? 'rgba(0,170,255,0.5)' : 'rgba(255,255,255,0.08)'}`, background: facturaActiva.datos.tipo === tipo ? 'rgba(0,170,255,0.1)' : 'rgba(15,17,26,0.5)', color: facturaActiva.datos.tipo === tipo ? '#00aaff' : '#6b7280', fontSize: 12, fontWeight: facturaActiva.datos.tipo === tipo ? 700 : 500, cursor: facturaActiva.confirmado ? 'not-allowed' : 'pointer' }}>
                    {tipo === 'compra' ? '📥 Compra' : '📤 Venta'}
                  </button>
                ))}
              </div>

              {[
                { key: 'proveedor', label: facturaActiva.datos.tipo === 'venta' ? 'Cliente / Razón Social' : 'Proveedor / Razón Social' },
                { key: 'ruc', label: facturaActiva.datos.tipo === 'venta' ? 'RUC / ID del cliente' : 'RUC del proveedor (emisor)' },
                { key: 'numero_factura', label: 'Número real de factura' },
                { key: 'fecha', label: 'Fecha de emisión' },
                { key: 'subtotal', label: 'Subtotal / base imponible' },
                { key: 'iva', label: 'IVA registrado' },
                { key: 'total', label: 'Total de factura' },
                { key: 'concepto', label: 'Detalle de compra / concepto' },
              ].map(({ key, label }) => {
                const campo = facturaActiva.datos[key as keyof FacturaCola['datos']] as CampoEstado
                return (
                  <div key={key}>
                    <label style={{ color: '#6b7280', fontSize: 11, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 }}>
                      {label}
                      {campo.detectado && <span style={{ color: '#22c55e', fontSize: 10 }}>OCR</span>}
                      {!campo.detectado && campo.valor && <span style={{ color: '#f59e0b', fontSize: 10 }}>Manual</span>}
                    </label>
                    <input disabled={facturaActiva.confirmado} value={campo.valor} onChange={event => actualizarCampo(key as Exclude<keyof FacturaCola['datos'], 'tipo'>, event.target.value)} style={{ width: '100%', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '8px 12px', color: '#e0e0e0', fontSize: 13, boxSizing: 'border-box' }} placeholder={`Ingresa ${label.toLowerCase()}...`} />
                  </div>
                )
              })}

              {facturaActiva.error && (
                <div style={{ padding: 10, borderRadius: 8, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', color: '#fca5a5', fontSize: 11, display: 'flex', gap: 7 }}>
                  <AlertCircle size={15} style={{ flexShrink: 0 }} /> {facturaActiva.error}
                </div>
              )}

              {!facturaActiva.asientoSugerido && !facturaActiva.confirmado && (
                <button onClick={construirPreview} style={{ padding: 12, borderRadius: 10, border: 'none', background: 'linear-gradient(90deg,#00c896,#0055ff)', color: '#000', fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>
                  ⚡ Validar y generar asiento
                </button>
              )}

              {facturaActiva.asientoSugerido && (
                <div style={{ background: 'rgba(26,29,45,0.9)', border: '1px solid rgba(0,170,255,0.15)', borderRadius: 12, overflow: 'hidden' }}>
                  <div style={{ padding: '12px 14px', borderBottom: '1px solid rgba(255,255,255,0.06)', color: '#fff', fontWeight: 700, fontSize: 13 }}>
                    Asiento contable sugerido · pendiente de guardar
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead><tr style={{ background: 'rgba(0,0,0,0.2)' }}>
                      <th style={{ padding: '7px 10px', textAlign: 'left', color: '#6b7280' }}>Cuenta</th>
                      <th style={{ padding: '7px 10px', textAlign: 'right', color: '#6b7280' }}>Debe</th>
                      <th style={{ padding: '7px 10px', textAlign: 'right', color: '#6b7280' }}>Haber</th>
                    </tr></thead>
                    <tbody>
                      {facturaActiva.asientoSugerido.map((linea, indice) => (
                        <tr key={indice} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                          <td style={{ padding: '7px 10px' }}>
                            <div style={{ color: '#e0e0e0', fontWeight: 600 }}>{linea.codigo}</div>
                            <div style={{ color: '#6b7280', fontSize: 10 }}>{linea.nombre}</div>
                          </td>
                          <td style={{ padding: '7px 10px', textAlign: 'right', color: '#00c896' }}>{linea.debe > 0 ? fmt(linea.debe) : '—'}</td>
                          <td style={{ padding: '7px 10px', textAlign: 'right', color: '#f59e0b' }}>{linea.haber > 0 ? fmt(linea.haber) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot><tr style={{ background: cuadra ? 'rgba(34,197,94,0.05)' : 'rgba(255,0,60,0.05)' }}>
                      <td style={{ padding: 8, color: cuadra ? '#22c55e' : '#ff003c', fontWeight: 700 }}>{cuadra ? '✓ Cuadra' : '✗ No cuadra'}</td>
                      <td style={{ padding: 8, textAlign: 'right', color: '#fff', fontWeight: 700 }}>{fmt(totalDebe)}</td>
                      <td style={{ padding: 8, textAlign: 'right', color: '#fff', fontWeight: 700 }}>{fmt(totalHaber)}</td>
                    </tr></tfoot>
                  </table>
                  {facturaActiva.advertencias.map((advertencia, indice) => (
                    <div key={indice} style={{ padding: '7px 10px', color: '#fbbf24', fontSize: 10, borderTop: '1px solid rgba(255,255,255,0.04)' }}>
                      <AlertCircle size={11} style={{ display: 'inline', marginRight: 5 }} />{advertencia}
                    </div>
                  ))}
                </div>
              )}

              {facturaActiva.confirmado && (
                <div style={{ padding: 10, borderRadius: 8, background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.2)', color: '#86efac', fontSize: 11 }}>
                  <CheckCircle2 size={14} style={{ display: 'inline', marginRight: 5 }} /> {facturaActiva.mensajeGuardado || `Borrador guardado en Libro Diario: ${facturaActiva.asientoId}`}
                </div>
              )}

              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => setIndiceActivo(indice => Math.max(0, indice - 1))} disabled={indiceActivo === 0} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, padding: 10, color: '#9ca3af', cursor: 'pointer' }}>
                  <ChevronLeft size={16} />
                </button>
                <button onClick={() => void confirmarFactura()} disabled={!facturaActiva.asientoSugerido || !cuadra || facturaActiva.confirmado || confirmando} style={{ flex: 1, padding: 11, borderRadius: 8, border: 'none', background: facturaActiva.confirmado ? 'rgba(34,197,94,0.15)' : 'linear-gradient(90deg,#00c896,#0055ff)', color: facturaActiva.confirmado ? '#22c55e' : '#000', fontWeight: 800, fontSize: 13, cursor: facturaActiva.asientoSugerido && cuadra && !confirmando ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                  {confirmando ? <><Loader2 size={14} /> Guardando...</> : facturaActiva.confirmado ? <><CheckCircle2 size={14} /> Borrador guardado</> : '✓ Guardar borrador en Libro Diario'}
                </button>
                <button onClick={() => setIndiceActivo(indice => Math.min(cola.length - 1, indice + 1))} disabled={indiceActivo === cola.length - 1} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, padding: 10, color: '#9ca3af', cursor: 'pointer' }}>
                  <ChevronRight size={16} />
                </button>
              </div>

              <div style={{ textAlign: 'center', color: '#4b5563', fontSize: 11 }}>
                Factura {indiceActivo + 1} de {cola.length} · {cola.filter(item => item.confirmado).length} borradores guardados
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
