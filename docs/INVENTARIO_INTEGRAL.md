# Inventario integral de MakiPartner

## Alcance de la implementación

El inventario operativo usa Dexie/IndexedDB y separa las operaciones por `empresaId`. La pantalla integral incluye catálogo, bodegas, existencias, Kardex, documentos, activos fijos y herramientas avanzadas.

### Modelo de datos

- `inventarioProductos`: SKU, código de barras, categoría, unidad, costo promedio, precio de venta, stock mínimo, estado y marca persistente `controlaLotes`.
- `inventarioBodegas`: bodegas de la empresa.
- `inventarioExistencias`: saldo por producto y bodega.
- `inventarioMovimientos`: Kardex de entradas, salidas, ajustes y transferencias.
- `inventarioOperaciones`: compras/ventas con clave idempotente y lista de movimientos.
- `inventarioLotes`: lote, fecha de caducidad, bodega y saldo disponible.
- `inventarioConfigContable`: cuentas contables configuradas por empresa.
- `inventarioFacturasOCR`: cabeceras OCR confirmadas pendientes de asignación de productos o ya aplicadas.

## Los siete frentes solicitados

1. **OCR y facturas.** Al guardar un borrador OCR confirmado se envía su cabecera a la bandeja de inventario. No se infieren artículos ni cantidades desde el concepto o total. El usuario debe revisar el documento y asociar manualmente cada línea a producto, bodega, cantidad y costo (en compras). La aplicación de las líneas usa una clave idempotente por empresa/tipo/RUC/número de documento y evita duplicados en la base local. El OCR actual no extrae líneas de artículos estructuradas; la asignación sigue siendo manual. Hasta implementar una reserva distribuida, un mismo documento debe aplicarse desde un solo dispositivo antes de sincronizarlo.
2. **Integración contable.** Configuración por empresa de cuenta de inventario (activo), costo de ventas (costo) y contrapartida de proveedores (pasivo). Se pueden generar propuestas de asientos en estado borrador desde movimientos de entrada/salida. Nunca se asientan automáticamente; el contador debe validar la cuenta puente, impuestos, descuentos, devoluciones y tratamiento de cada operación. Si OCR ya generó un borrador de factura, no se deben asentar ambos borradores de compra sin revisar y evitar duplicar inventario/proveedores.
3. **Importación masiva.** Importador CSV con vista previa, validación de encabezados, SKU y código de barras duplicados, comillas y separadores decimales locales. El catálogo se importa sin inventar existencias. Si el archivo contiene stock inicial, la operación exige seleccionar una bodega de la empresa y crea movimientos de apertura trazables.
4. **Códigos de barras.** La pantalla acepta lectores USB/Bluetooth que emulan teclado y finalizan con Enter, búsqueda manual y lectura por cámara tras permiso del usuario cuando el entorno soporta BarcodeDetector. Si no está disponible, se mantiene el lector físico/manual como alternativa. La cámara debe probarse en equipos reales.
5. **Lotes y caducidad.** Las recepciones con lote actualizan stock y guardan fecha de caducidad. Todas las salidas de un producto lotificado consumen automáticamente los lotes vigentes con caducidad más próxima (FEFO); las ventas desde OCR/documentos también aplican esa regla. Las transferencias conservan número de lote y caducidad entre bodegas. Al recibir el primer lote, el producto queda marcado de forma persistente como lotificado. Desde entonces se bloquean entradas y ajustes genéricos, y también las salidas/transferencias si no hay lotes trazables en la bodega. No se puede activar el control por lotes si ya existe stock sin trazabilidad; primero debe agotarse o migrarse de forma controlada. Se incorpora ajuste por conteo físico de lote: valida que el stock del producto, la bodega y la suma de lotes coincidan antes de modificar; actualiza lote, existencia y stock global en una transacción y registra la diferencia en Kardex. Los lotes vencidos no se despachan.
6. **Migración heredada.** No se asigna automáticamente el inventario SQLite global a una empresa o bodega. La pantalla de herramientas puede leer los artículos activos de la tabla SQLite antigua mediante el puente local de Electron y mostrarlos en previsualización. Se genera un SKU LEGACY a partir del identificador, se conserva proveedor/ubicación como nota y no se clasifica automáticamente el antiguo precio unitario como costo o venta (ambos quedan en cero para revisión). Al confirmar, se exige la empresa activa y una bodega destino explícita para los saldos iniciales. También admite CSV con SKU, nombre, categoría, unidad, costo, precio, mínimo y stock inicial. La migración debe conciliarse contra un conteo físico y respaldo previo; los registros archivados del SQLite antiguo no entran en la carga actual.
7. **Pruebas y despliegue.** Se agregaron pruebas de servicio para CSV, importación atómica, apertura con bodega explícita y FEFO, además de CI para build y sincronización. Aún se deben ejecutar E2E de interfaz, prueba de migración con copias reales, restauración de respaldo y sincronización entre dos dispositivos. La restauración Dexie sigue bloqueada en el servicio de respaldo hasta validar el ciclo seguro de descifrado/recifrado. La exportación SQLite valida que el checkpoint WAL termine correctamente antes de copiar el archivo. CI no sustituye estas pruebas físicas.

## Reglas de movimientos

- Entradas recalculan costo promedio ponderado; salidas valorizan al costo promedio vigente.
- Ajustes fijan la existencia contada en la bodega; se permite ajustar a cero.
- Transferencias disminuyen origen y aumentan destino sin cambiar el stock total.
- No se permite saldo negativo ni operar con producto/bodega de otra empresa.
- Los documentos de compra/venta se procesan en transacción y con clave idempotente.
- Las cantidades operativas admiten hasta cuatro decimales y los valores monetarios se redondean a centavos.

## Persistencia, cifrado y sincronización

Archivero conserva Dexie versión 12 e Inventario agrega las migraciones 13–16. El respaldo Dexie y el manifiesto del contenedor se alinean a la versión 16. Las ocho tablas de Inventario se incluyen en cifrado, respaldo y sincronización P2P. El contenedor actual incluye SQLite y Dexie, no adjuntos externos; la restauración Dexie permanece bloqueada porque el ciclo de importación raw todavía no supera la verificación de descifrado. Los registros de OCR pueden contener datos comerciales; la sincronización debe hacerse solo entre dispositivos autorizados de la empresa. Los activos fijos nuevos quedan asociados a la empresa seleccionada; los heredados sin empresa no se muestran en vistas por empresa y requieren migración administrativa.

## Límites que siguen abiertos

- No se ha probado la migración desde una base SQLite real del cliente ni el proceso de exportación administrativa del SQLite legado a CSV.
- No se ha realizado prueba física con lector de códigos, impresora o escáner.
- No se ha validado el circuito contable con el contador ni configurado cuentas reales.
- No se ha probado la restauración completa ni el intercambio P2P en dos dispositivos.
- No se debe declarar el módulo listo para producción hasta aprobar esos puntos y las pruebas E2E.
