import { useEffect, useMemo, useState } from 'react'
import InventarioReportes from './Inventario'
import ActivosEstudio from './ActivosEstudio'
import InventoryAdvanced from './InventoryAdvanced'
import { useLiveQuery } from 'dexie-react-hooks'
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, ArrowLeftRight, Boxes, Plus, RefreshCw, Warehouse } from 'lucide-react'
import { useEmpresas } from './context/EmpresasContext'
import { db } from './db/database'
import { actualizarBodega, actualizarProducto, crearBodega, crearProducto, desactivarBodega, desactivarProducto, listarExistencias, listarMovimientos, productosBajoMinimo, registrarMovimiento, registrarOperacionDocumento, type InventoryMovement, type InventoryProduct, type InventoryStock, type InventoryWarehouse } from './services/inventoryService'

export default function InventarioIntegral() {
  const { empresas, activeEmpresaId } = useEmpresas()
  const [empresaId, setEmpresaId] = useState<number>(Number(activeEmpresaId || empresas[0]?.id || 0))
  const [nombre, setNombre] = useState('')
  const [sku, setSku] = useState('')
  const [codigoBarras, setCodigoBarras] = useState('')
  const [productoEditando, setProductoEditando] = useState<string | null>(null)
  const [tipoDocumento, setTipoDocumento] = useState<'compra'|'venta'>('compra')
  const [documentoRef, setDocumentoRef] = useState('')
  const [fechaDocumento, setFechaDocumento] = useState(new Date().toISOString().slice(0,10))
  const [productoLinea, setProductoLinea] = useState('')
  const [cantidadLinea, setCantidadLinea] = useState('1')
  const [bodegaLinea, setBodegaLinea] = useState('')
  const [costoLinea, setCostoLinea] = useState('0')
  const [loteLinea, setLoteLinea] = useState('')
  const [caducidadLinea, setCaducidadLinea] = useState('')
  const [lineasDocumento, setLineasDocumento] = useState<Array<{productoId:string;cantidad:number;bodegaId:string;costoUnitario?:number;numeroLote?:string;fechaCaducidad?:string}>>([])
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
  const [vista, setVista] = useState<'productos'|'movimientos'|'bodegas'|'reportes'|'activos'|'documentos'|'avanzado'>('productos')
  const [bodegaNombre, setBodegaNombre] = useState('')
  const [bodegaEditando, setBodegaEditando] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (!empresaId && empresas[0]?.id) setEmpresaId(Number(activeEmpresaId || empresas[0].id)) }, [empresas, activeEmpresaId, empresaId])
  const productos = useLiveQuery<InventoryProduct[]>(() => empresaId ? db.inventarioProductos.where('empresaId').equals(empresaId).toArray() : Promise.resolve([] as InventoryProduct[]), [empresaId]) || []
  const bodegas = useLiveQuery<InventoryWarehouse[]>(() => empresaId ? db.inventarioBodegas.where('empresaId').equals(empresaId).toArray() : Promise.resolve([] as InventoryWarehouse[]), [empresaId]) || []
  const movimientos = useLiveQuery<InventoryMovement[]>(() => empresaId ? listarMovimientos(empresaId) : Promise.resolve([] as InventoryMovement[]), [empresaId]) || []
  const existencias = useLiveQuery<InventoryStock[]>(() => empresaId ? listarExistencias(empresaId) : Promise.resolve([] as InventoryStock[]), [empresaId]) || []
  const alertas = useLiveQuery<InventoryProduct[]>(() => empresaId ? productosBajoMinimo(empresaId) : Promise.resolve([] as InventoryProduct[]), [empresaId]) || []
  const activo = productos.filter(p => p.activo)
  const valorInventario = useMemo(() => activo.reduce((sum,p) => sum + p.stock * p.costoPromedio, 0), [activo])
  const ejecutar = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError(''); setMensaje('')
    try { const result = await fn(); setMensaje(typeof result === 'string' ? result : 'Operación guardada correctamente.'); }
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
  const agregarLineaDocumento = () => {
    if (!productoLinea || !bodegaLinea || !Number.isFinite(Number(cantidadLinea)) || Number(cantidadLinea) <= 0) { setError('Selecciona producto, bodega y una cantidad válida.'); return }
    setError('')
    if(tipoDocumento==='compra'&&!!loteLinea.trim()!==!!caducidadLinea){setError('Si registras lote, también debes indicar su caducidad.');return}
    setLineasDocumento(rows => [...rows, { productoId: productoLinea, cantidad: Number(cantidadLinea), bodegaId: bodegaLinea, costoUnitario: tipoDocumento === 'compra' ? Number(costoLinea) : undefined, numeroLote: tipoDocumento==='compra'?loteLinea.trim()||undefined:undefined, fechaCaducidad: tipoDocumento==='compra'?caducidadLinea||undefined:undefined }])
    setProductoLinea(''); setCantidadLinea('1'); setBodegaLinea(''); setCostoLinea('0'); setLoteLinea(''); setCaducidadLinea('')
  }
  const guardarDocumentoInventario = () => ejecutar(async () => {
    if (!documentoRef.trim()) throw new Error('Ingresa el número o referencia del documento.')
    if (!lineasDocumento.length) throw new Error('Agrega al menos una línea de producto.')
    const result = await registrarOperacionDocumento({ empresaId, documentoRef, idempotencyKey: empresaId + ':' + tipoDocumento + ':' + documentoRef.trim(), tipo: tipoDocumento, fecha: fechaDocumento, lineas: lineasDocumento })
    setLineasDocumento([]); setDocumentoRef('')
    return result.duplicate ? 'Este documento ya había sido procesado; no se duplicó el stock.' : 'Documento registrado y movimientos de inventario aplicados.'
  })
  const guardarBodega = () => ejecutar(async () => {
    if (bodegaEditando) await actualizarBodega(empresaId, bodegaEditando, { nombre: bodegaNombre })
    else await crearBodega({ empresaId, nombre: bodegaNombre })
    setBodegaNombre(''); setBodegaEditando(null)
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
    <nav style={{display:'flex',gap:8,flexWrap:'wrap'}}>{(['productos','movimientos','bodegas','documentos','reportes','activos','avanzado'] as const).map(v=><button key={v} onClick={()=>setVista(v)} style={{...tab,background:vista===v?'#075985':'#1f2937'}}>{v==='productos'?'Productos':v==='movimientos'?'Movimientos / Kardex':v==='bodegas'?'Bodegas':v==='documentos'?'Compras / ventas':v==='reportes'?'Reportes anteriores':v==='activos'?'Activos fijos':'Herramientas avanzadas'}</button>)}</nav>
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
      {tipo === 'entrada' && <Field label="Costo unitario de entrada (USD)"><input style={field} type="number" min="0" step="0.01" value={costoMovimiento} onChange={e=>setCostoMovimiento(e.target.value)}/></Field>}
      <Field label={tipo==='entrada'?'Bodega destino':tipo==='salida'?'Bodega origen':tipo==='ajuste'?'Bodega a ajustar':'Bodega origen'}><select style={field} value={bodega} onChange={e=>setBodega(e.target.value)}><option value="">Seleccionar bodega</option>{bodegas.filter(b=>b.activo).map(b=><option key={b.id} value={b.id}>{b.nombre}</option>)}</select></Field>
      {tipo==='transferencia' && <Field label="Bodega destino"><select style={field} value={bodegaDestino} onChange={e=>setBodegaDestino(e.target.value)}><option value="">Seleccionar destino</option>{bodegas.filter(b=>b.activo && b.id!==bodega).map(b=><option key={b.id} value={b.id}>{b.nombre}</option>)}</select></Field>}
      <Field label="Referencia"><input style={field} value={referencia} onChange={e=>setReferencia(e.target.value)}/></Field>
      <Field label="Observación"><input style={field} value={observacion} onChange={e=>setObservacion(e.target.value)}/></Field>
    </div><button disabled={busy || !empresaId} onClick={guardarMovimiento} style={primary}>{tipo==='entrada'?<ArrowDownToLine size={16}/>:tipo==='transferencia'?<ArrowLeftRight size={16}/>:<ArrowUpFromLine size={16}/>} Registrar movimiento</button>
    <h2 style={heading}>Kardex reciente</h2><div style={{overflowX:'auto'}}><table style={table}><thead><tr>{['Fecha','Tipo','Producto','Cantidad','Costo unitario','Costo total','Referencia'].map(x=><th style={cellHead} key={x}>{x}</th>)}</tr></thead><tbody>{movimientos.map(m=><tr key={m.id}><td style={cell}>{m.fechaDocumento || new Date(m.creadoEn).toLocaleString('es-EC')}</td><td style={cell}>{m.tipo}</td><td style={cell}>{productos.find(p=>p.id===m.productoId)?.nombre || m.productoId}</td><td style={cell}>{m.cantidad}</td><td style={cell}>{m.costoUnitario.toFixed(2)}</td><td style={cell}>{m.costoTotal.toFixed(2)}</td><td style={cell}>{m.referencia || '—'}</td></tr>)}{!movimientos.length&&<tr><td style={cell} colSpan={7}>No hay movimientos todavía.</td></tr>}</tbody></table></div></section>}
    {vista==='documentos' && <section style={panel}>
      <h2 style={heading}>Aplicar movimiento desde documento de compra o venta</h2>
      <p style={{fontSize:12,opacity:.7}}>Registra únicamente las existencias con líneas de producto confirmadas. Esta operación no crea la factura ni el asiento contable. Usa RUC del tercero + número de comprobante como referencia única; cada documento se procesa una sola vez.</p>
      <div style={formGrid}>
        <Field label="Operación"><select style={field} value={tipoDocumento} onChange={e=>{setTipoDocumento(e.target.value as 'compra'|'venta');setLineasDocumento([])}}><option value="compra">Compra / recepción</option><option value="venta">Venta / despacho</option></select></Field>
        <Field label="Número de documento"><input style={field} value={documentoRef} onChange={e=>setDocumentoRef(e.target.value)} placeholder="RUC-TERCERO-001-001-000000123"/></Field>
        <Field label="Fecha"><input style={field} type="date" value={fechaDocumento} onChange={e=>setFechaDocumento(e.target.value)}/></Field>
        <Field label="Producto"><select style={field} value={productoLinea} onChange={e=>setProductoLinea(e.target.value)}><option value="">Seleccionar producto</option>{activo.map(p=><option key={p.id} value={p.id}>{p.sku} — {p.nombre}</option>)}</select></Field>
        <Field label="Cantidad"><input style={field} type="number" min="0.01" step="0.01" value={cantidadLinea} onChange={e=>setCantidadLinea(e.target.value)}/></Field>
        <Field label="Bodega"><select style={field} value={bodegaLinea} onChange={e=>setBodegaLinea(e.target.value)}><option value="">Seleccionar bodega</option>{bodegas.filter(b=>b.activo).map(b=><option key={b.id} value={b.id}>{b.nombre}</option>)}</select></Field>
        {tipoDocumento==='compra' && <Field label="Costo unitario (USD)"><input style={field} type="number" min="0" step="0.01" value={costoLinea} onChange={e=>setCostoLinea(e.target.value)}/></Field>}
        {tipoDocumento==='compra' && <Field label="Número de lote (si aplica)"><input style={field} value={loteLinea} onChange={e=>setLoteLinea(e.target.value)}/></Field>}
        {tipoDocumento==='compra' && <Field label="Caducidad (si aplica)"><input style={field} type="date" value={caducidadLinea} onChange={e=>setCaducidadLinea(e.target.value)}/></Field>}
      </div>
      <button onClick={agregarLineaDocumento} style={primary}><Plus size={16}/> Agregar línea</button>
      <div style={{marginTop:14,overflowX:'auto'}}><table style={table}><thead><tr>{['Producto','Bodega','Cantidad','Costo unitario','Lote / caducidad','Acción'].map(x=><th key={x} style={cellHead}>{x}</th>)}</tr></thead><tbody>{lineasDocumento.map((line,index)=><tr key={index}><td style={cell}>{productos.find(p=>p.id===line.productoId)?.nombre||line.productoId}</td><td style={cell}>{bodegas.find(b=>b.id===line.bodegaId)?.nombre||line.bodegaId}</td><td style={cell}>{line.cantidad}</td><td style={cell}>{tipoDocumento==='compra'?Number(line.costoUnitario||0).toFixed(2):'Costo promedio'}</td><td style={cell}>{line.numeroLote?line.numeroLote+' · '+line.fechaCaducidad:'—'}</td><td style={cell}><button style={tab} onClick={()=>setLineasDocumento(rows=>rows.filter((_,i)=>i!==index))}>Quitar</button></td></tr>)}{!lineasDocumento.length&&<tr><td style={cell} colSpan={6}>Agrega los productos del documento antes de procesarlo.</td></tr>}</tbody></table></div>
      <button disabled={busy||!empresaId||!documentoRef.trim()||!lineasDocumento.length} onClick={guardarDocumentoInventario} style={{...primary,marginTop:14}}>{tipoDocumento==='compra'?'Confirmar recepción de compra':'Confirmar salida por venta'}</button>
    </section>}
    {vista==='avanzado' && <InventoryAdvanced empresaId={empresaId} />}
    {vista==='reportes' && <section style={panel}><h2 style={heading}>Reportes de inventario anteriores</h2><InventarioReportes /></section>}
    {vista==='activos' && <section style={panel}><h2 style={heading}>Activos fijos</h2><ActivosEstudio empresaId={empresaId} /></section>}
    {vista==='bodegas' && <section style={panel}><h2 style={heading}>Administrar bodegas</h2><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><input aria-label="Nombre de bodega" style={field} value={bodegaNombre} onChange={e=>setBodegaNombre(e.target.value)} placeholder="Nombre de bodega"/><button disabled={busy || !empresaId || !bodegaNombre.trim()} onClick={guardarBodega} style={primary}><Plus size={16}/> {bodegaEditando?'Guardar bodega':'Crear bodega'}</button>{bodegaEditando&&<button style={tab} onClick={()=>{setBodegaEditando(null);setBodegaNombre('')}}>Cancelar</button>}</div><ul>{bodegas.map(b=><li key={b.id} style={{padding:8,display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}><span style={{flex:1}}>{b.nombre} · {b.activo?'Activa':'Inactiva'}</span><button style={tab} disabled={!b.activo} onClick={()=>{setBodegaEditando(b.id);setBodegaNombre(b.nombre)}}>Editar</button><button style={tab} disabled={busy||!b.activo} onClick={()=>void ejecutar(()=>desactivarBodega(empresaId,b.id))}>Archivar</button></li>)}</ul><h2 style={heading}>Existencias por bodega</h2><div style={{overflowX:'auto'}}><table style={table}><thead><tr>{['Producto','Bodega','Existencia','Unidad'].map(x=><th style={cellHead} key={x}>{x}</th>)}</tr></thead><tbody>{existencias.map(x=><tr key={x.id}><td style={cell}>{productos.find(p=>p.id===x.productoId)?.nombre || x.productoId}</td><td style={cell}>{bodegas.find(b=>b.id===x.bodegaId)?.nombre || x.bodegaId}</td><td style={cell}>{x.cantidad}</td><td style={cell}>{productos.find(p=>p.id===x.productoId)?.unidad || '—'}</td></tr>)}{!existencias.length&&<tr><td style={cell} colSpan={4}>No hay existencias registradas.</td></tr>}</tbody></table></div></section>}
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
