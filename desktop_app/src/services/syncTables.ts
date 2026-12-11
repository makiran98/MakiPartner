/**
 * Tablas de datos de negocio compartidas entre el equipo principal y los clientes.
 *
 * Las tablas de identidad, configuración local, cola de sincronización y expedientes
 * laborales sensibles se mantienen por dispositivo hasta disponer de un canal privado.
 */
export const TABLES_TO_SYNC = [
  'empresas',
  'activosEstudio',
  'inventarioCliente',
  'eventosFiscales',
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
] as const;

export const PROTECTED_TABLES = new Set<string>([
  'miembrosEquipo',
  'syncQueue',
  'configuracion',
]);
