/**
 * Compra/venta multi-línea en una sola transacción SQLite.
 * Este motor paralelo no sustituye todavía la ruta Dexie activa.
 */
import {
  sqliteInventoryCommit,
  sqliteInventoryList,
  type InventoryBatchOperation,
} from './inventorySqliteRepository'

type Product = { id:string; empresaId:number; stock:number; costoPromedio:number; activo:boolean; controlaLotes?:boolean; actualizadoEn?:string }
type Warehouse = { id:string; empresaId:number; activo:boolean }
type Balance = { id:string; empresaId:number; productoId:string; bodegaId:string; cantidad:number; actualizadoEn:string }
type Lot = { id:string; empresaId:number; productoId:string; bodegaId:string; numeroLote:string; fechaCaducidad:string; cantidadInicial:number; cantidadDisponible:number; costoUnitario:number; creadoEn:string }
type Movement = { id:string; empresaId:number; productoId:string; tipo:'entrada'|'salida'; cantidad:number; costoUnitario:number; costoTotal:number; bodegaOrigenId?:string; bodegaDestinoId?:string; referencia:string; observacion:string; creadoPor?:string; fechaDocumento:string; creadoEn:string }
type Operation = { id:string; empresaId:number; documentoRef:string; idempotencyKey:string; tipo:'compra'|'venta'; fecha:string; payloadHash:string; movimientosIds:string[]; creadoEn:string }
export type SqliteDocumentInput = {
  empresaId:number; documentoRef:string; idempotencyKey:string; tipo:'compra'|'venta'
  fecha:string; creadoPor?:string
  lineas:Array<{ productoId:string; cantidad:number; bodegaId:string; costoUnitario?:number; numeroLote?:string; fechaCaducidad?:string }>
}
const round2=(n:number)=>Math.round((n+Number.EPSILON)*100)/100
const roundQ=(n:number)=>Math.round((n+Number.EPSILON)*10000)/10000
const id=(p:string)=>p+'-'+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2))
const now=()=>new Date().toISOString()
const validDate=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s

