import { z } from 'zod';

// Regex de fecha ISO YYYY-MM-DD
const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const EmpresaSchema = z.object({
  id: z.number().optional(),
  nombre: z.string().min(2, "El nombre debe tener al menos 2 caracteres").max(150),
  ruc: z.string().min(10, "El identificador fiscal debe tener al menos 10 caracteres").max(30),
  tipo: z.string().default('S.A.'),
  sector: z.string().optional().default(''),
  categoriaNegocio: z.string().optional().default('Sociedad'),
  responsable: z.string().optional().default(''),
  email: z
    .string()
    .refine(
      (val) => val === '' || z.string().email().safeParse(val).success,
      { message: 'El email no tiene un formato válido' }
    )
    .optional()
    .default(''),
  telefono: z.string().optional().default(''),
  ciudad: z.string().optional().default(''),
  fechaInicio: z
    .string()
    .refine(
      (val) => !val || isoDateRegex.test(val),
      { message: 'La fecha debe tener el formato YYYY-MM-DD' }
    )
    .optional()
    .default(() => new Date().toISOString().split('T')[0]),
  estado: z.string().optional().default('Al día'),
  salud: z.number().optional().default(100),
  pendientes: z.number().optional().default(0),
  completados: z.number().optional().default(0),
  ultimaActividad: z.string().optional().default('Ahora'),
  regimen: z.string().optional().default('Régimen General'),
  obligadoContabilidad: z.boolean().optional().default(false),
  esContribuyenteEspecial: z.boolean().nullable().optional(),
  esAgenteRetencion: z.boolean().nullable().optional(),
  esSectorPublico: z.boolean().nullable().optional(),
  domicilioGalapagos: z.boolean().nullable().optional(),
  feriadosLocales: z.array(z.string().regex(isoDateRegex)).optional().default([]),
  fuenteFeriadosLocales: z.string().optional().default(''),
  provincia: z.string().optional().default(''),
  canton: z.string().optional().default(''),
  responsabilidadesTributarias: z.object({
    iva: z.object({
      estado: z.enum(['pendiente', 'aplica', 'no_aplica']).default('pendiente'),
      periodicidad: z.enum(['mensual', 'semestral', 'ninguna']).default('ninguna')
    }).default({ estado: 'pendiente', periodicidad: 'ninguna' }),
    retenciones: z.enum(['pendiente', 'aplica', 'no_aplica']).default('pendiente'),
    ice: z.enum(['pendiente', 'aplica', 'no_aplica']).default('pendiente'),
    impuestoRenta: z.enum(['pendiente', 'aplica', 'no_aplica']).default('pendiente'),
    ats: z.enum(['pendiente', 'aplica', 'no_aplica']).default('pendiente'),
    iessPatronal: z.enum(['pendiente', 'aplica', 'no_aplica']).default('pendiente'),
    decimos: z.enum(['pendiente', 'aplica', 'no_aplica']).default('pendiente')
  }).optional(),
  is_locked: z.number().optional().default(0)
});

export type EmpresaData = z.infer<typeof EmpresaSchema>;
