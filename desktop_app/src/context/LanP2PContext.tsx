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
  connectToHost: () => void;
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

  const connectToHost = async () => {
    if (!hostIp.trim() || !inviteToken.trim() || !currentUser || isHost) {
      return;
    }

    let deviceId = 'web-' + Date.now();
    if (isElectron && (window as any).makiElectron.system) {
      deviceId = await (window as any).makiElectron.system.getMachineId();
    }

    const wsUrl = buildWsUrl(hostIp)
    console.log('[LanP2P] Conectando a:', wsUrl)
    const ws = new WebSocket(wsUrl);
    const isOpenToken = inviteToken.trim().toUpperCase() === 'OPEN'

    ws.onopen = () => {
      const authMsg: Record<string, string> = { 
        type: 'auth', 
        token: inviteToken.trim().toUpperCase(),
        userId: currentUser.id, 
        userName: currentUser.nombre, 
        role: currentUser.role,
        deviceId
      };
      // Si es conexión por PIN (token OPEN), incluir el PIN del usuario
      if (isOpenToken && currentUser.pin) {
        authMsg.pin = currentUser.pin;
      }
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

          // Pedir sincronización completa de BD inmediatamente
          ws.send(JSON.stringify({ type: 'db_sync_request' }));
          console.log('[LanP2P] Conectado. Solicitando sincronización de base de datos...');
        } else if (msg.type === 'auth_failed') {
          alert('Error de conexión: ' + (msg.reason === 'TOKEN_INVALID' ? 'Token incorrecto o expirado' : 'Dispositivo no autorizado'));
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

