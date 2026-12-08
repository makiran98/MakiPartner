import React, { useState } from 'react';
import { 
  Building2, Search, Phone, MessageSquare, ChevronRight, X,
  Plus, FileText, Calendar, Send, Pencil, Save, AlertCircle,
  Folder, Scale, Sparkles
} from 'lucide-react';
import { EmpresaMobile, UserProfile } from '../types';
import { saveEmpresaFromMobile, logActividad } from '../services/mobileSync';
import { compilarPreliquidacionEmpresa } from '../services/fiscalMobileService';
import { enviarDictamenWhatsAppWeb } from '../services/executiveBriefingMobile';

const REGIMENES = [
  'Régimen General',
  'RIMPE Emprendedor',
  'RIMPE Negocio Popular',
  'Persona Natural (Ingresos Altos)',
  'Agente de Retención Especial'
];

interface EmpresaFormData {
  ruc: string;
  razonSocial: string;
  nombreComercial: string;
  regimen: string;
  tipoContribuyente: string;
  representanteLegal: string;
  telefono: string;
  email: string;
  direccion: string;
}

const emptyForm = (): EmpresaFormData => ({
  ruc: '', razonSocial: '', nombreComercial: '', regimen: 'Régimen General',
  tipoContribuyente: 'Sociedad', representanteLegal: '', telefono: '', email: '', direccion: ''
});

interface ClientsScreenProps {
  user: UserProfile;
  empresas: EmpresaMobile[];
  onOpenArchivero?: (empresaId: string) => void;
  onOpenConciliacion?: (empresaId: string) => void;
}

