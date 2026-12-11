# Notificaciones fiscales push

La implementación incluye:

- Registro de tokens FCM desde la PWA en `despachos/{codigo}/push_tokens/{uid}`.
- Service worker `mobile_app/public/firebase-messaging-sw.js` para mostrar avisos cuando la PWA está en segundo plano.
- Cloud Function programada diariamente a las 08:00, zona horaria `America/Guayaquil`, que busca vencimientos dentro de los próximos siete días.
- Registro idempotente por obligación y día para evitar notificaciones duplicadas.
- Eliminación de tokens FCM que el servicio marque como no registrados.

## Requisitos de activación

1. En Firebase Console del proyecto `makipartner`, habilitar Firebase Cloud Messaging y generar/consultar la clave pública Web Push (VAPID).
2. Configurar `VITE_FIREBASE_VAPID_KEY` en el entorno de compilación de `mobile_app`. El archivo `.env.example` muestra el nombre de la variable; no se debe subir una clave privada.
3. Confirmar que el `messagingSenderId` del service worker corresponde al número de proyecto real de Firebase. El repositorio contiene actualmente dos valores distintos en las configuraciones de escritorio y móvil; deben reconciliarse con Firebase Console antes de habilitar producción.
4. Las reglas de Firestore deben permitir que un usuario autenticado escriba y lea únicamente su propio documento `despachos/{codigo}/push_tokens/{uid}`, verificando `request.auth.uid == uid`. No abrir la colección completa a escritura pública.
5. Desplegar la función desde el proyecto Firebase correcto: `firebase deploy --only functions`. Cloud Scheduler requiere que el proyecto tenga habilitada la facturación/plan compatible.
6. Publicar la PWA por HTTPS; los service workers y FCM Web Push no funcionan en un origen HTTP normal.

## Validación

- CI compila el código TypeScript de `functions/`.
- La entrega real de push requiere VAPID, reglas de Firestore, despliegue de la función y prueba en un dispositivo autorizado. No se considera activa solo por compilar.
