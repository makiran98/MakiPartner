import { describe, expect, it } from 'vitest'
import type { CuentaContableEntity } from '../db/database'
import { construirCuentasFaltantes } from './planCuentasSeeder'

describe('planCuentasSeeder', () => {
  it('agrega cuentas faltantes sin reemplazar las cuentas personalizadas existentes', () => {
    const personalizada: CuentaContableEntity = {
      id: 'empresa-a-1.1.01',
      empresaId: 'empresa-a',
      codigo: '1.1.01',
      nombre: 'Caja principal personalizada',
      tipo: 'activo',
      naturaleza: 'deudora',
      nivel: 3,
      padreId: '1.1',
    }

    const faltantes = construirCuentasFaltantes('empresa-a', [personalizada])

    expect(faltantes.some(cuenta => cuenta.codigo === '1.1.01')).toBe(false)
    expect(faltantes.some(cuenta => cuenta.codigo === '1.1.02')).toBe(true)
    expect(personalizada.nombre).toBe('Caja principal personalizada')
    expect(faltantes.every(cuenta => cuenta.empresaId === 'empresa-a')).toBe(true)
  })

  it('no confunde las cuentas de otra empresa con las de la empresa solicitada', () => {
    const cuentaOtraEmpresa: CuentaContableEntity = {
      id: 'empresa-b-1.1.01',
      empresaId: 'empresa-b',
      codigo: '1.1.01',
      nombre: 'Caja de empresa B',
      tipo: 'activo',
      naturaleza: 'deudora',
      nivel: 3,
      padreId: '1.1',
    }

    const faltantes = construirCuentasFaltantes('empresa-a', [cuentaOtraEmpresa])

    expect(faltantes.some(cuenta => cuenta.codigo === '1.1.01')).toBe(true)
    expect(faltantes.every(cuenta => cuenta.empresaId === 'empresa-a')).toBe(true)
  })

  it('no genera cuentas sin identificador de empresa', () => {
    expect(construirCuentasFaltantes('', [])).toEqual([])
    expect(construirCuentasFaltantes('   ', [])).toEqual([])
  })

  it('no duplica un código existente ni un identificador interno ya ocupado', () => {
    const existentes: CuentaContableEntity[] = [
      {
        id: 'empresa-a-1.1.01',
        empresaId: 'empresa-a',
        codigo: '1.1.01',
        nombre: 'Caja configurada',
        tipo: 'activo',
        naturaleza: 'deudora',
        nivel: 3,
        padreId: '1.1',
      },
      {
        id: 'empresa-a-1.1.02',
        empresaId: 'empresa-a',
        codigo: 'CODIGO-ANTERIOR',
        nombre: 'Cuenta histórica',
        tipo: 'activo',
        naturaleza: 'deudora',
        nivel: 3,
        padreId: '1.1',
      },
    ]

    const faltantes = construirCuentasFaltantes('empresa-a', existentes)

    expect(faltantes.some(cuenta => cuenta.codigo === '1.1.01')).toBe(false)
    expect(faltantes.some(cuenta => cuenta.codigo === '1.1.02')).toBe(false)
  })
})
