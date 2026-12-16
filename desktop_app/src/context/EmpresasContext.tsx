import { createContext, useContext, useState, useEffect, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, inicializarDB } from '../db/database'
import type { EmpresaEntity } from '../db/database'

import { useAuth } from './AuthContext'
import { EmpresaSchema } from '../schemas/empresaSchema'

// ─── Tipos ────────────────────────────────────────────────────────────────────
// Alias para mantener compatibilidad con el código existente
export type Empresa = EmpresaEntity;

// ─── Contexto ─────────────────────────────────────────────────────────────────
interface EmpresasContextType {
  empresas: Empresa[]
  activeEmpresaId: number | null
  setActiveEmpresaId: (id: number | null) => void
  addEmpresa: (e: Omit<Empresa, 'id'>) => Promise<void>
  updateEmpresa: (e: Empresa) => Promise<void>
  removeEmpresa: (id: number) => Promise<void>
  toggleLock: (id: number) => Promise<void>
  isLoading: boolean
}

const EmpresasContext = createContext<EmpresasContextType | undefined>(undefined)

// ─── Helper: enviar mutación al Jefe por cualquier canal activo (Bridge/P2P/WS) ───
function sendMutationToHost(action: 'put' | 'add' | 'delete', obj: any, key?: any, senderId?: string) {
  const mutation = { table: 'empresas', action, obj, key, senderId }
  let sent = false

  // 1. Canal Universal: MakiBridge MQTT
  try {
    window.dispatchEvent(new CustomEvent('bridge-send-mutation', { detail: mutation }))
    sent = true
  } catch (err) {
    console.warn('[Empresas] Error enviando via bridge-send-mutation:', err)
  }

  // 2. Canal Electron Host (si es el Jefe, retransmitir por IPC a los clientes del túnel y bridge)
  try {
    const p2pApi = (window as any).makiElectron?.p2p
    if (p2pApi?.broadcastLocalDbMutation) {
      p2pApi.broadcastLocalDbMutation(mutation).catch(() => {})
      sent = true
    }
  } catch {}

  // 3. Canal LAN: WebSocket
  const ws = (window as any).globalWSClient
  if (ws && ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify({ type: 'db_mutation', mutation }))
      sent = true
    } catch {}
  }

  // 3. Canal P2P: WebRTC
  const conn = (window as any).globalP2PConn
  if (conn && conn.open) {
    try {
      conn.send({ type: 'db_mutation', mutation })
      sent = true
    } catch {}
  }

  return sent
}

