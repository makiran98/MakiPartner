export function parsearImporteOCR(valor: string): number {
  let texto = (valor || '').trim().replace(/[^0-9,.-]/g, '')
  if (!texto) return NaN
  const ultimaComa = texto.lastIndexOf(',')
  const ultimoPunto = texto.lastIndexOf('.')

  if (ultimaComa >= 0 && ultimoPunto >= 0) {
    if (ultimaComa > ultimoPunto) {
      texto = texto.replace(/\./g, '').replace(',', '.')
    } else {
      texto = texto.replace(/,/g, '')
    }
  } else if (ultimaComa >= 0) {
    const decimales = texto.length - ultimaComa - 1
    texto = decimales > 0 && decimales <= 2
      ? texto.replace(/\./g, '').replace(',', '.')
      : texto.replace(/,/g, '')
  } else if (ultimoPunto >= 0) {
    const decimales = texto.length - ultimoPunto - 1
    // En formato ecuatoriano, "1.234" suele ser mil doscientos treinta y cuatro,
    // mientras que "1234.56" conserva el punto decimal.
    if ((texto.match(/\./g) || []).length > 1 || decimales === 3) {
      const partes = texto.split('.')
      const ultimaParte = partes.pop() || ''
      texto = ultimaParte.length <= 2
        ? `${partes.join('')}.${ultimaParte}`
        : partes.join('') + ultimaParte
    }
  }

  return Number(texto)
}
