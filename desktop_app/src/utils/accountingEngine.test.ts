import { describe, expect, it } from 'vitest';
import type { CuentaContableEntity } from '../db/database';
import type { XMLFacturaData } from './xmlParser';
import { clasificarDireccionFactura, construirLineasFactura, normalizarFechaFactura, resolverCuentaFactura } from './accountingEngine';
import { validarAsientoContable } from '../services/accountingValidation';

const cuentas: CuentaContableEntity[] = [
  { id: 'e-1.1.05', empresaId: 'e', codigo: '1.1.05', nombre: 'Cuentas y Documentos por Cobrar Clientes', tipo: 'activo', naturaleza: 'deudora', nivel: 3, padreId: '1.1' },
  { id: 'e-1.1.07', empresaId: 'e', codigo: '1.1.07', nombre: 'Credito Tributario IVA en Compras', tipo: 'activo', naturaleza: 'deudora', nivel: 3, padreId: '1.1' },
  { id: 'e-2.1.01', empresaId: 'e', codigo: '2.1.01', nombre: 'Cuentas y Documentos por Pagar Proveedores', tipo: 'pasivo', naturaleza: 'acreedora', nivel: 3, padreId: '2.1' },
  { id: 'e-2.1.09', empresaId: 'e', codigo: '2.1.09', nombre: 'Debito Fiscal IVA en Ventas', tipo: 'pasivo', naturaleza: 'acreedora', nivel: 3, padreId: '2.1' },
  { id: 'e-4.1.01', empresaId: 'e', codigo: '4.1.01', nombre: 'Ventas de Bienes Tarifa 15% IVA', tipo: 'ingreso', naturaleza: 'acreedora', nivel: 3, padreId: '4.1' },
  { id: 'e-4.1.02', empresaId: 'e', codigo: '4.1.02', nombre: 'Ventas de Bienes Tarifa 0% IVA', tipo: 'ingreso', naturaleza: 'acreedora', nivel: 3, padreId: '4.1' },
  { id: 'e-6.1.20', empresaId: 'e', codigo: '6.1.20', nombre: 'Otros Gastos Administrativos', tipo: 'gasto', naturaleza: 'deudora', nivel: 3, padreId: '6.1' },
];

const factura = (override: Partial<XMLFacturaData> = {}): XMLFacturaData => ({
  origen: 'sri_ecuador',
  emisorNombre: 'Empresa',
  emisorRuc: '1790000000001',
  receptorNombre: 'Cliente',
  receptorRuc: '1790000000002',
  numeroDoc: '001-001-000000001',
  fechaEmision: '07/12/2026',
  subtotal: 100,
  totalImpuestos: 15,
  subtotal0: 0,
  subtotalGravado: 100,
  ivaTotal: 15,
  porcentajeIva: 15,
  porcentajesIva: [15],
  total: 115,
  moneda: 'USD',
  items: [],
  ...override,
});

