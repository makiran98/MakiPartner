import { db, type CuentaContableEntity, type AsientoContableEntity } from '../db/database'
import type { XMLFacturaData } from './xmlParser'
import { validarAsientoContable } from '../services/accountingValidation'

// ─── PLAN DE CUENTAS NIIF UNIVERSAL (Simplificado) ──────────────────────────
const PLAN_CUENTAS_BASE = [
  { codigo: '1', nombre: 'ACTIVOS', tipo: 'activo', naturaleza: 'deudora', nivel: 1, padreId: null },
  { codigo: '1.1', nombre: 'Activos Corrientes', tipo: 'activo', naturaleza: 'deudora', nivel: 2, padreId: '1' },
  { codigo: '1.1.01', nombre: 'Caja General', tipo: 'activo', naturaleza: 'deudora', nivel: 3, padreId: '1.1' },
  { codigo: '1.1.02', nombre: 'Bancos', tipo: 'activo', naturaleza: 'deudora', nivel: 3, padreId: '1.1' },
  { codigo: '1.1.03', nombre: 'Cuentas por Cobrar Clientes', tipo: 'activo', naturaleza: 'deudora', nivel: 3, padreId: '1.1' },
  { codigo: '1.1.04', nombre: 'Anticipo Retenciones', tipo: 'activo', naturaleza: 'deudora', nivel: 3, padreId: '1.1' },
  { codigo: '1.1.05', nombre: 'Crédito Tributario IVA', tipo: 'activo', naturaleza: 'deudora', nivel: 3, padreId: '1.1' },
  
  { codigo: '2', nombre: 'PASIVOS', tipo: 'pasivo', naturaleza: 'acreedora', nivel: 1, padreId: null },
  { codigo: '2.1', nombre: 'Pasivos Corrientes', tipo: 'pasivo', naturaleza: 'acreedora', nivel: 2, padreId: '2' },
  { codigo: '2.1.01', nombre: 'Cuentas por Pagar Proveedores', tipo: 'pasivo', naturaleza: 'acreedora', nivel: 3, padreId: '2.1' },
  { codigo: '2.1.02', nombre: 'IVA por Pagar (Generado)', tipo: 'pasivo', naturaleza: 'acreedora', nivel: 3, padreId: '2.1' },
  { codigo: '2.1.03', nombre: 'Retenciones por Pagar', tipo: 'pasivo', naturaleza: 'acreedora', nivel: 3, padreId: '2.1' },
  
  { codigo: '3', nombre: 'PATRIMONIO', tipo: 'patrimonio', naturaleza: 'acreedora', nivel: 1, padreId: null },
  { codigo: '3.1', nombre: 'Capital Social', tipo: 'patrimonio', naturaleza: 'acreedora', nivel: 2, padreId: '3' },
  { codigo: '3.2', nombre: 'Resultados Acumulados', tipo: 'patrimonio', naturaleza: 'acreedora', nivel: 2, padreId: '3' },
  
  { codigo: '4', nombre: 'INGRESOS', tipo: 'ingreso', naturaleza: 'acreedora', nivel: 1, padreId: null },
  { codigo: '4.1', nombre: 'Ingresos Operacionales', tipo: 'ingreso', naturaleza: 'acreedora', nivel: 2, padreId: '4' },
  { codigo: '4.1.01', nombre: 'Ventas de Bienes y Servicios', tipo: 'ingreso', naturaleza: 'acreedora', nivel: 3, padreId: '4.1' },
  
  { codigo: '5', nombre: 'COSTOS', tipo: 'costo', naturaleza: 'deudora', nivel: 1, padreId: null },
  { codigo: '5.1', nombre: 'Costo de Ventas', tipo: 'costo', naturaleza: 'deudora', nivel: 2, padreId: '5' },
  { codigo: '5.1.01', nombre: 'Costo de Mercadería', tipo: 'costo', naturaleza: 'deudora', nivel: 3, padreId: '5.1' },
  
  { codigo: '6', nombre: 'GASTOS', tipo: 'gasto', naturaleza: 'deudora', nivel: 1, padreId: null },
  { codigo: '6.1', nombre: 'Gastos Operativos', tipo: 'gasto', naturaleza: 'deudora', nivel: 2, padreId: '6' },
  { codigo: '6.1.01', nombre: 'Sueldos y Salarios', tipo: 'gasto', naturaleza: 'deudora', nivel: 3, padreId: '6.1' },
  { codigo: '6.1.02', nombre: 'Servicios Básicos', tipo: 'gasto', naturaleza: 'deudora', nivel: 3, padreId: '6.1' },
  { codigo: '6.1.03', nombre: 'Gastos de Administración', tipo: 'gasto', naturaleza: 'deudora', nivel: 3, padreId: '6.1' }
] as const;

