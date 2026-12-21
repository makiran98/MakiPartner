import React, { useState } from 'react';
import { 
  X, 
  User, 
  ShieldCheck, 
  Crown, 
  Briefcase, 
  FileText, 
  Building2, 
  Check, 
  LogOut, 
  Save, 
  Copy, 
  CheckCheck,
  Sparkles,
  Smartphone
} from 'lucide-react';
import { UserProfile } from '../types';

interface UserProfileModalProps {
  user: UserProfile;
  isOpen: boolean;
  onClose: () => void;
  onUpdateUser: (updated: UserProfile) => void;
  onLogout: () => void;
  scansCount: number;
  empresasCount: number;
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  user,
  isOpen,
  onClose,
  onUpdateUser,
  onLogout,
  scansCount,
  empresasCount
}) => {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [email, setEmail] = useState(user.email);
  const [role, setRole] = useState<UserProfile['role']>(user.role || 'contador_titular');
  const [despachoCode, setDespachoCode] = useState(user.despachoCode);
  const [copied, setCopied] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  if (!isOpen) return null;

  const handleCopyDespacho = () => {
    navigator.clipboard.writeText(despachoCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const updated: UserProfile = {
      ...user,
      displayName: displayName.trim() || user.displayName,
      email: email.trim() || user.email,
      role,
      despachoCode: despachoCode.trim().toUpperCase() || user.despachoCode
    };

    localStorage.setItem('makipartner_despacho_code', updated.despachoCode);
    localStorage.setItem('makipartner_user_name', updated.displayName);
    localStorage.setItem('makipartner_user_profile', JSON.stringify(updated));

    onUpdateUser(updated);
    setSavedSuccess(true);
    setTimeout(() => {
      setSavedSuccess(false);
      onClose();
    }, 1000);
  };

  const rolesConfig = [
    {
      id: 'contador_titular' as const,
      label: 'Contador Titular / Socio',
      badge: 'Titular',
      icon: Crown,
      color: '#f59e0b',
      bgColor: 'rgba(245, 158, 11, 0.15)',
      description: 'Acceso total: autorizaciones, firma de declaraciones y auditorías'
    },
    {
      id: 'contador_asociado' as const,
      label: 'Contador Asociado / Senior',
      badge: 'Asociado',
      icon: Briefcase,
      color: '#00e5ff',
      bgColor: 'rgba(0, 229, 255, 0.15)',
      description: 'Gestión de clientes, reportes fiscales, WhatsApp y calendario'
    },
    {
      id: 'auxiliar' as const,
      label: 'Auxiliar Contable / Campo',
      badge: 'Auxiliar',
      icon: FileText,
      color: '#10b981',
      bgColor: 'rgba(16, 185, 129, 0.15)',
      description: 'Escaneo rápido de facturas, recolección de comprobantes y carga'
    }
  ];

  return (
    <div className="bottom-sheet-overlay" onClick={onClose}>
      <div className="bottom-sheet-content" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />

        {/* Encabezado del Modal */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <User size={20} color="#00e5ff" />
            <h3 style={{ fontSize: '1.15rem', fontWeight: 800 }}>Perfil del Contador</h3>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: '#94a3b8',
              cursor: 'pointer',
              padding: '4px'
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Tarjeta de Resumen del Usuario */}
        <div style={{
          background: 'radial-gradient(circle at 10% 10%, rgba(0, 229, 255, 0.15), transparent 60%), rgba(16, 21, 35, 0.9)',
          border: '1px solid rgba(0, 229, 255, 0.3)',
          borderRadius: '16px',
          padding: '16px',
          display: 'flex',
          alignItems: 'center',
          gap: '14px',
          marginBottom: '20px'
        }}>
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName}
              style={{
                width: '54px',
                height: '54px',
                borderRadius: '50%',
                border: '2px solid #00e5ff',
                objectFit: 'cover'
              }}
            />
          ) : (
            <div style={{
              width: '54px',
              height: '54px',
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #00e5ff 0%, #8a2be2 100%)',
              color: '#06080d',
              fontWeight: 800,
              fontSize: '1.25rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 0 16px rgba(0, 229, 255, 0.4)'
            }}>
              {user.displayName.substring(0, 2).toUpperCase()}
            </div>
          )}

          <div style={{ flex: 1, minWidth: 0 }}>
            <h4 style={{
              fontSize: '1.05rem',
              fontWeight: 800,
              color: '#f1f5f9',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}>
              {user.displayName}
            </h4>
            <p style={{
              fontSize: '0.78rem',
              color: '#94a3b8',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              marginBottom: '6px'
            }}>
              {user.email}
            </p>

            {/* Badge de Rol Activo */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              {(() => {
                const current = rolesConfig.find(r => r.id === role) || rolesConfig[0];
                const IconComponent = current.icon;
                return (
                  <span style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '3px 9px',
                    borderRadius: '999px',
                    background: current.bgColor,
                    border: `1px solid ${current.color}`,
                    color: current.color,
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    textTransform: 'uppercase'
                  }}>
                    <IconComponent size={12} />
                    <span>{current.label}</span>
                  </span>
                );
              })()}
            </div>
          </div>
        </div>

        {/* Mini Métricas de Actividad */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '20px' }}>
          <div style={{
            background: 'rgba(14, 18, 30, 0.7)',
            border: '1px solid rgba(255, 255, 255, 0.06)',
            borderRadius: '12px',
            padding: '10px 12px'
          }}>
            <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Clientes Sincronizados</span>
            <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#00e5ff' }}>
              {empresasCount} Empresas
            </div>
          </div>

          <div style={{
            background: 'rgba(14, 18, 30, 0.7)',
            border: '1px solid rgba(255, 255, 255, 0.06)',
            borderRadius: '12px',
            padding: '10px 12px'
          }}>
            <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Facturas Enviadas</span>
            <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#10b981' }}>
              {scansCount} Escaneos
            </div>
          </div>
        </div>

        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Selector de Rol Profesional */}
          <div>
            <label className="input-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <ShieldCheck size={14} color="#00e5ff" />
              <span>Rol y Permisos en el Despacho</span>
            </label>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '6px' }}>
              {rolesConfig.map((r) => {
                const isSelected = role === r.id;
                const IconComp = r.icon;
                return (
                  <div
                    key={r.id}
                    onClick={() => setRole(r.id)}
                    style={{
                      background: isSelected ? r.bgColor : 'rgba(14, 18, 30, 0.5)',
                      border: isSelected ? `1.5px solid ${r.color}` : '1px solid rgba(255, 255, 255, 0.06)',
                      borderRadius: '12px',
                      padding: '10px 12px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '8px',
                        background: isSelected ? r.color : 'rgba(255, 255, 255, 0.06)',
                        color: isSelected ? '#06080d' : '#94a3b8',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}>
                        <IconComp size={16} />
                      </div>
                      <div>
                        <div style={{ fontSize: '0.85rem', fontWeight: 700, color: isSelected ? '#f1f5f9' : '#cbd5e1' }}>
                          {r.label}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                          {r.description}
                        </div>
                      </div>
                    </div>

                    {isSelected && (
                      <div style={{
                        width: '20px',
                        height: '20px',
                        borderRadius: '50%',
                        background: r.color,
                        color: '#06080d',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}>
                        <Check size={12} strokeWidth={3} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Nombre */}
          <div>
            <label className="input-label">Nombre del Usuario / Contador</label>
            <input
              type="text"
              className="input-field"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
            />
          </div>

          {/* Email */}
          <div>
            <label className="input-label">Correo Electrónico</label>
            <input
              type="email"
              className="input-field"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          {/* Código de Despacho MakiPartner Desktop */}
          <div>
            <label className="input-label">Código de Despacho MakiPartner (Desktop Link)</label>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                type="text"
                className="input-field"
                value={despachoCode}
                onChange={(e) => setDespachoCode(e.target.value.toUpperCase())}
                style={{ fontWeight: 700, letterSpacing: '0.5px' }}
                required
              />
              <button
                type="button"
                onClick={handleCopyDespacho}
                className="btn-secondary"
                style={{ width: 'auto', padding: '0 14px' }}
                title="Copiar Código"
              >
                {copied ? <CheckCheck size={16} color="#10b981" /> : <Copy size={16} />}
              </button>
            </div>
            <span style={{ fontSize: '0.68rem', color: '#64748b', marginTop: '4px', display: 'block' }}>
              * Ambos sistemas (Desktop y Móvil) deben tener el mismo código para sincronizarse.
            </span>
          </div>

          {/* Guardar Cambios */}
          <button
            type="submit"
            className="btn-primary"
            style={{ marginTop: '6px' }}
          >
            {savedSuccess ? (
              <>
                <Check size={18} />
                <span>¡Perfil y Rol Guardados!</span>
              </>
            ) : (
              <>
                <Save size={18} />
                <span>Guardar Cambios</span>
              </>
            )}
          </button>

          {/* Cerrar Sesión */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onLogout();
            }}
            className="btn-secondary"
            style={{
              borderColor: 'rgba(239, 68, 68, 0.3)',
              background: 'rgba(239, 68, 68, 0.1)',
              color: '#f87171',
              marginTop: '4px'
            }}
          >
            <LogOut size={16} />
            <span>Cerrar Sesión del Móvil</span>
          </button>
        </form>
      </div>
    </div>
  );
};
