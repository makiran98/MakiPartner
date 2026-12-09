# Conectividad remota MakiPartner: WireGuard primero, servidor propio después

## Objetivo de producto

La computadora de cada oficina conserva la base de datos contable local y puede trabajar sin Internet. La red permite que móviles y equipos autorizados accedan a esa computadora desde la oficina o desde fuera, sin hacer que Firebase/Supabase sean requisito para la operación.

## Etapa 1 — WireGuard como red privada

### Topología inicial

- PC principal de la oficina: peer WireGuard `10.77.0.1/24`, servidor P2P MakiPartner.
- Celular autorizado: peer `10.77.0.2/32`.
- Segunda computadora: peer `10.77.0.3/32`.
- Cada dispositivo genera y conserva su propia clave privada. Solo se intercambian claves públicas.
- La aplicación P2P escucha en la interfaz de red; el firewall debe permitir el puerto de aplicación solo desde la subred WireGuard y, si se desea, desde la LAN.
- No abrir el puerto de MakiPartner P2P en el router. Solo se publica el puerto UDP de WireGuard cuando la red lo permite.

### Configuración ilustrativa del equipo de oficina

Sustituir `<CLAVE_PRIVADA_OFICINA>` por la clave privada generada localmente. Nunca subir claves privadas al repositorio, enviarlas por chat ni incluirlas en reportes.

```ini
[Interface]
Address = 10.77.0.1/24
ListenPort = 51820
PrivateKey = <CLAVE_PRIVADA_OFICINA>

[Peer]
# Celular autorizado
PublicKey = <CLAVE_PUBLICA_CELULAR>
AllowedIPs = 10.77.0.2/32

[Peer]
# Computadora secundaria
PublicKey = <CLAVE_PUBLICA_PC_SECUNDARIA>
AllowedIPs = 10.77.0.3/32
```

### Configuración ilustrativa del celular

```ini
[Interface]
Address = 10.77.0.2/32
PrivateKey = <CLAVE_PRIVADA_CELULAR>

[Peer]
PublicKey = <CLAVE_PUBLICA_OFICINA>
Endpoint = <IP_PUBLICA_O_DNS_OFICINA>:51820
AllowedIPs = 10.77.0.1/32
PersistentKeepalive = 25
```

La lista `AllowedIPs` está limitada al peer de oficina para usar túnel dividido: el tráfico normal de Internet del celular no se desvía por la oficina. `PersistentKeepalive = 25` es útil para un cliente detrás de NAT que necesita mantener accesible el túnel. No debe activarse sin necesidad en todos los peers.

### Condiciones de conectividad

- En la oficina, la LAN puede seguir funcionando aunque Internet se caiga.
- Fuera de la oficina, la PC debe estar encendida, MakiPartner abierto y WireGuard activo.
- Si la oficina tiene IP pública alcanzable, normalmente basta con redirigir el puerto UDP 51820 hacia la PC/router que aloja WireGuard y permitirlo en el firewall.
- Si el proveedor usa CGNAT o bloquea conexiones entrantes, el peer de oficina no será alcanzable directamente. En ese caso se necesita un punto público intermedio; se resolverá en la etapa del servidor propio.
- No usar UPnP para abrir el puerto P2P de MakiPartner.

## Etapa 2 — Móvil y escritorio sobre la VPN

El protocolo de aplicación debe trabajar con direcciones privadas WireGuard y autenticación propia de MakiPartner. WireGuard cifra el transporte de red, pero no reemplaza usuarios, roles, permisos, aprobaciones, revocación ni auditoría dentro de MakiPartner.

El P2P actual usa WebSocket sin TLS. Eso puede operar dentro del túnel WireGuard, pero una PWA servida por HTTPS normalmente no puede abrir un WebSocket `ws://` inseguro por la política de contenido mixto del navegador. Antes de habilitar el móvil web de producción, se debe:
1. implementar WSS con certificado confiable en el puente local, o
2. usar el cliente móvil nativo para el canal de red y mantener HTTPS para la interfaz web.

No distribuir un certificado autofirmado ni desactivar la validación TLS como solución.

## Etapa 3 — Servidor propio de sincronización

Se añadirá un servidor autohospedado como nodo de sincronización, no como requisito para contabilizar:
- PC de oficina conserva su base local y puede operar offline.
- Móvil y otros equipos mantienen base local/caché y cola offline.
- El servidor recibe eventos idempotentes y sincroniza dispositivos autorizados.
- Los asientos contabilizados, cierres y períodos bloqueados no se resuelven con última escritura gana; pasan a revisión/conflicto explícito.
- Replicación cifrada, control de versiones, auditoría, backups y restauración probada.
- El servidor puede alojarse en infraestructura propia. Si se requiere disponibilidad desde cualquier lugar, debe permanecer encendido y accesible.

## Seguridad P2P aplicada en esta rama

- UPnP desactivado: MakiPartner no abre automáticamente puertos del router.
- Invitaciones criptográficamente aleatorias con expiración de 10 minutos.
- Invitaciones de un solo uso al completar la autenticación de un dispositivo autorizado.
- Los tokens `OPEN` y `ANY` se rechazan.
- Los dispositivos nuevos quedan pendientes y requieren aprobación explícita en el panel del administrador.
- Lista blanca persistida en la configuración local de SQLite.
- El rol se obtiene de la ficha del dispositivo aprobado, no del mensaje del cliente.
- Límites de tamaño y frecuencia de mensajes WebSocket.
- Validación de rutas con protección contra traversal y enlaces simbólicos.
- La IP WireGuard `10.77.0.x` tiene prioridad al mostrar la dirección del servidor.

## Pendientes antes de habilitarlo a usuarios reales

