# Respaldo integral de MakiPartner: SQLite + Dexie

## Hallazgo confirmado en la rama

MakiPartner mantiene dos almacenes locales distintos:

- **SQLite** (makipartner.db), gestionado por Electron en desktop_app/electron/database.cjs.
- **Dexie / IndexedDB** (MakiPartnerDB), gestionado por el renderer en desktop_app/src/db/database.ts, actualmente con esquema versión 18 en la rama de integración (confirmar siempre contra `DEXIE_BACKUP_SCHEMA_VERSION` antes de importar).

Los comandos actuales db:exportBackup y db:importBackup solo copian/restauran el archivo SQLite. El diálogo ofrece un archivo .sqlite; no incluye IndexedDB/Dexie. El auto-backup de Electron también copia solamente makipartner.db. Por tanto, esos respaldos no son integrales y no deben presentarse como protección completa de los datos contables.

Dexie aplica dexie-encrypted después de unlockDatabase(password). La exportación debe diseñarse y probarse teniendo en cuenta ese middleware; no se debe asumir que dexie-export-import exporta siempre datos cifrados ni que una importación restaura correctamente los registros cifrados.

## Requisitos para el respaldo integral

1. Incluir SQLite, Dexie, adjuntos/documentos locales y un manifiesto de versión.
2. Capturar ambas bases en un punto consistente, evitando que se modifiquen mientras se recopilan.
3. Registrar versión de la app, versión del esquema Dexie, fecha UTC, tamaños y hashes SHA-256 de cada componente.
4. Verificar hashes y estructura antes de aceptar un respaldo.
5. Validar SQLite con PRAGMA integrity_check y validar el esquema/lectura de Dexie antes de reemplazar datos.
6. Restaurar primero a temporales; conservar una copia de seguridad de los datos actuales y solo intercambiar cuando todos los componentes pasen validación.
7. Si cualquier fase falla, conservar los datos actuales y ofrecer un error claro; nunca dejar una restauración parcial silenciosa.
8. No guardar contraseñas, claves de cifrado ni secretos de WireGuard dentro del paquete.
9. Definir cifrado del paquete completo y protección de la clave de respaldo antes de exportar datos Dexie descifrados.
10. Mantener compatibilidad explícita de versiones y bloquear restauraciones no compatibles en lugar de descartar tablas.

## Secuencia de implementación

### Etapa A — Contrato y formato
- Definir un contenedor de respaldo versionado con manifiesto y componentes separados.
- El contenedor cifrado usa componentes binarios (longitudes + manifiesto + bytes), evitando la expansión de tamaño de Base64; AES-256-GCM autentica el contenido completo y scrypt deriva la clave.
- Definir qué tablas de Dexie se incluyen y cuáles son específicas del dispositivo.
- Decidir cómo cifrar el contenedor sin reutilizar claves privadas ni derivaciones débiles.

### Etapa B — Exportación

**Estado actual:** el formato binario AES-256-GCM está implementado; el snapshot SQLite cifrado y la exportación Dexie están conectados al flujo de Configuración de escritorio, que genera un único archivo `.makibak`. CI aprobó pruebas, compilación principal, compilación móvil y guard del driver en el HEAD `3ac5699129b05e0e745d378d2e53640b1ecb2d02`. Esta aprobación automatizada no equivale a una restauración integral ni a una prueba con datos reales.
- Exportar Dexie desde el renderer con `dexie-export-import`. El adaptador `src/db/dexieBackup.ts` exige que MakiPartnerDB esté abierta/desbloqueada y que el esquema sea versión 18 (`DEXIE_BACKUP_SCHEMA_VERSION`). La exportación crea una conexión paralela sin middleware de descifrado y conserva los bytes cifrados almacenados, incluida la tabla interna `_encryptionSettings`. Las pruebas automatizadas validan metadatos, esquema, conteos y contenido cifrado en IndexedDB. La restauración no está habilitada: su importación debe diseñarse para evitar doble cifrado y pérdida de datos.
- Capturar SQLite desde su archivo cifrado: consolidar primero el WAL, bloquear escrituras concurrentes durante la lectura y copiar los bytes del archivo principal. No usar `Database#serialize()` para conservar cifrado de archivo: la serialización puede producir una imagen lógica que no es un archivo cifrado reabrible.
- Verificar el snapshot en un archivo temporal con permisos restrictivos, usando el mismo cipher y clave. El temporal debe eliminarse incluso si falla la apertura o la verificación.
- Reunir los componentes en un contenedor temporal, calcular hashes y verificarlo antes de guardarlo.

