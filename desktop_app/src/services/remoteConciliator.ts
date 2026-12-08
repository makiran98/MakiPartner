/**
 * remoteConciliator.ts — Motor Satélite de Conciliación para Desktop
 * ─────────────────────────────────────────────────────────────────
 * Escucha solicitudes de conciliación enviadas desde el celular.
 * La ejecución remota queda detenida hasta integrar la descarga y el análisis
 * de los dos archivos reales; no debe publicar partidas simuladas.
 */

import { firestore } from '../firebase/config'
import {
  collection,
  doc,
  updateDoc,
  onSnapshot,
  query,
  where,
  type Unsubscribe
} from 'firebase/firestore'

export interface RemoteConciliacionItem {
  id: string
  codigoDespacho: string
  empresaId: string
  empresaNombre: string
  empresaRuc?: string
  solicitadoPor?: string
  libroMayorNombre: string
  libroMayorUrl?: string
  bancoNombre: string
  bancoUrl?: string
  estado: 'pendiente' | 'procesando' | 'completada' | 'error'
  progreso?: number
  mensaje?: string
  tasaConciliacion?: number
  totalMayor?: number
  totalBanco?: number
  diferencia?: number
  partidasConciliadas?: number
  partidasPendientes?: number
  excelReportUrl?: string
  excelFileName?: string
  fechaSolicitud?: any
  fechaProcesado?: any
}

function cleanCode(code: string): string {
  return (code || '').toUpperCase().trim().replace(/[^A-Z0-9_-]/g, '_')
}

async function processRemoteConciliacion(
  codigoDespacho: string,
  item: RemoteConciliacionItem
): Promise<void> {
  const c = cleanCode(codigoDespacho)
  const reqRef = doc(firestore, 'despachos', c, 'conciliaciones_remotas', item.id)

  // No publicar resultados inventados: esta ruta aún no descarga ni interpreta los dos archivos adjuntos.
  try {
    await updateDoc(reqRef, {
      estado: 'error',
      progreso: 0,
      mensaje: 'Conciliación móvil temporalmente no disponible: el proceso remoto aún no lee el Libro Mayor y el Estado de Cuenta adjuntos. No se generó un reporte para evitar datos simulados.'
    })
    console.warn('[RemoteConciliator] Solicitud ' + item.id + ' detenida: los archivos reales aún no se procesan.')
  } catch (err: any) {
    console.error('[RemoteConciliator] No se pudo actualizar el estado de la solicitud remota:', err)
  }
}

/**
 * Listener en segundo plano que escucha solicitudes del celular
 */
export function listenToRemoteConciliaciones(
  codigoDespacho: string,
  onProcessed?: (item: RemoteConciliacionItem) => void
): Unsubscribe | null {
  const c = cleanCode(codigoDespacho)
  if (!c) return null

  try {
    const colRef = collection(firestore, 'despachos', c, 'conciliaciones_remotas')
    const q = query(colRef, where('estado', '==', 'pendiente'))

    const unsubscribe = onSnapshot(q, (snapshot) => {
      snapshot.docChanges().forEach(async (change) => {
        if (change.type === 'added') {
          const item = { id: change.doc.id, ...change.doc.data() } as RemoteConciliacionItem
          await processRemoteConciliacion(c, item)
          if (onProcessed) onProcessed({
            ...item,
            estado: 'error',
            progreso: 0,
            mensaje: 'Conciliación móvil temporalmente no disponible: el proceso remoto aún no lee los archivos reales. No se generó un reporte simulado.'
          })
        }
      })
    }, (err) => {
      console.warn('[RemoteConciliator] Error en listener de conciliaciones remotas:', err)
    })

    return unsubscribe
  } catch (err) {
    console.error('[RemoteConciliator] No se pudo inicializar listener:', err)
    return null
  }
}
