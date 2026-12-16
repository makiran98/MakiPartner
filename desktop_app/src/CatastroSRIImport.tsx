import { useState } from 'react'
import { AlertTriangle, FileSpreadsheet, Upload, CheckCircle2 } from 'lucide-react'
import {
  agregarAlCatastro,
  identificadorRegistroCatastro,
  parsearCatastroSRIWorkbook,
  type EmpresaFantasmaSRI
} from './services/catastroSRI'

/** Importación local revisada del XLS/XLSX publicado en el portal del SRI. */
export default function CatastroSRIImport() {
  const [preview, setPreview] = useState<EmpresaFantasmaSRI[]>([])
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(false)

  const readFile = async (file?: File) => {
    setError('')
    setStatus('')
    setPreview([])
    if (!file) return
    setLoading(true)
    try {
      const rows = parsearCatastroSRIWorkbook(await file.arrayBuffer())
      setPreview(rows)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo leer el catastro.')
    } finally {
      setLoading(false)
    }
  }

  const confirmImport = () => {
    const count = agregarAlCatastro(preview.map(item => ({ ...item, importadoEn: new Date().toISOString() })))
    setStatus(`Catastro importado. ${count} RUC nuevos agregados; ${preview.length - count} ya existían.`)
    setPreview([])
  }

  return (
    <section style={{ marginTop: 22, padding: 18, borderRadius: 12, border: '1px solid rgba(0,170,255,.22)', background: 'rgba(15,23,42,.55)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 8 }}>
        <FileSpreadsheet size={18} color="#38bdf8" />
        <h3 style={{ margin: 0, color: '#e5e7eb', fontSize: 14 }}>Catastro de empresas inexistentes / fantasmas — SRI</h3>
      </div>
      <p style={{ color: '#9ca3af', fontSize: 12, margin: '0 0 12px' }}>
        Importa el XLS/XLSX descargado del portal oficial del SRI. Revisa la vista previa antes de guardarlo en este equipo. No se consulta el SRI en tiempo real; conserva los estados, vigencias y datos de impugnación tal como constan en el archivo.
      </p>
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, border: '1px solid rgba(56,189,248,.4)', borderRadius: 8, padding: '9px 13px', color: '#7dd3fc', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>
        <Upload size={14} /> {loading ? 'Leyendo archivo…' : 'Seleccionar catastro XLS/XLSX'}
        <input type="file" accept=".xls,.xlsx" disabled={loading} onChange={event => void readFile(event.target.files?.[0])} style={{ display: 'none' }} />
      </label>
      {error && <p role="alert" style={{ color: '#fca5a5', fontSize: 12 }}>{error}</p>}
      {status && <p role="status" style={{ color: '#86efac', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}><CheckCircle2 size={14}/>{status}</p>}
      {preview.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <p style={{ color: '#e5e7eb', fontSize: 12, fontWeight: 700 }}>Vista previa: {preview.length} registros reconocidos</p>
          <div style={{ maxHeight: 220, overflow: 'auto', border: '1px solid rgba(148,163,184,.2)', borderRadius: 8 }}>
            {preview.slice(0, 20).map(item => (
              <div key={identificadorRegistroCatastro(item)} style={{ padding: '8px 10px', borderBottom: '1px solid rgba(148,163,184,.12)', fontSize: 11 }}>
                <strong style={{ color: '#e5e7eb' }}>{item.razonSocial}</strong>
                <div style={{ color: '#94a3b8' }}>{item.ruc} · {item.numeroResolucion || 'Sin resolución en el archivo'} · {item.fechaPublicacion || 'Sin fecha en el archivo'}</div>
                <div style={{ color: '#cbd5e1' }}>{item.motivo}</div>
                {(item.estadoRuc || item.fechaInicioCalificacion || item.fechaFinCalificacion || item.fechaReactivacionRuc || item.estadoImpugnacion) && <div style={{ color: '#fbbf24', marginTop: 3 }}>Estado RUC: {item.estadoRuc || 'No indicado'} · Vigencia: {item.fechaInicioCalificacion || '—'} a {item.fechaFinCalificacion || '—'} · Reactivación: {item.fechaReactivacionRuc || '—'} · Impugnación: {item.estadoImpugnacion || item.instanciaImpugnacion || 'No indicada'}</div>}
              </div>
            ))}
          </div>
          {preview.length > 20 && <p style={{ color: '#94a3b8', fontSize: 11 }}>Se muestran los primeros 20 registros; se importarán los {preview.length} reconocidos.</p>}
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button type="button" onClick={confirmImport} style={{ background: '#0f766e', color: '#ecfdf5', border: 0, borderRadius: 7, padding: '8px 12px', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>Confirmar importación</button>
            <button type="button" onClick={() => setPreview([])} style={{ background: 'transparent', color: '#cbd5e1', border: '1px solid rgba(148,163,184,.3)', borderRadius: 7, padding: '8px 12px', cursor: 'pointer', fontSize: 12 }}>Cancelar</button>
          </div>
        </div>
      )}
      <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start', marginTop: 12, color: '#fbbf24', fontSize: 11 }}>
        <AlertTriangle size={14} style={{ flexShrink: 0 }}/>
        <span>Es una referencia del archivo importado, no una confirmación del estado actual del contribuyente. Comprueba fecha de descarga, estado RUC, vigencia, reactivación e impugnaciones directamente en el SRI antes de tomar decisiones contables o tributarias.</span>
      </div>
    </section>
  )
}
