import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { serializarCamposFiscalesEmpresa, deserializarCamposFiscalesEmpresa } =
  require('../../electron/empresaFiscalPersistence.cjs')

describe('persistencia fiscal de Mis Empresas en SQLite', () => {
  it('serializa y recupera responsabilidades, atributos booleanos y feriados', () => {
    const original = {
      responsabilidadesTributarias: {
        iva: { estado: 'aplica', periodicidad: 'mensual' },
        retenciones: 'no_aplica'
      },
      esContribuyenteEspecial: true,
      esAgenteRetencion: false,
      esSectorPublico: null,
      domicilioGalapagos: true,
      feriadosLocales: ['2026-12-25'],
      fuenteFeriadosLocales: 'Resolución municipal',
      provincia: 'Pichincha',
      canton: 'Quito'
    }

    const stored = serializarCamposFiscalesEmpresa(original)
    expect(stored.esContribuyenteEspecial).toBe(1)
    expect(stored.esAgenteRetencion).toBe(0)
    expect(stored.esSectorPublico).toBeNull()
    expect(JSON.parse(stored.responsabilidadesTributarias)).toEqual(original.responsabilidadesTributarias)

    const restored = deserializarCamposFiscalesEmpresa(stored)
    expect(restored.responsabilidadesTributarias).toEqual(original.responsabilidadesTributarias)
    expect(restored.esContribuyenteEspecial).toBe(true)
    expect(restored.esAgenteRetencion).toBe(false)
    expect(restored.esSectorPublico).toBeNull()
    expect(restored.domicilioGalapagos).toBe(true)
    expect(restored.feriadosLocales).toEqual(original.feriadosLocales)
    expect(restored.fuenteFeriadosLocales).toBe(original.fuenteFeriadosLocales)
  })

  it('no borra campos fiscales ausentes en una actualización parcial', () => {
    expect(serializarCamposFiscalesEmpresa({ nombre: 'Cambio de nombre' })).toEqual({})
  })

  it('tolera JSON histórico corrupto y conserva valores pendientes', () => {
    const restored = deserializarCamposFiscalesEmpresa({
      responsabilidadesTributarias: '{bad',
      feriadosLocales: '{bad',
      esContribuyenteEspecial: null
    })
    expect(restored.responsabilidadesTributarias).toBeUndefined()
    expect(restored.feriadosLocales).toEqual([])
    expect(restored.esContribuyenteEspecial).toBeNull()
  })
})
