import { describe, expect, it } from 'vitest';
import { obtenerFeriadosNacionalesEcuador } from '../../../shared/feriadosEcuador';
import {
  generarEventosEmpresa,
  obtenerNovenoDigito,
  obtenerFechaBaseRuc,
  ajustarFechaVencimientoSRI,
  RESPONSABILIDADES_PENDIENTES
} from '../../../shared/calendarioFiscalRules';

const empresa = {
  id: 'empresa-1',
  nombre: 'Empresa de prueba',
  ruc: '1790012350001'
};

describe('calendario fiscal Ecuador - reglas conservadoras', () => {
  it('extrae el noveno dígito solo de un RUC de 13 dígitos', () => {
    expect(obtenerNovenoDigito(empresa.ruc)).toBe('5');
    expect(obtenerNovenoDigito('179-001235-0001')).toBe('5');
    expect(obtenerNovenoDigito('12345678')).toBeNull();
  });

  it('calcula fechas base según noveno dígito sin desbordar febrero', () => {
    expect(obtenerFechaBaseRuc(2028, 2, '1790012345001')).toBe('2028-02-16');
    expect(obtenerFechaBaseRuc(2027, 2, '1790012300001')).toBe('2027-02-28');
  });

  it('traslada vencimientos que caen en fin de semana al siguiente día hábil', () => {
    expect(ajustarFechaVencimientoSRI('2026-03-18', ['2026-03-18'])).toBe('2026-03-19');
    expect(ajustarFechaVencimientoSRI('2026-03-20', ['2026-03-20'])).toBe('2026-03-23');
  });

  it('si el traslado cruza de mes, usa el último día hábil del mes de vencimiento', () => {
    // El 28 de febrero de 2027 es domingo; el traslado no debe caer en marzo.
    expect(ajustarFechaVencimientoSRI('2027-02-28')).toBe('2027-02-26');
  });

  it('traslada una fecha de vencimiento que coincide con un feriado nacional 2026', () => {
    const feriados = obtenerFeriadosNacionalesEcuador(2026);
    expect(ajustarFechaVencimientoSRI('2026-05-25', feriados)).toBe('2026-05-26');
  });

  it('usa los feriados nacionales y la calidad especial también en el motor compartido', () => {
    const eventos = generarEventosEmpresa({
      ...empresa,
      esContribuyenteEspecial: true,
      responsabilidades: {
        ...RESPONSABILIDADES_PENDIENTES,
        iva: { estado: 'aplica', periodicidad: 'mensual' }
      }
    }, 2026, obtenerFeriadosNacionalesEcuador(2026));
    expect(eventos[3].fechaBase).toBe('2026-05-11');
  });

  it('genera renta anual para persona natural con vencimiento en marzo del año siguiente', () => {
    const eventos = generarEventosEmpresa({
      ...empresa,
      categoriaNegocio: 'Persona Natural Obligada',
      tipoEmpresa: 'Persona Natural',
      regimen: 'Régimen General',
      responsabilidades: { ...RESPONSABILIDADES_PENDIENTES, impuestoRenta: 'aplica' }
    }, 2025);
    expect(eventos).toHaveLength(1);
    expect(eventos[0].obligacion).toBe('impuestoRenta');
    expect(eventos[0].periodo).toBe('2025');
    expect(eventos[0].fechaBase).toBe('2026-03-18');
  });

  it('genera renta de sociedades en abril y traslada fines de semana', () => {
    const eventos = generarEventosEmpresa({
      ...empresa,
      categoriaNegocio: 'Sociedad',
      tipoEmpresa: 'S.A.',
      regimen: 'Régimen General',
      responsabilidades: { ...RESPONSABILIDADES_PENDIENTES, impuestoRenta: 'aplica' }
    }, 2025);
    expect(eventos[0].fechaBase).toBe('2026-04-20');
  });

  it('aplica el día 11 a renta de contribuyentes especiales y traslada si es descanso', () => {
    const eventos = generarEventosEmpresa({
      ...empresa,
      categoriaNegocio: 'Contribuyente Especial',
      tipoEmpresa: 'S.A.',
      esContribuyenteEspecial: true,
      regimen: 'Régimen General',
      responsabilidades: { ...RESPONSABILIDADES_PENDIENTES, impuestoRenta: 'aplica' }
    }, 2025);
    expect(eventos[0].fechaBase).toBe('2026-04-13');
  });

  it('usa mayo para RIMPE persona natural y respeta el noveno dígito cero', () => {
    const eventos = generarEventosEmpresa({
      ...empresa,
      ruc: '1790012300001',
      categoriaNegocio: 'Persona Natural No Obligada',
      tipoEmpresa: 'Persona Natural',
      regimen: 'RIMPE Negocio Popular',
      responsabilidades: { ...RESPONSABILIDADES_PENDIENTES, impuestoRenta: 'aplica' }
    }, 2025);
    expect(eventos[0].fechaBase).toBe('2026-05-28');
  });

  it('genera ICE mensual solo cuando está confirmado y aplica día 11 a contribuyente especial', () => {
    const eventos = generarEventosEmpresa({
      ...empresa,
      esContribuyenteEspecial: true,
      responsabilidades: { ...RESPONSABILIDADES_PENDIENTES, ice: 'aplica' }
    }, 2026);
    expect(eventos).toHaveLength(12);
    expect(eventos[0].obligacion).toBe('ice');
    expect(eventos[0].periodo).toBe('2026-01');
    expect(eventos[0].fechaBase).toBe('2026-02-11');
  });

  it('calcula día 28 para impuesto a la renta de RIMPE con RUC terminado en cero', () => {
    const eventos = generarEventosEmpresa({
      ...empresa,
      ruc: '1790012300001',
      categoriaNegocio: 'Persona Natural No Obligada',
      tipoEmpresa: 'Persona Natural',
      regimen: 'RIMPE Negocio Popular',
      responsabilidades: { ...RESPONSABILIDADES_PENDIENTES, impuestoRenta: 'aplica' }
    }, 2025);
    expect(eventos[0].fechaBase).toBe('2026-05-28');
  });

  it('traslada fechas usando feriados locales confirmados por empresa', () => {
    const eventos = generarEventosEmpresa({
      ...empresa,
      feriadosLocales: ['2026-02-18'],
      responsabilidades: { ...RESPONSABILIDADES_PENDIENTES, retenciones: 'aplica' }
    }, 2026);
    expect(eventos[0].fechaBase).toBe('2026-02-19');
  });

  it('no asigna obligaciones si las responsabilidades no están confirmadas', () => {
    expect(generarEventosEmpresa({ ...empresa, responsabilidades: RESPONSABILIDADES_PENDIENTES }, 2026)).toEqual([]);
  });

  it('genera doce periodos IVA mensual solo cuando está confirmado', () => {
    const eventos = generarEventosEmpresa({
      ...empresa,
      responsabilidades: {
        ...RESPONSABILIDADES_PENDIENTES,
        iva: { estado: 'aplica', periodicidad: 'mensual' }
      }
    }, 2026);
    expect(eventos).toHaveLength(12);
    expect(new Set(eventos.map(e => e.id)).size).toBe(12);
    expect(eventos.every(e => e.obligacion === 'iva')).toBe(true);
  });

  it('aplica el día 11 a IVA mensual cuando la calidad de contribuyente especial está confirmada', () => {
    const eventos = generarEventosEmpresa({
      ...empresa,
      esContribuyenteEspecial: true,
      responsabilidades: {
        ...RESPONSABILIDADES_PENDIENTES,
        iva: { estado: 'aplica', periodicidad: 'mensual' }
      }
    }, 2026);
    expect(eventos[0].fechaBase).toBe('2026-02-11');
    expect(eventos[0].novenoDigito).toBe('5');
  });

  it('mantiene el noveno dígito si la calidad especial no está confirmada', () => {
    const eventos = generarEventosEmpresa({
      ...empresa,
      esContribuyenteEspecial: null,
      responsabilidades: {
        ...RESPONSABILIDADES_PENDIENTES,
        iva: { estado: 'aplica', periodicidad: 'mensual' }
      }
    }, 2026);
    expect(eventos[0].fechaBase).toBe('2026-02-18');
  });

  it('aplica el día 11 también a retenciones para contribuyentes especiales', () => {
    const eventos = generarEventosEmpresa({
      ...empresa,
      esContribuyenteEspecial: true,
      responsabilidades: { ...RESPONSABILIDADES_PENDIENTES, retenciones: 'aplica' }
    }, 2026);
    expect(eventos[0].fechaBase).toBe('2026-02-11');
    expect(eventos.every(e => e.obligacion === 'retenciones')).toBe(true);
  });

  it('genera dos periodos IVA semestral y no los mezcla con mensual', () => {
    const eventos = generarEventosEmpresa({
      ...empresa,
      responsabilidades: {
        ...RESPONSABILIDADES_PENDIENTES,
        iva: { estado: 'aplica', periodicidad: 'semestral' }
      }
    }, 2026);
    expect(eventos.map(e => e.periodo)).toEqual(['2026-S1', '2026-S2']);
  });

  it('genera ATS mensual en el mes subsiguiente al período', () => {
    const eventos = generarEventosEmpresa({
      ...empresa,
      responsabilidades: {
        ...RESPONSABILIDADES_PENDIENTES,
        ats: 'aplica'
      }
    }, 2026);
    expect(eventos).toHaveLength(12);
    expect(eventos[0].periodo).toBe('2026-01');
    expect(eventos[0].fechaBase).toBe('2026-03-18');
    expect(eventos[11].periodo).toBe('2026-12');
    expect(eventos[11].fechaBase).toBe('2027-02-18');
  });

  it('no genera retenciones si constan como no aplicables', () => {
    const eventos = generarEventosEmpresa({
      ...empresa,
      responsabilidades: { ...RESPONSABILIDADES_PENDIENTES, retenciones: 'no_aplica' }
    }, 2026);
    expect(eventos.some(e => e.obligacion === 'retenciones')).toBe(false);
  });
});


describe('feriados nacionales Ecuador', () => {
  it('incluye feriados y traslados nacionales 2026, incluido el descanso extraordinario del 2 de enero', () => {
    const feriados = obtenerFeriadosNacionalesEcuador(2026);
    expect(feriados).toContain('2026-01-02');
    expect(feriados).toContain('2026-05-25');
    expect(feriados).toContain('2026-11-03');
    expect(feriados).not.toContain('2026-05-24');
  });

  it('no inventa feriados para ejercicios que no tienen fuente cargada', () => {
    expect(obtenerFeriadosNacionalesEcuador(2028)).toEqual([]);
  });
});
