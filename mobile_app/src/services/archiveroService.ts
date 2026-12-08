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
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';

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
  const c = (despachoCode || 'DEMO').toUpperCase().trim().replace(/[^A-Z0-9_-]/g, '_');

  try {
    const colRef = collection(db, 'despachos', c, 'archivos_digitales');
    const docs: ArchivoDigital[] = [];

    // 1. Archivos específicos de la empresa
    const qEmpresa = query(colRef, where('empresaId', '==', String(empresaId)));
    const snapEmpresa = await getDocs(qEmpresa);
    snapEmpresa.forEach(d => {
      docs.push({ id: d.id, ...d.data() } as ArchivoDigital);
    });

    // 2. Archivos compartidos/generales del despacho si aplica
    if (String(empresaId) !== 'general') {
      const qGen = query(colRef, where('empresaId', '==', 'general'));
      const snapGen = await getDocs(qGen);
      snapGen.forEach(d => {
        if (!docs.some(existing => existing.id === d.id)) {
          docs.push({ id: d.id, ...d.data() } as ArchivoDigital);
        }
      });
    }

    if (docs.length > 0) return docs;
  } catch (err: any) {
    if (err?.code === 'permission-denied') {
      console.info('[ArchiveroService] Usando catálogo local/demo para la empresa.');
    } else {
      console.warn('[ArchiveroService] Firestore read fallback a demo:', err);
    }
  }

  // Si aún no hay en Firestore para esta empresa, retornar catálogo de documentos modelo
  return [
    {
      id: `${empresaId}-arch-1`,
      empresaId,
      empresaNombre,
      nombre: `Factura_Electronica_FAC-001-0294.pdf`,
      carpeta: 'facturas',
      extension: 'pdf',
      smartTag: 'factura',
      tamanioBytes: 245000,
      fechaCreacion: '2026-09-10',
      estadoContable: 'contabilizado'
    },
    {
      id: `${empresaId}-arch-2`,
      empresaId,
      empresaNombre,
      nombre: `Factura_Autorizada_SRI_0294.xml`,
      carpeta: 'facturas',
      extension: 'xml',
      smartTag: 'factura',
      tamanioBytes: 34000,
      fechaCreacion: '2026-09-10',
      estadoContable: 'contabilizado'
    },
    {
      id: `${empresaId}-arch-3`,
      empresaId,
      empresaNombre,
      nombre: `Retencion_Fuente_SRI_RET-004-921.pdf`,
      carpeta: 'retenciones',
      extension: 'pdf',
      smartTag: 'retencion',
      tamanioBytes: 182000,
      fechaCreacion: '2026-09-11',
      estadoContable: 'contabilizado'
    },
    {
      id: `${empresaId}-arch-4`,
      empresaId,
      empresaNombre,
      nombre: `Extracto_Bancario_Pichincha_Agosto_2026.pdf`,
      carpeta: 'extractos',
      extension: 'pdf',
      smartTag: 'comprobante',
      tamanioBytes: 520000,
      fechaCreacion: '2026-09-02',
      estadoContable: 'conciliado'
    },
    {
      id: `${empresaId}-arch-5`,
      empresaId,
      empresaNombre,
      nombre: `Libro_Mayor_General_Periodo_08_2026.xlsx`,
      carpeta: 'balances',
      extension: 'xlsx',
      smartTag: 'balance',
      tamanioBytes: 890000,
      fechaCreacion: '2026-09-03',
      estadoContable: 'conciliado'
    },
    {
      id: `${empresaId}-arch-6`,
      empresaId,
      empresaNombre,
      nombre: `Reporte_Conciliacion_Agosto_2026.xlsx`,
      carpeta: 'conciliaciones',
      extension: 'xlsx',
      smartTag: 'conciliacion',
      tamanioBytes: 312000,
      fechaCreacion: '2026-09-14',
      estadoContable: 'conciliado'
    }
  ];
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
  const c = (despachoCode || 'DEMO').toUpperCase().trim().replace(/[^A-Z0-9_-]/g, '_');
  const fileId = `arch_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const ext = detectExtension(file.name);

  // Subir a Storage
  const storagePath = `despachos/${c}/archivero/${empresaId}/${carpeta}/${file.name}`;
  const fileRef = ref(storage, storagePath);
  await uploadBytes(fileRef, file);
  const downloadUrl = await getDownloadURL(fileRef).catch(() => '');

  const nuevoArchivo: ArchivoDigital = {
    id: fileId,
    empresaId,
    empresaNombre,
    nombre: file.name,
    carpeta,
    extension: ext,
    tamanioBytes: file.size,
    url: downloadUrl,
    fechaCreacion: new Date().toISOString().split('T')[0],
    subidoPor: usuarioNombre,
    estadoContable: 'pendiente'
  };

  // Registrar en Firestore
  await setDoc(doc(db, 'despachos', c, 'archivos_digitales', fileId), {
    ...nuevoArchivo,
    createdAt: serverTimestamp()
  });

  return nuevoArchivo;
}
