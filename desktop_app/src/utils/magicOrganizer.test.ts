import { describe, expect, it } from 'vitest'
import { validarClaveAccesoSRI } from './magicOrganizer'

function crearClaveSRIValida(prefijo48: string): string {
  let suma = 0
  let peso = 2
  for (let index = 47; index >= 0; index--) {
    suma += Number(prefijo48[index]) * peso
    peso = peso === 7 ? 2 : peso + 1
  }
  const calculado = 11 - (suma % 11)
  const verificador = calculado === 11 ? 0 : calculado === 10 ? 1 : calculado
  return prefijo48 + String(verificador)
}

describe('validarClaveAccesoSRI', () => {
  it('acepta una clave de 49 dígitos con módulo 11 correcto', () => {
    const clave = crearClaveSRIValida('123456789012345678901234567890123456789012345678')
    expect(validarClaveAccesoSRI(clave)).toBe(true)
  })

  it('rechaza una clave con dígito verificador alterado', () => {
    const clave = crearClaveSRIValida('123456789012345678901234567890123456789012345678')
    const alterada = clave.slice(0, 48) + String((Number(clave[48]) + 1) % 10)
    expect(validarClaveAccesoSRI(alterada)).toBe(false)
  })

  it('rechaza claves incompletas, largas o con caracteres no numéricos', () => {
    expect(validarClaveAccesoSRI('123')).toBe(false)
    expect(validarClaveAccesoSRI('x'.repeat(49))).toBe(false)
    expect(validarClaveAccesoSRI('1'.repeat(50))).toBe(false)
    expect(validarClaveAccesoSRI(undefined)).toBe(false)
  })
})
