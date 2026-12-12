/**
 * mobileRelay.ts — Puente Satélite Firebase para MakiPartner Mobile
 * ─────────────────────────────────────────────────────────────────
 * Sincroniza resúmenes ligeros de empresas y vencimientos hacia Firebase
 * y escucha en tiempo real facturas y comprobantes escaneados desde el celular.
 */

import { firestore } from '../firebase/config'
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  serverTimestamp,
  type Unsubscribe
} from 'firebase/firestore'
import type { EmpresaEntity } from '../db/database'

export interface MobileScanItem {
  id: string
  codigoDespacho: string
  empresaId?: string | number
  empresaNombre?: string
  ruc?: string
  fecha?: string
  fechaEmision?: string
  numeroComprobante?: string
  autorizacion?: string
  autorizacionSri?: string
  subtotal?: number
  iva?: number
  total?: number
  tipoComprobante?: string
  emisorNombre?: string
  emisorRuc?: string
  imageUrl?: string
  imageBase64?: string
  notas?: string
  status: 'pendiente' | 'procesado' | 'descartado'
  estado?: string
  scannedAt: any
  scannedBy?: string
  escaneadoPor?: string
  escaneadoPorNombre?: string
}

/**
 * Normaliza el código de despacho para rutas de Firestore
 */
function cleanCode(code: string): string {
  return (code || '').toUpperCase().trim().replace(/[^A-Z0-9_-]/g, '_')
}

/**
 * Sincroniza el catálogo de empresas del despacho hacia Firestore
 */
export async function syncEmpresasToCloud(
  codigoDespacho: string,
  empresas: EmpresaEntity[]
): Promise<void> {
  const c = cleanCode(codigoDespacho)
  if (!c || !empresas || empresas.length === 0) return

  try {
    for (const emp of empresas) {
      if (!emp.id && !emp.ruc) continue
      const docId = String(emp.id || emp.ruc)
      const empRef = doc(firestore, 'despachos', c, 'empresas', docId)

      const payload = {
        id: emp.id || docId,
        nombre: emp.nombre || 'Sin Nombre',
        razonSocial: emp.nombre || 'Sin Nombre',
        representanteLegal: emp.responsable || '',
        ruc: emp.ruc || '',
        tipo: emp.tipo || 'General',
        regimen: emp.regimen || 'General',
        categoriaNegocio: emp.categoriaNegocio || '',
        sector: emp.sector || '',
        responsable: emp.responsable || '',
        fechaInicio: emp.fechaInicio || '',
        obligadoContabilidad: emp.obligadoContabilidad ?? false,
        responsabilidadesTributarias: emp.responsabilidadesTributarias ?? null,
        esContribuyenteEspecial: emp.esContribuyenteEspecial ?? null,
        esAgenteRetencion: emp.esAgenteRetencion ?? null,
        esSectorPublico: emp.esSectorPublico ?? null,
        domicilioGalapagos: emp.domicilioGalapagos ?? null,
        feriadosLocales: emp.feriadosLocales ?? [],
        fuenteFeriadosLocales: emp.fuenteFeriadosLocales || '',
        provincia: emp.provincia || '',
        canton: emp.canton || '',
        telefono: emp.telefono || '',
        email: emp.email || '',
        ciudad: emp.ciudad || '',
        estado: emp.estado || 'Al día',
        salud: emp.salud ?? 100,
        pendientes: emp.pendientes ?? 0,
        completados: emp.completados ?? 0,
        ultimaActividad: emp.ultimaActividad || new Date().toISOString(),
        updatedAt: serverTimestamp()
      }

      await setDoc(empRef, payload, { merge: true })
    }
    console.log(`[MobileRelay] ✅ ${empresas.length} empresas sincronizadas en la nube para móvil`)
  } catch (err) {
    console.warn('[MobileRelay] Error sincronizando empresas a Firestore:', err)
  }
}

/**
 * Sincroniza vencimientos tributarios próximos hacia Firestore
 */
