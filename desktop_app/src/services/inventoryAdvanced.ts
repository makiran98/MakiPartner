import { db } from '../db/database'
import { registrarMovimiento, type InventoryMovement } from './inventoryService'

const makeId=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2)
const validIsoDate=(value:string)=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const [year,month,day]=value.split('-').map(Number);const date=new Date(Date.UTC(year,month-1,day));return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day}

export interface InventoryImportRow { sku:string; nombre:string; categoria:string; unidad:string; codigoBarras?:string; descripcion?:string; costoPromedio:number; precioVenta:number; stockMinimo:number; stockInicial?:number }
export function mapLegacyInventoryRows(rows:Array<{id?:string|number;nombre?:string;categoria?:string;cantidad?:number|string;precio_unitario?:number|string;proveedor?:string;ubicacion?:string}>):InventoryImportRow[]{
 if(!Array.isArray(rows)||!rows.length)throw new Error('No hay artículos activos en el inventario SQLite antiguo.')
 const mapped=rows.map((row,index)=>{const quantity=Number(row.cantidad||0);if(!Number.isFinite(quantity)||quantity<0)throw new Error('El artículo heredado '+(row.nombre||index+1)+' tiene una cantidad inválida.');const details=[row.proveedor?'Proveedor antiguo: '+row.proveedor:'',row.ubicacion?'Ubicación antigua: '+row.ubicacion:'',row.precio_unitario!==undefined?'Precio unitario legado sin clasificar: '+row.precio_unitario:''].filter(Boolean).join(' · ');return {sku:'LEGACY-'+String(row.id||index+1).trim().toUpperCase(),nombre:String(row.nombre||'').trim(),categoria:String(row.categoria||'Sin categoría'),unidad:'unidad',descripcion:details,costoPromedio:0,precioVenta:0,stockMinimo:0,stockInicial:quantity}})
 if(mapped.some(row=>!row.nombre))throw new Error('Hay artículos heredados sin nombre; corrígelos en el sistema anterior antes de migrar.')
 return mapped
}
export interface InventoryLot { id:string; empresaId:number; productoId:string; bodegaId:string; numeroLote:string; fechaCaducidad:string; cantidadInicial:number; cantidadDisponible:number; costoUnitario:number; creadoEn:string }
export interface InventoryAccountingConfig { id:string; empresaId:number; cuentaInventarioId:string; cuentaCostoVentasId:string; cuentaComprasId:string; activa:boolean; actualizadoEn:string }

