/**
 * Motor de movimientos de Inventario sobre SQLite.
 *
 * Implementación paralela para validar paridad antes de cambiar el servicio
 * activo. Cada movimiento confirma productos, existencias, lotes e historial
 * en una sola transacción SQLite con comprobación optimista de snapshots.
 */
import {
  sqliteInventoryCommit,
  sqliteInventoryList,
  type InventoryBatchOperation,
  type InventoryStore,
} from './inventorySqliteRepository'

type MovementType = 'entrada' | 'salida' | 'ajuste' | 'transferencia'
type Product = {
  id: string; empresaId: number; stock: number; costoPromedio: number
  controlaLotes?: boolean; activo: boolean; actualizadoEn?: string
}
type Warehouse = { id: string; empresaId: number; activo: boolean }
type Balance = { id: string; empresaId: number; productoId: string; bodegaId: string; cantidad: number; actualizadoEn: string }
type Lot = {
  id: string; empresaId: number; productoId: string; bodegaId: string
  numeroLote: string; fechaCaducidad: string; cantidadInicial: number
  cantidadDisponible: number; costoUnitario: number; creadoEn: string
}
type Movement = {
  id: string; empresaId: number; productoId: string; tipo: MovementType
  cantidad: number; costoUnitario: number; costoTotal: number
  bodegaOrigenId?: string; bodegaDestinoId?: string; referencia?: string
  observacion?: string; creadoPor?: string; fechaDocumento?: string; creadoEn: string
}
export type SqliteMovementInput = {
  empresaId: number; productoId: string; tipo: MovementType; cantidad: number
  costoUnitario?: number; bodegaOrigenId?: string; bodegaDestinoId?: string
  referencia?: string; observacion?: string; creadoPor?: string
  fechaDocumento?: string; allowLotManaged?: boolean
}
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const roundQuantity = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000
const makeId = (prefix: string) => prefix + '-' + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2))
const timestamp = () => new Date().toISOString()
const assertCompany = (id: number) => {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Selecciona una empresa válida.')
}
const sameCompany = (row: { empresaId: number }, companyId: number) => Number(row.empresaId) === companyId

/**
 * Calcula y confirma un movimiento completo. No modifica Dexie ni activa
 * automáticamente esta ruta en la interfaz.
 */
