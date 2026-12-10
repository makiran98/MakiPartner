import { beforeEach, describe, expect, it } from 'vitest'
import 'fake-indexeddb/auto'
import { db } from '../db/database'
import { actualizarProducto, crearBodega, crearProducto, desactivarProducto, listarExistencias, listarMovimientos, productosBajoMinimo, registrarMovimiento, registrarOperacionDocumento } from './inventoryService'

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
  it('allows zero-stock adjustment without creating negative balances', async () => {
    const p = await crearProducto({ empresaId: 1, sku: 'D1', nombre: 'Ajustable', categoria: '', unidad: 'u', precioVenta: 1, stockMinimo: 0 })
    const warehouse = await crearBodega({ empresaId: 1, nombre: 'Conteo' })
    await registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'entrada', cantidad: 3, bodegaDestinoId: warehouse.id, costoUnitario: 2 })
    await registrarMovimiento({ empresaId: 1, productoId: p.id, tipo: 'ajuste', cantidad: 0, bodegaDestinoId: warehouse.id })
    expect((await db.inventarioProductos.get(p.id))?.stock).toBe(0)
    expect((await listarExistencias(1, p.id))[0].cantidad).toBe(0)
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
