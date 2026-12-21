import Dexie, { type Table } from 'dexie';

// ─── Interfaces Principales ───────────────────────────────────────────────────

export interface EmpresaEntity {
  id?: number;
  nombre: string;
  ruc: string;
  tipo: string;
  sector: string;
  categoriaNegocio: string;
  responsable: string;
  email: string;
  telefono: string;
  ciudad: string;
  fechaInicio: string;
  estado: string;
  salud: number;
  pendientes: number;
  completados: number;
  ultimaActividad: string;
  regimen: string;
  obligadoContabilidad: boolean;
  /** Responsabilidades fiscales confirmadas; ausente = pendiente de confirmar. */
  responsabilidadesTributarias?: import('../../../shared/calendarioFiscalRules').ResponsabilidadesTributarias;
  /** Atributos fiscales independientes; null/ausente = pendientes de validar con SRI. */
  esContribuyenteEspecial?: boolean | null;
  esAgenteRetencion?: boolean | null;
  esSectorPublico?: boolean | null;
  domicilioGalapagos?: boolean | null;
  /** Feriados locales oficiales confirmados para esta empresa. */
  feriadosLocales?: string[];
  fuenteFeriadosLocales?: string;
  provincia?: string;
  canton?: string;
  is_locked?: number; // 0 = no, 1 = yes
}

export interface ConfiguracionEntity {
  id?: number;
  pais: string;
  tema: string;
  modoDiscreto: boolean;
  notifSonido: boolean;
}

export interface ActivoEstudioEntity {
  id?: string; // UID
  empresaId?: number;
  nombre: string;
  categoria: string;
  marca: string;
  modelo: string;
  serial: string;
  estado: string;
  valorCompra: number;
  cantidad: number;
  vidaUtilAnios: number;
  fechaAdquisicion: string;
  ultimoMantenimiento: string | null;
  proximoMantenimiento: string | null;
  descripcion: string;
}

export interface VacacionEntity {
  id?: number;
  empresaId?: string;
  empleadoId?: number;
  empleado: string;
  fechas: string;
  dias: number;
  estado: string; // 'pendiente' | 'aprobado' | 'rechazado'
}

export interface AsistenciaNovedadEntity {
  id?: string;
  empresaId: string;
  empleadoId: number;
  tipo: 'asistencia' | 'ausencia' | 'permiso' | 'horas_extra' | 'vacacion';
  fechaInicio: string;
  fechaFin: string;
  horas: number;
  motivo: string;
  estado: 'pendiente' | 'aprobado' | 'rechazado';
  aprobadoPor?: string;
  creadoEn: string;
  actualizadoEn: string;
}

export interface ReferenciaEntity {
  id?: number;
  empresaId?: string;
  empleadoId?: number;
  empleado: string;
  doc: string;
  estado: string; // 'Verificado' | 'Faltante'
  fecha: string;
  archNombre?: string;
}

/** Personal contratado por el despacho contable. No pertenece a ninguna empresa cliente. */
export interface PersonalInternoEntity {
  id?: number;
  nombre: string;
  rol: string;
  departamento: string;
  salario: string;
  estado: string;
  avatar: string;
  email?: string;
  telefono?: string;
  identificacion?: string;
  fechaIngreso?: string;
  fechaSalida?: string;
  tipoContrato?: 'indefinido' | 'plazo_fijo' | 'ocasional' | 'jornada_parcial' | 'obra' | 'servicios' | 'otro';
  jornada?: 'completa' | 'parcial' | 'por_horas' | 'otra';
  horasSemanales?: number;
  afiliacionIess?: 'afiliado' | 'pendiente' | 'no_aplica';
  regionLaboral?: 'sierra' | 'costa' | 'galapagos' | 'amazonia';
  decimoTerceroModalidad?: 'mensualizado' | 'acumulado';
  decimoCuartoModalidad?: 'mensualizado' | 'acumulado';
  fondoReservaModalidad?: 'mensualizado' | 'acumulado' | 'no_corresponde';
  rrhhDocumentId?: string;
}

export interface VacacionPersonalEntity {
  id?: number; empleadoId?: number; empleado: string; fechas: string; dias: number; estado: string;
}
export interface ReferenciaPersonalEntity {
  id?: number; empleadoId?: number; empleado: string; doc: string; estado: string; fecha: string; archNombre?: string;
}
export interface AsistenciaPersonalEntity {
  id?: string; empleadoId: number; tipo: 'asistencia' | 'ausencia' | 'permiso' | 'horas_extra' | 'vacacion';
  fechaInicio: string; fechaFin: string; horas: number; motivo: string;
  estado: 'pendiente' | 'aprobado' | 'rechazado'; aprobadoPor?: string; creadoEn: string; actualizadoEn: string;
}

