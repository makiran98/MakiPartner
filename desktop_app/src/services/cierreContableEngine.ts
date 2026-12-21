import type { AsientoContableEntity, CuentaContableEntity } from '../db/database'

export interface ResultadoCalculoCierre {
  ok: boolean
  error?: string
  lineas: AsientoContableEntity['lineas']
  totalIngresos: number
  totalGastos: number
  totalCostos: number
  utilidadPerdida: number
  totalDebe: number
  totalHaber: number
  diferencia: number
}

const centavos = (valor: number) =>
  Number.isFinite(Number(valor)) ? Math.round(Number(valor) * 100) : 0
const moneda = (valor: number) => Math.round(valor) / 100

/**
 * Consolida por cuenta antes de cerrar. Nunca genera una línea por cada
 * movimiento individual: revierte el saldo neto del período.
 */
export function calcularLineasCierre(
  asientos: AsientoContableEntity[],
  cuentas: CuentaContableEntity[],
  cuentaResultadoCodigo = '3.3.03'
): ResultadoCalculoCierre {
  const cuentaPorCodigo = new Map(cuentas.map(cuenta => [cuenta.codigo, cuenta]))
  const cuentaResultado = cuentaPorCodigo.get(cuentaResultadoCodigo)

  if (!cuentaResultado || !cuentaResultado.id) {
    return {
      ok: false,
      error: `No existe la cuenta de resultados ${cuentaResultadoCodigo} en el plan de la empresa.`,
      lineas: [],
      totalIngresos: 0, totalGastos: 0, totalCostos: 0,
      utilidadPerdida: 0, totalDebe: 0, totalHaber: 0, diferencia: 0,
    }
  }
  if (cuentaResultado.tipo !== 'patrimonio' || cuentaResultado.naturaleza !== 'acreedora') {
    return {
      ok: false,
      error: `La cuenta ${cuentaResultadoCodigo} no está configurada como patrimonio de naturaleza acreedora.`,
      lineas: [],
      totalIngresos: 0, totalGastos: 0, totalCostos: 0,
      utilidadPerdida: 0, totalDebe: 0, totalHaber: 0, diferencia: 0,
    }
  }

  const saldos = new Map<string, { debe: number; haber: number }>()
  for (const asiento of asientos) {
    if (asiento.estado !== 'asentado') continue
    for (const linea of asiento.lineas || []) {
      const codigo = linea.cuentaCodigo || ''
      if (!codigo.startsWith('4.') && !codigo.startsWith('5.') && !codigo.startsWith('6.')) continue
      const cuenta = cuentaPorCodigo.get(codigo)
      if (!cuenta || !cuenta.id) {
        return {
          ok: false,
          error: `No se encontró la cuenta ${codigo} del asiento ${asiento.id} en el plan de la empresa. No se generó el cierre.`,
          lineas: [],
          totalIngresos: 0, totalGastos: 0, totalCostos: 0,
          utilidadPerdida: 0, totalDebe: 0, totalHaber: 0, diferencia: 0,
        }
      }
      const debe = Number(linea.debe)
      const haber = Number(linea.haber)
      if (!Number.isFinite(debe) || !Number.isFinite(haber) || debe < 0 || haber < 0 || (debe > 0 && haber > 0)) {
        return {
          ok: false,
          error: `La línea de la cuenta ${codigo} del asiento ${asiento.id} contiene importes inválidos. No se generó el cierre.`,
          lineas: [],
          totalIngresos: 0, totalGastos: 0, totalCostos: 0,
          utilidadPerdida: 0, totalDebe: 0, totalHaber: 0, diferencia: 0,
        }
      }
      const tipoEsperado = codigo.startsWith('4.') ? 'ingreso' : codigo.startsWith('5.') ? 'costo' : 'gasto'
      // La naturaleza no puede fijarse solo por prefijo: el plan incluye
      // cuentas correctoras de ingresos (p. ej. devoluciones/descuentos 4.1.05)
      // con naturaleza deudora. El saldo se calcula por debe/haber netos.
      if (cuenta.tipo !== tipoEsperado) {
        return {
          ok: false,
          error: `La cuenta ${codigo} no coincide con el tipo contable esperado (${tipoEsperado}). No se generó el cierre.`,
          lineas: [],
          totalIngresos: 0, totalGastos: 0, totalCostos: 0,
          utilidadPerdida: 0, totalDebe: 0, totalHaber: 0, diferencia: 0,
        }
      }
      const saldo = saldos.get(codigo) || { debe: 0, haber: 0 }
      saldo.debe += centavos(debe)
      saldo.haber += centavos(haber)
      saldos.set(codigo, saldo)
    }
  }

  let ingresosCentavos = 0
  let gastosCentavos = 0
  let costosCentavos = 0
  const lineas: AsientoContableEntity['lineas'] = []

  for (const [codigo, saldo] of saldos) {
    const cuenta = cuentaPorCodigo.get(codigo)!
    if (codigo.startsWith('4.')) {
      const neto = saldo.haber - saldo.debe
      ingresosCentavos += neto
      if (neto > 0) {
        lineas.push({ cuentaId: String(cuenta.id), cuentaCodigo: codigo, cuentaNombre: cuenta.nombre, debe: moneda(neto), haber: 0 })
      } else if (neto < 0) {
        lineas.push({ cuentaId: String(cuenta.id), cuentaCodigo: codigo, cuentaNombre: cuenta.nombre, debe: 0, haber: moneda(-neto) })
      }
    } else {
      const neto = saldo.debe - saldo.haber
      if (codigo.startsWith('5.')) costosCentavos += neto
      else gastosCentavos += neto
      if (neto > 0) {
        lineas.push({ cuentaId: String(cuenta.id), cuentaCodigo: codigo, cuentaNombre: cuenta.nombre, debe: 0, haber: moneda(neto) })
      } else if (neto < 0) {
        lineas.push({ cuentaId: String(cuenta.id), cuentaCodigo: codigo, cuentaNombre: cuenta.nombre, debe: moneda(-neto), haber: 0 })
      }
    }
  }

  const utilidadCentavos = ingresosCentavos - gastosCentavos - costosCentavos
  if (saldos.size === 0) {
    return {
      ok: false,
      error: 'No hay movimientos de ingresos, costos o gastos asentados para cerrar en este período.',
      lineas: [],
      totalIngresos: moneda(ingresosCentavos),
      totalGastos: moneda(gastosCentavos),
      totalCostos: moneda(costosCentavos),
      utilidadPerdida: moneda(utilidadCentavos),
      totalDebe: 0, totalHaber: 0, diferencia: 0,
    }
  }

  lineas.push({
    cuentaId: String(cuentaResultado.id),
    cuentaCodigo: cuentaResultadoCodigo,
    cuentaNombre: cuentaResultado.nombre,
    debe: utilidadCentavos < 0 ? moneda(-utilidadCentavos) : 0,
    haber: utilidadCentavos > 0 ? moneda(utilidadCentavos) : 0,
  })

  const totalDebeCentavos = lineas.reduce((sum, linea) => sum + centavos(linea.debe), 0)
  const totalHaberCentavos = lineas.reduce((sum, linea) => sum + centavos(linea.haber), 0)
  const diferenciaCentavos = Math.abs(totalDebeCentavos - totalHaberCentavos)

  return {
    ok: diferenciaCentavos <= 1,
    error: diferenciaCentavos > 1 ? `El asiento de cierre no cuadra: diferencia $${moneda(diferenciaCentavos).toFixed(2)}.` : undefined,
    lineas,
    totalIngresos: moneda(ingresosCentavos),
    totalGastos: moneda(gastosCentavos),
    totalCostos: moneda(costosCentavos),
    utilidadPerdida: moneda(utilidadCentavos),
    totalDebe: moneda(totalDebeCentavos),
    totalHaber: moneda(totalHaberCentavos),
    diferencia: moneda(diferenciaCentavos),
  }
}
