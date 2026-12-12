import { useEffect, useCallback, useRef } from 'react';
import { db } from '../db/database';
import { exportDB } from 'dexie-export-import';
import { TABLES_TO_SYNC } from '../services/syncTables';
import { filtrarDumpPorCartera, puedeMutarRegistroDeEmpresa } from '../services/empresaAccess';

export function useDBSync(isHost: boolean, currentUser: any, wsClient: WebSocket | null) {
  const isElectron = typeof window !== 'undefined' && !!(window as any).makiElectron?.p2p;
  const p2pApi = isElectron ? (window as any).makiElectron.p2p : null;

  // Evita loops infinitos cuando aplicamos mutaciones que vinieron de la red
  const isApplyingRemoteMutation = useRef(false);
  const permissionsRef = useRef({ canSyncDatabase: false, canModifyData: false });
  const syncableTableNames = new Set<string>(TABLES_TO_SYNC);
  const syncChunksRef = useRef(new Map<string, { total: number; chunks: string[] }>());
  const assignedCompanyIdsRef = useRef<string[]>(
    Array.isArray(currentUser?.empresasAsignadas) ? currentUser.empresasAsignadas.map(String) : []
  );
  useEffect(() => {
    if (Array.isArray(currentUser?.empresasAsignadas)) {
      assignedCompanyIdsRef.current = currentUser.empresasAsignadas.map(String);
    }
  }, [currentUser]);

  // ─── 1. Exportar la BD completa (Solo el Jefe, llamado por IPC) ───────────
  const handleSyncRequest = useCallback(async (data: { clientId: string }) => {
    if (!isHost) return;
    try {
      console.log(`[DB Sync] Exportando base de datos para cliente ${data.clientId}...`);
      const blob = await exportDB(db, { prettyJson: false });
      const dumpData: any = JSON.parse(await blob.text());
      if (!dumpData?.data || !Array.isArray(dumpData.data.tables) || !Array.isArray(dumpData.data.data)) {
        throw new Error('Formato de exportación Dexie no válido');
      }
      const allowed = new Set<string>(TABLES_TO_SYNC);
      dumpData.data.tables = dumpData.data.tables.filter((table: any) => allowed.has(table.name));
      dumpData.data.data = dumpData.data.data.filter((table: any) => allowed.has(table.tableName));
      // Resolver al empleado desde la sesión P2P autenticada en el servidor.
      const electronDB = (window as any).makiElectron?.db;
      const userId = await p2pApi?.getConnectedClientUserId?.(data.clientId);
      const user = userId && electronDB?.getUserById ? await electronDB.getUserById(userId) : null;
      if (!user || user.role === 'jefe' || !Array.isArray(user.empresasAsignadas)) {
        throw new Error('No se pudo verificar la cartera de empresas del colaborador');
      }
      const scopedDump = filtrarDumpPorCartera(dumpData, user.empresasAsignadas);
      const filteredDump = JSON.stringify(scopedDump);
      if (p2pApi) {
        await p2pApi.sendDbSyncResponse(data.clientId, filteredDump);
        console.log(`[DB Sync] Snapshot contable limitado enviado a ${data.clientId}`);
      }
    } catch (err) {
      console.error('[DB Sync] Error exportando BD:', err);
    }
  }, [isHost, p2pApi]);

  // ─── 2. Recibir la BD completa + REBASE de cola offline (Solo Empleados) ──
  const handleSyncResponse = useCallback(async (dbDump: string) => {
    if (isHost) return;
    try {
      console.log('[DB Sync] Iniciando sincronización con el Jefe...');

      // A. Leer la cola pendiente ANTES de sobrescribir la BD
      const pendingMutations = await db.syncQueue
        .where('status')
        .equals('pending')
        .sortBy('timestamp');

      console.log(`[DB Sync] Cola offline: ${pendingMutations.length} mutaciones pendientes`);

      // B. Validar el formato y limitar estrictamente la importación a tablas compartidas.
      let dumpData: any;
      try { dumpData = JSON.parse(dbDump); } catch { throw new Error('El snapshot recibido no es JSON válido'); }
      if (!dumpData?.data || !Array.isArray(dumpData.data.tables) || !Array.isArray(dumpData.data.data)) {
        throw new Error('El snapshot no contiene el esquema Dexie esperado');
      }
      // Defensa en profundidad: el cliente también filtra el snapshot recibido,
      // aunque un host antiguo o un transporte alternativo envíe filas de más.
      dumpData = filtrarDumpPorCartera(
        dumpData,
        assignedCompanyIdsRef.current
      );
      const allowedNames = new Set<string>(TABLES_TO_SYNC);
      const schemaNames = new Set<string>(dumpData.data.tables
        .map((table: any) => table?.name)
        .filter((name: any) => typeof name === 'string' && allowedNames.has(name)));
      const tableDumps = new Map<string, any>();
      for (const tableDump of dumpData.data.data) {
        if (tableDump && schemaNames.has(tableDump.tableName) && Array.isArray(tableDump.rows)) {
          tableDumps.set(tableDump.tableName, tableDump.rows);
        }
      }
      const targetNames = TABLES_TO_SYNC.filter(name => schemaNames.has(name) && !!(db as any)[name]);
      const targetTables = targetNames.map(name => (db as any)[name]);
      if (targetTables.length === 0) throw new Error('El snapshot no contiene tablas compartidas compatibles');

      isApplyingRemoteMutation.current = true;
      await db.transaction('rw', targetTables as any, async () => {
        for (const tableName of targetNames) {
          const table = (db as any)[tableName];
          await table.clear();
          const rows = tableDumps.get(tableName) || [];
          if (rows.length) await table.bulkPut(rows);
        }
      });
      // D. REBASE: Aplicar mutaciones offline encima de la BD del Jefe
      const candidatePendingMutations = pendingMutations.filter(mutation => syncableTableNames.has(mutation.table));
      const authorizedPendingMutations: typeof candidatePendingMutations = [];
      if (candidatePendingMutations.length > 0) {
        console.log('[DB Sync] Aplicando rebase de cola offline...');
        const assignedIds = assignedCompanyIdsRef.current;
        for (const mutation of candidatePendingMutations) {
          const dbTable = (db as any)[mutation.table];
          if (!dbTable) continue;
          try {
            const existing = mutation.action === 'delete' ? await dbTable.get(mutation.key) : mutation.obj;
            if (!puedeMutarRegistroDeEmpresa(mutation.table, existing, assignedIds)) {
              console.warn(`[DB Sync] Mutación offline fuera de la cartera; eliminada de la cola: ${mutation.id}`);
              if (typeof mutation.id === 'number') await db.syncQueue.delete(mutation.id);
              continue;
            }
            authorizedPendingMutations.push(mutation);
            if (mutation.action === 'put' || mutation.action === 'add') {
              await dbTable.put(mutation.obj);
            } else if (mutation.action === 'delete') {
              await dbTable.delete(mutation.key);
            }
          } catch (rebaseErr) {
            console.warn(`[DB Sync] Rebase falló para mutación ${mutation.id}:`, rebaseErr);
          }
        }

        // E. Solo enviar cambios autorizados cuando el servidor concedió escritura.
        const canSendMutations = !!wsClient && wsClient.readyState === WebSocket.OPEN &&
          permissionsRef.current.canModifyData;
        if (canSendMutations) {
          for (const mutation of authorizedPendingMutations) {
            if (!syncableTableNames.has(mutation.table)) continue;
            wsClient!.send(JSON.stringify({
              type: 'db_mutation',
              mutation: {
                table: mutation.table,
                action: mutation.action,
                key: mutation.key,
                obj: mutation.obj,
                senderId: currentUser?.id,
              }
            }));
          }
          // "sent" solo significa que el WebSocket aceptó el envío local.
          // No existe todavía un ACK de persistencia del equipo principal; por eso
          // nunca borrar automáticamente estas mutaciones por tiempo transcurrido.
          // Se conservan para auditoría/recuperación hasta implementar ACK durable.
          const sentIds = new Set(authorizedPendingMutations.map(mutation => mutation.id).filter((id): id is number => typeof id === 'number'));
          await db.syncQueue.where('status').equals('pending').and(mutation => typeof mutation.id === 'number' && sentIds.has(mutation.id)).modify({ status: 'sent' });
        } else {
          console.log('[DB Sync] Cambios offline conservados: falta conexión directa o permiso de escritura.');
        }

        console.log(`[DB Sync] Rebase local completado. ${authorizedPendingMutations.length} cambios compartidos revisados.`);
      }

      isApplyingRemoteMutation.current = false;
      console.log('[DB Sync] ✅ Base de datos sincronizada con éxito.');
      // Disparar eventos para que todos los módulos reactivos recarguen datos
      window.dispatchEvent(new Event('db_synced'));
      window.dispatchEvent(new CustomEvent('maki_db_reload', { detail: { source: 'sync' } }));
    } catch (err) {
      console.error('[DB Sync] Error en sincronización:', err);
      isApplyingRemoteMutation.current = false;
    }
  }, [isHost, wsClient, currentUser]);

  // ─── 3. Recibir mutaciones incrementales en tiempo real ───────────────────
  const handleMutationReceived = useCallback(async (mutation: any, clientId?: string) => {
    try {
      const { table, action, key, obj } = mutation;
      console.log(`[DB Sync] Mutación remota: ${action} en ${table}`, key);

      const dbTable = (db as any)[table];
      if (!dbTable || !clientId || !p2pApi?.getConnectedClientUserId) return;

      // La autorización se comprueba en el host con la identidad del socket,
      // no con senderId enviado por el renderer remoto.
      const electronDB = (window as any).makiElectron?.db;
      const userId = await p2pApi.getConnectedClientUserId(clientId);
      const user = userId && electronDB?.getUserById ? await electronDB.getUserById(userId) : null;
      const assignedIds = Array.isArray(user?.empresasAsignadas) ? user.empresasAsignadas : [];
      const existing = action === 'delete' ? await dbTable.get(key) : obj;
      if (!user || user.role === 'jefe' || !puedeMutarRegistroDeEmpresa(table, existing, assignedIds)) {
        console.warn('[DB Sync] Mutación rechazada: usuario sin asignación para esa empresa.');
        return;
      }

      isApplyingRemoteMutation.current = true;

      if (action === 'put' || action === 'add') {
        await dbTable.put(obj);
        if (table === 'empresas') {
          const electronDB = (window as any).makiElectron?.db;
          if (electronDB) {
            try {
              if (action === 'add') await electronDB.addEmpresa?.(obj);
              else await electronDB.updateEmpresa?.(String(key || obj.id), obj);
            } catch (sqlErr) {
              console.warn('[DB Sync] Guardado en SQLite desde mutación remota:', sqlErr);
            }
          }
        }
      } else if (action === 'delete') {
        await dbTable.delete(key);
        if (table === 'empresas') {
          const electronDB = (window as any).makiElectron?.db;
          if (electronDB) {
            try {
              await electronDB.deleteEmpresa?.(String(key));
            } catch (sqlErr) {
              console.warn('[DB Sync] Borrado en SQLite desde mutación remota:', sqlErr);
            }
          }
        }
      }

      isApplyingRemoteMutation.current = false;
      window.dispatchEvent(new Event('db_mutated'));
    } catch (err) {
      console.error('[DB Sync] Error aplicando mutación remota:', err);
      isApplyingRemoteMutation.current = false;
    }
  }, [p2pApi]);

  // ─── 4. Capturar cambios locales y broadcast o encolar si offline ─────────
  useEffect(() => {
    if (!currentUser) return;

    const broadcastOrEnqueue = (table: string, action: string, key: any, obj?: any) => {
      if (isApplyingRemoteMutation.current) return;

      const mutation = { table, action, key, obj, senderId: currentUser.id };
      const wsConnected = wsClient && wsClient.readyState === WebSocket.OPEN;

      if (isHost) {
        // Jefe: broadcast a todos los empleados conectados
        // 1. Via IPC Electron (si está en modo desktop)
        if (p2pApi) {
          p2pApi.broadcastLocalDbMutation(mutation).catch((err: any) => console.error(err));
        }
      } else {
        const canWrite = permissionsRef.current.canModifyData;
        if (canWrite && wsConnected) {
          wsClient!.send(JSON.stringify({ type: 'db_mutation', mutation }));
        } else {
          // Sin permiso o sin túnel directo, conservar la mutación localmente.
          db.syncQueue.add({
            table,
            action: action as 'put' | 'add' | 'delete',
            key,
            obj: obj ?? null,
            timestamp: Date.now(),
            status: 'pending',
          }).then(() => {
            console.log(`[DB Sync] 📥 Mutación encolada localmente: ${action} en ${table}`);
          });
        }
      }
    };

    const unsubscribeHooks: Function[] = [];

    TABLES_TO_SYNC.forEach(tableName => {
      const table = (db as any)[tableName];
      if (!table) return;

      const creatingCb = function(this: any, primKey: any, obj: any) {
        if (primKey !== undefined) {
          broadcastOrEnqueue(tableName, 'add', primKey, { ...obj, id: primKey });
        } else {
          this.onsuccess = (assignedKey: any) => {
            broadcastOrEnqueue(tableName, 'add', assignedKey, { ...obj, id: assignedKey });
          };
        }
      };

      const updatingCb = function(this: any, modifications: any, primKey: any, obj: any) {
        const newObj = { ...obj, ...modifications };
        broadcastOrEnqueue(tableName, 'put', primKey, newObj);
      };

      const deletingCb = function(this: any, primKey: any) {
        broadcastOrEnqueue(tableName, 'delete', primKey);
      };

      table.hook('creating', creatingCb);
      table.hook('updating', updatingCb);
      table.hook('deleting', deletingCb);

      unsubscribeHooks.push(() => {
        table.hook('creating').unsubscribe(creatingCb);
        table.hook('updating').unsubscribe(updatingCb);
        table.hook('deleting').unsubscribe(deletingCb);
      });
    });

    return () => {
      unsubscribeHooks.forEach(unsub => unsub());
    };
  }, [currentUser, isHost, wsClient, p2pApi]);

  // Las capacidades se reciben desde el handshake P2P; sin permiso, no se transmiten cambios.
  useEffect(() => {
    const handlePermissions = (event: Event) => {
      const detail = (event as CustomEvent).detail || {};
      permissionsRef.current = {
        canSyncDatabase: detail.canSyncDatabase === true,
        canModifyData: detail.canModifyData === true,
      };
    };
    window.addEventListener('p2p_permissions', handlePermissions);
    return () => window.removeEventListener('p2p_permissions', handlePermissions);
  }, []);

  // ─── 5. Escuchar eventos de red (WebSocket o IPC) ───────────────────────────
  useEffect(() => {
    if (isElectron && p2pApi) {
      if (!isHost) return;
      p2pApi.onDbSyncRequest(handleSyncRequest);
      p2pApi.onDbMutationReceived((data: any) => handleMutationReceived(data.mutation, data.clientId));
    }
    return () => {};
  }, [p2pApi, isHost, handleSyncRequest, handleMutationReceived]);

  // ─── 6. Suscribirse a mensajes WS (Solo Empleados) ───────────────────────
  useEffect(() => {
    if (isHost || !wsClient) return;

    const onMessage = (e: MessageEvent) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === 'db_sync_chunk') {
          if (typeof msg.syncId !== 'string' || !Number.isInteger(msg.total) ||
              msg.total < 1 || msg.total > 512 || !Number.isInteger(msg.index) ||
              msg.index < 0 || msg.index >= msg.total || typeof msg.data !== 'string' ||
              msg.data.length > 256 * 1024) return;
          let batch = syncChunksRef.current.get(msg.syncId);
          if (!batch || batch.total !== msg.total) {
            batch = { total: msg.total, chunks: new Array(msg.total) };
            syncChunksRef.current.set(msg.syncId, batch);
          }
          batch.chunks[msg.index] = msg.data;
          if (batch.chunks.every(chunk => typeof chunk === 'string')) {
            const completeDump = batch.chunks.join('');
            syncChunksRef.current.delete(msg.syncId);
            handleSyncResponse(completeDump);
          }
        } else if (msg.type === 'db_sync_response') {
          handleSyncResponse(msg.dbDump);
        } else if (msg.type === 'db_mutation_broadcast') {
          handleMutationReceived(msg.mutation);
        } else if (msg.type === 'company_portfolio_changed' &&
                   Array.isArray(msg.assignedCompanyIds) &&
                   permissionsRef.current.canSyncDatabase &&
                   wsClient.readyState === WebSocket.OPEN) {
          // Actualizar primero la cartera autoritativa para filtrar el snapshot y
          // descartar cambios offline de empresas que acaban de ser revocadas.
          assignedCompanyIdsRef.current = msg.assignedCompanyIds.map(String);
          wsClient.send(JSON.stringify({ type: 'db_sync_request' }));
        }
      } catch (err) {}
    };

    wsClient.addEventListener('message', onMessage);
    return () => wsClient.removeEventListener('message', onMessage);
  }, [isHost, wsClient, handleSyncResponse, handleMutationReceived]);


}

