import React, { useState, useEffect, useRef } from 'react';
import {
  Scale, FileSpreadsheet, Building2, Upload, Send, CheckCircle2,
  AlertTriangle, Loader2, Download, MessageSquare, ArrowRight,
  Clock, RefreshCw, FileText, ChevronRight, X
} from 'lucide-react';
import { EmpresaMobile, UserProfile } from '../types';
import {
  SolicitudConciliacion,
  enviarConciliacionAlDesktop,
  escucharResultadoConciliacion,
  getHistorialConciliaciones
} from '../services/conciliacionService';

interface ConciliacionScreenProps {
  user: UserProfile;
  empresas: EmpresaMobile[];
  initialEmpresaId?: string;
  onBack?: () => void;
}

export const ConciliacionScreen: React.FC<ConciliacionScreenProps> = ({
  user,
  empresas,
  initialEmpresaId,
  onBack
}) => {
  const [selectedEmpresaId, setSelectedEmpresaId] = useState<string>(
    initialEmpresaId || empresas[0]?.id || ''
  );
  const [activeTab, setActiveTab] = useState<'nueva' | 'historial'>('nueva');

  // Archivos seleccionados
  const [libroMayorFile, setLibroMayorFile] = useState<File | null>(null);
  const [bancoFile, setBancoFile] = useState<File | null>(null);

  const mayorInputRef = useRef<HTMLInputElement>(null);
  const bancoInputRef = useRef<HTMLInputElement>(null);

  // Estado de procesamiento
  const [isProcessing, setIsProcessing] = useState(false);
  const [currentSolicitud, setCurrentSolicitud] = useState<SolicitudConciliacion | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [historial, setHistorial] = useState<SolicitudConciliacion[]>([]);
  const [loadingHistorial, setLoadingHistorial] = useState(false);

  const selectedEmpresa = empresas.find(e => e.id === selectedEmpresaId) || empresas[0];

  // Cargar historial al cambiar pestaña o empresa
  useEffect(() => {
    if (activeTab === 'historial') {
      setLoadingHistorial(true);
      getHistorialConciliaciones(user.despachoCode, selectedEmpresaId)
        .then(list => setHistorial(list))
        .finally(() => setLoadingHistorial(false));
    }
  }, [activeTab, selectedEmpresaId, user.despachoCode]);

  const handleStartConciliacion = async () => {
    if (!libroMayorFile || !bancoFile) {
      setErrorMsg('Debes seleccionar tanto el Libro Mayor como el Estado de Cuenta Bancario.');
      return;
    }

    try {
      setIsProcessing(true);
      setErrorMsg(null);

      // Iniciar envío a Desktop
      const solicitud = await enviarConciliacionAlDesktop(
        user.despachoCode,
        user.displayName,
        selectedEmpresa.id,
        selectedEmpresa.razonSocial,
        selectedEmpresa.ruc,
        libroMayorFile,
        bancoFile,
        (s) => setCurrentSolicitud(s)
      );

      // Escuchar en tiempo real la respuesta del Desktop
      const unsubscribe = escucharResultadoConciliacion(
        user.despachoCode,
        solicitud.id,
        (actualizada) => {
          setCurrentSolicitud(actualizada);
          if (actualizada.estado === 'completada' || actualizada.estado === 'error') {
            setIsProcessing(false);
            if (actualizada.estado === 'error') {
              setErrorMsg(actualizada.mensaje || 'Error en el procesamiento de conciliación.');
            }
          }
        }
      );

      // Cleanup listener tras 3 minutos si no responde
      setTimeout(() => {
        unsubscribe();
        if (isProcessing) setIsProcessing(false);
      }, 180000);

    } catch (err: any) {
      console.error('Error enviando conciliación:', err);
      setErrorMsg(err.message || 'Error al conectar con el servidor');
      setIsProcessing(false);
    }
  };

  const handleShareWhatsApp = (solicitud: SolicitudConciliacion) => {
    const tasa = solicitud.tasaConciliacion ? `${solicitud.tasaConciliacion}%` : '100%';
    const dif = solicitud.diferencia ? `$${Math.abs(solicitud.diferencia).toFixed(2)}` : '$0.00';
    const text = encodeURIComponent(
      `📊 *Reporte de Conciliación Bancaria — ${solicitud.empresaNombre}*\n\n` +
      `• *Tasa de Conciliación:* ${tasa}\n` +
      `• *Total Libros:* $${solicitud.totalMayor?.toFixed(2) || '0.00'}\n` +
      `• *Total Banco:* $${solicitud.totalBanco?.toFixed(2) || '0.00'}\n` +
      `• *Diferencia Neta:* ${dif}\n` +
      `• *Estado:* ${solicitud.diferencia === 0 ? '✓ Cuadrado Exacto' : '⚠ Revisión de Diferencias'}\n\n` +
      (solicitud.excelReportUrl ? `📥 *Descargar Excel Detallado:* ${solicitud.excelReportUrl}\n\n` : '') +
      `_Generado automáticamente con MakiPartner Despacho Contable._`
    );
    window.open(`https://wa.me/?text=${text}`, '_blank');
  };

  const handleDownloadExcel = (url?: string, fileName?: string) => {
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName || 'Reporte_Conciliacion_MakiPartner.xlsx';
    a.target = '_blank';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const resetNueva = () => {
    setLibroMayorFile(null);
    setBancoFile(null);
    setCurrentSolicitud(null);
    setErrorMsg(null);
    setIsProcessing(false);
  };

  return (
    <div className="screen-content">
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {onBack && (
            <button onClick={onBack} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
              <X size={22} />
            </button>
          )}
          <div>
            <h2 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Conciliación Bancaria</h2>
            <p style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
              Cruce remoto con MakiPartner Desktop
            </p>
          </div>
        </div>

        <div style={{
          background: 'rgba(0, 229, 255, 0.1)',
          border: '1px solid rgba(0, 229, 255, 0.25)',
          borderRadius: '12px',
          padding: '6px 10px',
          display: 'flex',
          alignItems: 'center',
          gap: '5px'
        }}>
          <Scale size={14} color="#00e5ff" />
          <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#00e5ff' }}>Motor AI</span>
        </div>
      </div>

      {/* Tabs: Nueva vs Historial */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
        <button
          onClick={() => setActiveTab('nueva')}
          className="btn-secondary"
          style={{
            padding: '8px',
            fontSize: '0.8rem',
            background: activeTab === 'nueva' ? 'rgba(0, 229, 255, 0.15)' : 'rgba(255, 255, 255, 0.03)',
            borderColor: activeTab === 'nueva' ? '#00e5ff' : 'rgba(255, 255, 255, 0.08)',
            color: activeTab === 'nueva' ? '#00e5ff' : '#94a3b8'
          }}
        >
          Nueva Conciliación
        </button>
        <button
          onClick={() => setActiveTab('historial')}
          className="btn-secondary"
          style={{
            padding: '8px',
            fontSize: '0.8rem',
            background: activeTab === 'historial' ? 'rgba(0, 229, 255, 0.15)' : 'rgba(255, 255, 255, 0.03)',
            borderColor: activeTab === 'historial' ? '#00e5ff' : 'rgba(255, 255, 255, 0.08)',
            color: activeTab === 'historial' ? '#00e5ff' : '#94a3b8'
          }}
        >
          Historial de Reportes
        </button>
      </div>

      {/* Selector de Empresa */}
      <div className="glass-card" style={{ padding: '12px 14px' }}>
        <label className="input-label" style={{ marginBottom: '6px' }}>Empresa a Conciliar</label>
        <select
          className="input-field"
          value={selectedEmpresaId}
          onChange={(e) => setSelectedEmpresaId(e.target.value)}
          disabled={isProcessing}
        >
          {empresas.map(emp => (
            <option key={emp.id} value={emp.id}>
              {emp.razonSocial} ({emp.ruc})
            </option>
          ))}
        </select>
      </div>

      {/* ── TAB: NUEVA CONCILIACIÓN ── */}
      {activeTab === 'nueva' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          
          {/* Carga de Archivos */}
          {!currentSolicitud?.excelReportUrl && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              
              {/* Dropzone 1: Libro Mayor */}
              <div
                className="glass-card"
                onClick={() => !isProcessing && mayorInputRef.current?.click()}
                style={{
                  padding: '14px 12px',
                  textAlign: 'center',
                  cursor: isProcessing ? 'not-allowed' : 'pointer',
                  border: libroMayorFile ? '1px solid #00e5ff' : '1px dashed rgba(255, 255, 255, 0.2)',
                  background: libroMayorFile ? 'rgba(0, 229, 255, 0.08)' : 'rgba(255, 255, 255, 0.02)'
                }}
              >
                <input
                  ref={mayorInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.pdf"
                  style={{ display: 'none' }}
                  onChange={(e) => e.target.files?.[0] && setLibroMayorFile(e.target.files[0])}
                />
                <FileSpreadsheet
                  size={28}
                  color={libroMayorFile ? '#00e5ff' : '#94a3b8'}
                  style={{ margin: '0 auto 6px auto' }}
                />
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: libroMayorFile ? '#00e5ff' : '#fff' }}>
                  Libro Mayor
                </div>
                <div style={{ fontSize: '0.68rem', color: '#64748b', marginTop: '2px', wordBreak: 'break-all' }}>
                  {libroMayorFile ? libroMayorFile.name : 'Toca para subir (Excel / PDF)'}
                </div>
                {libroMayorFile && (
                  <span style={{ fontSize: '0.62rem', color: '#10b981', fontWeight: 700, display: 'block', marginTop: '4px' }}>
                    ✓ Cargado
                  </span>
                )}
              </div>

              {/* Dropzone 2: Extracto Bancario */}
              <div
                className="glass-card"
                onClick={() => !isProcessing && bancoInputRef.current?.click()}
                style={{
                  padding: '14px 12px',
                  textAlign: 'center',
                  cursor: isProcessing ? 'not-allowed' : 'pointer',
                  border: bancoFile ? '1px solid #8a2be2' : '1px dashed rgba(255, 255, 255, 0.2)',
                  background: bancoFile ? 'rgba(138, 43, 226, 0.08)' : 'rgba(255, 255, 255, 0.02)'
                }}
              >
                <input
                  ref={bancoInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.pdf"
                  style={{ display: 'none' }}
                  onChange={(e) => e.target.files?.[0] && setBancoFile(e.target.files[0])}
                />
                <Building2
                  size={28}
                  color={bancoFile ? '#c084fc' : '#94a3b8'}
                  style={{ margin: '0 auto 6px auto' }}
                />
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: bancoFile ? '#c084fc' : '#fff' }}>
                  Estado Bancario
                </div>
                <div style={{ fontSize: '0.68rem', color: '#64748b', marginTop: '2px', wordBreak: 'break-all' }}>
                  {bancoFile ? bancoFile.name : 'Toca para subir (PDF / Excel)'}
                </div>
                {bancoFile && (
                  <span style={{ fontSize: '0.62rem', color: '#10b981', fontWeight: 700, display: 'block', marginTop: '4px' }}>
                    ✓ Cargado
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Nota informativa */}
          <div style={{
            background: 'rgba(255, 255, 255, 0.03)',
            borderRadius: '10px',
            padding: '10px 12px',
            border: '1px solid rgba(255, 255, 255, 0.06)',
            fontSize: '0.74rem',
            color: '#94a3b8',
            lineHeight: '1.4'
          }}>
            💡 <strong>Flujo WhatsApp / Móvil:</strong> Sube los dos archivos que te compartió el cliente. El Desktop los procesa en segundo plano y te devuelve el Excel con el cuadre listo para descargar o reenviar.
          </div>

          {errorMsg && (
            <div style={{
              background: 'rgba(239, 68, 68, 0.15)',
              color: '#f87171',
              padding: '10px 12px',
              borderRadius: '10px',
              fontSize: '0.78rem',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}>
              <AlertTriangle size={16} />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Barra de Progreso en Vivo */}
          {isProcessing && currentSolicitud && (
            <div className="glass-card" style={{ padding: '16px', textAlign: 'center' }}>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '10px' }}>
                <Loader2 size={32} color="#00e5ff" className="spin" />
              </div>
              <h3 style={{ fontSize: '0.92rem', fontWeight: 800 }}>
                {currentSolicitud.mensaje || 'Procesando en Desktop...'}
              </h3>
              <p style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '4px' }}>
                El algoritmo matemático está emparejando débitos, créditos y fechas...
              </p>

              <div style={{
                height: '6px',
                width: '100%',
                background: 'rgba(255, 255, 255, 0.1)',
                borderRadius: '3px',
                marginTop: '12px',
                overflow: 'hidden'
              }}>
                <div style={{
                  height: '100%',
                  width: `${currentSolicitud.progreso || 30}%`,
                  background: 'linear-gradient(90deg, #8a2be2, #00e5ff)',
                  transition: 'width 0.4s ease'
                }} />
              </div>
            </div>
          )}

          {/* Botón Principal de Envío */}
          {!isProcessing && !currentSolicitud?.excelReportUrl && (
            <button
              onClick={handleStartConciliacion}
              disabled={!libroMayorFile || !bancoFile}
              className="btn-primary"
              style={{
                padding: '12px',
                fontSize: '0.88rem',
                opacity: (!libroMayorFile || !bancoFile) ? 0.6 : 1
              }}
            >
              <Send size={18} />
              <span>Enviar a Conciliador Desktop</span>
            </button>
          )}

          {/* ── RESULTADO FINAL DE LA CONCILIACIÓN ── */}
          {currentSolicitud?.excelReportUrl && (
            <div className="glass-card" style={{
              padding: '18px 16px',
              border: '1px solid rgba(16, 185, 129, 0.4)',
              background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.12), rgba(0, 229, 255, 0.08))'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <CheckCircle2 size={24} color="#34d399" />
                  <div>
                    <h3 style={{ fontSize: '1rem', fontWeight: 800, color: '#34d399' }}>
                      ¡Conciliación Completada!
                    </h3>
                    <p style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                      {currentSolicitud.empresaNombre}
                    </p>
                  </div>
                </div>
                <div style={{
                  background: 'rgba(16, 185, 129, 0.2)',
                  padding: '4px 10px',
                  borderRadius: '20px',
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  color: '#34d399'
                }}>
                  {currentSolicitud.tasaConciliacion}% Cuadrado
                </div>
              </div>

              {/* Métricas del Cuadre */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', margin: '14px 0' }}>
                <div className="kpi-chip" style={{ padding: '8px' }}>
                  <span className="kpi-label" style={{ fontSize: '0.62rem' }}>Total Libros</span>
                  <span style={{ fontSize: '0.92rem', fontWeight: 800, color: '#00e5ff' }}>
                    ${currentSolicitud.totalMayor?.toFixed(2)}
                  </span>
                </div>
                <div className="kpi-chip" style={{ padding: '8px' }}>
                  <span className="kpi-label" style={{ fontSize: '0.62rem' }}>Total Banco</span>
                  <span style={{ fontSize: '0.92rem', fontWeight: 800, color: '#c084fc' }}>
                    ${currentSolicitud.totalBanco?.toFixed(2)}
                  </span>
                </div>
                <div className="kpi-chip" style={{ padding: '8px' }}>
                  <span className="kpi-label" style={{ fontSize: '0.62rem' }}>Diferencia</span>
                  <span style={{
                    fontSize: '0.92rem',
                    fontWeight: 800,
                    color: currentSolicitud.diferencia === 0 ? '#34d399' : '#f87171'
                  }}>
                    ${Math.abs(currentSolicitud.diferencia || 0).toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Botones de Descarga y WhatsApp */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '14px' }}>
                <button
                  onClick={() => handleDownloadExcel(currentSolicitud.excelReportUrl, currentSolicitud.excelFileName)}
                  className="btn-primary"
                  style={{
                    background: 'linear-gradient(135deg, #10b981, #00e5ff)',
                    color: '#fff',
                    padding: '11px',
                    fontSize: '0.84rem'
                  }}
                >
                  <Download size={17} />
                  <span>Descargar Reporte Excel (.xlsx)</span>
                </button>

                <button
                  onClick={() => handleShareWhatsApp(currentSolicitud)}
                  className="btn-whatsapp"
                  style={{
                    width: '100%',
                    justifyContent: 'center',
                    padding: '11px',
                    fontSize: '0.84rem'
                  }}
                >
                  <MessageSquare size={17} />
                  <span>Compartir Resumen y Excel por WhatsApp</span>
                </button>

                <button
                  onClick={resetNueva}
                  className="btn-secondary"
                  style={{ marginTop: '4px', fontSize: '0.78rem', padding: '8px' }}
                >
                  Realizar otra conciliación
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── TAB: HISTORIAL DE REPORTES ── */}
      {activeTab === 'historial' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {loadingHistorial ? (
            <div style={{ textAlign: 'center', padding: '30px', color: '#64748b' }}>
              <Loader2 size={24} className="spin" style={{ margin: '0 auto 8px auto' }} />
              <p style={{ fontSize: '0.78rem' }}>Cargando reportes...</p>
            </div>
          ) : historial.length === 0 ? (
            <div className="glass-card" style={{ textAlign: 'center', padding: '30px 16px', color: '#64748b' }}>
              <FileSpreadsheet size={32} style={{ margin: '0 auto 8px auto' }} />
              <p style={{ fontWeight: 700, fontSize: '0.85rem' }}>Sin conciliaciones previas</p>
              <p style={{ fontSize: '0.72rem', marginTop: '2px' }}>
                Los reportes generados para {selectedEmpresa.razonSocial} aparecerán aquí.
              </p>
            </div>
          ) : (
            historial.map(item => (
              <div key={item.id} className="glass-card" style={{ padding: '12px 14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 700 }}>{item.empresaNombre}</div>
                    <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>
                      {item.libroMayorNombre} · {item.bancoNombre}
                    </div>
                  </div>
                  <span className="status-tag declarado" style={{ fontSize: '0.64rem' }}>
                    {item.tasaConciliacion}%
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px' }}>
                  <span style={{ fontSize: '0.72rem', color: item.diferencia === 0 ? '#34d399' : '#f59e0b' }}>
                    Dif: ${item.diferencia?.toFixed(2) || '0.00'}
                  </span>

                  <div style={{ display: 'flex', gap: '6px' }}>
                    {item.excelReportUrl && (
                      <button
                        onClick={() => handleDownloadExcel(item.excelReportUrl, item.excelFileName)}
                        className="btn-secondary"
                        style={{ padding: '5px 8px', fontSize: '0.72rem' }}
                      >
                        <Download size={13} />
                        <span>Excel</span>
                      </button>
                    )}
                    <button
                      onClick={() => handleShareWhatsApp(item)}
                      className="btn-whatsapp"
                      style={{ padding: '5px 8px', fontSize: '0.72rem' }}
                    >
                      <MessageSquare size={13} />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
