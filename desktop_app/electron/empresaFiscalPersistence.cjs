function parseJsonArray(value) {
  if (Array.isArray(value)) return value
  if (typeof value !== 'string' || !value) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function parseJsonObject(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value
  if (typeof value !== 'string' || !value) return undefined
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

function encodeNullableBoolean(value) {
  return value === true ? 1 : value === false ? 0 : null
}

function decodeNullableBoolean(value) {
  if (value === null || value === undefined || value === '') return null
  return Number(value) === 1
}

/** Convierte solo los campos fiscales presentes, para no borrar campos en updates parciales. */
function serializarCamposFiscalesEmpresa(empresa = {}) {
  const result = {}
  if (Object.prototype.hasOwnProperty.call(empresa, 'responsabilidadesTributarias')) {
    result.responsabilidadesTributarias = empresa.responsabilidadesTributarias &&
      typeof empresa.responsabilidadesTributarias === 'object'
      ? JSON.stringify(empresa.responsabilidadesTributarias)
      : null
  }
  for (const key of ['esContribuyenteEspecial', 'esAgenteRetencion', 'esSectorPublico', 'domicilioGalapagos']) {
    if (Object.prototype.hasOwnProperty.call(empresa, key)) {
      result[key] = encodeNullableBoolean(empresa[key])
    }
  }
  if (Object.prototype.hasOwnProperty.call(empresa, 'feriadosLocales')) {
    result.feriadosLocales = JSON.stringify(Array.isArray(empresa.feriadosLocales) ? empresa.feriadosLocales : [])
  }
  for (const key of ['fuenteFeriadosLocales', 'provincia', 'canton']) {
    if (Object.prototype.hasOwnProperty.call(empresa, key)) {
      result[key] = String(empresa[key] ?? '')
    }
  }
  return result
}

function deserializarCamposFiscalesEmpresa(row = {}) {
  return {
    ...row,
    responsabilidadesTributarias: parseJsonObject(row.responsabilidadesTributarias),
    esContribuyenteEspecial: decodeNullableBoolean(row.esContribuyenteEspecial),
    esAgenteRetencion: decodeNullableBoolean(row.esAgenteRetencion),
    esSectorPublico: decodeNullableBoolean(row.esSectorPublico),
    domicilioGalapagos: decodeNullableBoolean(row.domicilioGalapagos),
    feriadosLocales: parseJsonArray(row.feriadosLocales),
    fuenteFeriadosLocales: row.fuenteFeriadosLocales || '',
    provincia: row.provincia || '',
    canton: row.canton || ''
  }
}

module.exports = { serializarCamposFiscalesEmpresa, deserializarCamposFiscalesEmpresa }
