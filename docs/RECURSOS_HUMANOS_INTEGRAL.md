# Recursos Humanos integral — plan de auditoría y cierre

## Estado inicial verificado en `main`

El módulo ya existe, pero la etiqueta histórica de «completo» no equivale a nómina laboral lista para producción. Esta rama parte de `main` y conserva las funcionalidades existentes mientras se corrigen los riesgos.

### Hallazgos confirmados

1. **Datos personales y aislamiento por empresa**
   - `empleadosCliente` tiene `empresaId`, pero las consultas de empleados incluyen registros sin empresa asignada junto con la empresa activa.
   - `vacacionesCliente` y `referenciasCliente` guardan solo el nombre del empleado; no conservan un ID estable ni empresa. La pantalla consulta ambas tablas completas y no filtra por empresa.
   - Las acciones de aprobar/rechazar/eliminar vacaciones y verificar/eliminar documentos operan directamente sobre esos registros globales.
   - Una persona con el mismo nombre en dos empresas puede quedar asociada de forma ambigua; además, la vista de una empresa puede revelar datos de otra.

2. **Fichas incompletas**
   - La ficha no modela fecha de ingreso/salida, modalidad y tipo de contrato, jornada, centro de trabajo, estado de afiliación IESS, componentes de remuneración ni configuración de décimos/fondos de reserva.
   - El archivo de contrato y los documentos de referencia guardan únicamente el nombre del archivo seleccionado; no se conserva el contenido binario ni una referencia segura al gestor documental.

3. **Nómina**
   - El motor de nómina actual filtra por empresa y evita contabilizar empleados remunerados sin empresa, y genera un borrador contable idempotente por empresa/período.
   - Sin embargo, usa salario mensual completo sin prorrateo de ingreso/salida, días no trabajados, ausencias, permisos, horas extra ni novedades.
   - Décimos y vacaciones se provisionan como aproximaciones; fondos de reserva se fijan en cero porque faltan fecha de ingreso y elección de pago/acumulación.
   - Se corrigió en esta rama la inconsistencia del SBU 2026: `CalculadoraLaboral.tsx` ahora utiliza USD 482, igual que el motor de nómina. El valor está respaldado por el Acuerdo MDT-2025-195. La calculadora localizada también usa supuestos aproximados para varios países y no debe tratarse como cálculo legal definitivo.
   - El asiento no se publica automáticamente desde la pantalla (se solicita borrador), lo cual debe mantenerse hasta aprobación explícita.

4. **Operación y persistencia**
   - RRHH usa tablas Dexie; las tablas de empleados, vacaciones y referencias están cifradas y sincronizadas por la lista P2P existente.
   - La política local-first y el cifrado deben conservarse. Los registros históricos sin empresa/ID no se deben asignar automáticamente por coincidencia de nombre.
   - No se encontró una entidad SQLite dedicada a la nómina/RRHH en la capa consultada; verificar el modo Electron frente al fallback Dexie y la estrategia de persistencia antes de declarar soporte de producción.

## Plan de trabajo y criterios de aceptación

### Bloque A — aislamiento, integridad y auditoría
- Migración Dexie aditiva para indexar `empresaId` y `empleadoId` en vacaciones y referencias.
- Asociar nuevas solicitudes y documentos por ID estable; mantener nombre solo como snapshot legible.
- Filtrar listados, métricas, búsquedas y mutaciones por empresa activa.
- Los históricos sin asociación permanecen en bandeja de revisión; no se enlazan por nombre.
- Pruebas de aislamiento entre empresas, homónimos, registros huérfanos y mutaciones no autorizadas.

### Bloque B — expediente laboral
- Modelar fecha de ingreso/salida, modalidad/contrato, jornada, salario base y componentes, estado laboral, afiliación y datos mínimos necesarios para cálculos.
- Validación de cédula, correo, salario y fechas; evitar duplicados dentro de una empresa sin exponer identificadores en logs.
- Adjuntos reales mediante gestor seguro local, no solo nombres de archivo.
- Historial de cambios y baja lógica; evitar borrado irreversible de expedientes con nómina o documentos asociados.

### Bloque C — asistencia y novedades
- Calendario de jornadas, asistencia, ausencias, permisos, vacaciones y horas extra.
- Flujos de solicitud/aprobación con solapamientos, saldo de vacaciones y trazabilidad.
- Cálculos reproducibles por período y zona horaria local; correcciones auditables.

### Bloque D — nómina Ecuador primero
- Parámetros legales versionados por año y fuente oficial; separar régimen, modalidad y elegibilidad.
- Prorrateo de días y novedades; IESS personal/patronal, décimos, vacaciones, fondos de reserva y demás conceptos solo cuando se cumplan sus condiciones.
- Simulador, preliquidación, revisión, aprobación y cierre del período. Ningún asiento se publica ni ningún archivo bancario se genera sin aprobación.
- Pruebas de casos frontera, redondeo por empleado y totales, idempotencia, reversos y cambios posteriores al cierre.
- Mantener otros países como módulos no habilitados para producción hasta verificar sus reglas oficiales.

### Bloque E — integración y seguridad
- Integración con Empresas, Calendario Fiscal, Libro Diario/plan de cuentas, Cobros y Pagos, Archivero, notificaciones y sincronización P2P.
- Control de permisos por rol y empresa; datos bancarios e identificadores nunca en logs ni en notificaciones.
- Respaldo cifrado, exportación de reportes, sincronización offline y resolución explícita de conflictos.
- Pruebas de escritorio, PWA/móvil donde aplique, migración, backup/restore seguro y CI.

### Bloque F — cierre
- Auditoría final de estructura, conexiones, botones, flujos, permisos, accesibilidad y consistencia.
- CI verde en el HEAD final, revisión de migraciones y notas de limitaciones.
- No fusionar hasta que la CI y los controles críticos estén aprobados.

## Avance de implementación en esta rama

