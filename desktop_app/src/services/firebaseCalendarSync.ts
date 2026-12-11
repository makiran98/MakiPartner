import { collection, doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { auth, firestore } from '../firebase/config'
import { db, type EmpresaEntity } from '../db/database'
import { EmpresaSchema } from '../schemas/empresaSchema'
import type { TaxEvent } from '../countries/types'

const isoDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

/**
 * Sincroniza la ficha de empresa y vencimientos del calendario de escritorio
 * con la misma ruta Firestore que consume la PWA móvil.
 */
export async function publicarEmpresasCalendario(codigoDespacho: string, empresas: EmpresaEntity[]): Promise<void> {
  if (!auth.currentUser || !codigoDespacho) return
  await Promise.all(empresas.map(async empresa => {
    const id = String(empresa.id)
    const ref = doc(firestore, 'despachos', codigoDespacho, 'empresas', id)
    const data = {
      id,
      razonSocial: empresa.nombre,
      nombreComercial: empresa.nombre,
      ruc: empresa.ruc,
      tipo: empresa.tipo,
      categoriaNegocio: empresa.categoriaNegocio,
      regimen: empresa.regimen,
      responsabilidadesTributarias: empresa.responsabilidadesTributarias ?? null,
      esContribuyenteEspecial: empresa.esContribuyenteEspecial ?? null,
      esAgenteRetencion: empresa.esAgenteRetencion ?? null,
      esSectorPublico: empresa.esSectorPublico ?? null,
      domicilioGalapagos: empresa.domicilioGalapagos ?? null,
      provincia: empresa.provincia || '',
      canton: empresa.canton || '',
      feriadosLocales: empresa.feriadosLocales || [],
      fuenteFeriadosLocales: empresa.fuenteFeriadosLocales || '',
      _updatedFromDesktop: true
    }
    const existing = (await getDoc(ref)).data()
    const same = existing && Object.entries(data).every(([key, value]) => JSON.stringify(existing[key]) === JSON.stringify(value))
    if (!same) await setDoc(ref, { ...data, updatedAt: serverTimestamp() }, { merge: true })
  }))
}

export async function publicarEventosCalendario(codigoDespacho: string, eventos: TaxEvent[]): Promise<void> {
  if (!auth.currentUser || !codigoDespacho) return
  for (const evento of eventos) {
    const id = evento.id
    const ref = doc(firestore, 'despachos', codigoDespacho, 'vencimientos', id)
    const existing = await getDoc(ref)
    const previous = existing.data()
    const estado = previous?.estado === 'declarado' || evento.status === 'done'
      ? 'declarado'
      : evento.status === 'overdue' ? 'vencido' : 'pendiente'
    const parts = id.split('-')
    const obligation = parts[2] || evento.type
    const period = parts.slice(3).join('-')
    const tipoObligacion = obligation === 'iva' ? 'IVA' : obligation === 'ice' ? 'ICE (Formulario 105)' : obligation === 'impuestoRenta' ? 'Impuesto a la Renta' : obligation === 'ats' ? 'ATS' : obligation === 'retenciones' ? 'Retenciones en la Fuente' : evento.title
    const data = {
      id,
      empresaId: evento.client.id,
      empresaNombre: evento.client.nombre,
      ruc: evento.client.ruc,
      tipoObligacion,
      periodo: period,
      fechaLimite: isoDate(evento.date),
      novenoDigito: evento.client.ruc?.replace(/\D/g, '')[8] || '',
      estado,
      fuente: 'calendario_escritorio',
      _updatedFromDesktop: true
    }
    const same = previous && Object.entries(data).every(([key, value]) => key === 'estado' ? previous.estado === value : JSON.stringify(previous[key]) === JSON.stringify(value))
    if (!same) await setDoc(ref, { ...data, updatedAt: serverTimestamp() }, { merge: true })
  }
}

/**
 * Recibe empresas creadas/editadas desde la PWA y estados de vencimiento declarados.
 * Solo importa identificadores numéricos, compatibles con la clave primaria local.
 */
export function escucharCambiosCalendarioMovil(codigoDespacho: string): () => void {
  if (!auth.currentUser || !codigoDespacho) return () => {}
  const stopEmpresas = onSnapshot(
    collection(firestore, 'despachos', codigoDespacho, 'empresas'),
    snapshot => {
      void (async () => {
        for (const remote of snapshot.docs) {
          const data = remote.data()
          if (data._creadoDesdeMovil !== true || !/^\\d+$/.test(remote.id)) continue
          const id = Number(remote.id)
          const previous = await db.empresas.get(id)
          const mapped = EmpresaSchema.parse({
            ...(previous || {}),
            id,
            nombre: data.razonSocial || data.nombre || previous?.nombre || 'Empresa',
            ruc: data.ruc || previous?.ruc || '',
            tipo: data.tipo || previous?.tipo || 'S.A.',
            categoriaNegocio: data.categoriaNegocio || data.tipoContribuyente || previous?.categoriaNegocio || 'Sociedad',
            regimen: data.regimen || previous?.regimen || 'Régimen General',
            responsabilidadesTributarias: data.responsabilidadesTributarias || previous?.responsabilidadesTributarias,
            esContribuyenteEspecial: data.esContribuyenteEspecial ?? previous?.esContribuyenteEspecial ?? null,
            esAgenteRetencion: data.esAgenteRetencion ?? previous?.esAgenteRetencion ?? null,
            esSectorPublico: data.esSectorPublico ?? previous?.esSectorPublico ?? null,
            domicilioGalapagos: data.domicilioGalapagos ?? previous?.domicilioGalapagos ?? null,
            provincia: data.provincia || previous?.provincia || '',
            canton: data.canton || previous?.canton || '',
            feriadosLocales: Array.isArray(data.feriadosLocales) ? data.feriadosLocales : previous?.feriadosLocales || [],
            fuenteFeriadosLocales: data.fuenteFeriadosLocales || previous?.fuenteFeriadosLocales || ''
          })
          if (!previous || JSON.stringify(previous) !== JSON.stringify(mapped)) await db.empresas.put(mapped as EmpresaEntity)
        }
      })().catch(error => console.warn('[FiscalSync] Error importando empresas móviles:', error))
    },
    error => console.warn('[FiscalSync] Error escuchando empresas móviles:', error)
  )

  const stopVencimientos = onSnapshot(
    collection(firestore, 'despachos', codigoDespacho, 'vencimientos'),
    snapshot => {
      void (async () => {
        for (const remote of snapshot.docs) {
          const data = remote.data()
          const existing = await db.eventosFiscales.get(remote.id)
          const declaradoPor = { ...(existing?.declaradoPor || {}) }
          if (data.estado !== 'declarado' && !existing?.declaradoPor?.mobile) continue
          if (data.estado === 'declarado') declaradoPor.mobile = true
          else delete declaradoPor.mobile
          if (existing && existing.declaradoPor?.mobile === (data.estado === 'declarado') && existing.fecha === String(data.fechaLimite || existing.fecha || '')) continue
          await db.eventosFiscales.put({
            id: remote.id,
            fecha: String(data.fechaLimite || existing?.fecha || ''),
            titulo: String(data.tipoObligacion || existing?.titulo || 'Obligación tributaria'),
            tipo: 'principal',
            descripcion: 'Estado sincronizado desde MakiPartner Mobile',
            clientesIds: [String(data.empresaId || '')],
            declaradoPor,
            periodo: String(data.periodo || ''),
            obligacion: String(data.tipoObligacion || ''),
            fuente: 'sincronizacion_movil'
          })
        }
      })().catch(error => console.warn('[FiscalSync] Error aplicando estados móviles:', error))
    },
    error => console.warn('[FiscalSync] Error escuchando vencimientos móviles:', error)
  )

  return () => {
    stopEmpresas()
    stopVencimientos()
  }
}
