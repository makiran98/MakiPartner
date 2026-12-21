import { describe, it, expect } from 'vitest';
import { EmpresaSchema } from './empresaSchema';

describe('EmpresaSchema Validation', () => {
  const validData = {
    nombre: 'Empresa Test',
    ruc: '1234567890001',
    tipo: 'Contribuyente Especial',
    sector: 'Tecnología',
    categoriaNegocio: 'Servicios',
    responsable: 'Juan Pérez',
    email: 'test@empresa.com',
    telefono: '0991234567',
    ciudad: 'Quito',
    fechaInicio: '2023-01-01',
    estado: 'Activa',
    salud: 100,
    pendientes: 0,
    completados: 10,
    ultimaActividad: '2026-07-22',
    regimen: 'General',
    obligadoContabilidad: true,
  };

  it('debe aceptar datos válidos', () => {
    const result = EmpresaSchema.safeParse(validData);
    expect(result.success).toBe(true);
  });

  it('debe rechazar si el nombre es muy corto', () => {
    const invalidData = { ...validData, nombre: 'A' };
    const result = EmpresaSchema.safeParse(invalidData);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toBe('El nombre debe tener al menos 2 caracteres');
    }
  });

  it('debe rechazar un email inválido', () => {
    const invalidData = { ...validData, email: 'correo-falso' };
    const result = EmpresaSchema.safeParse(invalidData);
    expect(result.success).toBe(false);
  });

  it('debe permitir un email vacío', () => {
    const emptyEmailData = { ...validData, email: '' };
    const result = EmpresaSchema.safeParse(emptyEmailData);
    expect(result.success).toBe(true);
  });

  it('debe conservar atributos fiscales especiales sin confirmar en registros antiguos', () => {
    const result = EmpresaSchema.safeParse(validData);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.esContribuyenteEspecial).toBeUndefined();
      expect(result.data.esAgenteRetencion).toBeUndefined();
    }
  });

  it('debe aceptar calidades fiscales confirmadas de forma independiente', () => {
    const result = EmpresaSchema.safeParse({
      ...validData,
      esContribuyenteEspecial: true,
      esAgenteRetencion: false,
      esSectorPublico: null,
      domicilioGalapagos: true
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.esContribuyenteEspecial).toBe(true);
      expect(result.data.esAgenteRetencion).toBe(false);
      expect(result.data.esSectorPublico).toBeNull();
      expect(result.data.domicilioGalapagos).toBe(true);
    }
  });

  it('debe rechazar fechas inválidas', () => {
    const invalidData = { ...validData, fechaInicio: 'no-es-fecha' };
    const result = EmpresaSchema.safeParse(invalidData);
    expect(result.success).toBe(false);
  });

  it('debe rechazar si el RUC tiene menos de 10 caracteres', () => {
    const invalidData = { ...validData, ruc: '123' };
    const result = EmpresaSchema.safeParse(invalidData);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toBe('El identificador fiscal debe tener al menos 10 caracteres');
    }
  });
});
