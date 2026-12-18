/**
 * Fachada de compatibilidad para migrar Inventario por etapas.
 *
 * Conserva los nombres públicos del servicio Dexie, pero delega las
 * operaciones al motor SQLite. No se conecta todavía a la UI activa:
 * primero deben pasar CI y las pruebas de paridad de los flujos.
 */
import type { SqliteInventoryProduct, SqliteInventoryWarehouse } from './inventorySqliteCrudService'
import type { SqliteMovementInput } from './inventorySqliteMovementService'
import type { SqliteDocumentInput } from './inventorySqliteDocumentService'

export type InventoryMovementType = 'entrada' | 'salida' | 'ajuste' | 'transferencia'
export type InventoryProduct = SqliteInventoryProduct
export type InventoryWarehouse = SqliteInventoryWarehouse
export type InventoryMovementInput = SqliteMovementInput
export type InventoryDocumentLine = SqliteDocumentInput['lineas'][number]
export type InventoryStock = {
  id: string
  empresaId: number
  productoId: string
  bodegaId: string
  cantidad: number
  actualizadoEn: string
}
export type InventoryMovement = {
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
  fechaDocumento?: string
  creadoEn: string
}
export type InventoryDocumentOperation = {
  id: string
  empresaId: number
  documentoRef: string
  idempotencyKey: string
  tipo: 'compra' | 'venta'
  fecha: string
  payloadHash: string
  movimientosIds: string[]
  creadoEn: string
}

export {
  crearBodegaSQLite as crearBodega,
  actualizarBodegaSQLite as actualizarBodega,
  desactivarBodegaSQLite as desactivarBodega,
  crearProductoSQLite as crearProducto,
  actualizarProductoSQLite as actualizarProducto,
  desactivarProductoSQLite as desactivarProducto,
  listarProductosSQLite as listarProductos,
  listarBodegasSQLite as listarBodegas,
  listarMovimientosSQLite as listarMovimientos,
  listarExistenciasSQLite as listarExistencias,
  productosBajoMinimoSQLite as productosBajoMinimo,
} from './inventorySqliteCrudService'

export { registrarMovimientoSQLite as registrarMovimiento } from './inventorySqliteMovementService'
export { registrarOperacionDocumentoSQLite as registrarOperacionDocumento } from './inventorySqliteDocumentService'

export { migrarInventarioEmpresaSQLite } from './inventorySqliteMigrationService'