export function parseInventoryCsv(source:string):InventoryImportRow[] {
  const text=source.replace(/^\uFEFF/,'').trim()
  if(!text) throw new Error('El archivo está vacío.')
  const first=text.split(/\r?\n/,1)[0]
  const delimiter=(first.match(/;/g)||[]).length>(first.match(/,/g)||[]).length?';':','
  const records:string[][]=[]; let row:string[]=[];let field='';let quoted=false
  for(let i=0;i<text.length;i++){
    const ch=text[i]
    if(ch==='"'&&quoted&&text[i+1]==='"'){field+='"';i++;continue}
    if(ch==='"'){quoted=!quoted;continue}
    if(ch===delimiter&&!quoted){row.push(field.trim());field='';continue}
    if((ch==='\n'||ch==='\r')&&!quoted){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(field.trim());if(row.some(x=>x!==''))records.push(row);row=[];field='';continue}
    field+=ch
  }
  if(quoted) throw new Error('El CSV contiene comillas sin cerrar.')
  row.push(field.trim());if(row.some(x=>x!==''))records.push(row)
  if(records.length<2) throw new Error('El CSV debe incluir encabezados y al menos un producto.')
  const norm=(v:string)=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[\s_-]+/g,'')
  const headers=records[0].map(norm)
  const index=(...names:string[])=>headers.findIndex(h=>names.includes(h))
  const required={sku:index('sku','codigo','codigointerno'),nombre:index('nombre','producto','descripcion'),categoria:index('categoria','familia'),unidad:index('unidad','um')}
  const stockIndex=index('stockinicial','existenciainicial','cantidadinicial')
  if(Object.values(required).some(i=>i<0)) throw new Error('Faltan columnas obligatorias: SKU, nombre, categoría y unidad.')
  const number=(raw:string,label:string,decimals=2)=>{let normalized=raw.trim().replace(/\s/g,'');if(normalized.includes(',')&&normalized.includes('.'))normalized=normalized.lastIndexOf(',')>normalized.lastIndexOf('.')?normalized.replace(/\./g,'').replace(',','.'):normalized.replace(/,/g,'');else if(normalized.includes(','))normalized=normalized.replace(',','.');const n=Number(normalized||0);if(!Number.isFinite(n)||n<0)throw new Error(label+' debe ser un número no negativo.');return Math.round(n*Math.pow(10,decimals))/Math.pow(10,decimals)}
  return records.slice(1).map((r,i)=>{
    const get=(n:number)=>n<0?'':r[n]||''
    const sku=get(required.sku).trim().toUpperCase(),nombre=get(required.nombre).trim(),categoria=get(required.categoria).trim(),unidad=get(required.unidad).trim()
    if(!sku||!nombre||!unidad)throw new Error('Fila '+(i+2)+': SKU, nombre y unidad son obligatorios.')
    return {sku,nombre,categoria,unidad,codigoBarras:get(index('codigobarras','barcode','ean')).trim()||undefined,descripcion:get(index('descripcion','observacion','notas')).trim()||undefined,costoPromedio:number(get(index('costopromedio','costo','costounitario')),'Costo fila '+(i+2)),precioVenta:number(get(index('precioventa','precio','pvp')),'Precio fila '+(i+2)),stockMinimo:number(get(index('stockminimo','minimo')),'Stock mínimo fila '+(i+2),4),stockInicial:number(get(stockIndex),'Stock inicial fila '+(i+2),4)}
  })
}

export async function importarProductosCsv(empresaId:number,rows:InventoryImportRow[],bodegaInicialId?:string) {
  if(!Number.isSafeInteger(empresaId)||empresaId<=0)throw new Error('Selecciona una empresa válida.')
  if(!rows.length)throw new Error('No hay productos para importar.')
  const needsOpeningStock=rows.some(row=>(row.stockInicial||0)>0)
  if(rows.some(row=>!Number.isFinite(row.stockInicial||0)||(row.stockInicial||0)<0))throw new Error('El stock inicial debe ser un número no negativo.')
  if(needsOpeningStock&&!bodegaInicialId)throw new Error('Selecciona la bodega donde se asignarán las existencias iniciales.')
  const skuSeen=new Set<string>(),barcodeSeen=new Set<string>()
  for(const row of rows){
    const sku=row.sku.trim().toUpperCase(),barcode=row.codigoBarras?.trim()
    if(skuSeen.has(sku))throw new Error('SKU repetido dentro del archivo: '+sku)
    skuSeen.add(sku)
    if(barcode){if(barcodeSeen.has(barcode))throw new Error('Código de barras repetido dentro del archivo: '+barcode);barcodeSeen.add(barcode)}
  }
  return db.transaction('rw',db.inventarioProductos,db.inventarioBodegas,db.inventarioMovimientos,db.inventarioExistencias,db.inventarioLotes,async()=>{
    if(needsOpeningStock){const warehouse=await db.inventarioBodegas.get(bodegaInicialId!);if(!warehouse||warehouse.empresaId!==empresaId||!warehouse.activo)throw new Error('La bodega inicial no pertenece a esta empresa o está inactiva.');}
    for(const row of rows){
      if(await db.inventarioProductos.where('[empresaId+sku]').equals([empresaId,row.sku.trim().toUpperCase()]).first())throw new Error('Ya existe el SKU '+row.sku+' en esta empresa. No se importó ningún producto.')
      if(row.codigoBarras&&await db.inventarioProductos.where('[empresaId+codigoBarras]').equals([empresaId,row.codigoBarras.trim()]).first())throw new Error('Ya existe el código de barras '+row.codigoBarras+' en esta empresa. No se importó ningún producto.')
    }
    const stamp=new Date().toISOString()
    const created=rows.map(row=>{const {stockInicial,...catalog}=row;return {...catalog,id:'prd-'+makeId(),empresaId,stock:0,activo:true,creadoEn:stamp,actualizadoEn:stamp}})
    await db.inventarioProductos.bulkAdd(created)
    for(let i=0;i<rows.length;i++){const opening=rows[i].stockInicial||0;if(opening>0)await registrarMovimiento({empresaId,productoId:created[i].id,tipo:'entrada',cantidad:opening,costoUnitario:rows[i].costoPromedio,bodegaDestinoId:bodegaInicialId,referencia:'MIGRACION-INICIAL-CSV',observacion:'Saldo inicial importado mediante migración asistida; validar contra inventario físico.'})}
    return rows.length
  })
}

