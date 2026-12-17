# Restauración integral V1 — diseño seguro y criterios de implementación

## Estado

**Diseño y contrato de seguridad; no habilita restauración en producción.** El IPC `db:restoreFullBackup` no debe registrarse hasta que todos los criterios de esta especificación tengan implementación y pruebas. La restauración Dexie permanece deshabilitada deliberadamente.

## Componentes que debe restaurar una copia completa

1. SQLite cifrado (archivo principal y estado WAL coherente).
2. IndexedDB `MakiPartnerDB` (Dexie, esquema compatible y ciphertext).
3. Documentos RRHH cifrados y su clave protegida por `safeStorage`.
4. Manifiesto y metadatos de versión, tamaños y SHA-256 ya autenticados por `openBackupContainer`.

RRHH es información confidencial. No se puede publicar, sincronizar por P2P ni restaurar fuera del ámbito local del despacho sin autorización del propietario.

## Invariantes no negociables

- Nunca escribir directamente sobre la base activa durante la validación.
- Nunca borrar ni recrear la base activa para “probar” una contraseña o formato.
- No interpretar un dump Dexie cifrado como datos en claro ni pasarlo por un middleware que pueda cifrarlo por segunda vez.
- No aceptar rutas, nombres de archivo o identificadores de destino desde el renderer.
- No restaurar una copia con versión/esquema incompatible, componentes ausentes, tamaños excesivos o hashes incorrectos.
- La restauración solo la puede iniciar una sesión local autenticada con rol `jefe`, desde el frame principal.
- Un fallo en cualquier componente debe conservar el conjunto anterior completo y dejar evidencia recuperable.
- La operación debe ser idempotente: repetir la recuperación después de un cierre inesperado no puede mezclar generaciones.

## Flujo requerido

### A. Preflight (solo lectura)

1. Abrir selector de archivo en proceso principal; el renderer no entrega rutas arbitrarias.
2. Leer el contenedor con límite de tamaño y autenticar AES-256-GCM.
3. Validar manifiesto, versión, fechas, tamaños y SHA-256 de cada componente.
4. Validar compatibilidad de esquema SQLite y Dexie antes de preparar destinos.
5. Validar que el respaldo RRHH puede descifrarse y que cada documento cumple límites, base64 canónico, metadata y alcance empresa/empleado.
6. Validar contraseña de cifrado SQLite en una conexión temporal y de solo lectura; nunca contra el archivo activo.
7. Mostrar al propietario un resumen del backup (fecha, versión y componentes) y pedir confirmación explícita antes de cualquier sustitución.

### B. Staging aislado

Crear un directorio aleatorio dentro de `app.getPath('userData')` con permisos restrictivos. No usar rutas contenidas en el backup.

- SQLite: escribir a un archivo temporal nuevo, abrirlo con el driver SQLCipher, comprobar integridad (`PRAGMA integrity_check`), foreign keys y esquema esperado. Cerrar todas las conexiones y verificar WAL/checkpoint.
- Dexie: crear una base temporal con nombre de staging aislado. Importar usando el middleware/ciphertext y la versión exacta validada. Comprobar todas las tablas, conteos, claves e índices; volver a leer registros de prueba después de cerrar y reabrir la base temporal. No apuntar al nombre `MakiPartnerDB` activo durante esta fase.
- RRHH: crear un árbol temporal con una clave temporal protegida por `safeStorage`; descifrar y validar todos los documentos, volver a cifrarlos con la clave de destino temporal y comprobar que cada archivo se puede volver a abrir. No mezclar la clave temporal con la clave RRHH activa.
- Escribir un manifiesto de staging con hash de cada salida y estado `prepared`; hacer flush/fsync de archivos y directorios cuando la plataforma lo permita.

Si una fase falla, eliminar exclusivamente el staging recién creado y dejar intactos los datos activos.

### C. Intercambio con diario recuperable

SQLite, IndexedDB y RRHH no comparten una transacción atómica. Por tanto, el intercambio debe usar un diario persistente con generaciones y compensación:

