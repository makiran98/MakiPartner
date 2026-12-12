import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react'
import { useAuth } from './AuthContext'
import { authenticatedFirestoreFetch } from '../services/firebaseAuth'

// ── Tipos ──────────────────────────────────────────────────────────────────────
export interface Empresa {
  id: number
  nombre: string
  ruc: string
  tipo: string
  sector: string
  responsable: string
  email: string
  telefono: string
  ciudad: string
  regimen: string
  categoriaNegocio: string
  obligadoContabilidad: boolean
  estado: string
  salud: number
  pendientes: number
  completados: number
  ultimaActividad: string
  fechaInicio: string
  is_locked?: number
  responsabilidadesTributarias?: {
    iva?: { estado: 'pendiente' | 'aplica' | 'no_aplica'; periodicidad: 'mensual' | 'semestral' | 'ninguna' }
    retenciones?: 'pendiente' | 'aplica' | 'no_aplica'
    ice?: 'pendiente' | 'aplica' | 'no_aplica'
    impuestoRenta?: 'pendiente' | 'aplica' | 'no_aplica'
    ats?: 'pendiente' | 'aplica' | 'no_aplica'
    iessPatronal?: 'pendiente' | 'aplica' | 'no_aplica'
    decimos?: 'pendiente' | 'aplica' | 'no_aplica'
  }
  esContribuyenteEspecial?: boolean | null
  esAgenteRetencion?: boolean | null
  esSectorPublico?: boolean | null
  domicilioGalapagos?: boolean | null
  feriadosLocales?: string[]
  fuenteFeriadosLocales?: string
  provincia?: string
  canton?: string
}

interface EmpresasContextType {
  empresas: Empresa[]
  isLoading: boolean
  addEmpresa: (e: Omit<Empresa, 'id'>) => Promise<void>
  updateEmpresa: (e: Empresa) => Promise<void>
  removeEmpresa: (id: number) => Promise<void>
  refetch: () => Promise<void>
  lastSynced: Date | null
}

const EmpresasContext = createContext<EmpresasContextType | undefined>(undefined)

// ── Enviar mutación al Jefe via MQTT Bridge ─────────────────────────────────
function sendMutation(action: 'add' | 'put' | 'delete', obj: any, key?: any, senderId?: string) {
  // La app móvil envía eventos globales que la MakiBridgeContext del Jefe maneja
  // En React Native, esto se hace via fetch al relay Firebase
  console.log('[EmpresasCtx] sendMutation', action, obj)
}

const FIREBASE_BASE = 'https://firestore.googleapis.com/v1/projects/makipartner/databases/(default)/documents'

