import { sqliteRecords } from './sqliteRecords'

export type InventarioHistorial = {
  id?: number
  empresaId: string | number
  empresaNombre: string
  empresaRuc: string
  documentos: Array<Record<string, unknown>>
  [key: string]: unknown
}

function isElectronDesktop(): boolean {
  return typeof window !== 'undefined' && (window as any).makiElectron?.isElectron === true
}

/**
 * Inventario persistence boundary.
 * Electron is SQLite-only: if its IPC bridge is unavailable, fail closed rather
 * than silently writing new data to the legacy Dexie database.
 * The browser build retains Dexie as its web persistence implementation.
 */
export async function listInventarioEmpresa(empresaId: string | number): Promise<InventarioHistorial[]> {
  if (isElectronDesktop()) {
    return sqliteRecords.list<InventarioHistorial>('inventarioCliente', empresaId)
  }
  const { db } = await import('./database')
  return await db.inventarioCliente.where('empresaId').equals(empresaId as number).toArray() as unknown as InventarioHistorial[]
}

export async function listInventariosEmpresas(empresaIds: Array<string | number>): Promise<InventarioHistorial[]> {
  const batches = await Promise.all(empresaIds.map(id => listInventarioEmpresa(id)))
  const byCompany = new Map<string, InventarioHistorial>()
  for (const batch of batches) {
    for (const row of batch) byCompany.set(String(row.empresaId), row)
  }
  return [...byCompany.values()]
}

export async function saveInventarioEmpresa(historial: InventarioHistorial): Promise<InventarioHistorial> {
  const empresaId = historial.empresaId
  if (empresaId === undefined || empresaId === null || String(empresaId).trim() === '') {
    throw new Error('INVENTARIO_COMPANY_SCOPE_REQUIRED')
  }

  const existing = (await listInventarioEmpresa(empresaId))[0]
  if (isElectronDesktop()) {
    if (existing?.id !== undefined && existing?.id !== null) {
      const next = { ...historial, id: existing.id }
      await sqliteRecords.put('inventarioCliente', next, empresaId)
      return next
    }
    const { id: _ignoredLegacyId, ...withoutId } = historial
    const id = await sqliteRecords.add('inventarioCliente', withoutId, empresaId)
    return { ...withoutId, id: Number(id) }
  }

  if (existing?.id !== undefined && existing?.id !== null) {
    const next = { ...historial, id: existing.id }
    const { db } = await import('./database')
    await db.inventarioCliente.put(next as any)
    return next
  }
  const { id: _ignoredLegacyId, ...withoutId } = historial
  const { db } = await import('./database')
  const id = await db.inventarioCliente.add(withoutId as any)
  return { ...withoutId, id: Number(id) }
}

export async function appendInventarioDocumento(
  empresa: { id: string | number; nombre: string; ruc: string },
  documento: Record<string, unknown>
): Promise<InventarioHistorial> {
  const existing = (await listInventarioEmpresa(empresa.id))[0]
  const historial: InventarioHistorial = existing
    ? { ...existing, documentos: [...(existing.documentos || []), documento] }
    : { empresaId: empresa.id, empresaNombre: empresa.nombre, empresaRuc: empresa.ruc, documentos: [documento] }
  return saveInventarioEmpresa(historial)
}
