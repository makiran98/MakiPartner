import { db } from '../db/database'

export type InventoryMovementType = 'entrada' | 'salida' | 'ajuste' | 'transferencia'
export interface InventoryProduct {
  id: string
  empresaId: number
  sku: string
  codigoBarras?: string
  nombre: string
  descripcion?: string
  categoria: string
  unidad: string
  costoPromedio: number
  precioVenta: number
  stock: number
  stockMinimo: number
  activo: boolean
  creadoEn: string
  actualizadoEn: string
}
export interface InventoryWarehouse {
  id: string
  empresaId: number
  nombre: string
  ubicacion?: string
  activo: boolean
  creadoEn: string
}
export interface InventoryStock { id: string; empresaId: number; productoId: string; bodegaId: string; cantidad: number; actualizadoEn: string }
export interface InventoryMovement {
  id: string
  empresaId: number
  productoId: string
  tipo: InventoryMovementType
  cantidad: number
  costoUnitario: number
  costoTotal: number
  bodegaOrigenId?: string
  bodegaDestinoId?: string
  referencia?: string
  observacion?: string
  creadoPor?: string
  creadoEn: string
}
export interface InventoryMovementInput {
  empresaId: number
  productoId: string
  tipo: InventoryMovementType
  cantidad: number
  costoUnitario?: number
  bodegaOrigenId?: string
  bodegaDestinoId?: string
  referencia?: string
  observacion?: string
  creadoPor?: string
}
const now = () => new Date().toISOString()
const id = (prefix: string) => `${prefix}-${globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2)}`
const validPositive = (n: number) => Number.isFinite(n) && n > 0
const money = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

function assertEmpresa(empresaId: number) {
  if (!Number.isSafeInteger(empresaId) || empresaId <= 0) throw new Error('Selecciona una empresa válida.')
}
function assertText(value: string, label: string) {
  if (!value.trim()) throw new Error(`${label} es obligatorio.`)
}

export async function crearBodega(input: Omit<InventoryWarehouse, 'id' | 'activo' | 'creadoEn'>) {
  assertEmpresa(input.empresaId); assertText(input.nombre, 'El nombre de la bodega')
  const existing = (await db.inventarioBodegas.where('empresaId').equals(input.empresaId).toArray()).find(row => row.nombre.trim().toLocaleLowerCase() === input.nombre.trim().toLocaleLowerCase())
  if (existing) throw new Error('Ya existe una bodega con ese nombre.')
  const warehouse: InventoryWarehouse = { ...input, nombre: input.nombre.trim(), id: id('bod'), activo: true, creadoEn: now() }
  await db.inventarioBodegas.add(warehouse)
  return warehouse
}

export async function crearProducto(input: Omit<InventoryProduct, 'id' | 'stock' | 'activo' | 'creadoEn' | 'actualizadoEn' | 'costoPromedio'> & { costoPromedio?: number }) {
  assertEmpresa(input.empresaId); assertText(input.nombre, 'El nombre'); assertText(input.sku, 'El SKU'); assertText(input.unidad, 'La unidad')
  if (!Number.isFinite(input.precioVenta) || input.precioVenta < 0 || !Number.isFinite(input.stockMinimo) || input.stockMinimo < 0 || (input.costoPromedio ?? 0) < 0) throw new Error('Los precios y el stock mínimo no pueden ser negativos.')
  const sku = input.sku.trim().toLocaleUpperCase()
  const existing = await db.inventarioProductos.where('[empresaId+sku]').equals([input.empresaId, sku]).first()
  if (existing) throw new Error('Ya existe un producto con ese SKU en esta empresa.')
  const product: InventoryProduct = { ...input, sku, id: id('prd'), stock: 0, costoPromedio: money(input.costoPromedio || 0), activo: true, creadoEn: now(), actualizadoEn: now() }
  await db.inventarioProductos.add(product)
  return product
}

