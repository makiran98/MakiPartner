/* eslint-disable react-refresh/only-export-components */
import React, { useState } from 'react'
import { CheckCircle2, Copy, Info } from 'lucide-react'


export const fmt = (n: number) => `$${n.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
export const fmtPct = (n: number) => `${n.toFixed(2)}%`

export const inputStyle: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box',
  padding: '11px 14px', background: 'rgba(0,0,0,0.25)',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: 8, color: '#fff', fontSize: 14, outline: 'none'
}

export const labelStyle: React.CSSProperties = {
  display: 'block', color: '#9ca3af', fontSize: 11,
  marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.06em'
}

export function ResultBox({ label, value, color = '#00aaff', sub }: { label: string; value: string; color?: string; sub?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div style={{ background: `${color}08`, border: `1px solid ${color}25`, borderRadius: 10, padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      <div>
        <div style={{ color: '#9ca3af', fontSize: 11 }}>{label}</div>
        <div style={{ color, fontSize: 22, fontWeight: 800, marginTop: 2 }}>{value}</div>
        {sub && <div style={{ color: '#6b7280', fontSize: 11, marginTop: 4 }}>{sub}</div>}
      </div>
      <button 
        onClick={() => {
          navigator.clipboard.writeText(value)
          setCopied(true)
          setTimeout(() => setCopied(false), 2000)
        }}
        style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', padding: 8, borderRadius: 8, color: '#d1d5db', cursor: 'pointer', transition: 'all 0.2s' }}
      >
        {copied ? <CheckCircle2 size={16} color="#22c55e" /> : <Copy size={16} />}
      </button>
    </div>
  )
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h3 style={{ color: '#fff', fontSize: 14, margin: '0 0 16px', display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>{children}</h3>
}

export function InfoCard({ text }: { text: string }) {
  return (
    <div style={{ background: 'rgba(0,170,255,0.05)', border: '1px solid rgba(0,170,255,0.15)', borderRadius: 8, padding: 12, display: 'flex', gap: 10, margin: '10px 0' }}>
      <Info size={16} style={{ color: '#00aaff', flexShrink: 0 }} />
      <span style={{ color: '#9ca3af', fontSize: 11, lineHeight: 1.5 }}>{text}</span>
    </div>
  )
}
