import { describe, expect, it } from 'vitest'
import { obtenerEmpresasFaltantesDeDexie } from './empresaRestore'

const empresa = (id: number, ruc: string, nombre = 'Empresa') => ({
  id, ruc, nombre, tipo: 'S.A.', sector: 'Servicios', categoriaNegocio: 'Sociedad',
  responsable: '', email: '', telefono: '', ciudad: 'Quito', fechaInicio: '2026-01-01',
  estado: 'Al día', salud: 100, pendientes: 0, completados: 0, ultimaActividad: '',
  regimen: 'Régimen General', obligadoContabilidad: true
})

describe('restauración de empresas SQLite → Dexie', () => {
  it('recupera registros ausentes aunque el número total de filas coincida', () => {
    const existing = [empresa(1, '1790012350001'), empresa(3, '1790012350003')]
    const sqlite = [empresa(1, '1790012350001'), empresa(2, '1790012350002')]

    const missing = obtenerEmpresasFaltantesDeDexie(sqlite, existing as any)

    expect(missing.map(item => item.id)).toEqual([2])
  })

  it('evita duplicados por ID o identificador fiscal exacto', () => {
    const existing = [empresa(10, '1790012350001')]
    const sqlite = [
      empresa(10, '1790012350001'),
      empresa(11, '1790012350001', 'Nombre distinto'),
      empresa(12, '1790012350002')
    ]

    const missing = obtenerEmpresasFaltantesDeDexie(sqlite, existing as any)

    expect(missing.map(item => item.id)).toEqual([12])
  })

  it('conserva empresas históricas con ID textual usando una clave Dexie estable', () => {
    const sqlite = [{ ...empresa(0, '1790012350004'), id: 'emp-legacy-42' }]
    const first = obtenerEmpresasFaltantesDeDexie(sqlite, [])
    const second = obtenerEmpresasFaltantesDeDexie(sqlite, [])

    expect(first).toHaveLength(1)
    expect(Number.isSafeInteger(first[0].id)).toBe(true)
    expect(first[0].id).toBe(second[0].id)
  })

  it('no inventa IDs para registros SQLite inválidos y conserva campos fiscales', () => {
    const sqlite = [{
      ...empresa(0, '1790012350001'),
      responsabilidadesTributarias: { iva: { estado: 'aplica', periodicidad: 'mensual' } },
      feriadosLocales: ['2026-12-25']
    }]

    expect(obtenerEmpresasFaltantesDeDexie(sqlite, [])).toEqual([])
    const valid = obtenerEmpresasFaltantesDeDexie([{ ...sqlite[0], id: 4 }], [])
    expect(valid[0].responsabilidadesTributarias).toEqual(sqlite[0].responsabilidadesTributarias)
    expect(valid[0].feriadosLocales).toEqual(['2026-12-25'])
  })
})
