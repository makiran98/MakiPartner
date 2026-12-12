import { 
  collection, 
  onSnapshot, 
  doc, 
  setDoc, 
  updateDoc, 
  deleteDoc,
  serverTimestamp,
  query,
  orderBy,
  getDoc
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { db, storage } from '../firebase/config';
import { EmpresaMobile, VencimientoMobile, EscaneoMobile, SolicitudAprobacion } from '../types';

// ─────────────────────────────────────────────────────────────
// EMPRESAS — Lectura y escritura bidireccional
// ─────────────────────────────────────────────────────────────

/** Escucha empresas en tiempo real desde el despacho */
export function listenEmpresas(
  despachoCode: string,
  onUpdate: (empresas: EmpresaMobile[]) => void
) {
  if (!despachoCode) return () => {};
  const col = collection(db, 'despachos', despachoCode, 'empresas');
  return onSnapshot(col, (snap) => {
    const list: EmpresaMobile[] = [];
    snap.forEach(d => list.push({ id: d.id, ...d.data() } as EmpresaMobile));
    list.sort((a, b) => (a.razonSocial || '').localeCompare(b.razonSocial || ''));
    onUpdate(list);
  }, () => onUpdate([]));
}

/** Crea o actualiza una empresa desde el móvil → Desktop la detecta automáticamente */
export async function saveEmpresaFromMobile(
  despachoCode: string,
  empresa: Partial<EmpresaMobile> & { razonSocial: string; ruc: string }
): Promise<string> {
  const rucNormalizado = String(empresa.ruc || '').replace(/\\D/g, '');
  if ((rucNormalizado.length !== 10 && rucNormalizado.length !== 13) || /^0+$/.test(rucNormalizado) || rucNormalizado === '0000000001') {
    throw new Error('Ingresa un RUC o cédula fiscal válido de 10 o 13 dígitos.');
  }
  // IDs numéricos permiten que Desktop use la misma clave primaria local.
  const id = empresa.id || String(Date.now());
  const docRef = doc(db, 'despachos', despachoCode, 'empresas', id);
  await setDoc(docRef, {
    ...empresa,
    ruc: rucNormalizado,
    id,
    _creadoDesdeMovil: true,
    _procesadoDesktop: false,
    updatedAt: serverTimestamp()
  }, { merge: true });
  return id;
}

/** Elimina una empresa (solo si fue creada desde móvil) */
export async function deleteEmpresaFromMobile(
  despachoCode: string,
  empresaId: string
) {
  const docRef = doc(db, 'despachos', despachoCode, 'empresas', empresaId);
  const snap = await getDoc(docRef);
  if (snap.exists() && snap.data()?._creadoDesdeMovil) {
    await deleteDoc(docRef);
  }
}

// ─────────────────────────────────────────────────────────────
// VENCIMIENTOS — Lectura y escritura bidireccional
// ─────────────────────────────────────────────────────────────

/** Escucha vencimientos tributarios en tiempo real */
export function listenVencimientos(
  despachoCode: string,
  onUpdate: (vencimientos: VencimientoMobile[]) => void
) {
  if (!despachoCode) return () => {};
  const col = collection(db, 'despachos', despachoCode, 'vencimientos');
  return onSnapshot(col, (snap) => {
    const list: VencimientoMobile[] = [];
    snap.forEach(d => list.push({ id: d.id, ...d.data() } as VencimientoMobile));
    list.sort((a, b) => (a.fechaLimite || '').localeCompare(b.fechaLimite || ''));
    onUpdate(list);
  }, () => onUpdate([]));
}

/** Crea una nueva obligación tributaria desde el móvil */
export async function saveVencimientoFromMobile(
  despachoCode: string,
  vencimiento: Omit<VencimientoMobile, 'id'> & { id?: string }
): Promise<string> {
  const id = vencimiento.id || `mob_venc_${Date.now()}`;
  const docRef = doc(db, 'despachos', despachoCode, 'vencimientos', id);
  await setDoc(docRef, {
    ...vencimiento,
    id,
    _creadoDesdeMovil: true,
    _procesadoDesktop: false,
    updatedAt: serverTimestamp()
  }, { merge: true });
  return id;
}

/** Actualiza el estado de una obligación tributaria (declarado / pendiente) */
export async function updateVencimientoEstado(
  despachoCode: string,
  vencimientoId: string,
  estado: 'pendiente' | 'declarado' | 'vencido'
) {
  const docRef = doc(db, 'despachos', despachoCode, 'vencimientos', vencimientoId);
  await updateDoc(docRef, { estado, _updatedByMobile: true, _procesadoDesktop: false, updatedAt: serverTimestamp() });
}

/** Guarda en lote múltiples vencimientos generados (SRI 2026) */
export async function saveBatchVencimientos(
  despachoCode: string,
  vencimientos: Array<Omit<VencimientoMobile, 'id'> & { id: string }>
): Promise<void> {
  // Guardar en paralelo (máx 20 a la vez para no sobrecargar Firestore)
  const batchSize = 20;
  for (let i = 0; i < vencimientos.length; i += batchSize) {
    const chunk = vencimientos.slice(i, i + batchSize);
    await Promise.all(chunk.map(v => {
      const docRef = doc(db, 'despachos', despachoCode, 'vencimientos', v.id);
      return getDoc(docRef).then(existing => setDoc(docRef, {
        ...v,
        _creadoDesdeMovil: true,
        _procesadoDesktop: false,
        // Recalcular la fecha no debe deshacer una obligación ya declarada.
        estado: existing.data()?.estado === 'declarado' ? 'declarado' : v.estado,
        _generadoSRI: true,
        updatedAt: serverTimestamp()
      }, { merge: true }));
    }));
  }
}

// ─────────────────────────────────────────────────────────────
// ESCANEOS — Subida desde móvil
// ─────────────────────────────────────────────────────────────

/** Escucha escaneos enviados al despacho */
export function listenInboxEscaneos(
  despachoCode: string,
  onUpdate: (escaneos: EscaneoMobile[]) => void
) {
  if (!despachoCode) return () => {};
  const col = collection(db, 'despachos', despachoCode, 'inbox_escaneos');
  return onSnapshot(col, (snap) => {
    const list: EscaneoMobile[] = [];
    snap.forEach(d => {
      const data = d.data();
      const estado = data.estado || (data.status === 'procesado' ? 'procesado_desktop' : data.status) || 'pendiente';
      list.push({ id: d.id, ...data, estado } as EscaneoMobile);
    });
    list.sort((a, b) => (b.fechaEmision || '').localeCompare(a.fechaEmision || ''));
    onUpdate(list);
  }, () => onUpdate([]));
}

/** Sube un comprobante escaneado a Firebase Storage y guarda el registro en Firestore */
export async function uploadMobileScan(
  despachoCode: string,
  scanData: Omit<EscaneoMobile, 'createdAt' | 'imageUrl' | 'imageStoragePath'>,
  imageFile?: File | Blob | null
): Promise<string> {
  const scanId = `scan_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  let imageUrl = '';
  let imageStoragePath = '';

  if (imageFile) {
    try {
      imageStoragePath = `despachos/${despachoCode}/escaneos/${scanId}.jpg`;
      const storageRef = ref(storage, imageStoragePath);
      await uploadBytes(storageRef, imageFile, { contentType: 'image/jpeg' });
      imageUrl = await getDownloadURL(storageRef);
    } catch (err) {
      console.warn('Storage upload failed, using thumbnail:', err);
    }
  }

  const docRef = doc(db, 'despachos', despachoCode, 'inbox_escaneos', scanId);
  await setDoc(docRef, {
    ...scanData,
    id: scanId,
    imageUrl: imageUrl || scanData.imageThumbnail || '',
    imageStoragePath,
    estado: 'pendiente',
    status: 'pendiente',
    createdAt: serverTimestamp()
  });

  return scanId;
}

// ─────────────────────────────────────────────────────────────
// ACTIVIDAD — Registro de acciones del usuario en el móvil
// ─────────────────────────────────────────────────────────────

export interface ActividadItem {
  id: string;
  tipo: 'escaneo' | 'empresa_creada' | 'empresa_editada' | 'vencimiento_marcado' | 'vencimiento_creado' | 'sri_cargado';
  descripcion: string;
  empresaNombre?: string;
  monto?: number;
  fecha: string; // ISO string
  usuario: string;
}

/** Registra una acción de actividad del usuario */
export async function logActividad(
  despachoCode: string,
  item: Omit<ActividadItem, 'id'>
): Promise<void> {
  const id = `act_${Date.now()}`;
  const docRef = doc(db, 'despachos', despachoCode, 'actividad_movil', id);
  await setDoc(docRef, { ...item, id, createdAt: serverTimestamp() });
}

/** Escucha el log de actividad del móvil en tiempo real */
export function listenActividad(
  despachoCode: string,
  onUpdate: (items: ActividadItem[]) => void
) {
  if (!despachoCode) return () => {};
  const col = collection(db, 'despachos', despachoCode, 'actividad_movil');
  return onSnapshot(col, (snap) => {
    const list: ActividadItem[] = [];
    snap.forEach(d => list.push({ id: d.id, ...d.data() } as ActividadItem));
    list.sort((a, b) => b.fecha.localeCompare(a.fecha));
    onUpdate(list.slice(0, 50)); // Últimas 50 acciones
  }, () => onUpdate([]));
}

// ─────────────────────────────────────────────────────────────
// SOLICITUDES DE APROBACIÓN — Lectura y escritura
// ─────────────────────────────────────────────────────────────


/** Escucha solicitudes de aprobación en tiempo real */
export function listenSolicitudes(
  despachoCode: string,
  onUpdate: (solicitudes: SolicitudAprobacion[]) => void
) {
  if (!despachoCode) return () => {};
  const col = collection(db, 'despachos', despachoCode, 'solicitudes_aprobacion');
  return onSnapshot(col, (snap) => {
    const list: SolicitudAprobacion[] = [];
    snap.forEach(d => list.push({ id: d.id, ...d.data() } as SolicitudAprobacion));
    list.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
    onUpdate(list);
  }, () => onUpdate([]));
}

/** Actualiza el estado de una solicitud (aprobar o rechazar) */
export async function updateSolicitudEstado(
  despachoCode: string,
  solicitudId: string,
  estado: 'aprobada' | 'rechazada',
  comentario?: string
): Promise<void> {
  if (!despachoCode || !solicitudId) return;
  const docRef = doc(db, 'despachos', despachoCode, 'solicitudes_aprobacion', solicitudId);
  await updateDoc(docRef, {
    estado,
    comentarioRespuesta: comentario || '',
    respondidoAt: serverTimestamp(),
    _respondidoDesdeMovil: true
  });
}
