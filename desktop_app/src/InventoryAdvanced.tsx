import { useMemo, useState, type CSSProperties } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db/database'
import { buscarProductoPorCodigo, despacharLotesFefo, guardarConfiguracionContableInventario, importarProductosCsv, listarLotes, parseInventoryCsv, recibirLote, type InventoryImportRow } from './services/inventoryAdvanced'
const input:CSSProperties={background:'#0f172a',border:'1px solid #334155',borderRadius:7,padding:9,color:'#f8fafc',width:'100%',boxSizing:'border-box'}
const button:React.CSSProperties={background:'#075985',border:0,borderRadius:7,padding:'9px 12px',color:'#fff',fontWeight:700,cursor:'pointer'}
const label:React.CSSProperties={display:'grid',gap:5,fontSize:12,color:'#cbd5e1'}
export default function InventoryAdvanced({empresaId}:{empresaId:number}) {
 const products=useLiveQuery(()=>db.inventarioProductos.where('empresaId').equals(empresaId).toArray(),[empresaId])||[]
 const warehouses=useLiveQuery(()=>db.inventarioBodegas.where('empresaId').equals(empresaId).toArray(),[empresaId])||[]
 const accounts=useLiveQuery(()=>db.cuentasContables.toArray())||[]
 const lots=useLiveQuery(()=>listarLotes(empresaId),[empresaId])||[]
 const config=useLiveQuery(()=>db.inventarioConfigContable.get('inv-account-'+empresaId),[empresaId])
 const [csvRows,setCsvRows]=useState<InventoryImportRow[]>([])
 const [message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const [barcode,setBarcode]=useState(''),[barcodeResult,setBarcodeResult]=useState('')
 const [productoId,setProductoId]=useState(''),[bodegaId,setBodegaId]=useState('')
 const [lote,setLote]=useState(''),[caducidad,setCaducidad]=useState(''),[cantidad,setCantidad]=useState('1'),[costo,setCosto]=useState('0')
 const [cuentaInventario,setCuentaInventario]=useState(''),[cuentaCosto,setCuentaCosto]=useState(''),[cuentaCompras,setCuentaCompras]=useState('')
 const [dispatchQty,setDispatchQty]=useState('1'),[dispatchRef,setDispatchRef]=useState('')
 const companyAccounts=useMemo(()=>accounts.filter(a=>String(a.empresaId)===String(empresaId)),[accounts,empresaId])
 const run=async(fn:()=>Promise<unknown>)=>{setBusy(true);setError('');setMessage('');try{const result=await fn();setMessage(typeof result==='string'?result:'Operación completada correctamente.');return result}catch(e){setError(e instanceof Error?e.message:String(e));return null}finally{setBusy(false)}}
 const loadCsv=async(file?:File)=>{if(!file)return;try{const rows=parseInventoryCsv(await file.text());setCsvRows(rows);setError('');setMessage('Previsualización lista. No se ha guardado ningún producto.')}catch(e){setError(e instanceof Error?e.message:String(e))}}
 const importCsv=()=>void run(async()=>{const count=await importarProductosCsv(empresaId,csvRows);setCsvRows([]);return count+' productos importados.'})
 const lookup=()=>void run(async()=>{const p=await buscarProductoPorCodigo(empresaId,barcode);setBarcodeResult(p?p.nombre+' · SKU '+p.sku+' · Stock '+p.stock:'No se encontró un producto con ese código en esta empresa.');return p?'Producto localizado.':'Búsqueda completada.'})
 const receive=()=>void run(async()=>{await recibirLote({empresaId,productoId,bodegaId,numeroLote:lote,fechaCaducidad:caducidad,cantidad:Number(cantidad),costoUnitario:Number(costo)});setLote('');return 'Lote recibido y existencias actualizadas.'})
 const dispatch=()=>void run(async()=>{await despacharLotesFefo({empresaId,productoId,bodegaId,cantidad:Number(dispatchQty),referencia:dispatchRef});setDispatchRef('');return 'Salida registrada consumiendo primero los lotes con caducidad más próxima.'})
 const saveConfig=()=>void run(async()=>{await guardarConfiguracionContableInventario({empresaId,cuentaInventarioId:cuentaInventario,cuentaCostoVentasId:cuentaCosto,cuentaComprasId:cuentaCompras});return 'Configuración guardada. No se han generado asientos automáticamente.'})
 return <section style={{display:'grid',gap:16,marginTop:16}}>
  <header><h2 style={{color:'#f8fafc',fontSize:18,margin:'0 0 5px'}}>Herramientas avanzadas de inventario</h2><p style={{color:'#94a3b8',fontSize:12,margin:0}}>Importación controlada, códigos de barras, lotes y configuración contable de esta empresa.</p></header>
  {error&&<div role="alert" style={{background:'#451a1a',color:'#fecaca',padding:10,borderRadius:8}}>{error}</div>}
  {message&&<div role="status" style={{background:'#052e2b',color:'#a7f3d0',padding:10,borderRadius:8}}>{message}</div>}
  <section style={{background:'#111827',border:'1px solid #334155',borderRadius:10,padding:14,display:'grid',gap:10}}>
   <h3 style={{margin:0,color:'#e2e8f0'}}>Importar catálogo CSV</h3><p style={{margin:0,color:'#94a3b8',fontSize:12}}>Columnas: SKU, nombre, categoría y unidad; opcionales: código de barras, costo promedio, precio venta y stock mínimo. No crea existencias iniciales.</p>
   <input aria-label="Archivo CSV de productos" type="file" accept=".csv,text/csv" style={input} onChange={e=>void loadCsv(e.target.files?.[0])}/>
   {csvRows.length>0&&<><p style={{color:'#fbbf24',fontSize:12,margin:0}}>{csvRows.length} filas válidas. Previsualización; aún no se han guardado.</p><div style={{overflowX:'auto',maxHeight:220}}><table style={{width:'100%',fontSize:12,color:'#e2e8f0'}}><thead><tr>{['SKU','Producto','Unidad','Código','Costo','Venta'].map(x=><th key={x} style={{textAlign:'left',padding:6}}>{x}</th>)}</tr></thead><tbody>{csvRows.slice(0,30).map((r,i)=><tr key={i}>{[r.sku,r.nombre,r.unidad,r.codigoBarras||'—',r.costoPromedio,r.precioVenta].map((v,j)=><td key={j} style={{padding:6,borderTop:'1px solid #334155'}}>{v}</td>)}</tr>)}</tbody></table></div><button disabled={busy} style={button} onClick={importCsv}>Confirmar importación ({csvRows.length})</button></>}
  </section>
  <section style={{background:'#111827',border:'1px solid #334155',borderRadius:10,padding:14,display:'grid',gap:10}}>
   <h3 style={{margin:0,color:'#e2e8f0'}}>Buscar / escanear código de barras</h3><p style={{margin:0,color:'#94a3b8',fontSize:12}}>Compatible con lectores USB/Bluetooth que escriben el código y terminan con Enter. También admite entrada manual; no requiere cámara.</p>
   <div style={{display:'flex',gap:8}}><input aria-label="Código escaneado" style={input} value={barcode} onChange={e=>setBarcode(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')lookup()}} placeholder="Escanea o escribe el código"/><button style={button} disabled={busy||!barcode.trim()} onClick={lookup}>Buscar</button></div>{barcodeResult&&<p style={{color:'#bae6fd',fontSize:13,margin:0}}>{barcodeResult}</p>}
  </section>
  <section style={{background:'#111827',border:'1px solid #334155',borderRadius:10,padding:14,display:'grid',gap:10}}>
   <h3 style={{margin:0,color:'#e2e8f0'}}>Lotes y caducidad (FEFO)</h3><p style={{margin:0,color:'#94a3b8',fontSize:12}}>La recepción con lote actualiza stock. El despacho consume primero los lotes con caducidad más próxima y bloquea cantidades que excedan lo disponible por lote.</p>
   <label style={label}>Producto<select style={input} value={productoId} onChange={e=>setProductoId(e.target.value)}><option value="">Seleccionar</option>{products.filter(p=>p.activo).map(p=><option key={p.id} value={p.id}>{p.sku} · {p.nombre}</option>)}</select></label>
   <label style={label}>Bodega<select style={input} value={bodegaId} onChange={e=>setBodegaId(e.target.value)}><option value="">Seleccionar</option>{warehouses.filter(w=>w.activo).map(w=><option key={w.id} value={w.id}>{w.nombre}</option>)}</select></label>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:8}}>
    <label style={label}>Número de lote<input style={input} value={lote} onChange={e=>setLote(e.target.value)}/></label><label style={label}>Caducidad<input style={input} type="date" value={caducidad} onChange={e=>setCaducidad(e.target.value)}/></label><label style={label}>Cantidad<input style={input} type="number" min="0.0001" step="0.0001" value={cantidad} onChange={e=>setCantidad(e.target.value)}/></label><label style={label}>Costo unitario<input style={input} type="number" min="0" step="0.01" value={costo} onChange={e=>setCosto(e.target.value)}/></label>
   </div>
   <button style={button} disabled={busy||!productoId||!bodegaId||!lote.trim()||!caducidad} onClick={receive}>Registrar recepción con lote</button>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(140px,1fr))',gap:8}}><label style={label}>Cantidad a despachar<input style={input} type="number" min="0.0001" step="0.0001" value={dispatchQty} onChange={e=>setDispatchQty(e.target.value)}/></label><label style={label}>Referencia<input style={input} value={dispatchRef} onChange={e=>setDispatchRef(e.target.value)} placeholder="Factura / salida"/></label></div>
   <button style={button} disabled={busy||!productoId||!bodegaId} onClick={dispatch}>Despachar por FEFO</button>
   <div style={{overflowX:'auto'}}><table style={{width:'100%',fontSize:12,color:'#e2e8f0'}}><thead><tr>{['Lote','Caducidad','Disponible','Producto'].map(x=><th key={x} style={{textAlign:'left',padding:6}}>{x}</th>)}</tr></thead><tbody>{lots.map(l=><tr key={l.id}><td style={{padding:6}}>{l.numeroLote}</td><td style={{padding:6}}>{l.fechaCaducidad}</td><td style={{padding:6}}>{l.cantidadDisponible}</td><td style={{padding:6}}>{products.find(p=>p.id===l.productoId)?.nombre||l.productoId}</td></tr>)}{!lots.length&&<tr><td colSpan={4} style={{padding:8,color:'#94a3b8'}}>Sin lotes registrados.</td></tr>}</tbody></table></div>
  </section>
  <section style={{background:'#111827',border:'1px solid #334155',borderRadius:10,padding:14,display:'grid',gap:10}}>
   <h3 style={{margin:0,color:'#e2e8f0'}}>Cuentas contables por empresa</h3><p style={{margin:0,color:'#94a3b8',fontSize:12}}>Se seleccionan cuentas existentes. Las propuestas de asientos serán borradores, nunca asientos asentados automáticos. La contrapartida de compras requiere validación del contador.</p>
   {([['Inventario (activo)',cuentaInventario,setCuentaInventario,'activo'],['Costo de ventas (costo)',cuentaCosto,setCuentaCosto,'costo'],['Contrapartida compras',cuentaCompras,setCuentaCompras,'']] as const).map(([title,value,setter,type])=><label key={title} style={label}>{title}<select style={input} value={value} onChange={e=>setter(e.target.value)}><option value="">Seleccionar cuenta</option>{companyAccounts.filter(a=>!type||a.tipo===type).map(a=><option key={a.id} value={a.id}>{a.codigo} · {a.nombre}</option>)}</select></label>)}
   <button style={button} disabled={busy||!cuentaInventario||!cuentaCosto||!cuentaCompras} onClick={saveConfig}>Guardar configuración</button><p style={{fontSize:12,color:config?.activa?'#86efac':'#fbbf24',margin:0}}>{config?.activa?'Configuración activa para esta empresa.':'Falta configurar las cuentas contables.'}</p>
  </section>
 </section>
}