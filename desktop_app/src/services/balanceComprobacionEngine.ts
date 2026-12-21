import type { AsientoContableEntity, CuentaContableEntity } from '../db/database'

export interface LineaBalanceEngine {
  codigo: string
  nombre: string
  tipo: string
  saldoDeudorInicial: number
  saldoAcreedor: number
  movimientoDebe: number
  movimientoHaber: number
  saldoDeudorFinal: number
  saldoAcreedor2: number
}

export interface ResultadoBalanceEngine {
  periodo: string
  lineas: LineaBalanceEngine[]
  totalDebitos: number
  totalHaberes: number
  totalSaldoDeudorInicial: number
  totalSaldoAcreedorInicial: number
  totalSaldoDeudorFinal: number
  totalSaldoAcreedorFinal: number
  cuadraSaldoInicial: boolean
  cuadraMovimientos: boolean
  cuadraSaldoFinal: boolean
  cuadraIntegridadCuentas: boolean
  cuentasNoEncontradas: string[]
  cuadra: boolean
  utilidadPerdida: number
  generadoEn: string
}

interface AcumuladoCuenta {
  debeInicial: number
  haberInicial: number
  debePeriodo: number
  haberPeriodo: number
}

/** Trabaja en centavos enteros para evitar descuadres por coma flotante. */
function aCentavos(valor: number): number {
  const numero = Number(valor)
  return Number.isFinite(numero) ? Math.round(numero * 100) : 0
}

function desdeCentavos(valor: number): number {
  return Math.round(valor) / 100
}

function fechaIsoValida(valor: unknown): valor is string {
  if (typeof valor !== 'string') return false
  const match = valor.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/)
  if (!match) return false
  const anio = Number(match[1]), mes = Number(match[2]), dia = Number(match[3])
  const fecha = new Date(Date.UTC(anio, mes - 1, dia))
  return fecha.getUTCFullYear() === anio && fecha.getUTCMonth() === mes - 1 && fecha.getUTCDate() === dia
}