- [x] Crear rama independiente desde `main` y PR borrador #27.
- [x] Migración Dexie 17: indexa vacaciones y referencias por empresa y empleado, sin reescribir ni asignar los históricos; respaldo Dexie y manifiesto cifrado actualizados a la versión 17.
- [x] Añadir reglas puras de aislamiento: solo se listan registros de la empresa activa; los históricos sin empresa quedan excluidos hasta revisión explícita.
- [x] Nuevas vacaciones y referencias guardan `empresaId` y `empleadoId`; el selector usa ID estable y valida que el empleado pertenezca a la empresa.
- [x] Guardar y modificar estados de vacaciones/documentos con comprobación de empresa y empleado.
- [x] Impedir edición/traslado accidental de fichas entre empresas y borrado físico si existen vacaciones o documentos vinculados.
- [x] Corregir SBU 2026 en la calculadora laboral de USD 460 a USD 482.
- [x] Nómina bloquea salarios activos inválidos o ausentes y rechaza formatos no numéricos/negativos, evitando excluir colaboradores silenciosamente.
- [x] Se eliminó el PIN predeterminado; el alta de acceso exige correo válido y PIN explícito.
- [x] Añadir pruebas unitarias de aislamiento multiempresa, homónimos, históricos sin asignación y salarios inválidos.
- [x] Incluir nuevos archivos RRHH en los filtros del workflow de CI.

**Historial de CI:** las primeras rondas detectaron y permitieron corregir el parser salarial, la versión del respaldo y el tamaño de la allowlist P2P. También se corrigieron fixtures de nómina y escapes de fechas. La ronda sobre el HEAD actualizado debe completar todos los workflows; además, la migración y la interfaz requieren E2E en escritorio. No se han probado datos reales.

## Reglas de seguridad y alcance

- Ecuador es el primer país objetivo del cierre laboral.
- No usar datos personales, nóminas, cédulas ni cuentas bancarias reales para pruebas; usar fixtures sintéticos.
- Los resultados legales deben mostrar fuente, vigencia y supuestos. Si falta información, bloquear la liquidación definitiva en lugar de inventar valores.
- Nómina y pagos bancarios requieren aprobación humana explícita.
- El empaquetado final de la aplicación queda a cargo del usuario.


## Ampliación de expediente y novedades (Dexie 18)

- La ficha de empleado ahora admite fechas de ingreso/salida, tipo de contrato, jornada, horas semanales, estado de afiliación IESS, región laboral y modalidades de décimos/fondo de reserva. Los campos quedan opcionales para preservar compatibilidad y los históricos no se completan por inferencia.
- La eliminación de fichas se bloquea si existen solicitudes/documentos históricos sin empleado asociado, además de los registros vinculados conocidos.
- Se añade la tabla cifrada `asistenciaNovedades` (Dexie 18), con empresa, empleado, tipo, rango de fechas, horas, motivo, estado y trazabilidad de aprobación. Se incorpora a respaldo, manifiesto, sincronización P2P y lista permitida del servidor.
- Se agregan reglas puras para validar novedades, impedir solapamientos de ausencias/permisos/vacaciones y resumir únicamente novedades aprobadas.
- Se conectan notificaciones internas: jefatura recibe nuevas solicitudes sincronizadas y el empleado recibe cambios de estado de sus propias vacaciones/novedades. El aviso es local a la sesión; no sustituye una cola persistente ni push móvil.
- Se instrumenta auditoría de altas, ediciones, bajas, solicitudes, verificaciones, aprobaciones, generación de borrador de nómina y exportación bancaria mediante el registro SQLite existente. El detalle registra solo empresa/registro y acción; no almacena salarios, identificaciones, cuentas bancarias ni contenido de documentos. Si el puente de escritorio no está disponible, la acción no falla, pero el evento no queda persistido. No calculan recargos legales ni se conectan todavía a la liquidación mensual: esa conexión queda bloqueada hasta parametrizar y validar reglas laborales oficiales y la interfaz de aprobación.


## Estado actualizado de implementación

### Implementado en esta rama
- Dexie 17: aislamiento por empresa/empleado de vacaciones y referencias; registros históricos sin asociación conservados sin inferencia.
- Expediente laboral extendido con fecha de ingreso/salida, contrato, jornada, horas semanales, afiliación IESS, región y modalidades de décimos/fondo de reserva. Validación de fechas y rango de horas.
- Protección de baja física: se conserva la ficha cuando existen vacaciones, referencias, novedades o históricos huérfanos; se recomienda baja lógica.
- Dexie 18: tabla cifrada `asistenciaNovedades`, con captura, revisión y aprobación por empresa/empleado. Los empleados solo pueden registrar sus propias solicitudes de vacaciones/novedades y consultar sus registros; el rol jefe administra expedientes y aprueba. Se comprueba nuevamente la pertenencia antes de mutar.
- Sincronización P2P, cifrado Dexie y respaldos/manifiesto alineados a la versión 18; pruebas de lista permitida.
- Reglas puras para validar rangos, horas y motivos de novedades, y resumir solo novedades aprobadas.
- Nómina Ecuador bloquea perfiles incompletos, jornadas parciales, ingresos/salidas que requieren prorrateo, modalidades mensualizadas aún no soportadas, elegibilidad de fondo de reserva y novedades no rechazadas del período. También se impide el asiento automático.
- SBU 2026: USD 482; IESS privado de dependencia: 9,45% personal y 11,15% patronal.

### Limitaciones que siguen bloqueando el cierre de producción
1. Adjuntos de contratos y documentos todavía guardan el nombre, no el binario ni un identificador seguro de Archivero.
2. Las novedades se registran y aprueban, pero no se incorporan a la liquidación; la nómina bloquea el período si hay novedades pendientes o aprobadas.
3. El motor de nómina solo admite un subconjunto conservador: jornada completa, mes íntegro, décimos acumulados y empleados que aún no cumplen el primer año de elegibilidad de fondo de reserva. No es una liquidación universal de la legislación laboral.
4. Faltan motor de fondo de reserva, prorrateo de ingreso/salida, horas extra, permisos/ausencias, utilidades, finiquitos, reversos y conciliación del archivo bancario.
5. Falta un flujo formal de preliquidación, aprobación dual, cierre y reapertura auditada; el asiento sigue siendo borrador.
6. Falta auditoría E2E de botones, roles, sincronización entre dos equipos, migración 17→18 y respaldo/restauración de la tabla nueva.
7. CI del HEAD final debe quedar completamente verde antes de marcar el módulo listo.

**Conclusión:** el módulo ha avanzado de forma sustancial, pero no se declara al 100% ni apto para liquidaciones reales hasta resolver las limitaciones anteriores y aprobar CI/E2E.