1. Adquirir un bloqueo exclusivo de restauración y detener escrituras de la aplicación.
2. Crear snapshot de recuperación de los tres componentes activos; verificarlo antes de seguir.
3. Escribir y sincronizar diario `prepared` con rutas internas generadas por la app, hashes y generación anterior/nueva.
4. Cerrar SQLite, Dexie y almacén RRHH; confirmar que no quedan handles abiertos.
5. Mover los destinos activos a una carpeta `previous/<transactionId>`; mover staging a destinos activos por componente, actualizando el diario después de cada paso.
6. Si cualquier movimiento falla, revertir en orden inverso usando el diario. Nunca borrar `previous` antes de validar todos los componentes nuevos.
7. Abrir de nuevo los tres componentes, comprobar que todos pertenecen a la misma generación y hacer lecturas de humo.
8. Marcar diario `committed`; solo entonces permitir escrituras y eliminar snapshots antiguos mediante una tarea de limpieza posterior.

### D. Recuperación tras caída

Al iniciar la aplicación, antes de abrir cualquier base:

- Si no existe diario, continuar normalmente.
- Si el diario está `prepared` o `swapping`, verificar rutas y hashes y restaurar la generación anterior completa.
- Si está `committed`, verificar generación nueva y completar limpieza diferida.
- Si los hashes no permiten decidir con seguridad, bloquear el acceso a datos y solicitar recuperación manual; nunca adivinar qué generación es válida.
- No abrir sesión ni permitir módulos parciales mientras exista una transacción sin resolver.

## Avance implementado en este PR

- `restoreStaging.cjs` prepara los tres componentes autenticados en un directorio temporal privado, genera manifiesto y SHA-256, y vuelve a verificar tamaños, archivos regulares y hashes. La eliminación está limitada al prefijo reservado de staging.
- `sqliteRestoreValidation.cjs` valida una copia temporal aislada del SQLite staged con el driver cifrado, contraseña, `integrity_check`, catálogo y `foreign_key_check`. No abre ni modifica la base activa.
- `validateRrhhBackupDocuments()` y `validateStagedRrhh()` verifican JSON, base64 canónico, firma del archivo, metadatos, tipo MIME, límites de tamaño y ámbito empresa/empleado sin escribir en el almacén RRHH ni usar su clave activa. `prepareEncryptedRrhhSnapshot()` crea una copia aislada cifrada con `safeStorage`, importa los documentos, los vuelve a exportar y compara su contenido; no toca la generación activa. `rrhhStagingSeal.cjs` añade `sealStagedRrhh()`: genera ese snapshot dentro del staging, reemplaza `rrhh.stage` por un descriptor sin contenido documental y actualiza el hash/tamaño del manifiesto; `validateSealedStagedRrhh()` vuelve a abrir el almacén temporal, descifra y valida todos los documentos y compara conteos/tamaño. El inventario SHA-256 de cada archivo del snapshot queda duplicado en el descriptor y en el manifiesto; la validación rechaza archivos alterados, añadidos, eliminados o enlaces simbólicos mediante `restoreTreeIntegrity.cjs`. `prepareRestoreStaging(decoded, userDataPath, { safeStorage })` ahora ejecuta ese sellado automáticamente cuando el proceso principal le entrega `safeStorage`; devuelve el manifiesto actualizado. `validatePreparedRestore(..., { safeStorage })` reconoce el descriptor cifrado y exige `safeStorage` para volver a validar el snapshot. Sin esa dependencia explícita se conserva el comportamiento legacy de preflight, por lo que el llamador de producción debe pasar siempre `safeStorage`. Las pruebas comprueban que el contenido PDF ya no aparece en `rrhh.stage` ni en los archivos `.rrhhd` en claro y que, si `safeStorage` no está disponible, el sellado falla sin alterar el payload original.
- `validateDexieBackupBytes()` ejecuta `peakImportFile` en modo lectura y compara formato, versión, nombre de base y conjunto exacto de tablas con el esquema Dexie abierto; además valida que los conteos declarados sean enteros seguros no negativos (no compara esos conteos con las filas actuales de la instalación). Esto es solo preflight estructural: no prueba todavía el descifrado de ciphertext histórico ni restaura IndexedDB.
- `restoreJournal.cjs` añade un diario persistente versionado con escritura atómica (archivo temporal, fsync y rename), permisos restrictivos, validación de formato y transiciones permitidas desde `prepared` hasta `committed`, `rolled_back` o `needs_recovery`. Permite descubrir transacciones no terminales al iniciar. Es una primitiva aislada: todavía no está conectada al intercambio real ni ejecuta rollback automático.
- Las pruebas cubren staging y preservación de datos activos, alteración de bytes, SQLite cifrado, RRHH inválido/aislamiento, snapshot RRHH cifrado, dumps Dexie vacíos/corruptos, importación sintética aislada de Dexie que compara byte por byte el ciphertext antes y después de importar sin middleware, transiciones/manipulación del diario y sellado/verificación del snapshot RRHH.

