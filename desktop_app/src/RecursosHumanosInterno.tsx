import { useCallback, useEffect, useRef, useState } from 'react'
import type { PersonalInternoEntity } from './db/database'
import { useAuth } from './context/AuthContext'
import {
  crearPersonalInterno, actualizarPersonalInterno, cambiarEstadoPersonalInterno,
  registrarVacacionPersonal, registrarReferenciaPersonal, registrarAsistenciaPersonal,
  resolverSolicitudPersonal, listarPersonalInterno, listarVacacionesPersonal,
  listarReferenciasPersonal, listarAsistenciaPersonal
} from './services/rrhhInternalRepository'
import { registrarAuditoriaInterna } from './services/rrhhInternalAudit'
import { filtrarRegistrosPersonalInterno } from './services/rrhhInternalScope'

type Tab = 'personal' | 'vacaciones' | 'referencias' | 'asistencia'
const panel: React.CSSProperties = { background: '#171b29', border: '1px solid rgba(255,255,255,.08)', borderRadius: 12, padding: 18 }
const field: React.CSSProperties = { width: '100%', boxSizing: 'border-box', background: '#0d1220', color: '#fff', border: '1px solid #30394d', borderRadius: 7, padding: '10px 12px', marginTop: 5 }
const button: React.CSSProperties = { background: '#087fe5', color: '#fff', border: 0, borderRadius: 7, padding: '9px 14px', cursor: 'pointer', fontWeight: 700 }
const muted: React.CSSProperties = { color: '#9ca3af', fontSize: 12 }