export async function syncDeadlinesToCloud(
  codigoDespacho: string,
  deadlines: Array<{
    id: string
    empresaId: string
    eventoId: string
    empresaNombre: string
    ruc: string
    tipoObligacion: string
    periodo: string
    fechaLimite: string
    novenoDigito?: string
    estado: 'pendiente' | 'declarado' | 'vencido' | 'urgente'
    notas?: string
  }>
): Promise<void> {
  const c = cleanCode(codigoDespacho)
  if (!c || !deadlines) return

  try {
    const batchSize = 20
    for (let i = 0; i < deadlines.length; i += batchSize) {
      const chunk = deadlines.slice(i, i + batchSize)
      await Promise.all(chunk.map(d => {
        const deadlineRef = doc(firestore, 'despachos', c, 'vencimientos', d.id)
        return setDoc(deadlineRef, {
          ...d,
          updatedAt: serverTimestamp()
        }, { merge: true })
      }))
    }
    console.log(`[MobileRelay] ✅ ${deadlines.length} vencimientos sincronizados en la nube`)
  } catch (err) {
    console.warn('[MobileRelay] Error sincronizando vencimientos:', err)
  }
}

/**
 * Escucha en tiempo real facturas y comprobantes escaneados desde el celular
 */
export function listenToMobileScans(
  codigoDespacho: string,
  onNewScan: (scan: MobileScanItem) => void
): Unsubscribe | null {
  const c = cleanCode(codigoDespacho)
  if (!c) return null

  try {
    const scansCol = collection(firestore, 'despachos', c, 'inbox_escaneos')

    const unsubscribe = onSnapshot(scansCol, (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        if (change.type === 'added' || change.type === 'modified') {
          const raw = change.doc.data() as any
          const isPending =
            (raw.status === 'pendiente' || raw.estado === 'pendiente') &&
            raw.status !== 'procesado' &&
            raw.estado !== 'procesado_desktop' &&
            raw.status !== 'descartado' &&
            raw.estado !== 'descartado'

          if (isPending) {
            const data: MobileScanItem = {
              id: change.doc.id,
              codigoDespacho: c,
              empresaId: raw.empresaId,
              empresaNombre: raw.empresaNombre || raw.razonSocial || 'Empresa General',
              ruc: raw.ruc || raw.empresaRuc || '',
              // No inventar fechas ni números cuando el OCR no los pudo leer.
              fecha: raw.fecha || raw.fechaEmision || '',
              fechaEmision: raw.fechaEmision || raw.fecha || '',
              numeroComprobante: raw.numeroComprobante || '',
              autorizacion: raw.autorizacion || raw.autorizacionSri || '',
              autorizacionSri: raw.autorizacionSri || raw.autorizacion,
              subtotal: Number(raw.subtotal) || 0,
              iva: Number(raw.iva) || 0,
              total: Number(raw.total) || 0,
              // Un tipo desconocido queda pendiente; nunca asumir automáticamente una compra.
              tipoComprobante: raw.tipoComprobante || '',
              emisorNombre: raw.emisorNombre,
              emisorRuc: raw.emisorRuc,
              imageUrl: raw.imageUrl,
              imageBase64: raw.imageBase64,
              notas: raw.notas,
              status: 'pendiente',
              estado: raw.estado || 'pendiente',
              scannedAt: raw.scannedAt || raw.createdAt || new Date().toISOString(),
              scannedBy: raw.scannedBy || raw.escaneadoPor || raw.escaneadoPorNombre
            }
            console.log('[MobileRelay] 📥 Escaneo detectado desde móvil:', data)
            onNewScan(data)
          }
        }
      })
    }, (err) => {
      console.warn('[MobileRelay] Error en listener de escaneos móviles:', err)
    })

    return unsubscribe
  } catch (err) {
    console.error('[MobileRelay] No se pudo inicializar listener de escaneos:', err)
    return null
  }
}

/**
 * Marca un comprobante escaneado como procesado / contabilizado
 */
export async function markScanProcessed(
  codigoDespacho: string,
  scanId: string,
  action: 'procesado' | 'descartado' = 'procesado',
  asientoId?: string
): Promise<void> {
  const c = cleanCode(codigoDespacho)
  if (!c || !scanId) return

  try {
    const scanRef = doc(firestore, 'despachos', c, 'inbox_escaneos', scanId)
    await updateDoc(scanRef, {
      status: action,
      estado: action === 'procesado' ? 'procesado_desktop' : 'descartado',
      asientoIdRef: asientoId || null,
      processedAt: serverTimestamp()
    })
    console.log(`[MobileRelay] ✅ Escaneo ${scanId} marcado como ${action} en Firestore`)
  } catch (err) {
    console.error('[MobileRelay] Error actualizando estado de escaneo:', err)
  }
}

