# Arquitectura local-first de MakiPartner

## Objetivo

MakiPartner debe funcionar sin conexión a Firebase ni Supabase para sus operaciones contables. Cada instalación de escritorio conserva sus datos en el equipo local. La conectividad móvil es una capa de transporte opcional, no el origen de verdad contable.

## Fuentes de datos locales actuales

- La capa contable principal del renderer usa Dexie/IndexedDB en la base `MakiPartnerDB`.
- El proceso Electron mantiene además SQLite local en `makipartner.db` para usuarios, empresas, documentos, mensajes, auditoría y configuración.
- Estas dos bases son locales, pero son almacenes distintos. No se deben presentar como una única base ni respaldar una sin la otra.

## Arquitectura objetivo

1. **Escritorio local-first:** operaciones contables, facturas, asientos, conciliación, libros, nómina y reportes se ejecutan localmente.
2. **Móvil como cliente:** la aplicación móvil guarda una copia local y una cola de operaciones pendientes. No debe necesitar Firestore para consultar o modificar los datos propios del despacho.
3. **Puente directo en LAN:** el escritorio expone un servicio autenticado en la red local; el móvil se conecta por Wi-Fi y sincroniza solo datos autorizados.
4. **Acceso remoto opcional:** usar una VPN privada (por ejemplo WireGuard) para conectar móvil y escritorio fuera de la LAN. No abrir puertos administrativos directamente a Internet.
5. **Firebase opcional:** si se conserva, limitarlo a funciones auxiliares expresamente activadas por el usuario. No almacenar el libro contable ni hacer que el sistema deje de funcionar cuando Firebase no esté disponible.
6. **Sincronización futura con servidor propio:** para acceso cuando el equipo principal esté apagado, hará falta un nodo siempre disponible. Puede autohospedarse; no es requisito para el modo LAN.

## Reglas de sincronización

- Identidad, permisos locales, configuración específica del equipo y cola offline no se reemplazan con dumps remotos.
- Los registros de negocio se identifican con IDs estables y empresa propietaria.
- Cada mutación debe tener identificador idempotente, versión/fecha de actualización y origen.
- Conflictos contables no se resuelven con “última escritura gana”: deben bloquearse o enviarse a revisión.
- Asientos contabilizados y cierres deben tener reglas de autorización; el móvil no debe poder sobrescribirlos sin permiso.
- Todo canal remoto debe autenticar al dispositivo, cifrar el transporte, limitar intentos y revocar sesiones/dispositivos.

## Trabajo pendiente antes de producción

- Reemplazar el uso de Firestore/Storage en `mobile_app` por una interfaz de transporte intercambiable y un puente local autenticado.
- Extender la sincronización de escritorio para cubrir las tablas contables y de nómina compartidas.
- Implementar protocolo incremental con control de versiones, idempotencia, reintentos y conflictos.
- Crear respaldo/restauración integral que incluya Dexie/IndexedDB, SQLite, documentos adjuntos y metadatos; validar integridad antes de restaurar.
- Endurecer autenticación P2P, emparejamiento explícito y cifrado autenticado.
- Mantener pruebas automatizadas durante desarrollo y dejar la prueba funcional completa con datos reales para la fase final.

## Restricción de disponibilidad

Sin Firebase ni un servidor intermedio, el móvil solo puede sincronizar cuando alcanza la computadora (misma LAN o VPN) y el servicio de escritorio está encendido. Si se necesita sincronización con la computadora apagada, debe existir otro nodo siempre disponible.
