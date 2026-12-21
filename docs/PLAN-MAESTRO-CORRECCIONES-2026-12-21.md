# MakiPartner — plan maestro de correcciones y validación

**Fecha de corte:** 2026-12-21  
**Repositorio:** `makiran98/MakiPartner`  
**Rama de trabajo:** `feat/sqlite-progressive-migration-v1-rebased`  
**PR de trabajo:** #43 (abierta; no fusionada)  
**Commit base comprobado al iniciar:** `44b24b5e325e6224b2fb376d9240c7a455696604`

> Este documento sustituye como referencia operativa a los checkpoints y matrices anteriores. No hereda porcentajes ni estados que no hayan sido comprobados de nuevo en esta fecha.

## Objetivo

Dejar MakiPartner V1 como aplicación de escritorio local-first para contadores, con SQLite como persistencia objetivo, separación estricta de datos por empresa, operaciones contables verificables, documentos recuperables y sincronización segura. Los clientes de los contadores no son usuarios generales de la aplicación. No se incluye facturación electrónica ni despliegue Netlify; el calendario SRI gestiona obligaciones y alertas.

## Regla de ejecución

- Corregir código y pruebas; la documentación por sí sola no cierra hallazgos.
- Trabajar en paralelo en frentes independientes y coordinar contratos compartidos antes de integrar.
- Mantener una única rama de integración y consolidar el paquete validado en un solo commit final, sin sobrescribir cambios concurrentes.
- No eliminar Dexie de un módulo hasta demostrar migración idempotente, reconciliación de datos, rollback y ausencia de rutas activas en Electron. No dividir lecturas y escrituras entre SQLite y Dexie.
- No declarar un hallazgo cerrado solo porque compile: debe pasar la prueba específica y las pruebas de regresión correspondientes.
- No declarar auditoría completa mientras existan archivos, flujos o módulos sin inspección/pruebas suficientes.

## Frentes de corrección

1. **Seguridad de Electron e IPC:** validación de frame, sesión, rol y empresa; rutas de archivos; navegación externa; autenticación, licencias y secretos; P2P/WebSocket/MQTT.
2. **Persistencia y migración:** SQLite, esquema, scopes multiempresa, transacciones, normalización de IDs, migraciones y retirada controlada de Dexie.
3. **Contabilidad:** compras, ventas, cobros, pagos, asientos, impuestos, retenciones, balance, estados financieros y auditoría fiscal.
4. **Inventario:** productos, bodegas, existencias, lotes, movimientos, transferencias, importaciones e integración contable.
5. **Conciliación bancaria:** importación, normalización, matching, diferencias, OCR y pruebas con extractos anonimizados.
6. **Backup y restauración:** bundle completo, cifrado, integridad, staging, rollback y recuperación tras interrupción.
7. **Archivos y Archivero:** almacenamiento binario, indexación, permisos por empresa, integridad y recuperación.
8. **Recursos Humanos:** datos internos y de empresas clientes, permisos, nómina, adjuntos cifrados y restauración.
9. **Calendario tributario:** obligaciones por empresa, validación de datos, fechas, feriados, alertas y persistencia.
10. **P2P y continuidad:** autorización de dispositivos, sincronización SQLite, conflictos, reconexión, LAN/WireGuard y recuperación del equipo principal.
11. **Calidad transversal:** pruebas unitarias, integración, Electron empaquetado, Windows real, regresiones y observabilidad de errores.

## Registro de trabajo aplicado en esta fecha

### Autorización de IPC y protección de datos de pre-login

- Se incorporan wrappers reutilizables para exigir frame principal + sesión local vigente o sesión + rol autorizado.
- Los controles de servidor Chat/P2P, carpetas compartidas, Vigía Fiscal, escáner, Organizador y ajustes de energía/arranque exigen rol `jefe`.
- Los mensajes locales y la exportación PDF requieren una sesión activa.
- La consulta previa al login usa un endpoint separado que devuelve únicamente el rol. La consulta completa de ficha por correo conserva su contrato interno y ahora exige una sesión autenticada.
- Se agregan pruebas de los wrappers de sesión y rol en `authSession.test.ts`.

### Seguridad de navegación y descargas

- Se reemplaza la aceptación indiscriminada de cualquier URL HTTPS por una lista de hosts oficiales exactos; se rechazan dominios parecidos, credenciales embebidas, HTTP y puertos no estándar.
- Se valida el nombre de archivo descargado antes de combinarlo con la carpeta Descargas; se rechazan separadores, segmentos de traversal, caracteres de control, nombres reservados de Windows y nombres excesivamente largos.
- La creación usa apertura exclusiva (`wx`) para no sobrescribir ni seguir enlaces simbólicos existentes; las colisiones generan un nombre alternativo y las escrituras fallidas limpian el archivo parcial.
- Los dos handlers pasan por la comprobación de frame principal de Electron.
- Se añaden pruebas unitarias para la lista de hosts y los nombres de archivo.

**Validación pendiente después de integrar:** ejecutar la suite Vitest, comprobación sintáctica de Electron, build TypeScript/Vite y flujos manuales de apertura de enlaces y descarga en Windows. No se declara todavía el frente de seguridad cerrado.

## Criterios de estado

| Estado | Criterio |
|---|---|
| Identificado | Evidencia reproducible o ruta de código concreta. |
| En corrección | Cambio de código en curso. |
| Corregido | Implementación modificada. |
| Validado | Pruebas específicas y regresiones aprobadas. |
| Cerrado | Sin defectos conocidos en el alcance comprobado y evidencia registrada. |

## Control de cambios

El número histórico de 145 hallazgos es un inventario de partida, no un total definitivo. Los hallazgos adicionales que aparezcan al corregir y ejecutar pruebas se incorporarán aquí, eliminando duplicados por causa raíz. No se inventará una cifra total antes de terminar las comprobaciones.

## Restricciones de publicación

PR #43 no se fusiona hasta validar el conjunto completo de cambios, revisar regresiones y obtener CI verde en el HEAD final. La generación del instalador no sustituye las pruebas de instalación y uso real en Windows.


### Corrección del indexador de Archivero (21-12-2026)

- La lectura de carpetas o metadatos que falle por permisos ya no se considera un escaneo completo: aborta la nueva indexación y conserva el índice anterior.
- Se usa `lstat` para no seguir enlaces simbólicos que cambien entre la lectura del directorio y la inspección del archivo.
- Las búsquedas escapan `%` y `_` como caracteres literales para evitar resultados inesperados.

- Se sustituye el acceso incorrecto al módulo `database.cjs` como si exportara `prepare/all/get`; ahora el indexador usa la conexión SQLite abierta real (`__dbInstance`) y falla de forma explícita si la base está bloqueada.
- El índice se particiona por carpeta raíz y conserva rutas absolutas para no mezclar archivos homónimos de diferentes carpetas.
- Un nuevo escaneo escribe primero en una tabla de staging. El índice anterior se reemplaza dentro de una transacción únicamente cuando el recorrido termina correctamente.
- Si el escaneo se cancela o falla, se descarta staging y se conserva el último índice válido.
- Se impide iniciar dos escaneos simultáneos y se valida que la raíz exista y sea una carpeta.
- Se agregan pruebas de migración del esquema anterior, rollback de escaneo, separación por raíz y búsqueda literal de comodines.