export interface MobileVencimientoUpdate {
  id: string
  eventoId: string
  empresaId: string
  estado: 'pendiente' | 'declarado' | 'vencido' | 'urgente'
  creadoDesdeMovil?: boolean
  tipoObligacion?: string
  periodo?: string
  fechaLimite?: string
  notas?: string
}

export function listenToMobileVencimientos(
  codigoDespacho: string,
  onUpdate: (item: MobileVencimientoUpdate) => void
): Unsubscribe | null {
  const c = cleanCode(codigoDespacho)
  if (!c) return null
  try {
    return onSnapshot(collection(firestore, 'despachos', c, 'vencimientos'), snapshot => {
      snapshot.docChanges().forEach(change => {
        if (change.type !== 'added' && change.type !== 'modified') return
        const data = change.doc.data() as any
        const creadoDesdeMovil = Boolean(data._creadoDesdeMovil)
        if ((!data._updatedByMobile && !creadoDesdeMovil) || data._procesadoDesktop || !data.empresaId) return
        onUpdate({
          id: change.doc.id,
          eventoId: data.eventoId ? String(data.eventoId) : '',
          empresaId: String(data.empresaId),
          estado: data.estado || 'pendiente',
          creadoDesdeMovil,
          tipoObligacion: data.tipoObligacion || '',
          periodo: data.periodo || '',
          fechaLimite: data.fechaLimite || '',
          notas: data.notas || ''
        })
      })
    }, error => console.warn('[MobileRelay] Error escuchando cambios de vencimientos:', error))
  } catch (error) {
    console.warn('[MobileRelay] No se pudo escuchar cambios de vencimientos móviles:', error)
    return null
  }
}

export async function markMobileVencimientoProcessed(codigoDespacho: string, vencimientoId: string, eventoId?: string): Promise<void> {
  const c = cleanCode(codigoDespacho)
  if (!c || !vencimientoId) return
  await updateDoc(doc(firestore, 'despachos', c, 'vencimientos', vencimientoId), {
    eventoId: eventoId || vencimientoId,
    _updatedByMobile: false,
    _creadoDesdeMovil: false,
    _procesadoDesktop: true,
    updatedAt: serverTimestamp()
  })
}

/**
 * Escucha empresas o clientes creados desde el celular para sincronizarlos al Desktop
 */
export async function markMobileEmpresaProcessed(codigoDespacho: string, empresaId: string, canonicalEmpresaId?: string | number): Promise<void> {
  const c = cleanCode(codigoDespacho)
  if (!c || !empresaId) return
  if (canonicalEmpresaId !== undefined && String(canonicalEmpresaId) !== String(empresaId)) {
    await deleteDoc(doc(firestore, 'despachos', c, 'empresas', empresaId))
    return
  }
  await updateDoc(doc(firestore, 'despachos', c, 'empresas', empresaId), {
    _creadoDesdeMovil: false,
    _procesadoDesktop: true,
    updatedAt: serverTimestamp()
  })
}

export function listenToMobileEmpresas(
  codigoDespacho: string,
  onNewEmpresa: (empresa: any) => void
): Unsubscribe | null {
  const c = cleanCode(codigoDespacho)
  if (!c) return null

  try {
    const empCol = collection(firestore, 'despachos', c, 'empresas')
    const unsubscribe = onSnapshot(empCol, (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        if (change.type === 'added' || change.type === 'modified') {
          const data = change.doc.data() as any
          if (data._creadoDesdeMovil && !data._procesadoDesktop) {
            console.log('[MobileRelay] 🏢 Empresa recibida desde móvil:', data)
            onNewEmpresa({ id: change.doc.id, ...data })
          }
        }
      })
    }, (err) => {
      console.warn('[MobileRelay] Error en listener de empresas móviles:', err)
    })

    return unsubscribe
  } catch (err) {
    console.error('[MobileRelay] No se pudo inicializar listener de empresas móviles:', err)
    return null
  }
}

