/**
 * folderWatcherService.ts — Servicio de Vigía de Carpeta Local Desatendida
 * Escucha eventos del Folder Watcher de Electron y alimenta automáticamente
 * al buzón fiscal y al motor de asientos en tiempo real.
 */
import { procesarArchivoBuzon } from './autonomousBuzon'

const LLAVE_VIGIA_PATH = 'maki_vigia_folder_path'

export interface EstadoVigia {
  active: boolean
  folderPath: string | null
}

let empresaIdActual: string | number = '1'
let listenerConfigurado = false

/**
 * Configura la empresa activa que recibirá los comprobantes absorbidos por el vigía
 */
export function setEmpresaVigia(empresaId: string | number) {
  empresaIdActual = empresaId
}

/**
 * Selecciona una carpeta del sistema de archivos mediante el explorador nativo de Windows
 */
export async function seleccionarCarpetaVigia(): Promise<string | null> {
  const maki = (window as any).makiElectron
  if (!maki?.watcher?.selectFolder) {
    console.warn('[folderWatcherService] Electron watcher API no disponible.')
    return null
  }
  const res = await maki.watcher.selectFolder()
  if (res.ok && res.folderPath) {
    return res.folderPath
  }
  return null
}

/**
 * Inicia la vigilancia activa sobre una carpeta
 */
export async function iniciarVigia(
  folderPath: string,
  empresaId: string | number
): Promise<{ ok: boolean; error?: string }> {
  empresaIdActual = empresaId
  const maki = (window as any).makiElectron
  if (!maki?.watcher?.start) {
    return { ok: false, error: 'API de vigía no disponible en este entorno.' }
  }

  configurarListenerSiNecesario()

  const res = await maki.watcher.start(folderPath)
  if (res.ok) {
    try {
      localStorage.setItem(LLAVE_VIGIA_PATH, folderPath)
    } catch {}
    window.dispatchEvent(new CustomEvent('maki_vigia_estado_changed', { detail: { active: true, folderPath } }))
    return { ok: true }
  }
  return { ok: false, error: res.error || 'No se pudo iniciar el vigía.' }
}

/**
 * Detiene la vigilancia de carpeta
 */
export async function detenerVigia(): Promise<void> {
  const maki = (window as any).makiElectron
  if (maki?.watcher?.stop) {
    await maki.watcher.stop()
  }
  try {
    localStorage.removeItem(LLAVE_VIGIA_PATH)
  } catch {}
  window.dispatchEvent(new CustomEvent('maki_vigia_estado_changed', { detail: { active: false, folderPath: null } }))
}

/**
 * Consulta si el vigía está activo y qué carpeta está vigilando
 */
export async function obtenerEstadoVigia(): Promise<EstadoVigia> {
  const maki = (window as any).makiElectron
  if (!maki?.watcher?.getStatus) {
    return { active: false, folderPath: null }
  }
  return await maki.watcher.getStatus()
}

/**
 * Si el usuario tenía una carpeta vigilada previamente guardada, la reactiva automáticamente
 */
export async function autoIniciarVigiaSiGuardado(empresaId: string | number): Promise<void> {
  try {
    const savedPath = localStorage.getItem(LLAVE_VIGIA_PATH)
    if (savedPath) {
      console.log(`[Vigía Fiscal] Reactivando carpeta guardada: ${savedPath}`)
      await iniciarVigia(savedPath, empresaId)
    }
  } catch (e) {
    console.warn('[Vigía Fiscal] Error reactivando carpeta:', e)
  }
}

/**
 * Configura el listener IPC de archivos detectados una sola vez
 */
function configurarListenerSiNecesario() {
  if (listenerConfigurado) return
  const maki = (window as any).makiElectron
  if (!maki?.watcher?.onFileDetected) return

  maki.watcher.onFileDetected(async (data: { fileName: string; content: string; isBinary: boolean; fullPath: string }) => {
    console.log(`[folderWatcherService] Archivo absorbido por el vigía: ${data.fileName}`)
    try {
      // Ingesta autónoma en el buzón
      await procesarArchivoBuzon(data.fileName, data.content, String(empresaIdActual))

      // Emitir notificación global en la app
      window.dispatchEvent(new CustomEvent('maki_notif_push', {
        detail: {
          tipo: 'info',
          titulo: '📥 Factura Ingerida por el Vigía',
          mensaje: `Se detectó y procesó automáticamente: ${data.fileName}`,
          tiempo: 'Ahora'
        }
      }))
    } catch (err) {
      console.error('[folderWatcherService] Error procesando archivo vigilado:', err)
    }
  })

  listenerConfigurado = true
}
