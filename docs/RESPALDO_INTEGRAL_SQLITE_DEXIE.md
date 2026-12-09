# Respaldo integral de MakiPartner: SQLite + Dexie

## Hallazgo confirmado en la rama

MakiPartner mantiene dos almacenes locales distintos:

- **SQLite** (makipartner.db), gestionado por Electron en desktop_app/electron/database.cjs.
- **Dexie / IndexedDB** (MakiPartnerDB), gestionado por el renderer en desktop_app/src/db/database.ts, actualmente con esquema versión 11.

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

**Estado actual:** el formato binario cifrado está implementado y tiene pruebas unitarias con datos sintéticos. Todavía no está conectado a SQLite ni a Dexie reales. No genera aún un archivo integral desde la interfaz.
- Exportar Dexie desde el renderer, donde IndexedDB está disponible. `dexie-encrypted` se aplica al abrir la DB; verificar con pruebas que el export lee valores descifrados y que una restauración temporal los vuelve a cifrar correctamente.
- Crear copia SQLite consistente usando la API de backup de SQLite, no una copia simple del archivo activo mientras WAL está en uso. La base utiliza `better-sqlite3-multiple-ciphers` y ChaCha20 cuando se proporciona contraseña; hay que confirmar cómo conserva el cifrado la API de backup antes de integrarla. No asumir que el fallback `better-sqlite3` cifra.
- Reunir los componentes en un contenedor temporal, calcular hashes y verificarlo antes de guardarlo.



### Snapshot SQLite en memoria y carga del controlador

- Se añadió un adaptador de snapshot que usa `Database#serialize()`, valida el origen y consolida WAL antes de capturar. SQLite3 Multiple Ciphers no cifra bases `:memory:`, por lo que el snapshot se verifica en un archivo temporal con permisos restrictivos, conservando los bytes cifrados de la base original. El archivo temporal se abre con ChaCha20 y la misma clave, se ejecuta `integrity_check` y se elimina en un bloque `finally`. No se escribe una copia SQLite en claro. La prueba de integración valida lectura y cifrado del snapshot.
- El snapshot se mantiene en memoria para su empaquetado; durante la verificación se crea brevemente un archivo temporal que conserva el cifrado ChaCha20 original, con permisos restrictivos y eliminación garantizada. No se crea una copia SQLite en claro.
- Se eliminó el fallback silencioso a `better-sqlite3` sin cifrado. Si no está disponible `better-sqlite3-multiple-ciphers`, el inicio de la base debe fallar cerrado.
- Aún falta integrar el snapshot con Dexie, el contenedor AES-GCM, el diálogo de guardado y el proceso de restauración reversible.

### Verificación del mecanismo de backup SQLite

La documentación de `better-sqlite3-multiple-ciphers` indica que `.backup(destination)` crea un archivo SQLite regular. La discusión del mantenedor sobre bases cifradas advierte que el destino no queda cifrado automáticamente; la copia debe cifrarse antes de persistirla o exponerse. No se debe dejar una copia temporal en disco sin cifrar como solución intermedia.

Fuentes técnicas consultadas:
- API de `better-sqlite3-multiple-ciphers`: https://github.com/m4heshd/better-sqlite3-multiple-ciphers/blob/master/docs/api.md
- Discusión del mantenedor sobre `.backup()` y cifrado: https://github.com/m4heshd/better-sqlite3-multiple-ciphers/issues/46
- SQLite3 Multiple Ciphers, cifrado y cambio de clave: https://utelle.github.io/SQLite3MultipleCiphers/docs/features/feat_rekey/

**Decisión de implementación:** no integrar todavía `db.backup(tempPath)` en el flujo de usuario. Primero se debe validar un destino cifrado con el mismo esquema ChaCha20 o generar el snapshot en memoria y cifrarlo antes de escribirlo. La integración también debe validar `PRAGMA integrity_check` usando el esquema y clave correctos. El auto-backup actual sigue siendo únicamente SQLite y no sustituye el respaldo integral.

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
