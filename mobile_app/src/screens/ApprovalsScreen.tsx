import React, { useState } from 'react';
import { 
  CheckSquare, 
  Check, 
  X, 
  AlertTriangle, 
  Clock, 
  Building, 
  DollarSign, 
  MessageSquare,
  Sparkles
} from 'lucide-react';
import { SolicitudAprobacion } from '../types';
import { updateSolicitudEstado } from '../services/mobileSync';

interface ApprovalsScreenProps {
  despachoCode: string;
  solicitudes: SolicitudAprobacion[];
  onBack?: () => void;
}

export const ApprovalsScreen: React.FC<ApprovalsScreenProps> = ({
  despachoCode,
  solicitudes,
  onBack
}) => {
  const [filter, setFilter] = useState<'pendientes' | 'resueltas'>('pendientes');
  const [processingId, setProcessingId] = useState<string | null>(null);

  const pendientes = solicitudes.filter(s => s.estado === 'pendiente');
  const resueltas = solicitudes.filter(s => s.estado !== 'pendiente');
  const currentList = filter === 'pendientes' ? pendientes : resueltas;

  const handleAction = async (solicitud: SolicitudAprobacion, estado: 'aprobada' | 'rechazada') => {
    try {
      setProcessingId(solicitud.id);
      await updateSolicitudEstado(despachoCode, solicitud.id, estado);
    } catch (err) {
      console.error('Error al responder solicitud:', err);
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="screen-content">
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        {onBack && (
          <button onClick={onBack} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', flexShrink: 0 }}>
            <span style={{ fontSize: '1.2rem' }}>←</span>
          </button>
        )}
        <div>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Bandeja de Aprobaciones</h2>
          <p style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
            Autorizaciones y revisiones remotas para el Contador Titular
          </p>
        </div>
      </div>

      {/* Selector de Pestaña */}
      <div style={{ display: 'flex', gap: '8px' }}>
        <button
          className={`btn-secondary ${filter === 'pendientes' ? 'active' : ''}`}
          onClick={() => setFilter('pendientes')}
          style={{
            flex: 1,
            padding: '8px 10px',
            fontSize: '0.78rem',
            background: filter === 'pendientes' ? 'rgba(0, 229, 255, 0.15)' : undefined,
            borderColor: filter === 'pendientes' ? 'var(--accent-cyan)' : undefined,
            color: filter === 'pendientes' ? '#00e5ff' : undefined
          }}
        >
          Pendientes ({pendientes.length})
        </button>

        <button
          className={`btn-secondary ${filter === 'resueltas' ? 'active' : ''}`}
          onClick={() => setFilter('resueltas')}
          style={{
            flex: 1,
            padding: '8px 10px',
            fontSize: '0.78rem',
            background: filter === 'resueltas' ? 'rgba(16, 185, 129, 0.15)' : undefined,
            borderColor: filter === 'resueltas' ? 'var(--accent-green)' : undefined,
            color: filter === 'resueltas' ? '#10b981' : undefined
          }}
        >
          Resueltas ({resueltas.length})
        </button>
      </div>

      {/* Lista */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {currentList.length === 0 ? (
          <div className="glass-card" style={{ textAlign: 'center', padding: '30px 16px', color: '#64748b' }}>
            <CheckSquare size={36} color="#64748b" style={{ margin: '0 auto 10px auto' }} />
            <p style={{ fontWeight: 600, fontSize: '0.9rem' }}>
              {filter === 'pendientes' ? '¡Todo al día! No tienes solicitudes pendientes.' : 'Aún no hay historial de solicitudes resueltas.'}
            </p>
            <p style={{ fontSize: '0.75rem', marginTop: '4px' }}>
              Tu equipo en MakiPartner Desktop puede enviarte autorizaciones de gastos o declaraciones directamente a tu móvil.
            </p>
          </div>
        ) : (
          currentList.map((sol) => (
            <div
              key={sol.id}
              className="glass-card"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                padding: '14px'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <span className="status-tag pendiente" style={{ marginBottom: '6px', display: 'inline-flex' }}>
                    {sol.tipo?.replace('_', ' ').toUpperCase()}
                  </span>
                  <h4 style={{ fontSize: '0.92rem', fontWeight: 800, color: '#f1f5f9' }}>
                    {sol.titulo}
                  </h4>
                </div>
                <span className={`status-tag ${sol.estado}`}>
                  {sol.estado}
                </span>
              </div>

              <p style={{ fontSize: '0.8rem', color: '#cbd5e1', lineHeight: '1.4' }}>
                {sol.descripcion}
              </p>

              <div style={{
                background: 'rgba(14, 18, 30, 0.6)',
                borderRadius: '10px',
                padding: '10px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: '0.75rem'
              }}>
                <div>
                  <span style={{ color: '#94a3b8' }}>Empresa: </span>
                  <strong style={{ color: '#f1f5f9' }}>{sol.empresaNombre}</strong>
                </div>
                {sol.monto && (
                  <div>
                    <span style={{ color: '#94a3b8' }}>Monto: </span>
                    <strong style={{ color: '#00e5ff', fontSize: '0.85rem' }}>${sol.monto.toFixed(2)}</strong>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', color: '#64748b' }}>
                <span>Solicitado por: {sol.solicitadoPor}</span>
                <span>{sol.fecha}</span>
              </div>

              {sol.estado === 'pendiente' && (
                <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                  <button
                    onClick={() => handleAction(sol, 'rechazada')}
                    disabled={processingId === sol.id}
                    className="btn-secondary"
                    style={{
                      flex: 1,
                      padding: '10px',
                      background: 'rgba(239, 68, 68, 0.12)',
                      color: '#f87171',
                      borderColor: 'rgba(239, 68, 68, 0.3)'
                    }}
                  >
                    <X size={16} />
                    <span>Rechazar</span>
                  </button>

                  <button
                    onClick={() => handleAction(sol, 'aprobada')}
                    disabled={processingId === sol.id}
                    className="btn-primary"
                    style={{
                      flex: 1.4,
                      padding: '10px',
                      background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                      color: '#fff',
                      boxShadow: '0 4px 14px rgba(16, 185, 129, 0.3)'
                    }}
                  >
                    <Check size={16} />
                    <span>Aprobar y Firmar</span>
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
