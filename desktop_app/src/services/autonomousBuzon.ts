/**
 * autonomousBuzon.ts — Motor Autónomo de Ingesta y Buzón Fiscal
 * Vigila y procesa comprobantes electrónicos (XML) y documentos digitalizados (PDF/JPG)
 * sin intervención humana, clasificándolos por empresa y generando asientos contables.
 */

import { parseXmlFiscal, type ComprobanteFiscalData } from './xmlFiscalParser'
import { generarAsientoDesdeComprobante, type GeneracionAsientoResultado } from './aiAccountingAgent'
import { db, type EmpresaEntity } from '../db/database'
import { getGeminiApiKey, consultarGemini } from './geminiAi'
import { asegurarPlanCuentas } from './planCuentasSeeder'
import { verificarRucFantasma } from './catastroSRI'

export interface ProcesoBuzonResultado {
  archivo: string
  ok: boolean
  tipoDoc?: string
  numeroComprobante?: string
  empresaNombre?: string
  total?: number
  asientoResultado?: GeneracionAsientoResultado
  asientoEstado?: 'borrador' | 'asentado'
  alertaFantasma?: string
  error?: string
  fechaProceso: string
}

const LLAVE_PILOTO_AUTO = 'maki_piloto_automatico_senior'

export function isPilotoAutomatico(): boolean {
  try {
    const val = localStorage.getItem(LLAVE_PILOTO_AUTO)
    // Por defecto habilitado para máxima autonomía, o lo que el usuario decida
    return val === null ? true : val === 'true'
  } catch {
    return true
  }
}

export function setPilotoAutomatico(activo: boolean): void {
  try {
    localStorage.setItem(LLAVE_PILOTO_AUTO, activo ? 'true' : 'false')
    window.dispatchEvent(new CustomEvent('maki_piloto_auto_changed', { detail: { activo } }))
  } catch (e) {
    console.warn('Error guardando preferencia de piloto automático:', e)
  }
}

/**
 * Procesa un archivo que ingresó al buzón fiscal autónomo
 */
