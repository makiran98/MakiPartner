import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { useDBSync } from '../hooks/useDBSync';

interface LanP2PContextType {
  wsClient: WebSocket | null;
  isConnected: boolean;
  hostIp: string;
  inviteToken: string;
  setHostIp: (ip: string) => void;
  setInviteToken: (token: string) => void;
  inheritedPlan: string | null;
  connectToHost: (hostAddress?: string, token?: string) => void;
  disconnectFromHost: () => void;
}

const LanP2PContext = createContext<LanP2PContextType>({} as LanP2PContextType);
export const useLanP2P = () => useContext(LanP2PContext);

// ─── Helper: parsear y construir URL de WebSocket ──────────────────────────
export function parseTunnelOrHost(input: string): { wsUrl: string; cleanHost: string } | null {
  let clean = (input || '').trim().toLowerCase()
  if (!clean) return null

  // Quitar prefijos de protocolo http://, https://, ws://, wss://
  clean = clean.replace(/^(https?|wss?):\/\//i, '')
  // Quitar rutas y trailing slashes
  clean = clean.split('/')[0].trim()

  if (!clean) return null

  // 1. IP local o LAN (con o sin puerto)
  if (/^(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}|localhost)(:\d+)?$/.test(clean)) {
    const wsUrl = clean.includes(':') ? `ws://${clean}` : `ws://${clean}:7432`
    return { wsUrl, cleanHost: clean }
  }

  // 2. Dominio localhost.run completo (ej: d1c8721d50c967.lhr.life)
  if (clean.includes('.lhr.life')) {
    const hostOnly = clean.replace(/^(https?|wss?):\/\//i, '').split('/')[0]
    return { wsUrl: `wss://${hostOnly}`, cleanHost: hostOnly }
  }

  // 3. Código corto localhost.run (alfanumérico 10-25 chars sin puntos)
  if (/^[a-z0-9]{10,25}$/i.test(clean) && !clean.includes('.')) {
    return { wsUrl: `wss://${clean}.lhr.life`, cleanHost: `${clean}.lhr.life` }
  }

  // 4. Dominio Cloudflare completo (ej: xxxx.trycloudflare.com)
  if (clean.includes('.trycloudflare.com')) {
    const hostOnly = clean.replace(/^(https?|wss?):\/\//i, '').split('/')[0]
    return { wsUrl: `wss://${hostOnly}`, cleanHost: hostOnly }
  }

  // 5. Código corto Cloudflare con guiones (ej: xxxx-yyyy-zzzz)
  if (/^[a-z0-9]+(-[a-z0-9]+)+$/i.test(clean) && !clean.includes('.')) {
    return { wsUrl: `wss://${clean}.trycloudflare.com`, cleanHost: `${clean}.trycloudflare.com` }
  }

  // 6. Dominio genérico con punto (ej: mi-servidor.com o túnel personalizado)
  if (clean.includes('.')) {
    return { wsUrl: `wss://${clean}`, cleanHost: clean }
  }

  return null
}

function buildWsUrl(hostInput: string): string {
  const parsed = parseTunnelOrHost(hostInput)
  if (parsed) return parsed.wsUrl
  const clean = hostInput.trim().toLowerCase()
  return clean.includes(':') ? `ws://${clean}` : `ws://${clean}:7432`
}

export function LanP2PProvider({ children }: { children: ReactNode }) {
  const { currentUser, isHost } = useAuth();
  const [wsClient, setWsClient] = useState<WebSocket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [hostIp, setHostIp] = useState(localStorage.getItem('maki_lan_ip') || '');
  const [inviteToken, setInviteToken] = useState(localStorage.getItem('maki_lan_token') || '');
  const [inheritedPlan, setInheritedPlan] = useState<string | null>(null);

  const isElectron = typeof window !== 'undefined' && !!(window as any).makiElectron?.system;

  useEffect(() => {
    localStorage.setItem('maki_lan_ip', hostIp);
  }, [hostIp]);

  useEffect(() => {
    localStorage.setItem('maki_lan_token', inviteToken);
  }, [inviteToken]);

  // Invocar la sincronización de DB usando este wsClient
  useDBSync(isHost, currentUser, wsClient);

  const connectToHost = async (hostAddressOverride?: string, tokenOverride?: string) => {
    const targetHost = (hostAddressOverride || hostIp).trim();
    const targetToken = (tokenOverride || inviteToken).trim();
    if (!targetHost || !targetToken || !currentUser || isHost) {
      return;
    }
    if (hostAddressOverride) setHostIp(targetHost);
    if (tokenOverride) setInviteToken(targetToken);

    let deviceId = localStorage.getItem('maki_p2p_device_id') || ('web-' + crypto.randomUUID());
    localStorage.setItem('maki_p2p_device_id', deviceId);
    if (isElectron && (window as any).makiElectron.system) {
      deviceId = await (window as any).makiElectron.system.getMachineId();
    }

    const wsUrl = buildWsUrl(targetHost)
    console.log('[LanP2P] Conectando a:', wsUrl)
    const ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      const authMsg: Record<string, string> = { 
        type: 'auth', 
        token: targetToken,
        userId: currentUser.id, 
        userName: currentUser.nombre, 
        role: currentUser.role,
        deviceId
      };
      ws.send(JSON.stringify(authMsg));
    };

    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === 'auth_ok') {
          setIsConnected(true);
          
          // HERENCIA DE LICENCIA PRO
          if (msg.licenseStatus === 'active' && msg.licensePlan) {
            setInheritedPlan(msg.licensePlan);
            console.log(`[LanP2P] Licencia ${msg.licensePlan} heredada temporalmente del Jefe.`);
          }

          localStorage.removeItem('maki_lan_token');
          setInviteToken('');
          window.dispatchEvent(new CustomEvent('p2p_permissions', { detail: msg.permissions || {} }));
          if (msg.permissions?.canSyncDatabase) {
            ws.send(JSON.stringify({ type: 'db_sync_request' }));
            console.log('[LanP2P] Conectado. Sincronización autorizada.');
          } else {
            console.log('[LanP2P] Conectado; el administrador aún no autorizó la sincronización de datos.');
          }
        } else if (msg.type === 'auth_failed') {
          const reason = msg.reason === 'TOKEN_INVALID' ? 'Invitación incorrecta o expirada' :
            msg.reason === 'DEVICE_PENDING_APPROVAL' ? 'El dispositivo quedó pendiente de aprobación en la computadora principal' :
            msg.reason === 'OPEN_AUTH_DISABLED' ? 'La autenticación abierta está deshabilitada; usa una invitación temporal' :
            'Dispositivo no autorizado';
          alert('Error de conexión: ' + reason);
          ws.close();
        }
      } catch (err) {
        console.error('Error WS Client:', err);
      }
    };

    ws.onclose = () => {
      setIsConnected(false);
      setWsClient(null);
      setInheritedPlan(null);
      window.dispatchEvent(new Event('lan_p2p_disconnected'));
    };

    setWsClient(ws);
  };

  const disconnectFromHost = () => {
    if (wsClient) {
      wsClient.close();
      setWsClient(null);
      setIsConnected(false);
    }
  };

  return (
    <LanP2PContext.Provider value={{ wsClient, isConnected, hostIp, inviteToken, inheritedPlan, setHostIp, setInviteToken, connectToHost, disconnectFromHost }}>
      {children}
    </LanP2PContext.Provider>
  );
}

