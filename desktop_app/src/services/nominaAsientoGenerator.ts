/**
 * Motor de nómina contable.
 * La nómina se separa por empresa y nunca se asientan empleados sin asignación.
 * Los importes y cuentas se validan antes del guardado en Libro Diario.
 */
import { db, type AsientoContableEntity } from '../db/database'
import { asegurarPlanCuentas } from './planCuentasSeeder'
import { calcularAportesIess, obtenerEmpleadosDeEmpresa, parsearSalarioNomina, validarExpedientesNominaEcuador } from './nominaEmployeeRules'
import { obtenerNovedadesBloqueantesNomina } from './rrhhPayrollPeriod'

export interface DetalleLiquidacionEmpleado {
  empleadoId: number | string
  nombre: string
  rol: string
  departamento: string
  salario: number
  decimoTercero: number
  decimoCuarto: number
  vacaciones: number
  fondosReserva: number
  aportePatronalIess: number
  aportePersonalIess: number
  sueldoNeto: number
  costoTotalEmpleador: number
}

export interface ResumenNominaMes {
  mes: number
  anio: number
  nombreMes: string
  totalEmpleados: number
  totalSalariosBrutos: number
  totalAportePatronal: number
  totalAportePersonal: number
  totalIessPorPagar: number
  totalDecimoTercero: number
  totalDecimoCuarto: number
  totalVacaciones: number
  totalFondosReserva: number
  totalSueldoNeto: number
  totalCostoEmpresa: number
  detalles: DetalleLiquidacionEmpleado[]
  advertencias: string[]
}

const NOMBRES_MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
]
const SBU_ECUADOR_POR_ANIO: Record<number, number> = {
  2024: 460,
  2025: 470,
  2026: 482,
}