export async function buscarProductoPorCodigo(empresaId:number,codigo:string) {
  if(!Number.isSafeInteger(empresaId)||empresaId<=0)throw new Error('Selecciona una empresa válida.')
  const value=codigo.trim()
  if(!value)return undefined
  return db.inventarioProductos.where('[empresaId+codigoBarras]').equals([empresaId,value]).first()
}

export async function recibirLote(input:{empresaId:number;productoId:string;bodegaId:string;numeroLote:string;fechaCaducidad:string;cantidad:number;costoUnitario:number;referencia?:string}) {
  if(!input.numeroLote.trim())throw new Error('El número de lote es obligatorio.')
  if(input.fechaCaducidad<new Date().toISOString().slice(0,10))throw new Error('No se puede recibir un lote con fecha de caducidad vencida.')
  if(!validIsoDate(input.fechaCaducidad))throw new Error('La fecha de caducidad no es válida.')
  if(!Number.isFinite(input.cantidad)||input.cantidad<=0||!Number.isFinite(input.costoUnitario)||input.costoUnitario<0)throw new Error('Cantidad o costo inválido.')
  return db.transaction('rw',db.inventarioLotes,db.inventarioProductos,db.inventarioBodegas,db.inventarioMovimientos,db.inventarioExistencias,async()=>{
    const duplicate=await db.inventarioLotes.where('[empresaId+productoId]').equals([input.empresaId,input.productoId]).filter(l=>l.bodegaId===input.bodegaId&&l.numeroLote===input.numeroLote.trim()).first()
    if(duplicate)throw new Error('Ese número de lote ya existe para el producto en esta bodega.')
    const movement=await registrarMovimiento({empresaId:input.empresaId,productoId:input.productoId,tipo:'entrada',cantidad:input.cantidad,costoUnitario:input.costoUnitario,bodegaDestinoId:input.bodegaId,referencia:input.referencia||input.numeroLote,observacion:'Recepción de lote '+input.numeroLote,allowLotManaged:true})
    const lot:InventoryLot={id:'lot-'+makeId(),empresaId:input.empresaId,productoId:input.productoId,bodegaId:input.bodegaId,numeroLote:input.numeroLote.trim(),fechaCaducidad:input.fechaCaducidad,cantidadInicial:input.cantidad,cantidadDisponible:input.cantidad,costoUnitario:input.costoUnitario,creadoEn:new Date().toISOString()}
    await db.inventarioLotes.add(lot)
    return {lot,movement:movement.movement}
  })
}

export async function despacharLotesFefo(input:{empresaId:number;productoId:string;bodegaId:string;cantidad:number;referencia?:string;creadoPor?:string}) {
  if(!Number.isFinite(input.cantidad)||input.cantidad<=0)throw new Error('La cantidad debe ser mayor que cero.')
  const result=await registrarMovimiento({empresaId:input.empresaId,productoId:input.productoId,tipo:'salida',cantidad:input.cantidad,bodegaOrigenId:input.bodegaId,referencia:input.referencia,observacion:'Despacho FEFO automático desde lotes vigentes.',creadoPor:input.creadoPor})
  return {movement:result.movement,allocations:result.lotAllocations}
}

