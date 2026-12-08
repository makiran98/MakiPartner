/**
 * cierreContable.ts - Motor de Cierre Contable Mensual y Anual
 * Realiza el proceso de cierre: verifica asientos, calcula utilidad/perdida,
 * genera asiento de cierre y marca el periodo como bloqueado.
 */
import { db, type AsientoContableEntity } from '../db/database'
import { asegurarPlanCuentas } from './planCuentasSeeder'
import { validarAsientoContable } from './accountingValidation'

export interface ResultadoCierre {
  ok: boolean
  periodo: string
  asientosBorrador: number
  asientosAsentados: number
  totalIngresos: number
  totalGastos: number
  totalCostos: number
  utilidadPerdida: number
  asientoCierreId?: string
  advertencias: string[]
  mensaje: string
}

const LLAVE_CIERRES = 'maki_periodos_cerrados'

export function getPeriodosCerrados(): string[] {
  try {
    return JSON.parse(localStorage.getItem(LLAVE_CIERRES) || '[]')
  } catch { return [] }
}

export function isPeriodoCerrado(anio: number, mes: number): boolean {
  const key = `${anio}-${String(mes).padStart(2,'0')}`
  return getPeriodosCerrados().includes(key)
}

function marcarPeriodoCerrado(anio: number, mes: number) {
  const key = `${anio}-${String(mes).padStart(2,'0')}`
  const cerrados = getPeriodosCerrados()
  if (!cerrados.includes(key)) {
    cerrados.push(key)
    localStorage.setItem(LLAVE_CIERRES, JSON.stringify(cerrados))
  }
}

