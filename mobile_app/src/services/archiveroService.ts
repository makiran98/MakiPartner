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
  if (!c || !String(empresaId || '').trim()) throw new Error('Falta identificar el despacho o la empresa.');

  const colRef = collection(db, 'despachos', c, 'archivos_digitales')
  const docs: ArchivoDigital[] = []

  // Catálogo real: no sustituir errores o listas vacías por documentos ficticios.
  const qEmpresa = query(colRef, where('empresaId', '==', String(empresaId)))
  const snapEmpresa = await getDocs(qEmpresa)
  snapEmpresa.forEach(d => {
    docs.push({ id: d.id, ...d.data() } as ArchivoDigital)
  })

  if (String(empresaId) !== 'general') {
    const qGen = query(colRef, where('empresaId', '==', 'general'))
    const snapGen = await getDocs(qGen)
    snapGen.forEach(d => {
      if (!docs.some(existing => existing.id === d.id)) {
        docs.push({ id: d.id, ...d.data() } as ArchivoDigital)
      }
    })
  }

  return docs.sort((a, b) =>
    String(b.fechaCreacion || '').localeCompare(String(a.fechaCreacion || ''))
  )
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
  usuarioNombre: string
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

  const fileId = `arch_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`
  const ext = detectExtension(safeName)
  const storagePath = `despachos/${c}/archivero/${empresaKey}/${carpeta}/${fileId}_${safeName}`
  const fileRef = ref(storage, storagePath)
  await uploadBytes(fileRef, file)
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

  return nuevoArchivo;
}