## Revisión de seguridad del transporte de archivos (11-12-2026)

- Se endurece el IPC de Archivero: valida nombre de archivo, rechaza separadores/rutas y nombres reservados del sistema, limita el contenido a 50 MiB, normaliza rutas relativas y comprueba la ruta real del destino contra la raíz autorizada antes de escribir.
- Las escrituras se realizan con creación exclusiva para evitar sobrescrituras por carrera; si el nombre existe, se genera una variante numerada.
- El receptor WebRTC valida metadatos de subida, limita cada transferencia a 50 MiB, rechaza fragmentos que superen el tamaño declarado y no confirma una transferencia incompleta.
- Se agregan pruebas unitarias para nombres, rutas y tamaño de payload, y el workflow de CI ahora se activa ante cambios en estos controles y el transporte WebRTC.
- **Límite actual:** esta protección no equivale todavía a un expediente laboral conectado a Archivero. Falta que RRHH invoque la transferencia con una ruta empresarial controlada, guarde el identificador de almacenamiento y los metadatos del documento vinculados por empresa y empleado, y aplique permisos de lectura/descarga. No se declara adjunto cargado hasta completar esa integración.

- El cliente WebRTC también rechaza antes de transmitir archivos vacíos, mayores de 50 MiB, nombres inseguros o rutas relativas con traversal.
- El test de validación se adaptó al estándar ESM de Vitest (`.test.ts` + `createRequire` para probar el helper CommonJS), tras detectar y corregir un fallo de importación en CI.

- Se aplica el mismo límite de 50 MiB a descargas WebRTC: el host no transmite archivos vacíos o demasiado grandes; el cliente valida el tamaño anunciado, limita los bytes recibidos y rechaza descargas incompletas o excedidas.


## Ajuste de nómina por novedades — 11-12-2026

- Se separa la detección de novedades que bloquean nómina en `rrhhPayrollPeriod.ts`, con validación del rango del período y cruce de fechas inclusivo.
- Una marcación de asistencia **aprobada** es informativa y deja de bloquear el cálculo, porque no altera por sí sola la remuneración.
- Las solicitudes pendientes y las novedades aprobadas de ausencia, permiso, horas extra o vacaciones continúan bloqueando el cierre: el motor aún no calcula su impacto legal y no debe ignorarlo.
- Las novedades rechazadas y las que están completamente fuera del período no bloquean.
- Se añaden pruebas para estados, tipos, límites mensuales y períodos inválidos.
- Este cambio no habilita pagos ni liquidaciones completas: prorrateos, horas extra, ausencias, vacaciones, fondos de reserva, utilidades, finiquitos y aprobaciones siguen sujetos a implementación y validación legal.

## Revisión adicional de permisos y CI — 11-12-2026

- El panel de liquidación, generación de borrador contable y exportación bancaria queda protegido explícitamente para el rol jefe: se bloquea la carga de nómina y cada acción sensible si el rol no corresponde, además de ocultar el panel con un mensaje de acceso restringido.
- Se corrigieron los filtros de CI del workflow contable: se eliminaron entradas de rutas duplicadas y se añadieron los seis archivos de perfil laboral, auditoría y control de período de nómina al filtro de pull_request. Esto evita que cambios en esos servicios pasen inadvertidos para la validación.
- En el HEAD de esta revisión, la ejecución de CI está en curso; no se declara aprobada hasta que terminen todos los jobs.
- Se confirmó que la carpeta compartida de Archivero está diseñada para intercambio P2P general y no impone permisos por empresa/empleado en lectura y descarga. Por seguridad, RRHH no debe guardar contratos ni documentos personales allí hasta disponer de un almacén privado y autorización validada en el proceso principal de Electron. El selector de archivos actual solo persiste el nombre y no debe presentarse como carga exitosa.

## Límite de seguridad verificado para adjuntos de RRHH

La revisión del proceso principal de Electron confirma que `folder:saveUploadedFile` valida nombre, buffer, tamaño y permanencia dentro de la carpeta activa, pero no valida una sesión autenticada ni una autorización por empresa/empleado. El login local devuelve el resultado de autenticación al renderer y no establece una identidad de sesión confiable en el proceso principal. Por ello, ocultar controles React o enviar `empresaId` desde el renderer no es una barrera de seguridad suficiente.

Antes de habilitar expedientes laborales debe implementarse una sesión de IPC autenticada y mantenida por el proceso principal, autorización de cada operación por rol y empresa, almacenamiento privado separado de la carpeta P2P, nombres internos aleatorios, validación de tipo y tamaño, descarga/lectura también autorizada, y pruebas negativas de acceso cruzado. Hasta entonces, los documentos de RRHH permanecen deshabilitados como carga real; no se debe reportar el nombre de un archivo como si su contenido estuviera guardado.


## Base de sesión IPC autenticada — 11-12-2026

- El login local exitoso establece una sesión en el proceso principal, vinculada al identificador del `WebContents` que realizó la autenticación; el renderer no puede suministrar el usuario o rol de esa sesión.
- Se exponen consultas de sesión y cierre de sesión por IPC, se rechazan llamadas desde subframes y se revoca la sesión cuando se destruye el `WebContents`.
- Se incorpora un registro de sesiones puro con pruebas de identidad, roles y revocación.
- **Alcance deliberadamente limitado:** todavía no se habilitan adjuntos RRHH. Cada IPC sensible debe consultar esta sesión y además autorizar empresa/empleado en el proceso principal; falta diseñar y probar el almacenamiento privado, lectura/descarga y autorización por expediente. Los IPC preexistentes no quedan automáticamente protegidos por esta base.

## Ampliación de auditoría de identidad IPC — 11-12-2026

La revisión del flujo de autenticación encontró que ya existe una primera sesión IPC para login local, pero todavía no es una identidad unificada y no protege las operaciones de archivos:

