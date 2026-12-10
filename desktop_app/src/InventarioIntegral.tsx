import { useEffect, useMemo, useState } from 'react'
import InventarioReportes from './Inventario'
import ActivosEstudio from './ActivosEstudio'
import { useLiveQuery } from 'dexie-react-hooks'
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, ArrowLeftRight, Boxes, Plus, RefreshCw, Warehouse } from 'lucide-react'
import { useEmpresas } from './context/EmpresasContext'
import { db } from './db/database'
import { crearBodega, crearProducto, listarExistencias, listarMovimientos, productosBajoMinimo, registrarMovimiento } from './services/inventoryService'

export default function InventarioIntegral() {
  const { empresas, activeEmpresaId } = useEmpresas()
  const [empresaId, setEmpresaId] = useState<number>(Number(activeEmpresaId || empresas[0]?.id || 0))
  const [nombre, setNombre] = useState('')
  const [sku, setSku] = useState('')
  const [codigoBarras, setCodigoBarras] = useState('')
  const [productoEditando, setProductoEditando] = useState<string | null>(null)
  const [categoria, setCategoria] = useState('')
  const [unidad, setUnidad] = useState('unidad')
  const [costo, setCosto] = useState('0')
  const [precio, setPrecio] = useState('0')
  const [minimo, setMinimo] = useState('0')
  const [bodega, setBodega] = useState('')
  const [tipo, setTipo] = useState<'entrada'|'salida'|'ajuste'|'transferencia'>('entrada')
  const [bodegaDestino, setBodegaDestino] = useState('')
  const [productoId, setProductoId] = useState('')
  const [cantidad, setCantidad] = useState('1')
  const [costoMovimiento, setCostoMovimiento] = useState('0')
  const [referencia, setReferencia] = useState('')
  const [observacion, setObservacion] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [error, setError] = useState('')
  const [vista, setVista] = useState<'productos'|'movimientos'|'bodegas'|'reportes'|'activos'>('productos')
  const [bodegaNombre, setBodegaNombre] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (!empresaId && empresas[0]?.id) setEmpresaId(Number(activeEmpresaId || empresas[0].id)) }, [empresas, activeEmpresaId, empresaId])
  const productos = useLiveQuery(() => empresaId ? db.inventarioProductos.where('empresaId').equals(empresaId).toArray() : Promise.resolve([]), [empresaId]) || []
  const bodegas = useLiveQuery(() => empresaId ? db.inventarioBodegas.where('empresaId').equals(empresaId).toArray() : Promise.resolve([]), [empresaId]) || []
  const movimientos = useLiveQuery(() => empresaId ? listarMovimientos(empresaId) : Promise.resolve([]), [empresaId]) || []
  const existencias = useLiveQuery(() => empresaId ? listarExistencias(empresaId) : Promise.resolve([]), [empresaId]) || []
  const alertas = useLiveQuery(() => empresaId ? productosBajoMinimo(empresaId) : Promise.resolve([]), [empresaId]) || []
  const activo = productos.filter(p => p.activo)
  const valorInventario = useMemo(() => activo.reduce((sum,p) => sum + p.stock * p.costoPromedio, 0), [activo])
  const ejecutar = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError(''); setMensaje('')
    try { await fn(); setMensaje('Operación guardada correctamente.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo completar la operación.'); }
    finally { setBusy(false); }
  }
  const guardarProducto = () => ejecutar(async () => {
    if (productoEditando) await actualizarProducto(empresaId, productoEditando, { sku, codigoBarras, nombre, categoria, unidad, precioVenta: Number(precio), stockMinimo: Number(minimo) })
    else await crearProducto({ empresaId, sku, codigoBarras, nombre, categoria, unidad, costoPromedio: Number(costo), precioVenta: Number(precio), stockMinimo: Number(minimo) })
    setProductoEditando(null); setNombre(''); setSku(''); setCodigoBarras(''); setCategoria(''); setCosto('0'); setPrecio('0'); setMinimo('0')
  })
  const guardarMovimiento = () => ejecutar(async () => {
    if (!productoId) throw new Error('Selecciona un producto.')
    await registrarMovimiento({ empresaId, productoId, tipo, cantidad: Number(cantidad), costoUnitario: Number(costoMovimiento), bodegaDestinoId: tipo === 'entrada' || tipo === 'ajuste' ? (bodega || undefined) : tipo === 'transferencia' ? (bodegaDestino || undefined) : undefined, bodegaOrigenId: tipo === 'salida' || tipo === 'transferencia' ? (bodega || undefined) : undefined, referencia, observacion })
    setReferencia(''); setObservacion('')
  })
  const guardarBodega = () => ejecutar(async () => {
    await crearBodega({ empresaId, nombre: bodegaNombre })
    setBodegaNombre('')
  })
  if (!empresas.length) return <div style={{padding:24,color:'white'}}>Primero registra una empresa para administrar su inventario.</div>
  return <div style={{padding:24,color:'var(--text-primary,#fff)',display:'flex',flexDirection:'column',gap:18,overflowY:'auto',height:'100%'}}>
    <header style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}>
      <div><h1 style={{fontSize:24,fontWeight:800,margin:0}}>Inventario operativo</h1><p style={{opacity:.65,margin:'6px 0 0'}}>Productos, existencias, bodegas y kardex por empresa</p></div>
      <select value={empresaId} onChange={e=>setEmpresaId(Number(e.target.value))} style={field}><option value={0}>Seleccionar empresa</option>{empresas.map(e=><option key={e.id} value={e.id}>{e.nombre}</option>)}</select>
    </header>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(170px,1fr))',gap:12}}>
      <Metric icon={<Boxes/>} label="Productos activos" value={String(activo.length)}/>
      <Metric icon={<Warehouse/>} label="Bodegas" value={String(bodegas.filter(b=>b.activo).length)}/>
      <Metric icon={<AlertTriangle/>} label="Stock bajo / agotado" value={String(alertas.length)}/>
      <Metric icon={<RefreshCw/>} label="Valor al costo promedio" value={valorInventario.toLocaleString('es-EC',{style:'currency',currency:'USD'})}/>
    </div>
    {alertas.length>0 && <div style={{padding:12,border:'1px solid #d97706',borderRadius:10,color:'#fbbf24'}}>Hay {alertas.length} productos en su mínimo o por debajo. Revisa las existencias antes de reponer.</div>}
    <nav style={{display:'flex',gap:8,flexWrap:'wrap'}}>{(['productos','movimientos','bodegas','reportes','activos'] as const).map(v=><button key={v} onClick={()=>setVista(v)} style={{...tab,background:vista===v?'#075985':'#1f2937'}}>{v==='productos'?'Productos':v==='movimientos'?'Movimientos / Kardex':v==='bodegas'?'Bodegas':v==='reportes'?'Reportes anteriores':'Activos fijos'}</button>)}</nav>
    {error && <p role="alert" style={{color:'#f87171'}}>{error}</p>}{mensaje && <p role="status" style={{color:'#4ade80'}}>{mensaje}</p>}
    {vista==='productos' && <section style={panel}>
      <h2 style={heading}>Registrar producto</h2><div style={formGrid}>
        <Field label="Nombre"><input style={field} value={nombre} onChange={e=>setNombre(e.target.value)} /></Field>
        <Field label="SKU"><input style={field} value={sku} onChange={e=>setSku(e.target.value)} /></Field>
        <Field label="Código de barras"><input style={field} value={codigoBarras} onChange={e=>setCodigoBarras(e.target.value)} /></Field>
        <Field label="Categoría"><input style={field} value={categoria} onChange={e=>setCategoria(e.target.value)} /></Field>
        <Field label="Unidad"><input style={field} value={unidad} onChange={e=>setUnidad(e.target.value)} /></Field>
        <Field label="Costo inicial"><input style={field} type="number" min="0" step="0.01" value={costo} onChange={e=>setCosto(e.target.value)} /></Field>
        <Field label="Precio de venta"><input style={field} type="number" min="0" step="0.01" value={precio} onChange={e=>setPrecio(e.target.value)} /></Field>
        <Field label="Stock mínimo"><input style={field} type="number" min="0" step="0.01" value={minimo} onChange={e=>setMinimo(e.target.value)} /></Field>
      </div><button disabled={busy || !empresaId} onClick={guardarProducto} style={primary}><Plus size={16}/> {productoEditando ? 'Guardar cambios' : 'Guardar producto'}</button>{productoEditando && <button onClick={()=>{setProductoEditando(null);setNombre('');setSku('');setCodigoBarras('');setCategoria('');setUnidad('unidad');setPrecio('0');setMinimo('0')}} style={tab}>Cancelar edición</button>}
      <h2 style={heading}>Catálogo</h2><div style={{overflowX:'auto'}}><table style={table}><thead><tr>{['SKU','Producto','Categoría','Stock','Mínimo','Costo promedio','Precio venta','Estado','Acciones'].map(x=><th style={cellHead} key={x}>{x}</th>)}</tr></thead><tbody>{activo.map(p=><tr key={p.id}><td style={cell}>{p.sku}</td><td style={cell}>{p.nombre}</td><td style={cell}>{p.categoria}</td><td style={cell}>{p.stock} {p.unidad}</td><td style={cell}>{p.stockMinimo}</td><td style={cell}>{p.costoPromedio.toFixed(2)}</td><td style={cell}>{p.precioVenta.toFixed(2)}</td><td style={cell}>{p.stock<=p.stockMinimo?'Reponer':'Disponible'}</td><td style={cell}><button style={tab} onClick={()=>{setProductoEditando(p.id);setNombre(p.nombre);setSku(p.sku);setCodigoBarras(p.codigoBarras||'');setCategoria(p.categoria);setUnidad(p.unidad);setCosto(String(p.costoPromedio));setPrecio(String(p.precioVenta));setMinimo(String(p.stockMinimo))}}>Editar</button> <button style={tab} disabled={busy || p.stock!==0} onClick={()=>void ejecutar(()=>desactivarProducto(empresaId,p.id))}>Archivar</button></td></tr>)}{!activo.length&&<tr><td style={cell} colSpan={9}>Todavía no hay productos registrados.</td></tr>}</tbody></table></div>
    </section>}
    {vista==='movimientos' && <section style={panel}><h2 style={heading}>Registrar movimiento</h2><div style={formGrid}>
      <Field label="Tipo"><select style={field} value={tipo} onChange={e=>setTipo(e.target.value as typeof tipo)}><option value="entrada">Entrada</option><option value="salida">Salida</option><option value="ajuste">Ajuste de existencia</option><option value="transferencia">Transferencia entre bodegas</option></select></Field>
      <Field label="Producto"><select style={field} value={productoId} onChange={e=>setProductoId(e.target.value)}><option value="">Seleccionar</option>{activo.map(p=><option key={p.id} value={p.id}>{p.sku} — {p.nombre} (stock: {p.stock})</option>)}</select></Field>
      <Field label={tipo==='ajuste'?'Nueva existencia':'Cantidad'}><input style={field} type="number" min="0.01" step="0.01" value={cantidad} onChange={e=>setCantidad(e.target.value)}/></Field>
      <Field label="Costo unitario (USD)"><input style={field} type="number" min="0" step="0.01" value={costoMovimiento} onChange={e=>setCostoMovimiento(e.target.value)}/></Field>
      <Field label={tipo==='entrada'?'Bodega destino':tipo==='salida'?'Bodega origen':tipo==='ajuste'?'Bodega a ajustar':'Bodega origen'}><select style={field} value={bodega} onChange={e=>setBodega(e.target.value)}><option value="">Seleccionar bodega</option>{bodegas.filter(b=>b.activo).map(b=><option key={b.id} value={b.id}>{b.nombre}</option>)}</select></Field>
      {tipo==='transferencia' && <Field label="Bodega destino"><select style={field} value={bodegaDestino} onChange={e=>setBodegaDestino(e.target.value)}><option value="">Seleccionar destino</option>{bodegas.filter(b=>b.activo && b.id!==bodega).map(b=><option key={b.id} value={b.id}>{b.nombre}</option>)}</select></Field>}
      <Field label="Referencia"><input style={field} value={referencia} onChange={e=>setReferencia(e.target.value)}/></Field>
      <Field label="Observación"><input style={field} value={observacion} onChange={e=>setObservacion(e.target.value)}/></Field>
    </div><button disabled={busy || !empresaId} onClick={guardarMovimiento} style={primary}>{tipo==='entrada'?<ArrowDownToLine size={16}/>:tipo==='transferencia'?<ArrowLeftRight size={16}/>:<ArrowUpFromLine size={16}/>} Registrar movimiento</button>
    <h2 style={heading}>Kardex reciente</h2><div style={{overflowX:'auto'}}><table style={table}><thead><tr>{['Fecha','Tipo','Producto','Cantidad','Costo unitario','Costo total','Referencia'].map(x=><th style={cellHead} key={x}>{x}</th>)}</tr></thead><tbody>{movimientos.map(m=><tr key={m.id}><td style={cell}>{new Date(m.creadoEn).toLocaleString('es-EC')}</td><td style={cell}>{m.tipo}</td><td style={cell}>{productos.find(p=>p.id===m.productoId)?.nombre || m.productoId}</td><td style={cell}>{m.cantidad}</td><td style={cell}>{m.costoUnitario.toFixed(2)}</td><td style={cell}>{m.costoTotal.toFixed(2)}</td><td style={cell}>{m.referencia || '—'}</td></tr>)}{!movimientos.length&&<tr><td style={cell} colSpan={7}>No hay movimientos todavía.</td></tr>}</tbody></table></div></section>}
    {vista==='reportes' && <section style={panel}><h2 style={heading}>Reportes de inventario anteriores</h2><InventarioReportes /></section>}
    {vista==='activos' && <section style={panel}><h2 style={heading}>Activos fijos</h2><ActivosEstudio /></section>}
    {vista==='bodegas' && <section style={panel}><h2 style={heading}>Administrar bodegas</h2><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><input aria-label="Nombre de bodega" style={field} value={bodegaNombre} onChange={e=>setBodegaNombre(e.target.value)} placeholder="Nombre de bodega"/><button disabled={busy || !empresaId} onClick={guardarBodega} style={primary}><Plus size={16}/> Crear bodega</button></div><ul>{bodegas.map(b=><li key={b.id} style={{padding:8}}>{b.nombre} · {b.activo?'Activa':'Inactiva'}</li>)}</ul><h2 style={heading}>Existencias por bodega</h2><div style={{overflowX:'auto'}}><table style={table}><thead><tr>{['Producto','Bodega','Existencia','Unidad'].map(x=><th style={cellHead} key={x}>{x}</th>)}</tr></thead><tbody>{existencias.map(x=><tr key={x.id}><td style={cell}>{productos.find(p=>p.id===x.productoId)?.nombre || x.productoId}</td><td style={cell}>{bodegas.find(b=>b.id===x.bodegaId)?.nombre || x.bodegaId}</td><td style={cell}>{x.cantidad}</td><td style={cell}>{productos.find(p=>p.id===x.productoId)?.unidad || '—'}</td></tr>)}{!existencias.length&&<tr><td style={cell} colSpan={4}>No hay existencias registradas.</td></tr>}</tbody></table></div></section>}
  </div>
}
function Metric({icon,label,value}:{icon:React.ReactNode;label:string;value:string}) { return <div style={{...panel,display:'flex',alignItems:'center',gap:12}}>{icon}<div><div style={{fontSize:12,opacity:.65}}>{label}</div><strong>{value}</strong></div></div> }
function Field({label,children}:{label:string;children:React.ReactNode}) { return <label style={{display:'flex',flexDirection:'column',gap:5,fontSize:12,opacity:.9}}>{label}{children}</label> }
const field: React.CSSProperties = {background:'#111827',color:'#fff',border:'1px solid #374151',borderRadius:7,padding:'9px 11px',minWidth:140}
const panel: React.CSSProperties = {background:'rgba(17,24,39,.8)',border:'1px solid #374151',borderRadius:12,padding:16}
const heading: React.CSSProperties = {fontSize:16,fontWeight:700,margin:'8px 0 14px'}
const formGrid: React.CSSProperties = {display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(170px,1fr))',gap:12,marginBottom:14}
const primary: React.CSSProperties = {display:'inline-flex',alignItems:'center',gap:8,background:'#0284c7',color:'#fff',border:0,borderRadius:8,padding:'10px 14px',fontWeight:700,cursor:'pointer'}
const tab: React.CSSProperties = {border:0,color:'#fff',borderRadius:8,padding:'9px 14px',cursor:'pointer'}
const table: React.CSSProperties = {width:'100%',borderCollapse:'collapse',textAlign:'left' as const}
const cellHead: React.CSSProperties = {padding:10,borderBottom:'1px solid #4b5563',fontSize:12,whiteSpace:'nowrap' as const}
const cell: React.CSSProperties = {padding:10,borderBottom:'1px solid #374151',fontSize:12,whiteSpace:'nowrap' as const}
