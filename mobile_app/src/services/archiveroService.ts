/**
 * archiveroService.ts
 * ─────────────────────────────────────────────────────────────
 * Gestión del Módulo de Archivos Digitales en el celular.
 * Permite explorar, filtrar, descargar, compartir por WhatsApp
 * y subir documentos contables por empresa.
 */

import { db, storage } from '../firebase/config';
import {
  collection,
  doc,
  setDoc,
  getDocs,
  query,
  where,
  onSnapshot,
  serverTimestamp,
  type Unsubscribe
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';

export interface ArchivoDigital {
  id: string;
  empresaId: string;
  empresaNombre: string;
  nombre: string;
  carpeta: 'facturas' | 'retenciones' | 'extractos' | 'conciliaciones' | 'balances' | 'otros';
  extension: 'pdf' | 'xml' | 'xlsx' | 'docx' | 'img' | 'otro';
  smartTag?: 'factura' | 'retencion' | 'comprobante' | 'balance' | 'conciliacion';
  tamanioBytes: number;
  url?: string;
  fechaCreacion: string;
  subidoPor?: string;
  estadoContable?: 'contabilizado' | 'conciliado' | 'pendiente';
  origen?: 'disco_duro' | 'nube';
}

const CARPETAS_INFO = {
  facturas:       { label: 'Facturas Electrónicas', icon: '🧾', color: '#00e5ff' },
  retenciones:    { label: 'Retenciones SRI',       icon: '📋', color: '#f59e0b' },
  extractos:      { label: 'Extractos Bancarios',   icon: '🏦', color: '#8a2be2' },
  conciliaciones: { label: 'Reportes Conciliación', icon: '📊', color: '#10b981' },
  balances:       { label: 'Balances y Mayores',    icon: '📑', color: '#ec4899' },
  otros:          { label: 'Otros Documentos',      icon: '📁', color: '#94a3b8' }
};

export { CARPETAS_INFO };

interface ArchiveroUploadPendiente {
  id: string;
  despachoCode: string;
  empresaId: string;
  empresaNombre: string;
  carpeta: ArchivoDigital['carpeta'];
  nombre: string;
  tipo: string;
  blob: Blob;
  usuarioNombre: string;
  creadoEn: string;
}

const OFFLINE_DB = 'MakiPartnerArchiveroOffline';
const OFFLINE_STORE = 'pendingUploads';
const CATALOG_STORE = 'cachedCatalog';

function abrirColaOffline(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB no está disponible en este dispositivo.'));
    const request = indexedDB.open(OFFLINE_DB, 2);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(OFFLINE_STORE)) {
        database.createObjectStore(OFFLINE_STORE, { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains(CATALOG_STORE)) {
        database.createObjectStore(CATALOG_STORE, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('No se pudo abrir la cola local del Archivero.'));
  });
}

async function guardarPendienteOffline(record: ArchiveroUploadPendiente): Promise<void> {
  const database = await abrirColaOffline();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(OFFLINE_STORE, 'readwrite');
      transaction.objectStore(OFFLINE_STORE).put(record);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error('No se pudo guardar el archivo sin conexión.'));
      transaction.onabort = () => reject(transaction.error || new Error('Se canceló el guardado local.'));
    });
  } finally {
    database.close();
  }
}

async function obtenerPendientesOffline(despachoCode?: string): Promise<ArchiveroUploadPendiente[]> {
  const database = await abrirColaOffline();
  let records: ArchiveroUploadPendiente[];
  try {
    records = await new Promise<ArchiveroUploadPendiente[]>((resolve, reject) => {
      const request = database.transaction(OFFLINE_STORE, 'readonly').objectStore(OFFLINE_STORE).getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error || new Error('No se pudo leer la cola local.'));
    });
  } finally {
    database.close();
  }
  return despachoCode
    ? records.filter(record => record.despachoCode === despachoCode.toUpperCase().trim())
    : records;
}

async function eliminarPendienteOffline(id: string): Promise<void> {
  const database = await abrirColaOffline();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(OFFLINE_STORE, 'readwrite');
      transaction.objectStore(OFFLINE_STORE).delete(id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error('No se pudo actualizar la cola local.'));
      transaction.onabort = () => reject(transaction.error || new Error('Se canceló la actualización de la cola local.'));
    });
  } finally {
    database.close();
  }
}

interface ArchiveroCatalogoCache {
  key: string;
  despachoCode: string;
  empresaId: string;
  archivos: ArchivoDigital[];
  actualizadoEn: string;
}

function claveCatalogo(despachoCode: string, empresaId: string): string {
  return `${despachoCode.toUpperCase().trim()}::${String(empresaId)}`;
}

