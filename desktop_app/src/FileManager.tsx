import { useState, useCallback, useEffect } from 'react'
import { File, Search, RefreshCw, HardDrive, X, Download, Eye, Send, Power, ToggleLeft, ToggleRight, MessageSquare, Building2, Server, ChevronRight, Folder, Edit2, ArrowDown, ArrowUp, UploadCloud
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import P2PPanel from './P2PPanel'
import { useEmpresas } from './context/EmpresasContext'
import { useT } from './context/i18nContext'

// ─── Tipos ──────────────────────────────────────────────────────────────────
interface FileNode {
  name: string
  kind: 'file' | 'directory'
  size?: number
  lastModified?: number
  extension?: string
  handle?: FileSystemHandle
  smartTag?: 'factura' | 'retencion' | 'comprobante' | null
  offlineSync?: boolean
  fullPath?: string
}

type FilterType = 'todos' | 'factura' | 'retencion' | 'comprobante'

const EXT_MAP: Record<string, { label: string; color: string; bg: string }> = {
  xlsx: { label: 'Excel', color: '#22c55e', bg: 'rgba(34,197,94,0.12)' },
  pdf:  { label: 'PDF', color: '#ff003c', bg: 'rgba(255,0,60,0.12)' },
  docx: { label: 'Word', color: '#3b82f6', bg: 'rgba(59,130,246,0.12)' },
  xml:  { label: 'XML', color: '#00e5ff', bg: 'rgba(0,229,255,0.1)' },
}


// ─── Helpers ─────────────────────────────────────────────────────────────────
function getExt(name: string) { return name.split('.').pop()?.toLowerCase() ?? '' }

function formatSize(bytes: number) {
  if (!bytes) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1048576).toFixed(1)} MB`
}

function getSmartTag(name: string): 'factura' | 'retencion' | 'comprobante' | null {
  const n = name.toLowerCase()
  if (n.includes('fac') || n.includes('factura')) return 'factura'
  if (n.includes('ret') || n.includes('retencion')) return 'retencion'
  if (n.includes('pag') || n.includes('comp') || n.includes('baucher')) return 'comprobante'
  return null
}

function SmartBadge({ tag }: { tag: 'factura' | 'retencion' | 'comprobante' | null }) {
  if (!tag) return null
  const colors = {
    factura: { color: '#22c55e', bg: 'rgba(34,197,94,0.1)' },
    retencion: { color: '#8a2be2', bg: 'rgba(138,43,226,0.1)' },
    comprobante: { color: '#00e5ff', bg: 'rgba(0,229,255,0.1)' }
  }
  const c = colors[tag]
  return (
    <span style={{ fontSize: 9, fontWeight: 800, color: c.color, background: c.bg, border: `1px solid ${c.color}40`, padding: '2px 6px', borderRadius: 6, letterSpacing: '0.05em', textTransform: 'uppercase' }}>
      {tag}
    </span>
  )
}

function FileIcon({ ext, size = 18 }: { ext: string; size?: number }) {
  const info = EXT_MAP[ext]
  return (
    <div style={{ width: size + 8, height: size + 8, borderRadius: 6, background: info?.bg ?? 'rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <File size={size - 4} style={{ color: info?.color ?? '#6b7280' }} />
    </div>
  )
}

// ─── Modals ──────────────────────────────────────────────────────────────────
function ChatModal({ file, onClose }: { file: FileNode; onClose: () => void }) {
  const t = useT()
  const i = t.archivos
  const [msg, setMsg] = useState('')
  const [empleado, setEmpleado] = useState('Ana (Asistente)')
  const [messages, setMessages] = useState([
    { sender: 'Ana (Asistente)', time: '09:00 AM', text: 'Subí este documento para revisión.' },
    { sender: 'Daniel Maki (Tú)', time: '09:45 AM', text: 'Revisado, los montos cuadran perfecto.' }
  ])

  const handleSend = () => {
    if (!msg.trim()) return
    setMessages([...messages, { sender: 'Daniel Maki (Tú)', time: new Date().toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' }), text: msg }])
    setMsg('')
  }

  const cambiarEmpleado = (nuevoEmpleado: string) => {
    setEmpleado(nuevoEmpleado)
    // Simulamos que al cambiar de empleado se carga un historial diferente (vacío para este demo)
    if (nuevoEmpleado === 'Ana (Asistente)') {
      setMessages([
        { sender: 'Ana (Asistente)', time: '09:00 AM', text: 'Subí este documento para revisión.' },
        { sender: 'Daniel Maki (Tú)', time: '09:45 AM', text: 'Revisado, los montos cuadran perfecto.' }
      ])
    } else {
      setMessages([])
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, backdropFilter: 'blur(5px)' }}>
      <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} style={{ background: '#1a1d2d', border: '1px solid rgba(0,229,255,0.2)', borderRadius: 16, width: 400, overflow: 'hidden', boxShadow: '0 0 60px rgba(0,0,0,0.8)' }}>
        <div style={{ background: 'rgba(0,0,0,0.2)', padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ color: '#00e5ff', fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 4, display: 'flex', alignItems: 'center' }}>
              {i.chatCon} 
              <select value={empleado} onChange={e => cambiarEmpleado(e.target.value)} style={{ background: 'rgba(0,229,255,0.1)', border: '1px solid rgba(0,229,255,0.2)', color: '#00e5ff', fontWeight: 700, outline: 'none', marginLeft: 8, cursor: 'pointer', padding: '2px 6px', borderRadius: 4, textTransform: 'uppercase', fontSize: 10 }}>
                 <option value="Ana (Asistente)" style={{ background: '#1a1d2d' }}>Ana (Asistente)</option>
                 <option value="Carlos (Analista)" style={{ background: '#1a1d2d' }}>Carlos (Analista)</option>
                 <option value="Luis (Revisor)" style={{ background: '#1a1d2d' }}>Luis (Revisor)</option>
                 <option value="María (Contadora)" style={{ background: '#1a1d2d' }}>María (Contadora)</option>
              </select>
            </div>
            <div style={{ color: '#fff', fontSize: 14, fontWeight: 600 }}>{file.name}</div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#9ca3af', cursor: 'pointer' }}><X size={18} /></button>
        </div>
        
        <div style={{ padding: 20, height: 250, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {messages.length === 0 ? (
            <div style={{ color: '#6b7280', textAlign: 'center', margin: 'auto', fontSize: 12 }}>
              {i.noHayMensajes.replace('{empleado}', empleado)}
            </div>
          ) : (
            messages.map((c, i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: c.sender.includes('Tú') ? 'flex-end' : 'flex-start' }}>
                <div style={{ fontSize: 10, color: '#6b7280', marginBottom: 4 }}>{c.sender} • {c.time}</div>
                <div style={{ background: c.sender.includes('Tú') ? 'rgba(0,229,255,0.15)' : 'rgba(255,255,255,0.05)', border: `1px solid ${c.sender.includes('Tú') ? 'rgba(0,229,255,0.3)' : 'rgba(255,255,255,0.1)'}`, padding: '10px 14px', borderRadius: 12, color: '#e0e0e0', fontSize: 13, maxWidth: '85%' }}>
                  {c.text}
                </div>
              </div>
            ))
          )}
        </div>

        <div style={{ padding: '12px 20px', background: 'rgba(0,0,0,0.2)', borderTop: '1px solid rgba(255,255,255,0.05)', display: 'flex', gap: 10 }}>
          <input 
            type="text" 
            placeholder={i.mensajePara.replace('{empleado}', empleado.split(' ')[0])} 
            value={msg} onChange={e=>setMsg(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSend()}
            style={{ flex: 1, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 20, padding: '8px 16px', color: '#fff', fontSize: 13, outline: 'none' }}
          />
          <button onClick={handleSend} style={{ background: '#00e5ff', border: 'none', borderRadius: 20, width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#000', cursor: 'pointer' }}>
            <Send size={16} />
          </button>
        </div>
      </motion.div>
    </div>
  )
}

function PreviewModal({ file, onClose }: { file: FileNode; onClose: () => void }) {
  const t = useT()
  const i = t.fileManager.preview
  const [url, setUrl] = useState('')

  useEffect(() => {
    let active = true
    if (file.kind === 'file' && file.handle) {
      (file.handle as FileSystemFileHandle).getFile().then(f => {
        if (active) setUrl(URL.createObjectURL(f))
      }).catch(e => console.error("No se pudo cargar preview", e))
    }
    return () => { 
      active = false
      if (url) URL.revokeObjectURL(url) 
    }
  }, [file, url])

  const ext = file.extension?.toLowerCase() || ''
  const isImage = ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)
  const isPdf = ext === 'pdf'
  const isText = ['txt', 'csv', 'json', 'xml'].includes(ext)

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.9)', display: 'flex', flexDirection: 'column', zIndex: 1000, backdropFilter: 'blur(10px)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 24px', background: '#1a1d2d', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <FileIcon ext={file.extension ?? ''} size={24} />
          <div>
            <div style={{ color: '#fff', fontWeight: 700, fontSize: 16 }}>{file.name}</div>
            <div style={{ color: '#9ca3af', fontSize: 12 }}>{i.vistaPrevia}</div>
          </div>
        </div>
        <button onClick={onClose} style={{ background: 'rgba(255,255,255,0.1)', border: 'none', width: 36, height: 36, borderRadius: 18, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
          <X size={20} />
        </button>
      </div>
      
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 40, overflow: 'hidden' }}>
        {!url ? (
          <div style={{ color: '#00e5ff', display: 'flex', alignItems: 'center', gap: 12 }}><RefreshCw size={24} style={{ animation: 'spin 1s linear infinite' }} /> {i.cargando}</div>
        ) : isImage ? (
          <img src={url} alt={file.name} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: 8, boxShadow: '0 0 40px rgba(0,0,0,0.5)' }} />
        ) : isPdf || isText ? (
          <iframe src={url} style={{ width: '100%', height: '100%', background: '#fff', border: 'none', borderRadius: 8, boxShadow: '0 0 40px rgba(0,0,0,0.5)' }} />
        ) : (
          <div style={{ width: '100%', maxWidth: 600, padding: 60, background: '#1a1d2d', borderRadius: 16, border: '1px solid rgba(255,255,255,0.1)', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <FileIcon ext={ext} size={64} />
            <h3 style={{ color: '#fff', marginTop: 24, fontSize: 20 }}>{i.noSoportado}</h3>
            <p style={{ color: '#9ca3af', marginTop: 12, lineHeight: 1.6 }}><span dangerouslySetInnerHTML={{ __html: i.noSoportadoDesc.replace('{ext}', ext) }} /></p>
            <p style={{ color: '#00e5ff', marginTop: 12, fontWeight: 700 }}>Por favor, utiliza el botón verde de "Descarga Física" para abrirlo localmente en tu computadora.</p>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Componente Principal ────────────────────────────────────────────────────
export default function FileManager() {
  const t = useT()
  const i = t.archivos
  const { empresas, activeEmpresaId, setActiveEmpresaId } = useEmpresas()
  const [loading, setLoading] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState<FilterType>('todos')
  
  // Estado de navegación tipo Explorador de Archivos
  const [pathHandles, setPathHandles] = useState<{name: string, handle: FileSystemDirectoryHandle}[]>([])
  const [currentNodes, setCurrentNodes] = useState<FileNode[]>([])
  // Modals
  const [chatTarget, setChatTarget] = useState<FileNode | null>(null)
  const [previewTarget, setPreviewTarget] = useState<FileNode | null>(null)

  // Estado de red simulado
  const [isBossOnline, setIsBossOnline] = useState(true)

  // Nuevos estados
  const [sortCol, setSortCol] = useState<'name' | 'size' | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [renamingFile, setRenamingFile] = useState<FileNode | null>(null)
  const [renamingName, setRenamingName] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [searchResults, setSearchResults] = useState<FileNode[] | null>(null)

  const currentHandle = pathHandles.length > 0 ? pathHandles[pathHandles.length - 1].handle : null

  // Leer directorio bajo demanda
  const loadDirectory = async (dirHandle: FileSystemDirectoryHandle) => {
    setLoading(true)
    try {
      const nodes: FileNode[] = []
      for await (const [name, entry] of (dirHandle as any).entries()) {
        if (name.startsWith('.')) continue
        if (entry.kind === 'directory') {
          nodes.push({ name, kind: 'directory', handle: entry, offlineSync: false })
        } else {
          // Obtener tamaño (silenciosamente si falla)
          let size = 0
          try {
            const file = await (entry as FileSystemFileHandle).getFile()
            size = file.size
          } catch {}
          
          nodes.push({ 
            name, 
            kind: 'file', 
            size, 
            extension: getExt(name), 
            handle: entry,
            smartTag: getSmartTag(name),
            offlineSync: false
          })
        }
      }
      
      // Ordenar: Carpetas primero, luego alfabético
      nodes.sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1
        return a.name.localeCompare(b.name)
      })
      
      setCurrentNodes(nodes)
      
      // Si el directorio no está en pathHandles (ej. al abrir por primera vez)
      if (pathHandles.length === 0) {
        setPathHandles([{ name: dirHandle.name, handle: dirHandle }])
      }
    } catch (error) {
      console.error(error)
    } finally {
      setLoading(false)
    }
  }

  // Buscador Profundo Recursivo (limitado a 2 niveles)
  const searchRecursive = async (dirHandle: FileSystemDirectoryHandle, query: string, depth = 0, path = ''): Promise<FileNode[]> => {
    let results: FileNode[] = []
    if (depth > 2) return results 
    try {
      for await (const [name, entry] of (dirHandle as any).entries()) {
        if (name.startsWith('.')) continue
        const fullPath = path ? `${path}/${name}` : name
        const matches = name.toLowerCase().includes(query.toLowerCase())
        
        if (entry.kind === 'directory') {
          if (matches) results.push({ name, kind: 'directory', handle: entry, offlineSync: false, fullPath })
          results = [...results, ...(await searchRecursive(entry, query, depth + 1, fullPath))]
        } else {
          if (matches) {
            let size = 0
            try { const file = await (entry as FileSystemFileHandle).getFile(); size = file.size } catch {}
            const ext = name.includes('.') ? name.split('.').pop()?.toLowerCase() : ''
            let smartTag: any = null
            if (name.toLowerCase().includes('factura')) smartTag = 'factura'
            else if (name.toLowerCase().includes('retencion')) smartTag = 'retencion'
            else if (name.toLowerCase().includes('comprobante')) smartTag = 'comprobante'
            
            results.push({ name, kind: 'file', size, handle: entry, extension: ext, smartTag, offlineSync: false, fullPath })
          }
        }
      }
    } catch {}
    return results
  }

  useEffect(() => {
    if (!currentHandle || !busqueda) {
      setSearchResults(null)
      return
    }
    const timer = setTimeout(async () => {
      setLoading(true)
      const res = await searchRecursive(currentHandle, busqueda)
      setSearchResults(res)
      setLoading(false)
    }, 800)
    return () => clearTimeout(timer)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busqueda, currentHandle])

  const toggleSync = async (f: FileNode) => {
    const isNowSync = !f.offlineSync
    if (isNowSync && f.kind === 'file' && f.handle) {
      try {
        const root = await navigator.storage.getDirectory()
        const opfsFile = await root.getFileHandle(f.name, { create: true })
        const writable = await (opfsFile as any).createWritable()
        const fileData = await (f.handle as FileSystemFileHandle).getFile()
        await writable.write(fileData)
        await writable.close()
      } catch (err) { console.error("Error OPFS:", err) }
    }
    setCurrentNodes(nodes => nodes.map(n => n.name === f.name ? { ...n, offlineSync: isNowSync } : n))
    if (searchResults) setSearchResults((nodes: FileNode[] | null) => (nodes ?? []).map(n => n.name === f.name ? { ...n, offlineSync: isNowSync } : n))
  }

  const handleRename = async (f: FileNode, newName: string) => {
    if (!newName || newName === f.name) { setRenamingFile(null); return }
    try {
       if ((f.handle as any).move) {
         await (f.handle as any).move(newName)
       } else if (f.kind === 'file' && currentHandle) {
         const oldFile = await (f.handle as FileSystemFileHandle).getFile()
         const newHandle = await currentHandle.getFileHandle(newName, { create: true })
         const writable = await (newHandle as any).createWritable()
         await writable.write(oldFile)
         await writable.close()
         await (currentHandle as any).removeEntry(f.name)
       }
       if (currentHandle) loadDirectory(currentHandle)
    } catch (err) { console.error("Error renombrando", err) }
    setRenamingFile(null)
  }

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    if (!currentHandle) return
    const files = Array.from(e.dataTransfer.files)
    for (const file of files) {
      try {
        const fileHandle = await currentHandle.getFileHandle(file.name, { create: true })
        const writable = await (fileHandle as any).createWritable()
        await writable.write(file)
        await writable.close()
      } catch {}
    }
    loadDirectory(currentHandle)
  }

  const handleSort = (col: 'name' | 'size') => {
    if (sortCol === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortCol(col); setSortDir('asc') }
  }

  const connectFolder = useCallback(async () => {
    if (!('showDirectoryPicker' in window)) { alert(i.usaChrome); return }
    try {
      const dir = await (window as any).showDirectoryPicker({ mode: 'read' })
      setPathHandles([{ name: dir.name, handle: dir }])
      await loadDirectory(dir)
    } catch (e: any) { if (e.name !== 'AbortError') console.error(e) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const enterFolder = async (node: FileNode) => {
    if (node.kind === 'directory' && node.handle) {
      const newHandle = node.handle as FileSystemDirectoryHandle
      setPathHandles([...pathHandles, { name: node.name, handle: newHandle }])
      await loadDirectory(newHandle)
    }
  }

  const navigateToBreadcrumb = async (index: number) => {
    const target = pathHandles[index]
    setPathHandles(pathHandles.slice(0, index + 1))
    await loadDirectory(target.handle)
  }

  const handleDownload = async (node: FileNode) => {
    if (node.kind !== 'file' || !node.handle) return
    if (!isBossOnline && !node.offlineSync) {
      alert(i.alertaDescarga)
      return
    }
    try {
      const file = await (node.handle as FileSystemFileHandle).getFile()
      const url = URL.createObjectURL(file)
      const a = document.createElement('a')
      a.href = url; a.download = file.name; a.click()
      URL.revokeObjectURL(url)
    } catch (e) { console.error('Error al descargar:', e) }
  }

  const nodesToFilter = searchResults ?? currentNodes
  const filteredNodes = [...nodesToFilter].filter(n => {
    if (filtro !== 'todos' && n.kind !== 'directory' && n.smartTag !== filtro) return false
    return true
  }).sort((a, b) => {
    if (!sortCol) {
      if (a.kind === 'directory' && b.kind !== 'directory') return -1
      if (a.kind !== 'directory' && b.kind === 'directory') return 1
      return 0
    }
    const va = sortCol === 'name' ? a.name : (a.size ?? 0)
    const vb = sortCol === 'name' ? b.name : (b.size ?? 0)
    if (va < vb) return sortDir === 'asc' ? -1 : 1
    if (va > vb) return sortDir === 'asc' ? 1 : -1
    return 0
  })

  // ─── ESTADO VACÍO (SIN CONECTAR) ───
  if (pathHandles.length === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 24 }}>
        <div style={{ width: 96, height: 96, borderRadius: '50%', background: 'rgba(0,229,255,0.05)', border: '1px dashed rgba(0,229,255,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Server size={42} style={{ color: '#00e5ff' }} />
        </div>
        <div style={{ textAlign: 'center', maxWidth: 500 }}>
          <h2 style={{ color: '#e0e0e0', fontWeight: 800, fontSize: 22, marginBottom: 12, letterSpacing: '-0.02em' }}>{i.redPrivada}</h2>
          <p style={{ color: '#9ca3af', fontSize: 14, lineHeight: 1.6, marginBottom: 16 }}>
            {i.gestorDesc}
          </p>
        </div>
        <button onClick={connectFolder} style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'linear-gradient(90deg, #00e5ff, #8a2be2)', border: 'none', color: '#000', fontWeight: 800, fontSize: 14, padding: '14px 32px', borderRadius: 12, cursor: 'pointer', boxShadow: '0 8px 24px rgba(0,229,255,0.25)' }}>
          <HardDrive size={18} /> {i.vincularDisco}
        </button>
      </div>
    )
  }

  // ─── VISTA PRINCIPAL DEL EXPLORADOR P2P ───
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, height: '100%' }}>
      
      {/* 1. Header con Empresa y Estado de Red */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(26,29,45,0.9)', padding: '16px 24px', borderRadius: 14, border: '1px solid rgba(0,229,255,0.15)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 40, height: 40, borderRadius: 10, background: 'rgba(0,229,255,0.1)', color: '#00e5ff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Building2 size={20} />
          </div>
          <div>
            <div style={{ fontSize: 11, color: '#9ca3af', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 2 }}>{i.contextoActual}</div>
            <select value={activeEmpresaId || ''} onChange={e=>setActiveEmpresaId(Number(e.target.value))} style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: 18, fontWeight: 800, outline: 'none', cursor: 'pointer', appearance: 'none' }}>
              {empresas.map(e => <option key={e.id} value={e.id} style={{ background: '#1a1d2d' }}>{e.nombre}</option>)}
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 16, background: 'rgba(15,17,26,0.6)', border: '1px solid rgba(255,255,255,0.05)', padding: '10px 16px', borderRadius: 12 }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
            <div style={{ fontSize: 10, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{i.computadoraOrigen}</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: isBossOnline ? '#22c55e' : '#ff003c', display: 'flex', alignItems: 'center', gap: 6 }}>
              <div style={{ width: 8, height: 8, borderRadius: 4, background: isBossOnline ? '#22c55e' : '#ff003c', boxShadow: `0 0 10px ${isBossOnline ? '#22c55e' : '#ff003c'}` }} />
              {isBossOnline ? i.encendida : i.apagada}
            </div>
          </div>
          <button onClick={() => setIsBossOnline(!isBossOnline)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(255,255,255,0.05)', border: 'none', padding: '6px 10px', borderRadius: 6, color: '#e0e0e0', cursor: 'pointer', fontSize: 11 }}>
            <Power size={12} /> {i.simular}
          </button>
        </div>

        {/* Botón P2P */}
        <div style={{ position: 'relative' }}>
          <P2PPanel />
        </div>
      </div>

      {/* 2. Barra de Herramientas (Navegación y Búsqueda) */}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        
        {/* Breadcrumbs */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(0,229,255,0.1)', borderRadius: 10, padding: '8px 16px' }}>
          {pathHandles.map((ph, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button 
                onClick={() => navigateToBreadcrumb(i)} 
                style={{ background: 'none', border: 'none', color: i === pathHandles.length - 1 ? '#00e5ff' : '#9ca3af', fontWeight: i === pathHandles.length - 1 ? 700 : 500, fontSize: 13, cursor: 'pointer', padding: 0 }}
              >
                {ph.name}
              </button>
              {i < pathHandles.length - 1 && <ChevronRight size={14} style={{ color: '#4b5563', margin: '0 4px' }} />}
            </div>
          ))}
        </div>

        <div style={{ position: 'relative', width: 240 }}>
          <Search size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
          <input type="text" placeholder={i.buscar} value={busqueda} onChange={e => setBusqueda(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(0,229,255,0.1)', borderRadius: 10, padding: '9px 14px 9px 36px', color: '#e0e0e0', fontSize: 13, outline: 'none' }} />
        </div>
        
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => setFiltro('todos')} style={{ background: filtro==='todos'?'#00e5ff':'rgba(26,29,45,0.8)', color: filtro==='todos'?'#000':'#9ca3af', border: '1px solid rgba(0,229,255,0.1)', padding: '8px 16px', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{i.todos}</button>
          <button onClick={() => setFiltro('factura')} style={{ background: filtro==='factura'?'#22c55e':'rgba(26,29,45,0.8)', color: filtro==='factura'?'#000':'#9ca3af', border: '1px solid rgba(34,197,94,0.1)', padding: '8px 16px', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{i.facturas}</button>
          <button onClick={() => setFiltro('retencion')} style={{ background: filtro==='retencion'?'#8a2be2':'rgba(26,29,45,0.8)', color: filtro==='retencion'?'#fff':'#9ca3af', border: '1px solid rgba(138,43,226,0.1)', padding: '8px 16px', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{i.retenciones}</button>
          <button onClick={() => setFiltro('comprobante')} style={{ background: filtro==='comprobante'?'#00e5ff':'rgba(26,29,45,0.8)', color: filtro==='comprobante'?'#000':'#9ca3af', border: '1px solid rgba(0,229,255,0.1)', padding: '8px 16px', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{i.comprobantes}</button>
        </div>
      </div>

      {/* 3. Tabla de Explorador */}
      <div 
        onDragOver={e => { e.preventDefault(); setIsDragging(true) }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        style={{ flex: 1, background: isDragging ? 'rgba(0,229,255,0.1)' : 'rgba(26,29,45,0.9)', border: isDragging ? '2px dashed #00e5ff' : '1px solid rgba(0,229,255,0.15)', borderRadius: 14, overflow: 'hidden', display: 'flex', flexDirection: 'column', transition: 'all 0.2s' }}>
        
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 140px 180px', gap: 16, padding: '14px 24px', borderBottom: '1px solid rgba(255,255,255,0.05)', fontSize: 10, color: '#9ca3af', letterSpacing: '0.15em', textTransform: 'uppercase', fontWeight: 800 }}>
          <span onClick={() => handleSort('name')} style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
            {i.nombreDocumento}
            {sortCol === 'name' && (sortDir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
          </span>
          <span>{i.autoClasificacion}</span>
          <span onClick={() => handleSort('size')} style={{ textAlign: 'right', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
            {sortCol === 'size' && (sortDir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
            {i.tamano}
          </span>
          <span style={{ textAlign: 'center' }}>{i.forzarCopia}</span>
          <span style={{ textAlign: 'center' }}>{i.acciones}</span>
        </div>
        
        <div style={{ flex: 1, overflowY: 'auto', position: 'relative' }}>
          {isDragging && (
            <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 10, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', backdropFilter: 'blur(2px)' }}>
              <UploadCloud size={48} color="#00e5ff" style={{ marginBottom: 16 }} />
              <div style={{ color: '#00e5ff', fontSize: 18, fontWeight: 700 }}>{i.sueltaArchivos}</div>
            </div>
          )}
          {loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 16 }}>
              <RefreshCw size={24} style={{ color: '#00e5ff', animation: 'spin 1s linear infinite' }} />
              <div style={{ fontSize: 13, color: '#9ca3af' }}>{i.cargando}</div>
            </div>
          ) : filteredNodes.length === 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#6b7280' }}>
              <Search size={40} style={{ opacity: 0.2, marginBottom: 16 }} />
              <div style={{ fontSize: 14 }}>{i.carpetaVacia}</div>
            </div>
          ) : (
            filteredNodes.map((f, idx) => {
              const isGhost = !f.offlineSync
              const canDownload = isBossOnline || f.offlineSync
              const ext = f.extension?.toLowerCase() || ''
              const isPreviewable = ['pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'txt', 'csv', 'json', 'xml'].includes(ext)
              
              return (
                <div key={idx} 
                  onClick={() => f.kind === 'directory' && !renamingFile && enterFolder(f)}
                  style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 140px 180px', gap: 16, padding: '12px 24px', borderBottom: '1px solid rgba(255,255,255,0.03)', alignItems: 'center', transition: 'background 0.15s', cursor: f.kind === 'directory' ? 'pointer' : 'default', opacity: (isGhost && !isBossOnline && f.kind !== 'directory') ? 0.4 : 1 }}
                  onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,229,255,0.05)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                  
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, overflow: 'hidden' }}>
                    {f.kind === 'directory' ? (
                      <Folder size={20} fill="#f59e0b" color="#f59e0b" style={{ flexShrink: 0 }} />
                    ) : (
                      <FileIcon ext={f.extension ?? ''} size={20} />
                    )}
                    {renamingFile?.name === f.name ? (
                      <input 
                        autoFocus
                        value={renamingName}
                        onChange={e => setRenamingName(e.target.value)}
                        onBlur={() => handleRename(f, renamingName)}
                        onKeyDown={e => e.key === 'Enter' && handleRename(f, renamingName)}
                        onClick={e => e.stopPropagation()}
                        style={{ flex: 1, background: '#1a1d2d', border: '1px solid #00e5ff', color: '#fff', padding: '4px 8px', borderRadius: 6, outline: 'none', fontSize: 13 }}
                      />
                    ) : (
                      <span style={{ fontSize: 13, color: f.kind === 'directory' ? '#00e5ff' : '#fff', fontWeight: f.kind === 'directory' ? 700 : 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {f.fullPath ?? f.name}
                      </span>
                    )}
                  </div>
                  
                  <div>
                    {f.kind === 'directory' ? <span style={{ fontSize: 11, color: '#6b7280' }}>{i.carpeta}</span> : f.smartTag ? <SmartBadge tag={f.smartTag} /> : <span style={{ fontSize: 11, color: '#6b7280' }}>{i.documentoGeneral}</span>}
                  </div>
                  
                  <div style={{ fontSize: 12, color: f.kind === 'directory' ? 'transparent' : (isGhost ? '#f59e0b' : '#9ca3af'), textAlign: 'right', fontWeight: isGhost ? 700 : 400 }}>
                    {f.kind === 'directory' ? '-' : formatSize(f.size ?? 0)}
                    {f.kind !== 'directory' && isGhost && <span style={{ fontSize: 10, display: 'block', color: '#f59e0b', opacity: 0.8 }}>{i.fantasma}</span>}
                  </div>
                  
                  <div style={{ display: 'flex', justifyContent: 'center' }}>
                    <button onClick={(e) => { e.stopPropagation(); toggleSync(f) }} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', color: f.offlineSync ? '#22c55e' : '#6b7280', transition: 'color 0.2s' }}>
                      {f.offlineSync ? <ToggleRight size={28} /> : <ToggleLeft size={28} />}
                    </button>
                  </div>
                  
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                    {f.kind === 'file' && (
                      <>
                        <button onClick={(e) => { e.stopPropagation(); setChatTarget(f) }} title={i.chatDoc} style={{ width: 32, height: 32, borderRadius: 8, border: '1px solid rgba(0,229,255,0.2)', background: 'rgba(0,229,255,0.05)', color: '#00e5ff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                          <MessageSquare size={14} />
                        </button>
                        {isPreviewable && (
                          <button onClick={(e) => { e.stopPropagation(); setPreviewTarget(f) }} title={i.visorSeguro} style={{ width: 32, height: 32, borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.05)', color: '#e0e0e0', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                            <Eye size={14} />
                          </button>
                        )}
                        <button onClick={(e) => { e.stopPropagation(); setRenamingFile(f); setRenamingName(f.name) }} title={i.renombrar} style={{ width: 32, height: 32, borderRadius: 8, border: '1px solid rgba(245,158,11,0.3)', background: 'rgba(245,158,11,0.1)', color: '#f59e0b', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                          <Edit2 size={14} />
                        </button>
                        <button onClick={(e) => { e.stopPropagation(); handleDownload(f) }} title={canDownload ? i.descargar : i.compApagada} disabled={!canDownload} style={{ width: 32, height: 32, borderRadius: 8, border: canDownload ? '1px solid rgba(34,197,94,0.3)' : '1px solid rgba(255,0,60,0.3)', background: canDownload ? 'rgba(34,197,94,0.1)' : 'rgba(255,0,60,0.1)', color: canDownload ? '#22c55e' : '#ff003c', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: canDownload ? 'pointer' : 'not-allowed', opacity: canDownload ? 1 : 0.5 }}>
                          <Download size={14} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>

      {/* Modals */}
      <AnimatePresence>
        {chatTarget && <ChatModal file={chatTarget} onClose={() => setChatTarget(null)} />}
        {previewTarget && <PreviewModal file={previewTarget} onClose={() => setPreviewTarget(null)} />}
      </AnimatePresence>
    </div>
  )
}
