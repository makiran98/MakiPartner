/**
 * cierreContable.ts — Cierre mensual por empresa.
 * Consolida saldos por cuenta, valida partida doble y solo entonces guarda
 * el asiento de cierre y registra el período como cerrado para esa empresa.
 */
import { db, type AsientoContableEntity } from '../db/database'
import { sqliteRecords } from '../db/sqliteRecords'

function useElectronSqlite(): boolean {
  return typeof window !== 'undefined' && !!(window as any).makiElectron?.db?.records
}
import { asegurarPlanCuentas } from './planCuentasSeeder'
import { calcularLineasCierre } from './cierreContableEngine'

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

function llaveCierresEmpresa(empresaId: string | number): string {
  return `${LLAVE_CIERRES}:${encodeURIComponent(String(empresaId || 'global'))}`
}

export function getPeriodosCerrados(empresaId: string | number = 'global'): string[] {
  try {
    if (typeof localStorage === 'undefined') return []
    return JSON.parse(localStorage.getItem(llaveCierresEmpresa(empresaId)) || '[]')
  } catch {
    return []
  }
}

export function isPeriodoCerrado(
  anio: number,
  mes: number,
  empresaId: string | number = 'global'
): boolean {
  const key = `${anio}-${String(mes).padStart(2, '0')}`
  return getPeriodosCerrados(empresaId).includes(key)
}

function marcarPeriodoCerrado(empresaId: string | number, anio: number, mes: number): void {
  try {
    if (typeof localStorage === 'undefined') return
    const key = `${anio}-${String(mes).padStart(2, '0')}`
    const cerrados = getPeriodosCerrados(empresaId)
    if (!cerrados.includes(key)) {
      cerrados.push(key)
      localStorage.setItem(llaveCierresEmpresa(empresaId), JSON.stringify(cerrados))
    }
  } catch (error) {
    // La unicidad del documento CIERRE-* en IndexedDB también impide duplicarlo.
    console.warn('[cierreContable] No se pudo guardar el indicador local del período:', error)
  }
}

function respuestaFallida(
  periodo: string,
  asientosBorrador: number,
  asientosAsentados: number,
  mensaje: string,
  advertencias: string[] = []
): ResultadoCierre {
  return {
    ok: false,
    periodo,
    asientosBorrador,
    asientosAsentados,
    totalIngresos: 0,
    totalGastos: 0,
    totalCostos: 0,
    utilidadPerdida: 0,
    advertencias,
    mensaje,
  }
}

