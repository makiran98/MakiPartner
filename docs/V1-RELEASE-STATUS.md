> **OBSOLETO DESDE 2026-12-21.** Este documento se conserva únicamente como antecedente histórico. La referencia operativa vigente es [PLAN-MAESTRO-CORRECCIONES-2026-12-21.md](./PLAN-MAESTRO-CORRECCIONES-2026-12-21.md). No usar sus porcentajes ni estados como situación actual.

# MakiPartner V1 — release status checkpoint

**Fecha:** 2026-12-20  
**Rama:** `feat/sqlite-progressive-migration-v1-rebased`  
**PR:** #43 (abierta; no fusionada)  
**Base:** `main` (sin cambios por este trabajo)

Este documento separa avance de implementación, validación automatizada y validación real. Los porcentajes son estimaciones de cierre de V1 basadas en las puertas de salida conocidas; no representan cobertura de código ni certificación de calidad.

## Resumen ejecutivo

| Frente | Avance estimado | Estado / bloqueo para cerrar |
|---|---:|---|
| CI y compilación | 95% | La ejecución del commit auditado terminó correctamente; falta mantener verde tras los siguientes cambios. |
| Instalador Windows | 70% | El workflow genera el instalador; falta instalarlo y probarlo en Windows real con apertura, cierre, reinicio y persistencia. |
| Conciliación bancaria | 75% | La ruta Electron usa SQLite; falta prueba integral con extracto y libro mayor reales, con datos anonimizados si se comparten. |
| Inventario | 30% | Bloqueo crítico: `inventoryService.ts` y `inventoryAdvanced.ts` todavía importan Dexie y ejecutan operaciones directas/compuestas. No activar SQLite parcialmente. |
| Empresas y aislamiento | 65% | Lectura del catálogo en SQLite; aún existen escrituras espejo/consumidores Dexie y faltan pruebas completas de cambio, permisos, bloqueo, borrado y recuperación. |
| RRHH cliente e interno | 75% | Migración SQLite e IPC con pruebas; faltan recorridos completos de formularios, aprobaciones, adjuntos y restauración en Windows empaquetado. |
| Respaldo y restauración | 45% | Contenedor y staging/journal existen; falta conectar adaptadores productivos, restauración integral, rollback y recuperación tras interrupción en Windows. |
| Archivero y documentos | 55% | Configuración/índices con SQLite; falta validar almacenamiento binario, integridad y restauración de documentos. |
| Calendario fiscal | 60% | Marcadores por empresa en SQLite; falta validar migración concurrente, recuperación y alertas reales ligadas a empresas. |
| Activos de estudio | 65% | CRUD usa SQLite con alcance por empresa; falta prueba empaquetada de CRUD, cambio de empresa y restauración. |
| Sincronización LAN/WireGuard/P2P | 50% | Hay infraestructura y controles; falta validar sincronización real, autenticación, reconexión y conflictos con varios equipos. |

**Estimación global de cierre V1: 60–65%.** La cifra está limitada por las puertas críticas de Inventario, restauración, aislamiento multiempresa y pruebas reales en Windows. No significa que solo ese porcentaje del código esté escrito.

## CI verificada en el commit auditado

Commit: `f1eae59e192403f03d9ebd14753fd1142463d9e3`.

- 16 check-runs reportados.
- 12 checks de GitHub Actions completados con `success`.
- 4 checks de Netlify con `neutral`; Netlify queda fuera del despliegue acordado y estos checks no se consideran bloqueos.
- El workflow **Build Windows installer for accountant preview** terminó en `success`.
- Esta evidencia corresponde a ese commit; cada nuevo commit requiere su propia validación.

## Trabajo paralelo, con integración secuencial

1. **Inventario (prioridad crítica):** migrar juntos productos, bodegas, existencias, movimientos, transferencias, lotes/FEFO, operaciones idempotentes, CSV/OCR y configuración contable. Lecturas y escrituras deben cambiar en el mismo corte transaccional. Cuentas y asientos contables deben conservar su flujo contable seguro separado.
2. **Empresas y permisos:** retirar escrituras espejo de Dexie solo después de migrar y probar todos los consumidores; verificar cambio de empresa, permisos por fila y recuperación.
3. **Respaldo/restauración:** terminar el contrato de los componentes SQLite, Dexie heredado, RRHH cliente, RRHH interno y documentos fiscales; verificar hashes, rollback y reinicio tras fallo.
4. **Auditoría funcional por frentes:** conciliación, RRHH, Archivero, calendario, activos y documentos; usar fixtures anonimizados y comprobar aislamiento.
5. **Instalador y red:** instalar en Windows real y ejecutar pruebas offline, reinicio, bloqueo SQLite, backup/restore y sincronización entre equipos.

Los análisis y pruebas independientes pueden avanzar en paralelo. Las escrituras que cambian los mismos archivos o contratos se integran de forma secuencial para evitar commits incompatibles.

## Regla de seguridad de migración

**No eliminar Dexie del runtime Electron todavía.** Mantener la fuente heredada y sus respaldos hasta demostrar migración idempotente y reanudable, conteos/hash reconciliados, atomicidad, aislamiento multiempresa, documentos binarios restaurables, rollback y prueba real del instalador. Dexie puede seguir existiendo para el build web si ese destino se conserva.

## Decisión de publicación

PR #43 permanece abierta y sin fusionar. No publicar ni declarar V1 terminado hasta cerrar los bloqueos críticos y repetir CI en el nuevo HEAD. Netlify no forma parte de los criterios de aceptación.
