import React, { useState, useEffect, useCallback } from 'react';
import { UserProfile, EmpresaMobile, VencimientoMobile, EscaneoMobile, SolicitudAprobacion } from './types';
import { Header } from './components/Header';
import { BottomNav, TabType } from './components/BottomNav';
import { UserProfileModal } from './components/UserProfileModal';
import { SeniorAgentMobileModal } from './components/SeniorAgentMobileModal';
import { requestNotificationPermission, notificarComprobanteProcesadoDesktop } from './services/notificationMobileService';
import { registrarNotificacionesPush } from './services/pushNotificationService';
import { LoginScreen } from './screens/LoginScreen';
import { HomeScreen } from './screens/HomeScreen';
import { ScannerScreen } from './screens/ScannerScreen';
import { ClientsScreen } from './screens/ClientsScreen';
import { CalendarScreen } from './screens/CalendarScreen';
import { ActivityScreen } from './screens/ActivityScreen';
import { ConciliacionScreen } from './screens/ConciliacionScreen';
import { ArchiveroScreen } from './screens/ArchiveroScreen';
import { ApprovalsScreen } from './screens/ApprovalsScreen';
import {
  listenEmpresas,
  listenVencimientos,
  listenInboxEscaneos,
  listenActividad,
  listenSolicitudes,
  ActividadItem
} from './services/mobileSync';

