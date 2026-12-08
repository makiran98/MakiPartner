import React, { useState, useEffect, useCallback } from 'react';
import { Activity, Camera, Building2, Calendar, Sparkles, ChevronRight, CheckCircle2, Package, HardDrive, Send } from 'lucide-react';
import { ActividadItem } from '../services/mobileSync';
import { EscaneoMobile, UserProfile } from '../types';
import { getPendingScans, getStorageStats, StorageStats } from '../services/photoQueue';
import { BatchSendModal } from '../components/BatchSendModal';

interface ActivityScreenProps {
  user: UserProfile;
  actividad: ActividadItem[];
  escaneos: EscaneoMobile[];
}

const tipoConfig: Record<ActividadItem['tipo'], { color: string; bg: string; label: string; icon: any }> = {
  escaneo:             { color: '#8a2be2', bg: 'rgba(138,43,226,0.15)',  label: 'Escaneo Enviado',       icon: Camera },
  empresa_creada:      { color: '#00e5ff', bg: 'rgba(0,229,255,0.15)',   label: 'Empresa Creada',         icon: Building2 },
  empresa_editada:     { color: '#3b82f6', bg: 'rgba(59,130,246,0.15)',  label: 'Empresa Editada',        icon: Building2 },
  vencimiento_marcado: { color: '#10b981', bg: 'rgba(16,185,129,0.15)',  label: 'Obligación Declarada',   icon: CheckCircle2 },
  vencimiento_creado:  { color: '#f59e0b', bg: 'rgba(245,158,11,0.15)', label: 'Nueva Obligación SRI',   icon: Calendar },
  sri_cargado:         { color: '#c084fc', bg: 'rgba(192,132,252,0.15)', label: 'Calendario SRI Cargado', icon: Sparkles }
};

