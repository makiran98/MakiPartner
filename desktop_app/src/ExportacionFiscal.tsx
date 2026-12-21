// @ts-nocheck
import { useState } from 'react'
import { motion } from 'framer-motion'
import { Receipt, Download, FileJson, CheckCircle2, AlertTriangle, Building2, Calendar } from 'lucide-react'
import { useConfig } from './context/ConfigContext'
import { useT } from './context/i18nContext'

interface Obligacion {
  id: string
  nombre: string
  codigo: string
  periodo: string
  vencimiento: string
  estado: 'pendiente' | 'generado' | 'declarado'
  montoBase: number
  impuesto: number
}

const OBLIGACIONES_VACIAS: Record<string, Obligacion[]> = {}

export default function ExportacionFiscal() {
  const { config } = useConfig()
  const t = useT().exportacionFiscal || {}
  const pais = config.pais || 'ecuador'
  const [obligaciones, setObligaciones] = useState<Obligacion[]>([])

  const [generando, setGenerando] = useState<string | null>(null)

  const generarAnexo = (id: string) => {
    setGenerando(id)
    setTimeout(() => {
      setGenerando(null)
      setObligaciones(prev => prev.map(o => o.id === id ? { ...o, estado: 'generado' } : o))
    }, 1500)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, height: '100%' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <h1 style={{ color: '#fff', fontWeight: 900, fontSize: 20, margin: 0 }}>{t.titulo?.replace('{pais}', pais) || `Exportación Fiscal (${pais})`}</h1>
          <p style={{ color: '#6b7280', fontSize: 13, margin: '4px 0 0' }}>{t.subtitulo || 'Generación de anexos y reportes para la autoridad tributaria local.'}</p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            onClick={() => {
              const urlsPorPais: Record<string, string> = {
                ecuador: 'https://www.sri.gob.ec/calendario-tributario',
                peru: 'https://www.sunat.gob.pe/orientacion/tributaria/calendario-tributario.html',
                colombia: 'https://www.dian.gov.co/tramitesservicios/Pages/Calendario-Tributario.aspx',
                mexico: 'https://www.sat.gob.mx/portal/public/tramites/todos',
                paraguay: 'https://www.set.gov.py/portal/PARAGUAY-SET/categoria-publicacion?id=7',
              }
              const url = urlsPorPais[pais] || urlsPorPais['ecuador']
              const maki = (window as any).makiElectron
              if (maki?.shell?.openExternal) {
                maki.shell.openExternal(url)
              } else {
                window.open(url, '_blank')
              }
            }}
            style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'linear-gradient(90deg,#8b5cf6,#0055ff)', border: 'none', borderRadius: 8, padding: '8px 18px', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
          >
            <Calendar size={14} /> {t.calendario || 'Calendario Tributario'}
          </button>
        </div>
      </div>

      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr', gap: 16, overflowY: 'auto' }}>
        
        {/* Tarjeta de Obligaciones */}
        <div style={{ background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(139,92,246,0.15)', borderRadius: 14, padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
            <Receipt size={18} style={{ color: '#8b5cf6' }} />
            <h2 style={{ color: '#fff', fontWeight: 700, fontSize: 15, margin: 0 }}>{t.obligaciones || 'Obligaciones del Período Actual'}</h2>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {obligaciones.map(o => (
              <div key={o.id} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '16px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 10 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <span style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}>{o.nombre}</span>
                    <span style={{ color: '#8b5cf6', fontSize: 10, fontWeight: 700, background: 'rgba(139,92,246,0.1)', padding: '2px 6px', borderRadius: 4, border: '1px solid rgba(139,92,246,0.2)' }}>{o.codigo}</span>
                  </div>
                  <div style={{ color: '#9ca3af', fontSize: 12 }}>{t.periodo || 'Período:'} {o.periodo} · {t.vence || 'Vence:'} {o.vencimiento}</div>
                </div>
                
                {o.montoBase > 0 && (
                  <div style={{ textAlign: 'right', paddingRight: 20, borderRight: '1px solid rgba(255,255,255,0.1)' }}>
                    <div style={{ color: '#6b7280', fontSize: 11 }}>{t.impuestoGenerado || 'Impuesto Generado'}</div>
                    <div style={{ color: '#e0e0e0', fontWeight: 800, fontSize: 16 }}>${o.impuesto.toLocaleString('es-EC', { minimumFractionDigits: 2 })}</div>
                  </div>
                )}

                <div style={{ width: 140, display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-end' }}>
                  {o.estado === 'generado' ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#22c55e', fontSize: 12, fontWeight: 700 }}>
                      <CheckCircle2 size={14} /> {t.listo || 'Listo para declarar'}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#f59e0b', fontSize: 12, fontWeight: 700 }}>
                      <AlertTriangle size={14} /> {t.pendiente || 'Pendiente'}
                    </div>
                  )}

                  {o.estado === 'generado' ? (
                    <button style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: 6, padding: '6px 10px', color: '#22c55e', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                      <Download size={12} /> {pais === 'peru' || pais === 'mexico' ? 'Descargar TXT' : t.descargarXml || 'Descargar XML'}
                    </button>
                  ) : (
                    <button 
                      onClick={() => generarAnexo(o.id)}
                      disabled={generando !== null}
                      style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, background: 'rgba(0,170,255,0.1)', border: '1px solid rgba(0,170,255,0.3)', borderRadius: 6, padding: '6px 10px', color: '#00aaff', fontSize: 11, fontWeight: 700, cursor: generando ? 'wait' : 'pointer' }}
                    >
                      {generando === o.id ? (t.calculando || 'Calculando...') : <><FileJson size={12} /> {t.generarAnexo || 'Generar Anexo'}</>}
                    </button>
                  )}
                </div>
              </div>
            ))}
            {obligaciones.length === 0 && (
              <div style={{ color: '#9ca3af', fontSize: 13, textAlign: 'center', padding: '20px' }}>
                No hay obligaciones pendientes.
              </div>
            )}
          </div>
        </div>

        {/* Resumen Fiscal */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
          {[
            { label: (t as any).resumenVentas || 'Total Net Sales', value: '$0.00', color: '#00aaff' },
            { label: (t as any).resumenCompras || 'Total Deductible Purchases', value: '$0.00', color: '#f59e0b' },
            { label: (t as any).resumenImpuestos || 'Taxes Payable', value: '$0.00', color: '#ff003c' },
          ].map(s => (
            <div key={s.label} style={{ background: 'rgba(26,29,45,0.8)', border: `1px solid ${s.color}20`, borderRadius: 12, padding: '16px 20px', position: 'relative', overflow: 'hidden' }}>
              <div style={{ position: 'absolute', top: 0, right: 0, width: 40, height: 40, background: `${s.color}10`, borderRadius: '0 0 0 100%' }} />
              <div style={{ color: '#9ca3af', fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>{s.label}</div>
              <div style={{ color: s.color, fontWeight: 900, fontSize: 24 }}>{s.value}</div>
            </div>
          ))}
        </div>

      </div>
    </div>
  )
}
