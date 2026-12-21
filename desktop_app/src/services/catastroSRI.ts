/**
 * Catastro preventivo SRI. Los registros deben proceder de una descarga oficial
 * o de una importación local revisada; este módulo no consulta el SRI en tiempo real
 * ni determina por sí solo efectos tributarios o sanciones.
 */
import * as XLSX from 'xlsx'

export interface EmpresaFantasmaSRI {
  ruc: string
  razonSocial: string
  numeroResolucion?: string
  fechaPublicacion?: string
  motivo: string
  fuente?: 'SRI' | 'local'
  nroContribuyente?: string
  tipoContribuyente?: string
  zona?: string
  oficioPreventivoCalificacion?: string
  fechaNotificacionOficio?: string
  fechaInicioCalificacion?: string
  fechaFinCalificacion?: string
  estadoRuc?: string
  resolucionSentenciaBaja?: string
  fechaResolucionSentenciaBaja?: string
  oficioReactivacionRuc?: string
  fechaNotificacionReactivacion?: string
  aceptaRechaza?: string
  fechaReactivacionRuc?: string
  instanciaImpugnacion?: string
  estadoImpugnacion?: string
  importadoEn?: string
}

// Catastro base oficial referencial del SRI (RUCs representativos sancionados)
// No se incluyen RUCs de ejemplo como si fueran sanciones oficiales.
// El catastro debe cargarse desde una publicación verificable del SRI.
// Hasta importar una fuente oficial, la lista base permanece vacía.
const CATASTRO_BASE_SRI: EmpresaFantasmaSRI[] = []

const STORAGE_KEY = 'maki_catastro_sri_adicional'

const normalizarEncabezado = (value: unknown) => String(value ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '')