export async function procesarArchivoBuzon(
  nombreArchivo: string,
  contenidoTexto: string,
  empresaPreseleccionadaId?: string
): Promise<ProcesoBuzonResultado> {
  const fechaProceso = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  const lower = nombreArchivo.toLowerCase()

  try {
    let comprobante: ComprobanteFiscalData | null = null

    // 1. Si es archivo XML (SRI o SUNAT)
    if (lower.endsWith('.xml')) {
      comprobante = parseXmlFiscal(contenidoTexto)
      if (!comprobante) {
        return {
          archivo: nombreArchivo,
          ok: false,
          error: 'El archivo XML no corresponde a una estructura valida del SRI o SUNAT.',
          fechaProceso,
        }
      }
    }
    // 2. Si es PDF o imagen — intentar OCR con Gemini Vision, luego heuristica
    else if (lower.endsWith('.pdf') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.png')) {
      const apiKey = getGeminiApiKey()
      let textoOCR = contenidoTexto

      if (apiKey && contenidoTexto.length < 500) {
        // Archivo probablemente binario leido como texto, pedir a Gemini que extraiga datos
        try {
          const prompt = `Eres un asistente contable. Analiza la siguiente factura o comprobante fiscal y extrae en JSON: 
{ "ruc": "...", "razonSocial": "...", "numeroComprobante": "XXX-XXX-XXXXXXXXX", "fecha": "YYYY-MM-DD", "subtotal": 0.00, "iva": 0.00, "total": 0.00, "descripcion": "..." }.
Contenido: ${contenidoTexto.slice(0, 2000)}`
          const res = await consultarGemini(prompt, apiKey)
          textoOCR = res.respuesta || contenidoTexto
        } catch (e) {
          console.warn('[autonomousBuzon] Gemini Vision fallback a heuristica:', e)
        }
      }
      // Extraccion heuristica de metadatos de factura (usa textoOCR si Gemini respondio)
      const textoAnalizar = textoOCR || contenidoTexto
      const rucMatch = textoAnalizar.match(/(?:RUC|NIT)[\s:]*([0-9]{10,13})/i)
      const totalMatch = textoAnalizar.match(/(?:TOTAL|IMPORTE TOTAL|A PAGAR)[\s:$]*([0-9]+[.,][0-9]{2})/i)
      const compMatch = textoAnalizar.match(/([0-9]{3}-[0-9]{3}-[0-9]{9})/i)
      const razonMatch = textoAnalizar.match(/(?:RAZON SOCIAL|EMPRESA|PROVEEDOR)[:\s]+([A-Z][A-Z0-9 .,-]{3,40})/i)

      const totalVal = totalMatch ? parseFloat(totalMatch[1].replace(',', '.')) : 100
      const subtotalVal = Math.round((totalVal / 1.15) * 100) / 100
      const ivaVal = Math.round((totalVal - subtotalVal) * 100) / 100

      comprobante = {
        tipoDoc: 'factura',
        numeroComprobante: compMatch ? compMatch[1] : `DOC-${Date.now().toString().slice(-6)}`,
        fechaEmision: new Date().toISOString().split('T')[0],
        emisor: {
          ruc: rucMatch ? rucMatch[1] : '0999999999001',
          razonSocial: razonMatch ? razonMatch[1].trim() : 'PROVEEDOR IDENTIFICADO POR OCR',
        },
        receptor: { identificacion: '', razonSocial: '' },
        totales: {
          subtotalSinImpuestos: subtotalVal,
          subtotal0: 0,
          subtotalGravado: subtotalVal,
          porcentajeIva: 15,
          ivaTotal: ivaVal,
          descuentoTotal: 0,
          propina: 0,
          importeTotal: totalVal,
        },
        detalles: [{ descripcion: 'CONSUMO / GASTO SEGUN COMPROBANTE', cantidad: 1, precioUnitario: subtotalVal, subtotal: subtotalVal }],
        moneda: 'USD',
        pais: 'ecuador',
      }
    } else {
      // Texto plano generico
      const rucMatch = contenidoTexto.match(/(?:RUC|NIT)[\s:]*([0-9]{10,13})/i)
      const totalMatch = contenidoTexto.match(/(?:TOTAL|IMPORTE TOTAL|A PAGAR)[\s:$]*([0-9]+[.,][0-9]{2})/i)
      const compMatch = contenidoTexto.match(/([0-9]{3}-[0-9]{3}-[0-9]{9})/i)
      const totalVal = totalMatch ? parseFloat(totalMatch[1].replace(',', '.')) : 100
      const subtotalVal = Math.round((totalVal / 1.15) * 100) / 100
      const ivaVal = Math.round((totalVal - subtotalVal) * 100) / 100
      comprobante = {
        tipoDoc: 'factura',
        numeroComprobante: compMatch ? compMatch[1] : `TXT-${Date.now().toString().slice(-6)}`,
        fechaEmision: new Date().toISOString().split('T')[0],
        emisor: { ruc: rucMatch ? rucMatch[1] : '0999999999001', razonSocial: 'PROVEEDOR TEXTO PLANO' },
        receptor: { identificacion: '', razonSocial: '' },
        totales: { subtotalSinImpuestos: subtotalVal, subtotal0: 0, subtotalGravado: subtotalVal, porcentajeIva: 15, ivaTotal: ivaVal, descuentoTotal: 0, propina: 0, importeTotal: totalVal },
        detalles: [{ descripcion: 'GASTO SEGUN DOCUMENTO', cantidad: 1, precioUnitario: subtotalVal, subtotal: subtotalVal }],
        moneda: 'USD',
        pais: 'ecuador',
      }
    }

    // 3. Identificar la empresa correspondiente en la base de datos
    const empresas: EmpresaEntity[] = await db.empresas.toArray()
    let empresaAsignada: EmpresaEntity | undefined

    if (empresaPreseleccionadaId) {
      empresaAsignada = empresas.find(e => String(e.id) === String(empresaPreseleccionadaId))
    }

    if (!empresaAsignada) {
      // Buscar coincidencia por RUC en receptor o emisor
      const rucReceptor = comprobante.receptor.identificacion
      const rucEmisor = comprobante.emisor.ruc
      empresaAsignada = empresas.find(e => e.ruc === rucReceptor || e.ruc === rucEmisor)
    }

    // Si no encuentra empresa, asignar la primera activa o empresa por defecto
    if (!empresaAsignada && empresas.length > 0) {
      empresaAsignada = empresas[0]
    }

    const empresaId = String(empresaAsignada?.id || '1')
    const rucEmpresa = empresaAsignada?.ruc || '0000000000001'

    // 4. Asegurar que la empresa tenga su plan de cuentas antes de generar el asiento
    await asegurarPlanCuentas(empresaId)

    // 4.5. Auditoría Preventiva del Escudo Anti-Empresas Fantasmas SRI
    const rucProveedor = comprobante.emisor.ruc
    const fantasmaDetectada = verificarRucFantasma(rucProveedor)
    const esFantasma = fantasmaDetectada !== null
    let alertaFantasmaMsg = ''

    if (esFantasma) {
      alertaFantasmaMsg = `🚨 ALERTA ROJA SRI: El proveedor RUC ${rucProveedor} (${fantasmaDetectada?.razonSocial}) figura en el Catastro Oficial de Empresas Fantasmas del SRI. Factura bloqueada: No deducible para Impuesto a la Renta ni Crédito Tributario de IVA.`
      console.warn(`[autonomousBuzon] ${alertaFantasmaMsg}`)
    }

    // 5. Generar el asiento contable en partida doble automaticamente
    // REGLA FISCAL SENIOR: Si el proveedor es fantasma, NUNCA se auto-asienta, se fuerza a borrador con advertencia
    const autoAsentar = isPilotoAutomatico() && !esFantasma
    const asientoRes = await generarAsientoDesdeComprobante(comprobante, empresaId, rucEmpresa, autoAsentar)

    const estadoFinal: 'asentado' | 'borrador' = (autoAsentar && asientoRes.ok) ? 'asentado' : 'borrador'

    // Si es fantasma, actualizar descripción del asiento para alertar al contador
    if (esFantasma && asientoRes.asiento?.id) {
      try {
        await db.asientosContables.update(asientoRes.asiento.id, {
          descripcion: `🚨 BLOQUEADO SRI (FANTASMA): ${comprobante.emisor.razonSocial} (RUC: ${rucProveedor}) - No Deducible`
        })
      } catch (e) {
        console.warn('[autonomousBuzon] Error actualizando alerta en asiento:', e)
      }
    }

    const resultado: ProcesoBuzonResultado = {
      archivo: nombreArchivo,
      ok: asientoRes.ok,
      tipoDoc: comprobante.tipoDoc.toUpperCase(),
      numeroComprobante: comprobante.numeroComprobante,
      empresaNombre: empresaAsignada?.nombre || 'Empresa Principal',
      total: comprobante.totales.importeTotal,
      asientoResultado: asientoRes,
      asientoEstado: estadoFinal,
      alertaFantasma: esFantasma ? alertaFantasmaMsg : undefined,
      fechaProceso,
    }

    // Disparar evento para que la interfaz y el panel del Agente Senior se actualicen en vivo
    window.dispatchEvent(new CustomEvent('maki_buzon_procesado', { detail: resultado }))
    if (estadoFinal === 'asentado') {
      window.dispatchEvent(new CustomEvent('maki_db_reload', { detail: { source: 'piloto_automatico' } }))
    }

    return resultado
  } catch (err: any) {
    console.error('[autonomousBuzon] Error procesando archivo:', err)
    return {
      archivo: nombreArchivo,
      ok: false,
      error: err.message || 'Error inesperado durante el procesamiento.',
      fechaProceso,
    }
  }
}