const redondear = (valor: number) => Math.round((valor + Number.EPSILON) * 100) / 100
const normalizarTexto = (valor: string) =>
  (valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Calcula exclusivamente empleados asignados a la empresa recibida. */
export async function calcularLiquidacionNominaMes(
  empresaId: string | number,
  mes?: number,
  anio?: number
): Promise<ResumenNominaMes> {
  const eid = String(empresaId || '').trim()
  if (!eid) throw new Error('Selecciona una empresa antes de calcular la nómina.')

  const now = new Date()
  const m = mes !== undefined ? mes : now.getMonth() + 1
  const a = anio !== undefined ? anio : now.getFullYear()
  if (!Number.isInteger(m) || m < 1 || m > 12 || !Number.isInteger(a) || a < 1900) {
    throw new Error('El mes o año de nómina no es válido.')
  }

  const sbu = SBU_ECUADOR_POR_ANIO[a]
  if (!sbu) {
    throw new Error(`No hay un SBU oficial configurado para ${a}. No calcules ni contabilices la nómina hasta actualizar el valor legal del año.`)
  }

  const todosEmpleados = await db.empleadosCliente.toArray()
  const empleadosActivos = obtenerEmpleadosDeEmpresa(todosEmpleados, eid)
  validarExpedientesNominaEcuador(empleadosActivos, m, a, sbu)

  const periodoInicio = `${a}-${String(m).padStart(2, '0')}-01`
  const periodoFin = `${a}-${String(m).padStart(2, '0')}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}`
  const novedadesPeriodo = await db.asistenciaNovedades.where('empresaId').equals(eid).toArray()
  const novedadesBloqueantes = obtenerNovedadesBloqueantesNomina(novedadesPeriodo, periodoInicio, periodoFin)
  if (novedadesBloqueantes.length) {
    const resumenTipos = [...new Set(novedadesBloqueantes.map(novedad => novedad.tipo.replace('_', ' ')))].join(', ')
    throw new Error(`Nómina bloqueada: hay ${novedadesBloqueantes.length} novedad(es) pendientes de resolver o con impacto económico no incorporado (${resumenTipos}). Solo las marcaciones de asistencia aprobadas son informativas; ausencias, permisos, horas extra y vacaciones requieren reglas legales integradas antes del cierre.`)
  }

  const detalles: DetalleLiquidacionEmpleado[] = empleadosActivos.map(emp => {
    const salario = parsearSalarioNomina(emp.salario)
    // Estas provisiones son estimaciones operativas; deben revisarse según
    // fecha de ingreso, modalidad laboral y elegibilidad de cada colaborador.
    const decimoTercero = redondear(salario / 12)
    const decimoCuarto = redondear(sbu / 12)
    const vacaciones = redondear(salario / 24)
    // No calcular fondos de reserva sin fecha de ingreso y elección de pago/acumulación.
    const fondosReserva = 0
    const aportesIess = calcularAportesIess(salario)
    const aportePatronalIess = aportesIess.patronal
    const aportePersonalIess = aportesIess.personal
    const sueldoNeto = redondear(salario - aportePersonalIess)
    const costoTotalEmpleador = redondear(
      salario + aportePatronalIess + decimoTercero + decimoCuarto + vacaciones
    )

    return {
      empleadoId: emp.id || 0,
      nombre: emp.nombre,
      rol: emp.rol || 'Colaborador',
      departamento: emp.departamento || 'Administración',
      salario,
      decimoTercero,
      decimoCuarto,
      vacaciones,
      fondosReserva,
      aportePatronalIess,
      aportePersonalIess,
      sueldoNeto,
      costoTotalEmpleador,
    }
  })

  const sumar = (selector: (detalle: DetalleLiquidacionEmpleado) => number) =>
    redondear(detalles.reduce((acc, detalle) => acc + selector(detalle), 0))

  const totalSalariosBrutos = sumar(d => d.salario)
  const totalAportePatronal = sumar(d => d.aportePatronalIess)
  const totalAportePersonal = sumar(d => d.aportePersonalIess)
  const totalDecimoTercero = sumar(d => d.decimoTercero)
  const totalDecimoCuarto = sumar(d => d.decimoCuarto)
  const totalVacaciones = sumar(d => d.vacaciones)
  const totalFondosReserva = sumar(d => d.fondosReserva)
  const totalSueldoNeto = redondear(totalSalariosBrutos - totalAportePersonal)
  const totalIessPorPagar = redondear(totalAportePatronal + totalAportePersonal)
  const totalCostoEmpresa = redondear(
    totalSalariosBrutos + totalAportePatronal + totalDecimoTercero + totalDecimoCuarto + totalVacaciones
  )

  return {
    mes: m,
    anio: a,
    nombreMes: NOMBRES_MESES[m - 1],
    totalEmpleados: detalles.length,
    totalSalariosBrutos,
    totalAportePatronal,
    totalAportePersonal,
    totalIessPorPagar,
    totalDecimoTercero,
    totalDecimoCuarto,
    totalVacaciones,
    totalFondosReserva,
    totalSueldoNeto,
    totalCostoEmpresa,
    detalles,
    advertencias: [
      'Alcance limitado: solo jornada completa, mes íntegro y expedientes laborales completos; ingresos/salidas parciales y novedades bloquean el cálculo.',
      'Fondos de reserva se bloquean cuando el empleado ya cumple el primer año, hasta integrar su cálculo legal y modalidad.',
      'La nómina requiere décimos acumulados; las modalidades mensualizadas aún no están soportadas en el asiento contable.',
    ],
  }
}

interface CuentaNominaEsperada {
  codigo: string
  tipo: 'gasto' | 'pasivo'
  naturaleza: 'deudora' | 'acreedora'
  tokens: string[]
  debe: number
  haber: number
}

function fallo(mensaje: string): { ok: false; mensaje: string } {
  return { ok: false, mensaje }
}

/**
 * Genera el rol de una sola empresa. Nunca reemplaza un asiento anterior ni
 * fuerza un céntimo de diferencia en una cuenta de pasivo para ocultar errores.
 */
export async function generarAsientoContableNomina(
  empresaId: string | number,
  mes?: number,
  anio?: number,
  autoAsentar = false
): Promise<{ ok: boolean; asiento?: AsientoContableEntity; mensaje: string }> {
  const eid = String(empresaId || '').trim()
  if (!eid) return fallo('Empresa no especificada.')
  if (autoAsentar) return fallo('La nómina no puede asentarse automáticamente. Genera un borrador y solicita aprobación humana explícita.')

  try {
    const nomina = await calcularLiquidacionNominaMes(eid, mes, anio)
    if (nomina.totalEmpleados === 0 || nomina.totalSalariosBrutos <= 0) {
      return fallo('No hay empleados activos con salario asignado a esta empresa y período.')
    }

    await asegurarPlanCuentas(eid)
    const cuentas = await db.cuentasContables.where('empresaId').equals(eid).toArray()
    const cuentasPorCodigo = new Map(cuentas.map(cuenta => [cuenta.codigo, cuenta]))

    const valores: CuentaNominaEsperada[] = [
      { codigo: '6.1.01', tipo: 'gasto', naturaleza: 'deudora', tokens: ['sueldos'], debe: nomina.totalSalariosBrutos, haber: 0 },
      { codigo: '6.1.02', tipo: 'gasto', naturaleza: 'deudora', tokens: ['aporte', 'patronal'], debe: nomina.totalAportePatronal, haber: 0 },
      { codigo: '6.1.03', tipo: 'gasto', naturaleza: 'deudora', tokens: ['decimo', 'tercer'], debe: nomina.totalDecimoTercero, haber: 0 },
      { codigo: '6.1.04', tipo: 'gasto', naturaleza: 'deudora', tokens: ['decimo', 'cuart'], debe: nomina.totalDecimoCuarto, haber: 0 },
      { codigo: '6.1.05', tipo: 'gasto', naturaleza: 'deudora', tokens: ['vacacion'], debe: nomina.totalVacaciones, haber: 0 },
      { codigo: '2.1.05', tipo: 'pasivo', naturaleza: 'acreedora', tokens: ['iess'], debe: 0, haber: nomina.totalIessPorPagar },
      { codigo: '2.1.06', tipo: 'pasivo', naturaleza: 'acreedora', tokens: ['decimo', 'tercer'], debe: 0, haber: nomina.totalDecimoTercero },
      { codigo: '2.1.07', tipo: 'pasivo', naturaleza: 'acreedora', tokens: ['decimo', 'cuart'], debe: 0, haber: nomina.totalDecimoCuarto },
      { codigo: '2.1.08', tipo: 'pasivo', naturaleza: 'acreedora', tokens: ['vacacion'], debe: 0, haber: nomina.totalVacaciones },
      { codigo: '2.1.04', tipo: 'pasivo', naturaleza: 'acreedora', tokens: ['sueldos'], debe: 0, haber: nomina.totalSueldoNeto },
    ]

    const lineas: AsientoContableEntity['lineas'] = []
    for (const esperada of valores) {
      const cuenta = cuentasPorCodigo.get(esperada.codigo)
      if (!cuenta || !cuenta.id) {
        return fallo(`Falta la cuenta ${esperada.codigo} en el plan de la empresa. No se guardó la nómina.`)
      }
      if (cuenta.tipo !== esperada.tipo || cuenta.naturaleza !== esperada.naturaleza) {
        return fallo(`La cuenta ${esperada.codigo} tiene tipo o naturaleza incompatibles. No se guardó la nómina.`)
      }
      const nombre = normalizarTexto(cuenta.nombre)
      if (!esperada.tokens.every(token => nombre.includes(token))) {
        return fallo(`La cuenta ${esperada.codigo} está configurada como "${cuenta.nombre}" y no coincide con el uso de nómina esperado.`)
      }
      lineas.push({
        cuentaId: String(cuenta.id),
        cuentaCodigo: cuenta.codigo,
        cuentaNombre: cuenta.nombre,
        debe: esperada.debe,
        haber: esperada.haber,
      })
    }

    const sumaDebeCentavos = lineas.reduce((acc, linea) => acc + Math.round(linea.debe * 100), 0)
    const sumaHaberCentavos = lineas.reduce((acc, linea) => acc + Math.round(linea.haber * 100), 0)
    if (Math.abs(sumaDebeCentavos - sumaHaberCentavos) > 1 || sumaDebeCentavos <= 0) {
      return fallo(
        `La nómina no pasó partida doble: Debe $${(sumaDebeCentavos / 100).toFixed(2)} y Haber $${(sumaHaberCentavos / 100).toFixed(2)}. No se guardó.`
      )
    }

    const docRef = `ROL-${nomina.anio}-${String(nomina.mes).padStart(2, '0')}`
    const fechaCierre = new Date(Date.UTC(nomina.anio, nomina.mes, 0)).getUTCDate()
    const fechaAsiento = `${nomina.anio}-${String(nomina.mes).padStart(2, '0')}-${String(fechaCierre).padStart(2, '0')}`
    const nuevoAsiento: AsientoContableEntity = {
      id: `asiento-nomina-${eid}-${nomina.anio}-${nomina.mes}-${Date.now()}`,
      empresaId: eid,
      fecha: fechaAsiento,
      descripcion: `Nómina y provisiones sociales ${nomina.nombreMes} ${nomina.anio} (${nomina.totalEmpleados} colaboradores)`,
      documentoRef: docRef,
      lineas,
      total: sumaDebeCentavos / 100,
      estado: autoAsentar ? 'asentado' : 'borrador',
    }

    const guardado = await db.transaction('rw', db.asientosContables, async () => {
      const existente = await db.asientosContables
        .where('empresaId')
        .equals(eid)
        .and(asiento => asiento.documentoRef === docRef)
        .first()
      if (existente) return false
      await db.asientosContables.add(nuevoAsiento)
      return true
    })

    if (!guardado) {
      return fallo(`Ya existe una nómina registrada para ${nomina.nombreMes} ${nomina.anio} en esta empresa. No se reemplazó el asiento anterior.`)
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('maki_db_reload', { detail: { source: 'nomina_contable' } }))
      window.dispatchEvent(new Event('db_synced'))
    }

    return {
      ok: true,
      asiento: nuevoAsiento,
      mensaje: `Nómina de ${nomina.nombreMes} ${nomina.anio} guardada como ${autoAsentar ? 'asentada' : 'borrador'} para ${nomina.totalEmpleados} colaboradores. Debe y Haber cuadran en $${(sumaDebeCentavos / 100).toFixed(2)}.`,
    }
  } catch (error) {
    const detalle = error instanceof Error ? error.message : String(error)
    console.error('[nominaAsientoGenerator] Error:', error)
    return fallo(`No se guardó la nómina: ${detalle}`)
  }
}