function timeAgo(isoString: string): string {
  const diff = Date.now() - new Date(isoString).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1)  return 'Ahora mismo';
  if (m < 60) return `Hace ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `Hace ${h} h`;
  return `Hace ${Math.floor(h / 24)} día${Math.floor(h / 24) > 1 ? 's' : ''}`;
}

export const ActivityScreen: React.FC<ActivityScreenProps> = ({ user, actividad, escaneos }) => {
  const [pendingQueueCount, setPendingQueueCount] = useState(0);
  const [storageStats, setStorageStats] = useState<StorageStats | null>(null);
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);

  const refreshQueue = useCallback(async () => {
    try {
      const [pending, stats] = await Promise.all([
        getPendingScans(),
        getStorageStats()
      ]);
      setPendingQueueCount(pending.length);
      setStorageStats(stats);
    } catch (e) {
      console.error('Error cargando cola de fotos:', e);
    }
  }, []);

  useEffect(() => {
    refreshQueue();
  }, [refreshQueue]);

  // Resumen del día
  const hoy = new Date().toISOString().split('T')[0];
  const actividadHoy = actividad.filter(a => a.fecha.startsWith(hoy));
  const escaneosHoy  = escaneos.filter(e => e.fechaEmision?.startsWith(hoy));

  return (
    <div className="screen-content">
      <div>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Registro de Actividad</h2>
        <p style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
          Lo que hiciste hoy desde el móvil
        </p>
      </div>

      {/* Resumen del Día */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
        {[
          { label: 'Acciones Hoy',   value: actividadHoy.length, color: '#00e5ff', icon: Activity },
          { label: 'Escaneos Hoy',   value: escaneosHoy.length,  color: '#8a2be2', icon: Camera },
          { label: 'Total Registros',value: actividad.length,    color: '#10b981', icon: CheckCircle2 }
        ].map(item => (
          <div key={item.label} className="kpi-chip">
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span className="kpi-label" style={{ fontSize: '0.68rem' }}>{item.label}</span>
              <item.icon size={14} color={item.color} />
            </div>
            <span className="kpi-value" style={{ fontSize: '1.25rem', color: item.color }}>{item.value}</span>
          </div>
        ))}
      </div>

      {/* Tarjeta de Lote de Fotos en el Teléfono */}
      <div className="glass-card" style={{
        padding: '14px 16px',
        border: pendingQueueCount > 0 ? '1px solid rgba(0, 229, 255, 0.35)' : '1px solid rgba(255, 255, 255, 0.08)',
        background: pendingQueueCount > 0
          ? 'linear-gradient(135deg, rgba(138, 43, 226, 0.12), rgba(0, 229, 255, 0.08))'
          : 'rgba(255, 255, 255, 0.03)'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{
              width: '32px', height: '32px', borderRadius: '8px',
              background: 'rgba(0, 229, 255, 0.15)',
              display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}>
              <Package size={18} color="#00e5ff" />
            </div>
            <div>
              <h3 style={{ fontSize: '0.9rem', fontWeight: 800 }}>Fotos Locales en Teléfono</h3>
              <p style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                {pendingQueueCount > 0
                  ? `${pendingQueueCount} foto(s) pendiente(s) de envío en combo`
                  : 'Cola limpia — Todo sincronizado con el Desktop'}
              </p>
            </div>
          </div>
          {storageStats && (
            <span style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 700 }}>
              {(storageStats.totalBytes / 1_048_576).toFixed(1)} MB
            </span>
          )}
        </div>

        <button
          onClick={() => setIsBatchModalOpen(true)}
          className="btn-primary"
          style={{
            width: '100%',
            padding: '10px 14px',
            fontSize: '0.82rem',
            background: pendingQueueCount > 0
              ? 'linear-gradient(135deg, #8a2be2, #00e5ff)'
              : 'rgba(255, 255, 255, 0.08)',
            border: pendingQueueCount > 0 ? 'none' : '1px solid rgba(255, 255, 255, 0.12)',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            marginTop: '8px'
          }}
        >
          <Package size={16} />
          <span>
            {pendingQueueCount > 0
              ? `🚀 Enviar Combo al Desktop (${pendingQueueCount} fotos en ZIP)`
              : 'Ver Almacenamiento e Historial de Lotes'}
          </span>
        </button>
      </div>

      {/* Log de Actividad */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {actividad.length === 0 ? (
          <div className="glass-card" style={{ textAlign: 'center', padding: '28px 16px', color: '#64748b' }}>
            <Activity size={34} color="#64748b" style={{ margin: '0 auto 10px auto' }} />
            <p style={{ fontWeight: 700, fontSize: '0.88rem' }}>Sin actividad registrada aún</p>
            <p style={{ fontSize: '0.75rem', marginTop: '4px' }}>
              Cada acción que realices (escanear, crear clientes, marcar declaraciones) aparecerá aquí.
            </p>
          </div>
        ) : (
          actividad.map(item => {
            const cfg = tipoConfig[item.tipo] || tipoConfig.escaneo;
            const IconComp = cfg.icon;
            return (
              <div key={item.id} className="glass-card"
                style={{ padding: '12px 14px', display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                <div style={{
                  width: '36px', height: '36px', borderRadius: '10px',
                  background: cfg.bg, border: `1px solid ${cfg.color}30`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                }}>
                  <IconComp size={18} color={cfg.color} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '2px' }}>
                    <span style={{
                      fontSize: '0.68rem', fontWeight: 700, color: cfg.color,
                      textTransform: 'uppercase', letterSpacing: '0.3px'
                    }}>
                      {cfg.label}
                    </span>
                    <span style={{ fontSize: '0.65rem', color: '#64748b', whiteSpace: 'nowrap', marginLeft: '8px' }}>
                      {timeAgo(item.fecha)}
                    </span>
                  </div>
                  <p style={{ fontSize: '0.82rem', color: '#cbd5e1', lineHeight: '1.35' }}>
                    {item.descripcion}
                  </p>
                  {item.empresaNombre && (
                    <span style={{ fontSize: '0.7rem', color: '#64748b' }}>📍 {item.empresaNombre}</span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Escaneos del Día */}
      {escaneosHoy.length > 0 && (
        <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Camera size={16} color="#8a2be2" />
            <h3 style={{ fontSize: '0.9rem', fontWeight: 700 }}>Comprobantes Enviados Hoy</h3>
          </div>
          {escaneosHoy.map(e => (
            <div key={e.id} style={{
              background: 'rgba(14,18,30,0.6)', borderRadius: '10px',
              padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center'
            }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.82rem' }}>{e.empresaNombre || 'Sin Empresa'}</div>
                <div style={{ fontSize: '0.71rem', color: '#94a3b8' }}>
                  {e.tipoComprobante} · #{e.numeroComprobante || 'S/N'} · <strong style={{ color: '#00e5ff' }}>${e.total?.toFixed(2)}</strong>
                </div>
              </div>
              <span className={`status-tag ${e.estado}`} style={{ fontSize: '0.62rem' }}>
                {e.estado === 'procesado_desktop' ? '✓ Desktop' : 'Pendiente'}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Modal de Envíos en Lote */}
      <BatchSendModal
        user={user}
        isOpen={isBatchModalOpen}
        onClose={() => {
          setIsBatchModalOpen(false);
          refreshQueue();
        }}
      />
    </div>
  );
};
