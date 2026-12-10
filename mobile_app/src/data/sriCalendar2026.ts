/**
 * Adaptador móvil del motor compartido de obligaciones tributarias.
 * No inventa responsabilidades: solo genera eventos que estén confirmados
 * en la ficha de la empresa. Las fechas son base y requieren calendario
 * oficial SRI del ejercicio para incorporar feriados y excepciones.
 */
import {
  generarEventosEmpresa,
  type ResponsabilidadesTributarias
} from '../../../shared/calendarioFiscalRules';

export interface VencimientoGenerado {
  id: string;
  empresaId: string;
  empresaNombre: string;
  ruc: string;
  tipoObligacion: string;
  periodo: string;
  fechaLimite: string;
  novenoDigito: string;
  estado: 'pendiente';
  fuente: 'regla_base_sri';
}

export function generarVencimientosSRI(
  empresas: Array<{
    id: string;
    razonSocial: string;
    ruc: string;
    responsabilidadesTributarias?: ResponsabilidadesTributarias;
  }>,
  _mesActual?: number,
  ejercicio = new Date().getFullYear()
): VencimientoGenerado[] {
  return empresas.flatMap(empresa =>
    generarEventosEmpresa({
      id: empresa.id,
      nombre: empresa.razonSocial,
      ruc: empresa.ruc,
      responsabilidades: empresa.responsabilidadesTributarias
    }, ejercicio).map(evento => ({
      id: evento.id,
      empresaId: evento.empresaId,
      empresaNombre: evento.empresaNombre,
      ruc: evento.ruc,
      tipoObligacion: evento.obligacion,
      periodo: evento.periodo,
      fechaLimite: evento.fechaBase,
      novenoDigito: evento.novenoDigito,
      estado: 'pendiente' as const,
      fuente: evento.fuente
    }))
  );
}
