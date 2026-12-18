import { sqliteRecords } from './sqliteRecords'
import { toggleDeclaradoPorEmpresa } from '../services/calendarioEmpresaState'

export interface EstadoEventoFiscal {
  id: string
  empresaId: string
  eventoId: string
  declarado: boolean
  actualizadoEn: string
}

function recordId(empresaId: string, eventoId: string) {
  return `${empresaId}::${eventoId}`
}

function isElectron() {
  return typeof window !== 'undefined' && Boolean((window as any).makiElectron?.isElectron)
}

/**
 * Declaration markers are company data, not properties of the shared fiscal
 * event catalog. Legacy Dexie maps are migrated lazily, one company at a time.
 */
export const estadoEventosFiscalesRepository = {
  async listForCompany(empresaId: string): Promise<EstadoEventoFiscal[]> {
    const scope = String(empresaId || '').trim()
    if (!scope) throw new Error('FISCAL_COMPANY_SCOPE_REQUIRED')

    if (isElectron()) {
      const rows = await sqliteRecords.list<EstadoEventoFiscal>('estadoEventosFiscales', scope)
      if (rows.length) return rows
      const { db } = await import('./database')
      const legacy = await db.eventosFiscales.toArray()
      const migrated = legacy
        .filter(event => Boolean(event.declaradoPor?.[scope]))
        .map(event => ({
          id: recordId(scope, String(event.id)),
          empresaId: scope,
          eventoId: String(event.id),
          declarado: true,
          actualizadoEn: new Date().toISOString()
        }))
      if (migrated.length) await sqliteRecords.addMany('estadoEventosFiscales', migrated, scope)
      return migrated
    }

    const { db } = await import('./database')
    const rows = await db.estadoEventosFiscales.where('empresaId').equals(scope).toArray()
    if (rows.length) return rows
    const legacy = await db.eventosFiscales.toArray()
    const migrated = legacy
      .filter(event => Boolean(event.declaradoPor?.[scope]))
      .map(event => ({
        id: recordId(scope, String(event.id)),
        empresaId: scope,
        eventoId: String(event.id),
        declarado: true,
        actualizadoEn: new Date().toISOString()
      }))
    if (migrated.length) await db.estadoEventosFiscales.bulkPut(migrated)
    return migrated
  },

  async toggle(empresaId: string, eventoId: string): Promise<boolean> {
    const scope = String(empresaId || '').trim()
    const event = String(eventoId || '').trim()
    if (!scope || !event) throw new Error('FISCAL_COMPANY_SCOPE_REQUIRED')
    const id = recordId(scope, event)
    const current = isElectron()
      ? await sqliteRecords.get<EstadoEventoFiscal>('estadoEventosFiscales', id, scope)
      : await (await import('./database')).db.estadoEventosFiscales.get(id)
    const declaredMap = current ? { [scope]: current.declarado } : {}
    const declared = Boolean(toggleDeclaradoPorEmpresa(declaredMap, scope)[scope])
    const row: EstadoEventoFiscal = {
      id, empresaId: scope, eventoId: event, declarado: declared,
      actualizadoEn: new Date().toISOString()
    }
    if (isElectron()) await sqliteRecords.put('estadoEventosFiscales', row, scope)
    else await (await import('./database')).db.estadoEventosFiscales.put(row)
    return declared
  }
}
