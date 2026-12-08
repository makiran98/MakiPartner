import React, { useState, useEffect, useCallback } from 'react';
import {
  Package, Send, X, Trash2, CheckCircle2, Loader2,
  HardDrive, ImageIcon, AlertCircle, ChevronRight
} from 'lucide-react';
import { LocalScanItem, StorageStats, getPendingScans, getAllScans, getStorageStats, discardScan, clearSentPhotos } from '../services/photoQueue';
import { sendBatchToDesktop, BatchProgress } from '../services/batchSender';
import { UserProfile } from '../types';

interface BatchSendModalProps {
  user: UserProfile;
  isOpen: boolean;
  onClose: () => void;
}

export const BatchSendModal: React.FC<BatchSendModalProps> = ({ user, isOpen, onClose }) => {
  const [pendingScans, setPendingScans] = useState<LocalScanItem[]>([]);
  const [allScans, setAllScans] = useState<LocalScanItem[]>([]);
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isSending, setIsSending] = useState(false);
  const [progress, setProgress] = useState<BatchProgress | null>(null);
  const [activeTab, setActiveTab] = useState<'pendientes' | 'historial'>('pendientes');
  const [clearing, setClearing] = useState(false);

  const loadData = useCallback(async () => {
    const [pending, all, s] = await Promise.all([
      getPendingScans(),
      getAllScans(),
      getStorageStats()
    ]);
    setPendingScans(pending);
    setAllScans(all);
    setStats(s);
    // Seleccionar todas las pendientes por defecto
    setSelectedIds(new Set(pending.map(p => p.scanId)));
  }, []);

  useEffect(() => {
    if (isOpen) loadData();
  }, [isOpen, loadData]);

  if (!isOpen) return null;

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const selectAll = () => setSelectedIds(new Set(pendingScans.map(p => p.scanId)));
  const deselectAll = () => setSelectedIds(new Set());

  const handleSend = async () => {
    if (selectedIds.size === 0) return;
    try {
      setIsSending(true);
      setProgress({ stage: 'preparando', percent: 0, message: 'Iniciando...' });
      await sendBatchToDesktop(
        user.despachoCode,
        user.displayName,
        setProgress,
        Array.from(selectedIds)
      );
      await loadData();
    } catch (err: any) {
      setProgress({
        stage: 'error',
        percent: 0,
        message: '❌ Error: ' + (err.message || 'Revisa tu conexión e intenta nuevamente.')
      });
    } finally {
      setIsSending(false);
    }
  };

  const handleDiscard = async (scanId: string) => {
    await discardScan(scanId);
    await loadData();
  };

  const handleClearSent = async () => {
    setClearing(true);
    const cleared = await clearSentPhotos();
    await loadData();
    setClearing(false);
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1_048_576) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / 1_048_576).toFixed(1)} MB`;
  };

  const stageColors: Record<string, string> = {
    preparando: '#94a3b8', comprimiendo: '#f59e0b',
    subiendo: '#3b82f6', notificando: '#8a2be2',
    completado: '#10b981', error: '#ef4444'
  };

  return (
    <div className="bottom-sheet-overlay" onClick={!isSending ? onClose : undefined}>
      <div className="bottom-sheet-content" onClick={e => e.stopPropagation()}>
        <div className="sheet-handle" />

        {/* ── Header ── */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(138,43,226,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Package size={18} color="#c084fc" />
            </div>
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: 800 }}>Cola de Envío al Desktop</h3>
              <p style={{ fontSize: '0.7rem', color: '#64748b' }}>Lote de fotos • Sin consumo individual</p>
            </div>
          </div>
          {!isSending && (
            <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
              <X size={20} />
            </button>
          )}
        </div>

        {/* ── Stats de Almacenamiento ── */}
        {stats && (
          <div style={{
            display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginBottom: '16px'
          }}>
            {[
              { label: 'Pendientes', value: stats.pendingPhotos, color: '#f59e0b', icon: ImageIcon },
              { label: 'Enviadas', value: stats.sentPhotos, color: '#10b981', icon: CheckCircle2 },
              { label: 'Tamaño', value: stats.estimatedSizeMB + ' MB', color: '#00e5ff', icon: HardDrive }
            ].map(item => (
              <div key={item.label} style={{ background: 'rgba(14,18,30,0.7)', borderRadius: '12px', padding: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px' }}>
                  <span style={{ fontSize: '0.66rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>{item.label}</span>
                  <item.icon size={13} color={item.color} />
                </div>
                <span style={{ fontSize: '1.2rem', fontWeight: 800, color: item.color }}>{item.value}</span>
              </div>
            ))}
          </div>
        )}

        {/* ── Barra de Progreso (cuando se envía) ── */}
        {isSending && progress && (
          <div style={{ marginBottom: '16px', background: 'rgba(14,18,30,0.7)', borderRadius: '14px', padding: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 700, color: stageColors[progress.stage] || '#94a3b8' }}>
                {progress.message}
              </span>
              <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{progress.percent}%</span>
            </div>
            <div style={{ height: '6px', background: 'rgba(255,255,255,0.08)', borderRadius: '99px', overflow: 'hidden' }}>
              <div style={{
                height: '100%', borderRadius: '99px',
                background: `linear-gradient(90deg, ${stageColors[progress.stage] || '#00e5ff'}, ${stageColors[progress.stage] || '#00e5ff'}88)`,
                width: `${progress.percent}%`,
                transition: 'width 0.4s ease'
              }} />
            </div>
          </div>
        )}

        {/* ── Resultado completado ── */}
        {progress?.stage === 'completado' && (
          <div style={{ background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.3)', borderRadius: '12px', padding: '14px', marginBottom: '14px', textAlign: 'center' }}>
            <CheckCircle2 size={28} color="#10b981" style={{ margin: '0 auto 8px auto' }} />
            <p style={{ fontWeight: 800, color: '#34d399', marginBottom: '4px' }}>
              ✅ Lote enviado al Desktop
            </p>
            <p style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
              {progress.totalPhotos} fotos · {progress.zipSizeMB} MB · El Desktop las recibirá automáticamente
            </p>
          </div>
        )}

        {/* ── Error ── */}
        {progress?.stage === 'error' && (
          <div style={{ background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: '12px', padding: '12px', marginBottom: '14px', fontSize: '0.8rem', color: '#f87171', display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '1px' }} />
            <span>{progress.message}</span>
          </div>
        )}

        {/* ── Tabs ── */}
        <div style={{ display: 'flex', gap: '6px', marginBottom: '12px' }}>
          {(['pendientes', 'historial'] as const).map(tab => (
            <button key={tab} onClick={() => setActiveTab(tab)}
              className="btn-secondary"
              style={{
                flex: 1, padding: '7px', fontSize: '0.74rem',
                background: activeTab === tab ? 'rgba(0,229,255,0.12)' : undefined,
                color: activeTab === tab ? '#00e5ff' : undefined,
                borderColor: activeTab === tab ? 'rgba(0,229,255,0.4)' : undefined
              }}>
              {tab === 'pendientes' ? `📤 Pendientes (${pendingScans.length})` : `📋 Historial`}
            </button>
          ))}
        </div>

        {/* ── Lista: Pendientes ── */}
        {activeTab === 'pendientes' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '260px', overflowY: 'auto' }}>
            {pendingScans.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '24px 16px', color: '#64748b' }}>
                <CheckCircle2 size={34} color="#10b981" style={{ margin: '0 auto 8px auto' }} />
                <p style={{ fontWeight: 700, fontSize: '0.9rem', color: '#34d399' }}>
                  ¡Todo enviado!
                </p>
                <p style={{ fontSize: '0.75rem', marginTop: '4px', color: '#94a3b8' }}>
                  No hay fotos pendientes en la cola local.
                </p>
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-secondary"
                  style={{
                    marginTop: '16px',
                    padding: '8px 24px',
                    fontSize: '0.8rem',
                    borderRadius: '10px'
                  }}
                >
                  Cerrar
                </button>
              </div>
            ) : (
              <>
                {/* Selección masiva */}
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0 2px' }}>
                  <button onClick={selectAll} style={{ background: 'none', border: 'none', fontSize: '0.72rem', color: '#00e5ff', cursor: 'pointer', fontWeight: 700 }}>
                    Seleccionar todo
                  </button>
                  <button onClick={deselectAll} style={{ background: 'none', border: 'none', fontSize: '0.72rem', color: '#64748b', cursor: 'pointer' }}>
                    Deseleccionar
                  </button>
                </div>

                {pendingScans.map(scan => (
                  <div key={scan.scanId} style={{
                    background: selectedIds.has(scan.scanId) ? 'rgba(0,229,255,0.07)' : 'rgba(14,18,30,0.6)',
                    border: `1px solid ${selectedIds.has(scan.scanId) ? 'rgba(0,229,255,0.25)' : 'rgba(255,255,255,0.06)'}`,
                    borderRadius: '12px', padding: '10px 12px',
                    display: 'flex', alignItems: 'center', gap: '10px',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }} onClick={() => toggleSelect(scan.scanId)}>
                    {/* Miniatura */}
                    {scan.photoBlob ? (
                      <img
                        src={URL.createObjectURL(scan.photoBlob)}
                        alt="scan"
                        style={{ width: '38px', height: '38px', borderRadius: '8px', objectFit: 'cover', flexShrink: 0 }}
                      />
                    ) : (
                      <div style={{ width: '38px', height: '38px', borderRadius: '8px', background: 'rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <ImageIcon size={16} color="#64748b" />
                      </div>
                    )}

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.8rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {scan.empresaNombre}
                      </div>
                      <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>
                        {scan.tipoComprobante} · #{scan.numeroComprobante || 'S/N'} · <strong style={{ color: '#00e5ff' }}>${scan.total.toFixed(2)}</strong>
                      </div>
                      <div style={{ fontSize: '0.65rem', color: '#64748b' }}>
                        {scan.photoBlob ? formatSize(scan.photoBlob.size) : 'Sin foto'} · {new Date(scan.capturedAt).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>

                    {/* Checkbox y eliminar */}
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                      <div style={{
                        width: '20px', height: '20px', borderRadius: '6px',
                        background: selectedIds.has(scan.scanId) ? '#00e5ff' : 'transparent',
                        border: `2px solid ${selectedIds.has(scan.scanId) ? '#00e5ff' : 'rgba(255,255,255,0.2)'}`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center'
                      }}>
                        {selectedIds.has(scan.scanId) && <CheckCircle2 size={12} color="#06080d" />}
                      </div>
                      <button
                        onClick={e => { e.stopPropagation(); handleDiscard(scan.scanId); }}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px' }}>
                        <Trash2 size={13} color="#ef4444" />
                      </button>
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {/* ── Lista: Historial ── */}
        {activeTab === 'historial' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '250px', overflowY: 'auto' }}>
            {allScans.filter(s => s.estado === 'enviado').length === 0 ? (
              <div style={{ textAlign: 'center', padding: '20px', color: '#64748b', fontSize: '0.8rem' }}>
                Aún no se ha enviado ningún lote.
              </div>
            ) : (
              <>
                <button onClick={handleClearSent} disabled={clearing}
                  className="btn-secondary"
                  style={{ fontSize: '0.74rem', padding: '8px', color: '#ef4444', borderColor: 'rgba(239,68,68,0.3)' }}>
                  <Trash2 size={14} />
                  <span>{clearing ? 'Limpiando...' : `Limpiar fotos enviadas (liberar espacio)`}</span>
                </button>
                {allScans.filter(s => s.estado === 'enviado').map(scan => (
                  <div key={scan.scanId} style={{ background: 'rgba(14,18,30,0.6)', borderRadius: '10px', padding: '9px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontSize: '0.79rem', fontWeight: 600 }}>{scan.empresaNombre}</div>
                      <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>
                        {scan.tipoComprobante} · Lote: {scan.loteId?.substring(0, 12)}...
                      </div>
                    </div>
                    <span className="status-tag declarado" style={{ fontSize: '0.62rem' }}>Enviado ✓</span>
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {/* ── Botón de Envío (solo si hay fotos pendientes) ── */}
        {activeTab === 'pendientes' && pendingScans.length > 0 && !isSending && progress?.stage !== 'completado' && (
          <button
            className="btn-primary"
            onClick={handleSend}
            disabled={selectedIds.size === 0 || isSending}
            style={{ marginTop: '16px', width: '100%', marginBottom: '4px' }}>
            {isSending
              ? <><Loader2 size={17} style={{ animation: 'spin 1s linear infinite' }} /> <span>Enviando lote...</span></>
              : <><Send size={17} /> <span>Enviar Lote ({selectedIds.size} fotos) al Desktop</span></>
            }
          </button>
        )}

        {progress?.stage === 'completado' && (
          <button className="btn-primary" onClick={() => { setProgress(null); onClose(); }} style={{ marginTop: '14px', background: 'rgba(16,185,129,0.2)', borderColor: 'rgba(16,185,129,0.4)', color: '#34d399' }}>
            <CheckCircle2 size={17} />
            <span>Listo — Cerrar</span>
          </button>
        )}
      </div>
    </div>
  );
};
