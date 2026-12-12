/**
 * webrtcTransfer.ts — Motor de Transferencia Ultrarrápida P2P mediante RTCDataChannel
 * Permite descargar y subir archivos a velocidad nativa directa de máquina a máquina (LAN / Internet)
 * sin consumir cuotas de almacenamiento ni tokens de Firebase, y sin saturar brokers MQTT.
 */

// ─── Configuración de Servidores STUN Públicos de Alta Disponibilidad ───────
export const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:stun.services.mozilla.com' },
    { urls: 'stun:stun.nextcloud.com:443' },
    // ── Servidores TURN de Relevo (Superan Symmetric NAT / CGNAT / Redes Móviles 4G) ──
    { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
    { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
    { urls: 'turns:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
    { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
    { urls: 'turn:openrelay.metered.ca:80?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
  ],
  iceCandidatePoolSize: 8,
}

const CHUNK_SIZE = 64 * 1024 // 64 KB por fragmento binario
const BUFFERED_THRESHOLD = 256 * 1024 // 256 KB límite de contrapresión (backpressure)
const MAX_FILE_TRANSFER_BYTES = 50 * 1024 * 1024

// ─── Helper de Contrapresión (Evita saturar el buffer SCTP del canal) ─────────
async function waitForBufferedAmountLow(channel: RTCDataChannel): Promise<void> {
  if (channel.bufferedAmount <= BUFFERED_THRESHOLD) return
  return new Promise((resolve) => {
    const onLow = () => {
      channel.removeEventListener('bufferedamountlow', onLow)
      resolve()
    }
    channel.bufferedAmountLowThreshold = 64 * 1024
    channel.addEventListener('bufferedamountlow', onLow)
  })
}

// ─── Helper: Enviar ArrayBuffer completo en chunks con control de flujo ───────
async function streamArrayBuffer(
  channel: RTCDataChannel,
  buffer: ArrayBuffer,
  onProgress?: (pct: number) => void
): Promise<void> {
  const total = buffer.byteLength
  let offset = 0

  while (offset < total) {
    await waitForBufferedAmountLow(channel)
    const end = Math.min(offset + CHUNK_SIZE, total)
    const chunk = buffer.slice(offset, end)
    channel.send(chunk)
    offset = end
    if (onProgress) {
      onProgress(Math.min(100, Math.round((offset / total) * 100)))
    }
  }
}

// ─── Helper: Concatenar lista de ArrayBuffers en uno solo ─────────────────────
function concatArrayBuffers(chunks: ArrayBuffer[], totalBytes: number): ArrayBuffer {
  const result = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    result.set(new Uint8Array(chunk), offset)
    offset += chunk.byteLength
  }
  return result.buffer
}

// ============================================================================
// LADO JEFE (HOST): Escucha solicitudes WebRTC y sirve archivos locales
// ============================================================================

interface HostClientSession {
  pc: RTCPeerConnection
  channel: RTCDataChannel | null
  pendingCandidates: RTCIceCandidateInit[]
  remoteDescSet: boolean
  activeUpload: {
    reqId: string
    fileName: string
    subdir: string
    totalBytes: number
    chunks: ArrayBuffer[]
    receivedBytes: number
  } | null
}

const hostSessions = new Map<string, HostClientSession>()
let isHostListenerActive = false

export function startWebRTCHostListener(): () => void {
  if (isHostListenerActive) return () => {}
  isHostListenerActive = true

  const handleSignal = async (e: Event) => {
    const detail = (e as CustomEvent).detail
    if (!detail || !detail.clientId || !detail.signal) return

    const { clientId, signal } = detail
    const electronP2P = (window as any).makiElectron?.p2p
    const electronFolder = (window as any).makiElectron?.folder

    if (!electronP2P) return

    let session = hostSessions.get(clientId)

    if (signal.type === 'offer') {
      // Limpiar sesión previa si existe
      if (session) {
        try { session.pc.close() } catch {}
        hostSessions.delete(clientId)
      }

      const pc = new RTCPeerConnection(RTC_CONFIG)
      session = { pc, channel: null, pendingCandidates: [], remoteDescSet: false, activeUpload: null }
      hostSessions.set(clientId, session)

      pc.onicecandidate = (evt) => {
        if (evt.candidate) {
          electronP2P.sendWebRTCSignal(clientId, {
            type: 'candidate',
            candidate: evt.candidate.toJSON(),
          })
        }
      }

      pc.ondatachannel = (evt) => {
        const dc = evt.channel
        dc.binaryType = 'arraybuffer'
        session!.channel = dc

        console.log(`[WebRTC Host] Canal de datos abierto para cliente: ${clientId}`)

        dc.onmessage = async (msgEvt) => {
          // 1. Mensaje de Control (JSON en texto)
          if (typeof msgEvt.data === 'string') {
            try {
              const req = JSON.parse(msgEvt.data)

              // Solicitud de descarga de archivo por parte del empleado
              if (req.type === 'download_req') {
                const { reqId, fileName, subdir } = req
                console.log(`[WebRTC Host] Solicitud de descarga: ${fileName} (${subdir || 'raíz'})`)

                if (!electronFolder) {
                  dc.send(JSON.stringify({ type: 'download_error', reqId, error: 'Electron folder no disponible' }))
                  return
                }

                const fileResult = await electronFolder.readFileBuffer(subdir || '', fileName)
                if (!fileResult.ok || !fileResult.buffer) {
                  dc.send(JSON.stringify({ type: 'download_error', reqId, error: fileResult.error || 'No se pudo leer el archivo' }))
                  return
                }

                const buffer: ArrayBuffer = fileResult.buffer
                const totalBytes = buffer.byteLength
                if (!Number.isSafeInteger(totalBytes) || totalBytes <= 0 || totalBytes > MAX_FILE_TRANSFER_BYTES) {
                  dc.send(JSON.stringify({ type: 'download_error', reqId, error: 'El archivo supera el límite permitido de 50 MB o está vacío.' }))
                  return
                }

                // Anunciar inicio de la descarga
                dc.send(JSON.stringify({
                  type: 'download_start',
                  reqId,
                  fileName,
                  totalBytes,
                  chunkSize: CHUNK_SIZE,
                }))

                // Transmitir chunks binarios a máxima velocidad
                await streamArrayBuffer(dc, buffer)

                // Anunciar fin de la descarga
                dc.send(JSON.stringify({ type: 'download_done', reqId, fileName }))
                console.log(`[WebRTC Host] Archivo enviado con éxito: ${fileName} (${totalBytes} bytes)`)
              }

              // Solicitud de subida de archivo por parte del empleado
              else if (req.type === 'upload_start') {
                const { reqId, fileName, subdir, totalBytes } = req
                const validName = typeof fileName === 'string' && fileName.length > 0 &&
                  fileName.length <= 180 && fileName === fileName.trim() &&
                  !/[\\/\\\\<>:"|?*\\x00-\\x1f]/.test(fileName) &&
                  fileName !== '.' && fileName !== '..' && !/[. ]$/.test(fileName)
                const validSize = Number.isSafeInteger(totalBytes) &&
                  totalBytes > 0 && totalBytes <= MAX_FILE_TRANSFER_BYTES
                if (typeof reqId !== 'string' || reqId.length > 120 || !validName || !validSize ||
                    (subdir !== undefined && (typeof subdir !== 'string' || subdir.length > 1024 || /^[\\/\\\\]/.test(subdir) || subdir.split(/[\\/\\\\]+/).some((part: string) => part === '..' || part === '.')))) {
                  session!.activeUpload = null
                  dc.send(JSON.stringify({ type: 'upload_ack', reqId, ok: false, error: 'Nombre, ruta o tamaño de archivo no permitido (máximo 50 MB).' }))
                  return
                }
                console.log(`[WebRTC Host] Iniciando recepción de subida: ${fileName} (${totalBytes} bytes)`)
                session!.activeUpload = {
                  reqId,
                  fileName,
                  subdir: subdir || '',
                  totalBytes,
                  chunks: [],
                  receivedBytes: 0,
                }
              }

              // Fin de subida
              else if (req.type === 'upload_done') {
                const { reqId } = req
                const upload = session!.activeUpload
                if (upload && upload.reqId === reqId) {
                  session!.activeUpload = null
                  if (upload.receivedBytes !== upload.totalBytes) {
                    dc.send(JSON.stringify({ type: 'upload_ack', reqId, ok: false, error: 'La transferencia llegó incompleta o con tamaño inconsistente.' }))
                    return
                  }
                  const fullBuffer = concatArrayBuffers(upload.chunks, upload.receivedBytes)

                  if (electronFolder) {
                    const saveRes = await electronFolder.saveUploadedFile(upload.subdir, upload.fileName, fullBuffer)
                    dc.send(JSON.stringify({
                      type: 'upload_ack',
                      reqId,
                      ok: saveRes.ok,
                      fileName: saveRes.fileName || upload.fileName,
                      error: saveRes.error,
                    }))
                    // Notificar al Jefe para refrescar UI
                    window.dispatchEvent(new CustomEvent('folder-updated', { detail: { fileName: upload.fileName } }))
                  } else {
                    dc.send(JSON.stringify({ type: 'upload_ack', reqId, ok: false, error: 'Host sin acceso al FS' }))
                  }
                }
              }
            } catch (err: any) {
              console.error('[WebRTC Host] Error procesando mensaje de control:', err)
            }
          }

          // 2. Chunks binarios recibidos durante una subida de empleado
          else if (msgEvt.data instanceof ArrayBuffer) {
            const upload = session!.activeUpload
            if (upload) {
              const nextBytes = upload.receivedBytes + msgEvt.data.byteLength
              if (nextBytes > upload.totalBytes || nextBytes > MAX_FILE_TRANSFER_BYTES) {
                session!.activeUpload = null
                dc.send(JSON.stringify({ type: 'upload_ack', reqId: upload.reqId, ok: false, error: 'La transferencia excede el tamaño declarado o el límite de 50 MB.' }))
                return
              }
              upload.chunks.push(msgEvt.data)
              upload.receivedBytes = nextBytes
            }
          }
        }

        dc.onclose = () => {
          console.log(`[WebRTC Host] Canal cerrado con cliente: ${clientId}`)
          if (session) session.channel = null
        }
      }

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(signal))
        session.remoteDescSet = true
        // Procesar candidatos que hayan llegado antes de configurar la descripción remota
        for (const cand of session.pendingCandidates) {
          try { await pc.addIceCandidate(new RTCIceCandidate(cand)) } catch {}
        }
        session.pendingCandidates = []

        const answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)

        electronP2P.sendWebRTCSignal(clientId, {
          type: 'answer',
          sdp: answer.sdp,
        })
      } catch (sdpErr) {
        console.error('[WebRTC Host] Error en handshake SDP:', sdpErr)
      }
    } else if (signal.type === 'candidate' && session?.pc) {
      if (!session.remoteDescSet) {
        session.pendingCandidates.push(signal.candidate)
      } else {
        try {
          await session.pc.addIceCandidate(new RTCIceCandidate(signal.candidate))
        } catch (err) {
          console.warn('[WebRTC Host] Error agregando ICE candidate:', err)
        }
      }
    }
  }

  window.addEventListener('webrtc-signal-host', handleSignal)

  return () => {
    window.removeEventListener('webrtc-signal-host', handleSignal)
    isHostListenerActive = false
    for (const s of hostSessions.values()) {
      try { s.pc.close() } catch {}
    }
    hostSessions.clear()
  }
}

