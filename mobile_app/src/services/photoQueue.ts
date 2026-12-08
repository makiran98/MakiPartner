/**
 * photoQueue.ts
 * ─────────────────────────────────────────────────────────────
 * Gestiona la cola local de fotos escaneadas usando IndexedDB.
 * Las fotos NUNCA salen del teléfono hasta que el usuario presiona
 * "Enviar Lote". Solo los metadatos (texto) van a Firestore.
 * ─────────────────────────────────────────────────────────────
 */

import { openDB, DBSchema, IDBPDatabase } from 'idb';

// ── Tipos ──────────────────────────────────────────────────────

export interface LocalScanItem {
  scanId: string;
  empresaId: string;
  empresaNombre: string;
  tipoComprobante: string;
  numeroComprobante: string;
  total: number;
  fechaEmision: string;       // YYYY-MM-DD
  capturedAt: string;         // ISO timestamp
  photoBlob: Blob | null;     // La foto real (puede ser null si no se capturó)
  photoMimeType: string;      // 'image/jpeg'
  estado: 'pendiente' | 'enviado' | 'error';
  loteId?: string;            // ID del lote cuando se envió
  notas?: string;
}

export interface BatchLote {
  loteId: string;
  scans: string[];            // scanIds incluidos
  zipSize: number;            // bytes del ZIP
  createdAt: string;
  estado: 'enviando' | 'enviado' | 'error';
}

export interface StorageStats {
  totalPhotos: number;
  pendingPhotos: number;
  sentPhotos: number;
  estimatedSizeBytes: number;
  estimatedSizeMB: string;
  totalBytes: number;
}

// ── IndexedDB Schema ───────────────────────────────────────────

interface PhotoQueueDB extends DBSchema {
  scans: {
    key: string;                // scanId
    value: LocalScanItem;
    indexes: { 'by-estado': string; 'by-fecha': string };
  };
  lotes: {
    key: string;                // loteId
    value: BatchLote;
  };
}

let dbInstance: IDBPDatabase<PhotoQueueDB> | null = null;

async function getDB(): Promise<IDBPDatabase<PhotoQueueDB>> {
  if (dbInstance) return dbInstance;
  dbInstance = await openDB<PhotoQueueDB>('makipartner-photo-queue', 1, {
    upgrade(db) {
      const scanStore = db.createObjectStore('scans', { keyPath: 'scanId' });
      scanStore.createIndex('by-estado', 'estado');
      scanStore.createIndex('by-fecha', 'capturedAt');
      db.createObjectStore('lotes', { keyPath: 'loteId' });
    }
  });
  return dbInstance;
}

// ── API Pública ────────────────────────────────────────────────

/**
 * Guarda una foto y sus metadatos en IndexedDB del teléfono.
 * No sube nada a internet.
 */
export async function savePhotoLocally(item: Omit<LocalScanItem, 'estado' | 'capturedAt'>): Promise<void> {
  const db = await getDB();
  await db.put('scans', {
    ...item,
    estado: 'pendiente',
    capturedAt: new Date().toISOString()
  });
}

/**
 * Retorna todas las fotos pendientes (no enviadas).
 */
export async function getPendingScans(): Promise<LocalScanItem[]> {
  const db = await getDB();
  const all = await db.getAllFromIndex('scans', 'by-estado', 'pendiente');
  return all.sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
}

/**
 * Retorna TODAS las fotos (historial completo del día).
 */
export async function getAllScans(): Promise<LocalScanItem[]> {
  const db = await getDB();
  const all = await db.getAll('scans');
  return all.sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
}

/**
 * Obtiene las stats del almacenamiento local.
 */
export async function getStorageStats(): Promise<StorageStats> {
  const db = await getDB();
  const all = await db.getAll('scans');
  const pending = all.filter(s => s.estado === 'pendiente');
  const sent = all.filter(s => s.estado === 'enviado');
  
  // Estimar tamaño: cada foto ~300KB promedio
  const estimatedSizeBytes = pending.reduce((acc, s) => {
    return acc + (s.photoBlob?.size || 300_000);
  }, 0);

  return {
    totalPhotos: all.length,
    pendingPhotos: pending.length,
    sentPhotos: sent.length,
    estimatedSizeBytes,
    estimatedSizeMB: (estimatedSizeBytes / 1_048_576).toFixed(1),
    totalBytes: estimatedSizeBytes
  };
}

/**
 * Marca un conjunto de scans como enviados y les asigna un loteId.
 */
export async function markScansAsSent(scanIds: string[], loteId: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('scans', 'readwrite');
  await Promise.all(scanIds.map(async (id) => {
    const item = await tx.store.get(id);
    if (item) {
      await tx.store.put({ ...item, estado: 'enviado', loteId });
    }
  }));
  await tx.done;
}

/**
 * Borra las fotos ya enviadas para liberar espacio.
 */
export async function clearSentPhotos(): Promise<number> {
  const db = await getDB();
  const sent = await db.getAllFromIndex('scans', 'by-estado', 'enviado');
  const tx = db.transaction('scans', 'readwrite');
  await Promise.all(sent.map(s => tx.store.delete(s.scanId)));
  await tx.done;
  return sent.length;
}

/**
 * Elimina un scan específico de la cola (si el usuario lo descarta).
 */
export async function discardScan(scanId: string): Promise<void> {
  const db = await getDB();
  await db.delete('scans', scanId);
}

/**
 * Guarda el registro de un lote enviado.
 */
export async function saveLoteRecord(lote: BatchLote): Promise<void> {
  const db = await getDB();
  await db.put('lotes', lote);
}