export async function listarProductos(empresaId: number) {
  assertEmpresa(empresaId)
  return db.inventarioProductos.where('empresaId').equals(empresaId).toArray()
}
export async function listarMovimientos(empresaId: number, productoId?: string) {
  assertEmpresa(empresaId)
  const rows = await db.inventarioMovimientos.where('empresaId').equals(empresaId).toArray()
  return rows.filter(row => !productoId || row.productoId === productoId).sort((a,b) => b.creadoEn.localeCompare(a.creadoEn))
}
export async function registrarMovimiento(input: InventoryMovementInput) {
  assertEmpresa(input.empresaId)
  if (!Number.isFinite(input.cantidad) || (input.tipo === 'ajuste' ? input.cantidad < 0 : input.cantidad <= 0)) throw new Error('La cantidad debe ser válida y no negativa solo para ajustes.')
  if (input.costoUnitario !== undefined && (!Number.isFinite(input.costoUnitario) || input.costoUnitario < 0)) throw new Error('El costo unitario no puede ser negativo.')
  if ((input.tipo === 'entrada' || input.tipo === 'salida' || input.tipo === 'ajuste') && !input.bodegaDestinoId && !input.bodegaOrigenId) throw new Error('Selecciona la bodega donde se registra el movimiento.')
  if (input.tipo === 'transferencia' && (!input.bodegaOrigenId || !input.bodegaDestinoId || input.bodegaOrigenId === input.bodegaDestinoId)) throw new Error('Selecciona bodegas de origen y destino diferentes.')
  const result = await db.transaction('rw', db.inventarioProductos, db.inventarioBodegas, db.inventarioMovimientos, db.inventarioExistencias, async () => {
    const product = await db.inventarioProductos.get(input.productoId)
    if (!product || product.empresaId !== input.empresaId || !product.activo) throw new Error('El producto no existe o no pertenece a esta empresa.')
    const quantity = money(input.cantidad)
    const current = product.stock
    if ((input.tipo === 'salida' || input.tipo === 'transferencia') && current < quantity) throw new Error('Stock insuficiente para completar el movimiento.')
    if (input.tipo === 'ajuste' && !Number.isFinite(input.costoUnitario ?? 0)) throw new Error('El costo del ajuste no es válido.')
    let nextStock = current
    let nextCost = product.costoPromedio
    const unitCost = money(input.costoUnitario ?? product.costoPromedio)
    if (input.tipo === 'entrada') {
      nextStock += quantity
      nextCost = nextStock > 0 ? money(((current * product.costoPromedio) + (quantity * unitCost)) / nextStock) : unitCost
    } else if (input.tipo === 'salida') nextStock -= quantity
    else if (input.tipo === 'ajuste') nextStock = quantity
    if (input.tipo === 'transferencia') {
      const [from, to] = await Promise.all([db.inventarioBodegas.get(input.bodegaOrigenId!), db.inventarioBodegas.get(input.bodegaDestinoId!)])
      if (!from || !to || from.empresaId !== input.empresaId || to.empresaId !== input.empresaId || !from.activo || !to.activo) throw new Error('Las bodegas deben existir y pertenecer a la empresa.')
    }
    const movement: InventoryMovement = {
      id: id('mov'), empresaId: input.empresaId, productoId: product.id, tipo: input.tipo,
      cantidad, costoUnitario: unitCost, costoTotal: money(quantity * unitCost),
      bodegaOrigenId: input.bodegaOrigenId, bodegaDestinoId: input.bodegaDestinoId,
      referencia: input.referencia?.trim(), observacion: input.observacion?.trim(), creadoPor: input.creadoPor, creadoEn: now()
    }
    await db.inventarioProductos.put({ ...product, stock: nextStock, costoPromedio: nextCost, actualizadoEn: now() })
    await db.inventarioMovimientos.add(movement)
    return { product: { ...product, stock: nextStock, costoPromedio: nextCost }, movement }
  })
  return result
}
export async function productosBajoMinimo(empresaId: number) {
  const products = await listarProductos(empresaId)
  return products.filter(p => p.activo && p.stock <= p.stockMinimo)
}