// ============================================================================
// LADO EMPLEADO (CLIENT): Conecta al Jefe e inicia transferencias
// ============================================================================

let clientPC: RTCPeerConnection | null = null
let clientDC: RTCDataChannel | null = null
let clientConnectPromise: Promise<RTCDataChannel> | null = null

// Cola de promesas activas para peticiones de descarga/subida
type PendingDownload = {
  resolve: (res: { buffer: ArrayBuffer; fileName: string }) => void
  reject: (err: any) => void
  onProgress?: (pct: number) => void
  fileName: string
  totalBytes: number
  chunks: ArrayBuffer[]
  receivedBytes: number
  timeoutId: any
}

type PendingUpload = {
  resolve: (res: { ok: boolean; fileName: string }) => void
  reject: (err: any) => void
  timeoutId: any
}

const pendingDownloads = new Map<string, PendingDownload>()
const pendingUploads = new Map<string, PendingUpload>()

/**
 * Establece o devuelve el RTCDataChannel activo hacia el Jefe
 */
export async function getWebRTCDataChannel(
  clientId: string,
  sendSignalFn: (signal: any) => void
): Promise<RTCDataChannel> {
  // Si ya está abierto y listo para transferir, devolver de inmediato (0ms de espera)
  if (clientDC && clientDC.readyState === 'open') {
    return clientDC
  }

  // Si ya hay una negociación en curso, esperar la misma promesa
  if (clientConnectPromise) {
    return clientConnectPromise
  }

  clientConnectPromise = new Promise<RTCDataChannel>((resolve, reject) => {
    try {
      if (clientPC) {
        try { clientPC.close() } catch {}
        clientPC = null
      }

      const pc = new RTCPeerConnection(RTC_CONFIG)
      clientPC = pc

      const dc = pc.createDataChannel('maki_fast_transfer', { ordered: true })
      dc.binaryType = 'arraybuffer'
      clientDC = dc

      let pendingClientCandidates: RTCIceCandidateInit[] = []
      let clientRemoteDescSet = false

      // Timeout ágil de 5 segundos para no bloquear la app si las NAT son simétricas
      const connectTimeout = setTimeout(() => {
        clientConnectPromise = null
        reject(new Error('Tiempo de espera agotado al conectar WebRTC P2P (failover a puente)'))
      }, 5000)

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') {
          clearTimeout(connectTimeout)
          clientConnectPromise = null
          reject(new Error('WebRTC connectionState falló'))
        }
      }
      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'failed') {
          clearTimeout(connectTimeout)
          clientConnectPromise = null
          reject(new Error('WebRTC ICE falló'))
        }
      }

      // Manejador de señalización de respuesta que viene del Jefe
      const onSignalResponse = async (evt: Event) => {
        const signal = (evt as CustomEvent).detail
        if (!signal) return

        if (signal.type === 'answer') {
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(signal))
            clientRemoteDescSet = true
            // Procesar candidatos que llegaron antes de la respuesta
            for (const cand of pendingClientCandidates) {
              try { await pc.addIceCandidate(new RTCIceCandidate(cand)) } catch {}
            }
            pendingClientCandidates = []
          } catch (e) {
            console.error('[WebRTC Client] Error configurando remote answer:', e)
          }
        } else if (signal.type === 'candidate') {
          if (!clientRemoteDescSet) {
            pendingClientCandidates.push(signal.candidate)
          } else {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(signal.candidate))
            } catch (e) {
              console.warn('[WebRTC Client] Error añadiendo candidate:', e)
            }
          }
        }
      }

      window.addEventListener('webrtc-signal-client', onSignalResponse)

      pc.onicecandidate = (evt) => {
        if (evt.candidate) {
          sendSignalFn({
            type: 'candidate',
            candidate: evt.candidate.toJSON(),
            clientId,
          })
        }
      }

      dc.onopen = () => {
        clearTimeout(connectTimeout)
        clientConnectPromise = null
        console.log('[WebRTC Client] ⚡ Canal P2P DataChannel conectado y listo para transferencias!')
        resolve(dc)
      }

      dc.onclose = () => {
        console.log('[WebRTC Client] Canal P2P cerrado.')
        window.removeEventListener('webrtc-signal-client', onSignalResponse)
        clientDC = null
        clientConnectPromise = null
      }

      dc.onerror = (err) => {
        console.error('[WebRTC Client] Error en DataChannel:', err)
      }

      // Procesar mensajes que llegan desde el Jefe (control o chunks de descarga)
      dc.onmessage = (msgEvt) => {
        // 1. Mensaje de Control
        if (typeof msgEvt.data === 'string') {
          try {
            const res = JSON.parse(msgEvt.data)

            // Inicio de descarga
            if (res.type === 'download_start') {
              const pending = pendingDownloads.get(res.reqId)
              if (pending) {
                if (!Number.isSafeInteger(res.totalBytes) || res.totalBytes <= 0 ||
                    res.totalBytes > MAX_FILE_TRANSFER_BYTES || typeof res.fileName !== 'string' ||
                    res.fileName.length === 0 || res.fileName.length > 180) {
                  clearTimeout(pending.timeoutId)
                  pendingDownloads.delete(res.reqId)
                  pending.reject(new Error('El servidor anunció un archivo inválido o superior a 50 MB.'))
                  return
                }
                pending.totalBytes = res.totalBytes
                pending.fileName = res.fileName
                if (pending.onProgress) pending.onProgress(0)
              }
            }

            // Fin de descarga
            else if (res.type === 'download_done') {
              const pending = pendingDownloads.get(res.reqId)
              if (pending) {
                clearTimeout(pending.timeoutId)
                pendingDownloads.delete(res.reqId)
                if (pending.receivedBytes !== pending.totalBytes) {
                  pending.reject(new Error('La descarga llegó incompleta o con tamaño inconsistente.'))
                  return
                }
                const fullBuffer = concatArrayBuffers(pending.chunks, pending.receivedBytes)
                if (pending.onProgress) pending.onProgress(100)
                pending.resolve({ buffer: fullBuffer, fileName: pending.fileName })
              }
            }

            // Error de descarga
            else if (res.type === 'download_error') {
              const pending = pendingDownloads.get(res.reqId)
              if (pending) {
                clearTimeout(pending.timeoutId)
                pendingDownloads.delete(res.reqId)
                pending.reject(new Error(res.error || 'Error al descargar archivo'))
              }
            }

            // Confirmación de subida
            else if (res.type === 'upload_ack') {
              const pending = pendingUploads.get(res.reqId)
              if (pending) {
                clearTimeout(pending.timeoutId)
                pendingUploads.delete(res.reqId)
                if (res.ok) {
                  pending.resolve({ ok: true, fileName: res.fileName })
                } else {
                  pending.reject(new Error(res.error || 'Error en servidor al guardar archivo'))
                }
              }
            }
          } catch (e) {
            console.error('[WebRTC Client] Error analizando respuesta:', e)
          }
        }

        // 2. Chunks binarios de descarga
        else if (msgEvt.data instanceof ArrayBuffer) {
          // El chunk pertenece a la descarga activa
          for (const pending of pendingDownloads.values()) {
            const nextBytes = pending.receivedBytes + msgEvt.data.byteLength
            if (nextBytes > pending.totalBytes || nextBytes > MAX_FILE_TRANSFER_BYTES) {
              clearTimeout(pending.timeoutId)
              pendingDownloads.delete([...pendingDownloads.entries()].find(([, value]) => value === pending)?.[0] || '')
              pending.reject(new Error('La descarga excede el tamaño anunciado o el límite de 50 MB.'))
              break
            }
            pending.chunks.push(msgEvt.data)
            pending.receivedBytes = nextBytes
            if (pending.onProgress && pending.totalBytes > 0) {
              const pct = Math.min(99, Math.round((pending.receivedBytes / pending.totalBytes) * 100))
              pending.onProgress(pct)
            }
            break
          }
        }
      }

      // Iniciar oferta SDP
      pc.createOffer().then(async (offer) => {
        await pc.setLocalDescription(offer)
        sendSignalFn({
          type: 'offer',
          sdp: offer.sdp,
          clientId,
        })
      }).catch((err) => {
        clearTimeout(connectTimeout)
        clientConnectPromise = null
        window.removeEventListener('webrtc-signal-client', onSignalResponse)
        reject(err)
      })
    } catch (err) {
      clientConnectPromise = null
      reject(err)
    }
  })

  return clientConnectPromise
}

