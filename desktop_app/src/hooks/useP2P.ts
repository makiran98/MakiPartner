import { useState, useRef, useCallback, useEffect } from 'react'

// ─── Tipos ─────────────────────────────────────────────────────────────────────
export type P2PRole = 'jefe' | 'empleado'
export type P2PStatus = 'desconectado' | 'conectando' | 'esperando-peer' | 'conectado' | 'transfiriendo' | 'completado' | 'error'

export interface TransferInfo {
  fileName: string
  fileSize: number
  bytesReceived: number
  progress: number // 0-100
  direction: 'enviando' | 'recibiendo'
  blob?: Blob
}

export interface UseP2PReturn {
  status: P2PStatus
  role: P2PRole | null
  peerConnected: boolean
  transfer: TransferInfo | null
  connect: (role: P2PRole) => void
  disconnect: () => void
  sendFile: (file: File) => Promise<void>
}

const SIGNALING_URL = 'ws://localhost:4001'
const CHUNK_SIZE = 64 * 1024 // 64 KB por chunk
const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }]

export function useP2P(onFileReceived?: (info: TransferInfo) => void): UseP2PReturn {
  const [status, setStatus] = useState<P2PStatus>('desconectado')
  const [role, setRole] = useState<P2PRole | null>(null)
  const [peerConnected, setPeerConnected] = useState(false)
  const [transfer, setTransfer] = useState<TransferInfo | null>(null)

  const wsRef = useRef<WebSocket | null>(null)
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const dcRef = useRef<RTCDataChannel | null>(null)

  // Estado de recepción
  const recvRef = useRef<{ chunks: ArrayBuffer[]; received: number; meta: { name: string; size: number } | null }>({
    chunks: [], received: 0, meta: null
  })

  // ─── Limpiar DataChannel ───────────────────────────────────────────────────
  const setupDataChannel = useCallback((dc: RTCDataChannel) => {
    dcRef.current = dc
    dc.binaryType = 'arraybuffer'

    dc.onopen = () => {
      setStatus('conectado')
    }

    dc.onmessage = (event) => {
      if (typeof event.data === 'string') {
        // Mensaje de control: metadata del archivo
        const meta = JSON.parse(event.data)
        recvRef.current = { chunks: [], received: 0, meta }
        setTransfer({ fileName: meta.name, fileSize: meta.size, bytesReceived: 0, progress: 0, direction: 'recibiendo' })
      } else {
        // Chunk binario
        const chunk = event.data as ArrayBuffer
        recvRef.current.chunks.push(chunk)
        recvRef.current.received += chunk.byteLength

        const { received, meta } = recvRef.current
        if (!meta) return

        const progress = Math.round((received / meta.size) * 100)
        setTransfer(t => t ? { ...t, bytesReceived: received, progress } : null)

        if (received >= meta.size) {
          // Archivo completo
          const blob = new Blob(recvRef.current.chunks)
          const info: TransferInfo = {
            fileName: meta.name,
            fileSize: meta.size,
            bytesReceived: received,
            progress: 100,
            direction: 'recibiendo',
            blob
          }
          setTransfer(info)
          setStatus('completado')
          if (onFileReceived) onFileReceived(info)
          recvRef.current = { chunks: [], received: 0, meta: null }
        }
      }
    }

    dc.onerror = () => setStatus('error')
    dc.onclose = () => {
      if (status !== 'completado') setStatus('esperando-peer')
    }
  }, [onFileReceived, status])

  // ─── Conectar al servidor de señalización ─────────────────────────────────
  const connect = useCallback((selectedRole: P2PRole) => {
    setStatus('conectando')
    setRole(selectedRole)

    const ws = new WebSocket(SIGNALING_URL)
    wsRef.current = ws

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'register', role: selectedRole }))
    }

    ws.onmessage = async (event) => {
      const msg = JSON.parse(event.data)

      if (msg.type === 'registered') {
        setStatus('esperando-peer')
      }

      if (msg.type === 'peer-connected') {
        setPeerConnected(true)

        if (selectedRole === 'jefe') {
          // El jefe inicia la conexión WebRTC
          const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS })
          pcRef.current = pc

          const dc = pc.createDataChannel('file-transfer', { ordered: true })
          setupDataChannel(dc)

          pc.onicecandidate = (e) => {
            if (e.candidate) {
              ws.send(JSON.stringify({ type: 'ice-candidate', candidate: e.candidate }))
            }
          }

          const offer = await pc.createOffer()
          await pc.setLocalDescription(offer)
          ws.send(JSON.stringify({ type: 'offer', sdp: offer }))
        }
      }

      if (msg.type === 'peer-disconnected') {
        setPeerConnected(false)
        setStatus('esperando-peer')
      }

      if (msg.type === 'offer' && selectedRole === 'empleado') {
        const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS })
        pcRef.current = pc

        pc.ondatachannel = (e) => setupDataChannel(e.channel)

        pc.onicecandidate = (e) => {
          if (e.candidate) {
            ws.send(JSON.stringify({ type: 'ice-candidate', candidate: e.candidate }))
          }
        }

        await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp))
        const answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)
        ws.send(JSON.stringify({ type: 'answer', sdp: answer }))
      }

      if (msg.type === 'answer') {
        await pcRef.current?.setRemoteDescription(new RTCSessionDescription(msg.sdp))
      }

      if (msg.type === 'ice-candidate') {
        try {
          await pcRef.current?.addIceCandidate(new RTCIceCandidate(msg.candidate))
        } catch {}
      }
    }

    ws.onerror = () => setStatus('error')
    ws.onclose = () => {
      if (status !== 'completado') setStatus('desconectado')
      setPeerConnected(false)
    }
  }, [setupDataChannel, status])

  // ─── Enviar archivo ────────────────────────────────────────────────────────
  const sendFile = useCallback(async (file: File) => {
    const dc = dcRef.current
    if (!dc || dc.readyState !== 'open') {
      alert('El canal P2P no está listo. Asegúrate de que ambas partes estén conectadas.')
      return
    }

    setStatus('transfiriendo')
    setTransfer({ fileName: file.name, fileSize: file.size, bytesReceived: 0, progress: 0, direction: 'enviando' })

    // Enviar metadatos
    dc.send(JSON.stringify({ name: file.name, size: file.size }))

    // Enviar chunks
    const buffer = await file.arrayBuffer()
    let offset = 0
    while (offset < buffer.byteLength) {
      // Esperar si el buffer está lleno (control de flujo)
      while (dc.bufferedAmount > 1024 * 1024) {
        await new Promise(r => setTimeout(r, 50))
      }
      const chunk = buffer.slice(offset, offset + CHUNK_SIZE)
      dc.send(chunk)
      offset += chunk.byteLength

      const progress = Math.round((offset / buffer.byteLength) * 100)
      setTransfer(t => t ? { ...t, bytesReceived: offset, progress } : null)
    }

    setStatus('completado')
  }, [])

  // ─── Desconectar ──────────────────────────────────────────────────────────
  const disconnect = useCallback(() => {
    dcRef.current?.close()
    pcRef.current?.close()
    wsRef.current?.close()
    dcRef.current = null
    pcRef.current = null
    wsRef.current = null
    setStatus('desconectado')
    setRole(null)
    setPeerConnected(false)
    setTransfer(null)
  }, [])

  useEffect(() => () => disconnect(), [disconnect])

  return { status, role, peerConnected, transfer, connect, disconnect, sendFile }
}
