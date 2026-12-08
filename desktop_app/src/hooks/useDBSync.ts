import { useEffect, useCallback, useRef } from 'react';
import { db } from '../db/database';
import { exportDB } from 'dexie-export-import';
import { TABLES_TO_SYNC, PROTECTED_TABLES } from '../services/syncTables';

export function useDBSync(isHost: boolean, currentUser: any, wsClient: WebSocket | null) {
  const isElectron = typeof window !== 'undefined' && !!(window as any).makiElectron?.p2p;
  const p2pApi = isElectron ? (window as any).makiElectron.p2p : null;

  // Evita loops infinitos cuando aplicamos mutaciones que vinieron de la red
  const isApplyingRemoteMutation = useRef(false);
  const syncChunksRef = useRef<{ totalChunks: number; chunks: string[] } | null>(null);
  const permissionsRef = useRef({ canSyncDatabase: false, canModifyData: false });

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
      const filteredDump = JSON.stringify(dumpData);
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
      await db.transaction('rw', ...targetTables, async () => {
        for (const tableName of targetNames) {
          const table = (db as any)[tableName];
          await table.clear();
          const rows = tableDumps.get(tableName) || [];
          if (rows.length) await table.bulkPut(rows);
        }
      });
      // D. REBASE: Aplicar mutaciones offline encima de la BD del Jefe
      if (pendingMutations.length > 0) {
        console.log('[DB Sync] Aplicando rebase de cola offline...');
        for (const mutation of pendingMutations) {
          const dbTable = (db as any)[mutation.table];
          if (!dbTable) continue;
          try {
            if (mutation.action === 'put' || mutation.action === 'add') {
              await dbTable.put(mutation.obj);
            } else if (mutation.action === 'delete') {
              await dbTable.delete(mutation.key);
            }
          } catch (rebaseErr) {
            console.warn(`[DB Sync] Rebase falló para mutación ${mutation.id}:`, rebaseErr);
          }
        }

        // E. Solo enviar cambios cuando el servidor haya concedido permiso de escritura.
        const canSendMutations = !!wsClient && wsClient.readyState === WebSocket.OPEN &&
          permissionsRef.current.canModifyData;
        if (canSendMutations) {
          for (const mutation of pendingMutations) {
            if (!TABLES_TO_SYNC.includes(mutation.table)) continue;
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
          await db.syncQueue.where('status').equals('pending').modify({ status: 'sent' });
          setTimeout(async () => {
            await db.syncQueue.where('status').equals('sent').delete();
          }, 3000);
        } else {
          console.log('[DB Sync] Cambios offline conservados: falta conexión directa o permiso de escritura.');
        }

        console.log(`[DB Sync] Rebase local completado. ${pendingMutations.length} cambios pendientes revisados.`);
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
  const handleMutationReceived = useCallback(async (mutation: any) => {
    try {
      const { table, action, key, obj } = mutation;
      console.log(`[DB Sync] Mutación remota: ${action} en ${table}`, key);

      const dbTable = (db as any)[table];
      if (!dbTable) return;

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
  }, []);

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

  // ─── Event Listener: el empleado se autenticó por P2P → pedir dump de BD ────
  // Este evento se dispara DESPUÉS de que React procesó el setState de loginFromP2P
  // (gracias al setTimeout de 150ms en P2PContext), por lo que isHost ya es false.
  useEffect(() => {
    const handleAuthenticated = () => {
      const conn = (window as any).globalP2PConn
      if (!conn || !conn.open) {
        console.warn('[DB Sync] p2p_authenticated recibido pero conn no está abierta')
        return
      }
      console.log('[DB Sync] Solicitando dump de BD al Jefe via WebRTC...')
      conn.send({ type: 'db_sync_request_p2p', clientId: currentUser?.id ?? 'unknown' })
    }
    window.addEventListener('p2p_authenticated', handleAuthenticated)
    return () => window.removeEventListener('p2p_authenticated', handleAuthenticated)
  }, [currentUser])

  // ─── Event Listener: recibir el dump de BD del Jefe y aplicarlo ───────────
  useEffect(() => {
    const handleP2PSync = (e: any) => {
      if (e.detail && typeof e.detail === 'string') {
        console.log('[DB Sync] Dump recibido vía WebRTC, aplicando...')
        handleSyncResponse(e.detail)
      }
    }
    window.addEventListener('p2p_db_sync_response', handleP2PSync)
    return () => window.removeEventListener('p2p_db_sync_response', handleP2PSync)
  }, [handleSyncResponse])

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
      p2pApi.onDbMutationReceived((data: any) => handleMutationReceived(data.mutation));
    }
    return () => {};
  }, [p2pApi, isHost, handleSyncRequest, handleMutationReceived]);

  // ─── 6. Suscribirse a mensajes WS (Solo Empleados) ───────────────────────
  useEffect(() => {
    if (isHost || !wsClient) return;

    const onMessage = (e: MessageEvent) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === 'db_sync_response') {
          handleSyncResponse(msg.dbDump);
        } else if (msg.type === 'db_mutation_broadcast') {
          handleMutationReceived(msg.mutation);
        }
      } catch (err) {}
    };

    wsClient.addEventListener('message', onMessage);
    return () => wsClient.removeEventListener('message', onMessage);
  }, [isHost, wsClient, handleSyncResponse, handleMutationReceived]);

  // ─── 7. Suscribirse a eventos de MakiBridge MQTT (Sync y Mutaciones) ───────
  useEffect(() => {
    const handleBridgeSyncResponse = (e: any) => {
      const msg = e.detail;
      if (!msg) return;

      if (msg.totalChunks && msg.totalChunks > 1) {
        if (!syncChunksRef.current || syncChunksRef.current.totalChunks !== msg.totalChunks) {
          syncChunksRef.current = {
            totalChunks: msg.totalChunks,
            chunks: new Array(msg.totalChunks),
          };
        }
        syncChunksRef.current.chunks[msg.chunk] = msg.dbDump || msg.data || '';
        const receivedCount = syncChunksRef.current.chunks.filter(c => typeof c === 'string').length;
        if (receivedCount === msg.totalChunks) {
          const fullDump = syncChunksRef.current.chunks.join('');
          syncChunksRef.current = null;
          console.log('[DB Sync] Dump completo reensamblado vía MakiBridge MQTT, aplicando...');
          handleSyncResponse(fullDump);
        }
        return;
      }

      const dbDump = typeof msg === 'string' ? msg : (msg?.dbDump || msg?.data);
      if (dbDump && typeof dbDump === 'string') {
        console.log('[DB Sync] Dump recibido vía MakiBridge MQTT, aplicando...');
        handleSyncResponse(dbDump);
      }
    };

    const handleBridgeMutation = (e: any) => {
      const mut = e.detail?.mutation || e.detail;
      if (mut && mut.table) {
        handleMutationReceived(mut);
      }
    };

    const handleP2PDbSyncReq = (e: any) => {
      if (isHost) {
        console.log('[DB Sync] Solicitud de dump recibida en Host:', e.detail);
        handleSyncRequest(e.detail);
      }
    };

    window.addEventListener('p2p-db-sync-request', handleP2PDbSyncReq);

    return () => {
      window.removeEventListener('p2p-db-sync-request', handleP2PDbSyncReq);
    };
  }, [isHost, handleSyncResponse, handleMutationReceived, handleSyncRequest]);
}

