/**
 * Identidad estable de un comprobante fiscal para detectar duplicados.
 * La razón social no forma parte de la clave porque puede variar por tildes,
 * abreviaturas o diferencias de escritura entre el XML y la captura manual.
 */
export interface IdentidadComprobanteFiscal {
  numero: string
  ruc: string
}

export function normalizarNumeroComprobanteFiscal(valor: string): string {
  return String(valor || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function extraerIdentidadComprobanteFiscal(
  documentoRef: string | undefined
): IdentidadComprobanteFiscal | null {
  const partes = String(documentoRef || '').split('|')
  if (partes.length < 2) return null

  const numero = normalizarNumeroComprobanteFiscal(partes[0] || '')
  const ruc = String(partes[1] || '').replace(/\D/g, '')
  if (!numero || !/^\d{13}$/.test(ruc)) return null

  return { numero, ruc }
}

/**
 * Compara número + RUC, ignorando el texto del tercero.
 * Referencias históricas que no tienen RUC no se comparan por número solo,
 * para evitar falsos positivos entre emisores distintos.
 */
export function coincideComprobanteFiscal(
  documentoRefExistente: string | undefined,
  numeroActual: string,
  rucActual: string
): boolean {
  const existente = extraerIdentidadComprobanteFiscal(documentoRefExistente)
  const numero = normalizarNumeroComprobanteFiscal(numeroActual)
  const ruc = String(rucActual || '').replace(/\D/g, '')

  return !!existente &&
    /^\d{13}$/.test(ruc) &&
    existente.numero === numero &&
    existente.ruc === ruc
}