- El login local (auth:loginLocal) valida credenciales mediante SQLite y registra en main una sesión vinculada a webContents.id; auth:getSession permite consultarla, auth:logout la revoca y el evento destroyed elimina la sesión. El módulo authSession.cjs tiene pruebas unitarias de vínculo, rol y revocación.
- Esta sesión local es un avance, pero aún no cubre autenticación Firebase/Google ni identidad P2P, y no debe asumirse válida para esos modos.
- El login Firebase/Google se resuelve en el renderer mediante Firebase Auth/Firestore; Electron main no verifica un ID token firmado ni consulta una fuente confiable para confirmar rol/estado.
- El acceso P2P (loginFromP2P) establece el usuario en el estado React después de recibir un objeto del flujo de red; no equivale a una sesión IPC local validada por main.
- El logout del renderer todavía debe invocar y comprobar auth:logout en todos los caminos; la existencia del handler IPC no demuestra que todos los flujos lo estén llamando.
- Los handlers de documentos/Archivero permiten lectura y escritura en la carpeta compartida sin comprobar una identidad autenticada y autorización por empresa/empleado. Las guardas de React no protegen llamadas IPC directas.

### Decisión de seguridad

No considerar cerrada la brecha por haber añadido la sesión local. No implementar el almacenamiento RRHH basándose solo en ella mientras Firebase/P2P y los flujos de logout no estén integrados y probados: eso produciría una falsa sensación de protección. Tampoco aceptar userId, role, empresaId ni tokens creados por el renderer como prueba de identidad.

La siguiente implementación debe unificar los tres modos de autenticación con una prueba verificable en main (credenciales locales comprobadas en main; Firebase ID token verificado en un backend confiable o mecanismo equivalente; y autorización P2P emitida/verificada por el host). La sesión debe vincularse al webContents.id, revocarse al cerrar sesión, destruirse al cerrar/navegar la ventana y revalidarse en cada operación sensible.

El almacén de expedientes debe ser privado, separado del Archivero compartido. Cada alta, lectura, descarga y eliminación debe comprobar en main rol, empresa y empleado usando relaciones consultadas desde una fuente confiable; nunca confiar en los identificadores enviados por el renderer. Deben añadirse pruebas negativas para renderer sin sesión, sesión revocada, rol insuficiente, empleado ajeno y empresa cruzada.

**Estado:** brecha confirmada; no se habilitan adjuntos RRHH ni se considera suficiente la autenticación visual de React. Se requiere diseñar y probar la identidad unificada antes de conectar almacenamiento privado.

## Protección de datos laborales en sincronización P2P

La auditoría detectó que la allowlist general de sincronización P2P incluía la tabla `asistenciaNovedades`, con registros vinculados a empresa y empleado. Se retiró de la allowlist y se actualizó la prueba para exigir su rechazo. Esto evita que las novedades de asistencia se propaguen por el canal general de sincronización sin autorización específica. La tabla permanece disponible para el módulo local; no se elimina ni se alteran registros existentes. Antes de habilitar sincronización de datos RRHH deberá existir un canal privado con identidad autenticada, autorización por empresa/empleado y pruebas de acceso cruzado.


## Ampliación de protección de datos laborales P2P — 11-12-2026

La revisión del esquema confirma que `empleadosCliente` puede contener identificación, salario, contacto y cuentas bancarias; `vacacionesCliente` contiene fechas y estados vinculados al empleado; y `referenciasCliente` contiene metadatos de documentación laboral. El sincronizador general transmite registros completos, por lo que no basta con ocultar campos en la interfaz.

Se excluyeron las tres tablas, junto con `asistenciaNovedades`, tanto de `TABLES_TO_SYNC` en el cliente como de `SYNCABLE_TABLES` en el servidor P2P. Las tablas Dexie permanecen intactas en cada instalación: no se borran datos locales ni se cambia el esquema. Las pruebas ahora rechazan mutaciones `put` y `delete` para las cuatro tablas sensibles y verifican que cliente y servidor mantengan la misma allowlist.

**Impacto funcional deliberado:** los expedientes y novedades RRHH ya no se distribuyen por el canal P2P general. La sincronización de RRHH entre equipos queda pendiente de un canal privado autenticado, con autorización por rol, empresa y empleado, validada en Electron main/host. Hasta entonces no debe prometerse sincronización remota de fichas, vacaciones, referencias ni asistencia.
## Protección adicional del snapshot P2P — 11-12-2026

- La allowlist del snapshot se valida también en el proceso principal de Electron (p2pPolicy.cjs), justo antes de transmitirlo; no se confía en el filtrado previo del renderer.
- Se rechaza JSON inválido, estructura incompleta, tablas desconocidas o sensibles, datos sin tabla de esquema permitida y snapshots vacíos.
- Se añadieron pruebas para las cuatro tablas laborales privadas (empleadosCliente, vacacionesCliente, referenciasCliente, asistenciaNovedades) y para estructuras manipuladas.
- La sincronización P2P general sigue limitada a las 15 tablas de negocio permitidas. Los expedientes y novedades laborales continúan locales; este control no sustituye el futuro canal privado autenticado.
- El PR permanece en borrador. La nueva CI de este último HEAD todavía no reporta ejecuciones; no se considera validado hasta ejecutar y revisar los checks.
## Cierre seguro de autenticación Firebase — 11-12-2026

- Se eliminó el fallback que convertía cualquier sesión Firebase en un usuario jefe cuando fallaba la lectura del perfil Firestore.
- El inicio de sesión Firebase ahora exige que el perfil contenga un rol explícito; si no puede leerse o falta el rol, se limpia el estado local y se deniega el acceso de la aplicación.
- Google, correo y registro propagan el resultado fallido de la sincronización del perfil en lugar de informar un login exitoso.
- El workflow de validación contable incluye AuthContext.tsx en sus filtros push y pull_request para que estos cambios activen CI.
- Alcance pendiente: el rol de Firestore todavía se consume desde el renderer y no está verificado por Electron main. Esto elimina una elevación accidental por fallback, pero no sustituye la verificación de token/rol confiable en el proceso principal. No declarar la autorización Firebase/P2P como resuelta.


## Corrección del ciclo de vida de sesión IPC — 11-12-2026

- Se corrigió la revocación de sesión ante navegación: el listener permanece activo después de navegaciones de subframes y revoca únicamente cuando inicia una navegación del frame principal.
- El listener también revoca al destruirse el WebContents y limpia la suscripción de navegación.
- Se añadieron pruebas para navegación de subframe seguida de navegación principal y para destrucción de ventana.
- El workflow contable incluye el helper y sus pruebas en los filtros de push y pull_request.
- Esta corrección fortalece la sesión local existente; no integra todavía Firebase/Google ni P2P como identidades verificadas en Electron main y no protege automáticamente los IPC de base de datos/Archivero. No habilita adjuntos RRHH.


