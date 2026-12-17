/**
 * CRUD SQLite completo para productos y bodegas de Inventario.
 * No se debe activar en la UI hasta que movimientos/documentos y migración de datos
 * estén conectados en el mismo backend.
 */
import { sqliteInventoryCommit, sqliteInventoryList, type InventoryBatchOperation } from './inventorySqliteRepository'

export type SqliteInventoryProduct = {
  id:string; empresaId:number; sku:string; codigoBarras?:string; nombre:string; descripcion?:string
  categoria:string; unidad:string; costoPromedio:number; precioVenta:number; stock:number; stockMinimo:number
  controlaLotes?:boolean; activo:boolean; creadoEn:string; actualizadoEn:string
}
export type SqliteInventoryWarehouse = {
  id:string; empresaId:number; nombre:string; nombreClave:string; ubicacion?:string; activo:boolean; creadoEn:string
}
type Stock = { id:string; empresaId:number; productoId:string; bodegaId:string; cantidad:number; actualizadoEn:string }
const now=()=>new Date().toISOString()
const makeId=(prefix:string)=>prefix+'-'+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2))
// IDs deterministas para claves naturales: dos altas concurrentes del mismo SKU/nombre
// colisionan en la PK dentro de SQLite en vez de crear duplicados.
const naturalId=(prefix:string,companyId:number,value:string)=>{
 let hash=2166136261
 for(const char of companyId+':'+value){hash^=char.charCodeAt(0);hash=Math.imul(hash,16777619)}
 return prefix+'-'+companyId+'-'+(hash>>>0).toString(36)
}
const round2=(n:number)=>Math.round((n+Number.EPSILON)*100)/100
function assertCompany(id:number){if(!Number.isSafeInteger(id)||id<=0)throw new Error('Selecciona una empresa válida.')}
function assertText(value:string,label:string){if(typeof value!=='string'||!value.trim())throw new Error(label+' es obligatorio.')}
function check(ops:InventoryBatchOperation[],store:'inventarioProductos'|'inventarioBodegas'|'inventarioExistencias',row:{id:string}|undefined,key?:string){
 const id=row?.id??key;if(!id)throw new Error('SQLITE_RECORD_KEY_REQUIRED')
 if(!ops.some(op=>op.type==='check'&&op.store===store&&op.key===id))
  ops.push({type:'check',store,key:id,expected:row?(row as Record<string,unknown>):null})
}
export async function listarProductosSQLite(empresaId:number){
 assertCompany(empresaId);return sqliteInventoryList<SqliteInventoryProduct&Record<string,unknown>>('inventarioProductos',empresaId)
}
export async function listarBodegasSQLite(empresaId:number){
 assertCompany(empresaId);return sqliteInventoryList<SqliteInventoryWarehouse&Record<string,unknown>>('inventarioBodegas',empresaId)
}
export async function listarMovimientosSQLite(empresaId:number,productoId?:string){
 assertCompany(empresaId);const rows=await sqliteInventoryList<Record<string,any>>('inventarioMovimientos',empresaId)
 return rows.filter(row=>!productoId||row.productoId===productoId).sort((a,b)=>String(b.creadoEn).localeCompare(String(a.creadoEn)))
}
export async function listarExistenciasSQLite(empresaId:number,productoId?:string){
 assertCompany(empresaId);const rows=await sqliteInventoryList<Stock&Record<string,unknown>>('inventarioExistencias',empresaId)
 return rows.filter(row=>!productoId||row.productoId===productoId)
}
export async function crearBodegaSQLite(input:{empresaId:number;nombre:string;ubicacion?:string}){
 assertCompany(input.empresaId);assertText(input.nombre,'El nombre de la bodega')
 const rows=await listarBodegasSQLite(input.empresaId),nombre=input.nombre.trim(),nombreClave=nombre.toLocaleLowerCase()
 if(rows.some(row=>row.nombreClave===nombreClave))throw new Error('Ya existe una bodega con ese nombre.')
 const row:SqliteInventoryWarehouse={...input,nombre,nombreClave,id:naturalId('bod',input.empresaId,nombreClave),activo:true,creadoEn:now()}
 const ops:InventoryBatchOperation[]=[];for(const existing of rows)check(ops,'inventarioBodegas',existing)
 ops.push({type:'check',store:'inventarioBodegas',key:row.id,expected:null},{type:'add',store:'inventarioBodegas',record:row})
 await sqliteInventoryCommit(ops,input.empresaId);return row
}
export async function actualizarBodegaSQLite(empresaId:number,bodegaId:string,changes:{nombre?:string;ubicacion?:string}){
 assertCompany(empresaId);const rows=await listarBodegasSQLite(empresaId),warehouse=rows.find(row=>row.id===bodegaId)
 if(!warehouse)throw new Error('Bodega no encontrada en esta empresa.')
 const nombre=(changes.nombre??warehouse.nombre).trim();assertText(nombre,'El nombre de la bodega')
 const nombreClave=nombre.toLocaleLowerCase()
 if(rows.some(row=>row.id!==bodegaId&&row.nombreClave===nombreClave))throw new Error('Ya existe una bodega con ese nombre.')
 const updated={...warehouse,nombre,nombreClave,ubicacion:changes.ubicacion??warehouse.ubicacion}
 const ops:InventoryBatchOperation[]=[];for(const row of rows)check(ops,'inventarioBodegas',row)
 ops.push({type:'put',store:'inventarioBodegas',record:updated})
 await sqliteInventoryCommit(ops,empresaId);return updated
}
export async function desactivarBodegaSQLite(empresaId:number,bodegaId:string){
 assertCompany(empresaId);const [warehouses,balances]=await Promise.all([listarBodegasSQLite(empresaId),listarExistenciasSQLite(empresaId)])
 const warehouse=warehouses.find(row=>row.id===bodegaId);if(!warehouse)throw new Error('Bodega no encontrada en esta empresa.')
 if(balances.some(row=>row.bodegaId===bodegaId&&row.cantidad>0))throw new Error('No puedes archivar una bodega que conserva existencias.')
 const ops:InventoryBatchOperation[]=[];for(const row of warehouses)check(ops,'inventarioBodegas',row)
 for(const row of balances)check(ops,'inventarioExistencias',row)
 ops.push({type:'put',store:'inventarioBodegas',record:{...warehouse,activo:false}})
 await sqliteInventoryCommit(ops,empresaId)
}
export async function crearProductoSQLite(input:{empresaId:number;sku:string;codigoBarras?:string;nombre:string;descripcion?:string;categoria:string;unidad:string;costoPromedio?:number;precioVenta:number;stockMinimo:number}){
 assertCompany(input.empresaId);assertText(input.nombre,'El nombre');assertText(input.sku,'El SKU');assertText(input.unidad,'La unidad')
 const cost=input.costoPromedio??0
 if(![cost,input.precioVenta,input.stockMinimo].every(Number.isFinite)||cost<0||input.precioVenta<0||input.stockMinimo<0)throw new Error('Los precios y el stock mínimo no pueden ser negativos.')
 const rows=await listarProductosSQLite(input.empresaId),sku=input.sku.trim().toLocaleUpperCase(),barcode=input.codigoBarras?.trim()||undefined
 if(rows.some(row=>row.sku===sku))throw new Error('Ya existe un producto con ese SKU en esta empresa.')
 if(barcode&&rows.some(row=>row.codigoBarras===barcode))throw new Error('Ya existe un producto con ese código de barras en esta empresa.')
 const timestamp=now(),row:SqliteInventoryProduct={...input,sku,codigoBarras:barcode,id:naturalId('prd',input.empresaId,sku),stock:0,costoPromedio:round2(cost),activo:true,creadoEn:timestamp,actualizadoEn:timestamp}
 const ops:InventoryBatchOperation[]=[];for(const existing of rows)check(ops,'inventarioProductos',existing)
 ops.push({type:'check',store:'inventarioProductos',key:row.id,expected:null},{type:'add',store:'inventarioProductos',record:row})
 await sqliteInventoryCommit(ops,input.empresaId);return row
}
export async function actualizarProductoSQLite(empresaId:number,productoId:string,changes:Partial<Pick<SqliteInventoryProduct,'sku'|'codigoBarras'|'nombre'|'descripcion'|'categoria'|'unidad'|'precioVenta'|'stockMinimo'>>){
 assertCompany(empresaId);const rows=await listarProductosSQLite(empresaId),product=rows.find(row=>row.id===productoId)
 if(!product)throw new Error('Producto no encontrado en esta empresa.')
 const next={...product,...changes,actualizadoEn:now()}
 if(changes.nombre!==undefined)assertText(changes.nombre,'El nombre')
 if(changes.unidad!==undefined)assertText(changes.unidad,'La unidad')
 if(changes.sku!==undefined){assertText(changes.sku,'El SKU');next.sku=changes.sku.trim().toLocaleUpperCase()}
 if(changes.codigoBarras!==undefined)next.codigoBarras=changes.codigoBarras.trim()||undefined
 if(rows.some(row=>row.id!==productoId&&row.sku===next.sku))throw new Error('Ya existe un producto con ese SKU en esta empresa.')
 if(next.codigoBarras&&rows.some(row=>row.id!==productoId&&row.codigoBarras===next.codigoBarras))throw new Error('Ya existe un producto con ese código de barras en esta empresa.')
 if([next.precioVenta,next.stockMinimo].some(n=>!Number.isFinite(n)||n<0))throw new Error('El precio de venta y el stock mínimo no pueden ser negativos.')
 const ops:InventoryBatchOperation[]=[];for(const row of rows)check(ops,'inventarioProductos',row)
 ops.push({type:'put',store:'inventarioProductos',record:next});await sqliteInventoryCommit(ops,empresaId);return next
}
export async function desactivarProductoSQLite(empresaId:number,productoId:string){
 assertCompany(empresaId);const [products,balances]=await Promise.all([listarProductosSQLite(empresaId),listarExistenciasSQLite(empresaId)])
 const product=products.find(row=>row.id===productoId);if(!product)throw new Error('Producto no encontrado en esta empresa.')
 if(product.stock!==0||balances.some(row=>row.productoId===productoId&&row.cantidad>0))throw new Error('No puedes archivar un producto que conserva existencias.')
 const ops:InventoryBatchOperation[]=[];for(const row of products)check(ops,'inventarioProductos',row)
 for(const row of balances.filter(row=>row.productoId===productoId))check(ops,'inventarioExistencias',row)
 ops.push({type:'put',store:'inventarioProductos',record:{...product,activo:false,actualizadoEn:now()}})
 await sqliteInventoryCommit(ops,empresaId)
}
export async function productosBajoMinimoSQLite(empresaId:number){
 return (await listarProductosSQLite(empresaId)).filter(row=>row.activo&&row.stock<=row.stockMinimo)
}
