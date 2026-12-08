/**
 * conciliacionService.ts
 * ─────────────────────────────────────────────────────────────
 * Gestiona el envío de archivos (Libro Mayor + Estado de Cuenta)
 * desde el celular al Desktop para conciliación remota, y recibe
 * el reporte Excel generado para descarga y WhatsApp.
 */

import { db, storage } from '../firebase/config';
import {
  collection,
  doc,
  setDoc,
  getDocs,
  onSnapshot,
  query,
  orderBy,
  limit,
  serverTimestamp,
  type Unsubscribe
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';

export interface SolicitudConciliacion {
  id: string;
  codigoDespacho: string;
  empresaId: string;
  empresaNombre: string;
  empresaRuc?: string;
  solicitadoPor: string;
  libroMayorNombre: string;
  libroMayorUrl?: string;
  bancoNombre: string;
  bancoUrl?: string;
  estado: 'pendiente' | 'procesando' | 'completada' | 'error';
  progreso?: number;
  mensaje?: string;
  tasaConciliacion?: number;
  totalMayor?: number;
  totalBanco?: number;
  diferencia?: number;
  partidasConciliadas?: number;
  partidasPendientes?: number;
  excelReportUrl?: string;
  excelFileName?: string;
  fechaSolicitud?: any;
  fechaProcesado?: any;
}

export type ConciliacionProgressCallback = (solicitud: SolicitudConciliacion) => void;

/**
 * Envía el Libro Mayor y el Extracto Bancario al Desktop para su conciliación
 */
export async function enviarConciliacionAlDesktop(
  despachoCode: string,
  usuarioNombre: string,
  empresaId: string,
  empresaNombre: string,
  empresaRuc: string,
  libroMayorFile: File,
  bancoFile: File,
  onProgress: ConciliacionProgressCallback
): Promise<SolicitudConciliacion> {
  const c = (despachoCode || 'DEMO').toUpperCase().trim().replace(/[^A-Z0-9_-]/g, '_');
  const id = `concil_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

  // 1. Notificar inicio de subida
  let current: SolicitudConciliacion = {
    id,
    codigoDespacho: c,
    empresaId,
    empresaNombre,
    empresaRuc,
    solicitadoPor: usuarioNombre,
    libroMayorNombre: libroMayorFile.name,
    bancoNombre: bancoFile.name,
    estado: 'pendiente',
    progreso: 10,
    mensaje: 'Subiendo Libro Mayor y Estado de Cuenta...'
  };
  onProgress(current);

  // 2. Subir ambos archivos a Firebase Storage
  const pathMayor = `despachos/${c}/conciliaciones/${id}/mayor_${libroMayorFile.name}`;
  const pathBanco = `despachos/${c}/conciliaciones/${id}/banco_${bancoFile.name}`;

  const refMayor = ref(storage, pathMayor);
  const refBanco = ref(storage, pathBanco);

  await Promise.all([
    uploadBytes(refMayor, libroMayorFile),
    uploadBytes(refBanco, bancoFile)
  ]);

  current.progreso = 30;
  current.mensaje = 'Archivos recibidos. Esperando procesamiento del Desktop...';
  onProgress(current);

  const [urlMayor, urlBanco] = await Promise.all([
    getDownloadURL(refMayor).catch(() => ''),
    getDownloadURL(refBanco).catch(() => '')
  ]);

  current.libroMayorUrl = urlMayor;
  current.bancoUrl = urlBanco;

  // 3. Crear documento de solicitud en Firestore para despertar al Desktop
  const docRef = doc(db, 'despachos', c, 'conciliaciones_remotas', id);
  await setDoc(docRef, {
    ...current,
    fechaSolicitud: serverTimestamp()
  });

  return current;
}

/**
 * Escucha en tiempo real el progreso y resultado de la conciliación
 */
export function escucharResultadoConciliacion(
  despachoCode: string,
  solicitudId: string,
  onChange: (solicitud: SolicitudConciliacion) => void
): Unsubscribe {
  const c = (despachoCode || 'DEMO').toUpperCase().trim().replace(/[^A-Z0-9_-]/g, '_');
  const docRef = doc(db, 'despachos', c, 'conciliaciones_remotas', solicitudId);

  return onSnapshot(docRef, (snapshot) => {
    if (snapshot.exists()) {
      const data = { id: snapshot.id, ...snapshot.data() } as SolicitudConciliacion;
      onChange(data);
    }
  });
}

/**
 * Obtiene el historial de conciliaciones recientes
 */
export async function getHistorialConciliaciones(
  despachoCode: string,
  empresaId?: string
): Promise<SolicitudConciliacion[]> {
  const c = (despachoCode || 'DEMO').toUpperCase().trim().replace(/[^A-Z0-9_-]/g, '_');
  try {
    const colRef = collection(db, 'despachos', c, 'conciliaciones_remotas');
    const q = query(colRef, orderBy('fechaSolicitud', 'desc'), limit(15));
    const snap = await getDocs(q);

    const list: SolicitudConciliacion[] = [];
    snap.forEach(d => {
      const item = { id: d.id, ...d.data() } as SolicitudConciliacion;
      if (!empresaId || item.empresaId === empresaId) {
        list.push(item);
      }
    });
    return list;
  } catch (err: any) {
    if (err?.code === 'permission-denied') {
      console.info('[ConciliacionService] Sin permisos remotos o en modo local/demo.');
    } else {
      console.warn('[ConciliacionService] Error leyendo historial:', err);
    }
    return [];
  }
}