## Endurecimiento de IPC de base de datos y carpeta — 11-12-2026

- Los 86 handlers registrados mediante `ipcMain.handle` en `main.cjs` pasan por `registerMainFrameHandler`, que rechaza invocaciones de subframes y permite únicamente el frame principal del WebContents. Esto incluye canales de base de datos, carpeta, chat, P2P, watcher, escáner, organizador y utilidades del sistema.
- Los canales basados en `ipcMain.on` no forman parte de este wrapper y requieren validación específica del emisor en su propio handler.
- Se añadieron pruebas unitarias para aceptar el frame principal y rechazar iframes o emisores sin frame válido.
- Alcance importante: esta barrera valida el origen del IPC dentro de Electron, pero NO autentica al usuario ni sustituye permisos por rol, empresa o empleado. No debe interpretarse como cierre del acceso no autenticado a SQLite ni como autorización de expedientes laborales.
- La autenticación local existente sigue vinculada a WebContents; Firebase/Google y P2P aún no tienen una identidad verificada y unificada en Electron main. Por ello no se habilitan operaciones de expedientes privados ni se declara completada la autorización RRHH.


## Estabilidad de listeners de sesión IPC — 11-12-2026

- Se evita acumular listeners de navegación/destrucción cuando una misma ventana vuelve a autenticarse sin recargarse.
- Al sustituir el vínculo anterior se retiran sus listeners sin revocar la sesión recién establecida; la navegación del frame principal y la destrucción siguen revocando la sesión activa.
- Se añade prueba para verificar que solo exista un listener por evento y que la nueva identidad permanezca activa hasta una navegación principal.
- Este ajuste no añade verificación Firebase/Google ni permisos por empresa/empleado; mantiene pendiente la autorización confiable en Electron main.


## Prevención de autoasignación de jefatura en Firebase — 11-12-2026

- Los perfiles Firebase creados durante el primer acceso ya no reciben el rol `jefe` automáticamente; se crean como `empleado_full`.
- El registro por correo rechaza la solicitud de rol `jefe` desde el renderer. La política se centraliza en `firebaseRegistrationPolicy.ts` y tiene pruebas para impedir autoasignación administrativa y rechazar roles vacíos.
- Esto cierra una vía directa de elevación de privilegios en el alta pública, pero no sustituye reglas de Firestore ni un backend de aprovisionamiento. La asignación legítima de jefatura debe implementarse mediante invitación/provisión confiable antes de habilitar ese flujo.
- Pendiente: verificar ID tokens Firebase en Electron main y obtener rol/empresa desde una fuente confiable; no aceptar esos atributos enviados por renderer.


## Normalización de roles en autorregistro Firebase — 11-12-2026

- La política de autorregistro normaliza espacios y mayúsculas/minúsculas antes de evaluar el rol solicitado.
- Se rechazan variantes como `Jefe` y ` JEFE `, además del valor canónico `jefe`, para evitar que una representación no normalizada eluda la comprobación del renderer.
- Se amplían las pruebas unitarias para cubrir estas variantes.
- Este control es una defensa adicional en cliente; no reemplaza reglas de Firestore ni validación de identidad/rol en backend o Electron main.


## Lista permitida de roles para autorregistro Firebase — 11-12-2026

- El autorregistro ya no acepta cualquier cadena distinta de `jefe`: ahora permite exclusivamente `empleado_full`, que es el único rol ordinario definido actualmente por `RoleType`.
- Se rechazan explícitamente roles desconocidos o administrativos (`admin`, `superadmin`, `owner`, entre otros), además de valores vacíos y variantes de `jefe`.
- Se amplían las pruebas unitarias para cubrir el rechazo de roles no contemplados.
- Esta validación ocurre en el renderer y no es una frontera de seguridad suficiente por sí sola. Las reglas de Firestore/backend y la verificación de identidad/rol en Electron main siguen pendientes.

## Endurecimiento de sesiones locales Electron — 12-12-2026

- El alta del primer jefe local se traslada al proceso principal y se ejecuta en una transacción SQLite: valida nombre, correo, contraseña y código de despacho; exige que la tabla de usuarios esté vacía y fija el rol `jefe` en main, sin aceptar el rol del renderer.
- La comprobación de tabla vacía y la inserción son atómicas para evitar dos altas iniciales concurrentes.
- La sesión del primer jefe queda vinculada al `webContents` que realizó el alta.
- Las operaciones locales de listado/consulta de equipo exigen sesión IPC vigente; altas, modificaciones y bajas exigen rol `jefe`. El rol enviado por renderer se ignora en altas y se descarta en modificaciones.
- El inicio de sesión local vuelve a cargar el equipo después de que main haya establecido la sesión, evitando depender de una lectura prelogin.
- El chequeo de correo por email se mantiene disponible antes del login y solo devuelve el perfil público, sin credenciales.
- Pendiente: pruebas de integración SQLite para alta inicial, carrera concurrente, rechazo de segundo jefe, permisos por rol y regresiones del flujo de login; ejecutar CI completa sobre el HEAD final. Estos cambios no se consideran validados para producción hasta que esas pruebas pasen.

### Ampliación de autorización IPC — 12-12-2026

- Se amplió el control de sesión a los canales SQLite de mensajes, empresas, inventario, documentos, auditoría, configuración y respaldos.
- Las operaciones administrativas y de respaldo requieren rol `jefe`; mensajes y escritura de auditoría requieren sesión de `jefe` o `empleado_full`.
- El autor de un registro de auditoría y el remitente de un mensaje se derivan de la sesión IPC, no de la identidad que envíe el renderer.
- El acceso previo al login queda limitado a desbloqueo de base de datos, consulta pública de correo y autenticación/registro inicial.
- Pendiente de validar: compatibilidad funcional de pantallas que consulten datos SQLite como empleado, pruebas IPC automatizadas, pruebas de integración SQLite y CI sobre el último commit. No se declara listo para producción.

### Endurecimiento de IPC de archivos y sistema — 12-12-2026

