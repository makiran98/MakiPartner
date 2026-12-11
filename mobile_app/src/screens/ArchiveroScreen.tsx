import React, { useState, useEffect, useRef } from 'react';
import {
  Folder, FolderOpen, FileText, Search, Download, MessageSquare,
  UploadCloud, Eye, X, CheckCircle2, ChevronRight, FileSpreadsheet,
  FileCode, ArrowLeft, Filter, Plus, Loader2, HardDrive
} from 'lucide-react';
import { EmpresaMobile, UserProfile } from '../types';
import {
  ArchivoDigital,
  CARPETAS_INFO,
  formatFileSize,
  getArchivosPorEmpresa,
  subirArchivoDesdeMovil,
  sincronizarPendientesArchivero
} from '../services/archiveroService';

interface ArchiveroScreenProps {
  user: UserProfile;
  empresas: EmpresaMobile[];
  initialEmpresaId?: string;
  onBack?: () => void;
}

export const ArchiveroScreen: React.FC<ArchiveroScreenProps> = ({
  user,
  empresas,
  initialEmpresaId,
  onBack
}) => {
  const [selectedEmpresaId, setSelectedEmpresaId] = useState<string>(
    initialEmpresaId || empresas[0]?.id || ''
  );
  const [selectedCarpeta, setSelectedCarpeta] = useState<string>('todos');
  const [extensionFilter, setExtensionFilter] = useState<'todos' | 'pdf' | 'xml' | 'xlsx'>('todos');
  const [searchQuery, setSearchQuery] = useState('');

  const [archivos, setArchivos] = useState<ArchivoDigital[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [syncNotice, setSyncNotice] = useState('');
  const [previewArchivo, setPreviewArchivo] = useState<ArchivoDigital | null>(null);

  // Subir archivo
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadCarpeta, setUploadCarpeta] = useState<ArchivoDigital['carpeta']>('facturas');
  const [uploading, setUploading] = useState(false);
  const uploadFileInputRef = useRef<HTMLInputElement>(null);

  const selectedEmpresa = empresas.find(e => e.id === selectedEmpresaId) || empresas[0];

  // Cargar archivos de la empresa seleccionada
  useEffect(() => {
    let active = true;
    if (!selectedEmpresa) {
      setArchivos([]);
      setLoading(false);
      return () => { active = false; };
    }
    setLoading(true);
    setLoadError('');
    setSyncNotice(typeof navigator !== 'undefined' && !navigator.onLine
      ? 'Sin conexión: se muestran los documentos disponibles en la caché local y los pendientes de envío.'
      : '');
    getArchivosPorEmpresa(user.despachoCode, selectedEmpresa.id, selectedEmpresa.razonSocial)
      .then(docs => {
        if (active) setArchivos(docs);
      })
      .catch(error => {
        if (!active) return;
        setArchivos([]);
        setLoadError(error instanceof Error ? error.message : 'No se pudo consultar el catálogo documental.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [selectedEmpresaId, user.despachoCode, selectedEmpresa?.id]);

  // Al recuperar conexión, sincroniza la cola local y refresca el catálogo.
  useEffect(() => {
    let active = true;
    const handleOnline = async () => {
      try {
        const sincronizados = await sincronizarPendientesArchivero(user.despachoCode);
        if (!active || !selectedEmpresa) return;
        setSyncNotice(sincronizados > 0
          ? `${sincronizados} archivo(s) sincronizado(s) correctamente.`
          : 'Conexión recuperada. No hay archivos pendientes de sincronización.');
        const docs = await getArchivosPorEmpresa(user.despachoCode, selectedEmpresa.id, selectedEmpresa.razonSocial);
        if (active) setArchivos(docs);
      } catch (error) {
        if (active) setSyncNotice(error instanceof Error
          ? `Sincronización pendiente: ${error.message}`
          : 'No se pudo completar la sincronización; los archivos siguen en la cola local.');
      }
    };
    window.addEventListener('online', handleOnline);
    if (typeof navigator !== 'undefined' && navigator.onLine) void handleOnline();
    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
    };
  }, [user.despachoCode, selectedEmpresa?.id]);

  // Filtrado
  const filteredArchivos = archivos.filter(arch => {
    const matchCarpeta = selectedCarpeta === 'todos' || arch.carpeta === selectedCarpeta;
    const matchExt = extensionFilter === 'todos' || arch.extension === extensionFilter;
    const matchSearch = (arch.nombre || '').toLowerCase().includes(searchQuery.toLowerCase());
    return matchCarpeta && matchExt && matchSearch;
  });

  const handleShareWhatsApp = (arch: ArchivoDigital) => {
    const text = encodeURIComponent(
      `Estimado cliente de *${arch.empresaNombre}*, le compartimos el siguiente documento contable desde MakiPartner:\n\n` +
      `📄 *Archivo:* ${arch.nombre}\n` +
      `📁 *Categoría:* ${CARPETAS_INFO[arch.carpeta]?.label || 'Documento'}\n` +
      `⚖️ *Estado:* ${arch.estadoContable || 'Al día'}\n\n` +
      (arch.url ? `🔗 *Descargar:* ${arch.url}\n\n` : '') +
      `_Despacho Contable MakiPartner._`
    );
    window.open(`https://wa.me/?text=${text}`, '_blank');
  };

  const handleDownload = (arch: ArchivoDigital) => {
    if (arch.url) {
      window.open(arch.url, '_blank');
    } else {
      alert('Este documento no tiene una ubicación de descarga disponible. Solicita que se sincronice el contenido antes de descargarlo.');
    }
  };

  const handleFileUpload = async (file: File) => {
    try {
      setUploading(true);
      const nuevo = await subirArchivoDesdeMovil(
        user.despachoCode,
        selectedEmpresa.id,
        selectedEmpresa.razonSocial,
        uploadCarpeta,
        file,
        user.displayName
      );
      setArchivos(prev => [nuevo, ...prev]);
      if (nuevo.origen === 'disco_duro') setSyncNotice('Archivo guardado en este dispositivo. Se sincronizará cuando vuelva la conexión.');
      setShowUploadModal(false);
    } catch (err: any) {
      alert('Error subiendo archivo: ' + err.message);
    } finally {
      setUploading(false);
    }
  };

  const getExtBadge = (ext: ArchivoDigital['extension']) => {
    switch (ext) {
      case 'pdf':
        return { label: 'PDF', bg: 'rgba(239, 68, 68, 0.15)', color: '#f87171', icon: FileText };
      case 'xml':
        return { label: 'XML', bg: 'rgba(0, 229, 255, 0.15)', color: '#00e5ff', icon: FileCode };
      case 'xlsx':
        return { label: 'XLSX', bg: 'rgba(16, 185, 129, 0.15)', color: '#34d399', icon: FileSpreadsheet };
      default:
        return { label: ext.toUpperCase(), bg: 'rgba(255, 255, 255, 0.08)', color: '#94a3b8', icon: FileText };
    }
  };

  return (
    <div className="screen-content">
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {onBack && (
            <button onClick={onBack} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
              <ArrowLeft size={20} />
            </button>
          )}
          <div>
            <h2 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Archivos del Despacho</h2>
            <p style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
              Documentos sincronizados desde el disco duro y la nube
            </p>
          </div>
        </div>

        <button
          onClick={() => setShowUploadModal(true)}
          className="btn-primary"
          style={{ padding: '7px 12px', fontSize: '0.75rem', gap: '5px' }}
        >
          <Plus size={15} />
          <span>Subir</span>
        </button>
      </div>

      {/* Selector de Empresa */}
      <div className="glass-card" style={{ padding: '12px 14px' }}>
        <label className="input-label" style={{ marginBottom: '6px' }}>Cliente / Empresa</label>
        <select
          className="input-field"
          value={selectedEmpresaId}
          onChange={(e) => setSelectedEmpresaId(e.target.value)}
        >
          {empresas.map(emp => (
            <option key={emp.id} value={emp.id}>
              {emp.razonSocial} ({emp.ruc})
            </option>
          ))}
        </select>
      </div>

      {/* Buscador de Archivos */}
      <div style={{ position: 'relative' }}>
        <input
          type="text"
          className="input-field"
          placeholder="Buscar factura, retención, balance..."
          style={{ paddingLeft: '38px', fontSize: '0.84rem' }}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        <Search size={17} color="#64748b" style={{ position: 'absolute', left: '12px', top: '12px' }} />
        {searchQuery && (
          <button
            onClick={() => setSearchQuery('')}
            style={{ position: 'absolute', right: '12px', top: '10px', background: 'none', border: 'none', color: '#64748b' }}
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Carpetas Rápidas */}
      <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '4px' }}>
        <button
          onClick={() => setSelectedCarpeta('todos')}
          style={{
            whiteSpace: 'nowrap',
            padding: '6px 12px',
            borderRadius: '20px',
            fontSize: '0.74rem',
            fontWeight: 700,
            cursor: 'pointer',
            border: selectedCarpeta === 'todos' ? '1px solid #00e5ff' : '1px solid rgba(255,255,255,0.1)',
            background: selectedCarpeta === 'todos' ? 'rgba(0,229,255,0.15)' : 'rgba(255,255,255,0.03)',
            color: selectedCarpeta === 'todos' ? '#00e5ff' : '#94a3b8'
          }}
        >
          📂 Todos ({archivos.length})
        </button>
        {Object.entries(CARPETAS_INFO).map(([key, info]) => {
          const count = archivos.filter(a => a.carpeta === key).length;
          const isSelected = selectedCarpeta === key;
          return (
            <button
              key={key}
              onClick={() => setSelectedCarpeta(key)}
              style={{
                whiteSpace: 'nowrap',
                padding: '6px 12px',
                borderRadius: '20px',
                fontSize: '0.74rem',
                fontWeight: 700,
                cursor: 'pointer',
                border: isSelected ? `1px solid ${info.color}` : '1px solid rgba(255,255,255,0.1)',
                background: isSelected ? `${info.color}25` : 'rgba(255,255,255,0.03)',
                color: isSelected ? info.color : '#94a3b8'
              }}
            >
              {info.icon} {info.label} ({count})
            </button>
          );
        })}
      </div>

      {/* Filtro por Extensión */}
      <div style={{ display: 'flex', gap: '6px' }}>
        {(['todos', 'pdf', 'xml', 'xlsx'] as const).map(ext => (
          <button
            key={ext}
            onClick={() => setExtensionFilter(ext)}
            style={{
              padding: '4px 10px',
              borderRadius: '8px',
              fontSize: '0.68rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              cursor: 'pointer',
              border: extensionFilter === ext ? '1px solid rgba(255,255,255,0.3)' : '1px solid transparent',
              background: extensionFilter === ext ? 'rgba(255,255,255,0.1)' : 'transparent',
              color: extensionFilter === ext ? '#fff' : '#64748b'
            }}
          >
            {ext}
          </button>
        ))}
      </div>

      {/* Estado independiente de sincronización; no oculta el catálogo disponible. */}
      {syncNotice && (
        <div className="glass-card" role="status" aria-live="polite" style={{ padding: '10px 12px', color: '#cbd5e1', fontSize: '0.74rem' }}>
          <HardDrive size={15} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '6px' }} />
          {syncNotice}
        </div>
      )}

      {/* Lista de Archivos */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '30px', color: '#64748b' }}>
            <Loader2 size={24} className="spin" style={{ margin: '0 auto 8px auto' }} />
            <p style={{ fontSize: '0.78rem' }}>Cargando archivos...</p>
          </div>
        ) : loadError ? (
          <div className="glass-card" role="alert" style={{ textAlign: 'center', padding: '28px 16px', color: '#f87171' }}>
            <p style={{ fontWeight: 700, fontSize: '0.88rem' }}>No se pudo cargar el Archivero</p>
            <p style={{ fontSize: '0.74rem', marginTop: '4px' }}>{loadError}</p>
          </div>
        ) : filteredArchivos.length === 0 ? (
          <div className="glass-card" style={{ textAlign: 'center', padding: '32px 16px', color: '#64748b' }}>
            <FolderOpen size={34} style={{ margin: '0 auto 10px auto' }} />
            <p style={{ fontWeight: 700, fontSize: '0.88rem' }}>No hay archivos que coincidan</p>
            <p style={{ fontSize: '0.74rem', marginTop: '4px' }}>
              Puedes subir comprobantes con el botón "+ Subir" o sincronizarlos desde la Desktop.
            </p>
          </div>
        ) : (
          filteredArchivos.map(arch => {
            const badge = getExtBadge(arch.extension);
            const IconComp = badge.icon;
            const carpetaMeta = CARPETAS_INFO[arch.carpeta];

            return (
              <div
                key={arch.id}
                className="glass-card"
                style={{
                  padding: '12px 14px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '10px'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                  <div style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '10px',
                    background: badge.bg,
                    border: `1px solid ${badge.color}35`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}>
                    <IconComp size={20} color={badge.color} />
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <div style={{
                      fontWeight: 700,
                      fontSize: '0.82rem',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      color: '#f1f5f9'
                    }}>
                      {arch.nombre}
                    </div>
                    <div style={{ fontSize: '0.68rem', color: '#94a3b8', display: 'flex', gap: '6px', alignItems: 'center', marginTop: '2px', flexWrap: 'wrap' }}>
                      <span style={{ color: carpetaMeta?.color }}>{carpetaMeta?.label || arch.carpeta}</span>
                      <span>•</span>
                      <span>{formatFileSize(arch.tamanioBytes)}</span>
                      <span>•</span>
                      <span>{arch.fechaCreacion}</span>
                      {arch.origen === 'disco_duro' && (
                        <span style={{
                          fontSize: '0.62rem',
                          background: 'rgba(0, 229, 255, 0.12)',
                          color: '#00e5ff',
                          padding: '1px 5px',
                          borderRadius: '4px',
                          border: '1px solid rgba(0, 229, 255, 0.25)',
                          fontWeight: 700
                        }}>
                          💻 Disco PC
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Botones de Acción */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                  <button
                    onClick={() => setPreviewArchivo(arch)}
                    title="Previsualizar"
                    style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '8px',
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.1)',
                      color: '#94a3b8',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer'
                    }}
                  >
                    <Eye size={15} />
                  </button>

                  <button
                    onClick={() => handleShareWhatsApp(arch)}
                    title="Enviar por WhatsApp"
                    style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '8px',
                      background: 'rgba(37, 211, 102, 0.15)',
                      border: '1px solid rgba(37, 211, 102, 0.3)',
                      color: '#25d366',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer'
                    }}
                  >
                    <MessageSquare size={15} />
                  </button>

                  <button
                    onClick={() => handleDownload(arch)}
                    title="Descargar"
                    style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '8px',
                      background: 'rgba(0, 229, 255, 0.12)',
                      border: '1px solid rgba(0, 229, 255, 0.25)',
                      color: '#00e5ff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer'
                    }}
                  >
                    <Download size={15} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* ── MODAL: PREVISUALIZAR ARCHIVO ── */}
      {previewArchivo && (
        <div className="bottom-sheet-overlay" onClick={() => setPreviewArchivo(null)}>
          <div className="bottom-sheet-content" onClick={e => e.stopPropagation()}>
            <div className="sheet-handle" />

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
              <div>
                <span style={{ fontSize: '0.68rem', color: '#00e5ff', fontWeight: 800, textTransform: 'uppercase' }}>
                  Ficha de Archivo
                </span>
                <h3 style={{ fontSize: '1rem', fontWeight: 800, wordBreak: 'break-all' }}>
                  {previewArchivo.nombre}
                </h3>
              </div>
              <button onClick={() => setPreviewArchivo(null)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            {/* Detalles */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
              <div style={{ background: 'rgba(14,18,30,0.7)', borderRadius: '10px', padding: '10px 12px' }}>
                <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>Empresa</div>
                <div style={{ fontSize: '0.84rem', fontWeight: 600 }}>{previewArchivo.empresaNombre}</div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div style={{ background: 'rgba(14,18,30,0.7)', borderRadius: '10px', padding: '10px 12px' }}>
                  <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>Categoría</div>
                  <div style={{ fontSize: '0.84rem', fontWeight: 600, color: CARPETAS_INFO[previewArchivo.carpeta]?.color }}>
                    {CARPETAS_INFO[previewArchivo.carpeta]?.label}
                  </div>
                </div>

                <div style={{ background: 'rgba(14,18,30,0.7)', borderRadius: '10px', padding: '10px 12px' }}>
                  <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>Tamaño</div>
                  <div style={{ fontSize: '0.84rem', fontWeight: 600 }}>{formatFileSize(previewArchivo.tamanioBytes)}</div>
                </div>
              </div>

              <div style={{ background: 'rgba(14,18,30,0.7)', borderRadius: '10px', padding: '10px 12px' }}>
                <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>Estado Contable</div>
                <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#34d399' }}>
                  ✓ {previewArchivo.estadoContable?.toUpperCase() || 'PROCESADO'}
                </div>
              </div>
            </div>

            {/* Acciones */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <button
                onClick={() => handleShareWhatsApp(previewArchivo)}
                className="btn-whatsapp"
                style={{ justifyContent: 'center', padding: '11px', width: '100%', fontSize: '0.84rem' }}
              >
                <MessageSquare size={17} />
                <span>Compartir con el Cliente por WhatsApp</span>
              </button>

              <button
                onClick={() => handleDownload(previewArchivo)}
                className="btn-primary"
                style={{ padding: '11px', fontSize: '0.84rem' }}
              >
                <Download size={17} />
                <span>Descargar en el Teléfono</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: SUBIR ARCHIVO AL ARCHIVERO ── */}
      {showUploadModal && (
        <div className="bottom-sheet-overlay" onClick={() => !uploading && setShowUploadModal(false)}>
          <div className="bottom-sheet-content" onClick={e => e.stopPropagation()}>
            <div className="sheet-handle" />

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3 style={{ fontSize: '1rem', fontWeight: 800 }}>Subir Archivo al Despacho</h3>
              {!uploading && (
                <button onClick={() => setShowUploadModal(false)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                  <X size={20} />
                </button>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label className="input-label">Carpeta Destino</label>
                <select
                  className="input-field"
                  value={uploadCarpeta}
                  onChange={(e) => setUploadCarpeta(e.target.value as any)}
                  disabled={uploading}
                >
                  <option value="facturas">🧾 Facturas Electrónicas (XML/PDF)</option>
                  <option value="retenciones">📋 Retenciones SRI</option>
                  <option value="extractos">🏦 Extractos Bancarios</option>
                  <option value="balances">📑 Balances y Mayores</option>
                  <option value="conciliaciones">📊 Reportes de Conciliación</option>
                  <option value="otros">📁 Otros Documentos</option>
                </select>
              </div>

              <input
                ref={uploadFileInputRef}
                type="file"
                accept=".pdf,.xml,.xlsx,.xls,.csv,.docx,.jpg,.png"
                style={{ display: 'none' }}
                onChange={(e) => e.target.files?.[0] && handleFileUpload(e.target.files[0])}
              />

              <div
                onClick={() => !uploading && uploadFileInputRef.current?.click()}
                className="glass-card"
                style={{
                  padding: '28px 16px',
                  textAlign: 'center',
                  border: '1px dashed rgba(0, 229, 255, 0.4)',
                  background: 'rgba(0, 229, 255, 0.05)',
                  cursor: uploading ? 'not-allowed' : 'pointer'
                }}
              >
                {uploading ? (
                  <>
                    <Loader2 size={32} color="#00e5ff" className="spin" style={{ margin: '0 auto 8px auto' }} />
                    <p style={{ fontWeight: 700, fontSize: '0.86rem' }}>Guardando y preparando sincronización...</p>
                  </>
                ) : (
                  <>
                    <UploadCloud size={34} color="#00e5ff" style={{ margin: '0 auto 8px auto' }} />
                    <p style={{ fontWeight: 700, fontSize: '0.86rem' }}>Seleccionar Archivo del Teléfono</p>
                    <p style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '2px' }}>
                      PDF, XML, Excel, Word o Imagen
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
