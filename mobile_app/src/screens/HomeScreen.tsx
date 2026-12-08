import React from 'react';
import { 
  Building2, 
  Calendar, 
  Camera, 
  CheckSquare, 
  ArrowUpRight, 
  Clock, 
  Sparkles, 
  Share2, 
  AlertTriangle,
  FileText,
  Crown,
  Briefcase,
  Scale,
  Folder,
  HardDrive
} from 'lucide-react';
import { EmpresaMobile, VencimientoMobile, EscaneoMobile, UserProfile } from '../types';
import { PreliquidacionModal } from '../components/PreliquidacionModal';
import { compilarPreliquidacionEmpresa, PreliquidacionFiscalMobile } from '../services/fiscalMobileService';
import { enviarDictamenWhatsAppWeb } from '../services/executiveBriefingMobile';

interface HomeScreenProps {
  user: UserProfile;
  empresas: EmpresaMobile[];
  vencimientos: VencimientoMobile[];
  escaneos: EscaneoMobile[];
  pendingApprovalsCount?: number;
  onNavigate: (tab: any) => void;
  onOpenProfile?: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  user,
  empresas,
  vencimientos,
  escaneos,
  pendingApprovalsCount = 0,
  onNavigate,
  onOpenProfile
}) => {
  const proximos = vencimientos.slice(0, 3);
  const pendientes = vencimientos.filter(v => v.estado === 'pendiente' || v.estado === 'urgente').length;
  const [selectedPreliq, setSelectedPreliq] = React.useState<PreliquidacionFiscalMobile | null>(null);

  const getRoleInfo = (r?: UserProfile['role']) => {
    switch (r) {
      case 'contador_titular':
        return { label: 'Contador Titular', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.15)', border: 'rgba(245, 158, 11, 0.3)', icon: Crown };
      case 'contador_asociado':
        return { label: 'Contador Asociado', color: '#00e5ff', bg: 'rgba(0, 229, 255, 0.15)', border: 'rgba(0, 229, 255, 0.3)', icon: Briefcase };
      case 'auxiliar':
      default:
        return { label: 'Auxiliar Contable', color: '#10b981', bg: 'rgba(16, 185, 129, 0.15)', border: 'rgba(16, 185, 129, 0.3)', icon: FileText };
    }
  };

  const roleMeta = getRoleInfo(user.role);
  const RoleIconComp = roleMeta.icon;

  const handleShareWhatsApp = (v: VencimientoMobile) => {
    const emp = empresas.find(e => e.id === v.empresaId || e.razonSocial === v.empresaNombre) || {
      id: v.empresaId || 'general',
      razonSocial: v.empresaNombre || 'Empresa Cliente',
      ruc: v.ruc || '9999999999999'
    };
    const preliq = compilarPreliquidacionEmpresa(emp, escaneos, v.periodo);
    enviarDictamenWhatsAppWeb(preliq, emp.telefono, user.displayName);
  };

  return (
    <div className="screen-content">
      {/* Saludo, Rol y Estado */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div onClick={onOpenProfile} style={{ cursor: onOpenProfile ? 'pointer' : 'default' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
            <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Panel del Despacho</span>
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '2px 7px',
              borderRadius: '999px',
              background: roleMeta.bg,
              border: `1px solid ${roleMeta.border}`,
              color: roleMeta.color,
              fontSize: '0.65rem',
              fontWeight: 700,
              textTransform: 'uppercase'
            }}>
              <RoleIconComp size={10} />
              <span>{roleMeta.label}</span>
            </span>
          </div>
          <h2 style={{ fontSize: '1.35rem', fontWeight: 800, letterSpacing: '-0.5px' }}>
            Hola, {user.displayName.split(' ')[0]} 👋
          </h2>
        </div>
        <div style={{
          background: 'rgba(0, 229, 255, 0.1)',
          border: '1px solid rgba(0, 229, 255, 0.25)',
          borderRadius: '12px',
          padding: '6px 10px',
          display: 'flex',
          alignItems: 'center',
          gap: '6px'
        }}>
          <span className="cloud-pulse" />
          <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#00e5ff' }}>
            Desktop Conectado
          </span>
        </div>
      </div>

      {/* Tarjetas KPI */}
      <div className="kpi-grid">
        <div className="kpi-chip" onClick={() => onNavigate('clientes')} style={{ cursor: 'pointer' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="kpi-label">Empresas</span>
            <Building2 size={16} color="#00e5ff" />
          </div>
          <span className="kpi-value">{empresas.length}</span>
          <span style={{ fontSize: '0.68rem', color: '#64748b' }}>Clientes activos</span>
        </div>

        <div className="kpi-chip" onClick={() => onNavigate('calendario')} style={{ cursor: 'pointer' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="kpi-label">Vencimientos</span>
            <Calendar size={16} color="#f59e0b" />
          </div>
          <span className="kpi-value" style={{ color: pendientes > 0 ? '#f59e0b' : '#10b981' }}>
            {pendientes}
          </span>
          <span style={{ fontSize: '0.68rem', color: '#64748b' }}>Obligaciones por cumplir</span>
        </div>

        <div className="kpi-chip" onClick={() => onNavigate('actividad')} style={{ cursor: 'pointer' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="kpi-label">Escaneos Hoy</span>
            <Camera size={16} color="#8a2be2" />
          </div>
          <span className="kpi-value">{escaneos.length}</span>
          <span style={{ fontSize: '0.68rem', color: '#64748b' }}>Enviados a desktop</span>
        </div>

        <div className="kpi-chip" onClick={() => onNavigate('actividad')} style={{ cursor: 'pointer' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="kpi-label">Mi Actividad</span>
            <CheckSquare size={16} color="#10b981" />
          </div>
          <span className="kpi-value" style={{ color: '#10b981' }}>Ver</span>
          <span style={{ fontSize: '0.68rem', color: '#64748b' }}>Registro del día</span>
        </div>
      </div>

      {/* Banner Aprobaciones Pendientes (solo si hay) */}
      {pendingApprovalsCount > 0 && (
        <div
          className="glass-card"
          onClick={() => onNavigate('aprobaciones')}
          style={{
            cursor: 'pointer',
            background: 'linear-gradient(135deg, rgba(239,68,68,0.12) 0%, rgba(245,158,11,0.1) 100%)',
            border: '1px solid rgba(239,68,68,0.35)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 14px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              width: '36px', height: '36px', borderRadius: '10px',
              background: 'rgba(239,68,68,0.2)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
            }}>
              <AlertTriangle size={18} color="#f87171" />
            </div>
            <div>
              <h4 style={{ fontSize: '0.84rem', fontWeight: 800, color: '#f87171' }}>
                {pendingApprovalsCount} Aprobación{pendingApprovalsCount > 1 ? 'es' : ''} Pendiente{pendingApprovalsCount > 1 ? 's' : ''}
              </h4>
              <p style={{ fontSize: '0.68rem', color: '#94a3b8' }}>Requiere tu autorización como Titular</p>
            </div>
          </div>
          <ArrowUpRight size={18} color="#f87171" />
        </div>
      )}

      {/* Banner Acción Rápida - Escáner */}
      <div 
        className="glass-card highlight" 
        onClick={() => onNavigate('scanner')}
        style={{
          cursor: 'pointer',
          background: 'linear-gradient(135deg, rgba(0, 229, 255, 0.12) 0%, rgba(138, 43, 226, 0.15) 100%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '12px',
            background: 'linear-gradient(135deg, #00e5ff 0%, #3b82f6 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 4px 14px rgba(0, 229, 255, 0.4)'
          }}>
            <Camera size={22} color="#06080d" />
          </div>
          <div>
            <h3 style={{ fontSize: '0.95rem', fontWeight: 800, color: '#f1f5f9' }}>
              Escanear Comprobante
            </h3>
            <p style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
              Fotografía facturas físicas y envíalas a MakiPartner Desktop
            </p>
          </div>
        </div>
        <ArrowUpRight size={20} color="#00e5ff" />
      </div>

      {/* Módulos Pro: Conciliador Satélite y Archivero Digital */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
        <div
          className="glass-card"
          onClick={() => onNavigate('conciliacion')}
          style={{
            cursor: 'pointer',
            padding: '12px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            background: 'linear-gradient(135deg, rgba(138, 43, 226, 0.12), rgba(0, 229, 255, 0.06))',
            border: '1px solid rgba(138, 43, 226, 0.3)'
          }}
        >
          <div style={{
            width: '36px', height: '36px', borderRadius: '10px',
            background: 'rgba(138, 43, 226, 0.2)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
          }}>
            <Scale size={18} color="#c084fc" />
          </div>
          <div>
            <h4 style={{ fontSize: '0.84rem', fontWeight: 800, color: '#f1f5f9' }}>Conciliación</h4>
            <p style={{ fontSize: '0.68rem', color: '#94a3b8' }}>Cruce Mayor y Banco</p>
          </div>
        </div>

        <div
          className="glass-card"
          onClick={() => onNavigate('archivero')}
          style={{
            cursor: 'pointer',
            padding: '12px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            background: 'linear-gradient(135deg, rgba(0, 229, 255, 0.1), rgba(16, 185, 129, 0.06))',
            border: '1px solid rgba(0, 229, 255, 0.25)'
          }}
        >
          <div style={{
            width: '36px', height: '36px', borderRadius: '10px',
            background: 'rgba(0, 229, 255, 0.15)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
          }}>
            <HardDrive size={18} color="#00e5ff" />
          </div>
          <div>
            <h4 style={{ fontSize: '0.84rem', fontWeight: 800, color: '#f1f5f9' }}>Archivos PC</h4>
            <p style={{ fontSize: '0.68rem', color: '#94a3b8' }}>Disco Duro Desktop</p>
          </div>
        </div>
      </div>

      {/* Próximos Vencimientos SRI */}
      <div className="glass-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Clock size={16} color="#f59e0b" />
            <h3 style={{ fontSize: '0.9rem', fontWeight: 700 }}>Próximos Vencimientos SRI</h3>
          </div>
          <button
            onClick={() => onNavigate('calendario')}
            style={{
              background: 'none',
              border: 'none',
              color: '#00e5ff',
              fontSize: '0.75rem',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            Ver todos
          </button>
        </div>

        {proximos.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '16px 0', color: '#64748b', fontSize: '0.82rem' }}>
            No hay vencimientos pendientes registrados en la nube.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {proximos.map((v) => (
              <div
                key={v.id}
                style={{
                  background: 'rgba(14, 18, 30, 0.6)',
                  border: '1px solid rgba(255, 255, 255, 0.05)',
                  borderRadius: '12px',
                  padding: '10px 12px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>
                    {v.empresaNombre || 'Empresa Cliente'}
                  </div>
                  <div style={{ fontSize: '0.73rem', color: '#94a3b8' }}>
                    {v.tipoObligacion} • <span style={{ color: '#f59e0b', fontWeight: 600 }}>Vence: {v.fechaLimite}</span>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <button
                    onClick={() => {
                      const emp = empresas.find(e => e.id === v.empresaId || e.razonSocial === v.empresaNombre) || {
                        id: v.empresaId || 'general',
                        razonSocial: v.empresaNombre || 'Empresa Cliente',
                        ruc: v.ruc || '9999999999999'
                      };
                      const preliq = compilarPreliquidacionEmpresa(emp, escaneos, v.periodo);
                      setSelectedPreliq(preliq);
                    }}
                    title="Ver Preliquidación F.104/103"
                    style={{
                      background: 'rgba(0, 229, 255, 0.1)',
                      border: '1px solid rgba(0, 229, 255, 0.3)',
                      color: '#00e5ff',
                      borderRadius: '8px',
                      padding: '6px 8px',
                      cursor: 'pointer',
                      fontSize: '0.7rem',
                      fontWeight: 700
                    }}
                  >
                    Preliquidar
                  </button>
                  <button
                    onClick={() => handleShareWhatsApp(v)}
                    title="Enviar Dictamen Ejecutivo por WhatsApp"
                    style={{
                      background: 'rgba(37, 211, 102, 0.15)',
                      border: '1px solid rgba(37, 211, 102, 0.3)',
                      color: '#25d366',
                      borderRadius: '8px',
                      padding: '6px 8px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '0.7rem',
                      fontWeight: 700
                    }}
                  >
                    <Share2 size={12} />
                    <span>Avisar</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Últimos Comprobantes Escaneados */}
      <div className="glass-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <FileText size={16} color="#8a2be2" />
            <h3 style={{ fontSize: '0.9rem', fontWeight: 700 }}>Últimos Escaneos Móviles</h3>
          </div>
          <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
            {escaneos.length} recibidos
          </span>
        </div>

        {escaneos.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '16px 0', color: '#64748b', fontSize: '0.82rem' }}>
            Aún no has enviado comprobantes hoy. ¡Toca "Escanear" para empezar!
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {escaneos.slice(0, 3).map((e) => (
              <div
                key={e.id}
                style={{
                  background: 'rgba(14, 18, 30, 0.6)',
                  border: '1px solid rgba(255, 255, 255, 0.05)',
                  borderRadius: '12px',
                  padding: '10px 12px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.83rem' }}>
                    {e.empresaNombre || 'Sin Empresa'}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                    {e.tipoComprobante} • #{e.numeroComprobante || 'S/N'} • ${e.total?.toFixed(2)}
                  </div>
                </div>

                <span className={`status-tag ${e.estado}`}>
                  {e.estado === 'procesado_desktop' ? 'En Desktop' : 'Pendiente'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal de Preliquidación Fiscal */}
      {selectedPreliq && (
        <PreliquidacionModal
          isOpen={!!selectedPreliq}
          onClose={() => setSelectedPreliq(null)}
          data={selectedPreliq}
          telefonoCliente={empresas.find(e => e.id === selectedPreliq.empresaId)?.telefono}
          contadorNombre={user.displayName}
        />
      )}
    </div>
  );
};
