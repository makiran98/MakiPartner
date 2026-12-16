# Contrato de autorización multiempresa — Mis Empresas

Estado: propuesta técnica para revisión; no habilita por sí sola acceso a datos.

## Objetivo

Cada usuario solo puede leer o modificar empresas asignadas dentro de su despacho. El código de despacho no sustituye la autorización por empresa. El filtro de interfaz y el `empresaId` enviado por el cliente nunca son controles de seguridad. El servidor/reglas deben verificar identidad, despacho, empresa y permiso en cada lectura, consulta, escritura, descarga y subida. Si no se puede verificar, se deniega (fail closed).

## Estado observado

| Cliente | Identidad/perfil | Rutas observadas | Brecha |
|---|---|---|---|
| Desktop | Firebase Auth; perfil `usuarios/{uid}`; roles `jefe`/`empleado_full` | SQLite, P2P/MQTT, archivos | Reflejar cartera y revocación en backend/Firebase |
| Móvil web | Google Firebase Auth; perfil `users/{uid}`; roles `contador_titular`, `contador_asociado`, `auxiliar` | `despachos/{codigo}/...`; Storage para escaneos | Listeners/escrituras no limitados por cartera `empresaId`; reglas desplegadas pendientes |
| React Native | Identity Toolkit REST para Jefe; perfil `users/{uid}`; PIN empleado deshabilitado | REST `maki_sync/{codigo}/empresas` y `despachos/{codigo}/archivos_digitales` | Peticiones de datos sin ID token; perfil local no es credencial |

`usuarios` y `users`, sus roles y campos de despacho no son equivalentes de forma demostrada. No copiar carteras entre ellos sin resolver identidad y propiedad.

## Contrato canónico propuesto

El backend debe resolver desde el UID autenticado un perfil confiable con: `uid`, `despachoId`, `role`, `empresaIds`, `status` y `authorizationVersion`. La relación UID-despacho-cartera debe venir de un origen servidor confiable. Nunca confiar en `codigoDespacho`, `empresaIds`, `role`, `_mobileUserId` o `_fromMobile` enviados por el cliente. Claims personalizados pueden ayudar, pero deben revocarse/sincronizarse y no sustituyen las reglas por documento.

## Reglas obligatorias

1. Cada documento empresarial tiene `despachoId` y `empresaId` canónicos. Registros sin empresa quedan en cuarentena o flujo administrativo explícito, no visibles por defecto.
2. Lecturas, listeners, consultas, escrituras y Storage verifican UID activo, despacho y empresa asignada. Las consultas deben cumplir las reglas; no descargar colecciones completas y filtrar en memoria.
3. Escrituras validan documento existente y nuevo valor para impedir cambiar `empresaId`/`despachoId`.
4. Archivos heredan autorización de empresa desde metadatos/ruta verificados; validar rutas, traversal, enlaces simbólicos y propiedad al completar transferencias.
5. Asignar/revocar cartera exige rol administrador, auditoría y aumento de `authorizationVersion`.
6. Revocación bloquea nuevas operaciones, invalida tokens/claims o comprueba versión, limpia cachés/colas offline y rechaza mutaciones pendientes al reconectar. No retransmitir datos revocados por P2P/MQTT.
7. Datos compartidos de despacho deben estar en una lista permitida explícita y separada de datos empresariales.

## Migración segura

1. Inspeccionar reglas Firestore y Storage realmente desplegadas, índices, esquema, proyecto Firebase, proveedores Auth, claims, funciones y consumidores. No modificar reglas antes.
2. Mapear `usuarios` ↔ `users`, roles, `despachoCode` ↔ `codigoDespacho`, IDs/RUC; resolver duplicados y documentos sin empresa, sin inferir por nombre.
3. Crear perfil canónico y servicio autoritativo de asignaciones con auditoría/versión; probar en entorno no productivo.
4. Preparar reglas Firestore/Storage y pruebas Emulator Suite; denegar por defecto y eliminar consultas incompatibles.
5. Migrar Desktop, móvil web y RN al contrato común. RN debe enviar token vigente/renovable; SecureStore no sustituye autenticación. Mantener PIN deshabilitado hasta validación servidor.
6. Migrar datos con respaldo, compatibilidad acotada y fecha de retirada de rutas antiguas; no dejar rutas inseguras abiertas.
7. Probar revocación de cachés/colas offline y exigir refresco de autorización antes de mostrar datos al reconectar.
8. Desplegar por despacho piloto con auditoría y rollback seguro.

## Pruebas mínimas de aceptación

En un despacho, Contador A tiene E1/E2 y Contador B solo E2; añadir usuario sin asignación, suspendido y administrador.

- A accede E1/E2; B accede E2 y nunca E1, incluso por listener, búsqueda, exportación, archivo, escaneo, P2P, MQTT o REST.
- Manipular `empresaId`, `despachoId`, UID, carpeta o metadatos no concede acceso.
- Otro despacho no accede aunque conozca código/ruta.
- Usuario suspendido, token inválido/expirado o perfil inexistente quedan denegados.
- Revocar impide nuevas operaciones y elimina datos de caché/cola tras reconexión; no reaparecen por snapshot/rebase offline.
- Archivos movidos/eliminados no se descargan por rutas anteriores.
- Datos sin empresa y compartidos siguen política explícita.
- Ejecutar en Emulator Suite y luego staging con dispositivos por rol.

## Bloqueadores y criterio de cierre

Desde el repositorio no se pudo verificar qué reglas Firestore/Storage están desplegadas. Se necesita acceso autorizado al proyecto Firebase o exportación de reglas/índices y confirmación del esquema real. Este documento es diseño, no implementación ni prueba de seguridad. No cerrar el módulo hasta verificar reglas, tres clientes, archivos, revocación y pruebas multiusuario en el mismo commit.