export async function ejecutarCierreContable(
  empresaId: string | number,
  anio = new Date().getFullYear(),
  mes = new Date().getMonth() + 1
): Promise<ResultadoCierre> {
  const eid = String(empresaId || '').trim()
  const nombreMeses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']

  if (!eid) return respuestaFallida('', 0, 0, 'Selecciona una empresa antes de cerrar el período.')
  if (!Number.isInteger(anio) || anio < 1900 || anio > 9999 || !Number.isInteger(mes) || mes < 1 || mes > 12) {
    return respuestaFallida('', 0, 0, 'El año o mes solicitado no es válido.')
  }

  await asegurarPlanCuentas(eid)
  const mesPad = String(mes).padStart(2, '0')
  const prefijo = `${anio}-${mesPad}`
  const periodo = `${nombreMeses[mes - 1]} ${anio}`
  const documentoCierre = `CIERRE-${anio}-${mesPad}`
  const advertencias: string[] = []

  if (isPeriodoCerrado(anio, mes, eid)) {
    return respuestaFallida(periodo, 0, 0, `El período ${periodo} ya fue cerrado para esta empresa.`)
  }

  const [asientosEmpresa, cuentas] = useElectronSqlite()
    ? await Promise.all([
        sqliteRecords.list<AsientoContableEntity>('asientosContables', eid),
        sqliteRecords.list<import('../db/database').CuentaContableEntity>('cuentasContables', eid),
      ])
    : await Promise.all([
        db.asientosContables.where('empresaId').equals(eid).toArray(),
        db.cuentasContables.where('empresaId').equals(eid).toArray(),
      ])

  // Detectar cierres con el identificador nuevo y con el formato histórico
  // anterior, que era global en localStorage y no incluía año-mes numérico.
  const referenciaCierreAntigua = `CIERRE-${nombreMeses[mes - 1]}-${anio}`
  const descripcionCierre = `ASIENTO DE CIERRE CONTABLE - ${periodo.toUpperCase()}`
  const cierreExistente = asientosEmpresa.find(asiento =>
    asiento.documentoRef === documentoCierre ||
    asiento.documentoRef === referenciaCierreAntigua ||
    asiento.descripcion === descripcionCierre
  )
  if (cierreExistente) {
    return respuestaFallida(
      periodo,
      0,
      0,
      `Ya existe un asiento de cierre registrado para ${periodo} (referencia ${cierreExistente.documentoRef || cierreExistente.id}). No se generó otro; revisa el cierre existente.`
    )
  }

  const asientosMes = asientosEmpresa.filter(asiento => asiento.fecha?.startsWith(prefijo))
  const borradores = asientosMes.filter(asiento => asiento.estado === 'borrador')
  const asentados = asientosMes.filter(asiento => asiento.estado === 'asentado')

  if (borradores.length > 0) {
    advertencias.push(`Hay ${borradores.length} asiento(s) en borrador. Deben aprobarse o rechazarse antes del cierre para no excluir movimientos del período.`)
    return respuestaFallida(
      periodo,
      borradores.length,
      asentados.length,
      `No se cerró ${periodo}: primero resuelve los asientos en borrador.`,
      advertencias
    )
  }

  if (asentados.length === 0) {
    return respuestaFallida(
      periodo, 0, 0,
      `No hay asientos asentados en ${periodo}. No se generó ningún cierre.`,
      ['Sin movimientos asentados, el cierre no es necesario.']
    )
  }

  for (const asiento of asentados) {
    if (!Array.isArray(asiento.lineas) || asiento.lineas.length === 0) {
      return respuestaFallida(
        periodo,
        0,
        asentados.length,
        `No se cerró ${periodo}: el asiento "${asiento.descripcion}" no tiene líneas contables válidas.`,
        ['Repara o revierte los asientos incompletos antes de cerrar.']
      )
    }

    let debeCentavos = 0
    let haberCentavos = 0
    for (const linea of asiento.lineas) {
      const debe = Number(linea.debe)
      const haber = Number(linea.haber)
      if (
        !Number.isFinite(debe) ||
        !Number.isFinite(haber) ||
        debe < 0 ||
        haber < 0 ||
        (debe > 0 && haber > 0)
      ) {
        return respuestaFallida(
          periodo,
          0,
          asentados.length,
          `No se cerró ${periodo}: el asiento "${asiento.descripcion}" contiene importes inválidos.`,
          ['Cada línea debe tener importes positivos o cero y solo un lado (Debe o Haber).']
        )
      }
      debeCentavos += Math.round(debe * 100)
      haberCentavos += Math.round(haber * 100)

      const cuentaExiste = cuentas.some(cuenta =>
        cuenta.codigo === linea.cuentaCodigo ||
        (linea.cuentaId && String(cuenta.id) === String(linea.cuentaId))
      )
      if (!cuentaExiste) {
        return respuestaFallida(
          periodo,
          0,
          asentados.length,
          `No se cerró ${periodo}: no se encontró la cuenta ${linea.cuentaCodigo || linea.cuentaId} del asiento "${asiento.descripcion}" en el plan de esta empresa.`,
          ['Revisa la integridad del plan de cuentas antes del cierre.']
        )
      }
    }

    if (Math.abs(debeCentavos - haberCentavos) > 1) {
      return respuestaFallida(
        periodo,
        0,
        asentados.length,
        `No se cerró ${periodo}: el asiento "${asiento.descripcion}" está descuadrado por ${(Math.abs(debeCentavos - haberCentavos) / 100).toFixed(2)}.`,
        ['Corrige primero todos los asientos asentados que no cumplen partida doble.']
      )
    }
  }

  const calculo = calcularLineasCierre(asentados, cuentas)
  if (!calculo.ok) {
    return respuestaFallida(periodo, 0, asentados.length, calculo.error || 'No se pudo construir un asiento de cierre balanceado.')
  }

  const ultimoDia = new Date(Date.UTC(anio, mes, 0)).getUTCDate()
  const fechaCierre = `${anio}-${mesPad}-${String(ultimoDia).padStart(2, '0')}`
  const asientoCierre: AsientoContableEntity = {
    id: `cierre-${eid}-${anio}-${mesPad}`,
    empresaId: eid,
    fecha: fechaCierre,
    descripcion: descripcionCierre,
    documentoRef: documentoCierre,
    lineas: calculo.lineas,
    total: calculo.totalDebe,
    estado: 'asentado',
  }

  // En escritorio, SQLite es la fuente primaria y el ID determinista impide
  // insertar dos veces el mismo cierre. En web se conserva la transacción Dexie.
  let guardado: boolean
  if (useElectronSqlite()) {
    const actuales = await sqliteRecords.list<AsientoContableEntity>('asientosContables', eid)
    const duplicado = actuales.some(asiento =>
      asiento.documentoRef === documentoCierre ||
      asiento.documentoRef === referenciaCierreAntigua ||
      asiento.descripcion === descripcionCierre
    )
    if (duplicado) {
      guardado = false
    } else {
      try {
        await sqliteRecords.add('asientosContables', asientoCierre, eid)
        guardado = true
      } catch (error: any) {
        if (String(error?.message || '').includes('UNIQUE constraint failed')) {
          guardado = false
        } else {
          throw error
        }
      }
    }
  } else {
    guardado = await db.transaction('rw', db.asientosContables, async () => {
      const existente = await db.asientosContables
        .where('empresaId')
        .equals(eid)
        .and(asiento =>
          asiento.documentoRef === documentoCierre ||
          asiento.documentoRef === referenciaCierreAntigua ||
          asiento.descripcion === descripcionCierre
        )
        .first()
      if (existente) return false
      await db.asientosContables.add(asientoCierre)
      return true
    })
  }

  if (!guardado) {
    return respuestaFallida(periodo, 0, asentados.length, `Ya existe un asiento de cierre para ${periodo}. No se creó otro.`)
  }

  marcarPeriodoCerrado(eid, anio, mes)
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('maki_db_reload', { detail: { source: 'cierre_contable' } }))
    window.dispatchEvent(new Event('db_synced'))
  }

  const utilidad = calculo.utilidadPerdida
  return {
    ok: true,
    periodo,
    asientosBorrador: 0,
    asientosAsentados: asentados.length,
    totalIngresos: calculo.totalIngresos,
    totalGastos: calculo.totalGastos,
    totalCostos: calculo.totalCostos,
    utilidadPerdida: utilidad,
    asientoCierreId: asientoCierre.id,
    advertencias,
    mensaje: `Cierre de ${periodo} completado con partida doble cuadrada. ${utilidad >= 0 ? 'UTILIDAD' : 'PÉRDIDA'} del período: $${Math.abs(utilidad).toFixed(2)}.`,
  }
}
