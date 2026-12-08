import Dexie, { type Table } from 'dexie';
import { validarAsientoContable } from '../services/accountingValidation';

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
  empleado: string;
  fechas: string;
  dias: number;
  estado: string; // 'pendiente' | 'aprobado' | 'rechazado'
}

export interface ReferenciaEntity {
  id?: number;
  empleado: string;
  doc: string;
  estado: string; // 'Verificado' | 'Faltante'
  fecha: string;
  archNombre?: string;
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

export interface ConciliacionBancariaDetalleEntity {
  id: string;
  comprobanteBanco: string;
  comprobanteContable: string;
  fechaBanco: string;
  fechaContable: string;
  descripcion: string;
  monto: number;
  estado: 'perfecto' | 'parcial' | 'no_registrado' | 'por_revisar';
  detalles: string;
  bancoId?: string;
  contableId?: string;
  grupoConfirmadoManualmente?: boolean;
  tipoCoincidencia?: 'uno_a_uno' | 'uno_a_varios' | 'varios_a_uno';
  tipoIncidencia?: 'posible_duplicado_bancario' | 'posible_duplicado_contable';
  bancosRelacionados?: Array<{
    id: string;
    referencia: string;
    fecha: string;
    descripcion: string;
    monto: number;
  }>;
  contabilidadesRelacionadas?: Array<{
    id: string;
    referencia: string;
    fecha: string;
    descripcion: string;
    monto: number;
  }>;
  candidatosContables?: Array<{
    id: string;
    referencia: string;
    fecha: string;
    descripcion: string;
    monto: number;
  }>;
}

export interface ConciliacionBancariaResumenEntity {
  cantidadMovimientosBanco: number;
  cantidadMovimientosContables: number;
  ingresosBanco: number;
  egresosBanco: number;
  netoBanco: number;
  ingresosContables: number;
  egresosContables: number;
  netoContable: number;
  diferenciaNeta: number;
  periodoDesde?: string | null;
  periodoHasta?: string | null;
  cantidadMovimientosContablesFueraPeriodo?: number;
}

export interface ConciliacionBancariaEntity {
  id: string;
  empresaId: string;
  fechaCreacion: string;
  estado: 'borrador' | 'aprobada';
  archivosBanco: string[];
  archivosContables: string[];
  validacionesSaldos: string[];
  resumen: ConciliacionBancariaResumenEntity;
  resultados: ConciliacionBancariaDetalleEntity[];
}

export interface EmpleadoClienteEntity {
  id?: number;
  nombre: string;
  rol: string;
  departamento: string;
  salario: string;
  estado: string; // 'Activo' | 'Inactivo' | 'Postulante' | 'Entrevista' | 'Prueba'
  avatar: string;
  email?: string;
  telefono?: string;
  ciudad?: string;
  contratoNombre?: string;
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
  pin: string;      // empleados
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
}

// Registro de mutaciones hechas en modo offline para sincronizar al reconectar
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
  inventarioCliente!: Table<HistorialInventarioEntity, number>;
  miembrosEquipo!: Table<MiembroEquipoEntity, string>;
  eventosFiscales!: Table<EventoFiscalEntity, string>;
  mensajesChat!: Table<MensajeChatEntity, string>;
  normativasFiscales!: Table<NormativaFiscalEntity, string>;
  syncQueue!: Table<SyncQueueEntity, number>;
  vacacionesCliente!: Table<VacacionEntity, number>;
  referenciasCliente!: Table<ReferenciaEntity, number>;
  cuentasContables!: Table<CuentaContableEntity, string>;
  asientosContables!: Table<AsientoContableEntity, string>;
  conciliacionesBancarias!: Table<ConciliacionBancariaEntity, string>;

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

    // Esquema versión 10: historial local de conciliaciones bancarias.
    this.version(10).stores({
      conciliacionesBancarias: 'id, empresaId, fechaCreacion, estado'
    });

    // Garantía central: ningún asiento puede quedar asentado si no cuadra.
    this.asientosContables.hook('creating', (_primKey, asiento) => {
      if (asiento.estado !== 'asentado') return;
      const validacion = validarAsientoContable(asiento);
      if (!validacion.valido) {
        throw new Error(`No se puede asentar el asiento contable: ${validacion.errores.join(' ')}`);
      }
    });

    // Los asientos asentados son inmutables; cualquier corrección debe registrarse
    // mediante un nuevo asiento de reversión/ajuste, nunca sobrescribiendo el original.
    this.asientosContables.hook('updating', (modificaciones, _primKey, asientoAnterior) => {
      if (asientoAnterior.estado === 'asentado') {
        throw new Error('No se puede modificar un asiento ya asentado. Registra un asiento de reversión o ajuste para conservar la trazabilidad.');
      }

      const asientoSiguiente = { ...asientoAnterior, ...modificaciones };
      if (asientoSiguiente.estado === 'asentado') {
        const validacion = validarAsientoContable(asientoSiguiente);
        if (!validacion.valido) {
          throw new Error(`No se puede asentar el asiento contable: ${validacion.errores.join(' ')}`);
        }
      }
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
    cuentasContables:  NON_INDEXED_FIELDS,
    asientosContables: NON_INDEXED_FIELDS,
    conciliacionesBancarias: NON_INDEXED_FIELDS,
  }, async () => {});

  await db.open();
}

// ─── Funciones Inicializadoras ────────────────────────────────────────────────
export async function inicializarDB() {
  // Ya no inyectamos datos de prueba
  // Las tablas inician vacías para que el usuario las llene.
}