export async function inyectarPlanCuentasBasico(empresaId: string) {
  const existentes = await db.cuentasContables.where({ empresaId }).count()
  if (existentes > 0) return // Ya existe un plan de cuentas para esta empresa

  const cuentas: CuentaContableEntity[] = PLAN_CUENTAS_BASE.map(c => ({
    id: `${empresaId}_${c.codigo}`,
    empresaId,
    codigo: c.codigo,
    nombre: c.nombre,
    tipo: c.tipo as 'activo' | 'pasivo' | 'patrimonio' | 'ingreso' | 'costo' | 'gasto',
    naturaleza: c.naturaleza as 'deudora' | 'acreedora',
    nivel: c.nivel,
    padreId: c.padreId ? `${empresaId}_${c.padreId}` : null
  }))

  await db.cuentasContables.bulkAdd(cuentas)
}

// ─── MOTOR DE ASIENTOS CONTABLES (Partida Doble) ──────────────────────────────
export async function generarAsientoDesdeFacturaXML(
  empresaId: string, 
  empresaRuc: string, 
  factura: XMLFacturaData
): Promise<boolean> {
  // 1. Determinar si es VENTA (Emitida por la empresa) o COMPRA (Recibida por la empresa)
  const esVenta = factura.emisorRuc === empresaRuc
  
  await inyectarPlanCuentasBasico(empresaId)
  
  const idAsiento = `asiento_${Date.now()}_${Math.random().toString(36).substring(7)}`
  const lineas = []
  let totalSuma = 0

  if (esVenta) {
    // ─── ASIENTO DE VENTA ───
    // Debe: Cuentas por Cobrar (Total)
    lineas.push({
      cuentaId: `${empresaId}_1.1.03`, cuentaCodigo: '1.1.03', cuentaNombre: 'Cuentas por Cobrar Clientes',
      debe: factura.total, haber: 0
    })
    
    // Haber: Ventas (Subtotal)
    lineas.push({
      cuentaId: `${empresaId}_4.1.01`, cuentaCodigo: '4.1.01', cuentaNombre: 'Ventas de Bienes y Servicios',
      debe: 0, haber: factura.subtotal
    })
    
    // Haber: IVA Generado (Impuestos)
    if (factura.totalImpuestos > 0) {
      lineas.push({
        cuentaId: `${empresaId}_2.1.02`, cuentaCodigo: '2.1.02', cuentaNombre: 'IVA por Pagar (Generado)',
        debe: 0, haber: factura.totalImpuestos
      })
    }
    totalSuma = factura.total
  } else {
    // ─── ASIENTO DE COMPRA ───
    // Debe: Gastos de Administración (Subtotal) -> Por defecto, idealmente el contador luego recategoriza a Inventario/Costo
    lineas.push({
      cuentaId: `${empresaId}_6.1.03`, cuentaCodigo: '6.1.03', cuentaNombre: 'Gastos de Administración',
      debe: factura.subtotal, haber: 0
    })
    
    // Debe: Crédito Tributario IVA (Impuestos)
    if (factura.totalImpuestos > 0) {
      lineas.push({
        cuentaId: `${empresaId}_1.1.05`, cuentaCodigo: '1.1.05', cuentaNombre: 'Crédito Tributario IVA',
        debe: factura.totalImpuestos, haber: 0
      })
    }
    
    // Haber: Cuentas por Pagar Proveedores (Total)
    lineas.push({
      cuentaId: `${empresaId}_2.1.01`, cuentaCodigo: '2.1.01', cuentaNombre: 'Cuentas por Pagar Proveedores',
      debe: 0, haber: factura.total
    })
    totalSuma = factura.total
  }

  const asiento: AsientoContableEntity = {
    id: idAsiento,
    empresaId,
    fecha: factura.fechaEmision,
    descripcion: `Registro Factura ${esVenta ? 'Venta' : 'Compra'} No. ${factura.numeroDoc} - ${esVenta ? factura.receptorNombre : factura.emisorNombre}`,
    documentoRef: factura.numeroDoc,
    lineas,
    total: totalSuma,
    estado: 'asentado' // Automáticamente asentado por el Mega Backend
  }

  const validacion = validarAsientoContable(asiento);
  if (!validacion.valido) {
    console.error('[AccountingEngine] Factura no contabilizada: asiento descuadrado.', validacion.errores);
    return false;
  }

  try {
    await db.asientosContables.add(asiento);
    return true;
  } catch (error) {
    console.error('[AccountingEngine] No se pudo guardar el asiento de la factura:', error);
    return false;
  }
}
