import { useState, useCallback, useEffect, useRef } from 'react'
import { File, Search, RefreshCw, HardDrive, X, Download, Eye, Send, ToggleLeft, ToggleRight, MessageSquare, Building2, Server, ChevronRight, Folder, Edit2, ArrowDown, ArrowUp, UploadCloud, Wifi, FolderOpen, ExternalLink
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'

import { useEmpresas } from './context/EmpresasContext'
import { useT } from './context/i18nContext'
import { useAuth } from './context/AuthContext'
import { useLanP2P } from './context/LanP2PContext'
import { useMakiBridge } from './context/MakiBridgeContext'
import { useSecureP2P } from './hooks/useSecureP2P'
import { syncArchivosToCloud, type ArchivoSyncItem } from './services/mobileRelay'
import {
  downloadFileWebRTC,
  uploadFileWebRTC,
} from './services/webrtcTransfer'

const isElectron = typeof window !== 'undefined' && !!(window as any).makiElectron?.chat
const electronFolder = isElectron ? (window as any).makiElectron.folder : null

// ─── Tipos ──────────────────────────────────────────────────────────────────
interface FileNode {
  name: string
  kind: 'file' | 'directory'
  size?: number
  lastModified?: number
  extension?: string
  handle?: FileSystemHandle
  smartTag?: 'factura' | 'retencion' | 'comprobante' | 'balance' | 'conciliacion' | null
  offlineSync?: boolean
  fullPath?: string
  /** true cuando la carpeta existe pero el sistema operativo no permite el acceso */
  noAccess?: boolean
}

type FilterType = 'todos' | 'factura' | 'retencion' | 'comprobante'

const EXT_MAP: Record<string, { label: string; color: string; bg: string }> = {
  xlsx: { label: 'Excel', color: '#22c55e', bg: 'rgba(34,197,94,0.12)' },
  pdf:  { label: 'PDF', color: '#ff003c', bg: 'rgba(255,0,60,0.12)' },
  docx: { label: 'Word', color: '#3b82f6', bg: 'rgba(59,130,246,0.12)' },
  xml:  { label: 'XML', color: '#00aaff', bg: 'rgba(0,170,255,0.1)' },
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

function SmartBadge({ tag }: { tag: string | null }) {
  if (!tag) return null
  const colors: Record<string, { color: string; bg: string }> = {
    factura: { color: '#22c55e', bg: 'rgba(34,197,94,0.1)' },
    retencion: { color: '#0055ff', bg: 'rgba(0,85,255,0.1)' },
    comprobante: { color: '#00aaff', bg: 'rgba(0,170,255,0.1)' },
    balance: { color: '#f59e0b', bg: 'rgba(245,158,11,0.1)' },
    conciliacion: { color: '#8b5cf6', bg: 'rgba(139,92,246,0.1)' }
  }
  const c = colors[tag.toLowerCase()] || { color: '#9ca3af', bg: 'rgba(255,255,255,0.05)' }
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

function classifyNodesForCloud(nodes: FileNode[], empresaId: string, empresaNombre: string): ArchivoSyncItem[] {
  const items: ArchivoSyncItem[] = []
  for (const node of nodes) {
    if (node.kind === 'directory') continue
    const ext = (node.extension || getExt(node.name)).toLowerCase()
    let extension: ArchivoSyncItem['extension'] = 'otro'
    if (ext === 'pdf') extension = 'pdf'
    else if (ext === 'xml') extension = 'xml'
    else if (['xlsx', 'xls', 'csv'].includes(ext)) extension = 'xlsx'
    else if (['docx', 'doc'].includes(ext)) extension = 'docx'
    else if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) extension = 'img'

    const n = node.name.toLowerCase()
    let carpeta: ArchivoSyncItem['carpeta'] = 'otros'
    let smartTag: ArchivoSyncItem['smartTag'] = undefined

    if (n.includes('fac') || n.includes('factura')) {
      carpeta = 'facturas'
      smartTag = 'factura'
    } else if (n.includes('ret') || n.includes('retencion')) {
      carpeta = 'retenciones'
      smartTag = 'retencion'
    } else if (n.includes('banco') || n.includes('extracto') || n.includes('cta') || n.includes('cuenta') || n.includes('pichincha') || n.includes('guayaquil') || n.includes('pacifico') || n.includes('produbanco')) {
      carpeta = 'extractos'
      smartTag = 'comprobante'
    } else if (n.includes('concil')) {
      carpeta = 'conciliaciones'
      smartTag = 'conciliacion'
    } else if (n.includes('mayor') || n.includes('balance') || n.includes('libro')) {
      carpeta = 'balances'
      smartTag = 'balance'
    } else if (node.smartTag) {
      smartTag = node.smartTag
      if (smartTag === 'factura') carpeta = 'facturas'
      else if (smartTag === 'retencion') carpeta = 'retenciones'
      else if (smartTag === 'comprobante') carpeta = 'extractos'
      else if (smartTag === 'balance') carpeta = 'balances'
      else if (smartTag === 'conciliacion') carpeta = 'conciliaciones'
    }

    const cleanName = node.name.replace(/[^a-zA-Z0-9._-]/g, '_')
    const id = `disk_${empresaId}_${cleanName}`

    items.push({
      id,
      empresaId,
      empresaNombre,
      nombre: node.name,
      carpeta,
      extension,
      smartTag,
      tamanioBytes: node.size || 0,
      fechaCreacion: node.lastModified ? new Date(node.lastModified).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
      subidoPor: 'Desktop (Disco Duro)',
      estadoContable: carpeta === 'facturas' || carpeta === 'retenciones' ? 'contabilizado' : 'conciliado',
      origen: 'disco_duro',
      fullPath: node.fullPath
    })
  }
  return items
}

// ─── Modals ──────────────────────────────────────────────────────────────────
function ChatModal({ file, onClose }: { file: FileNode; onClose: () => void }) {
  const t = useT()
  const i = t.archivos
  const { currentUser, team } = useAuth()
  const myName = currentUser?.nombre || 'Tú'
  const miembros = team.filter(u => u.id !== currentUser?.id).map(u => u.nombre)
  const [msg, setMsg] = useState('')
  const [empleado, setEmpleado] = useState(miembros[0] || '')
  const [messages, setMessages] = useState<{ sender: string; time: string; text: string }[]>([])

  const handleSend = () => {
    if (!msg.trim()) return
    setMessages([...messages, { sender: `${myName} (Tú)`, time: new Date().toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }), text: msg }])
    setMsg('')
  }

  const cambiarEmpleado = (nuevoEmpleado: string) => {
    setEmpleado(nuevoEmpleado)
    setMessages([])
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, backdropFilter: 'blur(5px)' }}>
      <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} style={{ background: '#1a1d2d', border: '1px solid rgba(0,170,255,0.2)', borderRadius: 16, width: 400, overflow: 'hidden', boxShadow: '0 0 60px rgba(0,0,0,0.8)' }}>
        <div style={{ background: 'rgba(0,0,0,0.2)', padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ color: '#00aaff', fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 4, display: 'flex', alignItems: 'center' }}>
              {i.chatCon} 
              <select value={empleado} onChange={e => cambiarEmpleado(e.target.value)} style={{ background: 'rgba(0,170,255,0.1)', border: '1px solid rgba(0,170,255,0.2)', color: '#00aaff', fontWeight: 700, outline: 'none', marginLeft: 8, cursor: 'pointer', padding: '2px 6px', borderRadius: 4, textTransform: 'uppercase', fontSize: 10 }}>
                {miembros.length > 0 ? miembros.map(m => (
                  <option key={m} value={m} style={{ background: '#1a1d2d' }}>{m}</option>
                )) : (
                  <option value="" style={{ background: '#1a1d2d' }}>Sin empleados</option>
                )}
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
                <div style={{ background: c.sender.includes('Tú') ? 'rgba(0,170,255,0.15)' : 'rgba(255,255,255,0.05)', border: `1px solid ${c.sender.includes('Tú') ? 'rgba(0,170,255,0.3)' : 'rgba(255,255,255,0.1)'}`, padding: '10px 14px', borderRadius: 12, color: '#e0e0e0', fontSize: 13, maxWidth: '85%' }}>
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
          <button onClick={handleSend} style={{ background: '#00aaff', border: 'none', borderRadius: 20, width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#000', cursor: 'pointer' }}>
            <Send size={16} />
          </button>
        </div>
      </motion.div>
    </div>
  )
}