export function EmpresasProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useAuth()
  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [lastSynced, setLastSynced] = useState<Date | null>(null)

  const fetchEmpresas = useCallback(async () => {
    if (!currentUser?.codigoDespacho) return
    setIsLoading(true)
    try {
      const codigo = currentUser.codigoDespacho
      const url = `${FIREBASE_BASE}/maki_sync/${codigo}/empresas`
      const res = await authenticatedFirestoreFetch(url)
      if (res.ok) {
        const data = await res.json()
        // Parsear documentos Firestore
        const docs = data.documents || []
        const parsed: Empresa[] = docs.map((doc: any) => {
          const f = doc.fields || {}
          return {
            id: Number(f.id?.integerValue || f.id?.doubleValue || Date.now()),
            nombre: f.nombre?.stringValue || '',
            ruc: f.ruc?.stringValue || '',
            tipo: f.tipo?.stringValue || 'S.A.',
            sector: f.sector?.stringValue || '',
            responsable: f.responsable?.stringValue || '',
            email: f.email?.stringValue || '',
            telefono: f.telefono?.stringValue || '',
            ciudad: f.ciudad?.stringValue || '',
            regimen: f.regimen?.stringValue || '',
            categoriaNegocio: f.categoriaNegocio?.stringValue || '',
            obligadoContabilidad: f.obligadoContabilidad?.booleanValue || false,
            estado: f.estado?.stringValue || 'Al día',
            salud: Number(f.salud?.integerValue || f.salud?.doubleValue || 100),
            pendientes: Number(f.pendientes?.integerValue || f.pendientes?.doubleValue || 0),
            completados: Number(f.completados?.integerValue || f.completados?.doubleValue || 0),
            ultimaActividad: f.ultimaActividad?.stringValue || '',
            fechaInicio: f.fechaInicio?.stringValue || new Date().toISOString().split('T')[0],
            is_locked: Number(f.is_locked?.integerValue || 0),
            responsabilidadesTributarias: (() => {
              try { return f.responsabilidadesTributarias?.stringValue ? JSON.parse(f.responsabilidadesTributarias.stringValue) : undefined } catch { return undefined }
            })(),
            esContribuyenteEspecial: f.esContribuyenteEspecial?.nullValue === null ? null : f.esContribuyenteEspecial?.booleanValue ?? null,
            esAgenteRetencion: f.esAgenteRetencion?.nullValue === null ? null : f.esAgenteRetencion?.booleanValue ?? null,
            esSectorPublico: f.esSectorPublico?.nullValue === null ? null : f.esSectorPublico?.booleanValue ?? null,
            domicilioGalapagos: f.domicilioGalapagos?.nullValue === null ? null : f.domicilioGalapagos?.booleanValue ?? null,
            feriadosLocales: (() => { try { return f.feriadosLocales?.stringValue ? JSON.parse(f.feriadosLocales.stringValue) : [] } catch { return [] } })(),
            provincia: f.provincia?.stringValue || '',
            canton: f.canton?.stringValue || '',
            fuenteFeriadosLocales: f.fuenteFeriadosLocales?.stringValue || '',
          }
        })
        setEmpresas(parsed)
        setLastSynced(new Date())
      }
    } catch (err) {
      console.warn('[EmpresasCtx] Error fetching:', err)
    } finally {
      setIsLoading(false)
    }
  }, [currentUser?.codigoDespacho])

  useEffect(() => {
    fetchEmpresas()
  }, [fetchEmpresas])

  const addEmpresa = async (e: Omit<Empresa, 'id'>) => {
    const id = Date.now()
    const nueva: Empresa = { ...e, id }
    // La escritura remota debe confirmarse antes de reflejarla localmente.
    const codigo = currentUser?.codigoDespacho
    if (!codigo) throw new Error('No hay un despacho asociado a la sesión.')
    try {
      const response = await authenticatedFirestoreFetch(`${FIREBASE_BASE}/maki_sync/${codigo}/empresas/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            id: { integerValue: id.toString() },
            nombre: { stringValue: nueva.nombre },
            ruc: { stringValue: nueva.ruc },
            tipo: { stringValue: nueva.tipo },
            sector: { stringValue: nueva.sector },
            responsable: { stringValue: nueva.responsable },
            email: { stringValue: nueva.email },
            telefono: { stringValue: nueva.telefono },
            ciudad: { stringValue: nueva.ciudad },
            regimen: { stringValue: nueva.regimen },
            categoriaNegocio: { stringValue: nueva.categoriaNegocio },
            obligadoContabilidad: { booleanValue: nueva.obligadoContabilidad },
            estado: { stringValue: nueva.estado },
            salud: { integerValue: nueva.salud.toString() },
            pendientes: { integerValue: nueva.pendientes.toString() },
            completados: { integerValue: nueva.completados.toString() },
            ultimaActividad: { stringValue: nueva.ultimaActividad },
            fechaInicio: { stringValue: nueva.fechaInicio },
            is_locked: { integerValue: '0' },
            responsabilidadesTributarias: { stringValue: JSON.stringify(nueva.responsabilidadesTributarias ?? null) },
            esContribuyenteEspecial: nueva.esContribuyenteEspecial == null ? { nullValue: null } : { booleanValue: nueva.esContribuyenteEspecial },
            esAgenteRetencion: nueva.esAgenteRetencion == null ? { nullValue: null } : { booleanValue: nueva.esAgenteRetencion },
            esSectorPublico: nueva.esSectorPublico == null ? { nullValue: null } : { booleanValue: nueva.esSectorPublico },
            domicilioGalapagos: nueva.domicilioGalapagos == null ? { nullValue: null } : { booleanValue: nueva.domicilioGalapagos },
            feriadosLocales: { stringValue: JSON.stringify(nueva.feriadosLocales || []) },
            provincia: { stringValue: nueva.provincia || '' },
            canton: { stringValue: nueva.canton || '' },
            fuenteFeriadosLocales: { stringValue: nueva.fuenteFeriadosLocales || '' },
            _fromMobile: { booleanValue: true },
            _mobileUserId: { stringValue: currentUser?.id || '' },
            _mobileUserName: { stringValue: currentUser?.nombre || '' },
          }
        })
      })
      if (!response.ok) throw new Error(`Firestore rechazó el alta (${response.status}).`)
      setEmpresas(prev => [...prev, nueva])
      sendMutation('add', nueva, id, currentUser?.id)
    } catch (err) {
      console.warn('[EmpresasCtx] Error guardando en Firebase:', err)
      throw err
    }
  }

  const updateEmpresa = async (e: Empresa) => {
    const codigo = currentUser?.codigoDespacho
    if (!codigo) throw new Error('No hay un despacho asociado a la sesión.')
    try {
      const response = await authenticatedFirestoreFetch(`${FIREBASE_BASE}/maki_sync/${codigo}/empresas/${e.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            id: { integerValue: e.id.toString() },
            nombre: { stringValue: e.nombre },
            ruc: { stringValue: e.ruc },
            tipo: { stringValue: e.tipo },
            sector: { stringValue: e.sector },
            responsable: { stringValue: e.responsable },
            email: { stringValue: e.email },
            telefono: { stringValue: e.telefono },
            ciudad: { stringValue: e.ciudad },
            regimen: { stringValue: e.regimen },
            categoriaNegocio: { stringValue: e.categoriaNegocio },
            obligadoContabilidad: { booleanValue: e.obligadoContabilidad },
            estado: { stringValue: e.estado },
            salud: { integerValue: e.salud.toString() },
            pendientes: { integerValue: e.pendientes.toString() },
            completados: { integerValue: e.completados.toString() },
            ultimaActividad: { stringValue: e.ultimaActividad },
            fechaInicio: { stringValue: e.fechaInicio },
            is_locked: { integerValue: String(e.is_locked || 0) },
            responsabilidadesTributarias: { stringValue: JSON.stringify(e.responsabilidadesTributarias ?? null) },
            esContribuyenteEspecial: e.esContribuyenteEspecial == null ? { nullValue: null } : { booleanValue: e.esContribuyenteEspecial },
            esAgenteRetencion: e.esAgenteRetencion == null ? { nullValue: null } : { booleanValue: e.esAgenteRetencion },
            esSectorPublico: e.esSectorPublico == null ? { nullValue: null } : { booleanValue: e.esSectorPublico },
            domicilioGalapagos: e.domicilioGalapagos == null ? { nullValue: null } : { booleanValue: e.domicilioGalapagos },
            feriadosLocales: { stringValue: JSON.stringify(e.feriadosLocales || []) },
            provincia: { stringValue: e.provincia || '' },
            canton: { stringValue: e.canton || '' },
            fuenteFeriadosLocales: { stringValue: e.fuenteFeriadosLocales || '' },
            _fromMobile: { booleanValue: true },
            _mobileUserId: { stringValue: currentUser?.id || '' },
          }
        })
      })
      if (!response.ok) throw new Error(`Firestore rechazó la actualización (${response.status}).`)
      setEmpresas(prev => prev.map(x => x.id === e.id ? e : x))
      sendMutation('put', e, e.id, currentUser?.id)
    } catch (err) {
      console.warn('[EmpresasCtx] Error actualizando en Firebase:', err)
      throw err
    }
  }

  const removeEmpresa = async (id: number) => {
    const codigo = currentUser?.codigoDespacho
    if (!codigo) throw new Error('No hay un despacho asociado a la sesión.')
    const response = await authenticatedFirestoreFetch(`${FIREBASE_BASE}/maki_sync/${codigo}/empresas/${id}`, { method: 'DELETE' })
    if (!response.ok && response.status !== 404) throw new Error(`Firestore rechazó la eliminación (${response.status}).`)
    setEmpresas(prev => prev.filter(x => x.id !== id))
    sendMutation('delete', null, id, currentUser?.id)
  }

  return (
    <EmpresasContext.Provider value={{
      empresas,
      isLoading,
      addEmpresa,
      updateEmpresa,
      removeEmpresa,
      refetch: fetchEmpresas,
      lastSynced,
    }}>
      {children}
    </EmpresasContext.Provider>
  )
}

export function useEmpresas() {
  const ctx = useContext(EmpresasContext)
  if (!ctx) throw new Error('useEmpresas must be used within EmpresasProvider')
  return ctx
}
