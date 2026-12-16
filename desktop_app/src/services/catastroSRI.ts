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
    motivo: ['DETALLE_CALIFICACION', 'MOTIVO', 'TIPO_CALIFICACION']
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
      motivo: indexOf(aliases.motivo)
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
        fuente: 'SRI'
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
export function obtenerCatastroCompleto(): EmpresaFantasmaSRI[] {
  try {
    const guardados = localStorage.getItem(STORAGE_KEY)
    if (guardados) {
      const extra: EmpresaFantasmaSRI[] = JSON.parse(guardados)
      const rucsBase = new Set(CATASTRO_BASE_SRI.map(e => e.ruc))
      const combinados = [...CATASTRO_BASE_SRI]
      for (const item of extra) {
        if (!rucsBase.has(item.ruc)) {
          combinados.push(item)
        }
      }
      return combinados
    }
  } catch (e) {
    console.warn('[catastroSRI] Error leyendo catastro local:', e)
  }
  return CATASTRO_BASE_SRI
}

/**
 * Verifica si un RUC corresponde a una empresa fantasma registrada en el SRI
 */
export function verificarRucFantasma(rucRaw: string): EmpresaFantasmaSRI | null {
  if (!rucRaw) return null
  const cleanRuc = rucRaw.replace(/\D/g, '').trim()
  if (cleanRuc.length < 10) return null

  const catastro = obtenerCatastroCompleto()
  const encontrado = catastro.find(e => e.ruc === cleanRuc)
  return encontrado || null
}

/**
 * Agrega una lista de empresas fantasmas al catastro local persistente
 */
export function agregarAlCatastro(empresas: EmpresaFantasmaSRI[]): number {
  try {
    const actuales = obtenerCatastroCompleto()
    const rucMap = new Map<string, EmpresaFantasmaSRI>()
    actuales.forEach(e => rucMap.set(e.ruc, e))

    let nuevos = 0
    empresas.forEach(e => {
      const clean = e.ruc.replace(/\D/g, '').trim()
      if (clean.length === 13) {
        if (!rucMap.has(clean)) nuevos++
        rucMap.set(clean, { ...e, ruc: clean })
      }
    })

    const listaFinal = Array.from(rucMap.values())
    localStorage.setItem(STORAGE_KEY, JSON.stringify(listaFinal))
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
          numeroResolucion: partes[2] || 'S/N',
          fechaPublicacion: partes[3] || new Date().toISOString().split('T')[0],
          motivo: partes[4] || 'Registro importado localmente',
          fuente: 'local'
        })
      }
    }
  }

  return agregarAlCatastro(empresas)
}
