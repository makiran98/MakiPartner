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


export interface SyncTableMutation {
  table: string;
  action: 'add' | 'put' | 'delete';
  obj?: unknown;
  key?: unknown;
}

/** Solo permite mutaciones de tablas de negocio incluidas en la política P2P. */
export function esMutacionSincronizable(value: unknown): value is SyncTableMutation {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const mutation = value as Record<string, unknown>;
  if (typeof mutation.table !== 'string' || !TABLES_TO_SYNC.includes(mutation.table as typeof TABLES_TO_SYNC[number])) return false;
  if (!['add', 'put', 'delete'].includes(String(mutation.action))) return false;
  if (mutation.action === 'delete') return mutation.key !== undefined && mutation.key !== null;
  return !!mutation.obj && typeof mutation.obj === 'object' && !Array.isArray(mutation.obj);
}