export interface CuentaContableEntity {
  id?: string;        // ej: "1.1.01"
  empresaId: string;
  codigo: string;     // "1.1.01"
  nombre: string;     // "Caja General"
  tipo: 'activo' | 'pasivo' | 'patrimonio' | 'ingreso' | 'costo' | 'gasto';
  naturaleza: 'deudora' | 'acreedora';
  nivel: number;
  padreId: string | null;
}

export interface AsientoContableEntity {
  id?: string;
  empresaId: string;
  fecha: string;
  descripcion: string;
  documentoRef?: string; // id de factura o documento asociado
  lineas: {
    cuentaId: string;
    cuentaCodigo: string;
    cuentaNombre: string;
    debe: number;
    haber: number;
  }[];
  total: number; // Suma del debe (que debe ser igual al haber)
  estado: 'borrador' | 'asentado';
}

export interface CobroPagoDocumentoEntity {
  id: string;
  empresaId: string;
  documentoRef: string;
  tipoOperacion: 'compra' | 'venta';
  terceroRuc: string;
  fecha: string;
  importeCentavos: number;
  metodo: 'efectivo' | 'transferencia' | 'cheque' | 'tarjeta' | 'otro';
  referencia: string;
  idempotencyKey: string;
  asientoPagoId: string;
  cuentaMovimientoCodigo: string;
  creadoEn: string;
}

export interface EmpleadoClienteEntity {
  id?: number;
  empresaId?: string; // empresa legal a la que pertenece el empleado; undefined = pendiente de asignación
  nombre: string;
  rol: string;
  departamento: string;
  salario: string;
  estado: string; // 'Activo' | 'Inactivo' | 'Postulante' | 'Entrevista' | 'Prueba'
  avatar: string;
  email?: string;
  telefono?: string;
  identificacion?: string;
  codigoBanco?: string;
  tipoCuentaBancaria?: 'AHO' | 'CTE';
  numeroCuentaBancaria?: string;
  ciudad?: string;
  direccion?: string;
  contratoNombre?: string;
  /** Referencia al documento cifrado almacenado por el proceso principal de Electron. */
  rrhhDocumentId?: string;
  fechaIngreso?: string;
  fechaSalida?: string;
  tipoContrato?: 'indefinido' | 'plazo_fijo' | 'ocasional' | 'jornada_parcial' | 'obra' | 'servicios' | 'otro';
  jornada?: 'completa' | 'parcial' | 'por_horas' | 'otra';
  horasSemanales?: number;
  afiliacionIess?: 'afiliado' | 'pendiente' | 'no_aplica';
  regionLaboral?: 'sierra' | 'costa' | 'galapagos' | 'amazonia';
  decimoTerceroModalidad?: 'mensualizado' | 'acumulado';
  decimoCuartoModalidad?: 'mensualizado' | 'acumulado';
  fondoReservaModalidad?: 'mensualizado' | 'acumulado' | 'no_corresponde';
}

export interface HistorialInventarioEntity {
  id?: number;
  empresaId: number;
  empresaNombre: string;
  empresaRuc: string;
  documentoId: string;
  titulo: string;
  fecha: string;
  compartidoCon: string[];
  items: any[]; // Array of ItemInventario
}

export interface MiembroEquipoEntity {
  id?: string;
  nombre: string;
  email: string;   // usado como username (sin @, sin dominio)
  role: string;
  pin?: string;     // PIN verificado en SQLite; no se persiste en Dexie
  password?: string; // jefe
  codigoDespacho?: string; // jefe
}

export interface EventoFiscalEntity {
  id?: string;
  fecha: string;
  titulo: string;
  tipo: string;
  descripcion: string;
  clientesIds: string[]; // 'all' or list of ids
  declaradoPor: Record<string, boolean>;
  periodo?: string;
  obligacion?: string;
  fuente?: string;
  fechaBase?: string;
}

export interface EstadoEventoFiscalEntity {
  id: string;
  empresaId: string;
  eventoId: string;
  declarado: boolean;
  actualizadoEn: string;
}

export interface MensajeChatEntity {
  id?: string;
  autorId: string;
  autorNombre: string;
  texto: string;
  hora: string; // ISO string
  leido: boolean;
  tipo: 'texto' | 'sistema' | 'archivo';
  receptorId: string | null; // null = para todos
}