describe('plan de cuentas y generación segura de facturas', () => {
  it('resuelve cuentas por código y semántica, no solo por número', () => {
    const correcta = resolverCuentaFactura(cuentas, '1.1.05', 'activo', 'deudora', ['cobrar']);
    const incorrecta = resolverCuentaFactura(
      [{ ...cuentas[1], codigo: '1.1.05' }],
      '1.1.05',
      'activo',
      'deudora',
      ['cobrar'],
    );
    expect(correcta?.id).toBe('e-1.1.05');
    expect(incorrecta).toBeUndefined();
  });

  it('construye una venta al 15% con cuentas del plan NEC/NIIF', () => {
    const resultado = construirLineasFactura(factura(), cuentas, true);
    expect(resultado.ok).toBe(true);
    expect(resultado.fecha).toBe('2026-12-07');
    expect(resultado.lineas.map(linea => linea.cuentaCodigo)).toEqual(['1.1.05', '4.1.01', '2.1.09']);

    const validacion = validarAsientoContable({
      empresaId: 'e',
      fecha: resultado.fecha,
      total: resultado.total,
      lineas: resultado.lineas,
    });
    expect(validacion.valido).toBe(true);
  });

  it('separa la base gravada y la base cero en una venta de tarifa mixta', () => {
    const resultado = construirLineasFactura(factura({
      subtotal: 100,
      subtotal0: 40,
      subtotalGravado: 60,
      ivaTotal: 9,
      totalImpuestos: 9,
      total: 109,
    }), cuentas, true);

    expect(resultado.ok).toBe(true);
    expect(resultado.lineas.find(linea => linea.cuentaCodigo === '4.1.02')?.haber).toBe(40);
    expect(resultado.lineas.find(linea => linea.cuentaCodigo === '4.1.01')?.haber).toBe(60);
    expect(resultado.lineas.find(linea => linea.cuentaCodigo === '2.1.09')?.haber).toBe(9);
  });

  it('construye una compra contra proveedores y crédito tributario IVA', () => {
    const resultado = construirLineasFactura(factura(), cuentas, false);
    expect(resultado.ok).toBe(true);
    expect(resultado.lineas.map(linea => linea.cuentaCodigo)).toEqual(['6.1.20', '1.1.07', '2.1.01']);
    expect(resultado.lineas.reduce((sum, linea) => sum + linea.debe, 0)).toBe(115);
    expect(resultado.lineas.reduce((sum, linea) => sum + linea.haber, 0)).toBe(115);
  });

  it('rechaza un plan antiguo cuyo código 1.1.05 significa crédito tributario', () => {
    const planAntiguo = cuentas.map(cuenta =>
      cuenta.codigo === '1.1.05'
        ? { ...cuenta, nombre: 'Crédito Tributario IVA' }
        : cuenta,
    );
    const resultado = construirLineasFactura(factura(), planAntiguo, true);
    expect(resultado.ok).toBe(false);
    expect(resultado.error).toContain('1.1.05');
  });

  it('rechaza tarifas gravadas mixtas o distintas de 15% para revisión manual', () => {
    const resultado = construirLineasFactura(factura({
      subtotal0: 30,
      subtotalGravado: 70,
      total: 110.5,
      ivaTotal: 10.5,
      totalImpuestos: 10.5,
      porcentajeIva: undefined,
      porcentajesIva: [12, 15],
    }), cuentas, true);
    expect(resultado.ok).toBe(false);
    expect(resultado.error).toContain('varias tarifas');
  });

  it('rechaza comprobantes de otras monedas o países en vez de registrarlos como USD', () => {
    const resultado = construirLineasFactura(factura({ origen: 'cfdi_mexico', moneda: 'MXN' }), cuentas, true);
    expect(resultado.ok).toBe(false);
    expect(resultado.error).toContain('SRI de Ecuador en USD');
  });

  it('rechaza diferencias entre subtotal, IVA e importe total', () => {
    const resultado = construirLineasFactura(factura({ total: 116 }), cuentas, true);
    expect(resultado.ok).toBe(false);
    expect(resultado.error).toContain('no coincide');
  });

  it('normaliza fechas de factura y rechaza fechas imposibles', () => {
    expect(normalizarFechaFactura('07/12/2026')).toBe('2026-12-07');
    expect(normalizarFechaFactura('2026-12-07')).toBe('2026-12-07');
    expect(normalizarFechaFactura('31/02/2026')).toBeNull();
  });
});

describe('clasificarDireccionFactura', () => {
  it('clasifica venta y compra solo cuando el RUC de empresa coincide con una parte', () => {
    expect(clasificarDireccionFactura(
      { emisorRuc: '1790012345001', receptorRuc: '0991234567001' },
      '179-0012345001',
    )).toBe('venta');
    expect(clasificarDireccionFactura(
      { emisorRuc: '0991234567001', receptorRuc: '1790012345001' },
      '1790012345001',
    )).toBe('compra');
  });

  it('rechaza RUC ajeno, vacío o coincidente en ambas partes', () => {
    expect(clasificarDireccionFactura(
      { emisorRuc: '0991234567001', receptorRuc: '1799999999001' },
      '1790012345001',
    )).toBeNull();
    expect(clasificarDireccionFactura(
      { emisorRuc: '', receptorRuc: '1790012345001' },
      '1790012345001',
    )).toBeNull();
    expect(clasificarDireccionFactura(
      { emisorRuc: '1790012345001', receptorRuc: '1790012345001' },
      '1790012345001',
    )).toBeNull();
  });
});
