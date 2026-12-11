export type AnalisisTipo = 'factura' | 'banco' | 'contrato' | 'financiero' | 'comparador'

export interface DetalleAnalisis {
  tipo: 'success' | 'warning' | 'error' | 'info'
  titulo: string
  desc: string
}

export interface ResultadoAnalisis {
  tipo: AnalisisTipo
  titulo: string
  estado: 'exito' | 'advertencia' | 'error'
  resumen: string
  detalles: DetalleAnalisis[]
  textoExtraido?: string
}

import type { ResponsabilidadesTributarias } from '../../../shared/calendarioFiscalRules'

export interface ClientData {
  id: string
  nombre: string
  ruc: string
  tipo: 'sociedad' | 'persona_natural'
  responsabilidadesTributarias?: ResponsabilidadesTributarias
  esContribuyenteEspecial?: boolean | null
  categoriaNegocio?: string | null
  tipoEmpresa?: string | null
  regimen?: string | null
  esSectorPublico?: boolean | null
  domicilioGalapagos?: boolean | null
  feriadosLocales?: string[]
  fuenteFeriadosLocales?: string
  provincia?: string
  canton?: string
  feriadosLocales?: string[]
}

export type TaxEventType = 'principal' | 'social' | 'reporting' | 'income' | 'payroll' | 'custom'

export interface TaxEvent {
  id: string
  client: ClientData
  type: TaxEventType
  title: string
  date: Date
  status: 'pending' | 'due_soon' | 'overdue' | 'done'
  daysLeft: number
}

export interface CountryModule {
  // Analizador
  analizarFactura: (texto: string) => ResultadoAnalisis
  analizarBanco: (texto: string) => ResultadoAnalisis
  analizarContrato: (texto: string) => ResultadoAnalisis
  analizarFinanciero: (texto: string) => ResultadoAnalisis
  identificarComprobantesParaConciliacion: (files: File[]) => { banco: File | null, contable: File | null }
  
  // Calendario Fiscal
  getNombreImpuestoPrincipal: () => string
  getEntidadTributaria: () => string
  getIdentificadorFiscalNombre: () => string
  generateEvents: (
    clients: ClientData[], 
    currentMonth: Date, 
    doneEvents: string[],
    customRules: Record<number, number> | null,
    extraObligations: {title: string, date: Date}[]
  ) => TaxEvent[]

  // Empresas Dropdowns
  getTiposEmpresa: () => string[]
  getRegimenesTributarios: () => string[]
  getTiposContribuyente: () => string[]
}