export const App: React.FC = () => {
  // ── Auth
  const [user, setUser] = useState<UserProfile | null>(() => {
    try {
      const s = localStorage.getItem('makipartner_user_profile');
      return s ? JSON.parse(s) : null;
    } catch { return null; }
  });

  // ── UI State
  const [activeTab, setActiveTab] = useState<TabType>('inicio');
  const [selectedEmpresaIdForModule, setSelectedEmpresaIdForModule] = useState<string | undefined>();
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isSeniorAgentOpen, setIsSeniorAgentOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const prevProcessedCountRef = React.useRef(0);

  // ── Synced Data
  const [empresas, setEmpresas] = useState<EmpresaMobile[]>([]);
  const [vencimientos, setVencimientos] = useState<VencimientoMobile[]>([]);
  const [escaneos, setEscaneos] = useState<EscaneoMobile[]>([]);
  const [actividad, setActividad] = useState<ActividadItem[]>([]);
  const [solicitudes, setSolicitudes] = useState<SolicitudAprobacion[]>([]);

  // ── Suscripciones Firestore en tiempo real ──
  useEffect(() => {
    if (!user?.despachoCode) return;

    setIsSyncing(true);

    const unsubs = [
      listenEmpresas(user.despachoCode, data => { setEmpresas(data); setIsSyncing(false); }),
      listenVencimientos(user.despachoCode, setVencimientos),
      listenInboxEscaneos(user.despachoCode, setEscaneos),
      listenActividad(user.despachoCode, setActividad),
      listenSolicitudes(user.despachoCode, setSolicitudes)
    ];

    // ── Solicitar permisos de notificación PWA en el celular ──
    requestNotificationPermission().then(granted => {
      if (granted && user.uid) registrarNotificacionesPush(user.despachoCode, user.uid);
    }).catch(() => {});

    // ── Reconexión automática cuando la app vuelve al primer plano ──
    // Firebase Firestore ya maneja reconexión automática por defecto,
    // pero el flag visibilitychange fuerza un mini-pulse visual
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        setIsSyncing(true);
        setTimeout(() => setIsSyncing(false), 1200);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      unsubs.forEach(u => u());
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [user?.despachoCode, user?.uid]);

  // ── Alerta PWA cuando Desktop procesa un comprobante ──
  useEffect(() => {
    const processed = escaneos.filter(e => e.estado === 'procesado_desktop');
    if (prevProcessedCountRef.current > 0 && processed.length > prevProcessedCountRef.current) {
      const latest = processed[0];
      if (latest) {
        notificarComprobanteProcesadoDesktop(latest.tipoComprobante || 'Factura', latest.empresaNombre || 'Cliente', latest.total || 0);
      }
    }
    prevProcessedCountRef.current = processed.length;
  }, [escaneos]);

  const handleLogout = () => {
    localStorage.removeItem('makipartner_user_profile');
    setUser(null);
    setEmpresas([]);
    setVencimientos([]);
    setEscaneos([]);
    setActividad([]);
    setSolicitudes([]);
  };

  // ── Demo data cuando Firestore aún no tiene datos ──
  const displayEmpresas: EmpresaMobile[] = empresas.length > 0 ? empresas : [
    {
      id: 'demo-1', ruc: '1792348592001',
      razonSocial: 'CORPORACIÓN TECNOLÓGICA DEL VALLE S.A.S.',
      nombreComercial: 'TECNOSAS', regimen: 'Régimen General',
      telefono: '0987654321', email: 'gerencia@tecnosas.ec',
      representanteLegal: 'Ing. Carlos Mendoza',
      direccion: 'Av. Amazonas N34-120, Quito', obligacionesPendientes: 2, totalComprobantes: 84
    },
    {
      id: 'demo-2', ruc: '0992384729001',
      razonSocial: 'DISTRIBUIDORA DE ALIMENTOS DEL PACÍFICO CÍA. LTDA.',
      nombreComercial: 'DISALPAC', regimen: 'RIMPE Emprendedor',
      telefono: '0991122334', email: 'contabilidad@disalpac.com',
      representanteLegal: 'Lcda. María Fernanda Cruz',
      direccion: 'Km 10.5 Vía a la Costa, Guayaquil', obligacionesPendientes: 1, totalComprobantes: 142
    },
    {
      id: 'demo-3', ruc: '1718293847001',
      razonSocial: 'MORA SILVA JORGE ENRIQUE', nombreComercial: 'CONSULTORÍA MORA',
      regimen: 'RIMPE Negocio Popular', telefono: '0983344556',
      email: 'jorge.mora@gmail.com', representanteLegal: 'Jorge Mora',
      direccion: 'Calle Sucre 14-22, Cuenca', obligacionesPendientes: 0, totalComprobantes: 29
    }
  ];

  const displayVencimientos: VencimientoMobile[] = vencimientos.length > 0 ? vencimientos : [
    {
      id: 'venc-1', empresaId: 'demo-1',
      empresaNombre: 'CORPORACIÓN TECNOLÓGICA DEL VALLE S.A.S.',
      ruc: '1792348592001', tipoObligacion: 'IVA Mensual',
      periodo: '2026-08', fechaLimite: '2026-09-16', novenoDigito: '4', estado: 'pendiente'
    },
    {
      id: 'venc-2', empresaId: 'demo-1',
      empresaNombre: 'CORPORACIÓN TECNOLÓGICA DEL VALLE S.A.S.',
      ruc: '1792348592001', tipoObligacion: 'Retenciones en la Fuente',
      periodo: '2026-08', fechaLimite: '2026-09-16', novenoDigito: '4', estado: 'pendiente'
    },
    {
      id: 'venc-3', empresaId: 'demo-2',
      empresaNombre: 'DISTRIBUIDORA DE ALIMENTOS DEL PACÍFICO',
      ruc: '0992384729001', tipoObligacion: 'Anexo Transaccional ATS',
      periodo: '2026-08', fechaLimite: '2026-09-22', novenoDigito: '7', estado: 'pendiente'
    }
  ];

  if (!user) return <LoginScreen onLoginSuccess={setUser} />;

  const urgentCount = displayVencimientos.filter(v => v.estado === 'pendiente').length;
  const pendingApprovalsCount = solicitudes.filter(s => s.estado === 'pendiente').length;

  return (
    <div className="mobile-container">
      <Header
        user={user}
        onOpenProfile={() => setIsProfileOpen(true)}
        onOpenSeniorAgent={() => setIsSeniorAgentOpen(true)}
        isSyncing={isSyncing}
      />

      <main style={{ flex: 1 }}>
        {activeTab === 'inicio' && (
          <HomeScreen
            user={user}
            empresas={displayEmpresas}
            vencimientos={displayVencimientos}
            escaneos={escaneos}
            pendingApprovalsCount={pendingApprovalsCount}
            onNavigate={setActiveTab}
            onOpenProfile={() => setIsProfileOpen(true)}
          />
        )}

        {activeTab === 'clientes' && (
          <ClientsScreen
            user={user}
            empresas={displayEmpresas}
            onOpenArchivero={(empId) => {
              setSelectedEmpresaIdForModule(empId);
              setActiveTab('archivero');
            }}
            onOpenConciliacion={(empId) => {
              setSelectedEmpresaIdForModule(empId);
              setActiveTab('conciliacion');
            }}
          />
        )}

        {activeTab === 'scanner' && (
          <ScannerScreen
            user={user}
            empresas={displayEmpresas}
            onScanComplete={() => setActiveTab('inicio')}
          />
        )}

        {activeTab === 'calendario' && (
          <CalendarScreen
            user={user}
            vencimientos={displayVencimientos}
            empresas={displayEmpresas}
          />
        )}

        {activeTab === 'actividad' && (
          <ActivityScreen
            user={user}
            actividad={actividad}
            escaneos={escaneos}
          />
        )}

        {activeTab === 'conciliacion' && (
          <ConciliacionScreen
            user={user}
            empresas={displayEmpresas}
            initialEmpresaId={selectedEmpresaIdForModule}
            onBack={() => setActiveTab('inicio')}
          />
        )}

        {activeTab === 'archivero' && (
          <ArchiveroScreen
            user={user}
            empresas={displayEmpresas}
            initialEmpresaId={selectedEmpresaIdForModule}
            onBack={() => setActiveTab('inicio')}
          />
        )}

        {activeTab === 'aprobaciones' && (
          <ApprovalsScreen
            despachoCode={user.despachoCode}
            solicitudes={solicitudes}
            onBack={() => setActiveTab('inicio')}
          />
        )}
      </main>

      <BottomNav
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        pendingCount={urgentCount}
        pendingApprovalsCount={pendingApprovalsCount}
      />

      {user && (
        <UserProfileModal
          user={user}
          isOpen={isProfileOpen}
          onClose={() => setIsProfileOpen(false)}
          onUpdateUser={updated => setUser(updated)}
          onLogout={handleLogout}
          scansCount={escaneos.length}
          empresasCount={displayEmpresas.length}
        />
      )}

      {/* Modal Agente Senior IA Móvil */}
      <SeniorAgentMobileModal
        isOpen={isSeniorAgentOpen}
        onClose={() => setIsSeniorAgentOpen(false)}
        empresas={displayEmpresas}
        activeEmpresaId={selectedEmpresaIdForModule}
      />
    </div>
  );
};
