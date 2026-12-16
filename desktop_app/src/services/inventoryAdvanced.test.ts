import { beforeEach, describe, expect, it } from 'vitest'
import 'fake-indexeddb/auto'
import { db } from '../db/database'
import { crearBodega, crearProducto, registrarOperacionDocumento } from './inventoryService'
import { ajustarExistenciaLote, despacharLotesFefo, importarProductosCsv, mapLegacyInventoryRows, parseInventoryCsv, recibirLote } from './inventoryAdvanced'

describe('inventoryAdvanced',()=>{
 beforeEach(async()=>{await db.delete();db.registerSchema();await db.open()})
 it('parses quoted CSV and localized decimal comma',()=>{
  const rows=parseInventoryCsv('SKU;Nombre;Categoría;Unidad;Costo;Precio venta\nA-1;"Arroz; premium";Alimentos;kg;1,25;1,80')
  expect(rows).toHaveLength(1)
  expect(rows[0].nombre).toBe('Arroz; premium')
  expect(rows[0].costoPromedio).toBe(1.25)
  expect(rows[0].precioVenta).toBe(1.8)
  const localized=parseInventoryCsv('SKU;Nombre;Categoría;Unidad;Costo;Precio venta\nB-2;Azúcar;Alimentos;kg;1.234,56;1.500,00')
  expect(localized[0].costoPromedio).toBe(1234.56)
  expect(localized[0].precioVenta).toBe(1500)
 })
 it('enforces unique OCR invoice identity within each company',async()=>{
  const record={id:'ocr-1',empresaId:1,numeroComprobante:'001-001-1',documentoRef:'1790000000001-001-001-1',tipo:'compra',fecha:'2026-12-10',total:10,estado:'pendiente'}
  await db.inventarioFacturasOCR.add(record)
  await expect(db.inventarioFacturasOCR.add({...record,id:'ocr-2'})).rejects.toThrow()
  await db.inventarioFacturasOCR.add({...record,id:'ocr-3',empresaId:2})
  expect(await db.inventarioFacturasOCR.count()).toBe(2)
 })
 it('maps legacy SQLite rows without guessing cost or assigning company/bodega',()=>{
  const rows=mapLegacyInventoryRows([{id:'old-1',nombre:'Papel',categoria:'Oficina',cantidad:7,precio_unitario:4.5,proveedor:'Proveedor X',ubicacion:'Estante A'}])
  expect(rows[0].sku).toBe('LEGACY-OLD-1')
  expect(rows[0].stockInicial).toBe(7)
  expect(rows[0].costoPromedio).toBe(0)
  expect(rows[0].precioVenta).toBe(0)
  expect(rows[0].descripcion).toContain('Proveedor X')
  expect(rows[0].descripcion).toContain('Precio unitario legado sin clasificar')
  expect(()=>mapLegacyInventoryRows([{nombre:'Sin cantidad',cantidad:-1}])).toThrow('cantidad inválida')
 })
 it('imports catalog atomically without creating stock and rejects duplicates',async()=>{
  const rows=parseInventoryCsv('SKU,Nombre,Categoría,Unidad,Costo,Precio venta\nA-1,Arroz,Alimentos,kg,1.25,1.80')
  expect(await importarProductosCsv(1,rows)).toBe(1)
  expect((await db.inventarioProductos.toArray())[0].stock).toBe(0)
  await expect(importarProductosCsv(1,rows)).rejects.toThrow('Ya existe el SKU')
  expect(await db.inventarioProductos.count()).toBe(1)
 })
 it('requires explicit warehouse assignment for imported opening balances',async()=>{
  const warehouse=await crearBodega({empresaId:1,nombre:'Migración'})
  const rows=parseInventoryCsv('SKU,Nombre,Categoría,Unidad,Costo,Precio venta,Stock inicial\nM-1,Producto,General,u,2.5,4,2.125')
  await expect(importarProductosCsv(1,rows)).rejects.toThrow('Selecciona la bodega')
  expect(await db.inventarioProductos.count()).toBe(0)
  await importarProductosCsv(1,rows,warehouse.id)
  const product=(await db.inventarioProductos.toArray())[0]
  expect(product.stock).toBe(2.125)
  expect((await db.inventarioExistencias.toArray())[0].bodegaId).toBe(warehouse.id)
 })
 it('transfers lot balances between warehouses without losing expiry traceability',async()=>{
  const product=await crearProducto({empresaId:1,sku:'LOT-XFER',nombre:'Producto',categoria:'',unidad:'u',precioVenta:2,stockMinimo:0})
  const origin=await crearBodega({empresaId:1,nombre:'Origen'}),target=await crearBodega({empresaId:1,nombre:'Destino'})
  await recibirLote({empresaId:1,productoId:product.id,bodegaId:origin.id,numeroLote:'T-1',fechaCaducidad:'2027-12-31',cantidad:4,costoUnitario:1})
  const {registrarMovimiento}=await import('./inventoryService')
  await registrarMovimiento({empresaId:1,productoId:product.id,tipo:'transferencia',cantidad:2,bodegaOrigenId:origin.id,bodegaDestinoId:target.id})
  const lots=await db.inventarioLotes.toArray()
  expect(lots.find(l=>l.bodegaId===origin.id)?.cantidadDisponible).toBe(2)
  expect(lots.find(l=>l.bodegaId===target.id)?.cantidadDisponible).toBe(2)
  expect((await db.inventarioProductos.get(product.id))?.stock).toBe(4)
 })
 it('maps purchase and sale invoice lines to lot receipts and FEFO stock exits idempotently',async()=>{
  const product=await crearProducto({empresaId:1,sku:'OCR-LOT',nombre:'Producto OCR',categoria:'',unidad:'u',precioVenta:3,stockMinimo:0})
  const warehouse=await crearBodega({empresaId:1,nombre:'OCR'})
  await registrarOperacionDocumento({empresaId:1,documentoRef:'1790000000001-001-001-000000001',idempotencyKey:'ocr-purchase-1',tipo:'compra',fecha:'2026-12-10',lineas:[{productoId:product.id,bodegaId:warehouse.id,cantidad:3,costoUnitario:1,numeroLote:'OCR-A',fechaCaducidad:'2027-12-31'}]})
  const sale={empresaId:1,documentoRef:'1790000000001-001-001-000000002',idempotencyKey:'ocr-sale-1',tipo:'venta' as const,fecha:'2026-12-10',lineas:[{productoId:product.id,bodegaId:warehouse.id,cantidad:2}]}
  await registrarOperacionDocumento(sale)
  await registrarOperacionDocumento(sale)
  const lot=(await db.inventarioLotes.toArray())[0]
  expect(lot.cantidadDisponible).toBe(1)
  expect((await db.inventarioProductos.get(product.id))?.stock).toBe(1)
 })
 it('adjusts a counted lot balance atomically and records the stock difference',async()=>{
  const product=await crearProducto({empresaId:1,sku:'LOT-ADJ',nombre:'Producto ajustable',categoria:'',unidad:'u',precioVenta:2,stockMinimo:0})
  const warehouse=await crearBodega({empresaId:1,nombre:'Ajuste'})
  const {lot}=await recibirLote({empresaId:1,productoId:product.id,bodegaId:warehouse.id,numeroLote:'COUNT-1',fechaCaducidad:'2027-12-31',cantidad:5,costoUnitario:1})
  const result=await ajustarExistenciaLote({empresaId:1,loteId:lot.id,cantidadContada:3,referencia:'CONTEO-FISICO-1'})
  expect(result.lot.cantidadDisponible).toBe(3)
  expect(result.movement.tipo).toBe('ajuste')
  expect(result.movement.cantidad).toBe(2)
  expect((await db.inventarioExistencias.toArray())[0].cantidad).toBe(3)
  expect((await db.inventarioProductos.get(product.id))?.stock).toBe(3)
  await expect(ajustarExistenciaLote({empresaId:1,loteId:lot.id,cantidadContada:-1})).rejects.toThrow('no negativo')
 })
 it('receives lots and dispatches FEFO without exceeding lot balance',async()=>{
  const product=await crearProducto({empresaId:1,sku:'LOT-1',nombre:'Producto',categoria:'',unidad:'u',precioVenta:2,stockMinimo:0})
  const warehouse=await crearBodega({empresaId:1,nombre:'Bodega'})
  await recibirLote({empresaId:1,productoId:product.id,bodegaId:warehouse.id,numeroLote:'LATE',fechaCaducidad:'2027-12-31',cantidad:5,costoUnitario:1})
  await recibirLote({empresaId:1,productoId:product.id,bodegaId:warehouse.id,numeroLote:'EARLY',fechaCaducidad:'2027-01-31',cantidad:3,costoUnitario:1.2})
  await expect(despacharLotesFefo({empresaId:1,productoId:product.id,bodegaId:warehouse.id,cantidad:9})).rejects.toThrow('Stock insuficiente en lotes vigentes')
  const result=await despacharLotesFefo({empresaId:1,productoId:product.id,bodegaId:warehouse.id,cantidad:4})
  expect(result.allocations[0].cantidad).toBe(3)
  expect((await db.inventarioLotes.get(result.allocations[0].loteId))?.cantidadDisponible).toBe(0)
  expect((await db.inventarioProductos.get(product.id))?.stock).toBe(4)
 })
})
