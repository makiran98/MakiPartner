/**
 * MakiPartner Mobile — Servicio de IA Gemini (Móvil)
 * Conexión ultraligera vía REST a Google Generative Language API
 * Optimizado para dispositivos móviles y redes 4G/5G con Gemini 2.5 / 1.5 Flash.
 */

const GEMINI_STORAGE_KEY = 'maki_gemini_api_key';
const PRIMARY_MODEL = 'gemini-2.5-flash';
const FALLBACK_MODEL = 'gemini-1.5-flash';

export function getGeminiApiKey(): string {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(GEMINI_STORAGE_KEY) || '';
    }
  } catch {}
  return '';
}

export function setGeminiApiKey(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(GEMINI_STORAGE_KEY, key.trim());
    }
  } catch {}
}

export function removeGeminiApiKey(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(GEMINI_STORAGE_KEY);
    }
  } catch {}
}

export async function testGeminiApiKey(key: string): Promise<{ ok: boolean; error?: string }> {
  if (!key || key.trim().length < 15) {
    return { ok: false, error: 'La API Key debe tener al menos 15 caracteres.' };
  }

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${PRIMARY_MODEL}:generateContent?key=${key.trim()}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: 'Responde estrictamente "OK".' }] }]
      })
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return { ok: false, error: data.error?.message || `Error ${res.status}: Clave no válida o cuota excedida.` };
    }

    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err.message || 'Error de conexión con Google Gemini.' };
  }
}

const SYSTEM_PROMPT_SRI = `Eres el Agente Contable Senior IA de MakiPartner para Ecuador.
Eres un Contador Público Autorizado (CPA) y Asesor Tributario Senior experto en:
- Normativa del SRI del Ecuador (Ley de Régimen Tributario Interno, Reglamento LRTI, Resoluciones NAC).
- IVA vigente al 15% (con tarifa 5% para materiales de construcción y 0% para bienes canasta básica/medicinas).
- Retenciones en la fuente de Impuesto a la Renta (1.75%, 2.75%, 3%, 8%, 10%) y Retenciones de IVA (30%, 70%, 100%).
- Régimen RIMPE (Negocios Populares y Emprendedores) vs Régimen General.
- Catastro de empresas inexistentes/fantasmas del SRI.
- Formularios 104 (IVA) y 103 (Retenciones).

Instrucciones:
1. Respuestas concisas, ejecutivas y precisas, adecuadas para leerse en un teléfono móvil.
2. Cita los artículos o resoluciones del SRI pertinentes cuando sea relevante.
3. Si el usuario solicita un cálculo o retención, desglosa los porcentajes y montos claramente.`;

/**
 * Consulta textual al Agente Senior en el móvil
 */
export async function consultarAgenteSeniorMobile(
  prompt: string,
  contextoEmpresa?: string
): Promise<{ respuesta: string; error?: string }> {
  const key = getGeminiApiKey();
  if (!key) {
    return {
      respuesta: '',
      error: 'Se requiere configurar la API Key de Google Gemini en la configuración del móvil o en el Agente Senior.'
    };
  }

  const promptFinal = `${SYSTEM_PROMPT_SRI}
${contextoEmpresa ? `\n[CONTEXTO DE LA EMPRESA SELECCIONADA]:\n${contextoEmpresa}\n` : ''}
[CONSULTA DEL CONTADOR / AUXILIAR]:
${prompt}`;

  try {
    const res = await callGeminiWithFallback(key, {
      contents: [{ parts: [{ text: promptFinal }] }]
    });

    if (!res.ok) {
      return { respuesta: '', error: res.error };
    }

    return { respuesta: res.text || 'Sin respuesta del Agente.' };
  } catch (err: any) {
    return { respuesta: '', error: err.message || 'Error al comunicarse con el Agente Senior.' };
  }
}

