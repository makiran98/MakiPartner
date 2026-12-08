/**
 * Analizador y extractor inteligente de comprobantes para MakiPartner Mobile.
 * Motor híbrido:
 * 1. Gemini Vision AI (Reconocimiento multimodal de alta precisión para facturas ecuatorianas)
 * 2. Motor de heurística fiscal local (Offline fallback para contingencias)
 */

import { extraerFacturaConVisionIA, getGeminiApiKey } from './geminiMobileAi';

export interface ExtractedInvoiceData {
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
  source: 'gemini_vision' | 'local_heuristic';
}

/**
 * Procesa la imagen del comprobante de forma híbrida:
 * Primero intenta Gemini Vision si hay API Key disponible. Si no hay conexión o API Key,
 * aplica el analizador local de contingencia.
 */
export async function processInvoiceImageHybrid(
  dataUrl: string,
  fileName: string = ''
): Promise<ExtractedInvoiceData> {
  const apiKey = getGeminiApiKey();

  // 1️⃣ Intento con Visión IA si hay API Key configurada
  if (apiKey) {
    try {
      const visionRes = await extraerFacturaConVisionIA(dataUrl);
      if (visionRes.data && (visionRes.data.total > 0 || visionRes.data.ruc || visionRes.data.numeroComprobante)) {
        return {
          ...visionRes.data,
          source: 'gemini_vision'
        };
      }
    } catch (e) {
      console.warn('[OCR Service] Falló Gemini Vision, recurriendo a motor local:', e);
    }
  }

  // 2️⃣ Motor Local de Contingencia (Fallback)
  return analyzeInvoiceLocally(fileName);
}

/**
 * Analizador local de contingencia (extrae patrones o valores razonables de respaldo)
 */
function analyzeInvoiceLocally(fileName: string): ExtractedInvoiceData {
  const today = new Date().toISOString().split('T')[0];
  const invoiceData = extractInvoiceFieldsFromText(fileName);

  return {
    ...invoiceData,
    fechaEmision: invoiceData.fechaEmision || today,
    source: 'local_heuristic'
  };
}

/**
 * Extrae datos fiscales a partir de texto escaneado o reconocimiento
 */
export function extractInvoiceFieldsFromText(rawText: string): ExtractedInvoiceData {
  const result: ExtractedInvoiceData = {
    subtotal: 0,
    iva: 0,
    total: 0,
    confidence: 0,
    source: 'local_heuristic'
  };

  if (!rawText) return result;

  // 1. Extraer RUC (13 dígitos, comúnmente terminando en 001)
  const rucMatch = rawText.match(/\b([0-9]{10}001)\b/) || rawText.match(/R\.?U\.?C\.?:?\s*([0-9]{13})/i);
  if (rucMatch) {
    result.ruc = rucMatch[1];
    result.confidence += 30;
  }

  // 2. Extraer Clave de Acceso / Autorización SRI (49 dígitos numéricos)
  const authMatch = rawText.match(/\b([0-9]{49})\b/) || rawText.match(/AUTORIZACI[OÓ]N:?\s*([0-9]{37,49})/i);
  if (authMatch) {
    result.autorizacionSri = authMatch[1];
    result.confidence += 25;
  }

  // 3. Extraer Número de Factura (ej: 001-002-000123456 o similar)
  const numMatch = rawText.match(/\b(\d{3}-\d{3}-\d{9})\b/) || rawText.match(/N[UÚ]MERO:?\s*(\d{3}-\d{3}-\d{7,9})/i);
  if (numMatch) {
    result.numeroComprobante = numMatch[1];
    result.confidence += 20;
  } else {
    const altNum = rawText.match(/FACTURA\s*(?:N[°º.]|NO\.?)?\s*([0-9]{6,15})/i);
    if (altNum) {
      result.numeroComprobante = altNum[1];
      result.confidence += 15;
    }
  }

  // 4. Extraer Totales y Montos
  const totalMatch = rawText.match(/(?:VALOR\s+)?TOTAL(?:\s*[:$]?)\s*([0-9]+[.,][0-9]{2})/i);
  if (totalMatch) {
    const totalVal = parseFloat(totalMatch[1].replace(',', '.'));
    if (!isNaN(totalVal)) {
      result.total = totalVal;
      result.confidence += 15;
    }
  }

  const subtotalMatch = rawText.match(/SUBTOTAL(?:\s*[:$]?)\s*([0-9]+[.,][0-9]{2})/i);
  if (subtotalMatch) {
    const subVal = parseFloat(subtotalMatch[1].replace(',', '.'));
    if (!isNaN(subVal)) {
      result.subtotal = subVal;
    }
  }

  const ivaMatch = rawText.match(/I\.?V\.?A\.?(?:\s*(?:15%|12%|0%))?(?:\s*[:$]?)\s*([0-9]+[.,][0-9]{2})/i);
  if (ivaMatch) {
    const ivaVal = parseFloat(ivaMatch[1].replace(',', '.'));
    if (!isNaN(ivaVal)) {
      result.iva = ivaVal;
    }
  }

  // Ajustes de IVA 15% (Ecuador vigente)
  if (result.total > 0 && result.subtotal === 0) {
    result.subtotal = +(result.total / 1.15).toFixed(2);
    result.iva = +(result.total - result.subtotal).toFixed(2);
  } else if (result.subtotal > 0 && result.total === 0) {
    result.iva = +(result.subtotal * 0.15).toFixed(2);
    result.total = +(result.subtotal + result.iva).toFixed(2);
  }

  // 5. Extraer Fecha de Emisión (DD/MM/AAAA o YYYY-MM-DD)
  const dateMatch = rawText.match(/\b(\d{2})[/.-](\d{2})[/.-](\d{4})\b/);
  if (dateMatch) {
    result.fechaEmision = `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}`;
    result.confidence += 10;
  }

  // 6. Razón social aproximada
  const razonMatch = rawText.match(/(?:RAZ[OÓ]N\s+SOCIAL|CLIENTE|EMISOR|SR\(A\)):?\s*([A-Z0-9\s.,&-]{4,40})/i);
  if (razonMatch) {
    result.razonSocial = razonMatch[1].trim();
  }

  return result;
}

/**
 * Convierte un File a DataURL base64 y comprime a tamaño móvil óptimo
 */
export async function compressImageForMobile(file: File, maxWidth = 1200, quality = 0.82): Promise<{ blob: Blob; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context no disponible'));
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);

        canvas.toBlob((blob) => {
          if (blob) {
            resolve({ blob, dataUrl });
          } else {
            reject(new Error('Fallo al comprimir imagen'));
          }
        }, 'image/jpeg', quality);
      };
      img.onerror = () => reject(new Error('Error cargando imagen'));
      img.src = e.target?.result as string;
    };
    reader.onerror = () => reject(new Error('Error leyendo archivo'));
    reader.readAsDataURL(file);
  });
}