export async function registrarOperacionDocumentoSQLite(input:SqliteDocumentInput):Promise<{operation:Operation;duplicate:boolean;movements:Movement[]}> {
  if(!Number.isSafeInteger(input.empresaId)||input.empresaId<=0) throw new Error('Selecciona una empresa válida.')
  const documentRef=input.documentoRef.trim(), key=input.idempotencyKey.trim()
  if(!documentRef||!key) throw new Error('La referencia y la clave idempotente son obligatorias.')
  if(!/^\d{4}-\d{2}-\d{2}$/.test(input.fecha)||!validDate(input.fecha)) throw new Error('La fecha del documento no es válida.')
  if(!Array.isArray(input.lineas)||!input.lineas.length) throw new Error('El documento debe contener al menos una línea.')
  for(const line of input.lineas) {
    if(!line.productoId||!line.bodegaId||!Number.isFinite(line.cantidad)||line.cantidad<=0||roundQ(line.cantidad)<=0) throw new Error('Cada línea debe incluir producto, bodega y cantidad válida.')
    if(input.tipo==='compra'&&(!Number.isFinite(line.costoUnitario)||Number(line.costoUnitario)<0)) throw new Error('Cada línea de compra debe incluir un costo unitario válido.')
    if(input.tipo==='compra'&&!!line.numeroLote!==!!line.fechaCaducidad) throw new Error('Cada lote de compra debe incluir número de lote y fecha de caducidad.')
    if(input.tipo==='compra'&&line.numeroLote&&(!line.numeroLote.trim()||!validDate(line.fechaCaducidad!)||line.fechaCaducidad!<now().slice(0,10))) throw new Error('La fecha o el número de lote no es válido.')
    if(input.tipo==='venta'&&(line.numeroLote||line.fechaCaducidad)) throw new Error('Las ventas seleccionan los lotes automáticamente por FEFO.')
  }
  const payloadHash=input.lineas.map(line=>[line.productoId,line.cantidad,line.bodegaId,line.costoUnitario??'',line.numeroLote??'',line.fechaCaducidad??''].join('|')).join('||')
  const companyId=input.empresaId
  const [products,warehouses,balances,lots,previousOps,previousMovements]=await Promise.all([
    sqliteInventoryList<Product & Record<string, unknown>>('inventarioProductos',companyId),
    sqliteInventoryList<Warehouse & Record<string, unknown>>('inventarioBodegas',companyId),
    sqliteInventoryList<Balance & Record<string, unknown>>('inventarioExistencias',companyId),
    sqliteInventoryList<Lot & Record<string, unknown>>('inventarioLotes',companyId),
    sqliteInventoryList<Operation & Record<string, unknown>>('inventarioOperaciones',companyId),
    sqliteInventoryList<Movement & Record<string, unknown>>('inventarioMovimientos',companyId),
  ])
  const previous=previousOps.find(op=>op.idempotencyKey===key)
  if(previous) {
    if(previous.documentoRef!==documentRef||previous.tipo!==input.tipo||previous.fecha!==input.fecha||previous.payloadHash!==payloadHash) throw new Error('La clave idempotente ya fue usada para otro documento u operación.')
    return {operation:previous,duplicate:true,movements:previousMovements.filter(m=>previous.movimientosIds.includes(m.id))}
  }

  const operations:InventoryBatchOperation[]=[]
  const checked=new Set<string>()
  const check=(store:InventoryBatchOperation extends never?never:'inventarioProductos'|'inventarioBodegas'|'inventarioExistencias'|'inventarioLotes'|'inventarioOperaciones',row:{id:string}|undefined,absent?:string)=>{
    const k=row?.id??absent
    if(!k) throw new Error('SQLITE_RECORD_KEY_REQUIRED')
    const token=store+':'+k
    if(checked.has(token)) return
    checked.add(token)
    operations.push({type:'check',store,key:k,expected:row?(row as unknown as Record<string,unknown>):null})
  }
  const put=(store:'inventarioProductos'|'inventarioExistencias'|'inventarioLotes',record:object)=>operations.push({type:'put',store,record:record as Record<string,unknown>})
  const add=(store:'inventarioMovimientos'|'inventarioLotes'|'inventarioExistencias'|'inventarioOperaciones',record:object)=>operations.push({type:'add',store,record:record as Record<string,unknown>})

  const stagedProducts=new Map(products.map(p=>[p.id,{...p}]))
  const stagedBalances=new Map(balances.map(b=>[b.id,{...b}]))
  const stagedLots=new Map(lots.map(l=>[l.id,{...l}]))
  const movements:Movement[]=[]
  const touchedProducts=new Set<string>(),touchedBalances=new Set<string>(),touchedLots=new Set<string>()
  const timestamp=now()
  for(let index=0;index<input.lineas.length;index++) {
    const line=input.lineas[index], quantity=roundQ(line.cantidad)
    const product=stagedProducts.get(line.productoId)
    const warehouse=warehouses.find(w=>w.id===line.bodegaId)
    if(!product||product.empresaId!==companyId||!product.activo) throw new Error('Producto no encontrado o inactivo en esta empresa: '+line.productoId)
    if(!warehouse||warehouse.empresaId!==companyId||!warehouse.activo) throw new Error('Bodega no encontrada o inactiva en esta empresa: '+line.bodegaId)
    const productBalances=[...stagedBalances.values()].filter(b=>b.productoId===product.id&&b.empresaId===companyId)
    const sum=roundQ(productBalances.reduce((n,b)=>n+b.cantidad,0))
    if(Math.abs(sum-product.stock)>0.0001) throw new Error('El stock total no coincide con las existencias por bodega para '+product.id+'.')
    const balance=productBalances.find(b=>b.bodegaId===line.bodegaId)
    const productLots=[...stagedLots.values()].filter(l=>l.productoId===product.id&&l.bodegaId===line.bodegaId&&l.empresaId===companyId)
    if(input.tipo==='compra') {
      if(line.numeroLote&&!product.controlaLotes&&product.stock>0) throw new Error('No puedes activar el control por lotes mientras exista stock sin trazabilidad. Agota o migra primero las existencias actuales.')
      if(product.controlaLotes&&!line.numeroLote) throw new Error('El producto '+product.id+' exige número de lote y caducidad.')
      if(line.numeroLote&&productLots.some(l=>l.numeroLote===line.numeroLote!.trim())) throw new Error('El lote '+line.numeroLote+' ya existe para este producto y bodega.')
      const cost=round2(Number(line.costoUnitario))
      const nextStock=roundQ(product.stock+quantity)
      const nextProduct={...product,stock:nextStock,costoPromedio:nextStock>0?round2((product.stock*product.costoPromedio+quantity*cost)/nextStock):cost,controlaLotes:product.controlaLotes||!!line.numeroLote,actualizadoEn:timestamp}
      stagedProducts.set(product.id,nextProduct); touchedProducts.add(product.id)
      const nextBalance:Balance=balance?{...balance,cantidad:roundQ(balance.cantidad+quantity),actualizadoEn:timestamp}:{id:id('stk'),empresaId:companyId,productoId:product.id,bodegaId:line.bodegaId,cantidad:quantity,actualizadoEn:timestamp}
      stagedBalances.set(nextBalance.id,nextBalance); touchedBalances.add(nextBalance.id)
      if(line.numeroLote) {
        const lot:Lot={id:id('lot'),empresaId:companyId,productoId:product.id,bodegaId:line.bodegaId,numeroLote:line.numeroLote.trim(),fechaCaducidad:line.fechaCaducidad!,cantidadInicial:quantity,cantidadDisponible:quantity,costoUnitario:cost,creadoEn:timestamp}
        stagedLots.set(lot.id,lot); touchedLots.add(lot.id)
      } else if(productLots.length) throw new Error('No se puede mezclar una recepción sin lote con existencias trazadas en la bodega.')
      const movement:Movement={id:id('mov'),empresaId:companyId,productoId:product.id,tipo:'entrada',cantidad:quantity,costoUnitario:cost,costoTotal:round2(quantity*cost),bodegaDestinoId:line.bodegaId,referencia:documentRef+' · línea '+(index+1),observacion:'Movimiento generado desde documento compra',creadoPor:input.creadoPor,fechaDocumento:input.fecha,creadoEn:timestamp}
      movements.push(movement)
    } else {
      if(product.controlaLotes&&!productLots.length) throw new Error('No existen lotes trazables para el producto '+product.id+'.')
      if(!balance||balance.cantidad<quantity) throw new Error('Stock insuficiente en la bodega para el producto '+product.id+'.')
      const lotTotal=roundQ(productLots.reduce((n,l)=>n+l.cantidadDisponible,0))
      if(productLots.length&&Math.abs(lotTotal-balance.cantidad)>0.0001) throw new Error('Los lotes no coinciden con las existencias del producto '+product.id+'.')
      let remaining=quantity
      let costTotal=0
      const eligible=productLots.filter(l=>l.cantidadDisponible>0&&l.fechaCaducidad>=timestamp.slice(0,10)).sort((a,b)=>a.fechaCaducidad.localeCompare(b.fechaCaducidad))
      if(productLots.length&&roundQ(eligible.reduce((n,l)=>n+l.cantidadDisponible,0))+0.0000001<quantity) throw new Error('Stock insuficiente en lotes vigentes FEFO para '+product.id+'.')
      for(const lot of eligible) {
        if(remaining<=0) break
        const take=Math.min(remaining,lot.cantidadDisponible)
        stagedLots.set(lot.id,{...lot,cantidadDisponible:roundQ(lot.cantidadDisponible-take)})
        touchedLots.add(lot.id); costTotal+=take*lot.costoUnitario; remaining=roundQ(remaining-take)
      }
      const cost=productLots.length?round2(costTotal/quantity):round2(product.costoPromedio)
      const nextProduct={...product,stock:roundQ(product.stock-quantity),actualizadoEn:timestamp}
      stagedProducts.set(product.id,nextProduct); touchedProducts.add(product.id)
      stagedBalances.set(balance.id,{...balance,cantidad:roundQ(balance.cantidad-quantity),actualizadoEn:timestamp}); touchedBalances.add(balance.id)
      movements.push({id:id('mov'),empresaId:companyId,productoId:product.id,tipo:'salida',cantidad:quantity,costoUnitario:cost,costoTotal:round2(quantity*cost),bodegaOrigenId:line.bodegaId,referencia:documentRef+' · línea '+(index+1),observacion:'Movimiento generado desde documento venta',creadoPor:input.creadoPor,fechaDocumento:input.fecha,creadoEn:timestamp})
    }
  }

  // Validar todos los balances y lotes que participaron en los cálculos, no solo los escritos.
  for(const productId of touchedProducts) {
    for(const row of balances.filter(b=>b.productoId===productId&&b.empresaId===companyId)) check('inventarioExistencias',row)
    for(const row of lots.filter(l=>l.productoId===productId&&l.empresaId===companyId)) check('inventarioLotes',row)
  }
  for(const productId of touchedProducts) {
    const old=products.find(p=>p.id===productId)
    check('inventarioProductos',old)
    put('inventarioProductos',stagedProducts.get(productId)!)
  }
  for(const balanceId of touchedBalances) {
    const old=balances.find(b=>b.id===balanceId)
    if(old) check('inventarioExistencias',old)
    else check('inventarioExistencias',undefined,balanceId)
    const next=stagedBalances.get(balanceId)!
    if(old) put('inventarioExistencias',next); else add('inventarioExistencias',next)
  }
  for(const lotId of touchedLots) {
    const old=lots.find(l=>l.id===lotId)
    if(old) { check('inventarioLotes',old); put('inventarioLotes',stagedLots.get(lotId)!) }
    else { check('inventarioLotes',undefined,lotId); add('inventarioLotes',stagedLots.get(lotId)!) }
  }
  for(const movement of movements) add('inventarioMovimientos',movement)
  const operation:Operation={id:'opinv-'+encodeURIComponent(companyId+':'+key),empresaId:companyId,documentoRef:documentRef,idempotencyKey:key,tipo:input.tipo,fecha:input.fecha,payloadHash,movimientosIds:movements.map(m=>m.id),creadoEn:timestamp}
  check('inventarioOperaciones',undefined,operation.id)
  add('inventarioOperaciones',operation)
  await sqliteInventoryCommit(operations,companyId)
  return {operation,duplicate:false,movements}
}
