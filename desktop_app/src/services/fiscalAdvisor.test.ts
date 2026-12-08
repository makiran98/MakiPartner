import { describe, it, expect } from 'vitest'
import { getDiaVencimientoSRI } from './fiscalAdvisor'
import { procesarConsultaCpa, type ContextoEmpresaVivo } from './seniorAiAdvisor'

describe('fiscalAdvisor — Vencimientos SRI', () => {
  it('calcula correctamente el día de vencimiento según el noveno dígito del RUC', () => {
    // 9no dígito: 1 -> día 10
    expect(getDiaVencimientoSRI('1790011111001')).toBe(10)
    // 9no dígito: 2 -> día 12
    expect(getDiaVencimientoSRI('1790011121001')).toBe(12)
    // 9no dígito: 3 -> día 14
    expect(getDiaVencimientoSRI('1790011131001')).toBe(14)
    // 9no dígito: 4 -> día 16
    expect(getDiaVencimientoSRI('1790011141001')).toBe(16)
    // 9no dígito: 5 -> día 18
    expect(getDiaVencimientoSRI('1790011151001')).toBe(18)
    // 9no dígito: 6 -> día 20
    expect(getDiaVencimientoSRI('1790011161001')).toBe(20)
    // 9no dígito: 7 -> día 22
    expect(getDiaVencimientoSRI('1790011171001')).toBe(22)
    // 9no dígito: 8 -> día 24
    expect(getDiaVencimientoSRI('1790011181001')).toBe(24)
    // 9no dígito: 9 -> día 26
    expect(getDiaVencimientoSRI('1790011191001')).toBe(26)
    // 9no dígito: 0 -> día 28
    expect(getDiaVencimientoSRI('1790011101001')).toBe(28)
  })

  it('retorna día 28 por defecto si el RUC es inválido o corto', () => {
    expect(getDiaVencimientoSRI('')).toBe(28)
    expect(getDiaVencimientoSRI('123')).toBe(28)
  })
})

describe('seniorAiAdvisor — Motor CPA Local Offline', () => {
  const mockContexto: ContextoEmpresaVivo = {
    nombre: 'Maki Corp S.A.S.',
    ruc: '1792945678001',
    regimen: 'Régimen General',
    saldoBancos: 14500.50,
    ventasMes: 32000.00,
    comprasMes: 18500.00,
    ivaPosicion: 'A pagar: $1,620.00',
    ivaAPagar: 1620.00,
    creditoIva: 0,
    empleadosActivos: 8,
    riesgoGlosa: 'Bajo'
  }

  it('responde a consultas sobre posición o estado financiero inyectando datos vivos', async () => {
    const res = await procesarConsultaCpa('¿Cuál es mi posición actual y cuánto debo pagar?', mockContexto)
    expect(res.respuesta).toContain('Maki Corp S.A.S.')
    expect(res.respuesta).toContain('32000.00')
    expect(res.respuesta).toContain('1620.00')
  })

  it('responde a consultas sobre retenciones de servicios profesionales', async () => {
    const res = await procesarConsultaCpa('¿Cuánto debo retener por honorarios profesionales?', mockContexto)
    expect(res.respuesta).toContain('10%')
    expect(res.fuenteLegal).toContain('Art. 45 LORTI')
  })

  it('responde a consultas sobre el décimo tercer sueldo', async () => {
    const res = await procesarConsultaCpa('¿Hasta cuándo puedo pagar el décimo tercero y cómo se calcula?', mockContexto)
    expect(res.respuesta).toContain('24 de diciembre')
    expect(res.fuenteLegal).toContain('Código del Trabajo Art. 111')
  })

  it('responde a consultas sobre cálculo y liquidación de IVA', async () => {
    const res = await procesarConsultaCpa('¿Cómo se calcula el IVA a pagar de este mes?', mockContexto)
    expect(res.respuesta).toContain('Formulario 104')
    expect(res.respuesta).toContain('15%')
  })

  it('responde con recomendación senior ante preguntas generales', async () => {
    const res = await procesarConsultaCpa('¿Qué consejo me das para optimizar costos?', mockContexto)
    expect(res.respuesta).toContain('Análisis del Agente CPA')
    expect(res.respuesta).toContain('Maki Corp S.A.S.')
  })
})