export function construirBalanceComprobacion(
  cuentas: Pick<CuentaContableEntity, 'id' | 'codigo' | 'nombre' | 'tipo' | 'nivel'>[],
  asientos: AsientoContableEntity[],
  anio: number,
  mes: number,
  generadoEn = ''
): ResultadoBalanceEngine {
  if (!Number.isInteger(anio) || anio < 1900 || anio > 9999) {
    throw new Error('El año del balance no es válido.')
  }
  if (!Number.isInteger(mes) || mes < 1 || mes > 12) {
    throw new Error('El mes del balance debe estar entre 1 y 12.')
  }

  const mesPad = String(mes).padStart(2, '0')
  const ultimoDia = new Date(Date.UTC(anio, mes, 0)).getUTCDate()
  const inicioPeriodo = `${anio}-${mesPad}-01`
  const finPeriodo = `${anio}-${mesPad}-${String(ultimoDia).padStart(2, '0')}`
  const nombreMeses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']

  const cuentasDetalle = cuentas.filter(cuenta => cuenta.nivel === 3)
  const cuentaPorClave = new Map<string, { codigo: string; nombre: string; tipo: string }>()
  for (const cuenta of cuentasDetalle) {
    cuentaPorClave.set(cuenta.codigo, { codigo: cuenta.codigo, nombre: cuenta.nombre, tipo: cuenta.tipo })
    if (cuenta.id) cuentaPorClave.set(String(cuenta.id), { codigo: cuenta.codigo, nombre: cuenta.nombre, tipo: cuenta.tipo })
  }

  const acumulados = new Map<string, AcumuladoCuenta>()
  const cuentasNoEncontradas = new Set<string>()
  let totalDebitosCentavos = 0
  let totalHaberesCentavos = 0
  let utilidadCentavos = 0

  const asentados = asientos.filter(asiento =>
    asiento.estado === 'asentado' && fechaIsoValida(asiento.fecha)
  )

  for (const asiento of asentados) {
    const fecha = asiento.fecha.slice(0, 10)
    const esAnterior = fecha < inicioPeriodo
    const esDelPeriodo = fecha >= inicioPeriodo && fecha <= finPeriodo
    if (!esAnterior && !esDelPeriodo) continue

    for (const linea of asiento.lineas || []) {
      const clave = linea.cuentaCodigo || linea.cuentaId
      if (!clave) continue

      const cuentaEncontrada = cuentaPorClave.get(clave)
      if (!cuentaEncontrada) {
        cuentasNoEncontradas.add(linea.cuentaCodigo || linea.cuentaId || clave)
      }
      const cuenta = cuentaEncontrada || {
        codigo: linea.cuentaCodigo || clave,
        nombre: linea.cuentaNombre || 'Cuenta no encontrada en el plan',
        tipo: 'sin_clasificar',
      }
      const codigo = cuenta.codigo
      const acumulado = acumulados.get(codigo) || {
        debeInicial: 0, haberInicial: 0, debePeriodo: 0, haberPeriodo: 0,
      }
      const debe = aCentavos(linea.debe)
      const haber = aCentavos(linea.haber)

      if (esAnterior) {
        acumulado.debeInicial += debe
        acumulado.haberInicial += haber
      } else {
        acumulado.debePeriodo += debe
        acumulado.haberPeriodo += haber
        totalDebitosCentavos += debe
        totalHaberesCentavos += haber
        if (cuenta.tipo === 'ingreso') utilidadCentavos += haber - debe
        if (cuenta.tipo === 'gasto' || cuenta.tipo === 'costo') utilidadCentavos -= debe - haber
      }

      acumulados.set(codigo, acumulado)
      if (!cuentaPorClave.has(codigo)) cuentaPorClave.set(codigo, cuenta)
    }
  }

  let totalInicialDeudor = 0
  let totalInicialAcreedor = 0
  let totalFinalDeudor = 0
  let totalFinalAcreedor = 0

  const lineas: LineaBalanceEngine[] = [...acumulados.entries()]
    .map(([codigo, acumulado]) => {
      const saldoInicialNeto = acumulado.debeInicial - acumulado.haberInicial
      const saldoFinalNeto = saldoInicialNeto + acumulado.debePeriodo - acumulado.haberPeriodo
      const saldoDeudorInicial = Math.max(0, saldoInicialNeto)
      const saldoAcreedorInicial = Math.max(0, -saldoInicialNeto)
      const saldoDeudorFinal = Math.max(0, saldoFinalNeto)
      const saldoAcreedorFinal = Math.max(0, -saldoFinalNeto)

      totalInicialDeudor += saldoDeudorInicial
      totalInicialAcreedor += saldoAcreedorInicial
      totalFinalDeudor += saldoDeudorFinal
      totalFinalAcreedor += saldoAcreedorFinal

      const cuenta = cuentaPorClave.get(codigo)
      return {
        codigo,
        nombre: cuenta?.nombre || 'Cuenta no encontrada en el plan',
        tipo: cuenta?.tipo || 'sin_clasificar',
        saldoDeudorInicial: desdeCentavos(saldoDeudorInicial),
        saldoAcreedor: desdeCentavos(saldoAcreedorInicial),
        movimientoDebe: desdeCentavos(acumulado.debePeriodo),
        movimientoHaber: desdeCentavos(acumulado.haberPeriodo),
        saldoDeudorFinal: desdeCentavos(saldoDeudorFinal),
        saldoAcreedor2: desdeCentavos(saldoAcreedorFinal),
      }
    })
    .sort((a, b) => a.codigo.localeCompare(b.codigo))

  const cuadraSaldoInicial = Math.abs(totalInicialDeudor - totalInicialAcreedor) <= 1
  const cuadraMovimientos = Math.abs(totalDebitosCentavos - totalHaberesCentavos) <= 1
  const cuadraSaldoFinal = Math.abs(totalFinalDeudor - totalFinalAcreedor) <= 1
  const cuadraIntegridadCuentas = cuentasNoEncontradas.size === 0
  const cuadra = cuadraSaldoInicial && cuadraMovimientos && cuadraSaldoFinal && cuadraIntegridadCuentas

  return {
    periodo: `${nombreMeses[mes - 1]} ${anio}`,
    lineas,
    totalDebitos: desdeCentavos(totalDebitosCentavos),
    totalHaberes: desdeCentavos(totalHaberesCentavos),
    totalSaldoDeudorInicial: desdeCentavos(totalInicialDeudor),
    totalSaldoAcreedorInicial: desdeCentavos(totalInicialAcreedor),
    totalSaldoDeudorFinal: desdeCentavos(totalFinalDeudor),
    totalSaldoAcreedorFinal: desdeCentavos(totalFinalAcreedor),
    cuadraSaldoInicial,
    cuadraMovimientos,
    cuadraSaldoFinal,
    cuadraIntegridadCuentas,
    cuentasNoEncontradas: [...cuentasNoEncontradas].sort(),
    cuadra,
    utilidadPerdida: desdeCentavos(utilidadCentavos),
    generadoEn,
  }
}