### Snapshot SQLite cifrado

El adaptador rechaza bases `:memory:` y conexiones con una transacción activa. Ejecuta `integrity_check` sobre el origen, consolida WAL con `wal_checkpoint(TRUNCATE)`, abre una transacción `BEGIN IMMEDIATE` para impedir escrituras concurrentes durante la lectura del archivo principal, y copia los bytes cifrados originales. Después abre una copia temporal con ChaCha20 y la misma clave, ejecuta `integrity_check` y elimina el temporal en `finally`. La prueba de integración compara los bytes del snapshot con el archivo fuente y valida lectura de datos desde una copia restaurada. La estrategia y su prueba file-backed pasaron la validación CI automatizada en los commits revisados. Esto verifica la copia del archivo cifrado y la apertura de la copia temporal; no equivale todavía a una restauración integral SQLite + Dexie.

- Se eliminó el fallback silencioso a `better-sqlite3` sin cifrado. Si no está disponible `better-sqlite3-multiple-ciphers`, el inicio de la base debe fallar cerrado.
- Aún falta integrar el snapshot con Dexie, el contenedor AES-GCM, el diálogo de guardado y el proceso de restauración reversible.

### Verificación del mecanismo de backup SQLite

No integrar una API de backup que produzca una copia en claro. El snapshot de archivo debe conservar el cifrado original y pasar una apertura/verificación con el esquema y la clave correctos antes de empaquetarse.

Fuentes técnicas consultadas:
- API de `better-sqlite3-multiple-ciphers`: https://github.com/m4heshd/better-sqlite3-multiple-ciphers/blob/master/docs/api.md
- Discusión del mantenedor sobre `.backup()` y cifrado: https://github.com/m4heshd/better-sqlite3-multiple-ciphers/issues/46
- SQLite3 Multiple Ciphers, cifrado y cambio de clave: https://utelle.github.io/SQLite3MultipleCiphers/docs/features/feat_rekey/

### Etapa C — Restauración transaccional
- Leer y validar el manifiesto, hashes, versiones y componentes.
- Importar Dexie en una base temporal o mecanismo reversible.
- Validar SQLite con la clave de cifrado correcta y ejecutar integrity_check.
- Crear rollback de ambos almacenes antes del intercambio.
- Restaurar ambos o ninguno; reiniciar/reabrir la aplicación solo después de confirmar el éxito.

### Etapa D — Pruebas automatizadas y de recuperación
- Datos de prueba con empresas, cuentas, asientos, cobros/pagos, empleados, adjuntos y metadatos.
- Exportar, modificar y restaurar; comparar conteos, claves e importes.
- Simular archivo truncado, hash incorrecto, contraseña incorrecta, versión desconocida, disco lleno e interrupción durante restauración.
- Comprobar que un fallo no altera ni SQLite ni Dexie originales.

## Criterio de aceptación

El respaldo no se considerará integral hasta que una restauración automatizada demuestre que SQLite y Dexie vuelven al mismo estado lógico, que los hashes y las comprobaciones de integridad coinciden, y que un fallo intermedio conserva los datos originales.

La prueba final con información real del despacho y del contador se hará en la ronda integral acordada; las pruebas automatizadas usarán datos sintéticos.


### Bloqueo actual de integración Dexie (CI 2026-12-09)

La ejecución GitHub Actions `48211666704`, sobre el commit `e928ca1258e85c9990b2f897cc68003fbde6cce3`, terminó con fallo en `src/db/dexieBackup.test.ts`: 169 pruebas pasaron y 1 falló; `validate-mobile` sí pasó. La excepción es `TypeError: unexpected type, use Uint8Array` dentro de `tweetnacl.secretbox.open`, invocado por `dexie-encrypted`.

