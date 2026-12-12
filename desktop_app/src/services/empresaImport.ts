/** Normaliza identificadores fiscales numéricos detectados en documentos. */
export function normalizarIdentificadorFiscalDetectado(value: unknown): string | null {
  const digits = String(value ?? '').replace(/\D/g, '')
  if ((digits.length !== 10 && digits.length !== 13) || /^0+$/.test(digits) || digits === '0000000001') return null
  return digits
}
