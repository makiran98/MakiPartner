import { db } from '../db/database'

export type InventoryMovementType = 'entrada' | 'salida' | 'ajuste' | 'transferencia'
export interface InventoryProduct { id:string; empresaId:number; sku:string; codigoBarras?:string; nombre:string; descripcion?:string; categoria:string; unidad:string; costoPromedio:number; precioVenta:number; stock:number; stockMinimo:number; controlaLotes?:boolean; activo:boolean; creadoEn:string; actualizadoEn:string }
export interface InventoryWarehouse { id:string; empresaId:number; nombre:string; nombreClave:string; ubicacion?:string; activo:boolean; creadoEn:string }
export interface InventoryStock { id:string; empresaId:number; productoId:string; bodegaId:string; cantidad:number; actualizadoEn:string }
export interface InventoryMovement { id:string; empresaId:number; productoId:string; tipo:InventoryMovementType; cantidad:number; costoUnitario:number; costoTotal:number; bodegaOrigenId?:string; bodegaDestinoId?:string; referencia?:string; observacion?:string; creadoPor?:string; fechaDocumento?:string; creadoEn:string }
export interface InventoryDocumentOperation { id:string; empresaId:number; documentoRef:string; idempotencyKey:string; tipo:'compra'|'venta'; fecha:string; payloadHash:string; movimientosIds:string[]; creadoEn:string }
export interface InventoryDocumentLine { productoId:string; cantidad:number; bodegaId:string; costoUnitario?:number; numeroLote?:string; fechaCaducidad?:string }
export interface InventoryMovementInput { empresaId:number; productoId:string; tipo:InventoryMovementType; cantidad:number; costoUnitario?:number; bodegaOrigenId?:string; bodegaDestinoId?:string; referencia?:string; observacion?:string; creadoPor?:string; fechaDocumento?:string; allowLotManaged?:boolean }
// Ensure sequential local mutations remain chronologically sortable even when the OS clock
// returns the same millisecond for multiple operations in a fast transaction.
let lastGeneratedTimestamp = 0
const now = () => {
  lastGeneratedTimestamp = Math.max(Date.now(), lastGeneratedTimestamp + 1)
  return new Date(lastGeneratedTimestamp).toISOString()
}
const id = (prefix:string) => prefix + '-' + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2))
const round2 = (n:number) => Math.round((n + Number.EPSILON) * 100) / 100
const roundQuantity = (n:number) => Math.round((n + Number.EPSILON) * 10000) / 10000
const validIsoDate=(value:string)=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const [year,month,day]=value.split('-').map(Number);const date=new Date(Date.UTC(year,month-1,day));return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day}
function assertEmpresa(id:number) { if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Selecciona una empresa válida.') }
function assertText(value:string,label:string) { if (!value.trim()) throw new Error(label + ' es obligatorio.') }

export async function crearBodega(input:{empresaId:number;nombre:string;ubicacion?:string}) {
  assertEmpresa(input.empresaId); assertText(input.nombre,'El nombre de la bodega')
  const nombreClave=input.nombre.trim().toLocaleLowerCase()
  const existing = await db.inventarioBodegas.where('[empresaId+nombreClave]').equals([input.empresaId,nombreClave]).first()
  if (existing) throw new Error('Ya existe una bodega con ese nombre.')
  const row:InventoryWarehouse = {...input,nombre:input.nombre.trim(),nombreClave,id:id('bod'),activo:true,creadoEn:now()}
  await db.inventarioBodegas.add(row); return row
}
export async function actualizarBodega(empresaId:number,bodegaId:string,changes:{nombre?:string;ubicacion?:string}) {
  assertEmpresa(empresaId)
  const warehouse=await db.inventarioBodegas.get(bodegaId)
  if(!warehouse||warehouse.empresaId!==empresaId) throw new Error('Bodega no encontrada en esta empresa.')
  const nombre=(changes.nombre??warehouse.nombre).trim()
  assertText(nombre,'El nombre de la bodega')
  const nombreClave=nombre.toLocaleLowerCase()
  const duplicate=await db.inventarioBodegas.where('[empresaId+nombreClave]').equals([empresaId,nombreClave]).first()
  if(duplicate&&duplicate.id!==bodegaId) throw new Error('Ya existe una bodega con ese nombre.')
  const updated={...warehouse,nombre,nombreClave,ubicacion:changes.ubicacion??warehouse.ubicacion}
  await db.inventarioBodegas.put(updated)
  return updated
}
export async function desactivarBodega(empresaId:number,bodegaId:string) {
  assertEmpresa(empresaId)
  const warehouse=await db.inventarioBodegas.get(bodegaId)
  if(!warehouse||warehouse.empresaId!==empresaId) throw new Error('Bodega no encontrada en esta empresa.')
  const balances=(await db.inventarioExistencias.where('bodegaId').equals(bodegaId).toArray()).filter(row=>row.empresaId===empresaId&&row.cantidad>0)
  if(balances.length) throw new Error('No puedes archivar una bodega que conserva existencias.')
  await db.inventarioBodegas.put({...warehouse,activo:false})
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

export async function actualizarProducto(empresaId:number,productoId:string,changes:Partial<Pick<InventoryProduct,'sku'|'codigoBarras'|'nombre'|'descripcion'|'categoria'|'unidad'|'precioVenta'|'stockMinimo'>>) {
  assertEmpresa(empresaId)
  const product=await db.inventarioProductos.get(productoId)
  if(!product||product.empresaId!==empresaId) throw new Error('Producto no encontrado en esta empresa.')
  const next={...product,...changes,actualizadoEn:now()}
  if(changes.nombre!==undefined) assertText(changes.nombre,'El nombre')
  if(changes.unidad!==undefined) assertText(changes.unidad,'La unidad')
  if(changes.sku!==undefined) {
    assertText(changes.sku,'El SKU'); next.sku=changes.sku.trim().toLocaleUpperCase()
    const duplicate=await db.inventarioProductos.where('[empresaId+sku]').equals([empresaId,next.sku]).first()
    if(duplicate&&duplicate.id!==productoId) throw new Error('Ya existe un producto con ese SKU en esta empresa.')
  }
  if(changes.codigoBarras?.trim()) {
    const duplicate=await db.inventarioProductos.where('[empresaId+codigoBarras]').equals([empresaId,changes.codigoBarras.trim()]).first()
    if(duplicate&&duplicate.id!==productoId) throw new Error('Ya existe un producto con ese código de barras en esta empresa.')
  }
  if([next.precioVenta,next.stockMinimo].some(n=>!Number.isFinite(n)||n<0)) throw new Error('El precio de venta y el stock mínimo no pueden ser negativos.')
  await db.inventarioProductos.put({...next,codigoBarras:next.codigoBarras?.trim()||undefined})
  return next
}
export async function desactivarProducto(empresaId:number,productoId:string) {
  assertEmpresa(empresaId)
  const product=await db.inventarioProductos.get(productoId)
  if(!product||product.empresaId!==empresaId) throw new Error('Producto no encontrado en esta empresa.')
  if(product.stock!==0) throw new Error('No puedes archivar un producto que conserva existencias.')
  await db.inventarioProductos.put({...product,activo:false,actualizadoEn:now()})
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
  return db.transaction('rw',db.inventarioProductos,db.inventarioBodegas,db.inventarioMovimientos,db.inventarioExistencias,db.inventarioLotes,async()=>{
    const product=await db.inventarioProductos.get(input.productoId)
    if(!product||product.empresaId!==input.empresaId||!product.activo) throw new Error('El producto no existe o no pertenece a esta empresa.')
    const quantity=roundQuantity(input.cantidad)
    if(input.tipo!=='ajuste'&&quantity<=0) throw new Error('La cantidad es menor a la precisión permitida de 0,0001.')
    const current=product.stock
    if(input.tipo==='entrada'&&product.controlaLotes&&!input.allowLotManaged) throw new Error('Este producto está controlado por lotes. Registra la recepción con número de lote y caducidad.')
    if(input.tipo==='entrada'&&input.allowLotManaged&&!product.controlaLotes&&current>0) throw new Error('No puedes activar el control por lotes mientras exista stock sin trazabilidad. Agota o migra primero las existencias actuales.')
    if(input.tipo==='ajuste'&&product.controlaLotes) throw new Error('Este producto está controlado por lotes. Usa el conteo físico de lotes para ajustar sus existencias.')
    const allBalances=(await db.inventarioExistencias.where('productoId').equals(product.id).toArray()).filter(row=>row.empresaId===input.empresaId)
    const warehouseTotal=roundQuantity(allBalances.reduce((sum,row)=>sum+row.cantidad,0))
    if(Math.abs(warehouseTotal-current)>0.0001) throw new Error('El stock total no coincide con la suma de existencias por bodega. Ejecuta una revisión de inventario antes de continuar.')
    const sourceId=input.tipo==='salida'||input.tipo==='transferencia'?input.bodegaOrigenId:input.bodegaDestinoId
    const destinationId=input.tipo==='transferencia'?input.bodegaDestinoId:sourceId
    const lotRows=sourceId?await db.inventarioLotes.where('[empresaId+productoId]').equals([input.empresaId,product.id]).filter(l=>l.bodegaId===sourceId).toArray():[]
    if(product.controlaLotes&&(input.tipo==='salida'||input.tipo==='transferencia')&&!lotRows.length) throw new Error('No existen lotes trazables en la bodega seleccionada; se bloqueó la operación para evitar una salida sin trazabilidad.')
    if((input.tipo==='salida'||input.tipo==='transferencia')&&lotRows.length){const lotStock=await db.inventarioExistencias.where('[empresaId+productoId+bodegaId]').equals([input.empresaId,product.id,sourceId!]).first();const lotTotal=roundQuantity(lotRows.reduce((sum,lot)=>sum+lot.cantidadDisponible,0));if(Math.abs(lotTotal-(lotStock?.cantidad||0))>0.0001)throw new Error('Las cantidades de los lotes no coinciden con las existencias de la bodega. No se aplicó la salida ni la transferencia.')}
    if(input.tipo==='entrada'&&lotRows.length&&!input.allowLotManaged) throw new Error('Este producto tiene trazabilidad por lotes en la bodega. Registra la recepción con número de lote y caducidad.')
    if(input.tipo==='ajuste'&&lotRows.length&&!input.allowLotManaged) throw new Error('Este producto está controlado por lotes. Los ajustes genéricos están bloqueados para conservar la trazabilidad.')
    const lotAllocations:{loteId:string;cantidad:number}[]=[]
    if(input.tipo==='salida'&&lotRows.length){
      const today=now().slice(0,10)
      const eligible=lotRows.filter(l=>l.cantidadDisponible>0&&l.fechaCaducidad>=today).sort((a,b)=>a.fechaCaducidad.localeCompare(b.fechaCaducidad))
      const available=eligible.reduce((sum,l)=>sum+l.cantidadDisponible,0)
      if(available+0.0000001<quantity)throw new Error('Stock insuficiente en lotes vigentes para aplicar FEFO. Disponible: '+available)
      let remaining=quantity
      for(const lot of eligible){if(remaining<=0)break;const take=Math.min(remaining,lot.cantidadDisponible);await db.inventarioLotes.put({...lot,cantidadDisponible:roundQuantity(lot.cantidadDisponible-take)});lotAllocations.push({loteId:lot.id,cantidad:take});remaining=roundQuantity(remaining-take)}
    }
    const sourceWarehouse=sourceId?await db.inventarioBodegas.get(sourceId):undefined
    if(!sourceWarehouse||sourceWarehouse.empresaId!==input.empresaId||!sourceWarehouse.activo) throw new Error('La bodega de origen/destino no existe o no pertenece a esta empresa.')
    const destinationWarehouse=input.tipo==='transferencia'?await db.inventarioBodegas.get(destinationId!):sourceWarehouse
    if(!destinationWarehouse||destinationWarehouse.empresaId!==input.empresaId||!destinationWarehouse.activo) throw new Error('La bodega de destino no existe o no pertenece a esta empresa.')
    const source=await db.inventarioExistencias.where('[empresaId+productoId+bodegaId]').equals([input.empresaId,product.id,sourceId!]).first()
    if((input.tipo==='salida'||input.tipo==='transferencia')&&(!source||source.cantidad<quantity)) throw new Error('Stock insuficiente en la bodega seleccionada.')
    if(input.tipo==='transferencia'&&lotRows.length){
      const today=now().slice(0,10)
      const eligible=lotRows.filter(l=>l.cantidadDisponible>0&&l.fechaCaducidad>=today).sort((a,b)=>a.fechaCaducidad.localeCompare(b.fechaCaducidad))
      const available=eligible.reduce((sum,l)=>sum+l.cantidadDisponible,0)
      if(available+0.0000001<quantity)throw new Error('No hay suficiente cantidad en lotes vigentes para transferir. Disponible: '+available)
      let remaining=quantity
      for(const lot of eligible){if(remaining<=0)break;const take=Math.min(remaining,lot.cantidadDisponible);await db.inventarioLotes.put({...lot,cantidadDisponible:roundQuantity(lot.cantidadDisponible-take)});const targetLot=await db.inventarioLotes.where('[empresaId+productoId]').equals([input.empresaId,product.id]).filter(l=>l.bodegaId===destinationId&&l.numeroLote===lot.numeroLote).first();if(targetLot&&(targetLot.fechaCaducidad!==lot.fechaCaducidad||targetLot.costoUnitario!==lot.costoUnitario))throw new Error('El lote de destino tiene distinta caducidad o costo; no se puede fusionar la trazabilidad.');await db.inventarioLotes.put({...lot,id:targetLot?.id||id('lot'),bodegaId:destinationId!,cantidadInicial:roundQuantity((targetLot?.cantidadInicial||0)+take),cantidadDisponible:roundQuantity((targetLot?.cantidadDisponible||0)+take),creadoEn:targetLot?.creadoEn||now()});lotAllocations.push({loteId:lot.id,cantidad:take});remaining=roundQuantity(remaining-take)}
    }
    const unitCost=round2(input.tipo==='entrada'?(input.costoUnitario??product.costoPromedio):product.costoPromedio)
    let nextStock=current, nextCost=product.costoPromedio
    if(input.tipo==='entrada') { nextStock=current+quantity; nextCost=nextStock>0?round2((current*product.costoPromedio+quantity*unitCost)/nextStock):unitCost }
    if(input.tipo==='salida') nextStock=current-quantity
    if(input.tipo==='ajuste') nextStock=current+quantity-(source?.cantidad||0)
    if(input.tipo==='transferencia') nextStock=current
    const timestamp=now()
    if(input.tipo==='transferencia') {
      const target=await db.inventarioExistencias.where('[empresaId+productoId+bodegaId]').equals([input.empresaId,product.id,destinationId!]).first()
      await db.inventarioExistencias.put({id:source!.id,empresaId:input.empresaId,productoId:product.id,bodegaId:sourceId!,cantidad:roundQuantity(source!.cantidad-quantity),actualizadoEn:timestamp})
      await db.inventarioExistencias.put({id:target?.id||id('stk'),empresaId:input.empresaId,productoId:product.id,bodegaId:destinationId!,cantidad:roundQuantity((target?.cantidad||0)+quantity),actualizadoEn:timestamp})
    } else {
      const location=source
      const nextLocation=input.tipo==='entrada'?roundQuantity((location?.cantidad||0)+quantity):input.tipo==='salida'?roundQuantity((location?.cantidad||0)-quantity):quantity
      await db.inventarioExistencias.put({id:location?.id||id('stk'),empresaId:input.empresaId,productoId:product.id,bodegaId:sourceId!,cantidad:nextLocation,actualizadoEn:timestamp})
    }
    const movement:InventoryMovement={id:id('mov'),empresaId:input.empresaId,productoId:product.id,tipo:input.tipo,cantidad:quantity,costoUnitario:unitCost,costoTotal:round2(quantity*unitCost),bodegaOrigenId:input.tipo==='salida'||input.tipo==='transferencia'?input.bodegaOrigenId:undefined,bodegaDestinoId:input.tipo==='entrada'||input.tipo==='ajuste'||input.tipo==='transferencia'?input.bodegaDestinoId:undefined,fechaDocumento:input.fechaDocumento||timestamp.slice(0,10),referencia:input.referencia?.trim(),observacion:input.observacion?.trim(),creadoPor:input.creadoPor,creadoEn:timestamp}
    await db.inventarioProductos.put({...product,stock:roundQuantity(nextStock),costoPromedio:nextCost,controlaLotes:product.controlaLotes|| (input.tipo==='entrada'&&!!input.allowLotManaged),actualizadoEn:timestamp})
    await db.inventarioMovimientos.add(movement)
    return {product:{...product,stock:roundQuantity(nextStock),costoPromedio:nextCost},movement,lotAllocations}
  })
}
export async function productosBajoMinimo(empresaId:number) { return (await listarProductos(empresaId)).filter(p=>p.activo&&p.stock<=p.stockMinimo) }


/** Registra una compra o venta completa de forma atómica e idempotente.
 * La pantalla de facturas debe enviar líneas de producto confirmadas por el usuario;
 * no se debe derivar stock desde el concepto o el total de una factura.
 */
export async function registrarOperacionDocumento(input:{empresaId:number;documentoRef:string;idempotencyKey:string;tipo:'compra'|'venta';fecha:string;lineas:InventoryDocumentLine[];creadoPor?:string}):Promise<{operation:InventoryDocumentOperation;duplicate:boolean;movements:InventoryMovement[]}> {
  assertEmpresa(input.empresaId); assertText(input.documentoRef,'La referencia del documento'); assertText(input.idempotencyKey,'La clave idempotente')
  if(!input.fecha||!Number.isFinite(Date.parse(input.fecha))) throw new Error('La fecha del documento no es válida.')
  if(!Array.isArray(input.lineas)||input.lineas.length===0) throw new Error('El documento debe contener al menos una línea de producto.')
  if(input.tipo==='compra'&&input.lineas.some(line=>!Number.isFinite(line.costoUnitario)||Number(line.costoUnitario)<0)) throw new Error('Cada línea de compra debe incluir un costo unitario válido.')
  if(input.tipo==='compra'&&input.lineas.some(line=>!!line.numeroLote!==!!line.fechaCaducidad))throw new Error('Cada lote de compra debe incluir número de lote y fecha de caducidad.')
  if(input.tipo==='venta'&&input.lineas.some(line=>line.numeroLote||line.fechaCaducidad))throw new Error('En las ventas, la selección de lotes se realiza automáticamente por FEFO.')
  const documentoRef=input.documentoRef.trim()
  const idempotencyKey=input.idempotencyKey.trim()
  const payloadHash=input.lineas.map(line=>[line.productoId,line.cantidad,line.bodegaId,line.costoUnitario??'',line.numeroLote??'',line.fechaCaducidad??''].join('|')).join('||')
  return db.transaction('rw',[db.inventarioOperaciones,db.inventarioProductos,db.inventarioBodegas,db.inventarioMovimientos,db.inventarioExistencias,db.inventarioLotes],async()=>{
    const previous=await db.inventarioOperaciones.where('[empresaId+idempotencyKey]').equals([input.empresaId,idempotencyKey]).first()
    if(previous) {
      if(previous.documentoRef!==documentoRef||previous.tipo!==input.tipo||previous.fecha!==input.fecha||previous.payloadHash!==payloadHash) throw new Error('La clave idempotente ya fue usada para otro documento u operación.')
      return {operation:previous,duplicate:true,movements:await db.inventarioMovimientos.where('empresaId').equals(input.empresaId).filter(m=>previous.movimientosIds.includes(m.id)).toArray()}
    }
    const movements:InventoryMovement[]=[]
    for(let index=0;index<input.lineas.length;index++) {
      const line=input.lineas[index]
      if(input.tipo==='compra'&&line.numeroLote&&line.fechaCaducidad){
        if(!validIsoDate(line.fechaCaducidad)||line.fechaCaducidad<now().slice(0,10))throw new Error('La fecha de caducidad no es válida o está vencida.')
        const duplicateLot=await db.inventarioLotes.where('[empresaId+productoId]').equals([input.empresaId,line.productoId]).filter(l=>l.bodegaId===line.bodegaId&&l.numeroLote===line.numeroLote!.trim()).first()
        if(duplicateLot)throw new Error('El lote '+line.numeroLote+' ya existe para este producto y bodega.')
      }
      const result=await registrarMovimiento({
        empresaId:input.empresaId,productoId:line.productoId,tipo:input.tipo==='compra'?'entrada':'salida',
        cantidad:line.cantidad,costoUnitario:line.costoUnitario,fechaDocumento:input.fecha,bodegaDestinoId:input.tipo==='compra'?line.bodegaId:undefined,
        bodegaOrigenId:input.tipo==='venta'?line.bodegaId:undefined,
        referencia:documentoRef + ' · línea ' + (index+1),observacion:'Movimiento generado desde documento ' + input.tipo,creadoPor:input.creadoPor,
        allowLotManaged:input.tipo==='compra'&&!!line.numeroLote&&!!line.fechaCaducidad
      })
      if(input.tipo==='compra'&&line.numeroLote&&line.fechaCaducidad){
        await db.inventarioLotes.add({id:id('lot'),empresaId:input.empresaId,productoId:line.productoId,bodegaId:line.bodegaId,numeroLote:line.numeroLote.trim(),fechaCaducidad:line.fechaCaducidad,cantidadInicial:line.cantidad,cantidadDisponible:line.cantidad,costoUnitario:line.costoUnitario,creadoEn:now()})
      }
      movements.push(result.movement)
    }
    const operation:InventoryDocumentOperation={id:id('opinv'),empresaId:input.empresaId,documentoRef,idempotencyKey,tipo:input.tipo,fecha:input.fecha,payloadHash,movimientosIds:movements.map(m=>m.id),creadoEn:now()}
    await db.inventarioOperaciones.add(operation)
    return {operation,duplicate:false,movements}
  })
}