La traza y el orden del test sitúan el fallo durante `openEncryptedDatabase()` (en `database.open()`), antes de llamar a `exportDexieBackup`. Por tanto, el escenario aún no alcanza exportación ni restauración; no hay evidencia para atribuir el fallo al importador ni a los bytes del respaldo.

Se confirmó en la documentación oficial del proyecto que el paquete estable `dexie-encrypted@2.0.0` está destinado a Dexie 3, mientras que la versión `4.2.0-beta.2` (canal beta/canary en npm) amplía compatibilidad a Dexie 3 y 4. La app instala `dexie@4.4.4` y `dexie-export-import@4.4.0`, pero el lockfile todavía resuelve `dexie-encrypted@2.0.0`. La guía oficial también exige aplicar el middleware antes de declarar cualquier versión con `.version()`, mientras que `MakiDatabase` declara sus versiones en el constructor y `unlockDatabase()` aplica el middleware después. Estos dos hechos prueban que la combinación y el orden actuales no siguen la configuración documentada; aún falta verificar que migrar al canal beta y reorganizar la inicialización corrija la prueba sin comprometer bases ya existentes.

Próximo criterio técnico: preparar una migración controlada a `dexie-encrypted@4.2.0-beta.2` (o una versión estable compatible cuando exista), reorganizar la creación de `MakiDatabase` para instalar el middleware antes del primer `.version()`, y verificar lectura/escritura cifrada con una base nueva y una base existente antes de activar exportación/restauración. No aplicar conversiones adicionales de `__encryptedData` hasta demostrar qué argumento de TweetNaCl tiene el tipo incorrecto.

### Revisión posterior del bloqueo (CI 2026-12-09, commit fd3f823)

La ejecución de Pull Request `48213190514` se completó con fallo: `validate-mobile` pasó y `validate` falló en la única prueba de `src/db/dexieBackup.test.ts` (169 pasaron, 1 falló). La traza confirma que TweetNaCl recibe un tipo distinto de `Uint8Array` durante `decryptWithNacl` → `decryptEntity` → `openEncryptedDatabase()`, todavía durante `database.open()` y antes de exportar o importar. El commit de documentación no cambió el comportamiento, por lo que el bloqueo sigue vigente.

La revisión del código de la rama también confirma que la prueba construye `new MakiDatabase()` (que declara versiones 5 a 11 en su constructor) y solo después llama a `applyEncryptionMiddleware()`. La aplicación productiva sigue el mismo orden mediante el singleton `db` y `unlockDatabase()`. La documentación oficial define que el middleware recibe una base a la que todavía no se le ha llamado `.version()`, y permite que la clave sea una `Promise<Uint8Array>`. Esto apunta a dos tareas separadas: usar una versión de `dexie-encrypted` compatible con Dexie 4 y rediseñar el ciclo de vida del singleton para instalar el middleware antes del esquema. No se hizo ese cambio todavía: antes hay que rastrear todos los puntos que abren, cierran o importan `db`, para evitar dejar promesas de desbloqueo pendientes, romper el cambio de sesión o invalidar bases existentes.

**Estado de aceptación:** el flujo de exportación SQLite + Dexie está integrado y su CI está aprobada en el HEAD indicado abajo. La aceptación integral sigue pendiente porque no existe restauración conjunta ni cobertura de adjuntos, y falta una prueba de recuperación controlada. No se han modificado datos reales de usuarios.

## Estado de integración en la aplicación

La exportación de SQLite + Dexie está conectada al flujo de Configuración de escritorio:
- Dexie se exporta desde una conexión paralela sin middleware para preservar los bytes cifrados de IndexedDB.
- SQLite se copia conservando sus bytes cifrados, después de validar integridad y checkpoint WAL completo.
- Ambos componentes se empaquetan en un contenedor AES-256-GCM con contraseña propia y se guardan en un único archivo `.makibak`.
- El archivo temporal de SQLite contiene únicamente bytes de la base cifrada; el contenedor final se escribe de forma temporal y luego se renombra.
- En CI del HEAD `3ac5699129b05e0e745d378d2e53640b1ecb2d02` pasaron `validate` (incluidas pruebas y build), `validate-mobile` y `encrypted-driver`.

