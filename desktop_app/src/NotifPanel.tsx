import { motion, AnimatePresence } from 'framer-motion'
import { Bell, X, CheckCheck, Trash2 } from 'lucide-react'
import { useNotif } from './context/NotifContext'
import { useT } from './context/i18nContext'

// ─── Tiempo relativo ────────────────────────────────────────────────────────── 


const TYPE_COLORS = {
  archivo:    { bg: 'rgba(59,130,246,0.1)',  border: 'rgba(59,130,246,0.2)',  dot: '#3b82f6' },
  chat:       { bg: 'rgba(0,229,255,0.08)', border: 'rgba(0,229,255,0.2)',  dot: '#00e5ff' },
  sistema:    { bg: 'rgba(245,158,11,0.08)', border: 'rgba(245,158,11,0.2)', dot: '#f59e0b' },
  p2p:        { bg: 'rgba(34,197,94,0.08)', border: 'rgba(34,197,94,0.2)',  dot: '#22c55e' },
  inventario: { bg: 'rgba(255,0,60,0.08)',  border: 'rgba(255,0,60,0.25)',  dot: '#ff003c' },
}

interface NotifPanelProps {
  open: boolean
  onClose: () => void
}

export default function NotifPanel({ open, onClose }: NotifPanelProps) {
  const t = useT()
  const i = t.notif
  function timeAgo(date: Date): string {
    const secs = Math.floor((Date.now() - date.getTime()) / 1000)
    if (secs < 60) return i.ahoraMismo
    if (secs < 3600) return i.haceMin.replace('{num}', Math.floor(secs / 60).toString())
    if (secs < 86400) return i.haceH.replace('{num}', Math.floor(secs / 3600).toString())
    return i.haceDias.replace('{num}', Math.floor(secs / 86400).toString())
  }
  const { notifs, unreadCount, markAllRead, markRead, clearAll } = useNotif()

  return (
    <>
      {/* ─── Icono con badge ─────────────────────────────────────────────────── */}
      <button
        onClick={open ? onClose : onClose /* toggle handled in parent */}
        style={{
          position: 'relative', background: open ? 'rgba(0,229,255,0.1)' : 'rgba(255,255,255,0.04)',
          border: `1px solid ${open ? 'rgba(0,229,255,0.4)' : 'rgba(255,255,255,0.08)'}`,
          borderRadius: 10, width: 38, height: 38, display: 'flex', alignItems: 'center',
          justifyContent: 'center', cursor: 'pointer', color: open ? '#00e5ff' : '#9ca3af',
          transition: 'all 0.2s'
        }}
      >
        <Bell size={16} />
        {unreadCount > 0 && (
          <span style={{
            position: 'absolute', top: -4, right: -4, background: '#ff003c',
            color: '#fff', borderRadius: 10, fontSize: 9, fontWeight: 800,
            padding: '1px 5px', minWidth: 16, textAlign: 'center',
            boxShadow: '0 0 8px rgba(255,0,60,0.6)'
          }}>
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {/* ─── Panel desplegable ──────────────────────────────────────────────── */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            style={{
              position: 'absolute', top: 60, right: 0, zIndex: 600,
              width: 380, maxHeight: 560,
              background: '#0d0f1a', border: '1px solid rgba(0,229,255,0.15)',
              borderRadius: 16, overflow: 'hidden',
              boxShadow: '0 24px 80px rgba(0,0,0,0.9)',
              display: 'flex', flexDirection: 'column'
            }}
          >
            {/* Header */}
            <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(0,229,255,0.04)' }}>
              <div>
                <span style={{ color: '#fff', fontWeight: 800, fontSize: 15 }}>{i.titulo}</span>
                {unreadCount > 0 && (
                  <span style={{ marginLeft: 8, background: '#ff003c', color: '#fff', fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 10 }}>
                    {unreadCount} {i.nuevas}
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {unreadCount > 0 && (
                  <button onClick={markAllRead} title={i.marcarLeidas} style={{ background: 'rgba(0,229,255,0.08)', border: '1px solid rgba(0,229,255,0.2)', borderRadius: 8, padding: '5px 8px', color: '#00e5ff', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
                    <CheckCheck size={12} /> {i.leerTodas}
                  </button>
                )}
                <button onClick={clearAll} title={i.limpiarTodo} style={{ background: 'rgba(255,0,60,0.08)', border: '1px solid rgba(255,0,60,0.2)', borderRadius: 8, padding: '5px 8px', color: '#ff003c', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                  <Trash2 size={12} />
                </button>
                <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer' }}>
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Lista */}
            <div style={{ flex: 1, overflowY: 'auto' }}>
              {notifs.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '48px 20px', color: '#4b5563' }}>
                  <Bell size={40} style={{ opacity: 0.2, marginBottom: 12 }} />
                  <div style={{ fontSize: 13 }}>{i.sinNotif}</div>
                </div>
              ) : (
                notifs.map(n => {
                  const c = TYPE_COLORS[n.type]
                  return (
                    <div
                      key={n.id}
                      onClick={() => markRead(n.id)}
                      style={{
                        display: 'flex', gap: 12, padding: '14px 20px',
                        borderBottom: '1px solid rgba(255,255,255,0.04)',
                        background: n.read ? 'transparent' : 'rgba(0,229,255,0.03)',
                        cursor: 'pointer', transition: 'background 0.15s'
                      }}
                      onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.03)'}
                      onMouseLeave={e => e.currentTarget.style.background = n.read ? 'transparent' : 'rgba(0,229,255,0.03)'}
                    >
                      {/* Dot de tipo */}
                      <div style={{ width: 36, height: 36, borderRadius: 10, background: c.bg, border: `1px solid ${c.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: 16 }}>
                        {n.icon ?? '📌'}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                          <span style={{ color: '#e0e0e0', fontSize: 13, fontWeight: n.read ? 500 : 700, lineHeight: 1.3 }}>{n.title}</span>
                          {!n.read && <div style={{ width: 6, height: 6, borderRadius: 3, background: '#00e5ff', flexShrink: 0, marginTop: 4 }} />}
                        </div>
                        <div style={{ color: '#6b7280', fontSize: 11, marginTop: 3, lineHeight: 1.4 }}>{n.message}</div>
                        <div style={{ color: '#4b5563', fontSize: 10, marginTop: 4 }}>{timeAgo(n.time)}</div>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