export interface MobileLoteItem {
  id: string
  loteId: string
  zipFileName: string
  downloadUrl?: string
  storagePath?: string
  despachoCode: string
  uploadedBy?: string
  totalPhotos: number
  zipSizeBytes?: number
  manifest?: Array<{
    scanId: string
    archivo: string
    empresaId?: string
    empresaNombre?: string
    tipoComprobante?: string
    numeroComprobante?: string
    total?: number
    fechaEmision?: string
    capturedAt?: string
    notas?: string
  }>
  estado: 'pendiente_descarga' | 'descargado' | 'procesado'
  createdAt?: any
}

/**
 * Escucha en tiempo real lotes de fotos ZIP empaquetadas desde el móvil
 */
export function listenToMobileLotes(
  codigoDespacho: string,
  onNewLote: (lote: MobileLoteItem) => void
): Unsubscribe | null {
  const c = cleanCode(codigoDespacho)
  if (!c) return null

  try {
    const lotesCol = collection(firestore, 'despachos', c, 'lotes_pendientes')
    const q = query(lotesCol, where('estado', '==', 'pendiente_descarga'))

    const unsubscribe = onSnapshot(q, (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        if (change.type === 'added') {
          const data = { id: change.doc.id, ...change.doc.data() } as MobileLoteItem
          console.log('[MobileRelay] 📦 Nuevo lote de fotos recibido desde móvil:', data)
          onNewLote(data)
        }
      })
    }, (err) => {
      console.warn('[MobileRelay] Error en listener de lotes móviles:', err)
    })

    return unsubscribe
  } catch (err) {
    console.error('[MobileRelay] No se pudo inicializar listener de lotes móviles:', err)
    return null
  }
}

/**
 * Marca un lote de fotos como procesado por el Desktop
 */
export async function markLoteProcessed(
  codigoDespacho: string,
  loteId: string
): Promise<void> {
  const c = cleanCode(codigoDespacho)
  if (!c || !loteId) return

  try {
    const loteRef = doc(firestore, 'despachos', c, 'lotes_pendientes', loteId)
    await updateDoc(loteRef, {
      estado: 'procesado',
      processedAt: serverTimestamp()
    })
  } catch (err) {
    console.error('[MobileRelay] Error marcando lote como procesado:', err)
  }
}

export interface ArchivoSyncItem {
  id: string
  empresaId: string
  empresaNombre: string
  nombre: string
  carpeta: 'facturas' | 'retenciones' | 'extractos' | 'conciliaciones' | 'balances' | 'otros'
  extension: 'pdf' | 'xml' | 'xlsx' | 'docx' | 'img' | 'otro'
  smartTag?: 'factura' | 'retencion' | 'comprobante' | 'balance' | 'conciliacion'
  tamanioBytes: number
  url?: string
  fechaCreacion: string
  subidoPor?: string
  estadoContable?: 'contabilizado' | 'conciliado' | 'pendiente'
  origen?: 'disco_duro' | 'nube'
  fullPath?: string
}

/**
 * Sincroniza metadatos de archivos del disco duro hacia Firestore
 * para que se visualicen en el módulo de Archivos de la app móvil.
 */
export async function syncArchivosToCloud(
  codigoDespacho: string,
  archivos: ArchivoSyncItem[]
): Promise<void> {
  const c = cleanCode(codigoDespacho)
  if (!c || !archivos || archivos.length === 0) return

  try {
    for (const arch of archivos) {
      const archRef = doc(firestore, 'despachos', c, 'archivos_digitales', arch.id)
      // La ruta absoluta pertenece únicamente al disco del equipo anfitrión.
      // No debe publicarse en Firestore ni exponerse a dispositivos móviles.
      const cloudMetadata = { ...arch }
      delete cloudMetadata.fullPath

      await setDoc(archRef, {
        ...cloudMetadata,
        origen: 'disco_duro',
        updatedAt: serverTimestamp()
      }, { merge: true })
    }
    console.log(`[MobileRelay] 📁 ${archivos.length} archivos del disco duro sincronizados para el móvil`)
  } catch (err) {
    console.warn('[MobileRelay] Error sincronizando archivos del disco a Firestore:', err)
  }
}