export async function ajustarExistenciaLote(input:{empresaId:number;loteId:string;cantidadContada:number;referencia?:string}) {
  if(!Number.isSafeInteger(input.empresaId)||input.empresaId<=0)throw new Error('Selecciona una empresa válida.')
  if(!Number.isFinite(input.cantidadContada)||input.cantidadContada<0)throw new Error('La cantidad contada del lote debe ser un número no negativo.')
  const target=Math.round((input.cantidadContada+Number.EPSILON)*10000)/10000
  return db.transaction('rw',db.inventarioLotes,db.inventarioProductos,db.inventarioBodegas,db.inventarioMovimientos,db.inventarioExistencias,async()=>{
    const lot=await db.inventarioLotes.get(input.loteId)
    if(!lot||lot.empresaId!==input.empresaId)throw new Error('El lote no existe o no pertenece a esta empresa.')
    const product=await db.inventarioProductos.get(lot.productoId)
    const warehouse=await db.inventarioBodegas.get(lot.bodegaId)
    if(!product||product.empresaId!==input.empresaId||!product.activo)throw new Error('El producto del lote no existe o está inactivo.')
    if(!warehouse||warehouse.empresaId!==input.empresaId||!warehouse.activo)throw new Error('La bodega del lote no existe o está inactiva.')
    const stock=await db.inventarioExistencias.where('[empresaId+productoId+bodegaId]').equals([input.empresaId,lot.productoId,lot.bodegaId]).first()
    const warehouseBalance=stock?.cantidad||0
    const productBalances=(await db.inventarioExistencias.where('productoId').equals(lot.productoId).toArray()).filter(row=>row.empresaId===input.empresaId)
    const total= Math.round((productBalances.reduce((sum,row)=>sum+row.cantidad,0)+Number.EPSILON)*10000)/10000
    if(Math.abs(total-product.stock)>0.0001)throw new Error('El stock total del producto no coincide con sus bodegas. Ejecuta una revisión antes de ajustar lotes.')
    const warehouseLots=await db.inventarioLotes.where('[empresaId+productoId]').equals([input.empresaId,lot.productoId]).filter(row=>row.bodegaId===lot.bodegaId).toArray()
    const lotTotal=Math.round((warehouseLots.reduce((sum,row)=>sum+row.cantidadDisponible,0)+Number.EPSILON)*10000)/10000
    if(Math.abs(lotTotal-warehouseBalance)>0.0001)throw new Error('Las cantidades de los lotes no coinciden con las existencias de la bodega. No se aplicó el ajuste.')
    const delta=Math.round((target-lot.cantidadDisponible+Number.EPSILON)*10000)/10000
    if(delta===0)throw new Error('La cantidad contada coincide con el saldo del lote; no hay ajuste que registrar.')
    const timestamp=new Date().toISOString()
    const movement:InventoryMovement={id:'mov-'+makeId(),empresaId:input.empresaId,productoId:lot.productoId,tipo:'ajuste',cantidad:Math.abs(delta),costoUnitario:product.costoPromedio,costoTotal:Math.round(Math.abs(delta)*product.costoPromedio*100)/100,bodegaDestinoId:lot.bodegaId,referencia:input.referencia?.trim()||'AJUSTE-LOTE-'+lot.numeroLote,observacion:'Ajuste físico de lote '+lot.numeroLote+': '+lot.cantidadDisponible+' → '+target,fechaDocumento:timestamp.slice(0,10),creadoEn:timestamp}
    await db.inventarioLotes.put({...lot,cantidadDisponible:target})
    await db.inventarioExistencias.put({id:stock?.id||'stk-'+makeId(),empresaId:input.empresaId,productoId:lot.productoId,bodegaId:lot.bodegaId,cantidad:Math.round((warehouseBalance+delta+Number.EPSILON)*10000)/10000,actualizadoEn:timestamp})
    await db.inventarioProductos.put({...product,stock:Math.round((product.stock+delta+Number.EPSILON)*10000)/10000,actualizadoEn:timestamp})
    await db.inventarioMovimientos.add(movement)
    return {lot:{...lot,cantidadDisponible:target},movement}
  })
}