export interface ExtraccionVisionResult {
  ruc?: string;
  razonSocial?: string;
  numeroComprobante?: string;
  autorizacionSri?: string;
  fechaEmision?: string;
  subtotal: number;
  iva: number;
  total: number;
  tipoComprobante?: 'Factura Compra' | 'Factura Venta' | 'Nota de Venta' | 'Retención' | 'Liquidación Compra' | 'Recibo';
  notas?: string;
  confidence: number;
}

/**
 * Extrae datos contables y fiscales de una imagen de factura con Gemini Vision
 */
export async function extraerFacturaConVisionIA(
  base64DataUrl: string
): Promise<{ data: ExtraccionVisionResult | null; error?: string }> {
  const key = getGeminiApiKey();
  if (!key) {
    return { data: null, error: 'Sin API Key de Gemini configurada.' };
  }

  // Separar mimeType y base64 puro
  const matches = base64DataUrl.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.+)$/);
  const mimeType = matches ? matches[1] : 'image/jpeg';
  const base64Pure = matches ? matches[2] : base64DataUrl;

  const promptVision = `Actúa como extractor fiscal de comprobantes del SRI del Ecuador.
Analiza la siguiente imagen de factura, nota de venta o comprobante tributario y devuelve ÚNICAMENTE un objeto JSON válido con este formato exacto:
{
  "ruc": "RUC del emisor (13 dígitos numéricos terminados comúnmente en 001)",
  "razonSocial": "Nombre o razón social del emisor",
  "numeroComprobante": "Número de factura en formato 000-000-000000000 o el que aparezca",
  "autorizacionSri": "Clave de acceso de 49 dígitos o número de autorización si es visible",
  "fechaEmision": "Fecha en formato AAAA-MM-DD",
  "subtotal": 0.00,
  "iva": 0.00,
  "total": 0.00,
  "tipoComprobante": "Factura Compra" | "Factura Venta" | "Nota de Venta" | "Retención" | "Liquidación Compra" | "Recibo",
  "notas": "Detalle breve de productos/servicios",
  "confidence": 95
}
Si un campo numérico no está presente, usa 0.00. No agregues texto antes ni después del JSON.`;

  try {
    const res = await callGeminiWithFallback(key, {
      contents: [{
        parts: [
          { text: promptVision },
          {
            inline_data: {
              mime_type: mimeType,
              data: base64Pure
            }
          }
        ]
      }],
      generationConfig: {
        temperature: 0.1,
        response_mime_type: 'application/json'
      }
    });

    if (!res.ok || !res.text) {
      return { data: null, error: res.error || 'No se obtuvo respuesta de Visión IA.' };
    }

    // Limpiar markdown si viniera
    const cleanJson = res.text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    const parsed: ExtraccionVisionResult = JSON.parse(cleanJson);

    return { data: parsed };
  } catch (err: any) {
    return { data: null, error: err.message || 'Error al procesar comprobante con Visión IA.' };
  }
}

/**
 * Llamador con fallback de modelo
 */
async function callGeminiWithFallback(
  apiKey: string,
  bodyPayload: any
): Promise<{ ok: boolean; text?: string; error?: string }> {
  const models = [PRIMARY_MODEL, FALLBACK_MODEL];

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey.trim()}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload)
      });

      if (res.ok) {
        const data = await res.json();
        const candidate = data.candidates?.[0];
        const text = candidate?.content?.parts?.[0]?.text || '';
        return { ok: true, text };
      }

      // Si el error es 404 (modelo no disponible), probar el siguiente
      if (res.status === 404 && model === PRIMARY_MODEL) {
        continue;
      }

      const errData = await res.json().catch(() => ({}));
      return { ok: false, error: errData.error?.message || `Error ${res.status}` };
    } catch (err: any) {
      if (model === models[models.length - 1]) {
        return { ok: false, error: err.message || 'Fallo de conexión.' };
      }
    }
  }

  return { ok: false, error: 'No se pudo conectar con los modelos de Gemini.' };
}