async function guardarCatalogoLocal(
  despachoCode: string,
  empresaId: string,
  archivos: ArchivoDigital[]
): Promise<void> {
  const database = await abrirColaOffline();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(CATALOG_STORE, 'readwrite');
      transaction.objectStore(CATALOG_STORE).put({
        key: claveCatalogo(despachoCode, empresaId),
        despachoCode: despachoCode.toUpperCase().trim(),
        empresaId: String(empresaId),
        archivos,
        actualizadoEn: new Date().toISOString(),
      } satisfies ArchiveroCatalogoCache);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error('No se pudo actualizar el catálogo local.'));
      transaction.onabort = () => reject(transaction.error || new Error('Se canceló la actualización del catálogo local.'));
    });
  } finally {
    database.close();
  }
}

async function obtenerCatalogoLocal(despachoCode: string, empresaId: string): Promise<ArchiveroCatalogoCache | null> {
  const database = await abrirColaOffline();
  try {
    return await new Promise<ArchiveroCatalogoCache | null>((resolve, reject) => {
      const request = database.transaction(CATALOG_STORE, 'readonly')
        .objectStore(CATALOG_STORE).get(claveCatalogo(despachoCode, empresaId));
      request.onsuccess = () => resolve((request.result as ArchiveroCatalogoCache | undefined) || null);
      request.onerror = () => reject(request.error || new Error('No se pudo leer el catálogo local.'));
    });
  } finally {
    database.close();
  }
}

function convertirPendienteAArchivo(record: ArchiveroUploadPendiente): ArchivoDigital {
  return {
    id: record.id,
    empresaId: record.empresaId,
    empresaNombre: record.empresaNombre,
    nombre: record.nombre,
    carpeta: record.carpeta,
    extension: detectExtension(record.nombre),
    tamanioBytes: record.blob.size,
    fechaCreacion: record.creadoEn,
    subidoPor: record.usuarioNombre,
    estadoContable: 'pendiente',
    origen: 'disco_duro',
  };
}