export default function RecursosHumanosInterno() {
  const { currentUser } = useAuth()
  const jefe = currentUser?.role === 'jefe'
  const [tab, setTab] = useState<Tab>('personal')
  const [notice, setNotice] = useState('')
  const [editId, setEditId] = useState<number | null>(null)
  const [nombre, setNombre] = useState('')
  const [rol, setRol] = useState('')
  const [departamento, setDepartamento] = useState('')
  const [salario, setSalario] = useState('')
  const [email, setEmail] = useState('')
  const [telefono, setTelefono] = useState('')
  const [empleadoId, setEmpleadoId] = useState('')
  const [fechas, setFechas] = useState('')
  const [dias, setDias] = useState('1')
  const [doc, setDoc] = useState('')
  const [officeDocs, setOfficeDocs] = useState<any[]>([])
  const [uploadingDoc, setUploadingDoc] = useState(false)
  const [tipo, setTipo] = useState<'asistencia' | 'ausencia' | 'permiso' | 'horas_extra' | 'vacacion'>('asistencia')
  const [fechaInicio, setFechaInicio] = useState('')
  const [fechaFin, setFechaFin] = useState('')
  const [horas, setHoras] = useState('0')
  const [motivo, setMotivo] = useState('')

  const [personal, setPersonal] = useState<PersonalInternoEntity[]>([])
  const [vacaciones, setVacaciones] = useState<any[]>([])
  const [referencias, setReferencias] = useState<any[]>([])
  const [asistencias, setAsistencias] = useState<any[]>([])
  const [dataError, setDataError] = useState('')
  // El proceso principal filtra por correo/empleado antes de devolver filas al renderer.
  const internalLoadSequence = useRef(0)
  const reloadInternalRrhh = useCallback(async () => {
    const requestId = ++internalLoadSequence.current
    setDataError('')
    setPersonal([])
    setVacaciones([])
    setReferencias([])
    setAsistencias([])
    const [employees, vacations, references, attendance] = await Promise.all([
      listarPersonalInterno(jefe),
      listarVacacionesPersonal(jefe),
      listarReferenciasPersonal(jefe),
      listarAsistenciaPersonal(jefe),
    ])
    if (requestId !== internalLoadSequence.current) return
    setPersonal(employees)
    setVacaciones(vacations)
    setReferencias(references)
    setAsistencias(attendance)
  }, [jefe, currentUser?.id, currentUser?.email])
  useEffect(() => {
    let active = true
    reloadInternalRrhh().catch(error => {
      if (active) setDataError(error instanceof Error ? error.message : 'RRHH_INTERNAL_DATA_UNAVAILABLE')
    })
    return () => { active = false }
  }, [reloadInternalRrhh])
  // La identidad del empleado se vincula por correo normalizado; sin identidad verificada no se muestran registros.
  const correoSesion = String(currentUser?.email || '').trim().toLowerCase()
  const coincidenciasPropias = !jefe && correoSesion
    ? personal.filter(p => String(p.email || '').trim().toLowerCase() === correoSesion)
    : []
  const propios = jefe ? personal : coincidenciasPropias.length === 1 ? coincidenciasPropias : []
  const empleadoPropioId = !jefe && propios.length === 1 ? propios[0].id : undefined
  const vacacionesVisibles = jefe ? vacaciones : filtrarRegistrosPersonalInterno(vacaciones, empleadoPropioId)
  const referenciasVisibles = jefe ? referencias : filtrarRegistrosPersonalInterno(referencias, empleadoPropioId)
  const asistenciasVisibles = jefe ? asistencias : filtrarRegistrosPersonalInterno(asistencias, empleadoPropioId)
  useEffect(() => {
    let active = true
    const api = (window as any).makiElectron?.rrhh
    if (tab !== 'referencias' || !jefe || !empleadoId || !api?.listOfficeDocuments) { setOfficeDocs([]); return }
    api.listOfficeDocuments(Number(empleadoId)).then((rows: any[]) => { if (active) setOfficeDocs(Array.isArray(rows) ? rows : []) })
      .catch((error: unknown) => { if (active) setNotice(error instanceof Error ? error.message : 'No se pudieron cargar los documentos.') })
    return () => { active = false }
  }, [tab, empleadoId, jefe])

  const subirDocumentoInterno = async (file?: File) => {
    if (!jefe || !file || !empleadoId) return
    const api = (window as any).makiElectron?.rrhh
    if (!api?.uploadOfficeDocument) { setNotice('El puente seguro no está disponible.'); return }
    setUploadingDoc(true)
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || ''
      const types: Record<string, string> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }
      await api.uploadOfficeDocument({ employeeId: Number(empleadoId), fileName: file.name, category: 'documentos', mimeType: file.type || types[ext], buffer: await file.arrayBuffer() })
      setOfficeDocs(await api.listOfficeDocuments(Number(empleadoId)))
      setNotice('Documento interno cifrado y guardado.')
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo guardar el documento.') }
    finally { setUploadingDoc(false) }
  }

  const descargarDocumentoInterno = async (documentId: string) => {
    const api = (window as any).makiElectron?.rrhh
    try {
      const result = await api.readOfficeDocument({ employeeId: Number(empleadoId), documentId })
      const url = URL.createObjectURL(new Blob([result.buffer], { type: result.metadata.mimeType }))
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = result.metadata.fileName; anchor.click(); URL.revokeObjectURL(url)
    } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo descargar el documento.') }
  }

  const eliminarDocumentoInterno = async (documentId: string) => {
    const api = (window as any).makiElectron?.rrhh
    try { await api.deleteOfficeDocument({ employeeId: Number(empleadoId), documentId }); setOfficeDocs(await api.listOfficeDocuments(Number(empleadoId))); setNotice('Documento eliminado.') }
    catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo eliminar el documento.') }
  }


  const auditar = (action: string, employeeId?: string | number, recordId?: string | number) => registrarAuditoriaInterna({
    actorId: currentUser?.id || currentUser?.email, actorName: currentUser?.email || 'Usuario',
    action, employeeId, recordId
  })

  const resetEmpleado = () => { setEditId(null); setNombre(''); setRol(''); setDepartamento(''); setSalario(''); setEmail(''); setTelefono('') }
  const guardarEmpleado = async () => {
    if (!jefe) return
    try {
      const record: PersonalInternoEntity = {
        nombre: nombre.trim(), rol: rol.trim() || 'Colaborador', departamento: departamento.trim() || 'General',
        salario: salario.trim(), estado: 'Activo', avatar: nombre.trim().slice(0, 2).toUpperCase(),
        email: email.trim() || undefined, telefono: telefono.trim() || undefined
      }
      if (editId === null) { const id = await crearPersonalInterno(record, jefe); await auditar('crear_personal_interno', id, id) }
      else { await actualizarPersonalInterno(editId, record, jefe); await auditar('actualizar_personal_interno', editId, editId) }
      await reloadInternalRrhh()
      resetEmpleado(); setNotice('Personal interno guardado correctamente.')
    } catch (e) { setNotice(e instanceof Error ? e.message : 'No se pudo guardar el integrante.') }
  }
  const editar = (p: PersonalInternoEntity) => {
    if (!jefe || !p.id) return
    setEditId(p.id); setNombre(p.nombre); setRol(p.rol); setDepartamento(p.departamento)
    setSalario(p.salario); setEmail(p.email || ''); setTelefono(p.telefono || ''); setTab('personal')
  }
  const empleadoSeleccionado = () => {
    const id = Number(empleadoId)
    if (!Number.isSafeInteger(id) || id <= 0 || !propios.some(p => p.id === id)) throw new Error('Selecciona un integrante del personal interno.')
    return id
  }
  const guardarVacacion = async () => {
    try { const id = empleadoSeleccionado(); const recordId = await registrarVacacionPersonal({ empleadoId: id, empleado: '', fechas: fechas.trim(), dias: Number(dias), estado: 'pendiente' }, jefe); await auditar('solicitar_vacaciones_personal_interno', id, recordId); await reloadInternalRrhh(); setFechas(''); setNotice('Solicitud de vacaciones registrada.') }
    catch (e) { setNotice(e instanceof Error ? e.message : 'No se pudo registrar vacaciones.') }
  }
  const guardarReferencia = async () => {
    try { const id = empleadoSeleccionado(); if (!doc.trim()) throw new Error('Indica el documento requerido.'); const recordId = await registrarReferenciaPersonal({ empleadoId: id, empleado: '', doc: doc.trim(), estado: 'Faltante', fecha: '-', archNombre: undefined }, jefe); await auditar('registrar_referencia_personal_interno', id, recordId); await reloadInternalRrhh(); setDoc(''); setNotice('Referencia documental registrada.') }
    catch (e) { setNotice(e instanceof Error ? e.message : 'No se pudo registrar la referencia.') }
  }
  const guardarAsistencia = async () => {
    try {
      const id = empleadoSeleccionado()
      const recordId = await registrarAsistenciaPersonal({ empleadoId: id, tipo, fechaInicio, fechaFin: fechaFin || fechaInicio, horas: Number(horas), motivo: motivo.trim() }, jefe)
      await auditar('registrar_novedad_personal_interno', id, recordId)
      await reloadInternalRrhh()
      setMotivo(''); setNotice('Novedad de asistencia registrada.')
    } catch (e) { setNotice(e instanceof Error ? e.message : 'No se pudo registrar la novedad.') }
  }
  const resolver = async (kind: 'vacacion' | 'asistencia', id: number | string, state: 'aprobado' | 'rechazado') => {
    if (!jefe) return
    try { await resolverSolicitudPersonal(kind, id, state, String(currentUser?.id || currentUser?.email || 'jefatura'), jefe); await auditar('resolver_solicitud_' + kind + '_' + state, undefined, id); await reloadInternalRrhh(); setNotice('Solicitud actualizada.') }
    catch (e) { setNotice(e instanceof Error ? e.message : 'No se pudo actualizar la solicitud.') }
  }

  if (!currentUser) return <div style={{ padding: 24, color: '#fff' }}>Inicia sesión para acceder a Recursos Humanos.</div>
  const tabs: { id: Tab; label: string }[] = [{ id: 'personal', label: 'Personal del despacho' }, { id: 'vacaciones', label: 'Vacaciones' }, { id: 'referencias', label: 'Documentos' }, { id: 'asistencia', label: 'Asistencia y novedades' }]
  return <div style={{ minHeight: '100%', padding: 24, background: '#0a0c10', color: '#fff' }}>
    <header style={{ marginBottom: 20 }}><h1 style={{ fontSize: 23, margin: 0 }}>Recursos Humanos del despacho</h1><p style={muted}>Gestión interna del equipo contable. Estos registros no pertenecen a empresas clientes.</p></header>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>{tabs.map(x => <button key={x.id} onClick={() => setTab(x.id)} style={{ ...button, background: tab === x.id ? '#087fe5' : '#20283a' }}>{x.label}</button>)}</div>
    {dataError && <div role="alert" style={{ ...panel, marginBottom: 16, color: '#fecaca' }}>{dataError === 'RRHH_INTERNAL_IDENTITY_REQUIRED' ? 'No se encontró tu expediente interno activo en SQLite. La jefatura debe abrir primero este módulo para migrar los datos y verificar el vínculo por correo.' : 'No se pudieron cargar los registros internos: ' + dataError}</div>}
    {notice && <div role="status" style={{ ...panel, marginBottom: 16, color: '#bfdbfe' }}>{notice}</div>}
    {!jefe && personal.length === 0 && !dataError && <div role="status" style={{ ...panel, marginBottom: 16, color: '#fed7aa' }}>La jefatura debe abrir primero este módulo para migrar los registros internos. Solo se mostrará tu propio expediente.</div>}
    {tab === 'personal' && <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 360px) minmax(0,1fr)', gap: 16 }}>
      {jefe && <section style={panel}><h3>{editId === null ? 'Registrar integrante' : 'Editar integrante'}</h3>
        <label style={muted}>Nombre<input style={field} value={nombre} onChange={e => setNombre(e.target.value)} /></label>
        <label style={muted}>Cargo<input style={field} value={rol} onChange={e => setRol(e.target.value)} /></label>
        <label style={muted}>Departamento<input style={field} value={departamento} onChange={e => setDepartamento(e.target.value)} /></label>
        <label style={muted}>Salario mensual<input style={field} value={salario} onChange={e => setSalario(e.target.value)} /></label>
        <label style={muted}>Correo<input style={field} type="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label style={muted}>Teléfono<input style={field} value={telefono} onChange={e => setTelefono(e.target.value)} /></label>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}><button style={button} onClick={() => void guardarEmpleado()} disabled={!nombre.trim()}>{editId === null ? 'Guardar' : 'Actualizar'}</button>{editId !== null && <button style={{ ...button, background: '#374151' }} onClick={resetEmpleado}>Cancelar</button>}</div>
      </section>}
      <section style={panel}><h3>Equipo interno ({propios.length})</h3>{propios.length === 0 && <p style={muted}>Todavía no hay integrantes registrados en el nuevo registro interno.</p>}
        {propios.map(p => <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, borderTop: '1px solid #30394d', padding: '12px 0' }}><div><strong>{p.nombre}</strong><div style={muted}>{p.rol} · {p.departamento} · {p.estado}</div><div style={muted}>{p.email || 'Sin correo'} · {p.salario || 'Salario no indicado'}</div></div>{jefe && <div style={{ display: 'flex', gap: 6 }}><button style={button} onClick={() => editar(p)}>Editar</button><button style={{ ...button, background: p.estado === 'Activo' ? '#92400e' : '#166534' }} onClick={() => p.id && void cambiarEstadoPersonalInterno(p.id, p.estado === 'Activo' ? 'Inactivo' : 'Activo', jefe).then(() => auditar('cambiar_estado_personal_interno', p.id, p.id)).then(() => reloadInternalRrhh()).then(() => setNotice('Estado actualizado.')).catch(e => setNotice(e.message))}>{p.estado === 'Activo' ? 'Desactivar' : 'Activar'}</button></div>}</div>)}
      </section>
    </div>}
    {tab !== 'personal' && <section style={panel}>
      <h3>{tabs.find(x => x.id === tab)?.label}</h3>
      <label style={muted}>Integrante<select style={field} value={empleadoId} onChange={e => setEmpleadoId(e.target.value)}><option value="">Seleccionar personal interno</option>{propios.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></label>
      {tab === 'vacaciones' && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'end', marginTop: 12 }}><label style={muted}>Fechas<input style={field} value={fechas} onChange={e => setFechas(e.target.value)} placeholder="Ej. 10 al 15 de enero" /></label><label style={muted}>Días<input style={field} type="number" min="1" max="365" value={dias} onChange={e => setDias(e.target.value)} /></label><button style={button} onClick={() => void guardarVacacion()}>Registrar solicitud</button></div>}
      {tab === 'referencias' && <><div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'end', marginTop: 12 }}><label style={muted}>Documento requerido<input style={field} value={doc} onChange={e => setDoc(e.target.value)} placeholder="Ej. Contrato, identificación" /></label><button style={button} onClick={() => void guardarReferencia()}>Añadir referencia</button></div>{jefe && <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid #30394d' }}><strong>Expediente privado del despacho</strong><p style={muted}>Archivos cifrados localmente, separados de empresas clientes. PDF, DOC, DOCX, JPG y PNG; máximo 50 MB.</p><input type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" disabled={!empleadoId || uploadingDoc} onChange={e => { const file = e.target.files?.[0]; void subirDocumentoInterno(file); e.currentTarget.value = '' }} /><div style={{ marginTop: 10 }}>{officeDocs.map(item => <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: 8, borderTop: '1px solid #30394d' }}><span>{item.fileName} · {Math.ceil(item.size / 1024)} KB</span><span><button style={button} onClick={() => void descargarDocumentoInterno(item.id)}>Descargar</button> <button style={{ ...button, background: '#991b1b' }} onClick={() => void eliminarDocumentoInterno(item.id)}>Eliminar</button></span></div>)}</div></div>}</>}
      {tab === 'asistencia' && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 10, marginTop: 12 }}>
        <label style={muted}>Tipo<select style={field} value={tipo} onChange={e => setTipo(e.target.value as typeof tipo)}>{['asistencia','ausencia','permiso','horas_extra','vacacion'].map(x => <option key={x} value={x}>{x.replace('_',' ')}</option>)}</select></label>
        <label style={muted}>Desde<input style={field} type="date" value={fechaInicio} onChange={e => setFechaInicio(e.target.value)} /></label>
        <label style={muted}>Hasta<input style={field} type="date" value={fechaFin} onChange={e => setFechaFin(e.target.value)} /></label>
        <label style={muted}>Horas<input style={field} type="number" min="0" max="24" value={horas} onChange={e => setHoras(e.target.value)} /></label>
        <label style={muted}>Motivo<input style={field} value={motivo} onChange={e => setMotivo(e.target.value)} /></label>
        <button style={button} onClick={() => void guardarAsistencia()}>Registrar novedad</button>
      </div>}
    </section>}
    {tab === 'vacaciones' && <section style={{ ...panel, marginTop: 16 }}><h3>Solicitudes ({vacacionesVisibles.length})</h3>{vacacionesVisibles.map(v => <div key={v.id} style={{ padding: 10, borderTop: '1px solid #30394d', display: 'flex', justifyContent: 'space-between', gap: 12 }}><div><strong>{personal.find(p => p.id === v.empleadoId)?.nombre || (jefe ? v.empleado : 'Mi solicitud')}</strong><div style={muted}>{v.fechas} · {v.dias} días · {v.estado}</div></div>{jefe && v.estado === 'pendiente' && <div><button style={button} onClick={() => v.id && void resolver('vacacion', v.id, 'aprobado')}>Aprobar</button> <button style={{ ...button, background: '#991b1b' }} onClick={() => v.id && void resolver('vacacion', v.id, 'rechazado')}>Rechazar</button></div>}</div>)}</section>}
    {tab === 'referencias' && <section style={{ ...panel, marginTop: 16 }}><h3>Documentos requeridos ({referenciasVisibles.length})</h3>{referenciasVisibles.map(x => <div key={x.id} style={{ padding: 10, borderTop: '1px solid #30394d' }}><strong>{personal.find(p => p.id === x.empleadoId)?.nombre || (jefe ? x.empleado : 'Mi documento')}</strong><div style={muted}>{x.doc} · {x.estado}</div></div>)}</section>}
    {tab === 'asistencia' && <section style={{ ...panel, marginTop: 16 }}><h3>Novedades ({asistencias.length})</h3>{asistenciasVisibles.map(x => <div key={x.id} style={{ padding: 10, borderTop: '1px solid #30394d', display: 'flex', justifyContent: 'space-between', gap: 12 }}><div><strong>{personal.find(p => p.id === x.empleadoId)?.nombre || 'Personal no disponible'}</strong><div style={muted}>{x.tipo} · {x.fechaInicio} — {x.fechaFin} · {x.estado}</div><div style={muted}>{x.motivo}</div></div>{jefe && x.estado === 'pendiente' && <div><button style={button} onClick={() => x.id && void resolver('asistencia', x.id, 'aprobado')}>Aprobar</button> <button style={{ ...button, background: '#991b1b' }} onClick={() => x.id && void resolver('asistencia', x.id, 'rechazado')}>Rechazar</button></div>}</div>)}</section>}
    <p style={{ ...muted, marginTop: 18 }}>Los expedientes antiguos vinculados a empresas clientes se conservan en sus tablas históricas y no se copian automáticamente al personal del despacho. La nómina contable por empresa e identidades laborales de clientes no se habilitan en este panel interno.</p>
  </div>
}
