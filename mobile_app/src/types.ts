export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  despachoCode: string;
  role: 'contador_titular' | 'contador_asociado' | 'auxiliar';
  photoURL?: string;
}

export interface EmpresaMobile {
  responsabilidadesTributarias?: import('../../shared/calendarioFiscalRules').ResponsabilidadesTributarias;
  esContribuyenteEspecial?: boolean | null;
  esAgenteRetencion?: boolean | null;
  esSectorPublico?: boolean | null;
  obligadoContabilidad?: boolean;
  sector?: string;
  responsable?: string;
  fechaInicio?: string;
  domicilioGalapagos?: boolean | null;
  feriadosLocales?: string[];
  fuenteFeriadosLocales?: string;
  provincia?: string;
  canton?: string;
  id: string;
  ruc: string;
  razonSocial: string;
  nombreComercial?: string;
  regimen?: string;
  tipo?: string;
  tipoContribuyente?: string;
  categoriaNegocio?: string;
  email?: string;
  telefono?: string;
  representanteLegal?: string;
  direccion?: string;
  obligacionesPendientes?: number;
  totalComprobantes?: number;
  updatedAt?: any;
}

export interface VencimientoMobile {
  id: string;
  empresaId?: string;
  empresaNombre?: string;
  ruc?: string;
  tipoObligacion: string; // 'IVA Mensual', 'Retenciones en la Fuente', 'Impuesto a la Renta', 'Anexo ATS', etc.
  periodo: string; // '2026-09', '2026-08', etc.
  fechaLimite: string; // YYYY-MM-DD
  novenoDigito?: string;
  estado: 'pendiente' | 'declarado' | 'vencido' | 'urgente';
  montoEstimado?: number;
  notas?: string;
}

export interface EscaneoMobile {
  id?: string;
  empresaId: string;
  empresaNombre: string;
  empresaRuc: string;
  tipoComprobante: 'Factura Compra' | 'Factura Venta' | 'Nota de Venta' | 'Retención' | 'Liquidación Compra' | 'Recibo';
  fechaEmision: string;
  numeroComprobante: string;
  autorizacionSri?: string;
  subtotal: number;
  iva: number;
  total: number;
  emisorNombre?: string;
  emisorRuc?: string;
  imageUrl?: string;
  imageStoragePath?: string;
  imageThumbnail?: string;
  notas?: string;
  estado: 'pendiente' | 'procesando' | 'procesado_desktop' | 'rechazado';
  escaneadoPor: string;
  escaneadoPorNombre?: string;
  createdAt: any;
}

export interface SolicitudAprobacion {
  id: string;
  titulo: string;
  descripcion: string;
  empresaNombre: string;
  empresaRuc: string;
  tipo: 'gasto_inusual' | 'declaracion_lista' | 'ajuste_contable' | 'documento_auditoria';
  monto?: number;
  solicitadoPor: string;
  fecha: string;
  estado: 'pendiente' | 'aprobada' | 'rechazada';
  comentarioRespuesta?: string;
}