export function EmpresasProvider({ children }: { children: ReactNode }) {
  const { currentUser, isHost } = useAuth()

  // Inicializamos la BD la primera vez
  useEffect(() => {
    inicializarDB();
  }, []);

  // useLiveQuery se suscribe automáticamente a los cambios de db.empresas
  const rawEmpresas = useLiveQuery(() => db.empresas.toArray()) || [];
  const empresas = currentUser
    ? currentUser.role === 'jefe'
      ? rawEmpresas
      : rawEmpresas.filter(empresa => (currentUser.empresasAsignadas || []).some(id => String(id) === String(empresa.id)))
    : [];
  // isLoading: verdadero sólo mientras useLiveQuery todavía no ha resuelto su primera promesa
  // (rawEmpresas será undefined antes de resolver, y [] después)
  const isLoading = currentUser ? (rawEmpresas as any) === undefined : false;

  const [activeEmpresaId, setActiveEmpresaId] = useState<number | null>(null);
  const assignedCompanyKey = (currentUser?.empresasAsignadas || []).join('|')

  const selectActiveEmpresa = (id: number | null) => {
    if (id === null) {
      setActiveEmpresaId(null)
      return
    }
    if (empresas.some(empresa => empresa.id === id)) setActiveEmpresaId(id)
  }

  // Si se cierra la sesión, limpiar selección activa inmediatamente
  useEffect(() => {
    if (!currentUser) {
      setActiveEmpresaId(null)
    }
  }, [currentUser])

  // Auto-seleccionar la primera empresa cuando carguen los datos si no hay ninguna seleccionada o la actual fue eliminada
  useEffect(() => {
    if (empresas.length > 0) {
      if (activeEmpresaId === null || !empresas.some(e => e.id === activeEmpresaId)) {
        setActiveEmpresaId(empresas[0].id!);
      }
    } else if (empresas.length === 0 && activeEmpresaId !== null) {
      setActiveEmpresaId(null);
    }
  }, [empresas, activeEmpresaId]);

  // Manejo de eventos de sincronización de BD sin forzar reseteos visuales molestos
  useEffect(() => {
    const handleDbSynced = () => {
      console.log('[Empresas] db_synced — sincronización completada');
    }
    const handleDbReload = async () => {
      console.log('[Empresas] maki_db_reload — datos actualizados');
    }
    window.addEventListener('db_synced', handleDbSynced)
    window.addEventListener('maki_db_reload', handleDbReload)
    return () => {
      window.removeEventListener('db_synced', handleDbSynced)
      window.removeEventListener('maki_db_reload', handleDbReload)
    }
  }, [])

  // ─── Restauración desde SQLite (sólo al montar, una única vez) ──────────────
  // Asegura que las empresas jamás se pierdan ni se borren al cerrar sesión.
  // Restaurar después de autenticar: SQLite limita la respuesta a la cartera del usuario.
  useEffect(() => {
    if (!currentUser) return
    let cancelled = false
    async function restoreFromSQLite() {
      try {
        const electronDB = (window as any).makiElectron?.db;
        if (!electronDB?.getEmpresas) return;

        // Verificar si Dexie ya tiene datos antes de intentar restaurar
        const dexieCount = await db.empresas.count();
        const sqliteList = await electronDB.getEmpresas();
        if (!Array.isArray(sqliteList) || sqliteList.length === 0) return;
        if (cancelled) return;

        // Si Dexie ya tiene la misma cantidad o más, omitir (datos ya presentes)
        if (dexieCount >= sqliteList.length) return;

        const currentDexie = await db.empresas.toArray();
        const dexieRucs = new Set(currentDexie.map(e => (e.ruc || '').trim()));
        const dexieIds = new Set(currentDexie.map(e => String(e.id)));

        for (const item of sqliteList) {
          if (cancelled) break;
          const ruc = (item.ruc || '').trim();
          const idMatch = dexieIds.has(String(item.id));
          const rucMatch = ruc && dexieRucs.has(ruc);

          if (!idMatch && !rucMatch) {
            console.log('[Empresas] Restaurando empresa desde SQLite permanente a Dexie:', item.nombre);
            const entity = {
              id: Number(item.id) || Date.now() + Math.floor(Math.random() * 1000),
              nombre: item.nombre || 'Empresa',
              ruc: item.ruc || '',
              tipo: item.tipo || 'cliente',
              sector: item.sector || '',
              categoriaNegocio: item.categoriaNegocio || 'Sociedad',
              responsable: item.responsable || item.contacto || '',
              email: item.email || '',
              telefono: item.telefono || '',
              ciudad: item.ciudad || item.direccion || '',
              fechaInicio: item.fechaInicio || new Date().toISOString().split('T')[0],
              estado: item.estado || 'Al día',
              salud: item.salud ?? 100,
              pendientes: item.pendientes ?? 0,
              completados: item.completados ?? 0,
              ultimaActividad: item.ultimaActividad || 'Ahora',
              regimen: item.regimen || 'Régimen General',
              obligadoContabilidad: Boolean(item.obligadoContabilidad),
              responsabilidadesTributarias: item.responsabilidadesTributarias,
              esContribuyenteEspecial: item.esContribuyenteEspecial ?? null,
              esAgenteRetencion: item.esAgenteRetencion ?? null,
              esSectorPublico: item.esSectorPublico ?? null,
              domicilioGalapagos: item.domicilioGalapagos ?? null,
              is_locked: item.is_locked ? 1 : 0
            };
            await db.empresas.put(entity as any);
          }
        }
      } catch (err) {
        console.warn('[Empresas] Error en restauración de empresas desde SQLite:', err);
      }
    }

    // Esperar 500ms para no interferir con el arranque inicial del renderer
    const timer = setTimeout(() => { restoreFromSQLite() }, 500)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [currentUser?.id, currentUser?.role, assignedCompanyKey]);

  // ─── Funciones de escritura: soporta tanto Empleado como Jefe ────
  const addEmpresa = async (e: Omit<Empresa, 'id'>) => {
    if (currentUser?.role !== 'jefe') throw new Error('Solo el Jefe del despacho puede crear empresas en la cartera.')
    try {
      const id = (e as any).id || Date.now();
      const entity = { ...e, id };
      const validated = EmpresaSchema.parse(entity);

      // Si es Empleado (no es host): enviar al Jefe y aplicar optimista localmente
      if (!isHost || currentUser?.role !== 'jefe') {
        sendMutationToHost('add', validated, id, currentUser?.id);
        try {
          await db.empresas.put(validated as Empresa);
          const { sembrarCalendarioFiscal } = await import('../services/calendarioAutoSeeder')
          const tieneEmpleados = await db.empleadosCliente.where('estado').equals('Activo').count() > 0
          await sembrarCalendarioFiscal(
            String(id),
            validated.ruc || '0000000001',
            validated.nombre,
            new Date().getFullYear(),
            tieneEmpleados,
            validated.responsabilidadesTributarias
          )
          window.dispatchEvent(new CustomEvent('calendario_fiscal_refresh', { detail: { empresaId: id, ruc: validated.ruc } }))
        } catch (dexieErr) {
          console.warn('[Empresas] Guardado optimista local en Dexie:', dexieErr);
        }
        return;
      }

      // Si es el Jefe: escribir directamente en Dexie y en SQLite si está disponible
      await db.empresas.put(validated as Empresa);

      // 📅 Auto-sembrar Calendario Fiscal con todos los vencimientos del año
      try {
        const { sembrarCalendarioFiscal } = await import('../services/calendarioAutoSeeder')
        const tieneEmpleados = await db.empleadosCliente.where('estado').equals('Activo').count() > 0
        await sembrarCalendarioFiscal(
          String(id),
          validated.ruc || '0000000001',
          validated.nombre,
          new Date().getFullYear(),
          tieneEmpleados,
          validated.responsabilidadesTributarias
        )
      } catch (calErr) {
        console.warn('[Empresas] Error sembrando calendario fiscal:', calErr)
      }

      const electronDB = (window as any).makiElectron?.db;
      if (electronDB?.addEmpresa) {
        try {
          await electronDB.addEmpresa(validated);
        } catch (sqlErr) {
          console.warn('[Empresas] Guardado en SQLite (Jefe):', sqlErr);
        }
      }
      // Broadcast en tiempo real a todos los empleados conectados
      sendMutationToHost('put', validated, validated.id, currentUser?.id);
    } catch (err: any) {
      alert("Error al registrar empresa: " + (err.errors?.[0]?.message || err.message));
      throw err;
    }
  }

  const updateEmpresa = async (e: Empresa) => {
    if (currentUser?.role !== 'jefe' && !(currentUser?.empresasAsignadas || []).some(id => String(id) === String(e.id))) {
      throw new Error('No tienes autorización para modificar esta empresa.')
    }
    if (e.id !== undefined) {
      try {
        const validated = EmpresaSchema.parse(e);
        if (!isHost || currentUser?.role !== 'jefe') {
          sendMutationToHost('put', validated, e.id, currentUser?.id);
          try {
            await db.empresas.put(validated as Empresa);
            const { sembrarCalendarioFiscal } = await import('../services/calendarioAutoSeeder')
            const tieneEmpleados = await db.empleadosCliente.where('estado').equals('Activo').count() > 0
            await sembrarCalendarioFiscal(
              String(e.id),
              validated.ruc || '0000000001',
              validated.nombre,
              new Date().getFullYear(),
              tieneEmpleados,
              validated.responsabilidadesTributarias
            )
            window.dispatchEvent(new CustomEvent('calendario_fiscal_refresh', { detail: { empresaId: e.id, ruc: validated.ruc } }))
          } catch (dexieErr) {
            console.warn('[Empresas] Guardado optimista local en Dexie:', dexieErr);
          }
          return;
        }

        await db.empresas.put(validated as Empresa);

        // 📅 Auto-actualizar Calendario Fiscal con todos los vencimientos del año
        try {
          const { sembrarCalendarioFiscal } = await import('../services/calendarioAutoSeeder')
          const tieneEmpleados = await db.empleadosCliente.where('estado').equals('Activo').count() > 0
          await sembrarCalendarioFiscal(
            String(e.id),
            validated.ruc || '0000000001',
            validated.nombre,
            new Date().getFullYear(),
            tieneEmpleados,
            validated.responsabilidadesTributarias
          )
          window.dispatchEvent(new CustomEvent('calendario_fiscal_refresh', { detail: { empresaId: e.id, ruc: validated.ruc } }))
        } catch (calErr) {
          console.warn('[Empresas] Error actualizando calendario fiscal:', calErr)
        }

        const electronDB = (window as any).makiElectron?.db;
        if (electronDB?.updateEmpresa) {
          try {
            await electronDB.updateEmpresa(String(e.id), validated);
          } catch (sqlErr) {
            console.warn('[Empresas] Actualización en SQLite (Jefe):', sqlErr);
          }
        }
        // Broadcast en tiempo real a todos los empleados conectados
        sendMutationToHost('put', validated, e.id, currentUser?.id);
      } catch (err: any) {
        alert("Error al actualizar empresa: " + (err.errors?.[0]?.message || err.message));
        throw err;
      }
    }
  }

  const removeEmpresa = async (id: number) => {
    if (currentUser?.role !== 'jefe') throw new Error('Solo el Jefe del despacho puede retirar empresas de la cartera.')
    if (!isHost || currentUser?.role !== 'jefe') {
      sendMutationToHost('delete', null, id, currentUser?.id);
      try { await db.empresas.delete(id) } catch {}
      if (activeEmpresaId === id) setActiveEmpresaId(null);
      return;
    }

    await db.empresas.delete(id);
    const electronDB = (window as any).makiElectron?.db;
    if (electronDB?.deleteEmpresa) {
      try {
        await electronDB.deleteEmpresa(String(id));
      } catch (sqlErr) {
        console.warn('[Empresas] Eliminación en SQLite:', sqlErr);
      }
    }
    // Broadcast en tiempo real a todos los empleados conectados
    sendMutationToHost('delete', null, id, currentUser?.id);
    if (activeEmpresaId === id) {
      setActiveEmpresaId(null);
    }
  }

  const toggleLock = async (id: number) => {
    if (currentUser?.role !== 'jefe') throw new Error('Solo el Jefe del despacho puede bloquear o desbloquear empresas.')
    const emp = await db.empresas.get(id);
    if (emp) {
      const updated = { ...emp, is_locked: emp.is_locked === 1 ? 0 : 1 }
      if (!isHost || currentUser?.role !== 'jefe') {
        sendMutationToHost('put', updated, id, currentUser?.id);
        try { await db.empresas.update(id, { is_locked: updated.is_locked }) } catch {}
        return;
      }
      await db.empresas.update(id, { is_locked: updated.is_locked });
      sendMutationToHost('put', updated, id, currentUser?.id);
    }
  }

  return (
    <EmpresasContext.Provider value={{ 
      empresas, 
      activeEmpresaId, 
      setActiveEmpresaId: selectActiveEmpresa, 
      addEmpresa, 
      updateEmpresa, 
      removeEmpresa,
      toggleLock,
      isLoading
    }}>
      {children}
    </EmpresasContext.Provider>
  )
}

export function useEmpresas() {
  const ctx = useContext(EmpresasContext)
  if (!ctx) throw new Error('useEmpresas must be used within EmpresasProvider')
  return ctx
}