export interface NormativaFiscalEntity {
  id?: string; // e.g. "ecuador-2026"
  pais: string;
  anio: number;
  reglas: string; // JSON stringified rules
  fechaImportacion: string;
  pdfBlob?: Blob;   // Archivo original guardado para visualización
  pdfNombre?: string; // Nombre original del archivo
  archivoBlob?: Blob; // Archivo de calendario estructurado o PDF original
  archivoNombre?: string;
  formatoArchivo?: string;
}

// Registro de mutaciones hechas en modo offline para sincronizar al reconectar
export interface ArchiveroDocumentoEntity {
  id?: number;
  identidadFiscalHash: string;
  empresaId?: string;
  nombreArchivo: string;
  rutaArchivo: string;
  fechaRegistro: string;
  revisionAprobada?: boolean;
  revisionAprobadaEn?: string;
}

export interface SyncQueueEntity {
  id?: number;        // autoincremental
  table: string;      // nombre de la tabla afectada
  action: 'put' | 'add' | 'delete'; // tipo de operación
  key: any;           // clave primaria del registro
  obj: any;           // objeto completo (null si es delete)
  timestamp: number;  // Date.now() cuando ocurrió
  status: 'pending' | 'sent'; // estado del envío
}

// ─── Clase Database Dexie ─────────────────────────────────────────────────────
export class MakiDatabase extends Dexie {
  empresas!: Table<EmpresaEntity, number>;
  configuracion!: Table<ConfiguracionEntity, number>;
  activosEstudio!: Table<ActivoEstudioEntity, string>;
  empleadosCliente!: Table<EmpleadoClienteEntity, number>;
  personalInterno!: Table<PersonalInternoEntity, number>;
  vacacionesPersonal!: Table<VacacionPersonalEntity, number>;
  referenciasPersonal!: Table<ReferenciaPersonalEntity, number>;
  asistenciaPersonal!: Table<AsistenciaPersonalEntity, string>;
  inventarioCliente!: Table<HistorialInventarioEntity, number>;
  miembrosEquipo!: Table<MiembroEquipoEntity, string>;
  eventosFiscales!: Table<EventoFiscalEntity, string>;
  estadoEventosFiscales!: Table<EstadoEventoFiscalEntity, string>;
  mensajesChat!: Table<MensajeChatEntity, string>;
  normativasFiscales!: Table<NormativaFiscalEntity, string>;
  syncQueue!: Table<SyncQueueEntity, number>;
  vacacionesCliente!: Table<VacacionEntity, number>;
  referenciasCliente!: Table<ReferenciaEntity, number>;
  asistenciaNovedades!: Table<AsistenciaNovedadEntity, string>;
  cuentasContables!: Table<CuentaContableEntity, string>;
  asientosContables!: Table<AsientoContableEntity, string>;
  cobrosPagos!: Table<CobroPagoDocumentoEntity, string>;
  archiveroDocumentos!: Table<ArchiveroDocumentoEntity, number>;
  archiveroConfig!: Table<Record<string, unknown>, string>;
  inventarioProductos!: Table<any, string>;
  inventarioBodegas!: Table<any, string>;
  inventarioMovimientos!: Table<any, string>;
  inventarioExistencias!: Table<any, string>;
  inventarioOperaciones!: Table<any, string>;
  inventarioLotes!: Table<any, string>;
  inventarioConfigContable!: Table<any, string>;
  inventarioFacturasOCR!: Table<any, string>;