- Las operaciones de carpeta compartida (selección, listado, subdirectorios, vista previa, lectura y recepción de archivos) requieren sesión local con rol `jefe`.
- Vigía de carpetas e indexador/escáner (inicio, detención, consulta y estadísticas) requieren rol `jefe`.
- Archivero/organizador local (selección de raíz, escaneo, lectura, escritura, movimiento, creación de directorios y apertura en explorador) requiere rol `jefe`.
- Exportación PDF, descarga local, consulta de identificador de máquina y controles de energía requieren sesión autenticada; configuración de inicio automático y verificación de licencia requieren rol `jefe`.
- Apertura de enlaces externos requiere sesión y valida protocolo HTTPS mediante URL parseada.
- La protección se aplica en el proceso principal; la exposición de métodos en preload no se considera autorización.
- Pendiente: pruebas automatizadas de autorización IPC para estos canales, pruebas de regresión UI por rol y revisión manual de flujos de recepción P2P. No se declara validado para producción hasta ejecutar CI/E2E en el HEAD final.


## Continuación de seguridad — edición de perfiles
- La actualización genérica de usuarios ahora aplica una lista explícita de campos de perfil permitidos desde el proceso principal.
- Se descartan `role`, `permisos`, `codigoDespacho` y `activo` en esa ruta; los cambios administrativos deben pasar por flujos dedicados y autorizados.
- Se añadieron pruebas unitarias para payloads privilegiados y entradas inválidas.
- La verificación de CI de este HEAD aún no está disponible: GitHub no devuelve ejecuciones ni estados asociados al último commit. No se considera validado hasta obtener resultados reales.
- La revisión de recepción P2P y la integración de adjuntos laborales con almacenamiento privado por empresa/empleado continúan pendientes.


## Continuación de seguridad — recepción de archivos P2P
- La carga P2P valida el formato Base64, la longitud máxima y el tamaño decodificado antes de procesar el contenido; el límite sigue siendo 15 MB por transferencia.
- Las subrutas se normalizan antes de construir el destino. Se rechazan rutas absolutas, traversal y segmentos vacíos; se mantienen las comprobaciones de permisos de carpeta y contención física, incluidos enlaces simbólicos.
- Se añadieron pruebas unitarias para codificación, límites de tamaño y normalización de rutas Windows/POSIX.
- La ejecución de estas pruebas sigue pendiente de CI: no hay evidencia de un workflow completado para el HEAD actual. La recepción P2P continúa limitada a las carpetas y permisos autorizados.

## Corrección preventiva de interfaz de adjuntos — 11-12-2026

- Se deshabilitaron los selectores de contrato en alta y edición: elegir un archivo solo guardaba su nombre y podía inducir a pensar que el binario estaba almacenado.
- Las fichas que conservan un nombre histórico ahora lo identifican expresamente como nombre sin archivo almacenado.
- No se habilita carga, lectura ni descarga de contratos hasta implementar el almacén privado en Electron main, con autorización por empresa/empleado y pruebas negativas de acceso cruzado.
- Esta corrección reduce el riesgo de falsa confirmación, pero **no completa la integración de adjuntos** ni habilita producción.

## Validación previa para almacenamiento privado de expedientes — 12-12-2026

- Se endurece la validación del ámbito de ruta empresa/empleado: rechaza identificadores numéricos no enteros/no seguros, negativos y cadenas con espacios externos.
- Se incorpora una lista permitida de categorías de expediente (contratos, certificados, documentos, identificacion) y tipos PDF, DOC, DOCX, JPG y PNG; extensión y MIME deben coincidir.
- Se amplían las pruebas unitarias para entradas ambiguas, extensiones no admitidas, MIME discordante y categorías inválidas.
- La inspección de arquitectura confirma que la tabla empleadosCliente reside en Dexie del renderer y no existe como tabla equivalente en el esquema SQLite consultado por Electron main. Por tanto, el proceso principal todavía no puede verificar por sí solo la pertenencia real de un empleado a una empresa. No se implementa un IPC de carga/descarga que acepte esos identificadores sin una fuente de autorización confiable.
- Pendiente: definir una fuente de identidad/empresa/empleado verificable en main (incluida la identidad Firebase/P2P si aplica), diseñar almacenamiento privado resistente a enlaces simbólicos y añadir pruebas IPC de aislamiento. Los selectores de adjuntos permanecen deshabilitados.
- El HEAD actualizado no tiene ejecuciones de workflow ni estados de CI asociados en GitHub; las pruebas añadidas no se declaran ejecutadas ni aprobadas.
## Validación de firma binaria de adjuntos RRHH — 12-12-2026

- Se añade una comprobación de firma binaria básica para PDF, DOC (OLE), DOCX (contenedor ZIP), JPEG y PNG, además de la validación previa de nombre, extensión, MIME y categoría.
- La comprobación de firma complementa, pero no sustituye, el análisis antivirus, la validación estructural profunda de documentos ni los límites de extracción/compresión para archivos Office.
- Se agregan pruebas unitarias para firmas válidas y contenido cuyo encabezado no coincide con la extensión.
- Esta capa todavía no se conecta a un IPC de carga: continúa pendiente la autorización confiable empresa/empleado desde Electron main y el almacenamiento privado con controles de enlaces simbólicos.

## Estado de CI comprobado para el HEAD bba598dba57dadd37c94fea4ad8941a5c90ffc7e

- GitHub Actions devuelve cuatro workflows completados con conclusión `success`: SQLite encrypted-driver guard, Archivero module validation, Calendar module validation y Accounting and bank reconciliation validation.
- Los jobs reportados como exitosos incluyen desktop/mobile del Archivero, mobile/mobile-rn/desktop del Calendario, validate/validate-mobile y el instalador Windows de Contabilidad/Conciliación, además del guard del controlador SQLite.
- El workflow de Contabilidad/Conciliación incluye rutas de RRHH y pruebas unitarias de alcance multiempresa, asistencia, reglas de nómina, período y auditoría. Esta ejecución aporta evidencia de CI para los filtros incluidos, pero no equivale a pruebas E2E de autorización IPC ni a una validación integral de todos los flujos de RRHH.
- El PR #27 continúa abierto y en borrador. No se fusiona: siguen pendientes la identidad empresa/empleado verificable en Electron main, almacenamiento privado de adjuntos, pruebas IPC/E2E y revisión legal/operativa completa de nómina.

## Refuerzo del aislamiento de registros RRHH — 11-12-2026