1. Validar credenciales de usuario/PIN contra el almacén local; el identificador de dispositivo enviado por el cliente no es una prueba criptográfica de identidad.
2. Definir y probar permisos por módulo y empresa; hoy no basta con autorizar un dispositivo.
3. Proteger completamente el servidor HTTP de archivos, descargas, subidas y transferencias grandes.
4. Endurecer el servidor de chat legado, que es un servicio WebSocket separado.
5. Implementar WSS para PWA o completar el cliente nativo.
6. Añadir reconexión, colas offline, idempotencia y conflictos.
7. Probar firewall, NAT, roaming, suspensión/recuperación y revocación en Windows/Android.
8. Integrar la instalación/configuración de WireGuard de forma guiada, sin almacenar claves privadas en el repositorio ni en Firebase.

## Política de datos

Firebase y Supabase no son la base de datos operativa de escritorio. La migración de los flujos móviles que hoy usan Firestore/Storage se hará por etapas: primero el canal directo y almacenamiento local móvil; después se retirará el adaptador de nube una vez que todas las funciones equivalentes estén conectadas y verificadas.


## Endurecimiento adicional incorporado en la rama

- La lista de tablas sincronizables está validada en el servidor y en el cliente. El servidor rechaza mutaciones a tablas fuera de la lista compartida.
- Los snapshots contables se filtran a las tablas compartidas y se envían en fragmentos acotados para no depender de un único mensaje WebSocket gigante.
- Los dispositivos nuevos empiezan sin permisos de archivos, sincronización o escritura. El administrador concede lectura/descarga, subida, sincronización y escritura por usuario desde el panel P2P.
- Los permisos se guardan en SQLite local y se vuelven a cargar al iniciar el servidor.
- Las descargas HTTP usan tokens distintos por sesión/usuario, con vencimiento y validación de permisos y carpetas.
- Los listados y transferencias validan nombre, carpeta, traversal y enlaces simbólicos.
- El servidor de chat legado ya no usa UPnP ni obtiene IP pública; acepta únicamente conexiones de redes privadas y limita tamaño/frecuencia. Aún necesita autenticación de usuario/dispositivo integrada con la lista blanca P2P antes de producción.
- El transporte MQTT público ya no se inicia automáticamente desde el escritorio. La sincronización contable del cliente de escritorio queda por LAN/WireGuard; no hay fallback automático a brokers públicos.
- El cliente de escritorio permite ingresar IP WireGuard/LAN y una invitación temporal, que se consume al autenticar.

## Hallazgo de auditoría del chat legado (HEAD 2d0acf0)

La revisión directa de `electron/chatServer.cjs` y su registro IPC en `electron/main.cjs` confirma un bloqueo de seguridad que impide considerar seguro el chat/transferencia de archivos:

- El WebSocket acepta un mensaje `join` validando únicamente que `userId` y `userName` sean cadenas no vacías. No verifica la cuenta SQLite, contraseña/PIN, dispositivo aprobado ni una sesión del servidor P2P seguro.
- El servidor asigna internamente el rol `empleado_full`, pero al anunciar el evento de conexión retransmite `msg.role` proporcionado por el cliente.
- Después de ese `join`, entrega `fileTransferToken` global en `online_users`. El endpoint HTTP de descarga valida ese token compartido y que el origen sea una IP privada; no comprueba una sesión o permiso individual.
- La restricción a LAN/WireGuard reduce exposición desde Internet, pero no autentica a una persona o dispositivo dentro de esa red.

**Riesgo:** cualquier equipo que alcance la red privada puede intentar suplantar la identidad de un empleado en el chat y obtener el token global de transferencia. No debe usarse el chat legado para compartir documentos sensibles ni anunciarse como canal P2P autenticado.

**Corrección requerida antes de producción:** vincular el chat a una sesión P2P ya autenticada y aprobada, derivar identidad/rol del servidor (nunca del mensaje), aplicar permisos por usuario/carpeta a cada operación HTTP y emitir tokens de descarga por sesión con expiración/revocación. Si esa integración no está lista, deshabilitar el servicio legado sin afectar el canal P2P seguro.

## Reglas de firewall iniciales

La subred de ejemplo es `10.77.0.0/24`. Permitir desde esa subred hacia el equipo principal:
- UDP 51820 para WireGuard.
- TCP 7432–7442 para WebSocket P2P si el puerto base está ocupado y el servidor elige el siguiente.
- TCP 8081–8091 para transferencias HTTP autenticadas si el puerto base está ocupado.

No publicar los puertos TCP 7432–7442 ni 8081–8091 en el router. El único puerto que puede necesitar redirección externa es el UDP de WireGuard. Ajustar el rango según los puertos reales mostrados por MakiPartner.

## Estado real y limitaciones actuales

La conexión de escritorio a escritorio ya está encaminada por LAN/WireGuard. La conexión de la PWA móvil todavía requiere el puente WSS con certificado confiable o completar el cliente nativo; una página HTTPS no debe rebajarse a WebSocket inseguro. El adaptador Firestore de Mobile Relay permanece en el proyecto como puente transitorio para la app móvil, pero no es necesario para el motor contable local.

El P2P no debe declararse terminado hasta probar:
- autenticación real de usuarios contra las credenciales locales (además de la aprobación del dispositivo);
- permisos por empresa y módulo, no solo permisos generales por usuario;
- sincronización incremental idempotente y resolución de conflictos;
- transferencias de archivos grandes por bloques con reanudación;
- autenticación del chat legado;
- WSS para PWA móvil;
- conexión real desde Android/Windows por LAN y WireGuard, con NAT, suspensión, reconexión y revocación.
