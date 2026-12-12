/**
 * Tablas de datos de negocio compartidas entre el equipo principal y los clientes.
 *
 * Las tablas de identidad, configuración local y cola de sincronización se mantienen
 * por dispositivo y nunca se reemplazan con una copia remota.
 */
export const TABLES_TO_SYNC = [
  'empresas',
  'activosEstudio',
  'empleadosCliente',
  'inventarioCliente',
  'eventosFiscales',
  'vacacionesCliente',
  'referenciasCliente',
  'archiveroDocumentos',
  'cuentasContables',
  'asientosContables',
  'cobrosPagos',
  'inventarioProductos',
  'inventarioBodegas',
  'inventarioMovimientos',
  'inventarioExistencias',
  'inventarioOperaciones',
  'inventarioLotes',
  'inventarioConfigContable',
  'inventarioFacturasOCR',
  'archiveroConfig',
] as const;

export const PROTECTED_TABLES = new Set<string>([
  'miembrosEquipo',
  'syncQueue',
  'configuracion',
]);
