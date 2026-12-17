import { describe, expect, it } from 'vitest'
import { exigirPersonalInterno, filtrarRegistrosPersonalInterno, validarRegistroPersonalInterno } from './rrhhInternalScope'

describe('RRHH interno del despacho contable', () => {
  const personal = [{ id: 1, nombre: 'Ana' }, { id: 2, nombre: 'Luis' }]
  it('resuelve integrantes por ID estable sin depender de la empresa activa', () => {
    expect(exigirPersonalInterno(personal, 2).nombre).toBe('Luis')
    expect(() => exigirPersonalInterno(personal, undefined)).toThrow(/integrante válido/i)
    expect(() => exigirPersonalInterno(personal, 9)).toThrow(/no pertenece/i)
  })
  it('solo devuelve novedades del integrante seleccionado', () => {
    const rows = [{ id: 'a', empleadoId: 1 }, { id: 'b', empleadoId: 2 }, { id: 'c' }]
    expect(filtrarRegistrosPersonalInterno(rows, 2).map(x => x.id)).toEqual(['b'])
    expect(filtrarRegistrosPersonalInterno(rows, undefined)).toEqual([])
  })
  it('rechaza empresaId para impedir mezclar el personal del despacho con clientes', () => {
    expect(validarRegistroPersonalInterno({ empleadoId: 1, motivo: 'permiso' }).empleadoId).toBe(1)
    expect(() => validarRegistroPersonalInterno({ empleadoId: 1, empresaId: 'cliente-A' })).toThrow(/empresas clientes/i)
  })
  it('rechaza IDs ambiguos', () => {
    expect(() => exigirPersonalInterno([{ id: 5 }, { id: 5 }], 5)).toThrow(/ambigua/i)
  })
})
