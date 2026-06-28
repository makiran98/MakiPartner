/* eslint-disable react-refresh/only-export-components */
/* eslint-disable react/only-export-components */
import { createContext, useContext, useState, type ReactNode } from 'react'

// ─── Tipos (espejados de Empresas.tsx para no crear dependencia circular) ─────
export type CategoriaNegocio = string

export interface Empresa {
  id: number
  nombre: string
  ruc: string
  tipo: string
  sector: string
  categoriaNegocio: string
  responsable: string
  email: string
  telefono: string
  ciudad: string
  fechaInicio: string
  estado: string
  salud: number
  pendientes: number
  completados: number
  ultimaActividad: string
  regimen: string
  obligadoContabilidad: boolean
}

// ─── Datos iniciales (fuente única de verdad) ─────────────────────────────────
const EMPRESAS_INIT: Empresa[] = [
  {
    id: 1, nombre: 'Tech Solutions S.A.', ruc: '1792451230001',
    tipo: 'S.A.', sector: 'Tecnología', categoriaNegocio: 'Contribuyente Especial', responsable: 'Carlos Vera', email: 'cvera@techsol.ec',
    telefono: '02 234 5678', ciudad: 'Quito', fechaInicio: '2021-03-15',
    estado: 'Al día', salud: 92, pendientes: 5, completados: 48,
    ultimaActividad: 'Hace 2 horas', regimen: 'Régimen General', obligadoContabilidad: true
  },
  {
    id: 2, nombre: 'Importadora Delta Cía. Ltda.', ruc: '0990834761001',
    tipo: 'Cía. Ltda.', sector: 'Comercio', categoriaNegocio: 'Sociedad', responsable: 'Ana Bermúdez', email: 'abermudez@delta.ec',
    telefono: '04 256 8901', ciudad: 'Guayaquil', fechaInicio: '2020-07-01',
    estado: 'Pendiente', salud: 61, pendientes: 18, completados: 31,
    ultimaActividad: 'Ayer', regimen: 'Régimen General', obligadoContabilidad: true
  },
  {
    id: 3, nombre: 'Grupo Inversiones Norte', ruc: '1791234560001',
    tipo: 'S.A.', sector: 'Finanzas', categoriaNegocio: 'Contribuyente Especial', responsable: 'Roberto Pinto', email: 'rpinto@ginorte.ec',
    telefono: '06 301 2234', ciudad: 'Ibarra', fechaInicio: '2022-01-10',
    estado: 'Al día', salud: 88, pendientes: 2, completados: 57,
    ultimaActividad: 'Hace 3 días', regimen: 'Régimen General', obligadoContabilidad: true
  },
  {
    id: 4, nombre: 'Distribuidora Andes S.A.', ruc: '0690112340001',
    tipo: 'S.A.', sector: 'Distribución', categoriaNegocio: 'Sociedad', responsable: 'Lucía Moreno', email: 'lmoreno@andes.ec',
    telefono: '07 145 6789', ciudad: 'Cuenca', fechaInicio: '2019-11-20',
    estado: 'Urgente', salud: 34, pendientes: 47, completados: 14,
    ultimaActividad: 'Hace 1 hora', regimen: 'Régimen General', obligadoContabilidad: true
  },
  {
    id: 5, nombre: 'Comercial El Prado', ruc: '1790987650001',
    tipo: 'Persona Natural', sector: 'Retail', categoriaNegocio: 'Persona Natural Obligada', responsable: 'Tomás Hidalgo', email: 'thidalgo@elprado.ec',
    telefono: '02 567 8910', ciudad: 'Quito', fechaInicio: '2023-04-05',
    estado: 'Al día', salud: 76, pendientes: 9, completados: 42,
    ultimaActividad: 'Hace 5 días', regimen: 'RIMPE - Emprendedor', obligadoContabilidad: true
  },
  {
    id: 6, nombre: 'Panadería San Miguel', ruc: '1756789010001',
    tipo: 'Persona Natural', sector: 'Alimentación', categoriaNegocio: 'Persona Natural No Obligada', responsable: 'Miguel Castillo', email: 'mcastillo@sanmiguel.ec',
    telefono: '099 876 5432', ciudad: 'Ambato', fechaInicio: '2023-09-01',
    estado: 'Pendiente', salud: 55, pendientes: 12, completados: 8,
    ultimaActividad: 'Hace 1 semana', regimen: 'RIMPE - Negocio Popular', obligadoContabilidad: false
  },
]

// ─── Contexto ─────────────────────────────────────────────────────────────────
interface EmpresasContextType {
  empresas: Empresa[]
  activeEmpresaId: number | null
  setActiveEmpresaId: (id: number | null) => void
  addEmpresa: (e: Empresa) => void
  updateEmpresa: (e: Empresa) => void
  removeEmpresa: (id: number) => void
}

const EmpresasContext = createContext<EmpresasContextType | undefined>(undefined)

export function EmpresasProvider({ children }: { children: ReactNode }) {
  const [empresas, setEmpresas] = useState<Empresa[]>(EMPRESAS_INIT)
  const [activeEmpresaId, setActiveEmpresaId] = useState<number | null>(EMPRESAS_INIT.length > 0 ? EMPRESAS_INIT[0].id : null)

  const addEmpresa = (e: Empresa) => setEmpresas(prev => [...prev, e])
  const updateEmpresa = (e: Empresa) => setEmpresas(prev => prev.map(x => x.id === e.id ? e : x))
  const removeEmpresa = (id: number) => setEmpresas(prev => prev.filter(x => x.id !== id))

  return (
    <EmpresasContext.Provider value={{ empresas, activeEmpresaId, setActiveEmpresaId, addEmpresa, updateEmpresa, removeEmpresa }}>
      {children}
    </EmpresasContext.Provider>
  )
}

export function useEmpresas() {
  const ctx = useContext(EmpresasContext)
  if (!ctx) throw new Error('useEmpresas must be used within EmpresasProvider')
  return ctx
}
