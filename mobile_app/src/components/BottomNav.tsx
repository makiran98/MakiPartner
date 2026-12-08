import React from 'react';
import { Home, Users, Camera, Calendar, Activity, CheckSquare } from 'lucide-react';

export type TabType = 'inicio' | 'clientes' | 'scanner' | 'calendario' | 'actividad' | 'conciliacion' | 'archivero' | 'aprobaciones';

interface BottomNavProps {
  activeTab: TabType;
  onChangeTab: (tab: TabType) => void;
  pendingCount?: number;
  pendingApprovalsCount?: number;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onChangeTab,
  pendingCount = 0,
  pendingApprovalsCount = 0
}) => {
  const tabs: { id: TabType; label: string; icon: React.FC<any> }[] = [
    { id: 'inicio',      label: 'Inicio',      icon: Home },
    { id: 'clientes',   label: 'Clientes',   icon: Users },
    { id: 'scanner',    label: 'Escanear',   icon: Camera },
    { id: 'calendario', label: 'Fechas',     icon: Calendar },
    { id: 'aprobaciones', label: 'Aprobar',  icon: CheckSquare },
  ];

  return (
    <nav className="bottom-nav">
      <div className="bottom-nav-inner">
        {tabs.map((tab) => {
          const isScanner = tab.id === 'scanner';
          const isActive = activeTab === tab.id;
          const IconComp = tab.icon;

          if (isScanner) {
            return (
              <button
                key={tab.id}
                className="nav-tab"
                onClick={() => onChangeTab(tab.id)}
                style={{ padding: 0 }}
              >
                <div className={`scanner-center-button ${isActive ? 'active-scanner' : ''}`}>
                  <IconComp size={24} />
                </div>
                <span style={{
                  marginTop: '-2px', fontSize: '0.7rem', fontWeight: 700,
                  color: isActive ? '#00e5ff' : '#64748b'
                }}>
                  {tab.label}
                </span>
              </button>
            );
          }

          return (
            <button
              key={tab.id}
              className={`nav-tab ${isActive ? 'active' : ''}`}
              onClick={() => onChangeTab(tab.id)}
            >
              <div className="nav-icon-wrap" style={{ position: 'relative' }}>
                <IconComp size={20} />
                {tab.id === 'actividad' && pendingCount > 0 && (
                  <span className="nav-badge-dot" />
                )}
                {tab.id === 'aprobaciones' && pendingApprovalsCount > 0 && (
                  <span style={{
                    position: 'absolute', top: '-4px', right: '-6px',
                    background: '#ef4444', color: '#fff',
                    fontSize: '0.58rem', fontWeight: 800,
                    borderRadius: '999px', padding: '1px 4px',
                    minWidth: '14px', textAlign: 'center',
                    lineHeight: '14px'
                  }}>
                    {pendingApprovalsCount}
                  </span>
                )}
              </div>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