export async function ejecutarCierreContable(
  empresaId: string | number,
  anio = new Date().getFullYear(),
  mes = new Date().getMonth() + 1
): Promise<ResultadoCierre> {
  const eid = String(empresaId)
  await asegurarPlanCuentas(eid)

  const nombreMeses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']
  const mesPad = String(mes).padStart(2,'0')
  const prefijo = `${anio}-${mesPad}`
  const periodo = `${nombreMeses[mes-1]} ${anio}`
  const advertencias: string[] = []

  if (isPeriodoCerrado(anio, mes)) {
    return {
      ok: false, periodo, asientosBorrador: 0, asientosAsentados: 0,
      totalIngresos: 0, totalGastos: 0, totalCostos: 0, utilidadPerdida: 0,
      advertencias: ['Este periodo ya fue cerrado anteriormente.'],
      mensaje: `El periodo ${periodo} ya esta cerrado. No se puede volver a cerrar.`
    }
  }

  const asientosMes = await db.asientosContables
    .where('empresaId').equals(eid)
    .toArray()
    .then(all => all.filter(a => a.fecha?.startsWith(prefijo)))

  const referenciaCierre = `CIERRE-${periodo.replace(' ','-')}`;
  const cierreExistente = asientosMes.find(
    asiento => asiento.documentoRef === referenciaCierre && asiento.estado === 'asentado',
  );
  if (cierreExistente) {
    return {
      ok: false, periodo, asientosBorrador: 0, asientosAsentados: 0,
      totalIngresos: 0, totalGastos: 0, totalCostos: 0, utilidadPerdida: 0,
      asientoCierreId: cierreExistente.id,
      advertencias: ['Ya existe un asiento de cierre asentado para este periodo.'],
      mensaje: `El asiento de cierre ${referenciaCierre} ya existe. No se generó otro para evitar duplicarlo.`,
    };
  }

  const asientosInvalidos = asientosMes.filter(
    asiento => asiento.estado === 'asentado' && !validarAsientoContable(asiento).valido,
  );
  if (asientosInvalidos.length > 0) {
    return {
      ok: false, periodo, asientosBorrador: 0, asientosAsentados: asientosMes.filter(a => a.estado === 'asentado').length,
      totalIngresos: 0, totalGastos: 0, totalCostos: 0, utilidadPerdida: 0,
      advertencias: asientosInvalidos.slice(0, 10).flatMap(asiento => validarAsientoContable(asiento).errores.map(error => `${asiento.documentoRef || asiento.id}: ${error}`)),
      mensaje: `No se puede cerrar ${periodo}: hay ${asientosInvalidos.length} asiento(s) asentado(s) con errores de partida doble. Corrígelos mediante asientos de ajuste antes del cierre.`,
    };
  }

  const borrador = asientosMes.filter(a => a.estado === 'borrador')
  const asentados = asientosMes.filter(a => a.estado === 'asentado')

  if (borrador.length > 0) {
    advertencias.push(`Hay ${borrador.length} asientos en borrador sin aprobar. Se recomienda aprobarlos antes del cierre.`)
  }

  // Verificar si se registró el rol de pagos del período
  const tieneNomina = asentados.some(a => a.documentoRef?.startsWith(`ROL-${anio}-${mesPad}`))
  const totalEmpleados = await db.empleadosCliente.count()
  if (totalEmpleados > 0 && !tieneNomina) {
    advertencias.push(`No se detectó asiento de Nómina / Rol de Pagos para ${periodo}. Puedes generarlo automáticamente desde Recursos Humanos > Contabilizar Rol antes del cierre definitivo.`)
  }

  // Calcular resultados del periodo
  let totalIngresos = 0, totalGastos = 0, totalCostos = 0

  for (const asiento of asentados) {
    for (const linea of asiento.lineas) {
      const cod = linea.cuentaCodigo || ''
      if (cod.startsWith('4.')) totalIngresos += linea.haber - linea.debe
      if (cod.startsWith('6.')) totalGastos += linea.debe - linea.haber
      if (cod.startsWith('5.')) totalCostos += linea.debe - linea.haber
    }
  }

  const utilidadPerdida = Math.round((totalIngresos - totalGastos - totalCostos) * 100) / 100

  if (asentados.length === 0) {
    return {
      ok: false, periodo, asientosBorrador: borrador.length, asientosAsentados: 0,
      totalIngresos: 0, totalGastos: 0, totalCostos: 0, utilidadPerdida: 0,
      advertencias: ['No hay asientos asentados en este periodo para cerrar.'],
      mensaje: `Sin movimientos asentados en ${periodo}. El cierre no es necesario.`
    }
  }

  // Generar asiento de cierre
  const cuentaResultado = '3.3.03'
  const nombreResultado = 'Utilidad / Perdida del Ejercicio en Curso'
  const esUtilidad = utilidadPerdida >= 0

  const lineasCierre: AsientoContableEntity['lineas'] = []

  // Cierre de cuentas de ingreso (naturaleza acreedora -> debitar para cerrar)
  for (const asiento of asentados) {
    for (const linea of asiento.lineas) {
      if ((linea.cuentaCodigo || '').startsWith('4.')) {
        const saldoNeto = linea.haber - linea.debe
        if (Math.round(saldoNeto * 100) > 0) {
          lineasCierre.push({
            cuentaId: linea.cuentaCodigo,
            cuentaCodigo: linea.cuentaCodigo,
            cuentaNombre: linea.cuentaNombre,
            debe: saldoNeto,
            haber: 0,
          })
        }
      }
    }
  }

  // Cierre de cuentas de gasto y costo (naturaleza deudora -> acreditar para cerrar)
  for (const asiento of asentados) {
    for (const linea of asiento.lineas) {
      const cod = linea.cuentaCodigo || ''
      if (cod.startsWith('5.') || cod.startsWith('6.')) {
        const saldoNeto = linea.debe - linea.haber
        if (saldoNeto > 0.01) {
          lineasCierre.push({
            cuentaId: linea.cuentaCodigo,
            cuentaCodigo: linea.cuentaCodigo,
            cuentaNombre: linea.cuentaNombre,
            debe: 0,
            haber: saldoNeto,
          })
        }
      }
    }
  }

  // Linea de resultado al patrimonio
  if (Math.round(Math.abs(utilidadPerdida) * 100) > 0) {
    lineasCierre.push({
      cuentaId: cuentaResultado,
      cuentaCodigo: cuentaResultado,
      cuentaNombre: nombreResultado,
      debe: esUtilidad ? 0 : Math.abs(utilidadPerdida),
      haber: esUtilidad ? utilidadPerdida : 0,
    })
  }

  const totalDebeCierre = lineasCierre.reduce((s, l) => s + l.debe, 0)
  const totalHaberCierre = lineasCierre.reduce((s, l) => s + l.haber, 0)
  const diffCentavos = Math.abs(Math.round(totalDebeCierre * 100) - Math.round(totalHaberCierre * 100))
  const diff = diffCentavos / 100
  if (diffCentavos > 0) advertencias.push(`El asiento de cierre tiene una diferencia de ${diff.toFixed(2)}. No se guardará hasta corregirla.`)

  // Guardar asiento de cierre
  const fechaCierre = `${anio}-${mesPad}-${new Date(anio, mes, 0).getDate()}`
  const asientoCierre: AsientoContableEntity = {
    id: `cierre-${eid}-${anio}-${mesPad}-${Date.now()}`,
    empresaId: eid,
    fecha: fechaCierre,
    descripcion: `ASIENTO DE CIERRE CONTABLE - ${periodo.toUpperCase()}`,
    documentoRef: referenciaCierre,
    lineas: lineasCierre,
    total: Math.round(totalDebeCierre * 100) / 100,
    estado: 'asentado',
  }

  const validacionCierre = validarAsientoContable(asientoCierre);
  if (!validacionCierre.valido) {
    const detalle = validacionCierre.errores.join(' ');
    return {
      ok: false,
      periodo,
      asientosBorrador: borrador.length,
      asientosAsentados: asentados.length,
      totalIngresos: Math.round(totalIngresos * 100) / 100,
      totalGastos: Math.round(totalGastos * 100) / 100,
      totalCostos: Math.round(totalCostos * 100) / 100,
      utilidadPerdida,
      advertencias: [...advertencias, detalle],
      mensaje: `Cierre cancelado: el asiento de cierre no cuadra. ${detalle}`,
    };
  }

  try {
    await db.asientosContables.add(asientoCierre);
  } catch (error: any) {
    return {
      ok: false,
      periodo,
      asientosBorrador: borrador.length,
      asientosAsentados: asentados.length,
      totalIngresos: Math.round(totalIngresos * 100) / 100,
      totalGastos: Math.round(totalGastos * 100) / 100,
      totalCostos: Math.round(totalCostos * 100) / 100,
      utilidadPerdida,
      advertencias: [...advertencias, error?.message || String(error)],
      mensaje: 'No se pudo guardar el asiento de cierre. El periodo no fue marcado como cerrado.',
    };
  }

  marcarPeriodoCerrado(anio, mes)

  window.dispatchEvent(new CustomEvent('maki_db_reload', { detail: { source: 'cierre_contable' } }))

  return {
    ok: true,
    periodo,
    asientosBorrador: borrador.length,
    asientosAsentados: asentados.length,
    totalIngresos: Math.round(totalIngresos * 100) / 100,
    totalGastos: Math.round(totalGastos * 100) / 100,
    totalCostos: Math.round(totalCostos * 100) / 100,
    utilidadPerdida,
    asientoCierreId: asientoCierre.id,
    advertencias,
    mensaje: `Cierre de ${periodo} completado. ${esUtilidad ? 'UTILIDAD' : 'PERDIDA'} del periodo: $${Math.abs(utilidadPerdida).toFixed(2)}`,
  }
}