export function formatFileSize(bytes: number): string {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1_048_576).toFixed(1)} MB`;
}

export function detectExtension(filename: string): ArchivoDigital['extension'] {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  if (['pdf'].includes(ext)) return 'pdf';
  if (['xml'].includes(ext)) return 'xml';
  if (['xlsx', 'xls', 'csv'].includes(ext)) return 'xlsx';
  if (['docx', 'doc'].includes(ext)) return 'docx';
  if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) return 'img';
  return 'otro';
}

/**
 * Obtiene los archivos de una empresa desde Firestore (incluyendo los del disco duro de la Desktop)
 */
export async function getArchivosPorEmpresa(
  despachoCode: string,
  empresaId: string,
  empresaNombre: string
): Promise<ArchivoDigital[]> {
  const c = (despachoCode || '').toUpperCase().trim().replace(/[^A-Z0-9_-]/g, '_');
  const empresa = String(empresaId || '').trim();
  if (!c || !empresa) throw new Error('Falta identificar el despacho o la empresa.');

  const docs: ArchivoDigital[] = [];
  const cache = await obtenerCatalogoLocal(c, empresa).catch(error => {
    console.warn('[Archivero] No se pudo consultar el catálogo local:', error);
    return null;
  });
  let consultaRemotaCorrecta = false;

  if (typeof navigator === 'undefined' || navigator.onLine) {
    try {
      const colRef = collection(db, 'despachos', c, 'archivos_digitales');
      const qEmpresa = query(colRef, where('empresaId', '==', empresa));
      const snapEmpresa = await getDocs(qEmpresa);
      snapEmpresa.forEach(d => docs.push({ id: d.id, ...d.data() } as ArchivoDigital));

      if (empresa !== 'general') {
        const qGen = query(colRef, where('empresaId', '==', 'general'));
        const snapGen = await getDocs(qGen);
        snapGen.forEach(d => {
          if (!docs.some(existing => existing.id === d.id)) {
            docs.push({ id: d.id, ...d.data() } as ArchivoDigital);
          }
        });
      }
      consultaRemotaCorrecta = true;
    } catch (error) {
      // Si falla la red o Firestore, presentar el último catálogo local conocido.
      if (!cache) throw error;
      console.warn('[Archivero] Se mostrará el catálogo local guardado:', error);
      docs.push(...cache.archivos);
    }
  } else if (cache) {
    docs.push(...cache.archivos);
  }

  if (consultaRemotaCorrecta) {
    await guardarCatalogoLocal(c, empresa, docs).catch(error => {
      // Un fallo de caché no debe invalidar una consulta remota correcta.
      console.warn('[Archivero] No se pudo persistir el catálogo local:', error);
    });
  }

  const localPending = await obtenerPendientesOffline(c);
  for (const record of localPending) {
    if ((record.empresaId === empresa || record.empresaId === 'general') && !docs.some(item => item.id === record.id)) {
      docs.push(convertirPendienteAArchivo(record));
    }
  }

  return docs.sort((a, b) =>
    String(b.fechaCreacion || '').localeCompare(String(a.fechaCreacion || ''))
  );
}

/**
 * Sube un archivo desde el teléfono a la carpeta del cliente en Firebase Storage
 */
export async function subirArchivoDesdeMovil(
  despachoCode: string,
  empresaId: string,
  empresaNombre: string,
  carpeta: ArchivoDigital['carpeta'],
  file: File,
  usuarioNombre: string,
  opciones: { fileId?: string; conservarPendienteSiFalla?: boolean } = {}
): Promise<ArchivoDigital> {
  const c = (despachoCode || '').toUpperCase().trim().replace(/[^A-Z0-9_-]/g, '_')
  const empresaKey = String(empresaId || '').trim().replace(/[^A-Za-z0-9_-]/g, '_')
  const safeName = String(file?.name || '').trim().replace(/[\/\\]/g, '_').replace(/[\u0000-\u001f]/g, '_')
  if (!c || !empresaKey || !safeName || safeName.length > 180) {
    throw new Error('Despacho, empresa o nombre de archivo inválido.')
  }
  if (!file || file.size <= 0 || file.size > 15 * 1024 * 1024) {
    throw new Error('El archivo debe pesar entre 1 byte y 15 MB.')
  }

  const fileId = opciones.fileId || `arch_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`
  const ext = detectExtension(safeName)
  const pendingRecord: ArchiveroUploadPendiente = {
    id: fileId, despachoCode: c, empresaId: String(empresaId), empresaNombre,
    carpeta, nombre: safeName, tipo: file.type || 'application/octet-stream',
    blob: file, usuarioNombre, creadoEn: new Date().toISOString(),
  }
  const archivoLocal = convertirPendienteAArchivo(pendingRecord)
  const estaOffline = typeof navigator !== 'undefined' && !navigator.onLine
  let guardadoEnCola = false
  try {
    await guardarPendienteOffline(pendingRecord)
    guardadoEnCola = true
  } catch (error) {
    // IndexedDB es requisito para conservar una carga sin conexión, pero no
    // debe bloquear una subida online si el navegador no permite almacenamiento local.
    if (estaOffline) throw error
  }
  if (estaOffline) return archivoLocal

  const storagePath = `despachos/${c}/archivero/${empresaKey}/${carpeta}/${fileId}_${safeName}`
  const fileRef = ref(storage, storagePath)
  try {
    await uploadBytes(fileRef, file)
  } catch (error) {
    if (typeof navigator !== 'undefined' && !navigator.onLine && guardadoEnCola) return archivoLocal
    if (guardadoEnCola && !opciones.conservarPendienteSiFalla) await eliminarPendienteOffline(fileId)
    throw error
  }
  const downloadUrl = await getDownloadURL(fileRef).catch(() => '')

  const nuevoArchivo: ArchivoDigital = {
    id: fileId,
    empresaId,
    empresaNombre,
    nombre: safeName,
    carpeta,
    extension: ext,
    tamanioBytes: file.size,
    url: downloadUrl,
    fechaCreacion: new Date().toISOString().split('T')[0],
    subidoPor: usuarioNombre,
    estadoContable: 'pendiente',
    origen: 'nube',
  }

  try {
    await setDoc(doc(db, 'despachos', c, 'archivos_digitales', fileId), {
      ...nuevoArchivo,
      createdAt: serverTimestamp(),
    })
  } catch (error) {
    // No dejar un objeto huérfano si el índice no pudo guardarse.
    await deleteObject(fileRef).catch(() => undefined)
    throw error
  }

  if (guardadoEnCola) await eliminarPendienteOffline(fileId)
  return nuevoArchivo;
}

/** Sube los archivos que quedaron en la cola local cuando vuelve la conexión. */
export async function sincronizarPendientesArchivero(despachoCode: string): Promise<number> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 0
  const pendientes = await obtenerPendientesOffline(despachoCode)
  let sincronizados = 0
  const fallidos: string[] = []
  for (const record of pendientes) {
    try {
      const file = new File([record.blob], record.nombre, { type: record.tipo })
      await subirArchivoDesdeMovil(
        record.despachoCode, record.empresaId, record.empresaNombre,
        record.carpeta, file, record.usuarioNombre,
        { fileId: record.id, conservarPendienteSiFalla: true }
      )
      await eliminarPendienteOffline(record.id)
      sincronizados++
    } catch (error) {
      // Un archivo defectuoso o un fallo temporal no debe bloquear los demás.
      // El registro fallido permanece en IndexedDB para un próximo reintento.
      fallidos.push(record.nombre)
      console.warn('[Archivero] No se pudo sincronizar:', record.nombre, error)
    }
  }
  if (fallidos.length) {
    throw new Error(`${sincronizados} archivo(s) sincronizado(s); ${fallidos.length} pendiente(s) siguen guardados localmente: ${fallidos.join(', ')}.`)
  }
  return sincronizados
}
