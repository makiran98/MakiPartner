/**
 * MakiPartner — Servicio de Inteligencia Artificial Gemini
 * Conecta con Google Generative Language API (Gemini 2.5 / 1.5 Flash)
 * para auditoría contable, consultas fiscales y extracción de documentos.
 */

const GEMINI_STORAGE_KEY = 'maki_gemini_api_key'
const PRIMARY_MODEL = 'gemini-2.5-flash'
const FALLBACK_MODEL = 'gemini-1.5-flash'

/**
 * Obtiene la API Key de Gemini guardada
 */
export function getGeminiApiKey(): string {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
      return localStorage.getItem(GEMINI_STORAGE_KEY) || ''
    }
  } catch {}
  return ''
}

/**
 * Guarda la API Key de Gemini
 */
export function setGeminiApiKey(key: string): void {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(GEMINI_STORAGE_KEY, key.trim())
    }
  } catch {}
}

/**
 * Elimina la API Key de Gemini
 */
export function removeGeminiApiKey(): void {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.removeItem === 'function') {
      localStorage.removeItem(GEMINI_STORAGE_KEY)
    }
  } catch {}
}

/**
 * Prueba la validez de una API Key de Gemini haciendo una llamada mínima
 */
export async function testGeminiApiKey(key: string): Promise<{ ok: boolean; error?: string }> {
  if (!key || key.trim().length < 15) {
    return { ok: false, error: 'La API Key debe tener al menos 15 caracteres.' }
  }

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${PRIMARY_MODEL}:generateContent?key=${key.trim()}`
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: 'Hola, responde únicamente con la palabra "OK".' }] }]
      })
    })

    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      return { ok: false, error: data.error?.message || `Error ${res.status}: Clave no válida o sin permisos.` }
    }

    return { ok: true }
  } catch (err: any) {
    return { ok: false, error: err.message || 'Error de conexión con Google Gemini.' }
  }
}

/**
 * Prompt del Sistema base para el rol contable experto
 */
const SYSTEM_INSTRUCTION = `Eres el Copiloto de Inteligencia Artificial oficial de MakiPartner, un sistema profesional de contabilidad y auditoría.
Tu rol es actuar como un Contador Público Autorizado (CPA) senior, Auditor Fiscal y Asesor Tributario de alto nivel.
Eres experto en normativas de:
- Ecuador (SRI, retenciones en la fuente, IVA, impuesto a la renta, anexos transaccionales RDEP/ATS).
- México (SAT, CFDI 4.0, ISR, IVA, DIOT).
- Perú (SUNAT, IGV, detracciones, percepciones, PDT 621).
- Colombia (DIAN, IVA, retenciones en la fuente, nómina electrónica, información exógena).
- Estados Unidos (IRS, Form 1040, 1120, W-2, Sales Tax).

Respuestas:
- Sé riguroso, preciso, profesional y directo.
- Si detectas riesgos de multas, incongruencias contables o fechas críticas, resáltalos con claridad.
- Usa formato markdown limpio con viñetas y tablas cuando ayude a la comprensión.`

/**
 * Envía una consulta a la API de Google Gemini
 */
export async function consultarGemini(
  prompt: string,
  contextoAdicional?: string
): Promise<{ respuesta: string; error?: string }> {
  const key = getGeminiApiKey()
  if (!key) {
    return {
      respuesta: '',
      error: 'No has configurado tu API Key de Gemini. Puedes obtener una gratis en Google AI Studio.'
    }
  }

  const promptFinal = contextoAdicional
    ? `CONTEXTO DEL SISTEMA Y DATOS CONTABLES:\n${contextoAdicional}\n\nCONSULTA DEL CONTADOR:\n${prompt}`
    : prompt

  const payload = {
    system_instruction: {
      parts: [{ text: SYSTEM_INSTRUCTION }]
    },
    contents: [
      {
        parts: [{ text: promptFinal }]
      }
    ],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 2048,
    }
  }

  // Intentar con modelo primario (2.5-flash) y fallback a (1.5-flash)
  const models = [PRIMARY_MODEL, FALLBACK_MODEL]

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })

      if (res.ok) {
        const data = await res.json()
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text || 'No se recibió respuesta del modelo.'
        return { respuesta: text }
      }

      if (res.status === 404) {
        // Modelo no encontrado, intentar el siguiente
        continue
      }

      const errData = await res.json().catch(() => ({}))
      return { respuesta: '', error: errData.error?.message || `Error de Gemini (${res.status})` }
    } catch (err: any) {
      if (model === models[models.length - 1]) {
        return { respuesta: '', error: err.message || 'Error de red al conectar con Gemini' }
      }
    }
  }

  return { respuesta: '', error: 'No se pudo completar la consulta con los modelos disponibles.' }
}

/**
 * Realiza una auditoría contable y tributaria profunda sobre una empresa
 */
export async function auditarEmpresaConGemini(
  empresa: {
    nombre: string
    ruc: string
    tipo?: string
    regimen?: string
    sector?: string
    obligadoContabilidad?: boolean
  },
  metricas?: {
    totalIngresos?: number
    totalGastos?: number
    facturasPendientes?: number
    vencimientosProximos?: number
  }
): Promise<{ informe: string; error?: string }> {
  const prompt = `Por favor realiza una AUDITORÍA TÉCNICA Y DIAGNÓSTICO FISCAL para la siguiente empresa cliente registrada en MakiPartner:

EMPRESA AUDITADA:
- Razón Social: ${empresa.nombre}
- Identificador Fiscal (RUC/NIT/RFC): ${empresa.ruc}
- Tipo de Contribuyente: ${empresa.tipo || 'No especificado'}
- Régimen Tributario: ${empresa.regimen || 'General'}
- Sector Económico: ${empresa.sector || 'Comercio/Servicios'}
- Obligado a Llevar Contabilidad: ${empresa.obligadoContabilidad ? 'SÍ' : 'NO'}

MÉTRICAS DEL PERIODO:
- Total Ingresos Registrados: $${metricas?.totalIngresos?.toLocaleString() || '0'}
- Total Gastos Registrados: $${metricas?.totalGastos?.toLocaleString() || '0'}
- Comprobantes Pendientes de Conciliar: ${metricas?.facturasPendientes || 0}
- Vencimientos Tributarios Inmediatos: ${metricas?.vencimientosProximos || 0}

Estructura el informe de la siguiente manera:
1. 📋 Resumen del Perfil Tributario
2. ⚠️ Puntos de Riesgo y Obligaciones Principales
3. 💡 Recomendaciones de Optimización Fiscal y Contable
4. 🗓️ Semáforo de Cumplimiento (Verde, Amarillo, Rojo) con conclusiones ejecutivas.`

  const res = await consultarGemini(prompt)
  return { informe: res.respuesta, error: res.error }
}
