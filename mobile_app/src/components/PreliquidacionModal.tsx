import React from 'react';
import {
  FileText, X, AlertTriangle, CheckCircle2, Send,
  Building2, Calendar, DollarSign, TrendingUp, Shield
} from 'lucide-react';
import { PreliquidacionFiscalMobile } from '../services/fiscalMobileService';
import { enviarDictamenWhatsAppWeb } from '../services/executiveBriefingMobile';

interface PreliquidacionModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: PreliquidacionFiscalMobile | null;
  telefonoCliente?: string;
  contadorNombre?: string;
}

export const PreliquidacionModal: React.FC<PreliquidacionModalProps> = ({
  isOpen,
  onClose,
  data,
  telefonoCliente,
  contadorNombre
}) => {
  if (!isOpen || !data) return null;

  const handleShareWhatsApp = () => {
    enviarDictamenWhatsAppWeb(data, telefonoCliente, contadorNombre);
  };

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(0,0,0,0.85)',
      backdropFilter: 'blur(8px)',
      zIndex: 9999,
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'flex-end',
      animation: 'fadeIn 0.2s ease-out'
    }}>
      <div style={{
        background: '#090d16',
        borderTop: '1px solid rgba(0, 229, 255, 0.3)',
        borderTopLeftRadius: '24px',
        borderTopRightRadius: '24px',
        maxHeight: '90vh',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden'
      }}>
        {/* Header */}
        <div style={{
          padding: '16px 18px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h3 style={{ fontSize: '1rem', fontWeight: 800, color: '#fff' }}>
                Preliquidación Fiscal en Vivo
              </h3>
              <span style={{
                fontSize: '0.65rem',
                fontWeight: 700,
                color: data.esVencido ? '#ef4444' : (data.esUrgente ? '#f59e0b' : '#10b981'),
                background: data.esVencido ? 'rgba(239,68,68,0.15)' : (data.esUrgente ? 'rgba(245,158,11,0.15)' : 'rgba(16,185,129,0.15)'),
                padding: '2px 8px',
                borderRadius: '999px',
                border: `1px solid ${data.esVencido ? 'rgba(239,68,68,0.3)' : (data.esUrgente ? 'rgba(245,158,11,0.3)' : 'rgba(16,185,129,0.3)')}`
              }}>
                {data.esVencido ? 'VENCIDO' : `${data.diasRestantes} días`}
              </span>
            </div>
            <p style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
              {data.razonSocial} • RUC {data.ruc}
            </p>
          </div>

          <button
            onClick={onClose}
            style={{
              background: 'rgba(255,255,255,0.08)',
              border: 'none',
              borderRadius: '50%',
              width: 32,
              height: 32,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              cursor: 'pointer'
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Contenido scrolleable */}
        <div style={{
          flex: 1,
          overflowY: 'auto',
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px'
        }}>
          {/* Tarjeta Resumen Total a Pagar */}
          <div style={{
            background: 'linear-gradient(135deg, rgba(0, 229, 255, 0.12), rgba(138, 43, 226, 0.15))',
            border: '1px solid rgba(0, 229, 255, 0.3)',
            borderRadius: '16px',
            padding: '14px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}>
            <div>
              <span style={{ fontSize: '0.72rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 600 }}>
                Total a Pagar SRI Estimado
              </span>
              <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#00e5ff', marginTop: '2px' }}>
                ${data.totalImpuestosPagarMes.toFixed(2)}
              </div>
              <span style={{ fontSize: '0.68rem', color: '#cbd5e1' }}>
                Periodo: {data.periodo} • Límite: {data.fechaLimiteDeclaracion}
              </span>
            </div>
            <div style={{
              width: 42,
              height: 42,
              borderRadius: '12px',
              background: 'rgba(0, 229, 255, 0.2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <DollarSign size={22} color="#00e5ff" />
            </div>
          </div>

          {/* Formulario 104 - IVA */}
          <div className="glass-card" style={{ padding: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '10px' }}>
              <FileText size={15} color="#00e5ff" />
              <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#fff' }}>
                Formulario 104 — Declaración de IVA
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#cbd5e1' }}>
                <span>Ventas Gravadas 15% (Cas. 411):</span>
                <span style={{ fontWeight: 600 }}>${data.ventasGravadas15.toFixed(2)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#cbd5e1' }}>
                <span>Débito Fiscal IVA (Cas. 421):</span>
                <span style={{ fontWeight: 600, color: '#f87171' }}>+${data.debitoFiscalIva.toFixed(2)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#cbd5e1' }}>
                <span>Compras Gravadas 15% (Cas. 511):</span>
                <span style={{ fontWeight: 600 }}>${data.comprasGravadas15.toFixed(2)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#cbd5e1' }}>
                <span>Crédito Tributario IVA (Cas. 520):</span>
                <span style={{ fontWeight: 600, color: '#34d399' }}>-${data.creditoTributarioAplicable.toFixed(2)}</span>
              </div>

              <div style={{
                marginTop: '6px',
                paddingTop: '8px',
                borderTop: '1px solid rgba(255,255,255,0.08)',
                display: 'flex',
                justifyContent: 'space-between',
                fontWeight: 700,
                fontSize: '0.8rem'
              }}>
                <span>{data.saldoIvaAPagar > 0 ? 'IVA a Pagar (Cas. 699):' : 'Saldo a Favor (Próx. Mes):'}</span>
                <span style={{ color: data.saldoIvaAPagar > 0 ? '#00e5ff' : '#10b981' }}>
                  ${(data.saldoIvaAPagar > 0 ? data.saldoIvaAPagar : data.saldoCreditoFavorMesSiguiente).toFixed(2)}
                </span>
              </div>
            </div>
          </div>

          {/* Formulario 103 - Retenciones */}
          <div className="glass-card" style={{ padding: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '10px' }}>
              <Shield size={15} color="#8a2be2" />
              <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#fff' }}>
                Formulario 103 — Retenciones en la Fuente
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#cbd5e1' }}>
                <span>Retenciones de Renta Emitidas:</span>
                <span style={{ fontWeight: 600 }}>${data.retencionesRentaEmitidas.toFixed(2)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#cbd5e1' }}>
                <span>Retenciones de IVA Emitidas:</span>
                <span style={{ fontWeight: 600 }}>${data.retencionesIvaEmitidas.toFixed(2)}</span>
              </div>

              <div style={{
                marginTop: '6px',
                paddingTop: '8px',
                borderTop: '1px solid rgba(255,255,255,0.08)',
                display: 'flex',
                justifyContent: 'space-between',
                fontWeight: 700,
                fontSize: '0.8rem'
              }}>
                <span>Total Retenciones a Pagar:</span>
                <span style={{ color: '#8a2be2' }}>${data.totalPagarRetenciones103.toFixed(2)}</span>
              </div>
            </div>
          </div>

          {/* Alertas */}
          {data.alertas && data.alertas.length > 0 && (
            <div style={{
              background: 'rgba(245, 158, 11, 0.08)',
              border: '1px solid rgba(245, 158, 11, 0.25)',
              borderRadius: '12px',
              padding: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#f59e0b', fontSize: '0.75rem', fontWeight: 700 }}>
                <AlertTriangle size={14} />
                <span>Advertencias del Contador Senior</span>
              </div>
              {data.alertas.map((a, i) => (
                <div key={i} style={{ fontSize: '0.7rem', color: '#cbd5e1' }}>
                  • {a}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div style={{
          padding: '14px 18px',
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          background: '#040711'
        }}>
          <button
            onClick={handleShareWhatsApp}
            style={{
              width: '100%',
              padding: '12px',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, #25D366, #128C7E)',
              color: '#fff',
              fontWeight: 800,
              fontSize: '0.85rem',
              border: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              boxShadow: '0 4px 14px rgba(37, 211, 102, 0.3)'
            }}
          >
            <Send size={16} />
            <span>Enviar Dictamen Completo por WhatsApp</span>
          </button>
        </div>
      </div>
    </div>
  );
};
