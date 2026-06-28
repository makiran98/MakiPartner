import { createContext, useContext, useState, useCallback, type ReactNode } from 'react'

// ─── Tipos ─────────────────────────────────────────────────────────────────────
export type NotifType = 'archivo' | 'chat' | 'sistema' | 'p2p' | 'inventario'

export interface Notif {
  id: string
  type: NotifType
  title: string
  message: string
  time: Date
  read: boolean
  icon?: string
}

export interface NotifContextValue {
  notifs: Notif[]
  unreadCount: number
  addNotif: (n: Omit<Notif, 'id' | 'time' | 'read'>) => void
  markAllRead: () => void
  markRead: (id: string) => void
  clearAll: () => void
}

// ─── Contexto (interno) ────────────────────────────────────────────────────────
const NotifContext = createContext<NotifContextValue | null>(null)

// ─── Hook ─────────────────────────────────────────────────────────────────────
// eslint-disable-next-line react-refresh/only-export-components
export function useNotif(): NotifContextValue {
  const ctx = useContext(NotifContext)
  if (!ctx) throw new Error('useNotif debe usarse dentro de <NotifProvider>')
  return ctx
}

// ─── Provider ─────────────────────────────────────────────────────────────────
export function NotifProvider({ children }: { children: ReactNode }) {
  const [notifs, setNotifs] = useState<Notif[]>([
    {
      id: '1',
      type: 'sistema',
      title: 'Bienvenido a MakiPartner',
      message: 'El sistema está activo. Navega a Inventario para ver alertas de mantenimiento.',
      time: new Date(Date.now() - 5 * 60000),
      read: false,
      icon: '🚀'
    }
  ])

  const addNotif = useCallback((n: Omit<Notif, 'id' | 'time' | 'read'>) => {
    const newNotif: Notif = {
      ...n,
      id: crypto.randomUUID(),
      time: new Date(),
      read: false
    }
    setNotifs(prev => {
      const duplicate = prev.some(p => p.title === newNotif.title && p.message === newNotif.message)
      if (duplicate) return prev
      return [newNotif, ...prev].slice(0, 50)
    })
  }, [])

  const markRead = useCallback((id: string) => {
    setNotifs(prev => prev.map(n => n.id === id ? { ...n, read: true } : n))
  }, [])

  const markAllRead = useCallback(() => {
    setNotifs(prev => prev.map(n => ({ ...n, read: true })))
  }, [])

  const clearAll = useCallback(() => {
    setNotifs([])
  }, [])

  const unreadCount = notifs.filter(n => !n.read).length

  return (
    <NotifContext.Provider value={{ notifs, unreadCount, addNotif, markAllRead, markRead, clearAll }}>
      {children}
    </NotifContext.Provider>
  )
}
