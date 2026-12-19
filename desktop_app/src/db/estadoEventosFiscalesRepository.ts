import { sqliteRecords } from './sqliteRecords'
import { toggleDeclaradoPorEmpresa } from '../services/calendarioEmpresaState'
import type { EventoFiscalEntity } from './database'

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
  async listCatalog(): Promise<EventoFiscalEntity[]> {
    if (isElectron()) return sqliteRecords.list<EventoFiscalEntity>('eventosFiscales')
    const { db } = await import('./database')
    return db.eventosFiscales.toArray()
  },

  async listForCompany(empresaId: string): Promise<EstadoEventoFiscal[]> {
    const scope = String(empresaId || '').trim()
    if (!scope) throw new Error('FISCAL_COMPANY_SCOPE_REQUIRED')
    const markerId = recordId(scope, '__legacy_migrated__')

    if (isElectron()) {
      const existing = await sqliteRecords.list<EstadoEventoFiscal>('estadoEventosFiscales', scope)
      if (existing.some(row => row.id === markerId)) return existing.filter(row => row.eventoId !== '__legacy_migrated__')
      const { db } = await import('./database')
      const legacy = await db.eventosFiscales.toArray()
      const migrated = legacy
        .filter(event => Boolean(event.declaradoPor?.[scope]))
        .map(event => ({
          id: recordId(scope, String(event.id)), empresaId: scope,
          eventoId: String(event.id), declarado: true, actualizadoEn: new Date().toISOString()
        }))
      const known = new Set(existing.map(row => row.id))
      for (const row of migrated) {
        if (!known.has(row.id)) await sqliteRecords.put('estadoEventosFiscales', row, scope)
      }
      await sqliteRecords.put('estadoEventosFiscales', {
        id: markerId, empresaId: scope, eventoId: '__legacy_migrated__',
        declarado: false, actualizadoEn: new Date().toISOString()
      }, scope)
      return [...existing.filter(row => row.eventoId !== '__legacy_migrated__'), ...migrated.filter(row => !known.has(row.id))]
    }

    const { db } = await import('./database')
    const existing = await db.estadoEventosFiscales.where('empresaId').equals(scope).toArray()
    if (existing.some(row => row.id === markerId)) return existing.filter(row => row.eventoId !== '__legacy_migrated__')
    const legacy = await db.eventosFiscales.toArray()
    const migrated = legacy
      .filter(event => Boolean(event.declaradoPor?.[scope]))
      .map(event => ({
        id: recordId(scope, String(event.id)), empresaId: scope,
        eventoId: String(event.id), declarado: true, actualizadoEn: new Date().toISOString()
      }))
    const known = new Set(existing.map(row => row.id))
    await db.estadoEventosFiscales.bulkPut([
      ...migrated.filter(row => !known.has(row.id)),
      {
        id: markerId, empresaId: scope, eventoId: '__legacy_migrated__',
        declarado: false, actualizadoEn: new Date().toISOString()
      }
    ])
    return [...existing.filter(row => row.eventoId !== '__legacy_migrated__'), ...migrated.filter(row => !known.has(row.id))]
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
