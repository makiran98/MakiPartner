import React, { useState, useEffect } from 'react';
import { 
  Calendar as CalIcon, Check, Clock, Share2, Plus, X, 
  Loader2, AlertCircle, Sparkles, ChevronDown, FileText
} from 'lucide-react';
import { VencimientoMobile, EmpresaMobile, UserProfile } from '../types';
import { PreliquidacionModal } from '../components/PreliquidacionModal';
import { compilarPreliquidacionEmpresa, PreliquidacionFiscalMobile } from '../services/fiscalMobileService';
import { 
  saveVencimientoFromMobile, 
  updateVencimientoEstado, 
  saveBatchVencimientos,
  logActividad
} from '../services/mobileSync';
import { generarVencimientosSRI } from '../data/sriCalendar2026';
import { notificarVencimientosDelCalendario } from '../services/notificationMobileService';

const TIPOS_OBLIGACION = [
  'IVA Mensual',
  'Retenciones en la Fuente',
  'ICE (Formulario 105)',
  'Impuesto a la Renta',
  'Anexo Transaccional ATS',
  'RISE Mensual',
  'RISE Semestral',
  'Anticipo Impuesto a la Renta',
  'Declaración Patrimonial',
  'Patente Municipal',
  'Otra Obligación'
];

interface CalendarScreenProps {
  user: UserProfile;
  vencimientos: VencimientoMobile[];
  empresas: EmpresaMobile[];
}

