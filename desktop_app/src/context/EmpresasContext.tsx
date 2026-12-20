import { createContext, useContext, useState, useEffect, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, inicializarDB } from '../db/database'
import type { EmpresaEntity } from '../db/database'

import { useAuth } from './AuthContext'
import { EmpresaSchema } from '../schemas/empresaSchema'
import { obtenerEmpresasFaltantesDeDexie } from './empresaRestore'
import { buscarEmpresaDuplicadaPorRuc } from '../services/empresaScope'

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

  // Web conserva la suscripción Dexie. En Electron, SQLite es la fuente de lectura
  // autoritativa y se refresca ante cambios locales o sincronizados.
  const isDesktop = !!(window as any).makiElectron?.isElectron;
  const dexieEmpresas = useLiveQuery(() => db.empresas.toArray());
  const [sqliteEmpresas, setSqliteEmpresas] = useState<Empresa[] | undefined>(undefined);

  useEffect(() => {
    if (!isDesktop) return;
    let cancelled = false;
    const reloadFromSQLite = async () => {
      try {
        const api = (window as any).makiElectron?.db;
        if (typeof api?.getEmpresas !== 'function') throw new Error('SQLITE_COMPANY_READ_UNAVAILABLE');
        const rows = await api.getEmpresas();
        if (!cancelled) setSqliteEmpresas(Array.isArray(rows) ? rows as Empresa[] : []);
      } catch (error) {
        console.warn('[Empresas] No se pudo leer la cartera desde SQLite:', error);
      }
    };
    void reloadFromSQLite();
    window.addEventListener('maki_db_reload', reloadFromSQLite);
    window.addEventListener('db_synced', reloadFromSQLite);
    return () => {
      cancelled = true;
      window.removeEventListener('maki_db_reload', reloadFromSQLite);
      window.removeEventListener('db_synced', reloadFromSQLite);
    };
  }, [isDesktop, currentUser?.id]);

  const rawEmpresas = isDesktop ? sqliteEmpresas : dexieEmpresas;
  const empresasAsignadas = new Set((currentUser?.empresasAsignadas || []).map(String));
  // El empleado solo ve las empresas cuya asignación fue autenticada por el host.
  // El jefe conserva acceso a todo el catálogo del despacho.
  const empresas = currentUser
    ? (rawEmpresas ?? []).filter(empresa => isHost || empresasAsignadas.has(String(empresa.id)))
    : [];
  // Conservar undefined hasta que Dexie responda: usar `|| []` aquí ocultaba la carga inicial.
  const isLoading = currentUser ? rawEmpresas === undefined : false;

  const [activeEmpresaId, setActiveEmpresaId] = useState<number | null>(null);

  const selectActiveEmpresa = (id: number | null) => {
    if (id === null) { setActiveEmpresaId(null); return }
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
  // La cantidad total no demuestra que Dexie contenga las mismas empresas:
  // se comparan IDs persistentes e identificadores fiscales, no solo conteos.
  useEffect(() => {
    let cancelled = false
    async function restoreFromSQLite() {
      try {
        const electronDB = (window as any).makiElectron?.db
        if (!electronDB?.getEmpresas) return

        const sqliteList = await electronDB.getEmpresas()
        if (!Array.isArray(sqliteList) || sqliteList.length === 0 || cancelled) return

        const assignedIds = new Set((currentUser?.empresasAsignadas || []).map(String))
        const empresasRestaurables = isHost
          ? sqliteList
          : sqliteList.filter((empresa: Empresa) => assignedIds.has(String(empresa.id)))
        const currentDexie = await db.empresas.toArray()
        if (cancelled) return

        const missing = obtenerEmpresasFaltantesDeDexie(empresasRestaurables, currentDexie)
        for (const entity of missing) {
          if (cancelled) break
          await db.empresas.add(entity)
        }
        if (missing.length > 0) {
          console.info(`[Empresas] Restauradas ${missing.length} empresas faltantes desde SQLite.`)
        }
      } catch (err) {
        console.warn('[Empresas] Error en restauración de empresas desde SQLite:', err)
      }
    }

    const timer = setTimeout(() => { void restoreFromSQLite() }, 500)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [currentUser?.id, isHost, currentUser?.empresasAsignadas])

  // ─── Funciones de escritura: soporta tanto Empleado como Jefe ────
  const addEmpresa = async (e: Omit<Empresa, 'id'>) => {
    if (currentUser?.role !== 'jefe') throw new Error('Solo el Jefe del despacho puede crear empresas en la cartera.')
    try {
      const id = (e as any).id || Date.now();
      const entity = { ...e, id };
      const validated = EmpresaSchema.parse(entity);
      const duplicada = buscarEmpresaDuplicadaPorRuc(await db.empresas.toArray(), validated.ruc, id);
      if (duplicada) throw new Error('Ya existe otra empresa registrada con ese RUC. Revisa el identificador fiscal antes de guardar.');

      // Si es Empleado (no es host): enviar al Jefe y aplicar optimista localmente
      if (!isHost || currentUser?.role !== 'jefe') {
        sendMutationToHost('add', validated, id, currentUser?.id);
        try {
          await db.empresas.put(validated as Empresa);
          const { sembrarCalendarioFiscal } = await import('../services/calendarioAutoSeeder')
          const tieneEmpleados = await db.empleadosCliente.where('empresaId').equals(String(id)).and(empleado => empleado.estado === 'Activo').count() > 0
          await sembrarCalendarioFiscal(
            String(id),
            validated.ruc || '',
            validated.nombre,
            new Date().getFullYear(),
            tieneEmpleados,
            validated.responsabilidadesTributarias,
            validated.feriadosLocales || [],
            validated.fuenteFeriadosLocales || ''
          )
          window.dispatchEvent(new CustomEvent('calendario_fiscal_refresh', { detail: { empresaId: id, ruc: validated.ruc } }))
        } catch (dexieErr) {
          console.warn('[Empresas] Guardado optimista local en Dexie:', dexieErr);
        }
        return;
      }

      // En Electron SQLite es la fuente primaria. Dexie queda como espejo
      // de compatibilidad temporal mientras terminan de migrarse sus consumidores.
      const electronDB = (window as any).makiElectron?.db;
      const isDesktop = !!(window as any).makiElectron?.isElectron;
      if (isDesktop && !electronDB?.addEmpresa) {
        throw new Error('SQLITE_COMPANY_WRITE_UNAVAILABLE');
      }
      if (electronDB?.addEmpresa) await electronDB.addEmpresa(validated);
      await db.empresas.put(validated as Empresa);

      // 📅 Auto-sembrar Calendario Fiscal con todos los vencimientos del año
      try {
        const { sembrarCalendarioFiscal } = await import('../services/calendarioAutoSeeder')
        const tieneEmpleados = await db.empleadosCliente.where('empresaId').equals(String(id)).and(empleado => empleado.estado === 'Activo').count() > 0
        await sembrarCalendarioFiscal(
          String(id),
          validated.ruc || '',
          validated.nombre,
          new Date().getFullYear(),
          tieneEmpleados,
          validated.responsabilidadesTributarias,
            validated.feriadosLocales || [],
            validated.fuenteFeriadosLocales || ''
        )
      } catch (calErr) {
        console.warn('[Empresas] Error sembrando calendario fiscal:', calErr)
      }

      // Broadcast en tiempo real a todos los empleados conectados
      sendMutationToHost('put', validated, validated.id, currentUser?.id);
      window.dispatchEvent(new Event('maki_db_reload'));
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
        const existing = await db.empresas.get(e.id)
        if (!existing) throw new Error('La empresa ya no existe en la cartera local.')
        const employeeFields = new Set([
          'sector', 'responsable', 'email', 'telefono', 'ciudad', 'regimen',
          'categoriaNegocio', 'obligadoContabilidad', 'estado', 'salud',
          'pendientes', 'completados', 'ultimaActividad', 'notas',
          'responsabilidadesTributarias', 'esContribuyenteEspecial', 'esAgenteRetencion',
          'esSectorPublico', 'domicilioGalapagos', 'feriadosLocales',
          'fuenteFeriadosLocales', 'provincia', 'canton'
        ])
        const safeInput = currentUser?.role === 'jefe'
          ? e
          : { ...existing, ...Object.fromEntries(Object.entries(e).filter(([key]) => employeeFields.has(key))) }
        const validated = EmpresaSchema.parse(safeInput)
        const duplicada = buscarEmpresaDuplicadaPorRuc(await db.empresas.toArray(), validated.ruc, e.id);
        if (duplicada) throw new Error('Ya existe otra empresa registrada con ese RUC. Revisa el identificador fiscal antes de guardar.');
        if (!isHost || currentUser?.role !== 'jefe') {
          sendMutationToHost('put', validated, e.id, currentUser?.id);
        window.dispatchEvent(new Event('maki_db_reload'));
          try {
            await db.empresas.put(validated as Empresa);
            const { sembrarCalendarioFiscal } = await import('../services/calendarioAutoSeeder')
            const tieneEmpleados = await db.empleadosCliente.where('empresaId').equals(String(e.id)).and(empleado => empleado.estado === 'Activo').count() > 0
            await sembrarCalendarioFiscal(
              String(e.id),
              validated.ruc || '',
              validated.nombre,
              new Date().getFullYear(),
              tieneEmpleados,
              validated.responsabilidadesTributarias,
            validated.feriadosLocales || [],
            validated.fuenteFeriadosLocales || ''
            )
            window.dispatchEvent(new CustomEvent('calendario_fiscal_refresh', { detail: { empresaId: e.id, ruc: validated.ruc } }))
          } catch (dexieErr) {
            console.warn('[Empresas] Guardado optimista local en Dexie:', dexieErr);
          }
          return;
        }

        // En Electron, confirmar primero la escritura autoritativa en SQLite.
        // Si falla, no se modifica el espejo Dexie ni se informa éxito al usuario.
        const electronDB = (window as any).makiElectron?.db;
        const isDesktop = !!(window as any).makiElectron?.isElectron;
        if (isDesktop && !electronDB?.updateEmpresa) {
          throw new Error('SQLITE_COMPANY_WRITE_UNAVAILABLE');
        }
        if (electronDB?.updateEmpresa) await electronDB.updateEmpresa(String(e.id), validated);
        await db.empresas.put(validated as Empresa);

        // 📅 Auto-actualizar Calendario Fiscal con todos los vencimientos del año
        try {
          const { sembrarCalendarioFiscal } = await import('../services/calendarioAutoSeeder')
          const tieneEmpleados = await db.empleadosCliente.where('empresaId').equals(String(e.id)).and(empleado => empleado.estado === 'Activo').count() > 0
          await sembrarCalendarioFiscal(
            String(e.id),
            validated.ruc || '',
            validated.nombre,
            new Date().getFullYear(),
            tieneEmpleados,
            validated.responsabilidadesTributarias,
            validated.feriadosLocales || [],
            validated.fuenteFeriadosLocales || ''
          )
          window.dispatchEvent(new CustomEvent('calendario_fiscal_refresh', { detail: { empresaId: e.id, ruc: validated.ruc } }))
        } catch (calErr) {
          console.warn('[Empresas] Error actualizando calendario fiscal:', calErr)
        }

        // Broadcast en tiempo real a todos los empleados conectados y
        // refrescar el catálogo SQLite-first del renderer actual.
        sendMutationToHost('put', validated, e.id, currentUser?.id);
        window.dispatchEvent(new Event('maki_db_reload'));
      } catch (err: any) {
        alert("Error al actualizar empresa: " + (err.errors?.[0]?.message || err.message));
        throw err;
      }
    }
  }

  const removeEmpresa = async (id: number) => {
    if (currentUser?.role !== 'jefe') throw new Error('Solo el Jefe del despacho puede retirar empresas de la cartera.')
    if (!isHost || currentUser?.role !== 'jefe') {
      throw new Error('Solo el responsable del despacho puede eliminar empresas.')
    }

    // No permitir que se borre el registro maestro y queden asientos,
    // documentos, nómina o inventario huérfanos en los demás módulos.
    const linkedTables: string[] = []
    for (const table of db.tables) {
      if (['empresas', 'mensajesChat', 'normativasFiscales', 'miembrosEquipo', 'syncQueue'].includes(table.name)) continue
      const rows = await table.toArray() as any[]
      const hasLinkedData = rows.some(row =>
        String(row?.empresaId ?? '') === String(id) ||
        (Array.isArray(row?.clientesIds) && row.clientesIds.map(String).includes(String(id))) ||
        row?.declaradoPor?.[String(id)] === true ||
        (Array.isArray(row?.aplicadaA) && row.aplicadaA.some((item: any) => String(item?.empresaId) === String(id)))
      )
      if (hasLinkedData) linkedTables.push(table.name)
    }
    if (linkedTables.length > 0) {
      throw new Error('Esta empresa tiene información vinculada en otros módulos (' + linkedTables.join(', ') + '). Bloquéala o conserva su ficha; no se puede eliminar sin un proceso de archivo y migración.')
    }

    const electron = (window as any).makiElectron;
    const electronDB = electron?.db;
    // En Electron no se permite borrar solo el espejo Dexie: SQLite es autoritativo.
    if (electron?.isElectron && !electronDB?.deleteEmpresa) {
      throw new Error('SQLITE_COMPANY_DELETE_UNAVAILABLE');
    }
    if (electronDB?.deleteEmpresa) await electronDB.deleteEmpresa(String(id));
    await db.empresas.delete(id)
    sendMutationToHost('delete', null, id, currentUser?.id)
    window.dispatchEvent(new Event('maki_db_reload'))
    if (activeEmpresaId === id) setActiveEmpresaId(null)
  }

  const toggleLock = async (id: number) => {
    if (currentUser?.role !== 'jefe') throw new Error('Solo el Jefe del despacho puede bloquear o desbloquear empresas.')
    const emp = await db.empresas.get(id);
    if (!emp) return;
    const updated = { ...emp, is_locked: emp.is_locked === 1 ? 0 : 1 }
    if (!isHost) {
      sendMutationToHost('put', updated, id, currentUser?.id);
    window.dispatchEvent(new Event('maki_db_reload'));
      await db.empresas.update(id, { is_locked: updated.is_locked });
      return;
    }

    // En Electron, el estado de bloqueo también debe confirmarse primero en SQLite.
    const electron = (window as any).makiElectron;
    const electronDB = electron?.db;
    if (electron?.isElectron) {
      const action = updated.is_locked === 1 ? electronDB?.bloquearEmpresa : electronDB?.desbloquearEmpresa;
      if (typeof action !== 'function') throw new Error('SQLITE_COMPANY_LOCK_UNAVAILABLE');
      await action(String(id));
    }
    await db.empresas.update(id, { is_locked: updated.is_locked });
    sendMutationToHost('put', updated, id, currentUser?.id);
    window.dispatchEvent(new Event('maki_db_reload'));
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

