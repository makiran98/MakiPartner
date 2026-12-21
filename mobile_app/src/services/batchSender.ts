/**
 * batchSender.ts
 * ─────────────────────────────────────────────────────────────
 * Empaqueta las fotos pendientes en un ZIP y las sube de una sola vez.
 * Genera un "lote token" en Firestore para que Desktop lo descargue.
 * ─────────────────────────────────────────────────────────────
 */

import JSZip from 'jszip';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db, storage } from '../firebase/config';
import { 
  LocalScanItem, 
  BatchLote, 
  getPendingScans, 
  markScansAsSent, 
  saveLoteRecord 
} from './photoQueue';

export interface BatchProgress {
  stage: 'preparando' | 'comprimiendo' | 'subiendo' | 'notificando' | 'completado' | 'error';
  percent: number;
  message: string;
  loteId?: string;
  totalPhotos?: number;
  zipSizeMB?: string;
}

export type ProgressCallback = (progress: BatchProgress) => void;

/**
 * Empaqueta y envía todas las fotos pendientes al Desktop.
 * 1. Lee las fotos de IndexedDB
 * 2. Las comprime en un ZIP con su manifest.json
 * 3. Sube el ZIP UNA SOLA VEZ a Firebase Storage
 * 4. Crea una notificación en Firestore para que Desktop la descargue
 * 5. Marca las fotos como enviadas en IndexedDB
 */
export async function sendBatchToDesktop(
  despachoCode: string,
  usuarioNombre: string,
  onProgress: ProgressCallback,
  specificScanIds?: string[]  // Si se pasan, solo envía esos (si no, todos los pendientes)
): Promise<string> {

  // ── Paso 1: Obtener fotos pendientes ──────────────────────────
  onProgress({ stage: 'preparando', percent: 5, message: 'Leyendo cola de escaneos...' });

  let pendientes = await getPendingScans();

  if (specificScanIds && specificScanIds.length > 0) {
    pendientes = pendientes.filter(s => specificScanIds.includes(s.scanId));
  }

  if (pendientes.length === 0) {
    throw new Error('No hay fotos pendientes en la cola.');
  }

  const loteId = `lote_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const loteTimestamp = new Date().toISOString().replace(/[:.]/g, '-').substring(0, 19);
  const zipFileName = `lote_${loteTimestamp}.zip`;

  // ── Paso 2: Crear el ZIP ──────────────────────────────────────
  onProgress({ 
    stage: 'comprimiendo', 
    percent: 15, 
    message: `Comprimiendo ${pendientes.length} fotos...`,
    totalPhotos: pendientes.length
  });

  const zip = new JSZip();
  const manifest: object[] = [];
  let processedCount = 0;

  for (const scan of pendientes) {
    const fileIndex = String(processedCount + 1).padStart(3, '0');
    const fileName = `scan_${fileIndex}_${scan.scanId}.jpg`;

    // Añadir la foto al ZIP si existe
    if (scan.photoBlob && scan.photoBlob.size > 0) {
      zip.file(fileName, scan.photoBlob, { binary: true });
    }

    // Añadir al manifest (sin la foto, solo metadatos)
    manifest.push({
      scanId: scan.scanId,
      archivo: fileName,
      empresaId: scan.empresaId,
      empresaNombre: scan.empresaNombre,
      tipoComprobante: scan.tipoComprobante,
      numeroComprobante: scan.numeroComprobante,
      total: scan.total,
      fechaEmision: scan.fechaEmision,
      capturedAt: scan.capturedAt,
      notas: scan.notas || ''
    });

    processedCount++;
    const compressPercent = 15 + Math.floor((processedCount / pendientes.length) * 30);
    onProgress({
      stage: 'comprimiendo',
      percent: compressPercent,
      message: `Comprimiendo ${processedCount}/${pendientes.length}...`
    });
  }

  // Agregar manifest.json al ZIP
  zip.file('manifest.json', JSON.stringify(manifest, null, 2));

  // Generar el blob del ZIP
  onProgress({ stage: 'comprimiendo', percent: 45, message: 'Finalizando compresión...' });
  const zipBlob = await zip.generateAsync({ 
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  });

  const zipSizeMB = (zipBlob.size / 1_048_576).toFixed(2);

  // ── Paso 3: Subir el ZIP a Firebase Storage ───────────────────
  onProgress({ 
    stage: 'subiendo', 
    percent: 50, 
    message: `Subiendo ${zipSizeMB} MB al servidor...`,
    zipSizeMB
  });

  const storagePath = `despachos/${despachoCode}/lotes/${zipFileName}`;
  const storageRef = ref(storage, storagePath);
  
  await uploadBytes(storageRef, zipBlob, {
    contentType: 'application/zip',
    customMetadata: {
      loteId,
      despachoCode,
      totalPhotos: String(pendientes.length),
      uploadedBy: usuarioNombre
    }
  });

  onProgress({ stage: 'subiendo', percent: 80, message: 'Archivo subido, notificando al Desktop...' });
  const downloadUrl = await getDownloadURL(storageRef);

  // ── Paso 4: Notificar al Desktop via Firestore ─────────────────
  onProgress({ stage: 'notificando', percent: 85, message: 'Enviando señal al Desktop...' });

  const loteData = {
    loteId,
    zipFileName,
    downloadUrl,
    storagePath,
    despachoCode,
    uploadedBy: usuarioNombre,
    totalPhotos: pendientes.length,
    zipSizeBytes: zipBlob.size,
    manifest: manifest,  // Desktop puede ver la lista sin descargar el ZIP primero
    estado: 'pendiente_descarga',  // Desktop cambia a 'procesado' cuando lo descarga
    createdAt: serverTimestamp()
  };

  // Lote token en Firestore: Desktop lo detecta en tiempo real
  await setDoc(
    doc(db, 'despachos', despachoCode, 'lotes_pendientes', loteId),
    loteData
  );

  // ── Paso 5: Marcar fotos como enviadas en IndexedDB ───────────
  onProgress({ stage: 'notificando', percent: 93, message: 'Actualizando cola local...' });
  
  const scanIds = pendientes.map(s => s.scanId);
  await markScansAsSent(scanIds, loteId);

  await saveLoteRecord({
    loteId,
    scans: scanIds,
    zipSize: zipBlob.size,
    createdAt: new Date().toISOString(),
    estado: 'enviado'
  });

  onProgress({ 
    stage: 'completado', 
    percent: 100, 
    message: `✅ ${pendientes.length} fotos enviadas al Desktop (${zipSizeMB} MB)`,
    loteId,
    totalPhotos: pendientes.length,
    zipSizeMB
  });

  return loteId;
}
