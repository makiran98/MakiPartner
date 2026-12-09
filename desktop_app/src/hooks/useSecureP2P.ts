import { useState, useEffect, useCallback } from 'react'

const isElectron = typeof window !== 'undefined' && !!(window as any).makiElectron?.p2p
const p2pApi = isElectron ? (window as any).makiElectron.p2p : null

export interface P2PInfo {
  running: boolean
  localIP: string
  wireguardIP: string | null
  lanIP: string | null
  port: number
  upnpActive: boolean
  inviteToken: string | null
  tokenExpiresIn: string
  tokenExpired: boolean
  clientCount: number
  authorizedDevices: any[]
  pendingDevices: any[]
  userPermissions: Record<string, any>
  onlineUsers: any[]
}

export function useSecureP2P() {
  const [info, setInfo] = useState<P2PInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  // Fetch initial info
  const fetchInfo = useCallback(async () => {
    if (!p2pApi) return
    try {
      const data = await p2pApi.getServerInfo()
      setInfo(data)
    } catch (err: any) {
      setError(err.message)
    }
  }, [])

  useEffect(() => {
    let isMounted = true
    const safeSetInfo = (newInfo: P2PInfo | null) => {
      if (isMounted) setInfo(newInfo)
    }
    const safeSetError = (err: string | null) => {
      if (isMounted) setError(err)
    }

    const safeFetchInfo = async () => {
      if (!p2pApi) return
      try {
        const data = await p2pApi.getServerInfo()
        safeSetInfo(data)
      } catch (err: any) {
        safeSetError(err.message)
      }
    }

    safeFetchInfo()
    if (!p2pApi) return

    const handleReady = (newInfo: P2PInfo) => safeSetInfo(newInfo)
    const handleError = (err: string) => safeSetError(err)
    const handleUserJoined = () => safeFetchInfo()
    const handleUserLeft = () => safeFetchInfo()
    const handleTokenRotated = (newInfo: P2PInfo) => safeSetInfo(newInfo)

    p2pApi.onServerReady?.(handleReady)
    p2pApi.onServerError?.(handleError)
    p2pApi.onUserJoined?.(handleUserJoined)
    p2pApi.onUserLeft?.(handleUserLeft)
    p2pApi.onTokenRotated?.(handleTokenRotated)

    // Check periodically
    const interval = setInterval(safeFetchInfo, 5000)

    return () => {
      isMounted = false
      clearInterval(interval)
    }
  }, [])

  const startServer = async () => {
    if (!p2pApi) return
    setLoading(true)
    setError(null)
    try {
      const newInfo = await p2pApi.startServer()
      setInfo(newInfo)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const stopServer = async () => {
    if (!p2pApi) return
    try {
      await p2pApi.stopServer()
      setInfo(prev => prev ? { ...prev, running: false, clientCount: 0, onlineUsers: [] } : null)
    } catch (err: any) {
      setError(err.message)
    }
  }

  const authorizeDevice = async (deviceId: string) => {
    if (!p2pApi) return
    try {
      const result = await p2pApi.authorizeDevice(deviceId)
      if (!result?.ok) throw new Error(result?.error || 'No se pudo autorizar el dispositivo')
      await fetchInfo()
    } catch (err: any) {
      setError(err.message)
    }
  }

  const revokeDevice = async (deviceId: string) => {
    if (!p2pApi) return
    try {
      await p2pApi.revokeDevice(deviceId)
      await fetchInfo()
    } catch (err: any) {
      setError(err.message)
    }
  }

  const setPermissions = async (userId: string, permissions: Record<string, any>) => {
    if (!p2pApi) return
    try {
      const ok = await p2pApi.setPermissions(userId, permissions)
      if (!ok) throw new Error('No se pudieron guardar los permisos del usuario')
      await fetchInfo()
    } catch (err: any) {
      setError(err.message)
    }
  }

  const rotateToken = async () => {
    if (!p2pApi) return
    try {
      await p2pApi.rotateToken()
    } catch (err: any) {
      setError(err.message)
    }
  }

  return {
    info,
    error,
    loading,
    startServer,
    stopServer,
    rotateToken,
    authorizeDevice,
    revokeDevice,
    setPermissions,
    fetchInfo,
    isAvailable: isElectron
  }
}