**Límite explícito:** la prueba Dexie es sintética y comprueba conservación exacta del ciphertext importado sin middleware; no prueba descifrado de respaldos históricos reales ni el ciclo de reabrirlos con el middleware en un navegador/Windows real. El sellado RRHH ya está conectado al helper de preparación cuando el proceso principal pasa `safeStorage`; el caller de producción todavía debe ser auditado para confirmar que usa esa opción. El snapshot cifrado y su descriptor están dentro del staging y el hash del descriptor queda en el manifiesto. Sigue pendiente incluir hashes/validación de árbol de archivos del snapshot cifrado en el manifiesto de staging, así como conectarlo al manifiesto/transacción de intercambio. También siguen pendientes crear/verificar el snapshot completo de la generación activa, conectar el diario al intercambio real, implementar rollback compensado y recuperación antes de abrir las bases. No se registra `db:restoreFullBackup` y no se debe anunciar restauración integral disponible.

## Contratos de implementación propuestos

- `validateFullBackupForRestore(containerBytes, password)`: solo autentica y valida; no escribe.
- `prepareFullRestore(stagedBackup, appContext)`: produce staging aislado y su manifiesto.
- `commitFullRestore(preparedRestore, appContext)`: requiere bloqueo exclusivo, snapshot previo y diario.
- `recoverInterruptedRestore(appContext)`: corre antes de inicializar bases.
- `db:restoreFullBackup`: solo se añade después de implementar y probar los cuatro contratos anteriores. La ruta del archivo se obtiene con `dialog.showOpenDialog` en main; el renderer no pasa rutas.
- Resultado IPC: devolver estado y metadatos no sensibles; nunca retornar contenido de SQLite, Dexie o documentos RRHH.

## Pruebas obligatorias antes de habilitar IPC

1. Contraseña incorrecta, tag GCM alterado, manifiesto truncado y hash incorrecto.
2. SQLite corrupto, clave SQLite incorrecta, WAL pendiente y esquema desconocido.
3. Dexie con tablas faltantes/adicionales, versión no soportada, ciphertext antiguo y ciphertext malformado.
4. RRHH con documento corrupto, base64 no canónico, metadata fuera de alcance, clave no disponible y archivo duplicado.
5. Inyección de fallo después de cada movimiento del intercambio; reiniciar y comprobar rollback a la generación anterior.
6. Caída del proceso entre cada actualización del diario; recuperación idempotente.
7. Restauración exitosa seguida de cierre/reapertura de la aplicación y lectura de los tres componentes.
8. Windows: rutas largas, archivos bloqueados, antivirus/permiso denegado, reinicio durante intercambio y espacio insuficiente.
9. Datos sintéticos multempresa: confirmar que las empresas y documentos permanecen aislados y que RRHH no se expone a P2P.
10. Nunca ejecutar estas pruebas sobre la base real del contador; usar copias anonimizadas y un entorno aislado.

## Criterio de cierre

La restauración V1 solo se considera terminada cuando el intercambio completo y la recuperación tras caída pasan en CI y una prueba física de Windows. Hasta entonces, exportación completa puede continuar disponible, pero importación/restauración integral debe permanecer bloqueada y claramente identificada como no disponible.
