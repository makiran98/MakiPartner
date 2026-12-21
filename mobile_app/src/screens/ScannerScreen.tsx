import React, { useState, useRef } from 'react';
import { 
  Camera, 
  Upload, 
  CheckCircle2, 
  Sparkles, 
  Send, 
  RefreshCw, 
  X, 
  DollarSign, 
  FileText, 
  Building, 
  Calendar,
  AlertCircle,
  Package
} from 'lucide-react';
import { EmpresaMobile, EscaneoMobile, UserProfile } from '../types';
import { compressImageForMobile, processInvoiceImageHybrid } from '../services/ocrService';
import { uploadMobileScan } from '../services/mobileSync';
import { savePhotoLocally, getPendingScans } from '../services/photoQueue';
import { BatchSendModal } from '../components/BatchSendModal';

interface ScannerScreenProps {
  user: UserProfile;
  empresas: EmpresaMobile[];
  onScanComplete?: () => void;
}

export const ScannerScreen: React.FC<ScannerScreenProps> = ({
  user,
  empresas,
  onScanComplete
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageBlob, setImageBlob] = useState<Blob | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [sending, setSending] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Campos del comprobante extraídos o editables
  const [selectedEmpresaId, setSelectedEmpresaId] = useState<string>(empresas[0]?.id || '');
  const [tipoComprobante, setTipoComprobante] = useState<EscaneoMobile['tipoComprobante'] | ''>('');
  const [numeroComprobante, setNumeroComprobante] = useState('');
  const [emisorRuc, setEmisorRuc] = useState('');
  const [emisorNombre, setEmisorNombre] = useState('');
  const [fechaEmision, setFechaEmision] = useState('');
  const [subtotal, setSubtotal] = useState<number>(0);
  const [iva, setIva] = useState<number>(0);
  const [total, setTotal] = useState<number>(0);
  const [notas, setNotas] = useState('');
  const [queueCount, setQueueCount] = useState(0);
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [ocrSource, setOcrSource] = useState<'gemini_vision' | 'local_heuristic' | null>(null);

  // Cargar contador de cola al montar
  React.useEffect(() => {
    getPendingScans().then(p => setQueueCount(p.length)).catch(() => {});
  }, []);

  // Si no hay empresa seleccionada y cambia la lista
  if (!selectedEmpresaId && empresas.length > 0) {
    setSelectedEmpresaId(empresas[0].id);
  }

  const handleProcessImage = async (file: File) => {
    try {
      setAnalyzing(true);
      setErrorMessage(null);
      setSuccessMessage(null);

      // Comprimir imagen
      const { blob, dataUrl } = await compressImageForMobile(file);
      setImagePreview(dataUrl);
      setImageBlob(blob);

      // Extraer datos usando el motor híbrido (Gemini Vision AI con fallback heurístico local)
      const ocrResult = await processInvoiceImageHybrid(dataUrl, file.name);
      setOcrSource(ocrResult.source);

      if (ocrResult.numeroComprobante) setNumeroComprobante(ocrResult.numeroComprobante);
      if (ocrResult.ruc) setEmisorRuc(ocrResult.ruc);
      if (ocrResult.razonSocial) setEmisorNombre(ocrResult.razonSocial);
      if (ocrResult.tipoComprobante) setTipoComprobante(ocrResult.tipoComprobante);
      if (ocrResult.total > 0) {
        setTotal(ocrResult.total);
        setSubtotal(ocrResult.subtotal);
        setIva(ocrResult.iva);
      }
      if (ocrResult.fechaEmision) setFechaEmision(ocrResult.fechaEmision);
      if (ocrResult.notas) setNotas(ocrResult.notas);

      setAnalyzing(false);
    } catch (err: any) {
      console.error('Error procesando imagen:', err);
      setErrorMessage('No se pudo procesar la fotografía. Intente nuevamente.');
      setAnalyzing(false);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleProcessImage(e.target.files[0]);
    }
  };

  const handleSubtotalChange = (val: number) => {
    setSubtotal(val);
    const calculatedIva = +(val * 0.15).toFixed(2);
    setIva(calculatedIva);
    setTotal(+(val + calculatedIva).toFixed(2));
  };

  const handleTotalChange = (val: number) => {
    setTotal(val);
    const calculatedSub = +(val / 1.15).toFixed(2);
    setSubtotal(calculatedSub);
    setIva(+(val - calculatedSub).toFixed(2));
  };

  /**
   * Guarda el comprobante en la cola LOCAL del teléfono (IndexedDB).
   * Solo los metadatos van a Firestore — la foto queda en el dispositivo
   * hasta que el usuario presione "Enviar Lote" en la pantalla de Actividad.
   */
  const handleSendToDesktop = async () => {
    const empresa = empresas.find(e => e.id === selectedEmpresaId);
    if (!empresa) {
      setErrorMessage('Selecciona una empresa válida antes de enviar el comprobante.');
      return;
    }

    if (!tipoComprobante) {
      setErrorMessage('Selecciona el tipo de documento antes de enviarlo.');
      return;
    }

    if (tipoComprobante === 'Factura Compra' || tipoComprobante === 'Factura Venta') {
      const rucEmpresa = (empresa.ruc || '').replace(/\D/g, '');
      const rucEmisor = emisorRuc.replace(/\D/g, '');
      if (!/^[0-9]{13}$/.test(rucEmpresa) || !/^[0-9]{13}$/.test(rucEmisor)) {
        setErrorMessage('Para una factura se requiere el RUC de 13 dígitos de la empresa y del emisor.');
        return;
      }
      if (!numeroComprobante.trim() || /^MOB[-_]/i.test(numeroComprobante.trim())) {
        setErrorMessage('Ingresa el número real de la factura; no se aceptan números provisionales.');
        return;
      }
      if (!fechaEmision) {
        setErrorMessage('Confirma la fecha real de emisión antes de enviar la factura.');
        return;
      }
      if (tipoComprobante === 'Factura Compra' && rucEmisor === rucEmpresa) {
        setErrorMessage('El emisor coincide con la empresa seleccionada. Revisa si el documento es una venta.');
        return;
      }
      if (tipoComprobante === 'Factura Venta' && rucEmisor !== rucEmpresa) {
        setErrorMessage('Para una venta, el RUC emisor debe coincidir con el RUC de la empresa seleccionada.');
        return;
      }
      const subtotalValido = Number(subtotal);
      const ivaValido = Number(iva);
      const totalValido = Number(total);
      if (
        ![subtotalValido, ivaValido, totalValido].every(Number.isFinite) ||
        subtotalValido < 0 || ivaValido < 0 || totalValido <= 0 ||
        Math.abs(subtotalValido + ivaValido - totalValido) > 0.02
      ) {
        setErrorMessage('Revisa los importes: subtotal + IVA debe coincidir con el total (tolerancia de $0,02).');
        return;
      }
    } else if (total <= 0 && !numeroComprobante.trim()) {
      setErrorMessage('Ingresa al menos el número o el total del documento para enviarlo a revisión manual.');
      return;
    }

    try {
      setSending(true);
      setErrorMessage(null);

      const scanId = `scan_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

      // 1️⃣ Guardar la FOTO en IndexedDB local (sin subir a Firebase)
      await savePhotoLocally({
        scanId,
        empresaId: empresa.id,
        empresaNombre: empresa.razonSocial,
        tipoComprobante,
        numeroComprobante: numeroComprobante.trim() || `MOB-${Date.now().toString().slice(-6)}`,
        total: Number(total) || 0,
        fechaEmision,
        photoBlob: imageBlob,
        photoMimeType: 'image/jpeg',
        notas: notas.trim() || undefined
      });

      // 2️⃣ Solo los METADATOS (texto) van a Firestore — costo mínimo
      await uploadMobileScan(
        user.despachoCode,
        {
          empresaId: empresa.id,
          empresaNombre: empresa.razonSocial,
          empresaRuc: empresa.ruc,
          tipoComprobante,
          numeroComprobante: numeroComprobante.trim() || `MOB-${Date.now().toString().slice(-6)}`,
          fechaEmision,
          subtotal: Number(subtotal) || 0,
          iva: Number(iva) || 0,
          total: Number(total) || 0,
          emisorNombre: emisorNombre.trim() || undefined,
          emisorRuc: emisorRuc.trim() || undefined,
          // 🚫 Sin imagen — la foto espera en la cola local del teléfono
          imageThumbnail: undefined,
          notas: notas.trim() || `📱 Foto guardada en cola local — Scan ID: ${scanId}`,
          estado: 'pendiente',
          escaneadoPor: user.email,
          escaneadoPorNombre: user.displayName
        },
        null  // <-- null: no sube imagen a Firebase Storage
      );

      // Actualizar contador de cola
      const pending = await getPendingScans();
      setQueueCount(pending.length);

      setSuccessMessage(`📱 Guardado en cola local (${pending.length} en espera). Envía el lote cuando quieras desde Actividad.`);
      setSending(false);

      // Limpiar formulario
      setTimeout(() => {
        setImagePreview(null);
        setImageBlob(null);
        setNumeroComprobante('');
        setTipoComprobante('');
        setEmisorRuc('');
        setEmisorNombre('');
        setFechaEmision('');
        setEmisorRuc('');
        setSubtotal(0);
        setIva(0);
        setTotal(0);
        setNotas('');
        setSuccessMessage(null);
        if (onScanComplete) onScanComplete();
      }, 2500);

    } catch (err: any) {
      console.error('Error guardando escaneo localmente:', err);
      setErrorMessage('Error al guardar: ' + (err.message || 'Intente nuevamente'));
      setSending(false);
    }
  };

  const resetCapture = () => {
    setImagePreview(null);
    setImageBlob(null);
    setOcrSource(null);
    setNumeroComprobante('');
    setEmisorRuc('');
    setEmisorNombre('');
    setFechaEmision('');
    setSubtotal(0);
    setIva(0);
    setTotal(0);
    setNotas('');
    setSuccessMessage(null);
    setErrorMessage(null);
  };

  return (
    <div className="screen-content">
      {/* Inputs ocultos de archivo de cámara y galería */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={handleFileSelect}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleFileSelect}
      />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
        <div>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Escáner de Comprobantes</h2>
          <p style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
            Fotografía facturas físicas para tu equipo contable
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            onClick={() => setIsBatchModalOpen(true)}
            style={{
              background: queueCount > 0 ? 'rgba(0, 229, 255, 0.15)' : 'rgba(255, 255, 255, 0.05)',
              border: `1px solid ${queueCount > 0 ? 'rgba(0, 229, 255, 0.4)' : 'rgba(255, 255, 255, 0.1)'}`,
              borderRadius: '12px',
              padding: '6px 10px',
              color: queueCount > 0 ? '#00e5ff' : '#94a3b8',
              fontSize: '0.75rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '5px'
            }}
            title="Ver cola local y enviar lote ZIP"
          >
            <Package size={14} />
            <span>Lote ({queueCount})</span>
          </button>
          {imagePreview && (
            <button
              onClick={resetCapture}
              style={{
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                borderRadius: '12px',
                padding: '6px 10px',
                color: '#f87171',
                fontSize: '0.75rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <X size={14} />
              <span>Descartar</span>
            </button>
          )}
        </div>
      </div>

      {/* Visor o Marco de Captura */}
      {!imagePreview ? (
        <div className="scanner-frame">
          <div className="scanner-laser" />
          <div style={{ textAlign: 'center', padding: '24px', zIndex: 2 }}>
            <div style={{
              width: '68px',
              height: '68px',
              borderRadius: '50%',
              background: 'rgba(0, 229, 255, 0.15)',
              border: '2px solid #00e5ff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px auto',
              boxShadow: '0 0 24px rgba(0, 229, 255, 0.4)'
            }}>
              <Camera size={32} color="#00e5ff" />
            </div>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: '6px' }}>
              Encuadre el Comprobante
            </h3>
            <p style={{ fontSize: '0.75rem', color: '#94a3b8', maxWidth: '260px', margin: '0 auto 20px auto' }}>
              Asegúrese de que el RUC, número y valor total sean legibles y estén iluminados.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%', maxWidth: '240px', margin: '0 auto' }}>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="btn-primary"
              >
                <Camera size={18} />
                <span>Tomar Fotografía</span>
              </button>

              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="btn-secondary"
              >
                <Upload size={16} />
                <span>Cargar de Galería</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Vista previa con los campos listos para enviar */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{
            position: 'relative',
            maxHeight: '220px',
            borderRadius: '16px',
            overflow: 'hidden',
            border: '1px solid var(--border-highlight)'
          }}>
            <img
              src={imagePreview}
              alt="Comprobante"
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
            <div style={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 0,
              background: 'linear-gradient(to top, rgba(0,0,0,0.9), transparent)',
              padding: '12px 14px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Sparkles size={14} color={ocrSource === 'gemini_vision' ? '#10b981' : '#00e5ff'} />
                <span style={{ fontSize: '0.72rem', color: ocrSource === 'gemini_vision' ? '#10b981' : '#00e5ff', fontWeight: 700 }}>
                  {ocrSource === 'gemini_vision' ? '✨ Gemini Vision AI (100% Precisión)' : '🔍 Pre-análisis Local'}
                </span>
              </div>
              <button
                onClick={() => fileInputRef.current?.click()}
                style={{
                  background: 'rgba(255, 255, 255, 0.15)',
                  border: 'none',
                  borderRadius: '6px',
                  color: '#fff',
                  fontSize: '0.7rem',
                  padding: '4px 8px',
                  cursor: 'pointer'
                }}
              >
                Repetir foto
              </button>
            </div>
          </div>

          {/* Formulario de Confirmación Rápida */}
          <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div>
              <label className="input-label">Empresa / Cliente</label>
              <select
                className="input-field"
                value={selectedEmpresaId}
                onChange={(e) => setSelectedEmpresaId(e.target.value)}
              >
                {empresas.map((emp) => (
                  <option key={emp.id} value={emp.id} style={{ background: '#0e121d' }}>
                    {emp.razonSocial} ({emp.ruc})
                  </option>
                ))}
                {empresas.length === 0 && (
                  <option value="general" style={{ background: '#0e121d' }}>
                    General (Pendiente de Asignar en Desktop)
                  </option>
                )}
              </select>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>
                <label className="input-label">Tipo Documento</label>
                <select
                  className="input-field"
                  value={tipoComprobante}
                  onChange={(e) => setTipoComprobante(e.target.value as EscaneoMobile['tipoComprobante'] | '')}
                >
                  <option value="" disabled style={{ background: '#0e121d' }}>Selecciona tipo...</option>
                  <option value="Factura Compra" style={{ background: '#0e121d' }}>Factura Compra</option>
                  <option value="Factura Venta" style={{ background: '#0e121d' }}>Factura Venta</option>
                  <option value="Nota de Venta" style={{ background: '#0e121d' }}>Nota de Venta</option>
                  <option value="Retención" style={{ background: '#0e121d' }}>Retención</option>
                  <option value="Recibo" style={{ background: '#0e121d' }}>Recibo / Vale</option>
                </select>
              </div>

              <div>
                <label className="input-label">N° Comprobante</label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="001-001-000123"
                  value={numeroComprobante}
                  onChange={(e) => setNumeroComprobante(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '10px' }}>
              <div>
                <label className="input-label">RUC Emisor</label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="1790012345001"
                  value={emisorRuc}
                  onChange={(e) => setEmisorRuc(e.target.value)}
                  maxLength={13}
                />
              </div>

              <div>
                <label className="input-label">Fecha</label>
                <input
                  type="date"
                  className="input-field"
                  value={fechaEmision}
                  onChange={(e) => setFechaEmision(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.2fr', gap: '8px' }}>
              <div>
                <label className="input-label">Subtotal</label>
                <input
                  type="number"
                  step="0.01"
                  className="input-field"
                  value={subtotal || ''}
                  onChange={(e) => handleSubtotalChange(parseFloat(e.target.value) || 0)}
                />
              </div>
              <div>
                <label className="input-label">IVA (15%)</label>
                <input
                  type="number"
                  step="0.01"
                  className="input-field"
                  value={iva || ''}
                  onChange={(e) => setIva(parseFloat(e.target.value) || 0)}
                />
              </div>
              <div>
                <label className="input-label" style={{ color: '#00e5ff' }}>Total ($)</label>
                <input
                  type="number"
                  step="0.01"
                  className="input-field"
                  style={{ fontWeight: 800, color: '#00e5ff', fontSize: '1.05rem' }}
                  value={total || ''}
                  onChange={(e) => handleTotalChange(parseFloat(e.target.value) || 0)}
                />
              </div>
            </div>

            <div>
              <label className="input-label">Notas / Instrucciones al Auxiliar</label>
              <input
                type="text"
                className="input-field"
                placeholder="Ej: Gasto deducible combustible, viaje a Guayaquil"
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
              />
            </div>

            {errorMessage && (
              <div style={{
                background: 'rgba(239, 68, 68, 0.15)',
                color: '#f87171',
                padding: '10px',
                borderRadius: '10px',
                fontSize: '0.78rem'
              }}>
                {errorMessage}
              </div>
            )}

            {successMessage && (
              <div style={{
                background: 'rgba(16, 185, 129, 0.15)',
                color: '#34d399',
                padding: '10px',
                borderRadius: '10px',
                fontSize: '0.8rem',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}>
                <CheckCircle2 size={16} />
                <span>{successMessage}</span>
              </div>
            )}

            <button
              type="button"
              disabled={sending}
              onClick={handleSendToDesktop}
              className="btn-primary"
              style={{ marginTop: '6px' }}
            >
              {sending ? (
                <>
                  <RefreshCw size={18} className="spin" />
                  <span>Guardando en teléfono...</span>
                </>
              ) : (
                <>
                  <Send size={18} />
                  <span>Guardar en Teléfono (Cola Local)</span>
                </>
              )}
            </button>
            <p style={{ fontSize: '0.7rem', color: '#64748b', textAlign: 'center', margin: '4px 0 0 0' }}>
              🔒 La foto queda en tu teléfono sin consumir datos. Se envía en lote ZIP cuando decidas.
            </p>
          </div>
        </div>
      )}

      <BatchSendModal
        user={user}
        isOpen={isBatchModalOpen}
        onClose={() => {
          setIsBatchModalOpen(false);
          getPendingScans().then(p => setQueueCount(p.length)).catch(() => {});
        }}
      />
    </div>
  );
};
