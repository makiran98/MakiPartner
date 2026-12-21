# Plan de cierre integral de MakiPartner

**Alcance aprobado:** 8 de diciembre de 2026. Este documento fija el orden y los límites funcionales acordados para completar el proyecto.

## Criterios generales
- No declarar una fase terminada por compilación solamente.
- Separar pruebas automatizadas, revisión técnica y validación física/operativa.
- La validación física integral se realizará al final de las fases 1 y 3 con el contador, usando documentos y equipos reales.
- Registrar resultados, incidencias y evidencias por fase.
- No incorporar funcionalidades excluidas del alcance.

## Fase 1 — Motor contable y pruebas automatizadas
**Objetivo:** cerrar la implementación y las pruebas automatizadas de las operaciones contables antes de la prueba integral con el contador.

Alcance:
- Conciliación bancaria y análisis de extractos.
- Importación y lectura de documentos contables.
- Plan de cuentas, asientos y partida doble.
- Cobros, pagos y liquidaciones parciales.
- Libro mayor y balance de comprobación.
- Cierre contable.
- Estados financieros y exportaciones.
- Integración de OCR/facturas con los asientos, sin contabilizar documentos no soportados.

Criterios de salida:
1. Pruebas automatizadas de servicios y rutas de integración críticas aprobadas.
2. Sin errores conocidos de integridad, duplicación o descuadre en los casos cubiertos.
3. Build de escritorio y CI aprobados para el HEAD exacto.
4. Lista explícita de límites conocidos y casos no soportados.
5. Prueba integral con el contador al final; no declarar validación real antes de realizarla.

**Estado de partida:** en el HEAD 56bc149d55c740841c0459e10cb516730e140dbf, el workflow de contabilidad reportó 24 archivos de prueba y 183 pruebas aprobadas, junto con build de escritorio y build móvil aprobados. Es una línea base automatizada, no el cierre total de la fase.

## Fase 2 — Respaldo, restauración y protección de datos
**Objetivo:** completar el ciclo de vida del respaldo, no solamente su exportación.
- Respaldo integral de SQLite y Dexie.
- Cifrado y gestión segura de claves.
- Restauración integral y transaccional.
- Validación de integridad, hashes, versiones y compatibilidad.
- Rollback ante fallos y protección contra sobrescritura.
- Migración segura de instalaciones existentes.
- Adjuntos y archivos vinculados a registros.
- Pruebas de corrupción, interrupción, recuperación y reapertura.

Criterio de salida: respaldar, restaurar y verificar una instalación de prueba completa sin pérdida, duplicación ni corrupción de datos.

## Fase 3 — Conectividad local y remota
**Objetivo:** que MakiPartner funcione de forma segura dentro y fuera de la oficina.
1. LAN directa.
2. WireGuard para acceso remoto.
3. P2P seguro con autenticación de dispositivos y permisos por usuario/empresa.
4. Sincronización bidireccional, cola offline, resolución explícita de conflictos y recuperación tras desconexiones.
5. Servidor propio como etapa posterior para sincronizar aunque el equipo principal esté apagado.

Criterios de salida: sin exposición de servicios internos a Internet; sin suplantación ni tokens globales compartidos; sin pérdida silenciosa de cambios; pruebas físicas entre equipos y validación con el contador al final.

## Fase 4 — Auditoría y cierre de todos los módulos
Revisar todos los módulos existentes; no asumir que están completos por aparecer en el menú. Para cada uno registrar funciones, permisos, persistencia, integraciones, errores, pruebas, rendimiento y aceptación.

Incluye empresas, contabilidad, libro mayor, estados financieros, inventario, activos, recursos humanos/nómina, calendario fiscal, OCR, importador, archivos, comunicaciones, configuración, usuarios, roles, reportes y experiencia móvil.

Criterio de salida: matriz de módulos con defectos corregidos y pruebas de regresión aprobadas.

## Fase 5 — Funciones fiscales informativas y funciones comerciales
**Exclusiones expresas:** no desarrollar facturación electrónica ni presentación/generación de declaraciones tributarias del SRI.

**Sí incluir:** calendario y avisos de obligaciones tributarias del SRI; recordatorios de vencimientos; alertas configurables y notificaciones por cliente/empresa; cuentas y autenticación; recuperación de acceso; licencias; pagos; panel de administración; actualizaciones; distribución; instaladores y publicación.

Criterio de salida: avisos tributarios informativos correctos y funciones comerciales operativas, con controles de seguridad y pruebas de extremo a extremo.

## Fase 6 — Preparación y lanzamiento
- Pruebas de aceptación de extremo a extremo.
- Instalación, actualización y desinstalación en equipos limpios.
- Rendimiento con volúmenes representativos.
- Seguridad, permisos, respaldos y restauración.
- Compatibilidad de escritorio y móvil según plataformas soportadas.
- Documentación de usuario y administración.
- Procedimientos de soporte, recuperación y publicación.
- Revisión final de incidencias y aprobación de lanzamiento.

Criterio de salida: checklist de lanzamiento completo y evidencias reproducibles para la versión candidata.