import React, { useState } from 'react'
import {
  Smartphone,
  Copy,
  Check,
  X,
  Camera,
  Calendar,
  Layers
} from 'lucide-react'

interface MobilePairingModalProps {
  isOpen: boolean
  onClose: () => void
  codigoDespacho: string
  totalEmpresas?: number
  scansCount?: number
}

export const MobilePairingModal: React.FC<MobilePairingModalProps> = ({
  isOpen,
  onClose,
  codigoDespacho,
  totalEmpresas = 0,
  scansCount = 0
}) => {
  const [copied, setCopied] = useState(false)

  if (!isOpen) return null

  const handleCopy = () => {
    navigator.clipboard.writeText(codigoDespacho)
    setCopied(true)
    setTimeout(() => setCopied(false), 2500)
  }

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(0,0,0,0.85)',
      backdropFilter: 'blur(10px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 9999,
      padding: 16
    }}>
      <div style={{
        background: 'linear-gradient(135deg, #0d111c, #0a0d14)',
        border: '1px solid rgba(0,229,255,0.3)',
        boxShadow: '0 25px 80px rgba(0,0,0,0.8), 0 0 40px rgba(0,229,255,0.15)',
        borderRadius: 20,
        width: '100%',
        maxWidth: 580,
        overflow: 'hidden',
        animation: 'fadeIn 0.2s ease-out'
      }}>
        {/* Modal Header */}
        <div style={{
          padding: '20px 24px',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          background: 'rgba(255,255,255,0.02)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{
              width: 42,
              height: 42,
              borderRadius: 12,
              background: 'linear-gradient(135deg, rgba(0,229,255,0.2), rgba(138,43,226,0.25))',
              border: '1px solid rgba(0,229,255,0.4)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 0 15px rgba(0,229,255,0.2)'
            }}>
              <Smartphone size={22} color="#00e5ff" />
            </div>
            <div>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, color: '#fff', letterSpacing: '-0.3px' }}>
                Vincular Tecont <span style={{ color: '#00e5ff' }}>Móvil</span>
              </h2>
              <p style={{ fontSize: '0.78rem', color: '#94a3b8', margin: 0, marginTop: 2 }}>
                Sincronización en tiempo real entre su celular y esta computadora
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: 10,
              width: 34,
              height: 34,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: '#94a3b8'
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: 20 }}>
          
          {/* Status Badge */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'rgba(0,229,255,0.06)',
            border: '1px solid rgba(0,229,255,0.2)',
            borderRadius: 12,
            padding: '10px 14px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{
                width: 10,
                height: 10,
                borderRadius: '50%',
                background: '#22c55e',
                boxShadow: '0 0 10px #22c55e'
              }} />
              <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#e2e8f0' }}>
                Puente Satélite Cloud Activo
              </span>
            </div>
            <div style={{ display: 'flex', gap: 12, fontSize: '0.75rem', color: '#94a3b8' }}>
              <span>🏢 {totalEmpresas} empresas sincronizadas</span>
              <span>📸 {scansCount} recibidos</span>
            </div>
          </div>

          {/* Despacho Code Card */}
          <div style={{
            background: 'rgba(255,255,255,0.03)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: 16,
            padding: '18px 20px',
            textAlign: 'center'
          }}>
            <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '1px', color: '#94a3b8', fontWeight: 700 }}>
              Código Único de su Despacho
            </span>
            <div style={{
              margin: '12px 0 16px 0',
              fontFamily: 'monospace',
              fontSize: '1.8rem',
              fontWeight: 900,
              color: '#00e5ff',
              letterSpacing: '2px',
              textShadow: '0 0 20px rgba(0,229,255,0.35)'
            }}>
              {codigoDespacho || 'DESPACHO-PRINCIPAL'}
            </div>
            <button
              onClick={handleCopy}
              style={{
                background: copied ? 'rgba(34,197,94,0.2)' : 'linear-gradient(135deg, #00e5ff, #0077ff)',
                color: copied ? '#22c55e' : '#000',
                border: copied ? '1px solid #22c55e' : 'none',
                fontWeight: 800,
                fontSize: '0.82rem',
                padding: '10px 20px',
                borderRadius: 10,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                transition: 'all 0.2s ease'
              }}
            >
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {copied ? '¡Código Copiado!' : 'Copiar Código de Despacho'}
            </button>
          </div>

          {/* Pasos de Conexión */}
          <div>
            <h4 style={{ fontSize: '0.85rem', fontWeight: 800, margin: '0 0 12px 0', color: '#e2e8f0' }}>
              ¿Cómo conectar su teléfono en 3 pasos?
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
                background: 'rgba(255,255,255,0.02)',
                padding: '10px 14px',
                borderRadius: 10,
                border: '1px solid rgba(255,255,255,0.05)'
              }}>
                <div style={{
                  width: 24, height: 24, borderRadius: '50%',
                  background: 'rgba(0,229,255,0.15)', color: '#00e5ff',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '0.75rem', fontWeight: 800, flexShrink: 0
                }}>1</div>
                <div style={{ fontSize: '0.8rem', color: '#cbd5e1', lineHeight: 1.4 }}>
                  Abra <strong>Tecont Móvil</strong> en el navegador de su teléfono (Android / iOS) o ingrese a su dominio móvil.
                </div>
              </div>

              <div style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
                background: 'rgba(255,255,255,0.02)',
                padding: '10px 14px',
                borderRadius: 10,
                border: '1px solid rgba(255,255,255,0.05)'
              }}>
                <div style={{
                  width: 24, height: 24, borderRadius: '50%',
                  background: 'rgba(0,229,255,0.15)', color: '#00e5ff',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '0.75rem', fontWeight: 800, flexShrink: 0
                }}>2</div>
                <div style={{ fontSize: '0.8rem', color: '#cbd5e1', lineHeight: 1.4 }}>
                  En la pantalla de bienvenida, pegue el código <strong>{codigoDespacho || 'DESPACHO-PRINCIPAL'}</strong> y presione <em>Vincular Despacho</em>.
                </div>
              </div>

              <div style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
                background: 'rgba(255,255,255,0.02)',
                padding: '10px 14px',
                borderRadius: 10,
                border: '1px solid rgba(255,255,255,0.05)'
              }}>
                <div style={{
                  width: 24, height: 24, borderRadius: '50%',
                  background: 'rgba(34,197,94,0.15)', color: '#22c55e',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '0.75rem', fontWeight: 800, flexShrink: 0
                }}>3</div>
                <div style={{ fontSize: '0.8rem', color: '#cbd5e1', lineHeight: 1.4 }}>
                  <strong>¡Listo!</strong> Cada foto o factura que tome desde el celular se convertirá automáticamente en un Asiento Contable Borrador en este sistema.
                </div>
              </div>
            </div>
          </div>

          {/* Funciones Activas */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr',
            gap: 10,
            paddingTop: 4
          }}>
            <div style={{
              background: 'rgba(255,255,255,0.02)',
              border: '1px solid rgba(255,255,255,0.06)',
              borderRadius: 10,
              padding: '10px',
              textAlign: 'center'
            }}>
              <Camera size={18} color="#00e5ff" style={{ margin: '0 auto 6px auto', display: 'block' }} />
              <div style={{ fontSize: '0.73rem', fontWeight: 700, color: '#fff' }}>Fotos OCR</div>
              <div style={{ fontSize: '0.67rem', color: '#64748b' }}>Asientos automáticos</div>
            </div>

            <div style={{
              background: 'rgba(255,255,255,0.02)',
              border: '1px solid rgba(255,255,255,0.06)',
              borderRadius: 10,
              padding: '10px',
              textAlign: 'center'
            }}>
              <Calendar size={18} color="#f59e0b" style={{ margin: '0 auto 6px auto', display: 'block' }} />
              <div style={{ fontSize: '0.73rem', fontWeight: 700, color: '#fff' }}>Vencimientos</div>
              <div style={{ fontSize: '0.67rem', color: '#64748b' }}>Calendario SRI 2026</div>
            </div>

            <div style={{
              background: 'rgba(255,255,255,0.02)',
              border: '1px solid rgba(255,255,255,0.06)',
              borderRadius: 10,
              padding: '10px',
              textAlign: 'center'
            }}>
              <Layers size={18} color="#8a2be2" style={{ margin: '0 auto 6px auto', display: 'block' }} />
              <div style={{ fontSize: '0.73rem', fontWeight: 700, color: '#fff' }}>Conciliación</div>
              <div style={{ fontSize: '0.67rem', color: '#64748b' }}>Cruces y reportes Excel</div>
            </div>
          </div>

        </div>

        {/* Modal Footer */}
        <div style={{
          padding: '14px 24px',
          borderTop: '1px solid rgba(255,255,255,0.08)',
          display: 'flex',
          justifyContent: 'flex-end',
          background: 'rgba(0,0,0,0.2)'
        }}>
          <button
            onClick={onClose}
            style={{
              background: 'rgba(255,255,255,0.08)',
              border: '1px solid rgba(255,255,255,0.12)',
              color: '#fff',
              borderRadius: 10,
              padding: '8px 20px',
              fontSize: '0.82rem',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            Entendido / Cerrar
          </button>
        </div>
      </div>
    </div>
  )
}

export default MobilePairingModal