/**
 * Descarga un archivo desde el Jefe a través del canal WebRTC DataChannel
 */
export async function downloadFileWebRTC(
  clientId: string,
  sendSignalFn: (signal: any) => void,
  fileName: string,
  subdir: string,
  onProgress?: (pct: number) => void
): Promise<{ buffer: ArrayBuffer; fileName: string }> {
  const dc = await getWebRTCDataChannel(clientId, sendSignalFn)
  const reqId = 'dl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)

  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      pendingDownloads.delete(reqId)
      reject(new Error(`Tiempo agotado al descargar ${fileName}`))
    }, 60000) // 1 min timeout para archivos grandes

    pendingDownloads.set(reqId, {
      resolve,
      reject,
      onProgress,
      fileName,
      totalBytes: 0,
      chunks: [],
      receivedBytes: 0,
      timeoutId,
    })

    // Enviar solicitud de descarga
    dc.send(JSON.stringify({
      type: 'download_req',
      reqId,
      fileName,
      subdir: subdir || '',
    }))
  })
}

/**
 * Sube un archivo al Jefe a través del canal WebRTC DataChannel
 */
export async function uploadFileWebRTC(
  clientId: string,
  sendSignalFn: (signal: any) => void,
  file: File,
  subdir: string,
  onProgress?: (pct: number) => void
): Promise<{ ok: boolean; fileName: string }> {
  if (!(file instanceof File)) throw new Error('Selecciona un archivo válido.')
  if (file.size <= 0 || file.size > MAX_FILE_TRANSFER_BYTES) {
    throw new Error('El archivo debe pesar entre 1 byte y 50 MB.')
  }
  if (!file.name || file.name.length > 180 || file.name !== file.name.trim() ||
      /[\\/\\<>:"|?*\\x00-\\x1f]/.test(file.name) || file.name === '.' ||
      file.name === '..' || /[. ]$/.test(file.name)) {
    throw new Error('El nombre del archivo contiene caracteres no permitidos.')
  }
  if (typeof subdir !== 'string' || subdir.length > 1024 ||
      /^[\\/\\]/.test(subdir) ||
      subdir.split(/[\\/\\]+/).some(part => part === '.' || part === '..')) {
    throw new Error('La carpeta de destino no es válida.')
  }
  const dc = await getWebRTCDataChannel(clientId, sendSignalFn)
  const reqId = 'up_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)

  const arrayBuffer = await file.arrayBuffer()

  return new Promise(async (resolve, reject) => {
    const timeoutId = setTimeout(() => {
      pendingUploads.delete(reqId)
      reject(new Error(`Tiempo agotado al subir ${file.name}`))
    }, 60000)

    pendingUploads.set(reqId, {
      resolve,
      reject,
      timeoutId,
    })

    try {
      // 1. Notificar inicio de subida
      dc.send(JSON.stringify({
        type: 'upload_start',
        reqId,
        fileName: file.name,
        subdir: subdir || '',
        totalBytes: arrayBuffer.byteLength,
      }))

      // 2. Transmitir el archivo con control de contrapresión
      await streamArrayBuffer(dc, arrayBuffer, onProgress)

      // 3. Notificar fin de subida
      dc.send(JSON.stringify({
        type: 'upload_done',
        reqId,
        fileName: file.name,
        subdir: subdir || '',
      }))
    } catch (err) {
      clearTimeout(timeoutId)
      pendingUploads.delete(reqId)
      reject(err)
    }
  })
}

/**
 * Consulta si el canal P2P de alta velocidad está actualmente abierto
 */
export function isWebRTCDataChannelOpen(): boolean {
  return !!(clientDC && clientDC.readyState === 'open')
}

/**
 * Cierra la conexión WebRTC del cliente
 */
export function closeWebRTCClient(): void {
  if (clientDC) {
    try { clientDC.close() } catch {}
    clientDC = null
  }
  if (clientPC) {
    try { clientPC.close() } catch {}
    clientPC = null
  }
  clientConnectPromise = null
  pendingDownloads.clear()
  pendingUploads.clear()
}
