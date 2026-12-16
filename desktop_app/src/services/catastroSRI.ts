/**
 * catastroSRI.ts — Escudo Preventivo Anti-Empresas Fantasmas (SRI Ecuador)
 * 
 * Verifica en tiempo real si un RUC proveedor figura en el Catastro Oficial
 * de Empresas Fantasmas o Contribuyentes con Transacciones Inexistentes del SRI.
 * 
 * De acuerdo con el Art. 25 de la Ley de Régimen Tributario Interno (LRTI) y
 * resoluciones del SRI, los comprobantes de estas entidades:
 * - NO sustentan costos ni gastos deducibles de Impuesto a la Renta.
 * - NO otorgan derecho a crédito tributario de IVA.
 * - Conllevan sanción pecuniaria del 100% de recargo y riesgo penal tributario.
 */

export interface EmpresaFantasmaSRI {
  ruc: string
  razonSocial: string
  numeroResolucion?: string
  fechaPublicacion?: string
  motivo: string
}

// Catastro base oficial referencial del SRI (RUCs representativos sancionados)
// No se incluyen RUCs de ejemplo como si fueran sanciones oficiales.
// El catastro debe cargarse desde una publicación verificable del SRI.
// Hasta importar una fuente oficial, la lista base permanece vacía.
const CATASTRO_BASE_SRI: EmpresaFantasmaSRI[] = []

const STORAGE_KEY = 'maki_catastro_sri_adicional'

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
 * Importa catastro desde un archivo CSV delimitado por comas o punto y coma
 * Formato esperado: RUC;RAZON_SOCIAL;RESOLUCION;FECHA;MOTIVO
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
          motivo: partes[4] || 'Empresa declarada con transacciones inexistentes por el SRI'
        })
      }
    }
  }

  return agregarAlCatastro(empresas)
}