export const CalendarScreen: React.FC<CalendarScreenProps> = ({
  user,
  vencimientos,
  empresas
}) => {
  const [filterStatus, setFilterStatus] = useState<'todos' | 'pendiente' | 'declarado'>('todos');
  const [filterEmpresaId, setFilterEmpresaId] = useState<string>('todas');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [showNewForm, setShowNewForm] = useState(false);
  const [loadingSRI, setLoadingSRI] = useState(false);
  const [sriResult, setSriResult] = useState<string | null>(null);
  const [saveError, setSaveError] = useState('');
  const [selectedPreliq, setSelectedPreliq] = useState<PreliquidacionFiscalMobile | null>(null);

  useEffect(() => {
    const vinculados = vencimientos.filter(v => v.empresaId && empresas.some(empresa => empresa.id === v.empresaId));
    notificarVencimientosDelCalendario(vinculados);
  }, [vencimientos, empresas]);

  const [form, setForm] = useState({
    empresaId: empresas[0]?.id || '',
    tipoObligacion: 'IVA Mensual',
    periodo: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`,
    fechaLimite: '',
    notas: ''
  });

  const filtered = vencimientos.filter(v => {
    if (!v.empresaId || !empresas.some(empresa => empresa.id === v.empresaId)) return false;
    if (filterStatus !== 'todos' && v.estado !== filterStatus) return false;
    if (filterEmpresaId !== 'todas' && v.empresaId !== filterEmpresaId) return false;
    return true;
  });

  const handleToggleEstado = async (v: VencimientoMobile) => {
    try {
      setUpdatingId(v.id);
      const nuevo = v.estado === 'declarado' ? 'pendiente' : 'declarado';
      await updateVencimientoEstado(user.despachoCode, v.id, nuevo);
      if (nuevo === 'declarado') {
        await logActividad(user.despachoCode, {
          tipo: 'vencimiento_marcado',
          descripcion: `Marcado declarado: ${v.tipoObligacion} (${v.periodo}) — ${v.empresaNombre || ''}`,
          empresaNombre: v.empresaNombre,
          fecha: new Date().toISOString(),
          usuario: user.displayName
        });
      }
    } catch (err) {
      console.error('Error actualizando estado:', err);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const empresa = empresas.find(em => em.id === form.empresaId);
    if (!empresa) { setSaveError('Seleccione una empresa.'); return; }
    if (!form.fechaLimite) { setSaveError('Ingrese la fecha límite.'); return; }

    try {
      setSaveError('');
      setUpdatingId('saving');
      const id = await saveVencimientoFromMobile(user.despachoCode, {
        empresaId: empresa.id,
        empresaNombre: empresa.razonSocial,
        ruc: empresa.ruc,
        tipoObligacion: form.tipoObligacion,
        periodo: form.periodo,
        fechaLimite: form.fechaLimite,
        novenoDigito: empresa.ruc?.length >= 9 ? empresa.ruc[8] : undefined,
        estado: 'pendiente',
        notas: form.notas || undefined
      });
      await logActividad(user.despachoCode, {
        tipo: 'vencimiento_creado',
        descripcion: `Nueva obligación tributaria: ${form.tipoObligacion} (${form.periodo}) — ${empresa.razonSocial}`,
        empresaNombre: empresa.razonSocial,
        fecha: new Date().toISOString(),
        usuario: user.displayName
      });
      setShowNewForm(false);
    } catch (err: any) {
      setSaveError('Error al guardar: ' + (err.message || 'Intente nuevamente'));
    } finally {
      setUpdatingId(null);
    }
  };

  const handleCargarSRI = async () => {
    if (empresas.length === 0) {
      setSriResult('No hay empresas registradas. Crea clientes primero.');
      return;
    }
    try {
      setLoadingSRI(true);
      setSriResult(null);
      const generados = generarVencimientosSRI(
        empresas.map(e => ({ id: e.id, razonSocial: e.razonSocial, ruc: e.ruc, responsabilidadesTributarias: e.responsabilidadesTributarias, esContribuyenteEspecial: e.esContribuyenteEspecial, esSectorPublico: e.esSectorPublico, domicilioGalapagos: e.domicilioGalapagos, tipoContribuyente: e.tipoContribuyente, categoriaNegocio: e.categoriaNegocio, tipo: e.tipo, regimen: e.regimen, feriadosLocales: e.feriadosLocales, fuenteFeriadosLocales: e.fuenteFeriadosLocales, provincia: e.provincia, canton: e.canton }))
      );

      await saveBatchVencimientos(user.despachoCode, generados as any);
      await logActividad(user.despachoCode, {
        tipo: 'sri_cargado',
        descripcion: `Calendario fiscal ${new Date().getFullYear()} procesado: ${generados.length} obligaciones confirmadas para ${empresas.length} empresas`,
        fecha: new Date().toISOString(),
        usuario: user.displayName
      });
      setSriResult(`✅ ${generados.length} obligaciones confirmadas procesadas para ${empresas.length} empresas. Las responsabilidades pendientes no generan vencimientos.`);
    } catch (err: any) {
      setSriResult('❌ Error al cargar calendario: ' + (err.message || 'Intente nuevamente'));
    } finally {
      setLoadingSRI(false);
    }
  };

  const handleWhatsApp = (v: VencimientoMobile) => {
    const text = encodeURIComponent(
      `Estimado cliente ${v.empresaNombre || ''}, le recordamos desde MakiPartner que su ${v.tipoObligacion} (Periodo ${v.periodo}) vence el ${v.fechaLimite}. Estado actual: ${v.estado.toUpperCase()}.`
    );
    window.open(`https://wa.me/?text=${text}`, '_blank');
  };

  return (
    <div className="screen-content">
      <div>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Calendario Tributario SRI</h2>
        <p style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
          Sincronizado en tiempo real con MakiPartner Desktop
        </p>
      </div>

      {/* Botones de Acción Rápida */}
      <div style={{ display: 'flex', gap: '8px' }}>
        <button className="btn-secondary" onClick={() => setShowNewForm(true)}
          style={{ flex: 1, padding: '9px', fontSize: '0.78rem' }}>
          <Plus size={15} color="#00e5ff" />
          <span>Nueva Obligación</span>
        </button>
        <button
          className="btn-secondary"
          onClick={handleCargarSRI}
          disabled={loadingSRI}
          style={{
            flex: 1.2, padding: '9px', fontSize: '0.78rem',
            background: 'rgba(138,43,226,0.15)', borderColor: 'rgba(138,43,226,0.4)', color: '#c084fc'
          }}>
          {loadingSRI ? <Loader2 size={15} style={{ animation: 'spin 1s linear infinite' }} /> : <Sparkles size={15} />}
          <span>{loadingSRI ? 'Cargando...' : '🗓 Generar obligaciones confirmadas'}</span>
        </button>
      </div>

      {sriResult && (
        <div style={{
          background: sriResult.startsWith('✅') ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)',
          color: sriResult.startsWith('✅') ? '#34d399' : '#f87171',
          padding: '12px', borderRadius: '12px', fontSize: '0.8rem'
        }}>
          {sriResult}
        </div>
      )}

      {/* Filtros */}
      <div style={{ display: 'flex', gap: '7px' }}>
        {(['todos', 'pendiente', 'declarado'] as const).map(f => (
          <button key={f} className="btn-secondary" onClick={() => setFilterStatus(f)}
            style={{
              flex: 1, padding: '7px 6px', fontSize: '0.74rem',
              background: filterStatus === f ? (f === 'declarado' ? 'rgba(16,185,129,0.15)' : f === 'pendiente' ? 'rgba(245,158,11,0.15)' : 'rgba(0,229,255,0.12)') : undefined,
              color: filterStatus === f ? (f === 'declarado' ? '#10b981' : f === 'pendiente' ? '#f59e0b' : '#00e5ff') : undefined,
              borderColor: filterStatus === f ? (f === 'declarado' ? 'rgba(16,185,129,0.4)' : f === 'pendiente' ? 'rgba(245,158,11,0.4)' : 'rgba(0,229,255,0.4)') : undefined
            }}>
            {f === 'todos' ? `Todos (${vencimientos.length})` : f.charAt(0).toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>

      {/* Filtro Empresa */}
      {empresas.length > 0 && (
        <div style={{ position: 'relative' }}>
          <select className="input-field" value={filterEmpresaId}
            onChange={e => setFilterEmpresaId(e.target.value)}
            style={{ fontSize: '0.82rem', padding: '9px 12px', background: '#0e121d' }}>
            <option value="todas">Todas las empresas ({empresas.length})</option>
            {empresas.map(e => <option key={e.id} value={e.id}>{e.razonSocial}</option>)}
          </select>
          <ChevronDown size={15} color="#64748b" style={{ position: 'absolute', right: '12px', top: '11px', pointerEvents: 'none' }} />
        </div>
      )}

      {/* Lista de Vencimientos */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {filtered.length === 0 ? (
          <div className="glass-card" style={{ textAlign: 'center', padding: '28px 16px', color: '#64748b' }}>
            <CalIcon size={34} color="#64748b" style={{ margin: '0 auto 10px auto' }} />
            <p style={{ fontWeight: 700, fontSize: '0.88rem' }}>Sin obligaciones en este filtro</p>
            <p style={{ fontSize: '0.75rem', marginTop: '4px' }}>
              Toca "Nueva Obligación" o configura primero las responsabilidades tributarias en Mis Empresas para generar el calendario automáticamente.
            </p>
          </div>
        ) : (
          filtered.map(v => (
            <div key={v.id} className="glass-card"
              style={{
                padding: '13px', display: 'flex', flexDirection: 'column', gap: '10px',
                borderLeft: `3.5px solid ${v.estado === 'declarado' ? '#10b981' : '#f59e0b'}`
              }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <h4 style={{ fontSize: '0.88rem', fontWeight: 800 }}>
                    {v.empresaNombre || 'Empresa Cliente'}
                  </h4>
                  <div style={{ fontSize: '0.73rem', color: '#00e5ff', fontWeight: 600 }}>
                    {v.tipoObligacion} · Periodo {v.periodo}
                  </div>
                </div>
                <span className={`status-tag ${v.estado}`}>
                  {v.estado === 'declarado' ? 'Declarado ✓' : 'Pendiente'}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.73rem', color: '#94a3b8' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Clock size={13} color="#f59e0b" />
                  <span>Vence: <strong style={{ color: '#f1f5f9' }}>{v.fechaLimite}</strong></span>
                </div>
                {v.novenoDigito && <span>9no dígito: <strong>{v.novenoDigito}</strong></span>}
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={() => {
                    const emp = empresas.find(e => e.id === v.empresaId || e.razonSocial === v.empresaNombre) || {
                      id: v.empresaId || 'general',
                      razonSocial: v.empresaNombre || 'Empresa Cliente',
                      ruc: v.ruc || '9999999999999'
                    };
                    const preliq = compilarPreliquidacionEmpresa(emp, [], v.periodo);
                    setSelectedPreliq(preliq);
                  }}
                  className="btn-secondary"
                  title="Ver Preliquidación F.104/103"
                  style={{ padding: '8px 10px', fontSize: '0.74rem', color: '#00e5ff', borderColor: 'rgba(0,229,255,0.35)' }}
                >
                  <FileText size={13} />
                  <span>Preliquidar</span>
                </button>
                <button
                  onClick={() => handleToggleEstado(v)}
                  disabled={updatingId === v.id}
                  className="btn-secondary"
                  style={{
                    flex: 1, padding: '8px', fontSize: '0.74rem',
                    background: v.estado === 'declarado' ? 'rgba(239,68,68,0.1)' : 'rgba(16,185,129,0.15)',
                    color: v.estado === 'declarado' ? '#f87171' : '#10b981',
                    borderColor: v.estado === 'declarado' ? 'rgba(239,68,68,0.25)' : 'rgba(16,185,129,0.35)'
                  }}>
                  {updatingId === v.id ? <Loader2 size={13} /> : <Check size={13} />}
                  <span>{v.estado === 'declarado' ? 'Revertir' : 'Declarado'}</span>
                </button>
                <button onClick={() => handleWhatsApp(v)} className="btn-whatsapp"
                  style={{ padding: '8px 12px', fontSize: '0.74rem' }}>
                  <Share2 size={13} />
                  <span>Avisar</span>
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* ── Formulario Nueva Obligación ── */}
      {showNewForm && (
        <div className="bottom-sheet-overlay" onClick={() => setShowNewForm(false)}>
          <div className="bottom-sheet-content" onClick={e => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 800 }}>📅 Nueva Obligación Tributaria</h3>
              <button onClick={() => setShowNewForm(false)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveManual} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label className="input-label">Empresa / Cliente</label>
                <select className="input-field" value={form.empresaId}
                  onChange={e => setForm(f => ({ ...f, empresaId: e.target.value }))}
                  style={{ background: '#0e121d' }} required>
                  {empresas.map(e => <option key={e.id} value={e.id}>{e.razonSocial}</option>)}
                </select>
              </div>
              <div>
                <label className="input-label">Tipo de Obligación SRI</label>
                <select className="input-field" value={form.tipoObligacion}
                  onChange={e => setForm(f => ({ ...f, tipoObligacion: e.target.value }))}
                  style={{ background: '#0e121d' }}>
                  {TIPOS_OBLIGACION.map(t => <option key={t}>{t}</option>)}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label className="input-label">Periodo (Mes)</label>
                  <input type="month" className="input-field"
                    value={form.periodo}
                    onChange={e => setForm(f => ({ ...f, periodo: e.target.value }))} required />
                </div>
                <div>
                  <label className="input-label">Fecha Límite</label>
                  <input type="date" className="input-field"
                    value={form.fechaLimite}
                    onChange={e => setForm(f => ({ ...f, fechaLimite: e.target.value }))} required />
                </div>
              </div>
              <div>
                <label className="input-label">Notas (Opcional)</label>
                <input type="text" className="input-field"
                  placeholder="Ej: Verificar retenciones de honorarios"
                  value={form.notas}
                  onChange={e => setForm(f => ({ ...f, notas: e.target.value }))} />
              </div>

              {saveError && (
                <div style={{ background: 'rgba(239,68,68,0.15)', color: '#f87171', padding: '10px', borderRadius: '10px', fontSize: '0.78rem', display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <AlertCircle size={14} /> {saveError}
                </div>
              )}

              <button type="submit" className="btn-primary" disabled={updatingId === 'saving'}>
                <Plus size={17} />
                <span>{updatingId === 'saving' ? 'Guardando...' : 'Guardar y Sincronizar con Desktop'}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Preliquidación Fiscal */}
      {selectedPreliq && (
        <PreliquidacionModal
          isOpen={!!selectedPreliq}
          onClose={() => setSelectedPreliq(null)}
          data={selectedPreliq}
          contadorNombre={user.displayName}
        />
      )}
    </div>
  );
};