/** Lee el XLS/XLSX publicado en el apartado oficial de Empresas Fantasmas del SRI. */
export function parsearCatastroSRIWorkbook(buffer: ArrayBuffer): EmpresaFantasmaSRI[] {
  if (!buffer.byteLength) throw new Error('El archivo del catastro está vacío.')
  if (buffer.byteLength > 50 * 1024 * 1024) throw new Error('El catastro supera el límite de 50 MB.')
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false })
  const aliases = {
    ruc: ['NUMERO_RUC', 'RUC'],
    razonSocial: ['RAZON_SOCIAL', 'RAZON_SOCIAL_CONTRIBUYENTE'],
    resolucion: ['RESOLUCION_CALIFICACION', 'RESOLUCION'],
    fecha: ['FECHA_NOTIFICACION_RESOLUCION', 'FECHA_PUBLICACION', 'FECHA_RESOLUCION'],
    motivo: ['DETALLE_CALIFICACION', 'MOTIVO', 'TIPO_CALIFICACION'],
    nroContribuyente: ['NRO_CONTRIBUYENTE'],
    tipoContribuyente: ['TIPO_CONTRIBUYENTE'],
    zona: ['ZONA'],
    oficioPreventivoCalificacion: ['OFICIO_PREVENTIVO_CALIFICACION'],
    fechaNotificacionOficio: ['FECHA_NOTIFICACION_OFICIO'],
    fechaInicioCalificacion: ['FECHA_INICIO_CALIFICACION'],
    fechaFinCalificacion: ['FECHA_FIN_CALIFICACION'],
    estadoRuc: ['ESTADO_RUC'],
    resolucionSentenciaBaja: ['RESOLUCION_SENTENCIA_BAJA'],
    fechaResolucionSentenciaBaja: ['FECHA_RESOLUCION_SENTENCIA_BAJA'],
    oficioReactivacionRuc: ['OFICIO_REACTIVACION_RUC'],
    fechaNotificacionReactivacion: ['FECHA_NOTIFICACION_REACTIVACION'],
    aceptaRechaza: ['ACEPTA_RECHAZA'],
    fechaReactivacionRuc: ['FECHA_REACTIVACION_RUC'],
    instanciaImpugnacion: ['INSTANCIA_IMPUGNACION'],
    estadoImpugnacion: ['ESTADO_IMPUGNACION']
  } as const
  for (const sheetName of workbook.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], {
      header: 1, defval: '', raw: false
    })
    const headerIndex = rows.findIndex(row => {
      const headers = row.map(normalizarEncabezado)
      return aliases.ruc.some(a => headers.includes(a)) &&
        aliases.razonSocial.some(a => headers.includes(a))
    })
    if (headerIndex < 0) continue
    const headers = rows[headerIndex].map(normalizarEncabezado)
    const indexOf = (names: readonly string[]) => headers.findIndex(h => names.includes(h))
    const indexes = {
      ruc: indexOf(aliases.ruc),
      razonSocial: indexOf(aliases.razonSocial),
      resolucion: indexOf(aliases.resolucion),
      fecha: indexOf(aliases.fecha),
      motivo: indexOf(aliases.motivo),
      nroContribuyente: indexOf(aliases.nroContribuyente),
      tipoContribuyente: indexOf(aliases.tipoContribuyente),
      zona: indexOf(aliases.zona),
      oficioPreventivoCalificacion: indexOf(aliases.oficioPreventivoCalificacion),
      fechaNotificacionOficio: indexOf(aliases.fechaNotificacionOficio),
      fechaInicioCalificacion: indexOf(aliases.fechaInicioCalificacion),
      fechaFinCalificacion: indexOf(aliases.fechaFinCalificacion),
      estadoRuc: indexOf(aliases.estadoRuc),
      resolucionSentenciaBaja: indexOf(aliases.resolucionSentenciaBaja),
      fechaResolucionSentenciaBaja: indexOf(aliases.fechaResolucionSentenciaBaja),
      oficioReactivacionRuc: indexOf(aliases.oficioReactivacionRuc),
      fechaNotificacionReactivacion: indexOf(aliases.fechaNotificacionReactivacion),
      aceptaRechaza: indexOf(aliases.aceptaRechaza),
      fechaReactivacionRuc: indexOf(aliases.fechaReactivacionRuc),
      instanciaImpugnacion: indexOf(aliases.instanciaImpugnacion),
      estadoImpugnacion: indexOf(aliases.estadoImpugnacion)
    }
    const get = (row: unknown[], index: number) => index < 0 ? '' : String(row[index] ?? '').trim()
    const result: EmpresaFantasmaSRI[] = []
    for (const row of rows.slice(headerIndex + 1)) {
      const ruc = get(row, indexes.ruc).replace(/\D/g, '')
      const razonSocial = get(row, indexes.razonSocial)
      if (!/^\d{13}$/.test(ruc) || !razonSocial) continue
      result.push({
        ruc,
        razonSocial,
        numeroResolucion: get(row, indexes.resolucion) || undefined,
        fechaPublicacion: get(row, indexes.fecha) || undefined,
        motivo: get(row, indexes.motivo) || 'Registro incluido en el catastro publicado por el SRI',
        fuente: 'SRI',
        nroContribuyente: get(row, indexes.nroContribuyente) || undefined,
        tipoContribuyente: get(row, indexes.tipoContribuyente) || undefined,
        zona: get(row, indexes.zona) || undefined,
        oficioPreventivoCalificacion: get(row, indexes.oficioPreventivoCalificacion) || undefined,
        fechaNotificacionOficio: get(row, indexes.fechaNotificacionOficio) || undefined,
        fechaInicioCalificacion: get(row, indexes.fechaInicioCalificacion) || undefined,
        fechaFinCalificacion: get(row, indexes.fechaFinCalificacion) || undefined,
        estadoRuc: get(row, indexes.estadoRuc) || undefined,
        resolucionSentenciaBaja: get(row, indexes.resolucionSentenciaBaja) || undefined,
        fechaResolucionSentenciaBaja: get(row, indexes.fechaResolucionSentenciaBaja) || undefined,
        oficioReactivacionRuc: get(row, indexes.oficioReactivacionRuc) || undefined,
        fechaNotificacionReactivacion: get(row, indexes.fechaNotificacionReactivacion) || undefined,
        aceptaRechaza: get(row, indexes.aceptaRechaza) || undefined,
        fechaReactivacionRuc: get(row, indexes.fechaReactivacionRuc) || undefined,
        instanciaImpugnacion: get(row, indexes.instanciaImpugnacion) || undefined,
        estadoImpugnacion: get(row, indexes.estadoImpugnacion) || undefined
      })
    }
    if (!result.length) throw new Error('Se reconocieron las columnas del catastro, pero no hay registros RUC válidos.')
    if (result.length > 100000) throw new Error('El catastro contiene más de 100.000 registros; revisa el archivo.')
    return result
  }
  throw new Error('No se reconocieron las columnas NUMERO_RUC y RAZON_SOCIAL del catastro SRI.')
}

/**
 * Obtiene el catastro importado y los agregados locales. La base integrada está vacía hasta cargar una fuente oficial verificable.
 */
export function combinarRegistrosCatastro(
  base: EmpresaFantasmaSRI[],
  adicionales: EmpresaFantasmaSRI[]
): EmpresaFantasmaSRI[] {
  const registros = new Map<string, EmpresaFantasmaSRI>()
  for (const item of base) registros.set(identificadorRegistroCatastro(item), item)
  for (const item of adicionales) registros.set(identificadorRegistroCatastro(item), item)
  return Array.from(registros.values())
}