- El servicio de alcance multiempresa ahora rechaza identificadores numéricos de empresa no seguros, no positivos o no finitos; los identificadores históricos de tipo texto siguen normalizándose sin asignación automática.
- La resolución del empleado exige exactamente una coincidencia por ID y empresa. Si existen IDs duplicados dentro de la misma empresa, la operación se bloquea en lugar de seleccionar arbitrariamente el primer registro.
- Se agregan pruebas de regresión para empresas con IDs numéricos inválidos y empleados duplicados.
- Este control protege las operaciones que usan el servicio en renderer, pero no constituye por sí solo una autorización en Electron main. La vinculación de identidad local con empresa/empleado sigue pendiente y los adjuntos continúan deshabilitados hasta implementar el almacén privado y las pruebas IPC correspondientes.
- Cambios publicados: `f35669d` y `95c1d90`. No se afirma que las pruebas hayan sido ejecutadas en este entorno; debe verificarse CI sobre el nuevo HEAD.

## Verificación CI del HEAD 7a915ef69732d21d2a0af09129c57e5d3365182b — 11-12-2026

- GitHub Actions reporta completados con conclusión `success` los workflows SQLite encrypted-driver guard, Calendar module validation y Archivero module validation.
- En Accounting and bank reconciliation validation, los jobs `validate` (pruebas y build de escritorio) y `validate-mobile` (build móvil) terminaron con `success`.
- El job `Build Windows installer for accountant preview` seguía `in_progress` al consultar sus pasos; por tanto, el workflow completo aún no se considera finalizado.
- Esta evidencia corresponde al HEAD indicado. No cubre pruebas E2E de autorización RRHH por empresa/empleado, integración de adjuntos ni validación legal integral de nómina. El PR #27 permanece abierto y en borrador, sin fusionar.


## Auditoría de identidad multiempresa en Electron — 12-12-2026

- La sesión local de Electron identifica al usuario por `usuarios.id` de SQLite y conserva su rol; no contiene una relación validada con una ficha de empleado RRHH.
- Las fichas `empleadosCliente` viven en Dexie y usan IDs numéricos autoincrementales. No hay una tabla SQLite equivalente ni un identificador de empleado sincronizado y estable entre dispositivos.
- La empresa tampoco tiene una clave interoperable garantizada: Dexie usa IDs numéricos, mientras SQLite conserva `empresas.id` como texto. La restauración desde SQLite convierte el ID con `Number(item.id)` y puede crear IDs alternativos cuando no es numérico; además puede emparejar por RUC. Por tanto, no se debe asumir que un ID de empresa de renderer es el mismo ID que Electron.
- La sincronización de RRHH desde Gestión de Equipo crea fichas sin empresa asignada y los usuarios de Firebase se autentican en renderer; no existe evidencia de que Electron main verifique el token Firebase ni la relación Firestore empleado↔empresa.
- Decisión de seguridad: no implementar todavía una tabla de permisos basada en `userId === empleadoId`, correo coincidente, ID Dexie recibido por IPC ni conversión numérica del ID de empresa. Cualquiera de esas suposiciones podría conceder acceso a la empresa o expediente equivocado.
- Requisito previo para desbloquear adjuntos y autorización IPC: definir identificadores canónicos estables de empresa y empleado; establecer una operación administrativa autenticada que cree/revoque la vinculación en una fuente persistente autoritativa; sincronizarla de forma verificable entre dispositivos y respaldos; y validar en main cada acceso contra esa fuente. Los datos históricos sin vínculo deben permanecer bloqueados hasta revisión explícita.
- La prueba añadida a `authSession.test.ts` confirma que campos extra `empresaId` y `empleadoId` enviados junto con el usuario no se copian a la sesión. Su ejecución CI sobre el HEAD más reciente aún debe confirmarse.


## Auditoría adicional de sincronización de identidades RRHH — 12-12-2026

