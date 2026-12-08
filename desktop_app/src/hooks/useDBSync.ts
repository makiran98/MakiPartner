import { useEffect, useCallback, useRef } from 'react';
import { db } from '../db/database';
import { exportDB, importInto } from 'dexie-export-import';

// Tablas que participan en la sincronización bilateral
const TABLES_TO_SYNC = [
  'empresas',
  'activosEstudio',
  'empleadosCliente',
  'inventarioCliente',
  'eventosFiscales',
];

// Tablas protegidas que NUNCA se borran en el cliente (sesión local)
const PROTECTED_TABLES = new Set(['miembrosEquipo', 'syncQueue']);

export function useDBSync(isHost: boolean, currentUser: any, wsClient: WebSocket | null) {
  const isElectron = typeof window !== 'undefined' && !!(window as any).makiElectron?.p2p;
  const p2pApi = isElectron ? (window as any).makiElectron.p2p : null;

  // Evita loops infinitos cuando aplicamos mutaciones que vinieron de la red
  const isApplyingRemoteMutation = useRef(false);
  const syncChunksRef = useRef<{ totalChunks: number; chunks: string[] } | null>(null);

  // ─── 1. Exportar la BD completa (Solo el Jefe, llamado por IPC) ───────────
  const handleSyncRequest = useCallback(async (data: { clientId: string }) => {
    if (!isHost) return;
    try {
      console.log(`[DB Sync] Exportando base de datos para cliente ${data.clientId}...`);
      const blob = await exportDB(db, { prettyJson: false });
      const text = await blob.text();
      if (p2pApi) {
        await p2pApi.sendDbSyncResponse(data.clientId, text);
        console.log(`[DB Sync] Base de datos enviada a ${data.clientId}`);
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

      // B. Parsear el dump del Jefe
      let dumpData: any;
      try { dumpData = JSON.parse(dbDump); } catch { dumpData = null; }

      isApplyingRemoteMutation.current = true;

      // C. Importar el dump del Jefe saltando las protegidas
      if (dumpData?.data?.tables && dumpData?.data?.data) {
        // Filtrar esquemas de tablas protegidas
        dumpData.data.tables = dumpData.data.tables.filter((t: any) => {
          if (PROTECTED_TABLES.has(t.name)) {
            console.log(`[DB Sync] Saltando tabla protegida: ${t.name}`);
            return false;
          }
          return true;
        });
        
        // Filtrar datos de tablas protegidas
        dumpData.data.data = dumpData.data.data.filter((d: any) => !PROTECTED_TABLES.has(d.tableName));

        const filteredDump = JSON.stringify(dumpData);
        const filteredBlob = new Blob([filteredDump], { type: 'application/json' });
        await importInto(db, filteredBlob, { clearTablesBeforeImport: true, acceptVersionDiff: true });
      } else {
        // Fallback: importar completo sin borrar protegidas
        const blob = new Blob([dbDump], { type: 'application/json' });
        await importInto(db, blob, { clearTablesBeforeImport: false, acceptVersionDiff: true });
      }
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

        // E. Enviar las mutaciones offline al Jefe para que él también las reciba
        if (wsClient && wsClient.readyState === WebSocket.OPEN) {
          console.log('[DB Sync] Enviando mutaciones offline al Jefe vía WebSocket LAN...');
          for (const mutation of pendingMutations) {
            wsClient.send(JSON.stringify({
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
        } else {
          // Si no hay WebSocket LAN, enviar al Jefe a través del Puente Digital MQTT
          console.log('[DB Sync] Retransmitiendo mutaciones offline al Jefe vía Puente Digital (MQTT)...');
          for (const mutation of pendingMutations) {
            window.dispatchEvent(new CustomEvent('bridge-send-mutation', {
              detail: {
                table: mutation.table,
                action: mutation.action,
                key: mutation.key,
                obj: mutation.obj,
                senderId: currentUser?.id,
              }
            }));
          }
        }

        // F. Marcar todas las mutaciones como enviadas y limpiar la cola
        await db.syncQueue
          .where('status')
          .equals('pending')
          .modify({ status: 'sent' });

        // Limpiar las enviadas después de un breve delay para auditoría visual
        setTimeout(async () => {
          await db.syncQueue.where('status').equals('sent').delete();
        }, 3000);

        console.log(`[DB Sync] Rebase completado. ${pendingMutations.length} cambios fusionados con éxito.`);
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
      const p2pConn = (window as any).globalP2PConn;
      const p2pOpen = p2pConn && p2pConn.open;

      if (isHost) {
        // Jefe: broadcast a todos los empleados conectados
        // 1. Via IPC Electron (si está en modo desktop)
        if (p2pApi) {
          p2pApi.broadcastLocalDbMutation(mutation).catch((err: any) => console.error(err));
        }
        // 2. Via WebRTC directamente a todas las conexiones abiertas (modo navegador/dev)
        const hostConns: any[] = (window as any).globalP2PHostConns || [];
        hostConns.forEach((c: any) => {
          try { if (c.open) c.send({ type: 'db_mutation', mutation }) } catch {}
        });
      } else {
        // Enviar vía MakiBridge MQTT (canal universal y persistente)
        window.dispatchEvent(new CustomEvent('bridge-send-mutation', { detail: mutation }));

        if (wsConnected) {
          // Empleado en LAN: enviar por WebSocket
          wsClient!.send(JSON.stringify({ type: 'db_mutation', mutation }));
        } else if (p2pOpen) {
          // Empleado remoto: enviar por WebRTC al Jefe
          try {
            p2pConn.send({ type: 'db_mutation', mutation });
          } catch (err) {
            console.error('[DB Sync] Error enviando mutación via WebRTC:', err);
          }
        } else {
          // Empleado desconectado: guardar en cola offline
          db.syncQueue.add({
            table,
            action: action as 'put' | 'add' | 'delete',
            key,
            obj: obj ?? null,
            timestamp: Date.now(),
            status: 'pending',
          }).then(() => {
            console.log(`[DB Sync] 📥 Mutación encolada offline: ${action} en ${table}`);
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

    window.addEventListener('bridge-db-sync-response', handleBridgeSyncResponse);
    window.addEventListener('bridge-db-mutation', handleBridgeMutation);
    window.addEventListener('p2p-mutation', handleBridgeMutation);
    window.addEventListener('p2p-db-sync-request', handleP2PDbSyncReq);

    return () => {
      window.removeEventListener('bridge-db-sync-response', handleBridgeSyncResponse);
      window.removeEventListener('bridge-db-mutation', handleBridgeMutation);
      window.removeEventListener('p2p-mutation', handleBridgeMutation);
      window.removeEventListener('p2p-db-sync-request', handleP2PDbSyncReq);
    };
  }, [isHost, handleSyncResponse, handleMutationReceived, handleSyncRequest]);
}

