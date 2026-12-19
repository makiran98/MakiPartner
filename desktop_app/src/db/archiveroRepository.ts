import { sqliteRecords } from './sqliteRecords'

export type ArchiveroEmpresaConfig = {
  id: string
  empresaId: string | number
  tolerancias: Record<string, unknown>
  reglas: Array<Record<string, unknown>>
  updatedAt: string
}

function isElectronDesktop(): boolean {
  return typeof window !== 'undefined' && (window as any).makiElectron?.isElectron === true
}

export async function getArchiveroEmpresaConfig(empresaId: string | number): Promise<ArchiveroEmpresaConfig | null> {
  const id = String(empresaId)
  if (isElectronDesktop()) {
    return sqliteRecords.get<ArchiveroEmpresaConfig>('archiveroConfig', id, empresaId)
  }
  const { db } = await import('./database')
  return ((await db.archiveroConfig.get(id)) as ArchiveroEmpresaConfig | undefined) ?? null
}

export async function saveArchiveroEmpresaConfig(config: ArchiveroEmpresaConfig): Promise<void> {
  if (!config.empresaId || String(config.id) !== String(config.empresaId)) {
    throw new Error('ARCHIVERO_COMPANY_SCOPE_MISMATCH')
  }
  if (isElectronDesktop()) {
    await sqliteRecords.put('archiveroConfig', config, config.empresaId)
    return
  }
  const { db } = await import('./database')
  await db.archiveroConfig.put(config as any)
}
