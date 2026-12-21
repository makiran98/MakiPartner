/**
 * planCuentasSeeder.ts � Semillador autom�tico del Plan de Cuentas NEC/NIIF
 * Genera el Plan General de Cuentas (NEC/NIIF Ecuador, PCGE simplificado Peru)
 * completo para una empresa que aun no tiene cuentas contables.
 */

import { db, type CuentaContableEntity } from '../db/database'
import { sqliteRecords } from '../db/sqliteRecords'

function useElectronSqlite(): boolean {
  return typeof window !== 'undefined' && !!(window as any).makiElectron?.db?.records
}

const PLAN_BASE: Omit<CuentaContableEntity, 'id' | 'empresaId'>[] = [
  // ACTIVOS
  { codigo:'1',       nombre:'ACTIVO',                                          tipo:'activo',     naturaleza:'deudora',   nivel:1, padreId:null },
  { codigo:'1.1',     nombre:'ACTIVO CORRIENTE',                                tipo:'activo',     naturaleza:'deudora',   nivel:2, padreId:'1' },
  { codigo:'1.1.01',  nombre:'Caja General',                                    tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.1' },
  { codigo:'1.1.02',  nombre:'Caja Chica',                                      tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.1' },
  { codigo:'1.1.03',  nombre:'Bancos e Instituciones Financieras',              tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.1' },
  { codigo:'1.1.04',  nombre:'Inversiones Temporales',                          tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.1' },
  { codigo:'1.1.05',  nombre:'Cuentas y Documentos por Cobrar Clientes',        tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.1' },
  { codigo:'1.1.06',  nombre:'Provision Cuentas Incobrables (-)',               tipo:'activo',     naturaleza:'acreedora', nivel:3, padreId:'1.1' },
  { codigo:'1.1.07',  nombre:'Credito Tributario IVA en Compras',               tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.1' },
  { codigo:'1.1.08',  nombre:'Credito Tributario Impuesto a la Renta',          tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.1' },
  { codigo:'1.1.09',  nombre:'Retenciones en la Fuente a Favor',               tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.1' },
  { codigo:'1.1.10',  nombre:'Anticipo Impuesto a la Renta',                    tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.1' },
  { codigo:'1.1.11',  nombre:'Inventario de Mercancias',                        tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.1' },
  { codigo:'1.1.12',  nombre:'Inventario de Materias Primas',                   tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.1' },
  { codigo:'1.1.13',  nombre:'Suministros y Materiales de Oficina',             tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.1' },
  { codigo:'1.1.14',  nombre:'Pagos Anticipados y Prepagados',                  tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.1' },
  { codigo:'1.1.15',  nombre:'Otros Activos Corrientes',                        tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.1' },
  { codigo:'1.2',     nombre:'ACTIVO NO CORRIENTE',                             tipo:'activo',     naturaleza:'deudora',   nivel:2, padreId:'1' },
  { codigo:'1.2.01',  nombre:'Terrenos',                                        tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.2' },
  { codigo:'1.2.02',  nombre:'Edificios e Instalaciones',                       tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.2' },
  { codigo:'1.2.03',  nombre:'Depreciacion Acumulada Edificios (-)',             tipo:'activo',     naturaleza:'acreedora', nivel:3, padreId:'1.2' },
  { codigo:'1.2.04',  nombre:'Maquinaria y Equipos',                            tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.2' },
  { codigo:'1.2.05',  nombre:'Depreciacion Acumulada Maquinaria (-)',            tipo:'activo',     naturaleza:'acreedora', nivel:3, padreId:'1.2' },
  { codigo:'1.2.06',  nombre:'Muebles y Enseres',                               tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.2' },
  { codigo:'1.2.07',  nombre:'Depreciacion Acumulada Muebles (-)',               tipo:'activo',     naturaleza:'acreedora', nivel:3, padreId:'1.2' },
  { codigo:'1.2.08',  nombre:'Equipo de Computacion',                           tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.2' },
  { codigo:'1.2.09',  nombre:'Depreciacion Acumulada Equipo Computo (-)',        tipo:'activo',     naturaleza:'acreedora', nivel:3, padreId:'1.2' },
  { codigo:'1.2.10',  nombre:'Vehiculos',                                       tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.2' },
  { codigo:'1.2.11',  nombre:'Depreciacion Acumulada Vehiculos (-)',             tipo:'activo',     naturaleza:'acreedora', nivel:3, padreId:'1.2' },
  { codigo:'1.2.12',  nombre:'Activos Intangibles y Software',                  tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.2' },
  { codigo:'1.2.13',  nombre:'Amortizacion Acumulada Intangibles (-)',           tipo:'activo',     naturaleza:'acreedora', nivel:3, padreId:'1.2' },
  { codigo:'1.2.14',  nombre:'Inversiones Permanentes en Acciones',             tipo:'activo',     naturaleza:'deudora',   nivel:3, padreId:'1.2' },
  // PASIVOS
  { codigo:'2',       nombre:'PASIVO',                                          tipo:'pasivo',     naturaleza:'acreedora', nivel:1, padreId:null },
  { codigo:'2.1',     nombre:'PASIVO CORRIENTE',                                tipo:'pasivo',     naturaleza:'acreedora', nivel:2, padreId:'2' },
  { codigo:'2.1.01',  nombre:'Cuentas y Documentos por Pagar Proveedores',      tipo:'pasivo',     naturaleza:'acreedora', nivel:3, padreId:'2.1' },
  { codigo:'2.1.02',  nombre:'Obligaciones Bancarias Corto Plazo',              tipo:'pasivo',     naturaleza:'acreedora', nivel:3, padreId:'2.1' },
  { codigo:'2.1.03',  nombre:'Porcion Corriente Deuda Largo Plazo',             tipo:'pasivo',     naturaleza:'acreedora', nivel:3, padreId:'2.1' },
  { codigo:'2.1.04',  nombre:'Sueldos y Beneficios Sociales por Pagar',         tipo:'pasivo',     naturaleza:'acreedora', nivel:3, padreId:'2.1' },
  { codigo:'2.1.05',  nombre:'IESS por Pagar (Aporte Personal + Patronal)',     tipo:'pasivo',     naturaleza:'acreedora', nivel:3, padreId:'2.1' },
  { codigo:'2.1.06',  nombre:'Decimo Tercer Sueldo por Pagar',                  tipo:'pasivo',     naturaleza:'acreedora', nivel:3, padreId:'2.1' },
  { codigo:'2.1.07',  nombre:'Decimo Cuarto Sueldo por Pagar',                  tipo:'pasivo',     naturaleza:'acreedora', nivel:3, padreId:'2.1' },
  { codigo:'2.1.08',  nombre:'Vacaciones por Pagar',                            tipo:'pasivo',     naturaleza:'acreedora', nivel:3, padreId:'2.1' },
  { codigo:'2.1.09',  nombre:'Debito Fiscal IVA en Ventas',                     tipo:'pasivo',     naturaleza:'acreedora', nivel:3, padreId:'2.1' },
  { codigo:'2.1.10',  nombre:'Retenciones en la Fuente por Pagar (SRI)',        tipo:'pasivo',     naturaleza:'acreedora', nivel:3, padreId:'2.1' },
  { codigo:'2.1.11',  nombre:'Retenciones de IVA por Pagar (SRI)',              tipo:'pasivo',     naturaleza:'acreedora', nivel:3, padreId:'2.1' },
  { codigo:'2.1.12',  nombre:'Impuesto a la Renta por Pagar',                   tipo:'pasivo',     naturaleza:'acreedora', nivel:3, padreId:'2.1' },
  { codigo:'2.1.13',  nombre:'Participacion Trabajadores 15% por Pagar',        tipo:'pasivo',     naturaleza:'acreedora', nivel:3, padreId:'2.1' },
  { codigo:'2.1.14',  nombre:'Anticipos de Clientes',                           tipo:'pasivo',     naturaleza:'acreedora', nivel:3, padreId:'2.1' },
  { codigo:'2.1.15',  nombre:'Otros Pasivos Corrientes',                        tipo:'pasivo',     naturaleza:'acreedora', nivel:3, padreId:'2.1' },
  { codigo:'2.2',     nombre:'PASIVO NO CORRIENTE',                             tipo:'pasivo',     naturaleza:'acreedora', nivel:2, padreId:'2' },
  { codigo:'2.2.01',  nombre:'Prestamos Bancarios Largo Plazo',                 tipo:'pasivo',     naturaleza:'acreedora', nivel:3, padreId:'2.2' },
  { codigo:'2.2.02',  nombre:'Provision Jubilacion Patronal',                   tipo:'pasivo',     naturaleza:'acreedora', nivel:3, padreId:'2.2' },
  { codigo:'2.2.03',  nombre:'Provision Desahucio',                             tipo:'pasivo',     naturaleza:'acreedora', nivel:3, padreId:'2.2' },
  { codigo:'2.2.04',  nombre:'Hipotecas por Pagar',                             tipo:'pasivo',     naturaleza:'acreedora', nivel:3, padreId:'2.2' },
  // PATRIMONIO
  { codigo:'3',       nombre:'PATRIMONIO',                                      tipo:'patrimonio', naturaleza:'acreedora', nivel:1, padreId:null },
  { codigo:'3.1',     nombre:'Capital Social',                                  tipo:'patrimonio', naturaleza:'acreedora', nivel:2, padreId:'3' },
  { codigo:'3.1.01',  nombre:'Capital Suscrito y Pagado',                       tipo:'patrimonio', naturaleza:'acreedora', nivel:3, padreId:'3.1' },
  { codigo:'3.2',     nombre:'Reservas',                                        tipo:'patrimonio', naturaleza:'acreedora', nivel:2, padreId:'3' },
  { codigo:'3.2.01',  nombre:'Reserva Legal (5% Utilidad)',                     tipo:'patrimonio', naturaleza:'acreedora', nivel:3, padreId:'3.2' },
  { codigo:'3.2.02',  nombre:'Reserva Facultativa',                             tipo:'patrimonio', naturaleza:'acreedora', nivel:3, padreId:'3.2' },
  { codigo:'3.3',     nombre:'Resultados',                                      tipo:'patrimonio', naturaleza:'acreedora', nivel:2, padreId:'3' },
  { codigo:'3.3.01',  nombre:'Utilidades Retenidas Ejercicios Anteriores',      tipo:'patrimonio', naturaleza:'acreedora', nivel:3, padreId:'3.3' },
  { codigo:'3.3.02',  nombre:'Perdidas Acumuladas Ejercicios Anteriores (-)',   tipo:'patrimonio', naturaleza:'deudora',   nivel:3, padreId:'3.3' },
  { codigo:'3.3.03',  nombre:'Utilidad / Perdida del Ejercicio en Curso',       tipo:'patrimonio', naturaleza:'acreedora', nivel:3, padreId:'3.3' },
  // INGRESOS
  { codigo:'4',       nombre:'INGRESOS',                                        tipo:'ingreso',    naturaleza:'acreedora', nivel:1, padreId:null },
  { codigo:'4.1',     nombre:'INGRESOS OPERACIONALES',                          tipo:'ingreso',    naturaleza:'acreedora', nivel:2, padreId:'4' },
  { codigo:'4.1.01',  nombre:'Ventas de Bienes Tarifa 15% IVA',                 tipo:'ingreso',    naturaleza:'acreedora', nivel:3, padreId:'4.1' },
  { codigo:'4.1.02',  nombre:'Ventas de Bienes Tarifa 0% IVA',                  tipo:'ingreso',    naturaleza:'acreedora', nivel:3, padreId:'4.1' },
  { codigo:'4.1.03',  nombre:'Ventas de Servicios Tarifa 15% IVA',              tipo:'ingreso',    naturaleza:'acreedora', nivel:3, padreId:'4.1' },
  { codigo:'4.1.04',  nombre:'Ventas de Servicios Tarifa 0% IVA',               tipo:'ingreso',    naturaleza:'acreedora', nivel:3, padreId:'4.1' },
  { codigo:'4.1.05',  nombre:'Devoluciones y Descuentos en Ventas (-)',          tipo:'ingreso',    naturaleza:'deudora',   nivel:3, padreId:'4.1' },
  { codigo:'4.2',     nombre:'INGRESOS NO OPERACIONALES',                       tipo:'ingreso',    naturaleza:'acreedora', nivel:2, padreId:'4' },
  { codigo:'4.2.01',  nombre:'Intereses Ganados',                               tipo:'ingreso',    naturaleza:'acreedora', nivel:3, padreId:'4.2' },
  { codigo:'4.2.02',  nombre:'Utilidad en Venta de Activos',                    tipo:'ingreso',    naturaleza:'acreedora', nivel:3, padreId:'4.2' },
  { codigo:'4.2.03',  nombre:'Otros Ingresos No Operacionales',                 tipo:'ingreso',    naturaleza:'acreedora', nivel:3, padreId:'4.2' },
  // COSTOS
  { codigo:'5',       nombre:'COSTOS',                                          tipo:'costo',      naturaleza:'deudora',   nivel:1, padreId:null },
  { codigo:'5.1',     nombre:'COSTO DE VENTAS',                                 tipo:'costo',      naturaleza:'deudora',   nivel:2, padreId:'5' },
  { codigo:'5.1.01',  nombre:'Costo de Mercaderia Vendida',                     tipo:'costo',      naturaleza:'deudora',   nivel:3, padreId:'5.1' },
  { codigo:'5.1.02',  nombre:'Mano de Obra Directa',                            tipo:'costo',      naturaleza:'deudora',   nivel:3, padreId:'5.1' },
  { codigo:'5.1.03',  nombre:'Costos Indirectos de Fabricacion',                tipo:'costo',      naturaleza:'deudora',   nivel:3, padreId:'5.1' },
  // GASTOS
  { codigo:'6',       nombre:'GASTOS',                                          tipo:'gasto',      naturaleza:'deudora',   nivel:1, padreId:null },
  { codigo:'6.1',     nombre:'GASTOS DE ADMINISTRACION',                        tipo:'gasto',      naturaleza:'deudora',   nivel:2, padreId:'6' },
  { codigo:'6.1.01',  nombre:'Sueldos Personal Administrativo',                 tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.1' },
  { codigo:'6.1.02',  nombre:'Aporte Patronal IESS Administrativo',             tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.1' },
  { codigo:'6.1.03',  nombre:'Decimo Tercer Sueldo Administrativo',             tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.1' },
  { codigo:'6.1.04',  nombre:'Decimo Cuarto Sueldo Administrativo',             tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.1' },
  { codigo:'6.1.05',  nombre:'Vacaciones Administrativo',                       tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.1' },
  { codigo:'6.1.06',  nombre:'Honorarios Profesionales y Consultoria',          tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.1' },
  { codigo:'6.1.07',  nombre:'Depreciacion Activos Fijos Administrativos',      tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.1' },
  { codigo:'6.1.08',  nombre:'Amortizacion Activos Intangibles',                tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.1' },
  { codigo:'6.1.09',  nombre:'Arrendamiento de Oficinas y Locales',             tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.1' },
  { codigo:'6.1.10',  nombre:'Servicios Basicos (Luz, Agua, Telefono)',         tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.1' },
  { codigo:'6.1.11',  nombre:'Internet y Telecomunicaciones',                   tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.1' },
  { codigo:'6.1.12',  nombre:'Suministros y Utiles de Oficina',                 tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.1' },
  { codigo:'6.1.13',  nombre:'Seguros y Primas',                                tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.1' },
  { codigo:'6.1.14',  nombre:'Mantenimiento y Reparaciones',                    tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.1' },
  { codigo:'6.1.15',  nombre:'Gastos de Gestion y Representacion',              tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.1' },
  { codigo:'6.1.16',  nombre:'Gastos de Viaje y Transporte',                    tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.1' },
  { codigo:'6.1.17',  nombre:'Provision Cuentas Incobrables',                   tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.1' },
  { codigo:'6.1.18',  nombre:'Impuestos, Tasas y Contribuciones',               tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.1' },
  { codigo:'6.1.19',  nombre:'Multas y Sanciones (No Deducibles)',              tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.1' },
  { codigo:'6.1.20',  nombre:'Otros Gastos Administrativos',                    tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.1' },
  { codigo:'6.2',     nombre:'GASTOS DE VENTAS',                                tipo:'gasto',      naturaleza:'deudora',   nivel:2, padreId:'6' },
  { codigo:'6.2.01',  nombre:'Sueldos Personal de Ventas',                      tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.2' },
  { codigo:'6.2.02',  nombre:'Comisiones por Ventas',                           tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.2' },
  { codigo:'6.2.03',  nombre:'Publicidad y Marketing',                          tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.2' },
  { codigo:'6.2.04',  nombre:'Transporte y Flete en Ventas',                    tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.2' },
  { codigo:'6.2.05',  nombre:'Otros Gastos de Ventas',                          tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.2' },
  { codigo:'6.3',     nombre:'GASTOS FINANCIEROS',                              tipo:'gasto',      naturaleza:'deudora',   nivel:2, padreId:'6' },
  { codigo:'6.3.01',  nombre:'Intereses Bancarios',                             tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.3' },
  { codigo:'6.3.02',  nombre:'Comisiones Bancarias',                            tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.3' },
  { codigo:'6.3.03',  nombre:'Gastos Bancarios y Chequeras',                    tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.3' },
  { codigo:'6.3.04',  nombre:'Perdida en Venta de Activos',                     tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.3' },
  { codigo:'6.4',     nombre:'PARTICIPACION E IMPUESTOS',                       tipo:'gasto',      naturaleza:'deudora',   nivel:2, padreId:'6' },
  { codigo:'6.4.01',  nombre:'Participacion Trabajadores 15%',                  tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.4' },
  { codigo:'6.4.02',  nombre:'Impuesto a la Renta del Ejercicio',               tipo:'gasto',      naturaleza:'deudora',   nivel:3, padreId:'6.4' },
]

/**
 * Devuelve solo las cuentas base que faltan. Nunca reemplaza cuentas existentes:
 * el código contable ya existente puede tener nombre, naturaleza o jerarquía
 * personalizados por el contador y debe conservarse.
 */
export function construirCuentasFaltantes(
  empresaId: string | number,
  existentes: CuentaContableEntity[]
): CuentaContableEntity[] {
  const eid = String(empresaId || '').trim()
  if (!eid) return []
  const codigosExistentes = new Set(
    existentes.filter(cuenta => String(cuenta.empresaId) === eid).map(cuenta => cuenta.codigo)
  )
  const idsExistentes = new Set(existentes.map(cuenta => String(cuenta.id || '')))
  return PLAN_BASE
    .filter(cuenta => !codigosExistentes.has(cuenta.codigo) && !idsExistentes.has(`${eid}-${cuenta.codigo}`))
    .map(cuenta => ({ id: `${eid}-${cuenta.codigo}`, empresaId: eid, ...cuenta }))
}

export async function asegurarPlanCuentas(empresaId: string | number): Promise<{ creadoNuevo: boolean; totalCuentas: number }> {
  const eid = String(empresaId || '').trim()
  if (!eid) return { creadoNuevo: false, totalCuentas: 0 }
  try {
    if (useElectronSqlite()) {
      // Desktop V1: SQLite es la fuente principal para el plan contable.
      // El reemplazo por empresa es una única transacción y conserva cuentas
      // personalizadas; no toca las cuentas de ninguna otra empresa.
      const existentes = await sqliteRecords.list<CuentaContableEntity>('cuentasContables', eid)
      const faltantes = construirCuentasFaltantes(eid, existentes)
      if (faltantes.length > 0) {
        await sqliteRecords.replaceStore('cuentasContables', [...existentes, ...faltantes], eid)
      }
      const totalCuentas = existentes.length + faltantes.length
      if (faltantes.length > 0) {
        console.log(`[PlanCuentas/SQLite] Se agregaron ${faltantes.length} cuentas faltantes para empresa ${eid}; total: ${totalCuentas}`)
      }
      return { creadoNuevo: faltantes.length > 0, totalCuentas }
    }

    return await db.transaction('rw', db.cuentasContables, async () => {
      const existentes = await db.cuentasContables.where('empresaId').equals(eid).toArray()
      const faltantes = construirCuentasFaltantes(eid, existentes)
      if (faltantes.length > 0) await db.cuentasContables.bulkAdd(faltantes)
      const totalCuentas = await db.cuentasContables.where('empresaId').equals(eid).count()
      if (faltantes.length > 0) {
        console.log(`[PlanCuentas] Se agregaron ${faltantes.length} cuentas faltantes para empresa ${eid}; total: ${totalCuentas}`)
      }
      return { creadoNuevo: faltantes.length > 0, totalCuentas }
    })
  } catch (err) {
    console.error('[PlanCuentas] Error:', err)
    return { creadoNuevo: false, totalCuentas: 0 }
  }
}

export async function obtenerPlanCuentas(empresaId: string | number): Promise<CuentaContableEntity[]> {
  await asegurarPlanCuentas(empresaId)
  const eid = String(empresaId)
  if (useElectronSqlite()) {
    return (await sqliteRecords.list<CuentaContableEntity>('cuentasContables', eid)).sort((a, b) => a.codigo.localeCompare(b.codigo))
  }
  return db.cuentasContables.where('empresaId').equals(eid).sortBy('codigo')
}

export async function buscarCuenta(empresaId: string, query: string): Promise<CuentaContableEntity | undefined> {
  const lower = query.toLowerCase()
  const cuentas = await obtenerPlanCuentas(empresaId)
  return cuentas.find(c => c.codigo === query || c.nombre.toLowerCase().includes(lower))
}
