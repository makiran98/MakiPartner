import { describe, expect, it } from 'vitest'
import { toggleDeclaradoPorEmpresa } from './calendarioEmpresaState'

describe('calendarioEmpresaState', () => {
  it('marca una obligación solo para la empresa seleccionada', () => {
    const current = { empresaA: true, empresaB: false }
    expect(toggleDeclaradoPorEmpresa(current, 'empresaB')).toEqual({
      empresaA: true,
      empresaB: true
    })
    expect(current).toEqual({ empresaA: true, empresaB: false })
  })

  it('desmarca solo la empresa seleccionada y conserva las demás', () => {
    expect(toggleDeclaradoPorEmpresa({ empresaA: true, empresaB: true }, 'empresaA')).toEqual({
      empresaB: true
    })
  })

  it('rechaza cambios sin empresa seleccionada', () => {
    expect(() => toggleDeclaradoPorEmpresa({ empresaA: true }, '')).toThrow('FISCAL_COMPANY_SCOPE_REQUIRED')
    expect(() => toggleDeclaradoPorEmpresa(undefined, '   ')).toThrow('FISCAL_COMPANY_SCOPE_REQUIRED')
  })
})
