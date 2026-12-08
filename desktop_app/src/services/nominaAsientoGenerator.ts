/**
 * nominaAsientoGenerator.ts — Motor Autónomo de Contabilización de Nómina y Rol de Pagos
 * Genera asientos contables de provisión de nómina y beneficios sociales
 * cumpliendo la legislación laboral y tributaria de Ecuador (IESS/Código de Trabajo)
 * con balance exacto en partida doble (Debe === Haber).
 */

import { db, type AsientoContableEntity } from '../db/database'
import { validarAsientoContable } from './accountingValidation'
import { asegurarPlanCuentas } from './planCuentasSeeder'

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
}

const NOMBRES_MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
]

const SBU_ECUADOR_2026 = 460 // Salario Básico Unificado

/**
 * Calcula la liquidación de nómina de los empleados activos de la empresa para un mes dado
 */
export async function calcularLiquidacionNominaMes(
  _empresaId: string | number,
  mes?: number,
  anio?: number
): Promise<ResumenNominaMes> {
  const now = new Date()
  const m = mes !== undefined ? mes : now.getMonth() + 1
  const a = anio !== undefined ? anio : now.getFullYear()

  // Obtener empleados de la base de datos
  const todosEmpleados = await db.empleadosCliente.toArray()
  // Filtrar activos (o con salario > 0)
  const empleadosActivos = todosEmpleados.filter(
    emp => (emp.estado === 'Activo' || !emp.estado) && parseFloat(emp.salario || '0') > 0
  )

  const detalles: DetalleLiquidacionEmpleado[] = empleadosActivos.map(emp => {
    const salario = Math.round(parseFloat(emp.salario || '0') * 100) / 100
    // Provisiones Ecuador
    const decimoTercero = Math.round((salario / 12) * 100) / 100
    const decimoCuarto = Math.round((SBU_ECUADOR_2026 / 12) * 100) / 100
    const vacaciones = Math.round((salario / 24) * 100) / 100
    const fondosReserva = Math.round((salario * 0.0833) * 100) / 100
    const aportePatronalIess = Math.round((salario * 0.1215) * 100) / 100
    const aportePersonalIess = Math.round((salario * 0.0945) * 100) / 100
    const sueldoNeto = Math.round((salario - aportePersonalIess) * 100) / 100
    const costoTotalEmpleador = Math.round(
      (salario + aportePatronalIess + decimoTercero + decimoCuarto + vacaciones) * 100
    ) / 100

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

  const totalEmpleados = detalles.length
  const totalSalariosBrutos = Math.round(detalles.reduce((acc, d) => acc + d.salario, 0) * 100) / 100
  const totalAportePatronal = Math.round(detalles.reduce((acc, d) => acc + d.aportePatronalIess, 0) * 100) / 100
  const totalAportePersonal = Math.round(detalles.reduce((acc, d) => acc + d.aportePersonalIess, 0) * 100) / 100
  const totalIessPorPagar = Math.round((totalAportePatronal + totalAportePersonal) * 100) / 100
  const totalDecimoTercero = Math.round(detalles.reduce((acc, d) => acc + d.decimoTercero, 0) * 100) / 100
  const totalDecimoCuarto = Math.round(detalles.reduce((acc, d) => acc + d.decimoCuarto, 0) * 100) / 100
  const totalVacaciones = Math.round(detalles.reduce((acc, d) => acc + d.vacaciones, 0) * 100) / 100
  const totalFondosReserva = Math.round(detalles.reduce((acc, d) => acc + d.fondosReserva, 0) * 100) / 100
  // Sueldo neto ajustado para cuadre exacto con IESS
  const totalSueldoNeto = Math.round((totalSalariosBrutos - totalAportePersonal) * 100) / 100
  const totalCostoEmpresa = Math.round(
    (totalSalariosBrutos + totalAportePatronal + totalDecimoTercero + totalDecimoCuarto + totalVacaciones) * 100
  ) / 100

  return {
    mes: m,
    anio: a,
    nombreMes: NOMBRES_MESES[m - 1] || `Mes ${m}`,
    totalEmpleados,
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
    detalles
  }
}

/**
 * Genera y asienta automáticamente el asiento contable de nómina y provisiones
 * en el Libro Diario de la empresa seleccionada con partida doble garantizada
 */
export async function generarAsientoContableNomina(
  empresaId: string | number,
  mes?: number,
  anio?: number,
  autoAsentar = true
): Promise<{ ok: boolean; asiento?: AsientoContableEntity; mensaje: string }> {
  const eid = String(empresaId)
  if (!eid) {
    return { ok: false, mensaje: 'Empresa no especificada.' }
  }

  // Asegurar plan de cuentas
  await asegurarPlanCuentas(eid)

  // Calcular nómina
  const nomina = await calcularLiquidacionNominaMes(eid, mes, anio)

  if (nomina.totalEmpleados === 0 || nomina.totalSalariosBrutos <= 0) {
    return {
      ok: false,
      mensaje: 'No hay empleados activos con salario registrado para contabilizar en este período.'
    }
  }

  const docRef = `ROL-${nomina.anio}-${String(nomina.mes).padStart(2, '0')}`

  // Verificar si ya existe el asiento de este período
  const asientoExistente = await db.asientosContables
    .where('empresaId')
    .equals(eid)
    .filter(a => a.documentoRef === docRef)
    .first()

  if (asientoExistente?.estado === 'asentado') {
    return {
      ok: false,
      asiento: asientoExistente,
      mensaje: `Ya existe un asiento asentado para ${docRef}. No se sobrescribió para conservar la trazabilidad.`,
    };
  }

  const fechaAsiento = `${nomina.anio}-${String(nomina.mes).padStart(2, '0')}-28`

  // Construir las líneas con cuentas estándar de planCuentasSeeder
  const lineas: AsientoContableEntity['lineas'] = [
    // ── DEBE (Gastos Operativos) ──
    {
      cuentaId: `${eid}-6.1.01`,
      cuentaCodigo: '6.1.01',
      cuentaNombre: 'Sueldos Personal Administrativo',
      debe: nomina.totalSalariosBrutos,
      haber: 0
    },
    {
      cuentaId: `${eid}-6.1.02`,
      cuentaCodigo: '6.1.02',
      cuentaNombre: 'Aporte Patronal IESS Administrativo (12.15%)',
      debe: nomina.totalAportePatronal,
      haber: 0
    },
    {
      cuentaId: `${eid}-6.1.03`,
      cuentaCodigo: '6.1.03',
      cuentaNombre: 'Provisión Décimo Tercer Sueldo (1/12)',
      debe: nomina.totalDecimoTercero,
      haber: 0
    },
    {
      cuentaId: `${eid}-6.1.04`,
      cuentaCodigo: '6.1.04',
      cuentaNombre: 'Provisión Décimo Cuarto Sueldo (1/12 SBU)',
      debe: nomina.totalDecimoCuarto,
      haber: 0
    },
    {
      cuentaId: `${eid}-6.1.05`,
      cuentaCodigo: '6.1.05',
      cuentaNombre: 'Provisión Vacaciones (1/24)',
      debe: nomina.totalVacaciones,
      haber: 0
    },

    // ── HABER (Pasivos por Pagar) ──
    {
      cuentaId: `${eid}-2.1.05`,
      cuentaCodigo: '2.1.05',
      cuentaNombre: 'IESS por Pagar (Aporte Personal + Patronal 21.60%)',
      debe: 0,
      haber: nomina.totalIessPorPagar
    },
    {
      cuentaId: `${eid}-2.1.06`,
      cuentaCodigo: '2.1.06',
      cuentaNombre: 'Décimo Tercer Sueldo por Pagar',
      debe: 0,
      haber: nomina.totalDecimoTercero
    },
    {
      cuentaId: `${eid}-2.1.07`,
      cuentaCodigo: '2.1.07',
      cuentaNombre: 'Décimo Cuarto Sueldo por Pagar',
      debe: 0,
      haber: nomina.totalDecimoCuarto
    },
    {
      cuentaId: `${eid}-2.1.08`,
      cuentaCodigo: '2.1.08',
      cuentaNombre: 'Vacaciones por Pagar',
      debe: 0,
      haber: nomina.totalVacaciones
    },
    {
      cuentaId: `${eid}-2.1.04`,
      cuentaCodigo: '2.1.04',
      cuentaNombre: 'Sueldos y Beneficios Líquidos por Pagar',
      debe: 0,
      haber: nomina.totalSueldoNeto
    }
  ]

  const totalAsiento = Math.round(lineas.reduce((acc, l) => acc + l.debe, 0) * 100) / 100

  const nuevoAsiento: AsientoContableEntity = {
    id: asientoExistente?.id || `asiento-nomina-${eid}-${nomina.anio}-${nomina.mes}-${Date.now()}`,
    empresaId: eid,
    fecha: fechaAsiento,
    descripcion: `Nómina y Provisiones Sociales ${nomina.nombreMes} ${nomina.anio} (${nomina.totalEmpleados} colaboradores)`,
    documentoRef: docRef,
    lineas,
    total: totalAsiento,
    estado: autoAsentar ? 'asentado' : 'borrador'
  }

  const validacion = validarAsientoContable(nuevoAsiento);
  if (!validacion.valido) {
    return {
      ok: false,
      mensaje: `El asiento de nómina no se guardó porque no cuadra: ${validacion.errores.join(' ')}`,
    };
  }

  if (asientoExistente?.id) {
    await db.asientosContables.put(nuevoAsiento)
  } else {
    await db.asientosContables.add(nuevoAsiento)
  }

  return {
    ok: true,
    asiento: nuevoAsiento,
    mensaje: autoAsentar\n      ? `Asiento de Nómina para ${nomina.nombreMes} ${nomina.anio} validado y asentado (${totalAsiento.toFixed(2)}).`\n      : `Borrador de Nómina para ${nomina.nombreMes} ${nomina.anio} guardado y validado (${totalAsiento.toFixed(2)}).`
  }
}