  constructor() {
    super('MakiPartnerDB');
    
    // Esquema versión 5: agrega campo codigoDespacho para el jefe
    this.version(5).stores({
      empresas: '++id, ruc, nombre, estado, ciudad',
      configuracion: '++id',
      activosEstudio: 'id, categoria, estado',
      empleadosCliente: '++id, estado, departamento',
      inventarioCliente: '++id, empresaId',
      miembrosEquipo: 'id, role, email',
      eventosFiscales: 'id, fecha, tipo',
      mensajesChat: 'id, hora, receptorId',
      normativasFiscales: 'id, pais, anio'
    });

    // Esquema versión 6: agrega tabla syncQueue para cola de mutaciones offline
    this.version(6).stores({
      empresas: '++id, ruc, nombre, estado, ciudad',
      configuracion: '++id',
      activosEstudio: 'id, categoria, estado',
      empleadosCliente: '++id, estado, departamento',
      inventarioCliente: '++id, empresaId',
      miembrosEquipo: 'id, role, email',
      eventosFiscales: 'id, fecha, tipo',
      mensajesChat: 'id, hora, receptorId',
      normativasFiscales: 'id, pais, anio',
      syncQueue: '++id, table, action, timestamp, status'
    });

    // Esquema versión 7: agrega tablas de RRHH (vacaciones y referencias)
    this.version(7).stores({
      empresas: '++id, ruc, nombre, estado, ciudad',
      configuracion: '++id',
      activosEstudio: 'id, categoria, estado',
      empleadosCliente: '++id, estado, departamento',
      inventarioCliente: '++id, empresaId',
      miembrosEquipo: 'id, role, email',
      eventosFiscales: 'id, fecha, tipo',
      mensajesChat: 'id, hora, receptorId',
      normativasFiscales: 'id, pais, anio',
      syncQueue: '++id, table, action, timestamp, status',
      vacacionesCliente: '++id, empleado, estado',
      referenciasCliente: '++id, empleado, estado'
    });

    // Esquema versión 8: agrega Mega Backend Contable (Partida Doble)
    this.version(8).stores({
      empresas: '++id, ruc, nombre, estado, ciudad',
      configuracion: '++id',
      activosEstudio: 'id, categoria, estado',
      empleadosCliente: '++id, estado, departamento',
      inventarioCliente: '++id, empresaId',
      miembrosEquipo: 'id, role, email',
      eventosFiscales: 'id, fecha, tipo',
      mensajesChat: 'id, hora, receptorId',
      normativasFiscales: 'id, pais, anio',
      syncQueue: '++id, table, action, timestamp, status',
      vacacionesCliente: '++id, empleado, estado',
      referenciasCliente: '++id, empleado, estado',
      cuentasContables: 'id, empresaId, codigo, tipo',
      asientosContables: 'id, empresaId, fecha, documentoRef, estado'
    });

    // Esquema versión 9: asegura que 'estado' esté indexado para asientos borrador y asentados
    this.version(9).stores({
      asientosContables: 'id, empresaId, fecha, documentoRef, estado'
    });

    // Esquema versión 10: vincula cada empleado de RRHH con una empresa.
    // Los registros históricos se conservan sin asignación para evitar
    // atribuirlos automáticamente a una empresa equivocada.
    this.version(10).stores({
      empleadosCliente: '++id, estado, departamento, empresaId'
    });

    // Esquema versión 11: registro persistente e idempotente de cobros y pagos.
    this.version(11).stores({
      cobrosPagos: 'id, empresaId, documentoRef, tipoOperacion, terceroRuc, fecha, idempotencyKey, [empresaId+idempotencyKey], [empresaId+documentoRef]'
    });

    // Esquema versión 12: índice local para detectar documentos fiscales repetidos.
    this.version(12).stores({
      archiveroDocumentos: '++id, identidadFiscalHash, empresaId, fechaRegistro'
    });
    this.version(13).stores({
      inventarioProductos: 'id, empresaId, sku, codigoBarras, nombre, categoria, activo, &[empresaId+sku], &[empresaId+codigoBarras]',
      inventarioBodegas: 'id, empresaId, nombre, nombreClave, activo, &[empresaId+nombreClave]',
      inventarioMovimientos: 'id, empresaId, productoId, tipo, creadoEn, [empresaId+productoId]',
      inventarioExistencias: 'id, empresaId, productoId, bodegaId, [empresaId+productoId+bodegaId]'
    });

    this.version(14).stores({
      inventarioOperaciones: 'id, empresaId, documentoRef, tipo, fecha, &[empresaId+idempotencyKey]'
    });

    this.version(15).stores({
      inventarioLotes: 'id, empresaId, productoId, bodegaId, numeroLote, fechaCaducidad, estado, [empresaId+productoId], [empresaId+fechaCaducidad]',
      inventarioConfigContable: 'id, empresaId, cuentaInventarioId, cuentaCostoVentasId, cuentaComprasId, activa, &[empresaId]'
    });

    this.version(16).stores({
      inventarioFacturasOCR: 'id, empresaId, numeroComprobante, documentoRef, fecha, tipo, estado, [empresaId+numeroComprobante], &[empresaId+documentoRef]'
    });

    // Esquema versión 17: aísla solicitudes y documentos RRHH por empresa y empleado.
    // Los registros históricos conservan empresaId/empleadoId ausentes hasta revisión manual.
    this.version(17).stores({
      vacacionesCliente: '++id, empleado, estado, empresaId, empleadoId, [empresaId+empleadoId], [empresaId+estado]',
      referenciasCliente: '++id, empleado, estado, empresaId, empleadoId, [empresaId+empleadoId], [empresaId+estado]'
    });

    // Esquema versión 18: asistencia y novedades laborales con aislamiento multiempresa.
    // No se crean registros históricos ni se asocian automáticamente al migrar.
    this.version(18).stores({
      asistenciaNovedades: 'id, empresaId, empleadoId, tipo, estado, fechaInicio, fechaFin, [empresaId+empleadoId], [empresaId+estado], [empleadoId+fechaInicio]'
    });

    // Esquema 19: RRHH interno del despacho, separado del personal de empresas clientes.
    // No migrar automáticamente datos antiguos: requieren revisión y asignación explícita.
    this.version(19).stores({
      personalInterno: '++id, nombre, email, estado, departamento',
      vacacionesPersonal: '++id, empleadoId, estado, [empleadoId+estado]',
      referenciasPersonal: '++id, empleadoId, estado, [empleadoId+estado]',
      asistenciaPersonal: 'id, empleadoId, tipo, estado, fechaInicio, fechaFin, [empleadoId+fechaInicio], [empleadoId+estado]'
    });

    // v20: no indexar PII ni metadatos laborales sensibles. dexie-encrypted
    // deja los campos indexados en claro; solo las claves primarias permanecen indexadas.
    this.version(20).stores({
      personalInterno: '++id',
      vacacionesPersonal: '++id',
      referenciasPersonal: '++id',
      asistenciaPersonal: 'id'
    });

    // v21: reglas y tolerancias del Archivero separadas por empresa.
    this.version(21).stores({
      archiveroConfig: 'id, empresaId'
    });

    // v22: estado de declaración aislado por empresa, separado del catálogo global.
    this.version(22).stores({
      estadoEventosFiscales: 'id, empresaId, eventoId, [empresaId+eventoId]'
    });
  }
}

