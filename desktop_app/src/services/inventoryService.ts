import { db } from '../db/database'

export type InventoryMovementType = 'entrada' | 'salida' | 'ajuste' | 'transferencia'
export interface InventoryProduct { id:string; empresaId:number; sku:string; codigoBarras?:string; nombre:string; descripcion?:string; categoria:string; unidad:string; costoPromedio:number; precioVenta:number; stock:number; stockMinimo:number; activo:boolean; creadoEn:string; actualizadoEn:string }
export interface InventoryWarehouse { id:string; empresaId:number; nombre:string; ubicacion?:string; activo:boolean; creadoEn:string }
export interface InventoryStock { id:string; empresaId:number; productoId:string; bodegaId:string; cantidad:number; actualizadoEn:string }
export interface InventoryMovement { id:string; empresaId:number; productoId:string; tipo:InventoryMovementType; cantidad:number; costoUnitario:number; costoTotal:number; bodegaOrigenId?:string; bodegaDestinoId?:string; referencia?:string; observacion?:string; creadoPor?:string; creadoEn:string }
export interface InventoryMovementInput { empresaId:number; productoId:string; tipo:InventoryMovementType; cantidad:number; costoUnitario?:number; bodegaOrigenId?:string; bodegaDestinoId?:string; referencia?:string; observacion?:string; creadoPor?:string }
const now = () => new Date().toISOString()
const id = (prefix:string) => prefix + '-' + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2))
const round2 = (n:number) => Math.round((n + Number.EPSILON) * 100) / 100
function assertEmpresa(id:number) { if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Selecciona una empresa válida.') }
function assertText(value:string,label:string) { if (!value.trim()) throw new Error(label + ' es obligatorio.') }

export async function crearBodega(input:{empresaId:number;nombre:string;ubicacion?:string}) {
  assertEmpresa(input.empresaId); assertText(input.nombre,'El nombre de la bodega')
  const existing = (await db.inventarioBodegas.where('empresaId').equals(input.empresaId).toArray()).find(x => x.nombre.trim().toLocaleLowerCase() === input.nombre.trim().toLocaleLowerCase())
  if (existing) throw new Error('Ya existe una bodega con ese nombre.')
  const row:InventoryWarehouse = {...input,nombre:input.nombre.trim(),id:id('bod'),activo:true,creadoEn:now()}
  await db.inventarioBodegas.add(row); return row
}
export async function crearProducto(input:{empresaId:number;sku:string;codigoBarras?:string;nombre:string;descripcion?:string;categoria:string;unidad:string;costoPromedio?:number;precioVenta:number;stockMinimo:number}) {
  assertEmpresa(input.empresaId); assertText(input.nombre,'El nombre'); assertText(input.sku,'El SKU'); assertText(input.unidad,'La unidad')
  const cost=input.costoPromedio ?? 0
  if (![cost,input.precioVenta,input.stockMinimo].every(Number.isFinite) || cost<0 || input.precioVenta<0 || input.stockMinimo<0) throw new Error('Los precios y el stock mínimo no pueden ser negativos.')
  const sku=input.sku.trim().toLocaleUpperCase()
  const existing=await db.inventarioProductos.where('[empresaId+sku]').equals([input.empresaId,sku]).first()
  if(existing) throw new Error('Ya existe un producto con ese SKU en esta empresa.')
  if(input.codigoBarras?.trim()) {
    const barcode=await db.inventarioProductos.where('[empresaId+codigoBarras]').equals([input.empresaId,input.codigoBarras.trim()]).first()
    if(barcode) throw new Error('Ya existe un producto con ese código de barras en esta empresa.')
  }
  const row:InventoryProduct={...input,sku,codigoBarras:input.codigoBarras?.trim()||undefined,id:id('prd'),stock:0,costoPromedio:round2(cost),activo:true,creadoEn:now(),actualizadoEn:now()}
  await db.inventarioProductos.add(row); return row
}
export async function listarProductos(empresaId:number) { assertEmpresa(empresaId); return db.inventarioProductos.where('empresaId').equals(empresaId).toArray() }
export async function listarMovimientos(empresaId:number,productoId?:string) {
  assertEmpresa(empresaId)
  const rows=await db.inventarioMovimientos.where('empresaId').equals(empresaId).toArray()
  return rows.filter(x=>!productoId||x.productoId===productoId).sort((a,b)=>b.creadoEn.localeCompare(a.creadoEn))
}
export async function listarExistencias(empresaId:number,productoId?:string) {
  assertEmpresa(empresaId)
  const rows=await db.inventarioExistencias.where('empresaId').equals(empresaId).toArray()
  return rows.filter(x=>!productoId||x.productoId===productoId)
}
export async function registrarMovimiento(input:InventoryMovementInput) {
  assertEmpresa(input.empresaId)
  if(!Number.isFinite(input.cantidad)||(input.tipo==='ajuste'?input.cantidad<0:input.cantidad<=0)) throw new Error('La cantidad debe ser mayor que cero; los ajustes admiten cero.')
  if(input.costoUnitario!==undefined&&(!Number.isFinite(input.costoUnitario)||input.costoUnitario<0)) throw new Error('El costo unitario no puede ser negativo.')
  if(input.tipo==='transferencia') {
    if(!input.bodegaOrigenId||!input.bodegaDestinoId||input.bodegaOrigenId===input.bodegaDestinoId) throw new Error('Selecciona bodegas de origen y destino diferentes.')
  } else if(!(input.tipo==='salida'?input.bodegaOrigenId:input.bodegaDestinoId)) throw new Error('Selecciona una bodega para el movimiento.')
  return db.transaction('rw',db.inventarioProductos,db.inventarioBodegas,db.inventarioMovimientos,db.inventarioExistencias,async()=>{
    const product=await db.inventarioProductos.get(input.productoId)
    if(!product||product.empresaId!==input.empresaId||!product.activo) throw new Error('El producto no existe o no pertenece a esta empresa.')
    const quantity=round2(input.cantidad)
    const current=product.stock
    const sourceId=input.tipo==='salida'||input.tipo==='transferencia'?input.bodegaOrigenId:input.bodegaDestinoId
    const destinationId=input.tipo==='transferencia'?input.bodegaDestinoId:sourceId
    const sourceWarehouse=sourceId?await db.inventarioBodegas.get(sourceId):undefined
    if(!sourceWarehouse||sourceWarehouse.empresaId!==input.empresaId||!sourceWarehouse.activo) throw new Error('La bodega de origen/destino no existe o no pertenece a esta empresa.')
    const destinationWarehouse=input.tipo==='transferencia'?await db.inventarioBodegas.get(destinationId!):sourceWarehouse
    if(!destinationWarehouse||destinationWarehouse.empresaId!==input.empresaId||!destinationWarehouse.activo) throw new Error('La bodega de destino no existe o no pertenece a esta empresa.')
    const source=await db.inventarioExistencias.where('[empresaId+productoId+bodegaId]').equals([input.empresaId,product.id,sourceId!]).first()
    if((input.tipo==='salida'||input.tipo==='transferencia')&&(!source||source.cantidad<quantity)) throw new Error('Stock insuficiente en la bodega seleccionada.')
    const unitCost=round2(input.tipo==='salida'||input.tipo==='transferencia'?product.costoPromedio:(input.costoUnitario??product.costoPromedio))
    let nextStock=current, nextCost=product.costoPromedio
    if(input.tipo==='entrada') { nextStock=current+quantity; nextCost=nextStock>0?round2((current*product.costoPromedio+quantity*unitCost)/nextStock):unitCost }
    if(input.tipo==='salida') nextStock=current-quantity
    if(input.tipo==='ajuste') nextStock=current+quantity-(source?.cantidad||0)
    if(input.tipo==='transferencia') nextStock=current
    const timestamp=now()
    if(input.tipo==='transferencia') {
      const target=await db.inventarioExistencias.where('[empresaId+productoId+bodegaId]').equals([input.empresaId,product.id,destinationId!]).first()
      await db.inventarioExistencias.put({id:source!.id,empresaId:input.empresaId,productoId:product.id,bodegaId:sourceId!,cantidad:round2(source!.cantidad-quantity),actualizadoEn:timestamp})
      await db.inventarioExistencias.put({id:target?.id||id('stk'),empresaId:input.empresaId,productoId:product.id,bodegaId:destinationId!,cantidad:round2((target?.cantidad||0)+quantity),actualizadoEn:timestamp})
    } else {
      const location=source
      const nextLocation=input.tipo==='entrada'?round2((location?.cantidad||0)+quantity):input.tipo==='salida'?round2((location?.cantidad||0)-quantity):quantity
      await db.inventarioExistencias.put({id:location?.id||id('stk'),empresaId:input.empresaId,productoId:product.id,bodegaId:sourceId!,cantidad:nextLocation,actualizadoEn:timestamp})
    }
    const movement:InventoryMovement={id:id('mov'),empresaId:input.empresaId,productoId:product.id,tipo:input.tipo,cantidad,costoUnitario:unitCost,costoTotal:round2(quantity*unitCost),bodegaOrigenId:input.tipo==='salida'||input.tipo==='transferencia'?input.bodegaOrigenId:undefined,bodegaDestinoId:input.tipo==='entrada'||input.tipo==='ajuste'||input.tipo==='transferencia'?input.bodegaDestinoId:undefined,referencia:input.referencia?.trim(),observacion:input.observacion?.trim(),creadoPor:input.creadoPor,creadoEn:timestamp}
    await db.inventarioProductos.put({...product,stock:round2(nextStock),costoPromedio:nextCost,actualizadoEn:timestamp})
    await db.inventarioMovimientos.add(movement)
    return {product:{...product,stock:round2(nextStock),costoPromedio:nextCost},movement}
  })
}
export async function productosBajoMinimo(empresaId:number) { return (await listarProductos(empresaId)).filter(p=>p.activo&&p.stock<=p.stockMinimo) }