export const ClientsScreen: React.FC<ClientsScreenProps> = ({
  user,
  empresas,
  onOpenArchivero,
  onOpenConciliacion
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClient, setSelectedClient] = useState<EmpresaMobile | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<EmpresaFormData>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const filtered = empresas.filter(e =>
    (e.razonSocial || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    (e.ruc || '').includes(searchQuery) ||
    (e.nombreComercial || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  const openNewForm = () => {
    setForm(emptyForm());
    setEditingId(null);
    setShowForm(true);
    setSelectedClient(null);
    setSaveError('');
  };

  const openEditForm = (emp: EmpresaMobile) => {
    setForm({
      ruc: emp.ruc || '',
      razonSocial: emp.razonSocial || '',
      nombreComercial: emp.nombreComercial || '',
      regimen: emp.regimen || 'Régimen General',
      tipoContribuyente: emp.tipoContribuyente || 'Sociedad',
      representanteLegal: emp.representanteLegal || '',
      telefono: emp.telefono || '',
      email: emp.email || '',
      direccion: emp.direccion || ''
    });
    setEditingId(emp.id);
    setShowForm(true);
    setSelectedClient(null);
    setSaveError('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.ruc.trim() || !form.razonSocial.trim()) {
      setSaveError('RUC y Razón Social son obligatorios.');
      return;
    }
    if (form.ruc.length !== 13) {
      setSaveError('El RUC debe tener 13 dígitos.');
      return;
    }

    try {
      setSaving(true);
      setSaveError('');
      const saved = await saveEmpresaFromMobile(user.despachoCode, {
        ...form,
        id: editingId || undefined
      });

      await logActividad(user.despachoCode, {
        tipo: editingId ? 'empresa_editada' : 'empresa_creada',
        descripcion: editingId
          ? `Empresa editada desde móvil: ${form.razonSocial}`
          : `Nueva empresa creada desde móvil: ${form.razonSocial}`,
        empresaNombre: form.razonSocial,
        fecha: new Date().toISOString(),
        usuario: user.displayName
      });

      setShowForm(false);
      setEditingId(null);
    } catch (err: any) {
      setSaveError('Error al guardar: ' + (err.message || 'Intente nuevamente'));
    } finally {
      setSaving(false);
    }
  };

  const handleWhatsApp = (phone?: string, name?: string) => {
    const clean = (phone || '').replace(/[^0-9+]/g, '');
    const text = encodeURIComponent(`Hola ${name || ''}, le saludamos de MakiPartner Despacho Contable.`);
    window.open(clean ? `https://wa.me/${clean}?text=${text}` : `https://wa.me/?text=${text}`, '_blank');
  };

  const handleCall = (phone?: string) => {
    if (!phone) return;
    window.open(`tel:${phone.replace(/[^0-9]/g, '')}`, '_self');
  };

  const handleTemplateWA = (type: 'facturas' | 'vencimiento' | 'lista' | 'dictamen', emp: EmpresaMobile) => {
    if (type === 'dictamen') {
      const preliq = compilarPreliquidacionEmpresa(emp, []);
      enviarDictamenWhatsAppWeb(preliq, emp.telefono, user.displayName);
      return;
    }

    const templates = {
      facturas: `Estimado(a) representante de ${emp.razonSocial}, le solicitamos remitir sus comprobantes del mes en curso para proceder con la liquidación tributaria. MakiPartner Despacho Contable.`,
      vencimiento: `Estimado cliente de ${emp.razonSocial} (RUC: ${emp.ruc}), se aproximan los vencimientos fiscales del SRI. Agradecemos su atención. MakiPartner.`,
      lista: `Estimado(a) de ${emp.razonSocial}, le informamos que sus declaraciones tributarias han sido elaboradas exitosamente. MakiPartner Despacho Contable.`
    };
    handleWhatsApp(emp.telefono, templates[type]);
  };

  return (
    <div className="screen-content">
      {/* Encabezado */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Clientes del Despacho</h2>
          <p style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
            {empresas.length} empresas · Sincronizado con Desktop
          </p>
        </div>
        <button className="btn-primary" onClick={openNewForm}
          style={{ width: 'auto', padding: '8px 14px', gap: '6px', fontSize: '0.82rem' }}>
          <Plus size={16} />
          <span>Nueva</span>
        </button>
      </div>

      {/* Buscador */}
      <div style={{ position: 'relative' }}>
        <input type="text" className="input-field" style={{ paddingLeft: '40px' }}
          placeholder="Buscar por RUC o Razón Social..."
          value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
        <Search size={17} color="#94a3b8" style={{ position: 'absolute', left: '13px', top: '13px' }} />
        {searchQuery && (
          <X size={15} color="#94a3b8"
            style={{ position: 'absolute', right: '13px', top: '14px', cursor: 'pointer' }}
            onClick={() => setSearchQuery('')} />
        )}
      </div>

      {/* Lista */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {filtered.length === 0 ? (
          <div className="glass-card" style={{ textAlign: 'center', padding: '28px 16px', color: '#64748b' }}>
            <Building2 size={34} color="#64748b" style={{ margin: '0 auto 10px auto' }} />
            <p style={{ fontWeight: 700, fontSize: '0.88rem' }}>No se encontraron empresas</p>
            <p style={{ fontSize: '0.75rem', marginTop: '4px' }}>
              Crea una nueva empresa con el botón "+" o espera la sincronización con Desktop.
            </p>
          </div>
        ) : (
          filtered.map(emp => (
            <div key={emp.id} className="glass-card"
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', cursor: 'pointer' }}
              onClick={() => setSelectedClient(emp)}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, minWidth: 0 }}>
                <div style={{
                  width: '40px', height: '40px', borderRadius: '12px',
                  background: 'rgba(0,229,255,0.1)', border: '1px solid rgba(0,229,255,0.2)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontWeight: 800, color: '#00e5ff', fontSize: '0.85rem', flexShrink: 0
                }}>
                  {(emp.razonSocial || 'EM').substring(0, 2).toUpperCase()}
                </div>
                <div style={{ minWidth: 0 }}>
                  <h4 style={{ fontSize: '0.87rem', fontWeight: 700, color: '#f1f5f9', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {emp.razonSocial}
                  </h4>
                  <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                    RUC: {emp.ruc}
                    {emp.regimen && <span style={{ color: '#00e5ff', marginLeft: '6px' }}>• {emp.regimen}</span>}
                  </div>
                </div>
              </div>
              <ChevronRight size={17} color="#64748b" style={{ flexShrink: 0 }} />
            </div>
          ))
        )}
      </div>

      {/* ── Formulario de Creación / Edición ── */}
      {showForm && (
        <div className="bottom-sheet-overlay" onClick={() => setShowForm(false)}>
          <div className="bottom-sheet-content" onClick={e => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 800 }}>
                {editingId ? '✏️ Editar Empresa' : '🏢 Nueva Empresa'}
              </h3>
              <button onClick={() => setShowForm(false)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <div style={{
              background: 'rgba(0,229,255,0.08)', border: '1px solid rgba(0,229,255,0.2)',
              borderRadius: '10px', padding: '10px 12px', fontSize: '0.77rem', color: '#00e5ff', marginBottom: '16px'
            }}>
              💡 Los datos se sincronizarán automáticamente con <strong>MakiPartner Desktop</strong> en segundos.
            </div>

            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label className="input-label">RUC / Cédula *</label>
                  <input type="text" className="input-field" maxLength={13}
                    placeholder="1790012345001"
                    value={form.ruc} onChange={e => setForm(f => ({ ...f, ruc: e.target.value }))} required />
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label className="input-label">Razón Social *</label>
                  <input type="text" className="input-field"
                    placeholder="EMPRESA S.A. o Nombre Completo"
                    value={form.razonSocial} onChange={e => setForm(f => ({ ...f, razonSocial: e.target.value.toUpperCase() }))} required />
                </div>
                <div>
                  <label className="input-label">Nombre Comercial</label>
                  <input type="text" className="input-field"
                    placeholder="Nombre comercial"
                    value={form.nombreComercial} onChange={e => setForm(f => ({ ...f, nombreComercial: e.target.value }))} />
                </div>
                <div>
                  <label className="input-label">Tipo Contribuyente</label>
                  <select className="input-field" value={form.tipoContribuyente}
                    onChange={e => setForm(f => ({ ...f, tipoContribuyente: e.target.value }))}
                    style={{ background: '#0e121d' }}>
                    <option>Sociedad</option>
                    <option>Persona Natural</option>
                    <option>Artesano</option>
                  </select>
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label className="input-label">Régimen Tributario</label>
                  <select className="input-field" value={form.regimen}
                    onChange={e => setForm(f => ({ ...f, regimen: e.target.value }))}
                    style={{ background: '#0e121d' }}>
                    {REGIMENES.map(r => <option key={r}>{r}</option>)}
                  </select>
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label className="input-label">Representante Legal</label>
                  <input type="text" className="input-field"
                    placeholder="Ing. Juan Pérez"
                    value={form.representanteLegal} onChange={e => setForm(f => ({ ...f, representanteLegal: e.target.value }))} />
                </div>
                <div>
                  <label className="input-label">Teléfono / WhatsApp</label>
                  <input type="tel" className="input-field"
                    placeholder="0987654321"
                    value={form.telefono} onChange={e => setForm(f => ({ ...f, telefono: e.target.value }))} />
                </div>
                <div>
                  <label className="input-label">Email</label>
                  <input type="email" className="input-field"
                    placeholder="empresa@mail.com"
                    value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label className="input-label">Dirección Matriz</label>
                  <input type="text" className="input-field"
                    placeholder="Av. Principal, Ciudad"
                    value={form.direccion} onChange={e => setForm(f => ({ ...f, direccion: e.target.value }))} />
                </div>
              </div>

              {saveError && (
                <div style={{ background: 'rgba(239,68,68,0.15)', color: '#f87171', padding: '10px', borderRadius: '10px', fontSize: '0.78rem', display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <AlertCircle size={15} /> {saveError}
                </div>
              )}

              <button type="submit" className="btn-primary" disabled={saving} style={{ marginTop: '4px' }}>
                <Save size={17} />
                <span>{saving ? 'Guardando y sincronizando...' : (editingId ? 'Guardar Cambios' : 'Crear Empresa en Despacho')}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ── Ficha de Detalle del Cliente ── */}
      {selectedClient && (
        <div className="bottom-sheet-overlay" onClick={() => setSelectedClient(null)}>
          <div className="bottom-sheet-content" onClick={e => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '14px' }}>
              <div>
                <span style={{ fontSize: '0.7rem', color: '#00e5ff', fontWeight: 700, textTransform: 'uppercase' }}>
                  Ficha Tributaria
                </span>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 800 }}>{selectedClient.razonSocial}</h3>
                <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>RUC: {selectedClient.ruc}</span>
              </div>
              <button onClick={() => setSelectedClient(null)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            {/* Datos */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
              {[
                ['Régimen SRI', selectedClient.regimen || 'Régimen General', '#00e5ff'],
                ['Representante Legal', selectedClient.representanteLegal, '#f1f5f9'],
                ['Dirección', selectedClient.direccion, '#94a3b8']
              ].filter(([, v]) => v).map(([label, value, color]) => (
                <div key={label as string} style={{ background: 'rgba(14,18,30,0.7)', borderRadius: '10px', padding: '10px 12px' }}>
                  <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginBottom: '1px' }}>{label}</div>
                  <div style={{ fontSize: '0.83rem', fontWeight: 600, color: color as string }}>{value}</div>
                </div>
              ))}
            </div>

            {/* Acciones */}
            <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
              <button className="btn-secondary" style={{ flex: 1, padding: '9px' }} onClick={() => handleCall(selectedClient.telefono)}>
                <Phone size={15} color="#00e5ff" />
                <span>Llamar</span>
              </button>
              <button className="btn-whatsapp" style={{ flex: 1.5, justifyContent: 'center', padding: '9px' }}
                onClick={() => handleWhatsApp(selectedClient.telefono, selectedClient.razonSocial)}>
                <MessageSquare size={15} />
                <span>WhatsApp</span>
              </button>
              <button className="btn-secondary" style={{ flex: 0.7, padding: '9px' }}
                onClick={() => { setSelectedClient(null); openEditForm(selectedClient); }}>
                <Pencil size={15} color="#f59e0b" />
              </button>
            </div>

            {/* Accesos directos a Archivero y Conciliador */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '16px' }}>
              <button
                className="btn-secondary"
                style={{
                  padding: '10px 12px',
                  fontSize: '0.78rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                  background: 'rgba(0, 229, 255, 0.08)',
                  borderColor: 'rgba(0, 229, 255, 0.25)',
                  color: '#00e5ff'
                }}
                onClick={() => {
                  const empId = selectedClient.id;
                  setSelectedClient(null);
                  if (onOpenArchivero) onOpenArchivero(empId);
                }}
              >
                <Folder size={15} color="#00e5ff" />
                <span>Ver Archivos</span>
              </button>

              <button
                className="btn-secondary"
                style={{
                  padding: '10px 12px',
                  fontSize: '0.78rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                  background: 'rgba(138, 43, 226, 0.08)',
                  borderColor: 'rgba(138, 43, 226, 0.25)',
                  color: '#c084fc'
                }}
                onClick={() => {
                  const empId = selectedClient.id;
                  setSelectedClient(null);
                  if (onOpenConciliacion) onOpenConciliacion(empId);
                }}
              >
                <Scale size={15} color="#c084fc" />
                <span>Conciliación</span>
              </button>
            </div>

            {/* Plantillas WhatsApp */}
            <div style={{ borderTop: '1px solid rgba(255,255,255,0.07)', paddingTop: '14px' }}>
              <h4 style={{ fontSize: '0.84rem', fontWeight: 700, marginBottom: '10px' }}>
                📲 Mensajes Rápidos al Cliente
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {[
                  { type: 'dictamen' as const, label: '📊 Enviar Dictamen Fiscal Completo', icon: Sparkles, color: '#00e5ff' },
                  { type: 'facturas' as const, label: '📥 Solicitar comprobantes del mes', icon: FileText, color: '#38bdf8' },
                  { type: 'vencimiento' as const, label: '⏰ Recordar próximo vencimiento SRI', icon: Calendar, color: '#f59e0b' },
                  { type: 'lista' as const, label: '✅ Declaración lista para revisión', icon: Send, color: '#10b981' }
                ].map(item => (
                  <button key={item.type} className="btn-secondary"
                    style={{ justifyContent: 'flex-start', fontSize: '0.79rem', textAlign: 'left', padding: '10px 12px' }}
                    onClick={() => handleTemplateWA(item.type, selectedClient)}>
                    <item.icon size={15} color={item.color} />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
