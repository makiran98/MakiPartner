import { beforeEach, describe, expect, it } from 'vitest'
import 'fake-indexeddb/auto'
import { db } from '../db/database'
import { actualizarBodega, actualizarProducto, crearBodega, crearProducto, desactivarBodega, desactivarProducto, listarExistencias, listarMovimientos, productosBajoMinimo, registrarMovimiento, registrarOperacionDocumento } from './inventoryService'

describe('inventoryService', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
  })
  it('creates company-scoped products and prevents duplicate SKUs', async () => {
    const p = await crearProducto({ empresaId: 1, sku: 'sku-1', nombre: 'Arroz', categoria: 'Alimentos', unidad: 'kg', precioVenta: 2, stockMinimo: 5 })
    expect(p.stock).toBe(0)
    await expect(crearProducto({ empresaId: 1, sku: 'SKU-1', nombre: 'Duplicado', categoria: '', unidad: 'u', precioVenta: 1, stockMinimo: 0 })).rejects.toThrow('SKU')
    await expect(crearProducto({ empresaId: 2, sku: 'SKU-1', nombre: 'Otro cliente', categoria: '', unidad: 'u', precioVenta: 1, stockMinimo: 0 })).resolves.toBeTruthy()
  })
  it('supports product maintenance and prevents archiving stock with balances', async () => {
    const p = await crearProducto({ empresaId: 1, sku: 'EDIT-1', nombre: 'Inicial', categoria: '', unidad: 'u', precioVenta: 1, stockMinimo: 0 })
    const warehouse = await crearBodega({ empresaId: 1, nombre: 'Edición' })
    await registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'entrada', cantidad: 1, bodegaDestinoId: warehouse.id, costoUnitario: 1 })
    await expect(desactivarProducto(1, p.id)).rejects.toThrow('conserva existencias')
    await actualizarProducto(1, p.id, { sku: 'EDIT-2', nombre: 'Actualizado' })
    await registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'salida', cantidad: 1, bodegaOrigenId: warehouse.id })
    await desactivarProducto(1, p.id)
    expect((await db.inventarioProductos.get(p.id))?.activo).toBe(false)
  })
  it('supports warehouse rename and archive only when empty', async () => {
    const p = await crearProducto({ empresaId: 1, sku: 'WH1', nombre: 'Producto', categoria: '', unidad: 'u', precioVenta: 1, stockMinimo: 0 })
    const warehouse = await crearBodega({ empresaId: 1, nombre: 'Bodega Uno' })
    await registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'entrada', cantidad: 2, bodegaDestinoId: warehouse.id, costoUnitario: 1 })
    await expect(desactivarBodega(1, warehouse.id)).rejects.toThrow('conserva existencias')
    await registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'salida', cantidad: 2, bodegaOrigenId: warehouse.id })
    const renamed = await actualizarBodega(1, warehouse.id, { nombre: 'Bodega Nueva' })
    expect(renamed.nombre).toBe('Bodega Nueva')
    await desactivarBodega(1, warehouse.id)
    expect((await db.inventarioBodegas.get(warehouse.id))?.activo).toBe(false)
  })
  it('rejects duplicate warehouse names regardless of case', async () => {
    await crearBodega({ empresaId: 1, nombre: 'Bodega Central' })
    await expect(crearBodega({ empresaId: 1, nombre: 'bodega central' })).rejects.toThrow('Ya existe una bodega')
  })
  it('preserves fractional quantities to four decimal places', async () => {
    const p = await crearProducto({ empresaId: 1, sku: 'F1', nombre: 'Granel', categoria: '', unidad: 'kg', precioVenta: 1, stockMinimo: 0 })
    const warehouse = await crearBodega({ empresaId: 1, nombre: 'Granel' })
    await registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'entrada', cantidad: 1.2345, costoUnitario: 1, bodegaDestinoId: warehouse.id })
    await registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'salida', cantidad: 0.2345, bodegaOrigenId: warehouse.id })
    expect((await db.inventarioProductos.get(p.id))?.stock).toBe(1)
  })
  it('records entries, calculates weighted average cost and rejects negative stock atomically', async () => {
    const p = await crearProducto({ empresaId: 1, sku: 'A1', nombre: 'Producto', categoria: '', unidad: 'u', precioVenta: 10, stockMinimo: 2 })
    const warehouse = await crearBodega({ empresaId: 1, nombre: 'Principal' })
    await registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'entrada', cantidad: 10, costoUnitario: 2, bodegaDestinoId: warehouse.id })
    await registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'entrada', cantidad: 10, costoUnitario: 4, bodegaDestinoId: warehouse.id })
    const [updated] = await db.inventarioProductos.where('id').equals(p.id).toArray()
    expect(updated.stock).toBe(20)
    expect(updated.costoPromedio).toBe(3)
    await expect(registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'salida', cantidad: 21, bodegaOrigenId: warehouse.id })).rejects.toThrow('Stock insuficiente')
    expect((await db.inventarioMovimientos.where('productoId').equals(p.id).count())).toBe(2)
  })
  it('validates transfers and keeps movement history immutable', async () => {
    const p = await crearProducto({ empresaId: 1, sku: 'B1', nombre: 'Producto', categoria: '', unidad: 'u', precioVenta: 10, stockMinimo: 1 })
    const a = await crearBodega({ empresaId: 1, nombre: 'Principal' })
    const b = await crearBodega({ empresaId: 1, nombre: 'Secundaria' })
    await registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'entrada', cantidad: 4, bodegaDestinoId: a.id })
    await registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'transferencia', cantidad: 2, bodegaOrigenId: a.id, bodegaDestinoId: b.id })
    expect((await listarMovimientos(1, p.id)).map(x => x.tipo)).toEqual(['transferencia', 'entrada'])
    const balances = await listarExistencias(1, p.id)
    expect(balances.find(x => x.bodegaId === a.id)?.cantidad).toBe(2)
    expect(balances.find(x => x.bodegaId === b.id)?.cantidad).toBe(2)
    expect((await db.inventarioProductos.get(p.id))?.stock).toBe(4)
  })
  it('preserves lot identity, expiry and available quantity when transferring between warehouses', async () => {
    const p = await crearProducto({ empresaId: 1, sku: 'LOT-XFER', nombre: 'Producto por lote', categoria: '', unidad: 'u', precioVenta: 10, stockMinimo: 0 })
    const source = await crearBodega({ empresaId: 1, nombre: 'Origen' })
    const destination = await crearBodega({ empresaId: 1, nombre: 'Destino' })
    await registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'entrada', cantidad: 6, costoUnitario: 4, bodegaDestinoId: source.id, allowLotManaged: true })
    await db.inventarioLotes.add({ id: 'lot-transfer-1', empresaId: 1, productoId: p.id, bodegaId: source.id, numeroLote: 'LOTE-2027-A', fechaCaducidad: '2027-08-31', cantidadInicial: 6, cantidadDisponible: 6, costoUnitario: 4, creadoEn: '2026-12-11T00:00:00.000Z' })
    await registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'transferencia', cantidad: 4, bodegaOrigenId: source.id, bodegaDestinoId: destination.id })
    const sourceLot = await db.inventarioLotes.get('lot-transfer-1')
    const destinationLot = await db.inventarioLotes.where('[empresaId+productoId]').equals([1, p.id]).filter(lot => lot.bodegaId === destination.id).first()
    expect(sourceLot?.cantidadDisponible).toBe(2)
    expect(destinationLot).toMatchObject({ numeroLote: 'LOTE-2027-A', fechaCaducidad: '2027-08-31', cantidadInicial: 4, cantidadDisponible: 4, costoUnitario: 4 })
    expect((await db.inventarioProductos.get(p.id))?.stock).toBe(6)
  })
  it('blocks lot exits and transfers when lot balances do not reconcile with warehouse stock', async () => {
    const p = await crearProducto({ empresaId: 1, sku: 'LOT-MISMATCH', nombre: 'Producto con diferencia', categoria: '', unidad: 'u', precioVenta: 10, stockMinimo: 0 })
    const source = await crearBodega({ empresaId: 1, nombre: 'Origen con diferencia' })
    const destination = await crearBodega({ empresaId: 1, nombre: 'Destino con diferencia' })
    await registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'entrada', cantidad: 5, costoUnitario: 2, bodegaDestinoId: source.id, allowLotManaged: true })
    await db.inventarioLotes.add({ id: 'lot-mismatch', empresaId: 1, productoId: p.id, bodegaId: source.id, numeroLote: 'INCOMPLETO', fechaCaducidad: '2027-08-31', cantidadInicial: 4, cantidadDisponible: 4, costoUnitario: 2, creadoEn: '2026-12-11T00:00:00.000Z' })
    await expect(registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'salida', cantidad: 1, bodegaOrigenId: source.id })).rejects.toThrow('no coinciden con las existencias')
    await expect(registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'transferencia', cantidad: 1, bodegaOrigenId: source.id, bodegaDestinoId: destination.id })).rejects.toThrow('no coinciden con las existencias')
    expect((await db.inventarioLotes.get('lot-mismatch'))?.cantidadDisponible).toBe(4)
    expect((await db.inventarioProductos.get(p.id))?.stock).toBe(5)
    expect((await listarExistencias(1, p.id)).find(row => row.bodegaId === source.id)?.cantidad).toBe(5)
  })
  it('rejects transfers that would merge the same lot number with different expiry or cost', async () => {
    const p = await crearProducto({ empresaId: 1, sku: 'LOT-CONFLICT', nombre: 'Producto con lote incompatible', categoria: '', unidad: 'u', precioVenta: 10, stockMinimo: 0 })
    const source = await crearBodega({ empresaId: 1, nombre: 'Origen lote compatible' })
    const destination = await crearBodega({ empresaId: 1, nombre: 'Destino lote incompatible' })
    await registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'entrada', cantidad: 6, costoUnitario: 4, bodegaDestinoId: source.id, allowLotManaged: true })
    await registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'entrada', cantidad: 2, costoUnitario: 4, bodegaDestinoId: destination.id, allowLotManaged: true })
    await db.inventarioLotes.bulkAdd([
      { id: 'lot-source-conflict', empresaId: 1, productoId: p.id, bodegaId: source.id, numeroLote: 'LOTE-COMUN', fechaCaducidad: '2027-08-31', cantidadInicial: 6, cantidadDisponible: 6, costoUnitario: 4, creadoEn: '2026-12-11T00:00:00.000Z' },
      { id: 'lot-destination-conflict', empresaId: 1, productoId: p.id, bodegaId: destination.id, numeroLote: 'LOTE-COMUN', fechaCaducidad: '2027-09-30', cantidadInicial: 2, cantidadDisponible: 2, costoUnitario: 4, creadoEn: '2026-12-11T00:00:00.000Z' }
    ])
    await expect(registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'transferencia', cantidad: 1, bodegaOrigenId: source.id, bodegaDestinoId: destination.id })).rejects.toThrow('distinta caducidad o costo')
    expect((await db.inventarioLotes.get('lot-source-conflict'))?.cantidadDisponible).toBe(6)
    expect((await db.inventarioLotes.get('lot-destination-conflict'))?.cantidadDisponible).toBe(2)
    expect((await listarExistencias(1, p.id)).find(row => row.bodegaId === source.id)?.cantidad).toBe(6)
    expect((await listarExistencias(1, p.id)).find(row => row.bodegaId === destination.id)?.cantidad).toBe(2)
  })
  it('allocates sale quantities by FEFO and never consumes expired lots', async () => {
    const p = await crearProducto({ empresaId: 1, sku: 'FEFO-1', nombre: 'Producto perecible', categoria: '', unidad: 'u', precioVenta: 10, stockMinimo: 0 })
    const warehouse = await crearBodega({ empresaId: 1, nombre: 'Frío' })
    await registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'entrada', cantidad: 9, costoUnitario: 2, bodegaDestinoId: warehouse.id, allowLotManaged: true })
    await db.inventarioLotes.bulkAdd([
      { id: 'lot-expired', empresaId: 1, productoId: p.id, bodegaId: warehouse.id, numeroLote: 'VENCIDO', fechaCaducidad: '2026-12-10', cantidadInicial: 2, cantidadDisponible: 2, costoUnitario: 2, creadoEn: '2026-12-01T00:00:00.000Z' },
      { id: 'lot-first', empresaId: 1, productoId: p.id, bodegaId: warehouse.id, numeroLote: 'PRIMERO', fechaCaducidad: '2027-01-31', cantidadInicial: 3, cantidadDisponible: 3, costoUnitario: 2, creadoEn: '2026-12-02T00:00:00.000Z' },
      { id: 'lot-second', empresaId: 1, productoId: p.id, bodegaId: warehouse.id, numeroLote: 'SEGUNDO', fechaCaducidad: '2027-03-31', cantidadInicial: 4, cantidadDisponible: 4, costoUnitario: 2, creadoEn: '2026-12-03T00:00:00.000Z' }
    ])
    const result = await registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'salida', cantidad: 5, bodegaOrigenId: warehouse.id })
    expect(result.lotAllocations).toEqual([
      { loteId: 'lot-first', cantidad: 3 },
      { loteId: 'lot-second', cantidad: 2 }
    ])
    expect((await db.inventarioLotes.get('lot-expired'))?.cantidadDisponible).toBe(2)
    expect((await db.inventarioLotes.get('lot-first'))?.cantidadDisponible).toBe(0)
    expect((await db.inventarioLotes.get('lot-second'))?.cantidadDisponible).toBe(2)
    expect((await db.inventarioProductos.get(p.id))?.stock).toBe(4)
  })
  it('allows zero-stock adjustment without creating negative balances', async () => {
    const p = await crearProducto({ empresaId: 1, sku: 'D1', nombre: 'Ajustable', categoria: '', unidad: 'u', precioVenta: 1, stockMinimo: 0 })
    const warehouse = await crearBodega({ empresaId: 1, nombre: 'Conteo' })
    await registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'entrada', cantidad: 3, bodegaDestinoId: warehouse.id, costoUnitario: 2 })
    await registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'ajuste', cantidad: 0, bodegaDestinoId: warehouse.id })
    expect((await db.inventarioProductos.get(p.id))?.stock).toBe(0)
    expect((await listarExistencias(1, p.id))[0].cantidad).toBe(0)
  })
  it('requires a valid unit cost for every purchase document line', async () => {
    const p = await crearProducto({ empresaId: 1, sku: 'COST-1', nombre: 'Costo', categoria: '', unidad: 'u', precioVenta: 5, stockMinimo: 0 })
    const warehouse = await crearBodega({ empresaId: 1, nombre: 'Costo' })
    await expect(registrarOperacionDocumento({ empresaId: 1, documentoRef: 'RUC-001', idempotencyKey: 'cost-1', tipo: 'compra', fecha: '2026-12-10', lineas: [{ productoId: p.id, cantidad: 1, bodegaId: warehouse.id }] })).rejects.toThrow('costo unitario válido')
    expect((await db.inventarioProductos.get(p.id))?.stock).toBe(0)
  })
  it('posts purchase and sale documents once using an idempotency key', async () => {
    const p = await crearProducto({ empresaId: 1, sku: 'E1', nombre: 'Producto', categoria: '', unidad: 'u', precioVenta: 8, stockMinimo: 0 })
    const warehouse = await crearBodega({ empresaId: 1, nombre: 'Documentos' })
    const input = { empresaId: 1, documentoRef: '001-001-123', idempotencyKey: 'invoice-001', tipo: 'compra' as const, fecha: '2026-12-10', lineas: [{ productoId: p.id, cantidad: 5, bodegaId: warehouse.id, costoUnitario: 3 }] }
    const first = await registrarOperacionDocumento(input)
    const replay = await registrarOperacionDocumento(input)
    expect(first.duplicate).toBe(false)
    expect(replay.duplicate).toBe(true)
    await expect(registrarOperacionDocumento({ ...input, lineas: [{ productoId: p.id, cantidad: 4, bodegaId: warehouse.id, costoUnitario: 3 }] })).rejects.toThrow('clave idempotente')
    expect((await db.inventarioProductos.get(p.id))?.stock).toBe(5)
    await expect(registrarOperacionDocumento({ ...input, documentoRef: '001-001-124', idempotencyKey: 'sale-001', tipo: 'venta', lineas: [{ productoId: p.id, cantidad: 6, bodegaId: warehouse.id }] })).rejects.toThrow('Stock insuficiente')
    expect(await db.inventarioOperaciones.count()).toBe(1)
    expect((await db.inventarioProductos.get(p.id))?.stock).toBe(5)
  })
  it('flags low and zero stock', async () => {
    await crearProducto({ empresaId: 1, sku: 'C1', nombre: 'Producto', categoria: '', unidad: 'u', precioVenta: 0, stockMinimo: 0 })
    expect(await productosBajoMinimo(1)).toHaveLength(1)
  })
})
