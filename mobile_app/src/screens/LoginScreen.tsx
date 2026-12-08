import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../firebase/config';
import { UserProfile } from '../types';
import { Sparkles, KeyRound, Mail, Smartphone, ArrowRight, ShieldCheck, CheckCircle2 } from 'lucide-react';

interface LoginScreenProps {
  onLoginSuccess: (user: UserProfile) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess }) => {
  const [despachoCode, setDespachoCode] = useState(localStorage.getItem('makipartner_despacho_code') || 'DESPACHO-PRINCIPAL');
  const [contadorName, setContadorName] = useState(localStorage.getItem('makipartner_user_name') || 'Contador Titular');
  const [role, setRole] = useState<UserProfile['role']>(
    (localStorage.getItem('makipartner_user_role') as UserProfile['role']) || 'contador_titular'
  );
  const [email, setEmail] = useState('');
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGoogleLogin = async () => {
    try {
      setLoading(true);
      setError('');
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;
      
      const profile: UserProfile = {
        uid: user.uid,
        email: user.email || 'contador@despacho.com',
        displayName: user.displayName || 'Contador Profesional',
        despachoCode: (despachoCode || 'DESPACHO-PRINCIPAL').toUpperCase().trim(),
        role,
        photoURL: user.photoURL || undefined
      };

      localStorage.setItem('makipartner_despacho_code', profile.despachoCode);
      localStorage.setItem('makipartner_user_name', profile.displayName);
      localStorage.setItem('makipartner_user_role', profile.role);
      localStorage.setItem('makipartner_user_profile', JSON.stringify(profile));

      onLoginSuccess(profile);
    } catch (err: any) {
      console.error('Error en Google Sign-In:', err);
      setError(err.message || 'No se pudo iniciar sesión con Google.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickAccess = (e: React.FormEvent) => {
    e.preventDefault();
    if (!despachoCode.trim()) {
      setError('Por favor ingresa el Código de Despacho MakiPartner.');
      return;
    }

    const cleanCode = despachoCode.toUpperCase().trim();
    const profile: UserProfile = {
      uid: `local_${Date.now()}`,
      email: email.trim() || 'contador@maki.ec',
      displayName: contadorName.trim() || 'Contador Autorizado',
      despachoCode: cleanCode,
      role
    };

    localStorage.setItem('makipartner_despacho_code', cleanCode);
    localStorage.setItem('makipartner_user_name', profile.displayName);
    localStorage.setItem('makipartner_user_role', profile.role);
    localStorage.setItem('makipartner_user_profile', JSON.stringify(profile));

    onLoginSuccess(profile);
  };

  return (
    <div className="mobile-container" style={{ justifyContent: 'center', padding: '24px 16px' }}>
      <div style={{ textAlign: 'center', marginBottom: '28px' }}>
        <div style={{
          width: '64px',
          height: '64px',
          borderRadius: '20px',
          background: 'linear-gradient(135deg, #00e5ff 0%, #8a2be2 100%)',
          margin: '0 auto 16px auto',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 0 30px rgba(0, 229, 255, 0.4)'
        }}>
          <Sparkles size={34} color="#06080d" />
        </div>
        <h1 style={{ fontSize: '1.7rem', fontWeight: 800, letterSpacing: '-0.5px', marginBottom: '6px' }}>
          MakiPartner <span style={{ color: '#00e5ff' }}>Móvil</span>
        </h1>
        <p style={{ fontSize: '0.85rem', color: '#94a3b8' }}>
          Conexión en tiempo real con su Despacho Contable Desktop
        </p>
      </div>

      <div className="glass-card highlight" style={{ marginBottom: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
          <Smartphone size={18} color="#00e5ff" />
          <h2 style={{ fontSize: '0.95rem', fontWeight: 700 }}>Vincular con MakiPartner Desktop</h2>
        </div>

        {error && (
          <div style={{
            background: 'rgba(239, 68, 68, 0.15)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            borderRadius: '10px',
            padding: '10px',
            fontSize: '0.8rem',
            color: '#f87171',
            marginBottom: '14px'
          }}>
            {error}
          </div>
        )}

        <form onSubmit={handleQuickAccess} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label className="input-label">Código de Despacho Desktop</label>
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                className="input-field"
                placeholder="Ej: DESPACHO-PRINCIPAL o MK-2026"
                value={despachoCode}
                onChange={(e) => setDespachoCode(e.target.value)}
                style={{ fontWeight: 700, letterSpacing: '0.5px', textTransform: 'uppercase' }}
                required
              />
            </div>
            <span style={{ fontSize: '0.7rem', color: '#64748b', marginTop: '4px', display: 'block' }}>
              * Use el mismo código configurado en MakiPartner Desktop
            </span>
          </div>

          <div>
            <label className="input-label">Nombre del Contador / Usuario</label>
            <input
              type="text"
              className="input-field"
              placeholder="Ej: Ing. Marco Silva (Contador)"
              value={contadorName}
              onChange={(e) => setContadorName(e.target.value)}
            />
          </div>

          <div>
            <label className="input-label">Rol en el Despacho</label>
            <select
              className="input-field"
              value={role}
              onChange={(e) => setRole(e.target.value as any)}
              style={{ background: '#0e121d' }}
            >
              <option value="contador_titular">👑 Contador Titular / Administrador</option>
              <option value="contador_asociado">💼 Contador Asociado / Senior</option>
              <option value="auxiliar">📋 Auxiliar Contable / Campo</option>
            </select>
          </div>

          <button
            type="submit"
            className="btn-primary"
            style={{ marginTop: '8px' }}
          >
            <span>Conectar al Despacho</span>
            <ArrowRight size={18} />
          </button>
        </form>

        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          margin: '20px 0',
          color: '#64748b',
          fontSize: '0.75rem'
        }}>
          <div style={{ flex: 1, height: '1px', background: 'rgba(255, 255, 255, 0.08)' }} />
          <span>O ACCEDER CON GOOGLE</span>
          <div style={{ flex: 1, height: '1px', background: 'rgba(255, 255, 255, 0.08)' }} />
        </div>

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={loading}
          className="btn-secondary"
          style={{ gap: '10px' }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24">
            <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.65v3h3.88c2.27-2.09 3.66-5.17 3.66-9.09z"/>
            <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.1C3.27 21.46 7.35 24 12 24z"/>
            <path fill="#FBBC05" d="M5.28 14.32c-.25-.72-.38-1.49-.38-2.32s.13-1.6.38-2.32V6.58H1.25C.45 8.17 0 9.98 0 12s.45 3.83 1.25 5.42l4.03-3.1z"/>
            <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.35 0 3.27 2.54 1.25 6.58l4.03 3.1c.95-2.83 3.6-4.93 6.72-4.93z"/>
          </svg>
          <span>{loading ? 'Conectando...' : 'Iniciar con Google Workspace'}</span>
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '0 8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#94a3b8', fontSize: '0.78rem' }}>
          <CheckCircle2 size={16} color="#10b981" />
          <span>Sincronización bidireccional inmediata vía Firebase</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#94a3b8', fontSize: '0.78rem' }}>
          <CheckCircle2 size={16} color="#10b981" />
          <span>Escaneo móvil con pre-extracción de RUC y Totales</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#94a3b8', fontSize: '0.78rem' }}>
          <CheckCircle2 size={16} color="#10b981" />
          <span>Envío de estados de cuenta directo por WhatsApp</span>
        </div>
      </div>
    </div>
  );
};