export function obtenerCatastroCompleto(): EmpresaFantasmaSRI[] {
  try {
    const guardados = localStorage.getItem(STORAGE_KEY)
    if (guardados) {
      const extra: EmpresaFantasmaSRI[] = JSON.parse(guardados)
      // Deduplicar por actuación/documento, no por RUC: el mismo contribuyente
      // puede tener varias resoluciones en la base y en la importación local.
      return combinarRegistrosCatastro(CATASTRO_BASE_SRI, extra)
    }
  } catch (e) {
    console.warn('[catastroSRI] Error leyendo catastro local:', e)
  }
  return CATASTRO_BASE_SRI
}

/**
 * Devuelve todos los antecedentes asociados al RUC. Un RUC puede tener varias
 * resoluciones/actuaciones históricas; no se colapsan ni se infiere vigencia legal.
 */
export function buscarRegistrosRuc(rucRaw: string): EmpresaFantasmaSRI[] {
  const cleanRuc = String(rucRaw ?? '').replace(/\D/g, '').trim()
  if (!/^\d{13}$/.test(cleanRuc)) return []
  return obtenerCatastroCompleto().filter(e => e.ruc === cleanRuc)
}

/** Compatibilidad: devuelve el primer antecedente; no equivale a estado vigente. */
export function verificarRucFantasma(rucRaw: string): EmpresaFantasmaSRI | null {
  return buscarRegistrosRuc(rucRaw)[0] || null
}

// Identidad documental, no identidad por RUC: permite conservar varias
// resoluciones y actuaciones de un mismo contribuyente.
export function identificadorRegistroCatastro(e: EmpresaFantasmaSRI): string {
  // Fingerprint de todos los campos fuente. importadoEn se excluye porque cambia
  // en cada importación y no forma parte de la identidad del documento SRI.
  return [
    e.ruc, e.razonSocial, e.fuente || '', e.nroContribuyente || '',
    e.tipoContribuyente || '', e.zona || '', e.oficioPreventivoCalificacion || '',
    e.fechaNotificacionOficio || '', e.numeroResolucion || '', e.fechaPublicacion || '',
    e.motivo || '', e.fechaInicioCalificacion || '', e.fechaFinCalificacion || '',
    e.estadoRuc || '', e.resolucionSentenciaBaja || '', e.fechaResolucionSentenciaBaja || '',
    e.oficioReactivacionRuc || '', e.fechaNotificacionReactivacion || '',
    e.aceptaRechaza || '', e.fechaReactivacionRuc || '',
    e.instanciaImpugnacion || '', e.estadoImpugnacion || ''
  ].map(value => String(value ?? '').trim().normalize('NFC')).join('\u001f').toUpperCase()
}

/**
 * Agrega registros al catastro local. Solo reemplaza duplicados documentales
 * exactos; conserva resoluciones distintas aunque compartan el mismo RUC.
 */
export function agregarAlCatastro(empresas: EmpresaFantasmaSRI[]): number {
  try {
    const registros = new Map<string, EmpresaFantasmaSRI>()
    obtenerCatastroCompleto().forEach(e => registros.set(identificadorRegistroCatastro(e), e))

    let nuevos = 0
    for (const e of empresas) {
      const clean = String(e.ruc ?? '').replace(/\D/g, '').trim()
      if (!/^\d{13}$/.test(clean)) continue
      const normalizado = { ...e, ruc: clean }
      const key = identificadorRegistroCatastro(normalizado)
      if (!registros.has(key)) nuevos++
      registros.set(key, normalizado)
    }

    localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(registros.values())))
    return nuevos
  } catch (e) {
    console.error('[catastroSRI] Error agregando al catastro:', e)
    return 0
  }
}

/**
 * Importa un CSV local delimitado por comas o punto y coma.
 * Formato: RUC;RAZON_SOCIAL;RESOLUCION;FECHA;MOTIVO.
 * La importación CSV se marca como local, no como descarga oficial SRI.
 */
export function importarCatastroCSV(textoCSV: string): number {
  const lineas = textoCSV.split(/\r?\n/)
  const empresas: EmpresaFantasmaSRI[] = []

  for (const l of lineas) {
    const linea = l.trim()
    if (!linea || linea.toLowerCase().startsWith('ruc')) continue

    const delimitador = linea.includes(';') ? ';' : ','
    const partes = linea.split(delimitador).map(p => p.trim().replace(/^["']|["']$/g, ''))

    if (partes.length >= 2) {
      const ruc = partes[0].replace(/\D/g, '')
      if (ruc.length === 13) {
        empresas.push({
          ruc,
          razonSocial: partes[1] || 'Empresa Sancionada',
          numeroResolucion: partes[2] || undefined,
          fechaPublicacion: partes[3] || undefined,
          motivo: partes[4] || 'Registro importado localmente',
          fuente: 'local'
        })
      }
    }
  }

  return agregarAlCatastro(empresas)
}