function PreviewModal({ file, subPath = '', onClose }: { file: FileNode; subPath?: string; onClose: () => void }) {
  const t = useT()
  const i = t.fileManager.preview
  const [url, setUrl] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    setLoading(true)

    // Caso 1: Navegador web con handle
    if (file.kind === 'file' && file.handle) {
      (file.handle as FileSystemFileHandle).getFile().then(f => {
        if (!active) return
        const reader = new FileReader()
        reader.onload = (e) => {
          if (active) {
            setUrl(e.target?.result as string)
            setLoading(false)
          }
        }
        reader.readAsDataURL(f)
      }).catch(e => {
        console.error("No se pudo cargar preview", e)
        if (active) setLoading(false)
      })
      return () => { active = false }
    }

    // Caso 2: Electron (Jefe) — cargar archivo local mediante DataURL
    if (file.kind === 'file' && electronFolder?.getPreviewDataUrl) {
      electronFolder.getPreviewDataUrl(subPath, file.name).then((res: any) => {
        if (!active) return
        if (res && res.ok && res.dataUrl) {
          setUrl(res.dataUrl)
        }
        setLoading(false)
      }).catch(() => {
        if (active) setLoading(false)
      })
      return () => { active = false }
    }

    setLoading(false)
    return () => { active = false }
  }, [file, subPath])

  const ext = file.extension?.toLowerCase() || ''
  const isImage = ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)
  const isPdf = ext === 'pdf'
  const isText = ['txt', 'csv', 'json', 'xml'].includes(ext)

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.88)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9998, backdropFilter: 'blur(10px)', padding: '60px 20px 20px' }}>
      <motion.div
        initial={{ scale: 0.93, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        style={{ background: '#1a1d2d', borderRadius: 16, border: '1px solid rgba(0,170,255,0.2)', width: '100%', maxWidth: 900, maxHeight: '85vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 30px 80px rgba(0,0,0,0.7)' }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 20px', background: 'rgba(10,12,16,0.9)', borderBottom: '1px solid rgba(255,255,255,0.08)', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <FileIcon ext={file.extension ?? ''} size={22} />
            <div>
              <div style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}>{file.name}</div>
              <div style={{ color: '#9ca3af', fontSize: 11 }}>{i.vistaPrevia}</div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {electronFolder?.openFile && (
              <button 
                onClick={() => electronFolder.openFile(subPath, file.name)}
                title="Abrir con la aplicación nativa de Windows"
                style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(0,170,255,0.12)', border: '1px solid rgba(0,170,255,0.3)', borderRadius: 8, padding: '6px 12px', color: '#00aaff', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}
              >
                <ExternalLink size={14} /> Abrir en Windows
              </button>
            )}
            <button onClick={onClose} style={{ background: 'rgba(255,0,60,0.15)', border: '1px solid rgba(255,0,60,0.3)', width: 34, height: 34, borderRadius: 10, color: '#ff003c', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
              <X size={18} />
            </button>
          </div>
        </div>
        
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, overflow: 'auto', minHeight: 0 }}>
          {loading ? (
            <div style={{ color: '#00aaff', display: 'flex', alignItems: 'center', gap: 12 }}><RefreshCw size={24} style={{ animation: 'spin 1s linear infinite' }} /> {i.cargando}</div>
          ) : !url ? (
            <div style={{ width: '100%', maxWidth: 500, padding: 48, background: 'rgba(255,255,255,0.03)', borderRadius: 16, border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <FileIcon ext={ext} size={64} />
              <h3 style={{ color: '#fff', marginTop: 24, fontSize: 18 }}>Previsualización remota</h3>
              <p style={{ color: '#9ca3af', marginTop: 12, lineHeight: 1.6, fontSize: 13 }}>Por motivos de rendimiento y seguridad, los archivos de la red remota no se previsualizan directamente.</p>
              <p style={{ color: '#00aaff', marginTop: 12, fontWeight: 700, fontSize: 13 }}>Usa el botón de descargar para ver este archivo en tu computadora.</p>
            </div>
          ) : isImage ? (
            <img src={url} alt={file.name} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: 8, boxShadow: '0 0 40px rgba(0,0,0,0.5)' }} />
          ) : isPdf || isText ? (
            <iframe src={url} style={{ width: '100%', height: '60vh', background: '#fff', border: 'none', borderRadius: 8 }} />
          ) : (
            <div style={{ width: '100%', maxWidth: 500, padding: 48, background: 'rgba(255,255,255,0.03)', borderRadius: 16, border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <FileIcon ext={ext} size={64} />
              <h3 style={{ color: '#fff', marginTop: 24, fontSize: 18 }}>{i.noSoportado}</h3>
              <p style={{ color: '#9ca3af', marginTop: 12, lineHeight: 1.6, fontSize: 13 }}><span dangerouslySetInnerHTML={{ __html: i.noSoportadoDesc.replace('{ext}', ext) }} /></p>
              <p style={{ color: '#00aaff', marginTop: 12, fontWeight: 700, fontSize: 13 }}>{i.usaBoton}</p>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  )
}

// ─── COMPONENTE PRINCIPAL ───────────────────────────────────────────────────
export default function FileManager() {
  const t = useT()
  const i = t.fileManager
  const { isHost, currentUser } = useAuth()
  const { empresas, activeEmpresaId, setActiveEmpresaId } = useEmpresas()
  // Contexto global LAN P2P
  const { wsClient, isConnected, hostIp } = useLanP2P()
  // Puente Digital MQTT (Internet / Remoto)
  const { sendMessage: sendBridgeMessage, isConnected: isBridgeConnected, clientId: myClientId } = useMakiBridge()
  const [webrtcActive, setWebrtcActive] = useState(false)
  const { info: secureP2PInfo } = useSecureP2P()

  // ─── Estado del Explorador P2P ───
  const [loading, setLoading] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState<FilterType>('todos')
  
  // Estado de navegación tipo Explorador de Archivos
  const [pathHandles, setPathHandles] = useState<{name: string, handle: FileSystemDirectoryHandle}[]>([])
  const [currentNodes, setCurrentNodes] = useState<FileNode[]>([])

  // Modals
  const [chatTarget, setChatTarget] = useState<FileNode | null>(null)
  const [previewTarget, setPreviewTarget] = useState<FileNode | null>(null)

  const [isBossOnline, setIsBossOnline] = useState(false)
  
  // Notificación de archivo recibido (para el Jefe)
  const [fileReceivedNotif, setFileReceivedNotif] = useState<string | null>(null)

  // Estado de descarga por chunks (para archivos grandes)
  const downloadChunksRef = useRef<{ transferId: string; fileName: string; totalChunks: number; chunks: string[]; received: number } | null>(null)
  const [downloadProgress, setDownloadProgress] = useState<{ fileName: string; percent: number } | null>(null)
  // Watchdog: si los chunks dejan de llegar 5s antes de completar, pedimos los faltantes
  const downloadWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Paginación — para directorios grandes (disco completo, etc.)
  const [currentPage, setCurrentPage] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [totalItems, setTotalItems] = useState(0)

  // Nuevos estados
  const [sortCol, setSortCol] = useState<'name' | 'size' | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [renamingFile, setRenamingFile] = useState<FileNode | null>(null)
  const [renamingName, setRenamingName] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [searchResults, setSearchResults] = useState<FileNode[] | null>(null)

  // Path pendiente para navegación P2P (se aplica cuando llega fs_dir_result)
  // Usamos SOLO un ref (no estado) para evitar el ciclo setState-dentro-setState
  // y garantizar que el valor esté disponible de inmediato en listeners de eventos.
  const pendingPathHandlesRef = useRef<{name: string, handle: FileSystemDirectoryHandle}[] | null>(null)

  // Token e IP del servidor HTTP seguro (recibido del Jefe al conectar)
  const httpFileInfoRef = useRef<{ host: string; port: number; token: string } | null>(null)

  // ─── Estado del Escáner de Disco ───────────────────────────────────────────
  const [scanProgress, setScanProgress] = useState<{
    files: number; bytes: number; currentPath: string; done: boolean; error?: string
  } | null>(null)
  const [indexStats, setIndexStats] = useState<{ total: number; totalBytes: number } | null>(null)
  const [isScanning, setIsScanning] = useState(false)
  const [globalSearchResults, setGlobalSearchResults] = useState<FileNode[] | null>(null)
  const [isGlobalSearch, setIsGlobalSearch] = useState(false)
  const electronScanner = isElectron ? (window as any).makiElectron?.scanner : null

  const currentHandle = pathHandles.length > 0 ? pathHandles[pathHandles.length - 1].handle : null

  // ─── Sincronización con App Móvil (Catálogo del Disco Duro en la Nube) ────
  const [mobileSyncStatus, setMobileSyncStatus] = useState<'idle' | 'syncing' | 'synced'>('idle')
  const [syncedCount, setSyncedCount] = useState(0)

  const syncToMobile = useCallback(async (nodesToSync?: FileNode[]) => {
    const code = currentUser?.codigoDespacho
    if (!code) return
    const list = nodesToSync || currentNodes
    const targetEmpresa = empresas.find(e => String(e.id) === String(activeEmpresaId))
    // No publicar documentos en un espacio global: cada archivo debe quedar
    // vinculado a una empresa explícita.
    if (!targetEmpresa?.id) {
      setMobileSyncStatus('idle')
      return
    }
    const empresaId = String(targetEmpresa.id)
    const empresaNombre = targetEmpresa.nombre
    const normalizar = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    const rucClave = String(targetEmpresa.ruc || '').replace(/\D/g, '')
    const nombreClave = normalizar(empresaNombre).trim()
    const carpetaActual = normalizar(pathHandles.map(item => item.name).join('/'))
    // La carpeta o el archivo debe identificar inequívocamente a la empresa.
    // Nunca enviar todo el disco/carpeta raíz a la empresa activa por defecto.
    const scopedNodes = list.filter(node => {
      const origen = normalizar([carpetaActual, node.fullPath || '', node.name].join('/'))
      const origenNumerico = origen.replace(/\D/g, '')
      const segmentos = origen.split(/[\\/]/).map(segmento => segmento.trim())
      return (rucClave.length >= 10 && origenNumerico.includes(rucClave)) ||
        (nombreClave.length >= 5 && segmentos.includes(nombreClave))
    })
    const items = classifyNodesForCloud(scopedNodes, empresaId, empresaNombre)
    if (items.length === 0) {
      setMobileSyncStatus('idle')
      setSyncedCount(0)
      console.info('[FileManager] Sincronización omitida: no se identificaron archivos de la empresa activa.')
      return
    }

    setMobileSyncStatus('syncing')
    try {
      await syncArchivosToCloud(code, items)
      setMobileSyncStatus('synced')
      setSyncedCount(items.length)
      setTimeout(() => setMobileSyncStatus('idle'), 4000)
    } catch (err) {
      console.warn('[FileManager] Error sincronizando a móvil:', err)
      setMobileSyncStatus('idle')
    }
  }, [currentUser?.codigoDespacho, currentNodes, empresas, activeEmpresaId, pathHandles])

  // Refresca la lista de archivos del Jefe desde el proceso principal (con paginación)
  const refreshHostFolder = async (page = 0) => {
    if (!electronFolder) return
    setLoading(true)
    try {
      const result = await electronFolder.getActive(page)
      if (result) {
        setCurrentNodes(result.nodes || [])
        setPathHandles([{ name: result.folderName || 'Disco', handle: null as any }])
        setIsBossOnline(true)
        setCurrentPage(result.page ?? 0)
        setTotalPages(result.pages ?? 1)
        setTotalItems(result.total ?? (result.nodes?.length ?? 0))
        // Sincronizar automáticamente metadatos de archivos con la app móvil
        syncToMobile(result.nodes || [])
      }
    } catch (e) {
      console.error('Error refrescando carpeta:', e)
    } finally {
      setLoading(false)
    }
  }

  // ─── LÓGICA HOST: Suscribirse a notificaciones de archivos recibidos
  useEffect(() => {
    if (!isHost || !electronFolder) return

    // Intentar restaurar la sesión automáticamente al montar
    refreshHostFolder()

    // Cuando un empleado envía un archivo por LAN
    electronFolder.onFileReceived((pkt: any) => {
      setFileReceivedNotif(`📥 ${pkt.autorNombre || 'Alguien'} envió: ${pkt.fileName}`)
      setTimeout(() => setFileReceivedNotif(null), 5000)
      refreshHostFolder()
    })

    // Cuando un empleado envía un archivo por WebRTC P2P
    const handleP2PReceived = (e: any) => {
      setFileReceivedNotif(`📥 ${e.detail.author || 'Alguien'} envió (vía P2P): ${e.detail.name}`)
      setTimeout(() => setFileReceivedNotif(null), 5000)
      refreshHostFolder()
    }
    window.addEventListener('host_file_received', handleP2PReceived)

    // Cuando un empleado envía un archivo vía WebRTC DataChannel
    const handleFolderUpdated = (e: Event) => {
      const ev = e as CustomEvent
      setFileReceivedNotif(`📥 Recibido vía WebRTC: ${ev.detail?.fileName || 'archivo'}`)
      setTimeout(() => setFileReceivedNotif(null), 5000)
      refreshHostFolder()
    }
    window.addEventListener('folder-updated', handleFolderUpdated)

    return () => {
      window.removeEventListener('host_file_received', handleP2PReceived)
      window.removeEventListener('folder-updated', handleFolderUpdated)
      electronFolder?.removeListeners?.()
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost])

  // ─── Escáner: suscribirse a eventos de progreso y cargar stats al montar ───
  useEffect(() => {
    if (!isHost || !electronScanner) return

    // Cargar estadísticas del índice existente (si fue escaneado anteriormente)
    electronScanner.getStats().then((stats: any) => {
      if (stats?.total > 0) setIndexStats(stats)
    }).catch(() => {})

    // Suscribirse a eventos de progreso del escaneo
    electronScanner.onProgress((data: any) => {
      setScanProgress(data)
      if (data.done) {
        setIsScanning(false)
        electronScanner.getStats().then((stats: any) => setIndexStats(stats)).catch(() => {})
      }
    })

    return () => {
      electronScanner.removeListeners?.()
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost])

  // ─── Funciones del Escáner ──────────────────────────────────────────────────
  const startScan = async () => {
    if (!electronScanner) return
    setIsScanning(true)
    setScanProgress({ files: 0, bytes: 0, currentPath: '', done: false })
    await electronScanner.start()
  }

  const stopScan = async () => {
    if (!electronScanner) return
    await electronScanner.stop()
    setIsScanning(false)
  }

  const searchGlobal = async (query: string) => {
    if (!electronScanner || query.trim().length < 2) {
      setGlobalSearchResults(null)
      setIsGlobalSearch(false)
      return
    }
    setIsGlobalSearch(true)
    try {
      const results = await electronScanner.search(query)
      const mapped: FileNode[] = (results || []).map((r: any) => ({
        name: r.name,
        kind: 'file' as const,
        size: r.size,
        extension: r.extension,
        smartTag: r.smart_tag,
        offlineSync: false,
        fullPath: r.path,
      }))
      setGlobalSearchResults(mapped)
    } catch (e) {
      setGlobalSearchResults([])
    }
  }

  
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
      syncToMobile(nodes)
      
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
    if (electronFolder) {
      // Electron: usa el diálogo nativo del SO y configura el servidor automáticamente
      try {
        const result = await electronFolder.pickAndServe()
        if (result?.ok) {
          await refreshHostFolder()
        }
      } catch (e) { console.error(e) }
    } else {
      // Fallback para navegador (desarrollo)
      if (!('showDirectoryPicker' in window)) { alert(i.usaChrome); return }
      try {
        const dir = await (window as any).showDirectoryPicker({ mode: 'read' })
        setPathHandles([{ name: dir.name, handle: dir }])
        await loadDirectory(dir)
      } catch (e: any) { if (e.name !== 'AbortError') console.error(e) }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ─── Navega hacia dentro de una carpeta (soporta Electron, P2P y browser) ───
  const enterFolder = async (node: FileNode) => {
    if (node.kind !== 'directory' || loading) return
    setLoading(true)
    // Timeout de seguridad: si la carga tarda más de 15s, liberar el estado
    const loadingTimeout = setTimeout(() => setLoading(false), 15000)

    // CASO 1: Electron (Jefe) — nodos sin handle, usar IPC
    if (isHost && electronFolder && !node.handle) {
      // Guardamos el path anterior para poder hacer rollback si hay error
      let previousPath: typeof pathHandles = []
      setPathHandles(prev => {
        previousPath = prev
        const base = prev.length > 0 ? prev : [{ name: 'Disco', handle: null as any }]
        const newPath = [...base, { name: node.name, handle: null as any }]
        const subPath = newPath.slice(1).map(p => p.name).join('/')
        electronFolder.getSubdir(subPath, 0).then((result: any) => {
          if (result && result.error && (!result.nodes || result.nodes.length === 0)) {
            // Revertir el breadcrumb y mostrar el error al usuario
            setPathHandles(previousPath)
            setLoading(false)
            clearTimeout(loadingTimeout)
            alert(`No se puede abrir "${node.name}": ${result.error}`)
            return
          }
          if (result) {
            setCurrentNodes(result.nodes || [])
            setCurrentPage(result.page ?? 0)
            setTotalPages(result.pages ?? 1)
            setTotalItems(result.total ?? (result.nodes?.length ?? 0))
          }
          clearTimeout(loadingTimeout)
          setLoading(false)
        }).catch((e: any) => {
          console.error('enterFolder Electron error:', e)
          alert(`Error al abrir carpeta "${node.name}": ${e?.message || 'Error desconocido'}`)
          clearTimeout(loadingTimeout)
          setLoading(false)
        })
        return newPath
      })
      return
    }

    // CASO 2: Empleado P2P (WebSocket, MQTT Bridge o WebRTC) — nodos sin handle
    if (!isHost && !node.handle) {
      // Construir el nuevo path de breadcrumb asegurando que la raíz esté presente
      const baseHandles = pathHandles.length > 0
        ? pathHandles
        : [{ name: 'Carpeta Compartida', handle: null as any }]
      let newPath: typeof baseHandles
      if (baseHandles.length === 1 && baseHandles[0].name.toLowerCase() === node.name.toLowerCase()) {
        newPath = baseHandles
      } else {
        newPath = [...baseHandles, { name: node.name, handle: null as any }]
      }
      const rawParts = newPath.slice(1).map(p => p.name)
      if (rawParts.length > 0 && rawParts[0].toLowerCase() === baseHandles[0].name.toLowerCase()) {
        rawParts.shift()
      }
      const subdir = rawParts.join('/')
      // Guardar en ref ANTES de enviar el mensaje para que el listener ya lo vea
      pendingPathHandlesRef.current = newPath
      // Actualizar el breadcrumb visual de inmediato
      setPathHandles(newPath)
      // Enviar solicitud de listado por el canal disponible
      if (wsClient && wsClient.readyState === WebSocket.OPEN) {
        wsClient.send(JSON.stringify({ type: 'fs_list_dir', subdir, page: 0 }))
      } else if (isBridgeConnected) {
        sendBridgeMessage({ type: 'fs_list_dir', subdir, page: 0 })
      } else if ((window as any).globalP2PConn) {
        (window as any).globalP2PConn.send({ type: 'file_list_request', subdir, page: 0 })
      } else {
        // Sin conexión: revertir
        clearTimeout(loadingTimeout)
        setLoading(false)
        pendingPathHandlesRef.current = null
        setPathHandles(pathHandles)
        alert('No estás conectado al servidor del jefe. Verifica que el Puente Digital esté en verde.')
      }
      return
    }

    // CASO 3: Navegador (dev) — nodos con FileSystem API handle
    if (node.handle) {
      const newHandle = node.handle as FileSystemDirectoryHandle
      setPathHandles(prev => [...prev, { name: node.name, handle: newHandle }])
      await loadDirectory(newHandle)
    }
    setLoading(false)
  }


  const navigateToBreadcrumb = async (index: number) => {
    const newHandles = pathHandles.slice(0, index + 1)
    const target = newHandles[newHandles.length - 1]
    setLoading(true)

    // CASO 1: Electron (Jefe)
    if (isHost && electronFolder && !target.handle) {
      const subPath = newHandles.slice(1).map(p => p.name).join('/')
      try {
        if (subPath === '') {
          // Volver a la raíz
          const result = await electronFolder.getActive()
          if (result) {
            setPathHandles([{ name: result.folderName, handle: null as any }])
            setCurrentNodes(result.nodes)
          }
        } else {
          const result = await electronFolder.getSubdir(subPath)
          if (result) {
            setPathHandles(newHandles)
            setCurrentNodes(result.nodes)
          }
        }
      } catch (e) { console.error('breadcrumb Electron error:', e) }
      setLoading(false)
      return
    }

    // CASO 2: Empleado P2P
    if (!isHost && !target.handle) {
      const rawParts = newHandles.slice(1).map(p => p.name)
      if (rawParts.length > 0 && newHandles.length > 0 && rawParts[0].toLowerCase() === newHandles[0].name.toLowerCase()) {
        rawParts.shift()
      }
      const subdir = rawParts.join('/')
      pendingPathHandlesRef.current = newHandles
      setPathHandles(newHandles)
      if (wsClient && wsClient.readyState === WebSocket.OPEN) {
        wsClient.send(JSON.stringify({ type: 'fs_list_dir', subdir, page: 0 }))
      } else if (isBridgeConnected) {
        sendBridgeMessage({ type: 'fs_list_dir', subdir, page: 0 })
      } else if ((window as any).globalP2PConn) {
        (window as any).globalP2PConn.send({ type: 'file_list_request', subdir, page: 0 })
      } else {
        setLoading(false)
        pendingPathHandlesRef.current = null
      }
      return
    }

    // CASO 3: Navegador
    setPathHandles(newHandles)
    await loadDirectory(target.handle)
    setLoading(false)
  }

  // connectToHost es manejado directamente desde el botón actualiza IP/Token y llama al contexto

  // Helper para procesar y descargar fragmentos base64 a archivo en disco
  const triggerDownload = useCallback(async (fileName: string, base64Chunks: string[]) => {
    try {
      setDownloadProgress(null)
      if (!base64Chunks || base64Chunks.length === 0) {
        alert(`No se pudo descargar ${fileName}: datos de descarga vacíos.`)
        return
      }
      let totalLength = 0
      const chunkBytes: Uint8Array[] = []
      for (let i = 0; i < base64Chunks.length; i++) {
        let c = base64Chunks[i]
        if (!c) {
          alert(`Descarga incompleta de ${fileName}: faltan fragmentos por inestabilidad de red. Intenta de nuevo.`)
          return
        }
        const b64Marker = 'base64,'
        if (c.includes(b64Marker)) c = c.substring(c.indexOf(b64Marker) + b64Marker.length)
        c = c.replace(/[^A-Za-z0-9+/=]/g, '')
        while (c.length % 4 !== 0) c += '='
        
        const binaryString = atob(c)
        const bytes = new Uint8Array(binaryString.length)
        for (let j = 0; j < binaryString.length; j++) bytes[j] = binaryString.charCodeAt(j)
        totalLength += bytes.length
        chunkBytes.push(bytes)
      }

      const allBytes = new Uint8Array(totalLength)
      let offset = 0
      for (const bytes of chunkBytes) {
        allBytes.set(bytes, offset)
        offset += bytes.length
      }

      // Si estamos en Electron: guardar directamente con Node fs en la carpeta Descargas y resaltar en Explorador
      try {
        if (typeof window !== 'undefined' && (window as any).makiElectron?.system?.saveDownloadedFile) {
          const res = await (window as any).makiElectron.system.saveDownloadedFile({
            fileName,
            buffer: allBytes
          })
          if (res && res.ok) {
            setDownloadProgress(null)
            setFileReceivedNotif(`✅ Guardado en Descargas: ${fileName}`)
            setTimeout(() => setFileReceivedNotif(null), 5000)
            return
          }
        }
      } catch (ipcErr) {
        console.warn('[triggerDownload] IPC save falló, usando fallback de navegador:', ipcErr)
      }

      // Fallback navegador
      const blob = new Blob([allBytes], { type: 'application/octet-stream' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = fileName
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      // Mantener viva la URL 60 segundos para permitir que el navegador complete la escritura
      setTimeout(() => URL.revokeObjectURL(url), 60000)
      setDownloadProgress(null)
      setFileReceivedNotif(`✅ Descarga completa: ${fileName}`)
      setTimeout(() => setFileReceivedNotif(null), 4000)
    } catch (err) {
      setDownloadProgress(null)
      console.error('[FileManager] Error decodificando archivo descargado:', err)
      alert(`Error al procesar el archivo descargado: ${fileName}. Intenta de nuevo.`)
    }
  }, [])

  // Helper para cancelar cualquier descarga activa o colgada
  const cancelDownload = useCallback(() => {
    if (downloadWatchdogRef.current) {
      clearTimeout(downloadWatchdogRef.current)
      downloadWatchdogRef.current = null
    }
    downloadChunksRef.current = null
    setDownloadProgress(null)
  }, [])

  // ─── Escuchar mensajes WS LAN entrantes ───────────────────────────────────
  useEffect(() => {
    if (!wsClient) return

    const handleMessage = (e: MessageEvent) => {
      try {
        const msg = JSON.parse(e.data)
        if (msg.type === 'auth_ok') {
          setIsBossOnline(true)
          if (msg.httpToken && msg.httpPort) {
            httpFileInfoRef.current = { host: hostIp, port: msg.httpPort, token: msg.httpToken }
          }
          wsClient.send(JSON.stringify({ type: 'fs_list_dir' }))
        } else if (msg.type === 'online_users') {
          if (msg.fileToken && msg.httpPort) {
            httpFileInfoRef.current = { host: hostIp, port: msg.httpPort, token: msg.fileToken }
          }
        } else if (msg.type === 'fs_dir_result') {
          setCurrentNodes(msg.nodes || [])
          setCurrentPage(msg.page ?? 0)
          setTotalPages(msg.pages ?? 1)
          setTotalItems(msg.total ?? (msg.nodes?.length ?? 0))
          if (pendingPathHandlesRef.current) {
            setPathHandles(pendingPathHandlesRef.current)
            pendingPathHandlesRef.current = null
          } else {
            setPathHandles([{ name: msg.folderName || msg.subdir || 'Carpeta Compartida', handle: null as any }])
          }
          setLoading(false)
        } else if (msg.type === 'fs_download_data') {
          if (downloadWatchdogRef.current) { clearTimeout(downloadWatchdogRef.current); downloadWatchdogRef.current = null }
          const dl_name = msg.fileName || msg.name || 'archivo'
          triggerDownload(dl_name, [msg.fileData])
          setDownloadProgress(null)
          setFileReceivedNotif(`✅ Descarga completa: ${dl_name}`)
          setTimeout(() => setFileReceivedNotif(null), 4000)
        } else if (msg.type === 'fs_download_start') {
          if (downloadWatchdogRef.current) { clearTimeout(downloadWatchdogRef.current); downloadWatchdogRef.current = null }
          downloadChunksRef.current = {
            transferId: msg.transferId,
            fileName: msg.fileName || msg.name || 'archivo',
            totalChunks: msg.totalChunks,
            chunks: [],
            received: 0,
          }
          setDownloadProgress({ fileName: msg.fileName || msg.name || 'archivo', percent: 0 })
        } else if (msg.type === 'fs_download_chunk') {
          const state = downloadChunksRef.current
          if (!state || state.transferId !== msg.transferId) return
          state.chunks[msg.chunkIndex] = msg.data
          const uniqueCount = state.chunks.filter(c => typeof c === 'string').length
          const total = msg.totalChunks || state.totalChunks
          const percent = Math.min(100, Math.round((uniqueCount / total) * 100))
          setDownloadProgress({ fileName: state.fileName, percent })

          // Auto-completado inmediato al tener el 100% de los fragmentos
          const isFullyReceived = total > 0 && uniqueCount >= total && !Array.from({ length: total }, (_, i) => state.chunks[i]).some(c => typeof c !== 'string')
          if (isFullyReceived) {
            if (downloadWatchdogRef.current) { clearTimeout(downloadWatchdogRef.current); downloadWatchdogRef.current = null }
            const fileNameToSave = state.fileName
            const chunksToSave = state.chunks.slice(0, total)
            downloadChunksRef.current = null
            setDownloadProgress(null)
            triggerDownload(fileNameToSave, chunksToSave)
            setFileReceivedNotif(`✅ Descarga completa: ${fileNameToSave}`)
            setTimeout(() => setFileReceivedNotif(null), 4000)
            return
          }

          if (downloadWatchdogRef.current) clearTimeout(downloadWatchdogRef.current)
          if (uniqueCount < total) {
            downloadWatchdogRef.current = setTimeout(() => {
              if (downloadChunksRef.current?.transferId === msg.transferId) {
                downloadChunksRef.current = null
                setDownloadProgress(null)
                setFileReceivedNotif(`⚠️ Descarga interrumpida por tiempo de espera. Reintenta.`)
                setTimeout(() => setFileReceivedNotif(null), 5000)
              }
            }, 8000)
          }
        } else if (msg.type === 'fs_download_complete') {
          if (downloadWatchdogRef.current) { clearTimeout(downloadWatchdogRef.current); downloadWatchdogRef.current = null }
          const state = downloadChunksRef.current
          if (!state || state.transferId !== msg.transferId) return
          const total = state.totalChunks
          const uniqueCount = state.chunks.filter(c => typeof c === 'string').length
          if (uniqueCount < total) {
            console.warn(`[FileManager WS] Descarga incompleta (${uniqueCount}/${total})`)
            downloadChunksRef.current = null
            setDownloadProgress(null)
            setFileReceivedNotif(`⚠️ Descarga incompleta (${uniqueCount}/${total}). Por favor reintenta.`)
            setTimeout(() => setFileReceivedNotif(null), 5000)
            return
          }
          const fileNameToSave = state.fileName
          const chunksToSave = state.chunks.slice(0, total)
          downloadChunksRef.current = null
          setDownloadProgress(null)
          triggerDownload(fileNameToSave, chunksToSave)
          setFileReceivedNotif(`✅ Descarga completa: ${fileNameToSave}`)
          setTimeout(() => setFileReceivedNotif(null), 4000)
        } else if (msg.type === 'fs_upload_ok') {
          setFileReceivedNotif(`✅ Archivo enviado exitosamente al jefe: ${msg.fileName}`)
          setTimeout(() => setFileReceivedNotif(null), 5000)
        } else if (msg.type === 'fs_upload_error') {
          setFileReceivedNotif(`❌ Error al subir: ${msg.message}`)
          setTimeout(() => setFileReceivedNotif(null), 5000)
        } else if (msg.type === 'fs_download_error' || msg.type === 'fs_error' || msg.type === 'error') {
          if (downloadWatchdogRef.current) { clearTimeout(downloadWatchdogRef.current); downloadWatchdogRef.current = null }
          downloadChunksRef.current = null
          setDownloadProgress(null)
          setLoading(false)
          setFileReceivedNotif(`❌ Error: ${msg.message || 'Error en servidor de archivos'}`)
          setTimeout(() => setFileReceivedNotif(null), 6000)
        }
      } catch (err) {
        console.error('Error WS Client:', err)
      }
    }

    wsClient.addEventListener('message', handleMessage)
    return () => wsClient.removeEventListener('message', handleMessage)
  }, [wsClient, triggerDownload, hostIp])

  // ─── Auto-Fetch al abrir el módulo como Empleado (MQTT Bridge / WebSocket / WebRTC) ─
  useEffect(() => {
    if (!isHost && pathHandles.length === 0 && !loading) {
      if (wsClient && wsClient.readyState === WebSocket.OPEN) {
        setLoading(true)
        wsClient.send(JSON.stringify({ type: 'fs_list_dir', page: 0 }))
      } else if (isBridgeConnected) {
        setLoading(true)
        sendBridgeMessage({ type: 'fs_list_dir', subdir: '', page: 0 })
      } else {
        const conn = (window as any).globalP2PConn
        if (conn && conn.open) {
          setLoading(true)
          conn.send({ type: 'file_list_request', subdir: '', page: 0 })
        }
      }
    }
  }, [isHost, pathHandles.length, loading, wsClient, isBridgeConnected, sendBridgeMessage])

  // ─── PUENTE DIGITAL MQTT LISTENER (Archivos Remotos) ──────────────────────
  useEffect(() => {
    const handleBridgeMsg = async (e: any) => {
      const msg = e.detail
      if (!msg || !msg.type) return

      if (msg.type === 'fs_dir_result') {
        if (msg.error && (!msg.nodes || msg.nodes.length === 0)) {
          // Si hubo error y no hay nodos: revertir breadcrumb y mostrar notificación
          pendingPathHandlesRef.current = null
          setFileReceivedNotif(`⚠️ ${msg.error}`)
          setTimeout(() => setFileReceivedNotif(null), 5000)
          setLoading(false)
          return
        }
        setCurrentNodes(msg.nodes || [])
        setCurrentPage(msg.page ?? 0)
        setTotalPages(msg.pages ?? 1)
        setTotalItems(msg.total ?? (msg.nodes?.length ?? 0))
        setIsBossOnline(true)
        if (pendingPathHandlesRef.current) {
          // Aplicar el breadcrumb que el empleado preparó antes de enviar la solicitud
          setPathHandles(pendingPathHandlesRef.current)
          pendingPathHandlesRef.current = null
        } else if (msg.subdir) {
          // Reconstruir breadcrumb desde el subdir de la respuesta (fallback)
          const rootName = msg.folderName || 'Carpeta Compartida'
          const parts = (msg.subdir as string).split(/[\/\\]/).filter(Boolean)
          const rebuilt = [
            { name: rootName, handle: null as any },
            ...parts.map((p: string) => ({ name: p, handle: null as any }))
          ]
          setPathHandles(rebuilt)
        } else {
          setPathHandles([{ name: msg.folderName || 'Carpeta Compartida', handle: null as any }])
        }
        if (msg.error) {
          // Mostrar error de acceso (permisos, carpeta vacía, etc.)
          setFileReceivedNotif(`⚠️ ${msg.error}`)
          setTimeout(() => setFileReceivedNotif(null), 5000)
        }
        setLoading(false)
      } else if (msg.type === 'fs_download_data') {
        // Archivo pequeño recibido en un solo paquete — limpiar watchdog y guardar
        if (downloadWatchdogRef.current) { clearTimeout(downloadWatchdogRef.current); downloadWatchdogRef.current = null }
        const dl_name = msg.fileName || msg.name || 'descarga'
        triggerDownload(dl_name, [msg.fileData])
        setDownloadProgress(null)
        setFileReceivedNotif(`✅ Descarga completa: ${dl_name}`)
        setTimeout(() => setFileReceivedNotif(null), 4000)
      } else if (msg.type === 'fs_download_start') {
        // Cancelar watchdog anterior si había una transferencia en curso
        if (downloadWatchdogRef.current) { clearTimeout(downloadWatchdogRef.current); downloadWatchdogRef.current = null }
        downloadChunksRef.current = {
          transferId: msg.transferId,
          fileName: msg.fileName || msg.name || 'descarga',
          totalChunks: msg.totalChunks,
          chunks: [],
          received: 0,
          path: msg.path || null,
          subdir: msg.subdir || null,
        } as any
        setDownloadProgress({ fileName: msg.fileName || msg.name || 'descarga', percent: 0 })
      } else if (msg.type === 'fs_download_chunk') {
        const state = downloadChunksRef.current
        if (!state || state.transferId !== msg.transferId) return
        // Guardar chunk por índice (sobrescribir si llega duplicado, no incrementar contador ciegamente)
        state.chunks[msg.chunkIndex] = msg.data
        // Contar posiciones únicas ocupadas para evitar % > 100
        const uniqueCount = state.chunks.filter(c => typeof c === 'string').length
        const total = msg.totalChunks || state.totalChunks
        const percent = Math.min(100, Math.round((uniqueCount / total) * 100))
        setDownloadProgress({ fileName: state.fileName, percent })

        // ── AUTO-COMPLETADO DIRECTO AL ALCANZAR EL 100% ──
        // Si ya tenemos todos los fragmentos (0 a total-1), ensamblamos y guardamos de inmediato
        // sin esperar fs_download_complete y sin depender de watchdog.
        const isFullyReceived = total > 0 && uniqueCount >= total && !Array.from({ length: total }, (_, i) => state.chunks[i]).some(c => typeof c !== 'string')

        if (isFullyReceived) {
          if (downloadWatchdogRef.current) {
            clearTimeout(downloadWatchdogRef.current)
            downloadWatchdogRef.current = null
          }
          const fileNameToSave = state.fileName
          const chunksToSave = state.chunks.slice(0, total)
          downloadChunksRef.current = null
          setDownloadProgress(null)
          triggerDownload(fileNameToSave, chunksToSave)
          setFileReceivedNotif(`✅ Descarga completa: ${fileNameToSave}`)
          setTimeout(() => setFileReceivedNotif(null), 4000)
          return
        }

        // ── Watchdog: reiniciar temporizador de 6s cada vez que llega un chunk si aún faltan ──
        if (downloadWatchdogRef.current) clearTimeout(downloadWatchdogRef.current)
        if (uniqueCount < total) {
          downloadWatchdogRef.current = setTimeout(() => {
            const s = downloadChunksRef.current
            if (!s || s.transferId !== msg.transferId) return
            const missing: number[] = []
            for (let idx = 0; idx < s.totalChunks; idx++) {
              if (typeof s.chunks[idx] !== 'string') missing.push(idx)
            }
            if (missing.length === 0) return
            const retries = (s as any).retries || 0
            if (retries < 3) {
              console.warn(`[FileManager Watchdog] ${missing.length} fragmentos sin llegar en 6s. Solicitando recuperación... (${retries + 1}/3)`)
              setFileReceivedNotif(`🔄 Watchdog: recuperando ${missing.length} fragmentos... (${retries + 1}/3)`)
              ;(s as any).retries = retries + 1
              sendBridgeMessage({
                type: 'fs_download_retry_chunks',
                transferId: s.transferId,
                fileName: s.fileName,
                path: (s as any).path || null,
                subdir: (s as any).subdir || null,
                missingIndices: missing.slice(0, 100),
              })
            } else {
              console.warn(`[FileManager Watchdog] 3 reintentos agotados. Descarga fallida.`)
              downloadChunksRef.current = null
              setDownloadProgress(null)
              setFileReceivedNotif(`⚠️ Descarga interrumpida después de 3 reintentos. Intenta de nuevo.`)
              setTimeout(() => setFileReceivedNotif(null), 6000)
            }
          }, 6000)
        }
      } else if (msg.type === 'fs_download_complete') {
        // Cancelar watchdog — el servidor confirmó que envió todo
        if (downloadWatchdogRef.current) { clearTimeout(downloadWatchdogRef.current); downloadWatchdogRef.current = null }
        const state = downloadChunksRef.current
        if (!state || state.transferId !== msg.transferId) return

        // Comprobar si faltan fragmentos
        const total = state.totalChunks
        const missingIndices: number[] = []
        for (let idx = 0; idx < total; idx++) {
          if (typeof state.chunks[idx] !== 'string') {
            missingIndices.push(idx)
          }
        }

        if (missingIndices.length > 0) {
          const retries = (state as any).retries || 0
          if (retries < 3 && missingIndices.length < (total * 0.6)) {
            console.warn(`[FileManager Bridge] Faltan ${missingIndices.length} fragmentos. Solicitando recuperación... (Intento ${retries + 1}/3)`)
            setFileReceivedNotif(`🔄 Recuperando ${missingIndices.length} fragmentos faltantes... (${retries + 1}/3)`)
            ;(state as any).retries = retries + 1
            sendBridgeMessage({
              type: 'fs_download_retry_chunks',
              transferId: state.transferId,
              fileName: state.fileName,
              path: (state as any).path || null,
              subdir: (state as any).subdir || null,
              missingIndices: missingIndices.slice(0, 100),
            })
            // Re-armar watchdog para evitar que la UI quede congelada si el broker no entrega la respuesta
            downloadWatchdogRef.current = setTimeout(() => {
              const s = downloadChunksRef.current
              if (!s || s.transferId !== msg.transferId) return
              const stillMissing: number[] = []
              for (let idx = 0; idx < s.totalChunks; idx++) {
                if (typeof s.chunks[idx] !== 'string') stillMissing.push(idx)
              }
              if (stillMissing.length > 0) {
                console.warn(`[FileManager Watchdog] Reintentos agotados (${stillMissing.length} faltantes).`)
                downloadChunksRef.current = null
                setDownloadProgress(null)
                setFileReceivedNotif(`⚠️ Descarga interrumpida por inestabilidad de red. Intenta descargar nuevamente.`)
                setTimeout(() => setFileReceivedNotif(null), 6000)
              }
            }, 8000)
            return
          }

          const uniqueCount = state.chunks.filter(c => typeof c === 'string').length
          console.warn(`[FileManager Bridge] Descarga incompleta (${uniqueCount}/${total} chunks)`)
          downloadChunksRef.current = null
          setDownloadProgress(null)
          setFileReceivedNotif(`⚠️ Descarga incompleta (${uniqueCount}/${total} fragmentos). Reintenta.`)
          setTimeout(() => setFileReceivedNotif(null), 5000)
          return
        }

        // Si tenemos todos los fragmentos
        const fileNameToSave = state.fileName
        const chunksToSave = state.chunks.slice(0, total)
        downloadChunksRef.current = null
        setDownloadProgress(null)
        triggerDownload(fileNameToSave, chunksToSave)
        setFileReceivedNotif(`✅ Descarga completa: ${fileNameToSave}`)
        setTimeout(() => setFileReceivedNotif(null), 4000)
      } else if (msg.type === 'fs_upload_ok') {
        setFileReceivedNotif(`✅ Archivo enviado exitosamente al jefe: ${msg.fileName}`)
        setTimeout(() => setFileReceivedNotif(null), 5000)
      } else if (msg.type === 'fs_upload_error') {
        setFileReceivedNotif(`❌ Error al subir: ${msg.message}`)
        setTimeout(() => setFileReceivedNotif(null), 5000)
      } else if (msg.type === 'fs_download_error' || msg.type === 'fs_error') {
        if (downloadWatchdogRef.current) { clearTimeout(downloadWatchdogRef.current); downloadWatchdogRef.current = null }
        pendingPathHandlesRef.current = null
        setDownloadProgress(null)
        setLoading(false)
        setFileReceivedNotif(`❌ Error: ${msg.message || 'Error de archivos'}`)
        setTimeout(() => setFileReceivedNotif(null), 5000)
      }
    }

    window.addEventListener('bridge-message', handleBridgeMsg)
    return () => window.removeEventListener('bridge-message', handleBridgeMsg)
  }, [triggerDownload, sendBridgeMessage])

  // ─── P2P EVENT LISTENER (WebRTC Fallback) ──────────────────────────────────
  useEffect(() => {
    const handleP2PEvent = (e: any) => {
      const data = e.detail
      if (data.type === 'file_list_response') {
        setCurrentNodes(data.nodes)
        if (pendingPathHandlesRef.current) {
          setPathHandles(pendingPathHandlesRef.current)
          pendingPathHandlesRef.current = null
        } else {
          setPathHandles([{ name: data.path || 'Carpeta Compartida', handle: null as any }])
        }
        setLoading(false)
      } else if (data.type === 'file_download_response') {
        try {
          const blob = new Blob([data.buffer], { type: 'application/octet-stream' })
          const url = URL.createObjectURL(blob)
          const a = document.createElement('a')
          a.href = url
          a.download = data.name || 'descarga'
          document.body.appendChild(a)
          a.click()
          document.body.removeChild(a)
          URL.revokeObjectURL(url)
          setFileReceivedNotif(`✅ Descarga completa: ${data.name}`)
          setTimeout(() => setFileReceivedNotif(null), 4000)
        } catch (err) {
          console.error("Error procesando buffer de P2P", err)
        }
        setDownloadProgress(null)
      } else if (data.type === 'file_upload_response') {
        if (data.ok) {
          setFileReceivedNotif(`✅ Archivo enviado por P2P: ${data.name}`)
        } else {
          setFileReceivedNotif(`❌ Error P2P al enviar: ${data.name} (${data.error || 'Desconocido'})`)
        }
        setTimeout(() => setFileReceivedNotif(null), 4000)
      }
    }
    window.addEventListener('p2p_file_event', handleP2PEvent)
    return () => window.removeEventListener('p2p_file_event', handleP2PEvent)
  }, [])

  const handleDownload = async (node: FileNode) => {
    if (node.kind !== 'file') return

    if (!isHost) {
      // Empleado: pide el archivo al servidor
      const rawParts = pathHandles.slice(1).map(p => p.name)
      if (rawParts.length > 0 && pathHandles.length > 0 && rawParts[0].toLowerCase() === pathHandles[0].name.toLowerCase()) {
        rawParts.shift()
      }
      const subdir = rawParts.join('/')
      const filePath = subdir ? `${subdir}/${node.name}` : node.name
      const httpInfo = httpFileInfoRef.current

      // ── PRIORIDAD 1: WebRTC DataChannel P2P (0-latencia, 10-50 MB/s) ────────
      // Intentar siempre primero — si el canal se conecta es directo y de alta velocidad
      if (isBridgeConnected) {
        setFileReceivedNotif(`⚡ Conectando descarga P2P: ${node.name}...`)
        setDownloadProgress({ fileName: node.name, percent: 0 })
        try {
          const sendSignalFn = (signal: any) => sendBridgeMessage({ type: 'webrtc_signal', signal })
          const { buffer } = await downloadFileWebRTC(
            myClientId,
            sendSignalFn,
            node.name,
            subdir,
            (pct) => setDownloadProgress({ fileName: node.name, percent: pct })
          )
          setWebrtcActive(true)
          // Guardar localmente en Descargas con Electron si está disponible
          if (typeof window !== 'undefined' && (window as any).makiElectron?.system?.saveDownloadedFile) {
            const res = await (window as any).makiElectron.system.saveDownloadedFile({
              fileName: node.name,
              buffer
            })
            if (res && res.ok) {
              setDownloadProgress(null)
              setFileReceivedNotif(`✅ Guardado en Descargas: ${node.name}`)
              setTimeout(() => setFileReceivedNotif(null), 4000)
              return
            }
          }

          const blob = new Blob([buffer], { type: 'application/octet-stream' })
          const blobUrl = URL.createObjectURL(blob)
          const a = document.createElement('a')
          a.href = blobUrl; a.download = node.name
          document.body.appendChild(a); a.click()
          document.body.removeChild(a)
          URL.revokeObjectURL(blobUrl)
          setDownloadProgress(null)
          setFileReceivedNotif(`✅ Descarga P2P completa: ${node.name}`)
          setTimeout(() => setFileReceivedNotif(null), 4000)
          return
        } catch (rtcErr) {
          console.warn('[WebRTC] Falló canal P2P, pasando a canales de respaldo:', rtcErr)
          setWebrtcActive(false)
        }
      }

      // ── PRIORIDAD 2: Servidor HTTP directo LAN (soporta +5 GB sin RAM) ──────
      if (httpInfo?.token && httpInfo?.host && httpInfo?.port) {
        try {
          const url = `http://${httpInfo.host}:${httpInfo.port}/download?path=${encodeURIComponent(filePath)}&token=${httpInfo.token}`
          setFileReceivedNotif(`⏬ Descargando vía HTTP: ${node.name}...`)
          setDownloadProgress({ fileName: node.name, percent: 0 })

          const response = await fetch(url)
          if (response.ok) {
            const contentLength = Number(response.headers.get('Content-Length') || 0)
            const reader = response.body!.getReader()
            const chunks: Uint8Array[] = []
            let received = 0

            while (true) {
              const { done, value } = await reader.read()
              if (done) break
              chunks.push(value)
              received += value.length
              if (contentLength > 0) {
                setDownloadProgress({ fileName: node.name, percent: Math.round((received / contentLength) * 100) })
              }
            }

            if (typeof window !== 'undefined' && (window as any).makiElectron?.system?.saveDownloadedFile) {
              const fullBytes = new Uint8Array(received)
              let offset = 0
              for (const c of chunks) {
                fullBytes.set(c, offset)
                offset += c.length
              }
              const res = await (window as any).makiElectron.system.saveDownloadedFile({
                fileName: node.name,
                buffer: fullBytes
              })
              if (res && res.ok) {
                setDownloadProgress(null)
                setFileReceivedNotif(`✅ Guardado en Descargas: ${node.name}`)
                setTimeout(() => setFileReceivedNotif(null), 4000)
                return
              }
            }

            const blob = new Blob(chunks as BlobPart[], { type: 'application/octet-stream' })
            const blobUrl = URL.createObjectURL(blob)
            const a = document.createElement('a')
            a.href = blobUrl; a.download = node.name
            document.body.appendChild(a); a.click()
            document.body.removeChild(a)
            URL.revokeObjectURL(blobUrl)
            setDownloadProgress(null)
            setFileReceivedNotif(`✅ Descarga completa: ${node.name}`)
            setTimeout(() => setFileReceivedNotif(null), 4000)
            return
          }
        } catch (err) {
          console.warn('[HTTP] Falló descarga HTTP, usando siguiente canal:', err)
        }
      }

      // ── PRIORIDAD 3: WebSocket LAN (misma red local) ─────────────────────────
      if (wsClient && isConnected && currentUser) {
        const transferId = 't' + Date.now()
        wsClient.send(JSON.stringify({ type: 'fs_download_file', fileName: node.name, subdir, transferId }))
        setFileReceivedNotif(`⏬ Descargando vía LAN: ${node.name}...`)
        return
      }

      // ── PRIORIDAD 4: Puente Digital MQTT (Internet / Distancia / Nube) ───────
      if (isBridgeConnected) {
        const transferId = 't' + Date.now()
        setFileReceivedNotif(`⏬ Descargando vía Puente Digital: ${node.name}...`)
        setDownloadProgress({ fileName: node.name, percent: 0 })
        sendBridgeMessage({ type: 'fs_download_file', fileName: node.name, subdir, transferId })
        return
      }

      setDownloadProgress(null)
      alert('No estás conectado al servidor del jefe. Verifica que el Puente Digital esté en verde.')
      return
    }

    // Jefe: descarga local desde su propia carpeta (el servidor Node.js la tiene)
    if (node.handle) {
      // Tiene handle (sesión de navegador en dev)
      try {
        const file = await (node.handle as FileSystemFileHandle).getFile()
        const url = URL.createObjectURL(file)
        const a = document.createElement('a')
        a.href = url; a.download = file.name; a.click()
        URL.revokeObjectURL(url)
      } catch (e) { console.error('Error al descargar:', e) }
    } else {
      // Electron: el archivo vive en el disco, abrimos una solicitud al servidor local
      alert(`El archivo "${node.name}" está en tu carpeta compartida. Ábrelo directamente desde la carpeta de tu PC.`)
    }
  }


  // Prioridad: búsqueda global (índice completo) > búsqueda local > carpeta actual
  const nodesToFilter = isGlobalSearch && globalSearchResults
    ? globalSearchResults
    : (searchResults ?? currentNodes)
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
        <div style={{ width: 96, height: 96, borderRadius: '50%', background: 'rgba(0,170,255,0.05)', border: '1px dashed rgba(0,170,255,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Server size={42} style={{ color: '#00aaff' }} />
        </div>
        <div style={{ textAlign: 'center', maxWidth: 500 }}>
          <h2 style={{ color: '#e0e0e0', fontWeight: 800, fontSize: 22, marginBottom: 12, letterSpacing: '-0.02em' }}>{i.redPrivada}</h2>
          <p style={{ color: '#9ca3af', fontSize: 14, lineHeight: 1.6, marginBottom: 16 }}>
            {i.gestorDesc}
          </p>
        </div>
        
        {isHost ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 24 }}>
            <button onClick={connectFolder} style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'linear-gradient(90deg, #00aaff, #0055ff)', border: 'none', color: '#000', fontWeight: 800, fontSize: 14, padding: '14px 32px', borderRadius: 12, cursor: 'pointer', boxShadow: '0 8px 24px rgba(0,170,255,0.25)' }}>
              <HardDrive size={18} /> {i.vincularDisco}
            </button>
            {secureP2PInfo && secureP2PInfo.running && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: 8, padding: '8px 14px', color: '#22c55e', fontSize: 12, fontWeight: 700 }}>
                <Wifi size={14} /> Túnel Compartido Activo
              </div>
            )}
          </div>
        ) : (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#9ca3af', textAlign: 'center' }}>
            <FolderOpen size={48} style={{ opacity: 0.2, marginBottom: 16 }} />
            <p style={{ margin: '0 0 8px', fontSize: 14, color: '#e0e0e0', fontWeight: 600 }}>
              {loading ? 'Explorando archivos compartidos por el Jefe...' : (isBridgeConnected ? 'Conectado al Jefe vía Puente Digital' : 'Esperando conexión con el Despacho...')}
            </p>
            {webrtcActive && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 800, color: '#00e5ff', background: 'rgba(0,229,255,0.08)', border: '1px solid rgba(0,229,255,0.35)', borderRadius: 8, padding: '3px 10px', marginBottom: 6 }}>
                ⚡ WebRTC P2P Activo — Transferencia Directa
              </span>
            )}
            <p style={{ fontSize: 12, opacity: 0.7, margin: 0 }}>
              {isBridgeConnected ? 'Puedes sincronizar la lista de archivos en cualquier momento.' : 'Asegúrate de que el Jefe tenga el despacho activo y una carpeta vinculada.'}
            </p>
            {isBridgeConnected && !loading && (
              <button
                onClick={() => {
                  setLoading(true)
                  sendBridgeMessage({ type: 'fs_list_dir', subdir: '', page: 0 })
                }}
                style={{
                  marginTop: 16, padding: '10px 22px', background: 'linear-gradient(90deg, #00e5ff, #8a2be2)',
                  border: 'none', borderRadius: 10, color: '#000',
                  cursor: 'pointer', fontSize: 13, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8
                }}
              >
                <RefreshCw size={15} /> Explorar Archivos del Jefe
              </button>
            )}
          </div>
        )}
      </div>
    )
  }

  // ─── VISTA PRINCIPAL DEL EXPLORADOR P2P ───
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, height: '100%', position: 'relative' }}>
      
      {/* Toast: Archivo recibido / enviado — solo si NO hay descarga grande activa */}
      {fileReceivedNotif && !downloadProgress && (
        <motion.div
          initial={{ y: -50, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -50, opacity: 0 }}
          style={{ position: 'fixed', top: 60, right: 24, zIndex: 9999, background: 'linear-gradient(135deg, #0a2a1a, #0f3d24)', border: '1px solid rgba(34,197,94,0.4)', borderRadius: 12, padding: '14px 20px', display: 'flex', alignItems: 'center', gap: 12, boxShadow: '0 8px 32px rgba(34,197,94,0.2)', maxWidth: 360 }}
        >
          <div style={{ width: 36, height: 36, borderRadius: 10, background: 'rgba(34,197,94,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Download size={18} color="#22c55e" />
          </div>
          <div>
            <div style={{ color: '#22c55e', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>Notificación</div>
            <div style={{ color: '#e0e0e0', fontSize: 13 }}>{fileReceivedNotif}</div>
          </div>
        </motion.div>
      )}

      {/* Toast: Progreso de descarga de archivo grande */}
      {downloadProgress && (
        <motion.div
          initial={{ y: -50, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
          style={{ position: 'fixed', top: fileReceivedNotif ? 130 : 60, right: 24, zIndex: 9999, background: 'linear-gradient(135deg, #0a1a2e, #0d2744)', border: '1px solid rgba(0,170,255,0.4)', borderRadius: 12, padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: 8, boxShadow: '0 8px 32px rgba(0,170,255,0.2)', minWidth: 300, maxWidth: 360 }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(0,170,255,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <ArrowDown size={16} color="#00aaff" />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ color: '#00aaff', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Descargando...</div>
              <div style={{ color: '#e0e0e0', fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{downloadProgress.fileName}</div>
            </div>
            <div style={{ color: '#00aaff', fontWeight: 800, fontSize: 16, flexShrink: 0 }}>{downloadProgress.percent}%</div>
            <button
              onClick={cancelDownload}
              title="Cancelar o cerrar"
              style={{ background: 'rgba(255,255,255,0.08)', border: 'none', borderRadius: 6, width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9ca3af', cursor: 'pointer', flexShrink: 0, marginLeft: 4 }}
            >
              <X size={14} />
            </button>
          </div>
          <div style={{ background: 'rgba(255,255,255,0.08)', borderRadius: 99, height: 6, overflow: 'hidden' }}>
            <motion.div
              animate={{ width: `${downloadProgress.percent}%` }}
              style={{ height: '100%', background: 'linear-gradient(90deg, #00aaff, #0055ff)', borderRadius: 99, boxShadow: '0 0 8px rgba(0,170,255,0.5)' }}
            />
          </div>
        </motion.div>
      )}

      {/* 1. Header con Empresa y Estado de Red */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(26,29,45,0.9)', padding: '16px 24px', borderRadius: 14, border: '1px solid rgba(0,170,255,0.15)' }}>
        {/* Izquierda: selector de empresa activa */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 40, height: 40, borderRadius: 10, background: 'rgba(0,170,255,0.1)', color: '#00aaff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Building2 size={20} />
          </div>
          <div>
            <div style={{ fontSize: 11, color: '#9ca3af', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 2 }}>{i.contextoActual}</div>
            <select value={activeEmpresaId || ''} onChange={e=>setActiveEmpresaId(e.target.value ? Number(e.target.value) : null)} style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: 18, fontWeight: 800, outline: 'none', cursor: 'pointer', appearance: 'none' }}>
              <option value="" style={{ background: '#1a1d2d' }}>Seleccionar empresa</option>
              {empresas.map(e => <option key={e.id} value={e.id} style={{ background: '#1a1d2d' }}>{e.nombre}</option>)}
            </select>
          </div>
        </div>

        {/* Centro: Estado de red / Info de Conexión */}
        {isHost ? (
          <div style={{ display: 'flex', alignItems: 'center' }}>
            {secureP2PInfo?.running && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: 8, padding: '8px 14px', color: '#22c55e', fontSize: 12, fontWeight: 700 }}>
                <Wifi size={14} /> Túnel Compartido Activo
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(15,17,26,0.6)', border: `1px solid ${isBossOnline ? 'rgba(34,197,94,0.3)' : 'rgba(255,255,255,0.05)'}`, padding: '10px 16px', borderRadius: 12 }}>
            <div style={{ width: 8, height: 8, borderRadius: 4, background: isBossOnline ? '#22c55e' : '#ff003c', boxShadow: `0 0 10px ${isBossOnline ? '#22c55e' : '#ff003c'}`, flexShrink: 0 }} />
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ fontSize: 10, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{i.computadoraOrigen}</div>
              <div style={{ fontSize: 13, fontWeight: 700, color: isBossOnline ? '#22c55e' : '#ff003c' }}>
                {isBossOnline ? i.encendida : i.apagada}
              </div>
            </div>
          </div>
        )}

        {/* Derecha: Botones de acción */}
        <div style={{ position: 'relative', display: 'flex', gap: 10, alignItems: 'center' }}>
          {/* Botón Subir Archivo (solo empleado) */}
          {!isHost && (
            <>
              <input 
                type="file" 
                id="file-upload" 
                style={{ display: 'none' }} 
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  if (!currentUser) return

                  // Calcular subdirectorio actual
                  const subdir = pathHandles.length > 1
                    ? pathHandles.slice(1).map(p => p.name).join('/')
                    : ''

                  if (wsClient && isConnected && wsClient.readyState === WebSocket.OPEN) {
                    setFileReceivedNotif(`⏫ Enviando vía LAN: ${file.name}...`)
                    try {
                      const base64 = await new Promise<string>((resolve, reject) => {
                        const reader = new FileReader()
                        reader.onload = () => {
                          const res = reader.result as string
                          resolve(res.includes(',') ? res.split(',')[1] : res)
                        }
                        reader.onerror = reject
                        reader.readAsDataURL(file)
                      })
                      wsClient.send(JSON.stringify({
                        type: 'fs_upload_file',
                        fileName: file.name,
                        fileData: base64,
                        authorName: currentUser.nombre,
                        subdir
                      }))
                    } catch (err) {
                      setFileReceivedNotif(`❌ Error al enviar: ${file.name}`)
                      setTimeout(() => setFileReceivedNotif(null), 4000)
                    }
                  } else if (isBridgeConnected) {
                    setFileReceivedNotif(`⚡ Subiendo archivo: ${file.name}...`)
                    setDownloadProgress({ fileName: file.name, percent: 0 })
                    let uploadedP2P = false
                    try {
                      const sendSignalFn = (signal: any) => sendBridgeMessage({ type: 'webrtc_signal', signal })
                      const res = await uploadFileWebRTC(
                        myClientId,
                        sendSignalFn,
                        file,
                        subdir,
                        (pct) => setDownloadProgress({ fileName: file.name, percent: pct })
                      )
                      if (res.ok) {
                        uploadedP2P = true
                        setWebrtcActive(true)
                        setDownloadProgress(null)
                        setFileReceivedNotif(`✅ Archivo enviado al Jefe: ${res.fileName}`)
                        setTimeout(() => setFileReceivedNotif(null), 4000)
                      }
                    } catch (err) {
                      console.warn('[WebRTC] Subida P2P falló, usando Puente Digital como respaldo:', err)
                      setWebrtcActive(false)
                    }

                    if (!uploadedP2P) {
                      try {
                        const authorName = currentUser?.nombre || currentUser?.email || 'Empleado'
                        // Caso 1: Archivo pequeño (≤ 45 KB) → enviar en un solo paquete
                        if (file.size <= 45000) {
                          setFileReceivedNotif(`📤 Subiendo vía Puente Digital: ${file.name}...`)
                          setDownloadProgress({ fileName: file.name, percent: 30 })
                          const base64 = await new Promise<string>((resolve, reject) => {
                            const reader = new FileReader()
                            reader.onload = () => {
                              const res = reader.result as string
                              resolve(res.includes(',') ? res.split(',')[1] : res)
                            }
                            reader.onerror = reject
                            reader.readAsDataURL(file)
                          })
                          setDownloadProgress({ fileName: file.name, percent: 80 })
                          sendBridgeMessage({
                            type: 'fs_upload_file',
                            fileName: file.name,
                            fileData: base64,
                            subdir,
                            authorName
                          })
                          setDownloadProgress(null)
                          setFileReceivedNotif(`✅ Archivo enviado al Jefe: ${file.name}`)
                          setTimeout(() => setFileReceivedNotif(null), 4000)
                        } else {
                          // Caso 2: Archivo grande (> 45 KB) → subir en fragmentos de 32 KB para no saturar broker MQTT
                          const UPLOAD_CHUNK_SIZE = 32768
                          const totalChunks = Math.ceil(file.size / UPLOAD_CHUNK_SIZE)
                          const transferId = 'u' + Date.now() + Math.random().toString(36).slice(2, 6)

                          setFileReceivedNotif(`📤 Subiendo vía Puente (${totalChunks} partes): ${file.name}...`)
                          setDownloadProgress({ fileName: file.name, percent: 0 })

                          sendBridgeMessage({
                            type: 'fs_upload_start',
                            transferId,
                            fileName: file.name,
                            fileSize: file.size,
                            totalChunks,
                            subdir,
                            authorName
                          })

                          for (let i = 0; i < totalChunks; i++) {
                            const start = i * UPLOAD_CHUNK_SIZE
                            const end = Math.min(start + UPLOAD_CHUNK_SIZE, file.size)
                            const sliceBlob = file.slice(start, end)
                            const chunkBase64 = await new Promise<string>((resolve, reject) => {
                              const reader = new FileReader()
                              reader.onload = () => {
                                const res = reader.result as string
                                resolve(res.includes(',') ? res.split(',')[1] : res)
                              }
                              reader.onerror = reject
                              reader.readAsDataURL(sliceBlob)
                            })

                            sendBridgeMessage({
                              type: 'fs_upload_chunk',
                              transferId,
                              chunkIndex: i,
                              totalChunks,
                              data: chunkBase64
                            })

                            const pct = Math.min(99, Math.round(((i + 1) / totalChunks) * 100))
                            setDownloadProgress({ fileName: file.name, percent: pct })

                            // Pausa breve cada 4 fragmentos para respetar rate-limits del broker
                            if (i % 4 === 3) {
                              await new Promise(r => setTimeout(r, 30))
                            }
                          }

                          await new Promise(r => setTimeout(r, 60))
                          sendBridgeMessage({
                            type: 'fs_upload_complete',
                            transferId,
                            fileName: file.name,
                            subdir,
                            authorName
                          })
                          setDownloadProgress(null)
                          setFileReceivedNotif(`✅ Archivo enviado al Jefe: ${file.name}`)
                          setTimeout(() => setFileReceivedNotif(null), 4000)
                        }
                      } catch (bridgeErr) {
                        setDownloadProgress(null)
                        setFileReceivedNotif(`❌ Error al enviar vía Puente: ${file.name}`)
                        setTimeout(() => setFileReceivedNotif(null), 4000)
                      }
                    }
                  } else {
                    setFileReceivedNotif('❌ No estás conectado al servidor del jefe. Verifica que el Puente Digital esté en verde.')
                    setTimeout(() => setFileReceivedNotif(null), 4000)
                  }
                  e.target.value = ''
                }}
              />
              <button onClick={() => document.getElementById('file-upload')?.click()} style={{ background: 'linear-gradient(90deg, #00aaff, #0055ff)', border: 'none', color: '#000', fontSize: 12, fontWeight: 700, padding: '8px 12px', borderRadius: 8, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, transition: 'opacity 0.2s' }}>
                <UploadCloud size={14} /> Subir Archivo al Jefe
              </button>
            </>
          )}

          {/* Indicador Servidor Activo (solo Jefe) */}
          {isHost && secureP2PInfo && secureP2PInfo.running && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: 8, padding: '8px 14px', color: '#22c55e', fontSize: 12, fontWeight: 700 }}>
              <Wifi size={14} /> Túnel Compartido Activo
            </div>
          )}

          {/* Sincronización con App Móvil */}
          {currentUser?.codigoDespacho && (
            <button
              onClick={() => syncToMobile()}
              disabled={mobileSyncStatus === 'syncing'}
              title="Sincroniza los archivos visibles de esta carpeta para que se consulten en tiempo real en la app del celular"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                background: mobileSyncStatus === 'synced' ? 'rgba(34,197,94,0.15)' : 'rgba(0,170,255,0.12)',
                border: `1px solid ${mobileSyncStatus === 'synced' ? 'rgba(34,197,94,0.4)' : 'rgba(0,170,255,0.3)'}`,
                borderRadius: 8,
                padding: '8px 14px',
                color: mobileSyncStatus === 'synced' ? '#22c55e' : '#00aaff',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              <RefreshCw size={14} className={mobileSyncStatus === 'syncing' ? 'spin' : ''} />
              {mobileSyncStatus === 'syncing'
                ? 'Sincronizando al Celular...'
                : mobileSyncStatus === 'synced'
                ? `✅ ${syncedCount} en Celular`
                : '📲 Sincronizar al Celular'}
            </button>
          )}
        </div>
      </div>

      {/* 2. Barra de Herramientas (Navegación y Búsqueda) */}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        
        {/* Botón Atrás + Breadcrumbs */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(0,170,255,0.1)', borderRadius: 10, padding: '6px 14px' }}>
          {pathHandles.length > 1 && (
            <button
              onClick={() => navigateToBreadcrumb(pathHandles.length - 2)}
              title="Carpeta anterior"
              style={{ background: 'rgba(0,170,255,0.1)', border: '1px solid rgba(0,170,255,0.2)', borderRadius: 6, width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#00aaff', cursor: 'pointer', marginRight: 4, flexShrink: 0 }}
            >
              ←
            </button>
          )}
          {pathHandles.map((ph, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button 
                onClick={() => navigateToBreadcrumb(i)} 
                style={{ background: 'none', border: 'none', color: i === pathHandles.length - 1 ? '#00aaff' : '#9ca3af', fontWeight: i === pathHandles.length - 1 ? 700 : 500, fontSize: 13, cursor: 'pointer', padding: 0 }}
              >
                {ph.name}
              </button>
              {i < pathHandles.length - 1 && <ChevronRight size={14} style={{ color: '#4b5563', margin: '0 4px' }} />}
            </div>
          ))}
        </div>

        <div style={{ position: 'relative', width: 280 }}>
          <Search size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: isGlobalSearch ? '#f59e0b' : '#6b7280' }} />
          <input
            type="text"
            placeholder={isHost && indexStats ? '🔍 Buscar en todo el disco...' : i.buscar}
            value={busqueda}
            onChange={e => {
              setBusqueda(e.target.value)
              // Si el Jefe tiene un índice, buscar globalmente
              if (isHost && indexStats && e.target.value.trim().length >= 2) {
                searchGlobal(e.target.value)
              } else {
                setGlobalSearchResults(null)
                setIsGlobalSearch(false)
              }
            }}
            style={{ width: '100%', boxSizing: 'border-box', background: isGlobalSearch ? 'rgba(245,158,11,0.08)' : 'rgba(26,29,45,0.8)', border: `1px solid ${isGlobalSearch ? 'rgba(245,158,11,0.4)' : 'rgba(0,170,255,0.1)'}`, borderRadius: 10, padding: '9px 14px 9px 36px', color: '#e0e0e0', fontSize: 13, outline: 'none' }}
          />
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => setFiltro('todos')} style={{ background: filtro==='todos'?'#00aaff':'rgba(26,29,45,0.8)', color: filtro==='todos'?'#000':'#9ca3af', border: '1px solid rgba(0,170,255,0.1)', padding: '8px 16px', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{i.todos}</button>
          <button onClick={() => setFiltro('factura')} style={{ background: filtro==='factura'?'#22c55e':'rgba(26,29,45,0.8)', color: filtro==='factura'?'#000':'#9ca3af', border: '1px solid rgba(34,197,94,0.1)', padding: '8px 16px', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{i.facturas}</button>
          <button onClick={() => setFiltro('retencion')} style={{ background: filtro==='retencion'?'#0055ff':'rgba(26,29,45,0.8)', color: filtro==='retencion'?'#fff':'#9ca3af', border: '1px solid rgba(0,85,255,0.1)', padding: '8px 16px', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{i.retenciones}</button>
          <button onClick={() => setFiltro('comprobante')} style={{ background: filtro==='comprobante'?'#00aaff':'rgba(26,29,45,0.8)', color: filtro==='comprobante'?'#000':'#9ca3af', border: '1px solid rgba(0,170,255,0.1)', padding: '8px 16px', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{i.comprobantes}</button>

          {/* Botón Escanear Disco (solo Jefe Electron) */}
          {isHost && electronScanner && (
            <button
              onClick={isScanning ? stopScan : startScan}
              title={isScanning ? 'Detener escaneo' : indexStats ? `Índice: ${indexStats.total.toLocaleString()} archivos — Volver a escanear` : 'Escanear disco para búsqueda global'}
              style={{ display: 'flex', alignItems: 'center', gap: 6, background: isScanning ? 'rgba(245,158,11,0.12)' : indexStats ? 'rgba(34,197,94,0.1)' : 'rgba(0,170,255,0.08)', border: `1px solid ${isScanning ? 'rgba(245,158,11,0.4)' : indexStats ? 'rgba(34,197,94,0.3)' : 'rgba(0,170,255,0.25)'}`, borderRadius: 8, padding: '8px 14px', color: isScanning ? '#f59e0b' : indexStats ? '#22c55e' : '#00aaff', cursor: 'pointer', fontSize: 12, fontWeight: 700, transition: 'all 0.2s', flexShrink: 0 }}
            >
              {isScanning ? (
                <><RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> Detener Escaneo</>
              ) : indexStats ? (
                <><HardDrive size={12} /> {indexStats.total.toLocaleString()} archivos indexados</>
              ) : (
                <><HardDrive size={12} /> Escanear Disco</>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Panel de Progreso del Escáner */}
      {isScanning && scanProgress && (
        <div style={{ background: 'rgba(245,158,11,0.06)', border: '1px solid rgba(245,158,11,0.25)', borderRadius: 12, padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(245,158,11,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <HardDrive size={16} color="#f59e0b" style={{ animation: 'pulse 1.5s ease-in-out infinite' }} />
              </div>
              <div>
                <div style={{ color: '#f59e0b', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em' }}>🔬 Escaneando Disco...</div>
                <div style={{ color: '#9ca3af', fontSize: 11, marginTop: 2, maxWidth: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {scanProgress.currentPath || 'Preparando...'}
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 20, alignItems: 'center', flexShrink: 0 }}>
              <div style={{ textAlign: 'center' }}>
                <div style={{ color: '#fff', fontSize: 18, fontWeight: 800 }}>{scanProgress.files.toLocaleString()}</div>
                <div style={{ color: '#9ca3af', fontSize: 10 }}>Archivos</div>
              </div>
              <div style={{ textAlign: 'center' }}>
                <div style={{ color: '#00aaff', fontSize: 18, fontWeight: 800 }}>
                  {scanProgress.bytes >= 1073741824
                    ? `${(scanProgress.bytes / 1073741824).toFixed(2)} GB`
                    : scanProgress.bytes >= 1048576
                    ? `${(scanProgress.bytes / 1048576).toFixed(0)} MB`
                    : `${(scanProgress.bytes / 1024).toFixed(0)} KB`}
                </div>
                <div style={{ color: '#9ca3af', fontSize: 10 }}>Procesados</div>
              </div>
            </div>
          </div>
          {/* Barra animada indeterminada */}
          <div style={{ background: 'rgba(255,255,255,0.06)', borderRadius: 99, height: 5, overflow: 'hidden' }}>
            <div style={{ height: '100%', width: '40%', background: 'linear-gradient(90deg, #f59e0b, #ff8c00)', borderRadius: 99, animation: 'scanbar 1.5s ease-in-out infinite' }} />
          </div>
        </div>
      )}

      {/* Resultados de Búsqueda Global */}
      {isGlobalSearch && (
        <div style={{ background: 'rgba(245,158,11,0.04)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: 8, padding: '8px 16px', display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 11, color: '#f59e0b', fontWeight: 700 }}>🌐 BÚSQUEDA GLOBAL</span>
          <span style={{ fontSize: 11, color: '#9ca3af' }}>
            {globalSearchResults ? `${globalSearchResults.length} resultados en todo el disco` : 'Buscando...'}
          </span>
          <button onClick={() => { setBusqueda(''); setGlobalSearchResults(null); setIsGlobalSearch(false) }} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: '#9ca3af', cursor: 'pointer', fontSize: 11 }}>✕ Cerrar</button>
        </div>
      )}

      {/* 3. Tabla de Explorador */}
<div 
        onDragOver={e => { e.preventDefault(); setIsDragging(true) }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        style={{ flex: 1, background: isDragging ? 'rgba(0,170,255,0.1)' : 'rgba(26,29,45,0.9)', border: isDragging ? '2px dashed #00aaff' : '1px solid rgba(0,170,255,0.15)', borderRadius: 14, overflow: 'hidden', display: 'flex', flexDirection: 'column', transition: 'all 0.2s' }}>
        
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
              <UploadCloud size={48} color="#00aaff" style={{ marginBottom: 16 }} />
              <div style={{ color: '#00aaff', fontSize: 18, fontWeight: 700 }}>{i.sueltaArchivos}</div>
            </div>
          )}
          {loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 16 }}>
              <RefreshCw size={24} style={{ color: '#00aaff', animation: 'spin 1s linear infinite' }} />
              <div style={{ fontSize: 13, color: '#00aaff', fontWeight: 600 }}>
                {totalItems > 0 ? `Cargando... ${totalItems.toLocaleString()} elementos encontrados` : 'Explorando directorio...'}
              </div>
            </div>
          ) : filteredNodes.length === 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#6b7280' }}>
              <Search size={40} style={{ opacity: 0.2, marginBottom: 16 }} />
              <div style={{ fontSize: 14 }}>{i.carpetaVacia}</div>
            </div>
          ) : (
            filteredNodes.map((f, idx) => {
              const isGhost = !f.offlineSync
              const isConnectedToHost = isBridgeConnected || isBossOnline || (wsClient && wsClient.readyState === WebSocket.OPEN) || !!(window as any).globalP2PConn
              const canDownload = isHost ? true : (isConnectedToHost || f.offlineSync)
              const ext = f.extension?.toLowerCase() || ''
              const isPreviewable = ['pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'txt', 'csv', 'json', 'xml'].includes(ext)
              
              return (
                <div key={idx} 
                  onClick={() => {
                    if (renamingFile) return
                    if (f.kind === 'directory') {
                      if ((f as any).noAccess) {
                        alert(`Sin permisos para acceder a "${f.name}". Esta carpeta está protegida por el sistema.`)
                        return
                      }
                      enterFolder(f)
                    }
                  }}
                  onDoubleClick={() => {
                    if (renamingFile) return
                    if (f.kind === 'directory') {
                      if ((f as any).noAccess) {
                        alert(`Sin permisos para acceder a "${f.name}". Esta carpeta está protegida por el sistema.`)
                        return
                      }
                      enterFolder(f)
                    } else if (isHost) {
                      if (isPreviewable) {
                        setPreviewTarget(f)
                      } else if (electronFolder?.openFile) {
                        const subPath = pathHandles.length > 1 ? pathHandles.slice(1).map(p => p.name).join('/') : ''
                        electronFolder.openFile(subPath, f.name)
                      } else {
                        handleDownload(f)
                      }
                    } else {
                      // Empleado: doble click descarga directamente el archivo a su equipo
                      handleDownload(f)
                    }
                  }}
                  style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 140px 180px', gap: 16, padding: '12px 24px', borderBottom: '1px solid rgba(255,255,255,0.03)', alignItems: 'center', transition: 'background 0.15s', cursor: 'pointer', opacity: 1, userSelect: 'none' }}
                  onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,170,255,0.05)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                  
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, overflow: 'hidden' }}>
                    {f.kind === 'directory' ? (
                      <span title={(f as any).noAccess ? 'Sin permisos de acceso' : undefined} style={{ display: 'inline-flex', alignItems: 'center' }}>
                        <Folder size={20} 
                          fill={(f as any).noAccess ? '#4b5563' : '#f59e0b'} 
                          color={(f as any).noAccess ? '#4b5563' : '#f59e0b'} 
                          style={{ flexShrink: 0, opacity: (f as any).noAccess ? 0.5 : 1 }} 
                        />
                      </span>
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
                        style={{ flex: 1, background: '#1a1d2d', border: '1px solid #00aaff', color: '#fff', padding: '4px 8px', borderRadius: 6, outline: 'none', fontSize: 13 }}
                      />
                    ) : (
                      <span style={{ fontSize: 13, color: f.kind === 'directory' ? '#00aaff' : '#fff', fontWeight: f.kind === 'directory' ? 700 : 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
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
                    {f.kind === 'directory' && (
                      <button 
                        onClick={(e) => { 
                          e.stopPropagation()
                          if ((f as any).noAccess) {
                            alert(`Sin permisos para acceder a "${f.name}". Esta carpeta está protegida por el sistema.`)
                            return
                          }
                          enterFolder(f) 
                        }} 
                        title="Abrir carpeta" 
                        style={{ padding: '4px 10px', borderRadius: 8, border: '1px solid rgba(0,170,255,0.3)', background: 'rgba(0,170,255,0.1)', color: '#00aaff', display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                        <FolderOpen size={14} /> Abrir
                      </button>
                    )}
                    {f.kind === 'file' && (
                      <>
                        <button onClick={(e) => { e.stopPropagation(); setChatTarget(f) }} title={i.chatDoc} style={{ width: 32, height: 32, borderRadius: 8, border: '1px solid rgba(0,170,255,0.2)', background: 'rgba(0,170,255,0.05)', color: '#00aaff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                          <MessageSquare size={14} />
                        </button>
                        {isPreviewable && isHost && (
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

        {/* Barra de Paginación — aparece solo cuando hay más de una página */}
        {!loading && totalPages > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 24px', borderTop: '1px solid rgba(0,170,255,0.12)', background: 'rgba(10,12,20,0.6)', borderRadius: '0 0 14px 14px', flexShrink: 0 }}>
            <div style={{ fontSize: 12, color: '#9ca3af' }}>
              Mostrando página <strong style={{ color: '#fff' }}>{currentPage + 1}</strong> de <strong style={{ color: '#fff' }}>{totalPages}</strong>
              {' '}— <strong style={{ color: '#00aaff' }}>{totalItems.toLocaleString()}</strong> elementos en total
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={async () => {
                  if (currentPage <= 0) return
                  const newPage = currentPage - 1
                  setLoading(true)
                  const subPath = pathHandles.length > 1 ? pathHandles.slice(1).map(p => p.name).join('/') : ''
                  
                  if (isHost && electronFolder) {
                    const result = subPath
                      ? await electronFolder.getSubdir(subPath, newPage)
                      : await electronFolder.getActive(newPage)
                    if (result) {
                      setCurrentNodes(result.nodes || [])
                      setCurrentPage(result.page ?? newPage)
                      setTotalPages(result.pages ?? 1)
                      setTotalItems(result.total ?? 0)
                    }
                    setLoading(false)
                  } else if (!isHost) {
                    if (wsClient && wsClient.readyState === WebSocket.OPEN) {
                      wsClient.send(JSON.stringify({ type: 'fs_list_dir', subdir: subPath, page: newPage }))
                    } else if (isBridgeConnected) {
                      sendBridgeMessage({ type: 'fs_list_dir', subdir: subPath, page: newPage })
                    } else if ((window as any).globalP2PConn) {
                      (window as any).globalP2PConn.send({ type: 'file_list_request', subdir: subPath, page: newPage })
                    } else {
                      setLoading(false)
                    }
                  }
                }}
                disabled={currentPage <= 0}
                style={{ padding: '6px 14px', borderRadius: 8, border: '1px solid rgba(0,170,255,0.3)', background: currentPage <= 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,170,255,0.1)', color: currentPage <= 0 ? '#4b5563' : '#00aaff', cursor: currentPage <= 0 ? 'not-allowed' : 'pointer', fontSize: 12, fontWeight: 700 }}
              >
                ← Anterior
              </button>
              <button
                onClick={async () => {
                  if (currentPage >= totalPages - 1) return
                  const newPage = currentPage + 1
                  setLoading(true)
                  const subPath = pathHandles.length > 1 ? pathHandles.slice(1).map(p => p.name).join('/') : ''
                  
                  if (isHost && electronFolder) {
                    const result = subPath
                      ? await electronFolder.getSubdir(subPath, newPage)
                      : await electronFolder.getActive(newPage)
                    if (result) {
                      setCurrentNodes(result.nodes || [])
                      setCurrentPage(result.page ?? newPage)
                      setTotalPages(result.pages ?? 1)
                      setTotalItems(result.total ?? 0)
                    }
                    setLoading(false)
                  } else if (!isHost) {
                    if (wsClient && wsClient.readyState === WebSocket.OPEN) {
                      wsClient.send(JSON.stringify({ type: 'fs_list_dir', subdir: subPath, page: newPage }))
                    } else if (isBridgeConnected) {
                      sendBridgeMessage({ type: 'fs_list_dir', subdir: subPath, page: newPage })
                    } else if ((window as any).globalP2PConn) {
                      (window as any).globalP2PConn.send({ type: 'file_list_request', subdir: subPath, page: newPage })
                    } else {
                      setLoading(false)
                    }
                  }
                }}
                disabled={currentPage >= totalPages - 1}
                style={{ padding: '6px 14px', borderRadius: 8, border: '1px solid rgba(0,170,255,0.3)', background: currentPage >= totalPages - 1 ? 'rgba(255,255,255,0.03)' : 'rgba(0,170,255,0.1)', color: currentPage >= totalPages - 1 ? '#4b5563' : '#00aaff', cursor: currentPage >= totalPages - 1 ? 'not-allowed' : 'pointer', fontSize: 12, fontWeight: 700 }}
              >
                Siguiente →
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      <AnimatePresence>
        {chatTarget && <ChatModal file={chatTarget} onClose={() => setChatTarget(null)} />}
        {previewTarget && (
          <PreviewModal 
            file={previewTarget} 
            subPath={pathHandles.length > 1 ? pathHandles.slice(1).map(p => p.name).join('/') : ''} 
            onClose={() => setPreviewTarget(null)} 
          />
        )}
      </AnimatePresence>
    </div>
  )
}
