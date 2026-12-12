import type { EmpresaEntity } from '../db/database'

type SqliteEmpresa = Record<string, unknown> & { id?: unknown; ruc?: unknown }

/**
 * Selecciona empresas presentes en SQLite pero ausentes en Dexie.
 * La identidad se resuelve por ID persistente o identificador fiscal exacto;
 * nunca por nombre, correo ni posición en la lista.
 */
export function obtenerEmpresasFaltantesDeDexie(
  sqliteRows: unknown[],
  dexieRows: EmpresaEntity[]
): EmpresaEntity[] {
  const ids = new Set(dexieRows.map(row => String(row.id)))
  const identificadoresFiscales = new Set(
    dexieRows.map(row => String(row.ruc || '').trim()).filter(Boolean)
  )
  const missing: EmpresaEntity[] = []

  for (const raw of sqliteRows) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
    const row = raw as SqliteEmpresa
    const id = Number(row.id)
    if (!Number.isSafeInteger(id) || id <= 0) continue

    const ruc = String(row.ruc ?? '').trim()
    if (ids.has(String(id)) || (ruc && identificadoresFiscales.has(ruc))) continue

    const entity: EmpresaEntity = {
      id,
      nombre: String(row.nombre || 'Empresa'),
      ruc,
      tipo: String(row.tipo || 'cliente'),
      sector: String(row.sector || ''),
      categoriaNegocio: String(row.categoriaNegocio || 'Sociedad'),
      responsable: String(row.responsable || row.contacto || ''),
      email: String(row.email || ''),
      telefono: String(row.telefono || ''),
      ciudad: String(row.ciudad || row.direccion || ''),
      fechaInicio: String(row.fechaInicio || new Date().toISOString().slice(0, 10)),
      estado: String(row.estado || 'Al día'),
      salud: Number.isFinite(Number(row.salud)) ? Number(row.salud) : 100,
      pendientes: Number.isFinite(Number(row.pendientes)) ? Number(row.pendientes) : 0,
      completados: Number.isFinite(Number(row.completados)) ? Number(row.completados) : 0,
      ultimaActividad: String(row.ultimaActividad || 'Ahora'),
      regimen: String(row.regimen || 'Régimen General'),
      obligadoContabilidad: Boolean(row.obligadoContabilidad),
      responsabilidadesTributarias: row.responsabilidadesTributarias as EmpresaEntity['responsabilidadesTributarias'],
      esContribuyenteEspecial: (row.esContribuyenteEspecial as boolean | null) ?? null,
      esAgenteRetencion: (row.esAgenteRetencion as boolean | null) ?? null,
      esSectorPublico: (row.esSectorPublico as boolean | null) ?? null,
      domicilioGalapagos: (row.domicilioGalapagos as boolean | null) ?? null,
      feriadosLocales: Array.isArray(row.feriadosLocales) ? row.feriadosLocales.map(String) : [],
      fuenteFeriadosLocales: String(row.fuenteFeriadosLocales || ''),
      provincia: String(row.provincia || ''),
      canton: String(row.canton || ''),
      is_locked: row.is_locked ? 1 : 0
    }

    missing.push(entity)
    ids.add(String(id))
    if (ruc) identificadoresFiscales.add(ruc)
  }

  return missing
}
