import React from 'react';
import { Sparkles, Crown, Briefcase, FileText } from 'lucide-react';
import { UserProfile } from '../types';

interface HeaderProps {
  user: UserProfile | null;
  onOpenProfile: () => void;
  onOpenSeniorAgent?: () => void;
  isSyncing?: boolean;
}

export const Header: React.FC<HeaderProps> = ({ user, onOpenProfile, onOpenSeniorAgent, isSyncing }) => {
  const getRoleBadge = (role?: UserProfile['role']) => {
    switch (role) {
      case 'contador_titular':
        return { label: 'Titular', color: '#f59e0b', bg: 'rgba(245,158,11,0.15)', border: 'rgba(245,158,11,0.3)', icon: Crown };
      case 'contador_asociado':
        return { label: 'Asociado', color: '#00e5ff', bg: 'rgba(0,229,255,0.15)', border: 'rgba(0,229,255,0.3)', icon: Briefcase };
      case 'auxiliar':
      default:
        return { label: 'Auxiliar', color: '#10b981', bg: 'rgba(16,185,129,0.15)', border: 'rgba(16,185,129,0.3)', icon: FileText };
    }
  };

  const roleInfo = getRoleBadge(user?.role);
  const RoleIcon = roleInfo.icon;

  return (
    <header className="mobile-header">
      {/* Marca y Estado del Despacho */}
      <div className="brand-badge">
        <div className="brand-logo-icon">
          <Sparkles size={18} color="#06080d" />
        </div>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span className="brand-title">MakiPartner</span>
            <span className="brand-badge-pill">Móvil</span>
          </div>
          {user?.despachoCode && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginTop: '1px' }}>
              {/* Punto verde pulsante = conectado silenciosamente */}
              <span className="cloud-pulse" style={{ opacity: isSyncing ? 0.5 : 1 }} />
              <span style={{ fontSize: '0.67rem', color: '#00e5ff', fontWeight: 600 }}>
                {user.despachoCode}
              </span>
              <span style={{ fontSize: '0.63rem', color: '#475569' }}>• Sincronizado</span>
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        {/* Botón Agente Senior IA Móvil */}
        {onOpenSeniorAgent && (
          <button
            onClick={onOpenSeniorAgent}
            title="Abrir Agente Senior IA"
            style={{
              background: 'linear-gradient(135deg, rgba(0,229,255,0.15), rgba(138,43,226,0.25))',
              border: '1px solid rgba(0,229,255,0.4)',
              borderRadius: '12px',
              padding: '6px 10px',
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              color: '#00e5ff',
              fontSize: '0.72rem',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            <Sparkles size={13} color="#00e5ff" />
            <span>IA</span>
          </button>
        )}

        {/* Botón Perfil con Avatar + Rol */}
        {user && (
          <button
            onClick={onOpenProfile}
            title="Ver Perfil y Rol"
            style={{
              background: 'rgba(255,255,255,0.05)',
              border: `1px solid ${roleInfo.border}`,
              borderRadius: '12px',
              padding: '5px 9px 5px 6px',
              display: 'flex',
              alignItems: 'center',
              gap: '7px',
              cursor: 'pointer',
              transition: 'all 0.2s ease'
            }}
          >
            {/* Avatar */}
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName}
                style={{ width: '26px', height: '26px', borderRadius: '50%', objectFit: 'cover' }}
              />
            ) : (
              <div style={{
                width: '26px', height: '26px', borderRadius: '50%',
                background: 'linear-gradient(135deg, #00e5ff 0%, #8a2be2 100%)',
                color: '#06080d', fontWeight: 800, fontSize: '0.7rem',
                display: 'flex', alignItems: 'center', justifyContent: 'center'
              }}>
                {user.displayName.substring(0, 2).toUpperCase()}
              </div>
            )}
            {/* Badge de Rol */}
            <div style={{
              display: 'flex', alignItems: 'center', gap: '4px',
              background: roleInfo.bg, color: roleInfo.color,
              padding: '2px 6px', borderRadius: '999px',
              fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase'
            }}>
              <RoleIcon size={11} />
              <span>{roleInfo.label}</span>
            </div>
          </button>
        )}
      </div>
    </header>
  );
};
