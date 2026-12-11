/**
 * Adaptador móvil del motor compartido de obligaciones tributarias.
 * No inventa responsabilidades: solo genera eventos que estén confirmados
 * en la ficha de la empresa. Aplica feriados nacionales publicados del
 * ejercicio; excepciones y feriados locales requieren configuración oficial adicional.
 */
import {
  generarEventosEmpresa,
  type ResponsabilidadesTributarias
} from '../../../shared/calendarioFiscalRules';
import { obtenerFeriadosNacionalesEcuador } from '../../../shared/feriadosEcuador';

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
    esContribuyenteEspecial?: boolean | null;
    esSectorPublico?: boolean | null;
    domicilioGalapagos?: boolean | null;
    tipoContribuyente?: string;
    categoriaNegocio?: string;
    tipo?: string;
    regimen?: string;
    feriadosLocales?: string[];
    fuenteFeriadosLocales?: string;
    provincia?: string;
    canton?: string;
  }>,
  _mesActual?: number,
  ejercicio = new Date().getFullYear()
): VencimientoGenerado[] {
  const feriadosDisponibles = [
    ...obtenerFeriadosNacionalesEcuador(ejercicio),
    ...obtenerFeriadosNacionalesEcuador(ejercicio + 1)
  ];
  return empresas.flatMap(empresa =>
    generarEventosEmpresa({
      id: empresa.id,
      nombre: empresa.razonSocial,
      ruc: empresa.ruc,
      responsabilidades: empresa.responsabilidadesTributarias,
      esContribuyenteEspecial: empresa.esContribuyenteEspecial,
      categoriaNegocio: empresa.categoriaNegocio || empresa.tipoContribuyente,
      tipoEmpresa: empresa.tipo,
      regimen: empresa.regimen,
      esSectorPublico: empresa.esSectorPublico,
      domicilioGalapagos: empresa.domicilioGalapagos,
      feriadosLocales: empresa.feriadosLocales,
      fuenteFeriadosLocales: empresa.fuenteFeriadosLocales,
      provincia: empresa.provincia,
      canton: empresa.canton
    }, ejercicio, feriadosDisponibles).map(evento => ({
      id: evento.id,
      empresaId: evento.empresaId,
      empresaNombre: evento.empresaNombre,
      ruc: evento.ruc,
      tipoObligacion: evento.obligacion === 'ice' ? 'ICE (Formulario 105)' : evento.obligacion === 'iva' ? 'IVA' : evento.obligacion === 'retenciones' ? 'Retenciones en la Fuente' : evento.obligacion === 'impuestoRenta' ? 'Impuesto a la Renta' : evento.obligacion === 'ats' ? 'ATS' : evento.obligacion,
      periodo: evento.periodo,
      fechaLimite: evento.fechaBase,
      novenoDigito: evento.novenoDigito,
      estado: 'pendiente' as const,
      fuente: evento.fuente
    }))
  );
}