export const db = new MakiDatabase();

export async function unlockDatabase(password: string) {
  // Derive a 32-byte AES key from the master password via SHA-256
  const encoder = new TextEncoder();
  const data = encoder.encode(password);
  const hash = await crypto.subtle.digest('SHA-256', data);
  const key = new Uint8Array(hash);

  const { applyEncryptionMiddleware, NON_INDEXED_FIELDS } = await import('dexie-encrypted');

  applyEncryptionMiddleware(db, key, {
    empresas:          NON_INDEXED_FIELDS,
    activosEstudio:    NON_INDEXED_FIELDS,
    empleadosCliente:  NON_INDEXED_FIELDS,
    inventarioCliente: NON_INDEXED_FIELDS,
    eventosFiscales:   NON_INDEXED_FIELDS,
    mensajesChat:      NON_INDEXED_FIELDS,
    normativasFiscales:NON_INDEXED_FIELDS,
    miembrosEquipo:    NON_INDEXED_FIELDS,
    vacacionesCliente: NON_INDEXED_FIELDS,
    referenciasCliente:NON_INDEXED_FIELDS,
    asistenciaNovedades: NON_INDEXED_FIELDS,
    personalInterno: NON_INDEXED_FIELDS,
    vacacionesPersonal: NON_INDEXED_FIELDS,
    referenciasPersonal: NON_INDEXED_FIELDS,
    asistenciaPersonal: NON_INDEXED_FIELDS,
    cuentasContables:  NON_INDEXED_FIELDS,
    asientosContables: NON_INDEXED_FIELDS,
    cobrosPagos: NON_INDEXED_FIELDS,
    archiveroDocumentos: NON_INDEXED_FIELDS,
    archiveroConfig: NON_INDEXED_FIELDS,
    inventarioProductos: NON_INDEXED_FIELDS,
    inventarioBodegas: NON_INDEXED_FIELDS,
    inventarioMovimientos: NON_INDEXED_FIELDS,
    inventarioExistencias: NON_INDEXED_FIELDS,
    inventarioOperaciones: NON_INDEXED_FIELDS,
    inventarioLotes: NON_INDEXED_FIELDS,
    inventarioConfigContable: NON_INDEXED_FIELDS,
    inventarioFacturasOCR: NON_INDEXED_FIELDS,
  }, async () => {});

  await db.open();
}

// ─── Funciones Inicializadoras ────────────────────────────────────────────────
export async function inicializarDB() {
  // Ya no inyectamos datos de prueba
  // Las tablas inician vacías para que el usuario las llene.
}