export async function listarLotes(empresaId:number,productoId?:string) {
  const rows=await db.inventarioLotes.where('empresaId').equals(empresaId).toArray()
  return rows.filter(l=>!productoId||l.productoId===productoId).sort((a,b)=>a.fechaCaducidad.localeCompare(b.fechaCaducidad))
}

export async function guardarConfiguracionContableInventario(input:{empresaId:number;cuentaInventarioId:string;cuentaCostoVentasId:string;cuentaComprasId:string}) {
  if(!Number.isSafeInteger(input.empresaId)||input.empresaId<=0)throw new Error('Selecciona una empresa válida.')
  const ids=[input.cuentaInventarioId,input.cuentaCostoVentasId,input.cuentaComprasId]
  if(ids.some(x=>!x))throw new Error('Selecciona las tres cuentas contables.')
  const accounts=await db.cuentasContables.toArray()
  const selected=ids.map(id=>accounts.find(a=>a.id===id&&String(a.empresaId)===String(input.empresaId)))
  if(selected.some(x=>!x))throw new Error('Las cuentas deben existir y pertenecer a la empresa seleccionada.')
  if(selected[0]!.tipo!=='activo'||selected[1]!.tipo!=='costo'||selected[2]!.tipo!=='pasivo')throw new Error('Inventario debe ser activo, costo de ventas debe ser costo y contrapartida de compras debe ser pasivo.')
  if(new Set(ids).size!==3)throw new Error('Selecciona tres cuentas contables diferentes.')
  const config:InventoryAccountingConfig={...input,id:'inv-account-'+input.empresaId,activa:true,actualizadoEn:new Date().toISOString()}
  await db.inventarioConfigContable.put(config)
  return config
}

export async function generarBorradorContableInventario(empresaId:number,movement:InventoryMovement,documentoRef:string) {
  if(!Number.isSafeInteger(empresaId)||empresaId<=0||movement.empresaId!==empresaId)throw new Error('El movimiento no pertenece a la empresa seleccionada.')
  if(!documentoRef.trim())throw new Error('La referencia documental es obligatoria.')
  const config=await db.inventarioConfigContable.get('inv-account-'+empresaId)
  if(!config?.activa)throw new Error('Configura las cuentas contables del inventario antes de generar el borrador.')
  const accounts=await db.cuentasContables.toArray()
  const inventory=accounts.find(a=>a.id===config.cuentaInventarioId&&String(a.empresaId)===String(empresaId))
  const cost=accounts.find(a=>a.id===config.cuentaCostoVentasId&&String(a.empresaId)===String(empresaId))
  const purchases=accounts.find(a=>a.id===config.cuentaComprasId&&String(a.empresaId)===String(empresaId))
  if(!inventory||!cost||!purchases)throw new Error('La configuración contable referencia cuentas inexistentes.')
  const amount=Math.round(movement.costoTotal*100)/100
  if(amount<=0)throw new Error('El movimiento no tiene valor contable para proponer un asiento.')
  const lines=movement.tipo==='salida'
    ? [{account:cost,debe:amount,haber:0},{account:inventory,debe:0,haber:amount}]
    : movement.tipo==='entrada'
      ? [{account:inventory,debe:amount,haber:0},{account:purchases,debe:0,haber:amount}]
      : []
  if(!lines.length)throw new Error('Solo se generan propuestas para entradas y salidas.')
  const journal={id:'asiento-inv-'+movement.id,empresaId:String(empresaId),fecha:movement.fechaDocumento||movement.creadoEn.slice(0,10),descripcion:'Borrador inventario '+movement.tipo+' · '+documentoRef,documentoRef,lineas:lines.map(x=>({cuentaId:String(x.account.id),cuentaCodigo:x.account.codigo,cuentaNombre:x.account.nombre,debe:x.debe,haber:x.haber})),total:amount,estado:'borrador' as const}
  const existing=await db.asientosContables.get(journal.id)
  if(existing)return existing
  await db.asientosContables.add(journal)
  return journal
}