- Se confirma en los tipos Dexie que `EmpresaEntity.id` es numérico, mientras `EmpleadoClienteEntity.id` es numérico y `empresaId` es una cadena opcional. La ficha puede quedar sin empresa (`undefined)); no existe en estos tipos una clave canónica interoperable con `usuarios.id` de SQLite.
- La restauración de empresas SQLite→Dexie sigue convirtiendo `item.id` mediante `Number(item.id)` y, si no obtiene un número válido, genera un ID local alternativo. También permite emparejar por RUC. Esto es una restauración de datos de interfaz, no una reconciliación de identidad apta para permisos.
- El esquema SQLite creado por `database.cjs` contiene `usuarios` y `empresas`, pero no crea tablas `empleados_cliente` ni una relación usuario↔empleado↔empresa. La exportación auxiliar `exportFullJSON()` intenta leer algunas tablas históricas de forma opcional y devuelve listas vacías cuando no existen; no puede considerarse fuente autoritativa de RRHH.
- El respaldo integral recibe los bytes exportados desde Dexie por separado de la instantánea SQLite. Aunque esto conserva datos de ambas capas en el paquete de respaldo, no establece por sí mismo una relación autenticada entre la cuenta local y una ficha laboral.
- Los handlers IPC de lectura/escritura de empresas y datos administrativos SQLite exigen actualmente rol `jefe`; el empleado autenticado no tiene una consulta IPC autorizada que resuelva una ficha laboral propia en SQLite. No se debe añadir un vínculo por correo, nombre, coincidencia numérica ni dato de renderer.
- Decisión: mantener bloqueada la integración de adjuntos y la autorización de expedientes hasta implementar claves canónicas y una operación administrativa de asignación/revocación persistida en SQLite (o un backend verificable), con validación en main y migración explícita de registros históricos. El próximo cambio de implementación debe incluir migración idempotente, pruebas de integridad y compatibilidad con respaldos/restauraciones; no basta con añadir columnas al modelo Dexie.
- Estado de CI consultado durante esta auditoría para el HEAD `d3356a903b6f4d33653890c0df2f7d4ea170a563`: el workflow Archivero completó sus jobs de móvil y escritorio con éxito; Calendario completó móvil y mobile-rn y su job de escritorio terminó (la compilación terminó correctamente en la consulta); Contabilidad/Conciliación completó el job móvil y el job `validate` seguía compilando escritorio. El guard SQLite terminó con éxito. Esta consulta no certifica todavía que todos los workflows estén completados.


## Registro canónico de identidad RRHH en Electron — implementación inicial

- Se añadió la tabla SQLite cifrada `rrhh_empleados`, con UUID canónico generado en Electron main, empresa referenciada por FK a `empresas.id`, cuenta local referenciada por FK a `usuarios.id`, estado activo/inactivo y usuario administrador que creó el vínculo.
- La asignación exige cuenta local activa con rol `empleado_full`, empresa existente en SQLite y actor autenticado desde la sesión IPC con rol `jefe`. El renderer no puede elegir el actor ni fijar el UUID canónico.
- Se añadió unicidad de cuenta vinculada y unicidad de referencia heredada dentro de cada empresa. La referencia heredada es solo un localizador administrativo opcional, no se interpreta como identidad confiable ni se usa para autorizar.
- Se añadieron operaciones IPC protegidas para asignar, listar (solo jefe), consultar la propia identidad (empleado) y revocar. La auditoría usa el usuario de la sesión IPC. La revocación conserva la ficha inactiva y permite reactivar el mismo registro mediante la referencia heredada cuando se vuelve a asignar.
- El preload expone estas operaciones bajo `makiElectron.db.rrhhIdentity`.
- Límite deliberado de esta primera capa: la asignación es una declaración administrativa del jefe, no una sincronización verificada con una fila de Dexie. No se migran automáticamente empleados históricos, no se habilita lectura/escritura de adjuntos y no se debe usar todavía esta capa como prueba de que el expediente Dexie corresponde a una persona real. La interfaz de RRHH aún debe integrar una asignación explícita y presentar claramente registros pendientes.
- Pendientes antes de habilitar adjuntos: pruebas automatizadas de migración/constraints y handlers IPC; reconciliación de respaldo/restauración y sincronización P2P; manejo de reasignación de cuenta/empresa y eliminación de empresa; verificación operativa en Windows; revisión de privacidad y permisos. No declarar el módulo cerrado por la mera creación de la tabla/API.


### Pruebas de la capa de identidad canónica

- Se añadió `desktop_app/electron/databaseRrhhIdentity.test.ts` con pruebas de creación de UUID, consulta propia, rechazo de cuenta/empresa inexistente o no elegible, unicidad de cuenta y referencia heredada, revocación/reactivación y rechazo de separadores de ruta/NUL.
- Estas pruebas quedaron incorporadas al repositorio, pero no se han ejecutado todavía en un runner. La CI del PR no muestra ejecuciones asociadas al HEAD actual `199595152ff60239f51bc42697781dc9970f28e6`; por tanto, el resultado de los tests permanece pendiente.
- La API permite asignación administrativa y persistencia local; aún no proporciona una pantalla de gestión ni un enlace automático fiable con Dexie. No habilitar adjuntos ni declarar autorización de expedientes completada.

## Gestión explícita de identidades desde la interfaz

- Se añadió la pestaña administrativa **Identidades laborales** en Recursos Humanos, visible únicamente para jefatura.
- La pantalla obtiene las identidades persistidas y las cuentas candidatas desde Electron main. El nuevo IPC `rrhh:listEligibleUsers` exige sesión con rol `jefe` y devuelve solo cuentas locales activas con rol `empleado_full`.
- La interfaz permite asignar empresa SQLite, cuenta y nombre laboral confirmado por jefatura, además de una referencia heredada opcional. Permite revocar el vínculo conservando la ficha canónica.
- La interfaz no empareja por correo ni nombre, no migra automáticamente fichas Dexie y advierte que la referencia histórica no se verifica. El API de asignación sigue validando de nuevo en main.
- El código de esta pantalla y sus nuevos handlers se publicó en el HEAD `be33ccdd8f7f123d7683595e158f5a398b76490e`. Aún requiere CI y pruebas de interfaz/IPC en ese HEAD; no se declara validada ni se habilitan adjuntos.
- CI anterior: los cuatro workflows (Archivero, Calendario, Contabilidad/Conciliación y guard SQLite) terminaron correctamente en el HEAD `280d4dce90ac2c54219473ba14b5e4e8615e3a80`. Ese resultado no cubre los cambios posteriores de interfaz e IPC.


## Adjuntos privados cifrados de Recursos Humanos — implementación en validación

- Se incorpora un almacenamiento local privado bajo el directorio de datos de la aplicación, separado del Archivero compartido. Cada archivo se cifra con AES-256-GCM; la clave aleatoria de 256 bits se protege con safeStorage del sistema operativo. Si el cifrado del sistema no está disponible, la operación falla cerrada.
- El contenedor cifra tanto el contenido binario como los metadatos del documento. Se admiten PDF, DOC, DOCX, JPG, JPEG y PNG, con límite de 50 MiB y comprobación de firma binaria.
- Las rutas se derivan en Electron main de la identidad canónica SQLite (empresa y UUID de empleado); no se acepta una ruta física ni una empresa elegida por el renderer.
- Los canales IPC de subida, listado y lectura permiten a un empleado operar solo sobre su identidad autenticada. Jefatura puede cargar, consultar y eliminar documentos de fichas activas. Cada operación de cambio registra auditoría sin incluir contenido documental.
- El preload expone makiElectron.db.rrhhDocuments. La pestaña Identidades laborales incorpora gestión de archivos por ficha canónica; el empleado dispone de carga y consulta de su propio expediente.
- Los archivos antiguos registrados solo por nombre en Dexie no se convierten ni se consideran adjuntos cargados. No se reutiliza folder:saveUploadedFile ni el Archivero compartido.
- Se añadieron pruebas unitarias para cifrado en reposo, rechazo sin cifrado del sistema, validación de metadatos, permisos por rol, aislamiento entre empresas y auditoría.
- Estado: código publicado en la rama feat/rrhh-integral; la ejecución CI del HEAD con los dos ajustes de pruebas aún debe terminar. No se declara esta integración aprobada hasta ver tests y compilación verdes. El PR permanece en borrador y sin fusionar.

- Limitación crítica pendiente: los archivos privados locales todavía no se incorporan al respaldo integral SQLite + Dexie ni a la sincronización P2P. No debe asumirse recuperación en otro equipo o tras reinstalar Windows; antes de producción hay que implementar backup/restore cifrado portable, rotación/recuperación de clave y pruebas de restauración.
