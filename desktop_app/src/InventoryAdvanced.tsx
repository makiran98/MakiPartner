import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db/database'
import { listarMovimientos, registrarOperacionDocumento, type InventoryMovement } from './services/inventoryService'
import { buscarProductoPorCodigo, despacharLotesFefo, generarBorradorContableInventario, guardarConfiguracionContableInventario, importarProductosCsv, listarLotes, parseInventoryCsv, recibirLote, type InventoryImportRow } from './services/inventoryAdvanced'
const input:CSSProperties={background:'#0f172a',border:'1px solid #334155',borderRadius:7,padding:9,color:'#f8fafc',width:'100%',boxSizing:'border-box'}
const button:React.CSSProperties={background:'#075985',border:0,borderRadius:7,padding:'9px 12px',color:'#fff',fontWeight:700,cursor:'pointer'}
const label:React.CSSProperties={display:'grid',gap:5,fontSize:12,color:'#cbd5e1'}
export default function InventoryAdvanced({empresaId}:{empresaId:number}) {
 const products=useLiveQuery(()=>db.inventarioProductos.where('empresaId').equals(empresaId).toArray(),[empresaId])||[]
 const warehouses=useLiveQuery(()=>db.inventarioBodegas.where('empresaId').equals(empresaId).toArray(),[empresaId])||[]
 const accounts=useLiveQuery(()=>db.cuentasContables.toArray())||[]
 const lots=useLiveQuery(()=>listarLotes(empresaId),[empresaId])||[]
 const config=useLiveQuery(()=>db.inventarioConfigContable.get('inv-account-'+empresaId),[empresaId])
 const ocrInvoices=useLiveQuery(()=>db.inventarioFacturasOCR.where('empresaId').equals(empresaId).toArray(),[empresaId])||[]
 const movements=useLiveQuery(()=>listarMovimientos(empresaId),[empresaId])||[]
 const [csvRows,setCsvRows]=useState<InventoryImportRow[]>([])
 const [bodegaInicial,setBodegaInicial]=useState('')
 const [message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const [barcode,setBarcode]=useState(''),[barcodeResult,setBarcodeResult]=useState('')
 const [productoId,setProductoId]=useState(''),[bodegaId,setBodegaId]=useState('')
 const [lote,setLote]=useState(''),[caducidad,setCaducidad]=useState(''),[cantidad,setCantidad]=useState('1'),[costo,setCosto]=useState('0')
 const [cuentaInventario,setCuentaInventario]=useState(''),[cuentaCosto,setCuentaCosto]=useState(''),[cuentaCompras,setCuentaCompras]=useState('')
 const [dispatchQty,setDispatchQty]=useState('1'),[dispatchRef,setDispatchRef]=useState('')
 const [ocrId,setOcrId]=useState(''),[ocrProduct,setOcrProduct]=useState(''),[ocrWarehouse,setOcrWarehouse]=useState(''),[ocrQty,setOcrQty]=useState('1'),[ocrCost,setOcrCost]=useState('0'),[ocrLines,setOcrLines]=useState<Array<{productoId:string;cantidad:number;bodegaId:string;costoUnitario?:number}>>([])
 const companyAccounts=useMemo(()=>accounts.filter(a=>String(a.empresaId)===String(empresaId)),[accounts,empresaId])
 useEffect(()=>{if(config?.activa){setCuentaInventario(config.cuentaInventarioId);setCuentaCosto(config.cuentaCostoVentasId);setCuentaCompras(config.cuentaComprasId)}else{setCuentaInventario('');setCuentaCosto('');setCuentaCompras('')}},[config,empresaId])
 const run=async(fn:()=>Promise<unknown>)=>{setBusy(true);setError('');setMessage('');try{const result=await fn();setMessage(typeof result==='string'?result:'Operación completada correctamente.');return result}catch(e){setError(e instanceof Error?e.message:String(e));return null}finally{setBusy(false)}}
 const loadCsv=async(file?:File)=>{if(!file)return;try{const rows=parseInventoryCsv(await file.text());setCsvRows(rows);setError('');setMessage('Previsualización lista. No se ha guardado ningún producto.')}catch(e){setError(e instanceof Error?e.message:String(e))}}
 const importCsv=()=>void run(async()=>{const count=await importarProductosCsv(empresaId,csvRows,bodegaInicial||undefined);setCsvRows([]);return count+' productos importados.'})
 const lookup=()=>void run(async()=>{const p=await buscarProductoPorCodigo(empresaId,barcode);setBarcodeResult(p?p.nombre+' · SKU '+p.sku+' · Stock '+p.stock:'No se encontró un producto con ese código en esta empresa.');return p?'Producto localizado.':'Búsqueda completada.'})
 const receive=()=>void run(async()=>{await recibirLote({empresaId,productoId,bodegaId,numeroLote:lote,fechaCaducidad:caducidad,cantidad:Number(cantidad),costoUnitario:Number(costo)});setLote('');return 'Lote recibido y existencias actualizadas.'})
 const dispatch=()=>void run(async()=>{await despacharLotesFefo({empresaId,productoId,bodegaId,cantidad:Number(dispatchQty),referencia:dispatchRef});setDispatchRef('');return 'Salida registrada consumiendo primero los lotes con caducidad más próxima.'})
 const selectedOcr=ocrInvoices.find(x=>x.id===ocrId)
 const addOcrLine=()=>{if(!ocrProduct||!ocrWarehouse||Number(ocrQty)<=0){setError('Selecciona producto, bodega y cantidad válida.');return}setOcrLines(rows=>[...rows,{productoId:ocrProduct,bodegaId:ocrWarehouse,cantidad:Number(ocrQty),costoUnitario:selectedOcr?.tipo==='compra'?Number(ocrCost):undefined}]);setError('')}
 const applyOcr=()=>void run(async()=>{if(!selectedOcr||!ocrLines.length)throw new Error('Selecciona una factura pendiente y agrega las líneas de productos verificadas.');const result=await registrarOperacionDocumento({empresaId,documentoRef:selectedOcr.documentoRef,idempotencyKey:'ocr-inventory:'+empresaId+':'+selectedOcr.tipo+':'+selectedOcr.documentoRef,tipo:selectedOcr.tipo,fecha:selectedOcr.fecha,lineas:ocrLines});await db.inventarioFacturasOCR.put({...selectedOcr,estado:'aplicada',operacionInventarioId:result.operation.id,aplicadaEn:new Date().toISOString()});setOcrLines([]);setOcrId('');return result.duplicate?'La operación ya existía; se actualizó el estado de la factura OCR.':'Líneas verificadas aplicadas al inventario.'})
 const saveConfig=()=>void run(async()=>{await guardarConfiguracionContableInventario({empresaId,cuentaInventarioId:cuentaInventario,cuentaCostoVentasId:cuentaCosto,cuentaComprasId:cuentaCompras});return 'Configuración guardada. No se han generado asientos automáticamente.'})
 return <section style={{display:'grid',gap:16,marginTop:16}}>
  <header><h2 style={{color:'#f8fafc',fontSize:18,margin:'0 0 5px'}}>Herramientas avanzadas de inventario</h2><p style={{color:'#94a3b8',fontSize:12,margin:0}}>Importación controlada, códigos de barras, lotes y configuración contable de esta empresa.</p></header>
  {error&&<div role="alert" style={{background:'#451a1a',color:'#fecaca',padding:10,borderRadius:8}}>{error}</div>}
  {message&&<div role="status" style={{background:'#052e2b',color:'#a7f3d0',padding:10,borderRadius:8}}>{message}</div>}
  <section style={{background:'#111827',border:'1px solid #334155',borderRadius:10,padding:14,display:'grid',gap:10}}>
   <h3 style={{margin:0,color:'#e2e8f0'}}>Importar catálogo CSV</h3><p style={{margin:0,color:'#94a3b8',fontSize:12}}>Columnas: SKU, nombre, categoría y unidad; opcionales: código de barras, costo promedio, precio venta, stock mínimo y stock inicial. Para importar stock inicial (p. ej. migración CSV del inventario antiguo) debes asignar explícitamente una bodega. Revisa y respalda antes de confirmar.</p>
   <input aria-label="Archivo CSV de productos" type="file" accept=".csv,text/csv" style={input} onChange={e=>void loadCsv(e.target.files?.[0])}/>
   {csvRows.length>0&&<><p style={{color:'#fbbf24',fontSize:12,margin:0}}>{csvRows.length} filas válidas. Previsualización; aún no se han guardado.</p>{csvRows.some(r=>(r.stockInicial||0)>0)&&<label style={label}>Bodega para saldos iniciales<select style={input} value={bodegaInicial} onChange={e=>setBodegaInicial(e.target.value)}><option value=''>Seleccionar bodega destino</option>{warehouses.filter(w=>w.activo).map(w=><option key={w.id} value={w.id}>{w.nombre}</option>)}</select></label>}<div style={{overflowX:'auto',maxHeight:220}}><table style={{width:'100%',fontSize:12,color:'#e2e8f0'}}><thead><tr>{['SKU','Producto','Unidad','Código','Stock inicial','Costo','Venta'].map(x=><th key={x} style={{textAlign:'left',padding:6}}>{x}</th>)}</tr></thead><tbody>{csvRows.slice(0,30).map((r,i)=><tr key={i}>{[r.sku,r.nombre,r.unidad,r.codigoBarras||'—',r.stockInicial||0,r.costoPromedio,r.precioVenta].map((v,j)=><td key={j} style={{padding:6,borderTop:'1px solid #334155'}}>{v}</td>)}</tr>)}</tbody></table></div><button disabled={busy||(csvRows.some(r=>(r.stockInicial||0)>0)&&!bodegaInicial)} style={button} onClick={importCsv}>Confirmar importación ({csvRows.length})</button></>}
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
   <h3 style={{margin:0,color:'#e2e8f0'}}>Facturas OCR pendientes de asociar a inventario</h3>
   <p style={{margin:0,color:'#94a3b8',fontSize:12}}>El OCR entrega la cabecera, no inventa productos ni cantidades. Revisa la factura original y asigna manualmente cada línea a un producto y bodega. Solo al confirmar se registra el stock una vez.</p>
   <label style={label}>Factura OCR<select style={input} value={ocrId} onChange={e=>{setOcrId(e.target.value);setOcrLines([])}}><option value="">Seleccionar factura pendiente</option>{ocrInvoices.filter(x=>x.estado==='pendiente').map(x=><option key={x.id} value={x.id}>{x.documentoRef} · {x.tipo} · {x.fecha} · Total {Number(x.total||0).toFixed(2)}</option>)}</select></label>
   {selectedOcr&&<>
    <p style={{margin:0,color:'#cbd5e1',fontSize:12}}>Proveedor / cliente: {selectedOcr.proveedorNombre||'—'} · RUC: {selectedOcr.proveedorRuc||'—'} · Asiento OCR: {selectedOcr.asientoId}</p>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(140px,1fr))',gap:8}}>
     <label style={label}>Producto<select style={input} value={ocrProduct} onChange={e=>setOcrProduct(e.target.value)}><option value="">Seleccionar producto</option>{products.filter(p=>p.activo).map(p=><option key={p.id} value={p.id}>{p.sku} · {p.nombre}</option>)}</select></label>
     <label style={label}>Bodega<select style={input} value={ocrWarehouse} onChange={e=>setOcrWarehouse(e.target.value)}><option value="">Seleccionar bodega</option>{warehouses.filter(w=>w.activo).map(w=><option key={w.id} value={w.id}>{w.nombre}</option>)}</select></label>
     <label style={label}>Cantidad<input style={input} type="number" min="0.0001" step="0.0001" value={ocrQty} onChange={e=>setOcrQty(e.target.value)}/></label>
     {selectedOcr.tipo==='compra'&&<label style={label}>Costo unitario<input style={input} type="number" min="0" step="0.01" value={ocrCost} onChange={e=>setOcrCost(e.target.value)}/></label>}
    </div>
    <button style={button} onClick={addOcrLine}>Agregar línea verificada</button>
    <ul style={{color:'#e2e8f0',fontSize:12}}>{ocrLines.map((line,i)=><li key={i}>{products.find(p=>p.id===line.productoId)?.nombre} · {line.cantidad} · {warehouses.find(w=>w.id===line.bodegaId)?.nombre} <button style={{...button,padding:'3px 7px'}} onClick={()=>setOcrLines(rows=>rows.filter((_,j)=>j!==i))}>Quitar</button></li>)}</ul>
    <button style={button} disabled={busy||!ocrLines.length} onClick={applyOcr}>Confirmar líneas y aplicar al inventario</button>
   </>}
   <p style={{color:'#94a3b8',fontSize:12,margin:0}}>Pendientes: {ocrInvoices.filter(x=>x.estado==='pendiente').length} · Aplicadas: {ocrInvoices.filter(x=>x.estado==='aplicada').length}</p>
  </section>
  <section style={{background:'#111827',border:'1px solid #334155',borderRadius:10,padding:14,display:'grid',gap:10}}>
   <h3 style={{margin:0,color:'#e2e8f0'}}>Cuentas contables por empresa</h3><p style={{margin:0,color:'#94a3b8',fontSize:12}}>Se seleccionan cuentas existentes. Las propuestas de asientos serán borradores, nunca asientos asentados automáticos. La contrapartida de compras requiere validación del contador.</p>
   {([['Inventario (activo)',cuentaInventario,setCuentaInventario,'activo'],['Costo de ventas (costo)',cuentaCosto,setCuentaCosto,'costo'],['Contrapartida proveedores (pasivo)',cuentaCompras,setCuentaCompras,'pasivo']] as const).map(([title,value,setter,type])=><label key={title} style={label}>{title}<select style={input} value={value} onChange={e=>setter(e.target.value)}><option value="">Seleccionar cuenta</option>{companyAccounts.filter(a=>!type||a.tipo===type).map(a=><option key={a.id} value={a.id}>{a.codigo} · {a.nombre}</option>)}</select></label>)}
   <button style={button} disabled={busy||!cuentaInventario||!cuentaCosto||!cuentaCompras} onClick={saveConfig}>Guardar configuración</button><p style={{fontSize:12,color:config?.activa?'#86efac':'#fbbf24',margin:0}}>{config?.activa?'Configuración activa para esta empresa.':'Falta configurar las cuentas contables.'}</p>
   <h4 style={{color:'#e2e8f0',margin:'8px 0 0'}}>Movimientos con propuesta contable</h4><p style={{color:'#94a3b8',fontSize:12,margin:0}}>Genera un borrador por movimiento de entrada o salida. Debe revisarse antes de asentarse.</p>
   <div style={{display:'grid',gap:6}}>{movements.filter(m=>m.tipo==='entrada'||m.tipo==='salida').slice(0,10).map(m=><div key={m.id} style={{display:'flex',gap:8,alignItems:'center',justifyContent:'space-between',borderTop:'1px solid #334155',paddingTop:7,color:'#cbd5e1',fontSize:12}}><span>{m.fechaDocumento} · {m.tipo} · {products.find(p=>p.id===m.productoId)?.nombre||m.productoId} · ${m.costoTotal.toFixed(2)}</span><button style={{...button,padding:'5px 8px'}} disabled={busy||!config?.activa} onClick={()=>void run(async()=>{await generarBorradorContableInventario(empresaId,m,m.referencia||m.id);return 'Borrador contable creado para revisión.'})}>Crear borrador</button></div>)}{!movements.some(m=>m.tipo==='entrada'||m.tipo==='salida')&&<p style={{color:'#94a3b8',fontSize:12}}>Todavía no hay movimientos valorizados.</p>}</div>
  </section>
 </section>
}