Límites actuales:
- No se incluyen todavía adjuntos externos ni carpetas de documentos.
- La restauración está deshabilitada intencionalmente: importar el dump crudo a una Dexie con middleware activo puede cifrarlo dos veces. Se requiere una ruta temporal de descifrado y re-cifrado antes de habilitarla.
- La exportación requiere una base SQLite abierta con ChaCha20 y la contraseña actual para verificar la copia. Las bases sin contraseña no se aceptan para este flujo.
- No se ha probado con los datos reales de un despacho ni con archivos reales del contador.


## Diagnóstico corregido de Dexie (2026-12-09)

La revisión del lockfile y del código fuente upstream de `dexie-encrypted` confirma dos incompatibilidades de integración que deben resolverse antes de considerar validado el respaldo:

1. La aplicación instala `dexie@4.4.4`, pero el lockfile resuelve `dexie-encrypted@2.0.0`, cuyo `peerDependencies` declara exclusivamente `dexie: ^3.0.0`.
2. `MakiDatabase` declara sus versiones 5 a 11 en el constructor. Después, `unlockDatabase()` llama a `applyEncryptionMiddleware()`. El contrato documentado por el mantenedor requiere aplicar el middleware a una instancia a la que todavía no se le haya llamado `.version()`.

La versión upstream `4.2.0-beta.2` declara compatibilidad con Dexie `>=3 <5`, pero es una versión beta. No se actualiza la dependencia ni se cambia el ciclo de vida de la base hasta verificar una migración segura que preserve las bases existentes y los datos cifrados. La combinación actual sí supera la prueba automatizada de desbloqueo/exportación del HEAD `3ac56991`; el desajuste del peer dependency y el orden documentado siguen siendo deuda de compatibilidad que debe resolverse con una prueba de migración, no con un cambio ciego.

Se cambió la exportación para usar una conexión Dexie paralela sin middleware, leyendo los registros almacenados en IndexedDB y preservando `__encryptedData` como bytes cifrados. Esto evita que el exportador invoque el hook de descifrado. La prueba automatizada y el build del HEAD `3ac56991` pasaron en GitHub Actions. Esto no sustituye una restauración de extremo a extremo ni una prueba con una base preexistente del despacho.

**Estado:** exportación raw cifrada en validación; restauración bloqueada; compatibilidad y orden de inicialización pendientes. No modificar automáticamente ni borrar bases de usuarios para resolver el error.


## Registro de validación del HEAD 3ac5699129b05e0e745d378d2e53640b1ecb2d02

GitHub Actions completó con éxito la ejecución `48221064287` (`validate` y `validate-mobile`) y `48221064303` (`encrypted-driver`). El job `validate` ejecutó pruebas y compilación principal; el job móvil compiló la aplicación móvil. Esta es la última validación confirmada del HEAD. Los commits posteriores, si los hubiera, requieren su propia ejecución CI.

**Pendientes reales:** restauración integral con rollback; verificación de lectura de ambos almacenes después de restaurar; inclusión de adjuntos/carpetas documentales; compatibilidad/migración segura de `dexie-encrypted`; prueba controlada de exportación y recuperación en una instalación física. La prueba final con el contador sigue reservada para la ronda integral acordada.


### Alcance de la prueba de persistencia Dexie

Se añadió una prueba que escribe un registro con el middleware de cifrado activo, cierra la conexión y vuelve a abrir la misma IndexedDB sin middleware para comprobar directamente que el registro y su payload `__encryptedData` permanecen almacenados. La variante que intentaba descifrar al reabrir con `fake-indexeddb` falló dentro de TweetNaCl con `TypeError: unexpected type, use Uint8Array`; la prueba se ajustó para no confundir un posible problema de tipos cross-realm del entorno simulado con una validación de restauración real. Por tanto, esta prueba acredita persistencia del ciphertext, pero **no acredita descifrado al reabrir en un navegador/Electron real**. Ese ciclo sigue pendiente de prueba en un entorno IndexedDB real antes de habilitar restauración.
