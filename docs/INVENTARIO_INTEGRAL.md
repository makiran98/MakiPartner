# Inventario integral de MakiPartner

## Alcance implementado

El inventario operativo utiliza Dexie/IndexedDB como fuente de datos del módulo y separa los datos por `empresaId`.

- `inventarioProductos`: catálogo con SKU, código de barras, unidad, costo promedio, precio de venta y stock mínimo.
- `inventarioBodegas`: bodegas de cada empresa.
- `inventarioExistencias`: saldo por producto y bodega.
- `inventarioMovimientos`: kardex append-only con entradas, salidas, ajustes y transferencias.
- `inventarioOperaciones`: registro de compras/ventas con clave idempotente y lista de movimientos generados.

## Reglas de movimientos

- Las entradas aumentan el stock de una bodega y recalculan costo promedio ponderado.
- Las salidas disminuyen el saldo de la bodega y el stock total; valorizan al costo promedio vigente.
- Los ajustes fijan la existencia contada en la bodega y actualizan el total por diferencia. Se permite ajustar a cero.
- Las transferencias disminuyen origen y aumentan destino sin cambiar el stock total.
- No se permite saldo negativo ni operar con producto/bodega de otra empresa.
- Las operaciones de documento se ejecutan en una transacción y se protegen con `[empresaId+idempotencyKey]`.

## Integración con compras y ventas

`registrarOperacionDocumento` es la interfaz de servicio para que el flujo de facturas/compras/ventas envíe líneas de producto confirmadas por el usuario. No debe inferirse el detalle de artículos desde el concepto general ni desde los totales de una factura. La pantalla actual de OCR no entrega líneas de producto estructuradas; hasta que ese flujo capture SKU, cantidad, bodega y costo/precio por línea, no se debe descontar stock automáticamente al guardar una factura.

## Integración contable

El servicio conserva costo promedio y valor de movimiento para permitir generar costo de ventas y variaciones de inventario. No crea asientos automáticos todavía: cada empresa debe mapear cuentas de inventario y costo de ventas, y el contador debe aprobar las reglas. No se deben asumir códigos de cuenta por categoría sin configuración explícita.

## Persistencia, cifrado, respaldo y sincronización

El esquema Dexie pasa a versión 13. Las cinco tablas operativas de inventario se agregan a la configuración de cifrado, al manifiesto de respaldo y a las listas de sincronización P2P. Los activos fijos nuevos quedan asociados a la empresa seleccionada. Los activos heredados sin empresa se excluyen de la vista por empresa y solo se muestra un contador, sin revelar sus nombres ni números de serie; requieren una migración administrativa controlada. La vista previa PDF/Excel se conecta directamente con los activos filtrados de esa empresa. La migración conserva las tablas antiguas de reportes y activos; no convierte automáticamente los reportes patrimoniales históricos en saldos de stock porque no contienen un historial fiable de movimientos ni bodega. La tabla SQLite `inventario` existente es un almacén legado global sin empresa ni bodega; su API de actualización se corrigió para usar columnas reales, pero esos registros requieren una migración asistida y asignación explícita de empresa/bodega antes de entrar al nuevo catálogo.

## Validación pendiente

- Ejecutar CI completo para la rama.
- Pruebas E2E de interfaz y migración desde bases existentes.
- Validar cifrado, respaldo y sincronización en dos dispositivos.
- Completar edición/archivo de productos, administración de bodegas y carga masiva con previsualización.
- Conectar el OCR/facturas a líneas de artículos y mapear cuentas contables por empresa.
- Validación funcional con usuario/contador antes de producción.