export async function registrarMovimientoSQLite(input: SqliteMovementInput) {
  assertCompany(input.empresaId)
  if (!Number.isFinite(input.cantidad) || (input.tipo === 'ajuste' ? input.cantidad < 0 : input.cantidad <= 0)) {
    throw new Error('La cantidad debe ser mayor que cero; los ajustes admiten cero.')
  }
  if (input.costoUnitario !== undefined && (!Number.isFinite(input.costoUnitario) || input.costoUnitario < 0)) {
    throw new Error('El costo unitario no puede ser negativo.')
  }
  if (input.tipo === 'transferencia') {
    if (!input.bodegaOrigenId || !input.bodegaDestinoId || input.bodegaOrigenId === input.bodegaDestinoId) {
      throw new Error('Selecciona bodegas de origen y destino diferentes.')
    }
  } else if (!(input.tipo === 'salida' ? input.bodegaOrigenId : input.bodegaDestinoId)) {
    throw new Error('Selecciona una bodega para el movimiento.')
  }

  const companyId = input.empresaId
  const [products, warehouses, balances, lots] = await Promise.all([
    sqliteInventoryList<Product & Record<string, unknown>>('inventarioProductos', companyId),
    sqliteInventoryList<Warehouse & Record<string, unknown>>('inventarioBodegas', companyId),
    sqliteInventoryList<Balance & Record<string, unknown>>('inventarioExistencias', companyId),
    sqliteInventoryList<Lot & Record<string, unknown>>('inventarioLotes', companyId),
  ])
  const product = products.find(row => row.id === input.productoId && sameCompany(row, companyId))
  if (!product || !product.activo) throw new Error('El producto no existe o no pertenece a esta empresa.')
  const quantity = roundQuantity(input.cantidad)
  if (input.tipo !== 'ajuste' && quantity <= 0) throw new Error('La cantidad es menor a la precisión permitida de 0,0001.')
  const current = Number(product.stock)
  if (input.tipo === 'entrada' && product.controlaLotes && !input.allowLotManaged) {
    throw new Error('Este producto está controlado por lotes. Registra la recepción con número de lote y caducidad.')
  }
  if (input.tipo === 'entrada' && input.allowLotManaged && !product.controlaLotes && current > 0) {
    throw new Error('No puedes activar el control por lotes mientras exista stock sin trazabilidad. Agota o migra primero las existencias actuales.')
  }
  if (input.tipo === 'ajuste' && product.controlaLotes) {
    throw new Error('Este producto está controlado por lotes. Usa el conteo físico de lotes para ajustar sus existencias.')
  }

  const productBalances = balances.filter(row => sameCompany(row, companyId) && row.productoId === product.id)
  const warehouseTotal = roundQuantity(productBalances.reduce((sum, row) => sum + Number(row.cantidad), 0))
  if (Math.abs(warehouseTotal - current) > 0.0001) {
    throw new Error('El stock total no coincide con la suma de existencias por bodega. Ejecuta una revisión de inventario antes de continuar.')
  }

  const sourceId = input.tipo === 'salida' || input.tipo === 'transferencia' ? input.bodegaOrigenId! : input.bodegaDestinoId!
  const destinationId = input.tipo === 'transferencia' ? input.bodegaDestinoId! : sourceId
  const sourceWarehouse = warehouses.find(row => row.id === sourceId && sameCompany(row, companyId))
  const destinationWarehouse = warehouses.find(row => row.id === destinationId && sameCompany(row, companyId))
  if (!sourceWarehouse?.activo || !destinationWarehouse?.activo) {
    throw new Error('La bodega de origen/destino no existe o no pertenece a esta empresa.')
  }
  const source = productBalances.find(row => row.bodegaId === sourceId)
  if ((input.tipo === 'salida' || input.tipo === 'transferencia') && (!source || source.cantidad < quantity)) {
    throw new Error('Stock insuficiente en la bodega seleccionada.')
  }

  const productLots = lots.filter(lot => sameCompany(lot, companyId) && lot.productoId === product.id && lot.bodegaId === sourceId)
  if (product.controlaLotes && (input.tipo === 'salida' || input.tipo === 'transferencia') && !productLots.length) {
    throw new Error('No existen lotes trazables en la bodega seleccionada; se bloqueó la operación para evitar una salida sin trazabilidad.')
  }
  if ((input.tipo === 'salida' || input.tipo === 'transferencia') && productLots.length) {
    const lotTotal = roundQuantity(productLots.reduce((sum, lot) => sum + lot.cantidadDisponible, 0))
    if (Math.abs(lotTotal - (source?.cantidad || 0)) > 0.0001) {
      throw new Error('Las cantidades de los lotes no coinciden con las existencias de la bodega. No se aplicó la salida ni la transferencia.')
    }
  }
  if (input.tipo === 'entrada' && productLots.length && !input.allowLotManaged) {
    throw new Error('Este producto tiene trazabilidad por lotes en la bodega. Registra la recepción con número de lote y caducidad.')
  }
  if (input.tipo === 'ajuste' && productLots.length && !input.allowLotManaged) {
    throw new Error('Este producto está controlado por lotes. Los ajustes genéricos están bloqueados para conservar la trazabilidad.')
  }

  const operations: InventoryBatchOperation[] = []
  const checked = new Set<string>()
  const check = (store: InventoryStore, row: { id: string } | undefined, absentKey?: string) => {
    const recordKey = row?.id ?? absentKey
    if (!recordKey) throw new Error('SQLITE_RECORD_KEY_REQUIRED')
    const key = store + ':' + recordKey
    if (checked.has(key)) return
    checked.add(key)
    operations.push({ type: 'check', store, key: recordKey, expected: row ? row as unknown as Record<string, unknown> : null })
  }
  const put = (store: InventoryStore, row: object) => operations.push({ type: 'put', store, record: row as Record<string, unknown> })
  const add = (store: InventoryStore, row: object) => operations.push({ type: 'add', store, record: row as Record<string, unknown> })

  check('inventarioProductos', product)
  check('inventarioBodegas', sourceWarehouse)
  if (destinationWarehouse.id !== sourceWarehouse.id) check('inventarioBodegas', destinationWarehouse)
  for (const row of productBalances) check('inventarioExistencias', row)

  // Todos los lotes de la bodega participan en la decisión FEFO y se
  // comprueban para impedir confirmar contra un conjunto de lotes obsoleto.
  for (const lot of productLots) check('inventarioLotes', lot)
  const lotAllocations: { loteId: string; cantidad: number }[] = []
  const today = timestamp().slice(0, 10)
  const eligibleLots = productLots
    .filter(lot => lot.cantidadDisponible > 0 && lot.fechaCaducidad >= today)
    .sort((a, b) => a.fechaCaducidad.localeCompare(b.fechaCaducidad))
  if (input.tipo === 'salida' && productLots.length) {
    const available = eligibleLots.reduce((sum, lot) => sum + lot.cantidadDisponible, 0)
    if (available + 0.0000001 < quantity) throw new Error('Stock insuficiente en lotes vigentes para aplicar FEFO. Disponible: ' + available)
    let remaining = quantity
    for (const lot of eligibleLots) {
      if (remaining <= 0) break
      const take = Math.min(remaining, lot.cantidadDisponible)
      check('inventarioLotes', lot)
      put('inventarioLotes', { ...lot, cantidadDisponible: roundQuantity(lot.cantidadDisponible - take) })
      lotAllocations.push({ loteId: lot.id, cantidad: take })
      remaining = roundQuantity(remaining - take)
    }
  }

  if (input.tipo === 'transferencia' && productLots.length) {
    const available = eligibleLots.reduce((sum, lot) => sum + lot.cantidadDisponible, 0)
    if (available + 0.0000001 < quantity) throw new Error('No hay suficiente cantidad en lotes vigentes para transferir. Disponible: ' + available)
    let remaining = quantity
    for (const lot of eligibleLots) {
      if (remaining <= 0) break
      const take = Math.min(remaining, lot.cantidadDisponible)
      const targetLot = productLots.find(candidate =>
        candidate.bodegaId === destinationId && candidate.numeroLote === lot.numeroLote
      ) ?? lots.find(candidate =>
        sameCompany(candidate, companyId) && candidate.productoId === product.id &&
        candidate.bodegaId === destinationId && candidate.numeroLote === lot.numeroLote
      )
      if (targetLot && (targetLot.fechaCaducidad !== lot.fechaCaducidad || targetLot.costoUnitario !== lot.costoUnitario)) {
        throw new Error('El lote de destino tiene distinta caducidad o costo; no se puede fusionar la trazabilidad.')
      }
      check('inventarioLotes', lot)
      put('inventarioLotes', { ...lot, cantidadDisponible: roundQuantity(lot.cantidadDisponible - take) })
      if (targetLot) {
        check('inventarioLotes', targetLot)
        put('inventarioLotes', {
          ...targetLot, cantidadInicial: roundQuantity(targetLot.cantidadInicial + take),
          cantidadDisponible: roundQuantity(targetLot.cantidadDisponible + take),
        })
      } else {
        const created: Lot = {
          ...lot, id: makeId('lot'), bodegaId: destinationId,
          cantidadInicial: take, cantidadDisponible: take, creadoEn: timestamp(),
        }
        check('inventarioLotes', undefined, created.id)
        add('inventarioLotes', created)
      }
      lotAllocations.push({ loteId: lot.id, cantidad: take })
      remaining = roundQuantity(remaining - take)
    }
  }

  const unitCost = round2(input.tipo === 'entrada' ? (input.costoUnitario ?? product.costoPromedio) : product.costoPromedio)
  let nextStock = current
  let nextCost = product.costoPromedio
  if (input.tipo === 'entrada') {
    nextStock = current + quantity
    nextCost = nextStock > 0 ? round2((current * product.costoPromedio + quantity * unitCost) / nextStock) : unitCost
  }
  if (input.tipo === 'salida') nextStock = current - quantity
  if (input.tipo === 'ajuste') nextStock = current + quantity - (source?.cantidad || 0)

  const createdAt = timestamp()
  if (input.tipo === 'transferencia') {
    const target = productBalances.find(row => row.bodegaId === destinationId)
    if (source) put('inventarioExistencias', { ...source, cantidad: roundQuantity(source.cantidad - quantity), actualizadoEn: createdAt })
    if (target) {
      put('inventarioExistencias', { ...target, cantidad: roundQuantity(target.cantidad + quantity), actualizadoEn: createdAt })
    } else {
      const created: Balance = {
        id: makeId('stk'), empresaId: companyId, productoId: product.id,
        bodegaId: destinationId, cantidad: quantity, actualizadoEn: createdAt,
      }
      check('inventarioExistencias', undefined, created.id)
      add('inventarioExistencias', created)
    }
  } else {
    const nextLocation = input.tipo === 'entrada'
      ? roundQuantity((source?.cantidad || 0) + quantity)
      : input.tipo === 'salida'
        ? roundQuantity((source?.cantidad || 0) - quantity)
        : quantity
    if (source) put('inventarioExistencias', { ...source, cantidad: nextLocation, actualizadoEn: createdAt })
    else {
      const created: Balance = {
        id: makeId('stk'), empresaId: companyId, productoId: product.id,
        bodegaId: sourceId, cantidad: nextLocation, actualizadoEn: createdAt,
      }
      // La clave de la fila nueva debe reservarse en el batch para evitar
      // colisiones y mantener la comprobación optimista de ausencia.
      check('inventarioExistencias', undefined, created.id)
      add('inventarioExistencias', created)
    }
  }

  const movement: Movement = {
    id: makeId('mov'), empresaId: companyId, productoId: product.id, tipo: input.tipo,
    cantidad: quantity, costoUnitario: unitCost, costoTotal: round2(quantity * unitCost),
    bodegaOrigenId: input.tipo === 'salida' || input.tipo === 'transferencia' ? input.bodegaOrigenId : undefined,
    bodegaDestinoId: input.tipo === 'entrada' || input.tipo === 'ajuste' || input.tipo === 'transferencia' ? input.bodegaDestinoId : undefined,
    fechaDocumento: input.fechaDocumento || createdAt.slice(0, 10),
    referencia: input.referencia?.trim(), observacion: input.observacion?.trim(),
    creadoPor: input.creadoPor, creadoEn: createdAt,
  }
  put('inventarioProductos', {
    ...product, stock: roundQuantity(nextStock), costoPromedio: nextCost,
    controlaLotes: product.controlaLotes || (input.tipo === 'entrada' && !!input.allowLotManaged),
    actualizadoEn: createdAt,
  })
  add('inventarioMovimientos', movement)
  await sqliteInventoryCommit(operations, companyId)
  return {
    product: { ...product, stock: roundQuantity(nextStock), costoPromedio: nextCost },
    movement, lotAllocations,
  }
}
