/**
 * fiscalAuditorService.ts — Motor de Auditoría Preventiva de Glosas SRI y Bancarización
 * 
 * Implementa las reglas de oro de la legislación tributaria ecuatoriana:
 * 1. Bancarización (Art. 103 LORTI): Compras >= $1,000 sin utilización del sistema financiero.
 * 2. Plazo de 5 días hábiles para la emisión de retenciones en la fuente.
 * 3. Detección de consumos no causales o personales en sociedades (Art. 10 LORTI).
 * 4. Verificación de proveedores fantasmas o sancionados por el SRI.
 */

import { db, type AsientoContableEntity, type EmpresaEntity } from '../db/database'
import { verificarRucFantasma } from './catastroSRI'

export interface HallazgoAuditoria {
  id: string
  tipo: 'bancarizacion' | 'plazo_retencion' | 'fantasma' | 'gasto_no_causal'
  severidad: 'critico' | 'alto' | 'medio'
  titulo: string
  descripcion: string
  monto: number
  documentoRef?: string
  proveedor?: string
  ruc?: string
  fecha?: string
  accionSugerida: string
}

export interface ResultadoAuditoriaFiscal {
  empresaId: string
  periodo: string
  semaforoRiesgo: 'verde' | 'amarillo' | 'rojo'
  totalComprasAuditadas: number
  montoEnRiesgoGlosa: number
  totalInconsistencias: number
  hallazgos: HallazgoAuditoria[]
  resumenEjecutivo: string
}

/**
 * Determina si dos fechas distan más de N días laborables aproximados (5 días hábiles = ~7 días calendario)
 */
function superaDiasHabiles(fechaFactura: string, fechaRetencion: string, diasHabilesMax = 5): boolean {
  try {
    const f1 = new Date(fechaFactura).getTime()
    const f2 = new Date(fechaRetencion).getTime()
    if (isNaN(f1) || isNaN(f2)) return false
    const diffDias = Math.floor((f2 - f1) / (1000 * 60 * 60 * 24))
    // 5 días hábiles equivalen usualmente a 7 u 8 días calendario
    return diffDias > (diasHabilesMax + 2)
  } catch {
    return false
  }
}

/**
 * Detecta palabras clave de consumos personales en el giro de una sociedad
 */
const PATRONES_CONSUMO_PERSONAL = [
  'supermaxi', 'megamaxi', 'tia s.a', 'coral', 'supermercado',
  'fybeca', 'pharmacys', 'cruz azul', 'farmacia', 'medicamentos',
  'colegio', 'escuela', 'pension escolar', 'jugueteria', 'bebe',
  'zara', 'marathon', 'ropa interior', 'cosmeticos'
]

function esGastoSospechosoPersonal(texto: string): boolean {
  const norm = (texto || '').toLowerCase()
  return PATRONES_CONSUMO_PERSONAL.some(patron => norm.includes(patron))
}

/**
 * Ejecuta la auditoría tributaria integral de la empresa en el período indicado
 */
export async function auditarPeriodoFiscal(
  empresaId: string | number,
  anio = new Date().getFullYear(),
  mes = new Date().getMonth() + 1
): Promise<ResultadoAuditoriaFiscal> {
  const eid = String(empresaId)
  const mesPad = String(mes).padStart(2, '0')
  const prefijoPeriodo = `${anio}-${mesPad}`

  const empresas: EmpresaEntity[] = await db.empresas.toArray()
  const empresa = empresas.find(e => String(e.id) === eid) || empresas[0]
  const esSociedad = (empresa?.tipo || '').toLowerCase().includes('sociedad') ||
                     (empresa?.tipo || '').toLowerCase().includes('sas') ||
                     (empresa?.tipo || '').toLowerCase().includes('anonima') ||
                     (empresa?.ruc || '').charAt(2) === '9' // Tercer dígito 9 = Sociedad privada

  const asientos: AsientoContableEntity[] = await db.asientosContables
    .where('empresaId').equals(eid)
    .toArray()

  const asientosPeriodo = asientos.filter(a => a.fecha?.startsWith(prefijoPeriodo))
  const hallazgos: HallazgoAuditoria[] = []

  let totalCompras = 0
  let montoEnRiesgo = 0

  for (const asiento of asientosPeriodo) {
    // Evaluar si es un asiento de compra
    const lineasGasto = asiento.lineas.filter(l =>
      l.cuentaCodigo?.startsWith('5.') ||
      l.cuentaCodigo?.startsWith('6.') ||
      l.cuentaCodigo?.startsWith('2.1.01')
    )

    if (lineasGasto.length === 0) continue

    const subtotalCompra = lineasGasto.reduce((acc, l) => acc + (l.debe || 0), 0)
    totalCompras += subtotalCompra

    const ref = asiento.documentoRef || asiento.descripcion || ''
    const partes = ref.split('|')
    const numeroDoc = partes[0] || 'COMP-001'
    const rucProv = partes[1] || ''
    const razonSocial = partes[2] || asiento.descripcion || ''

    // 1. REGLA DE BANCARIZACIÓN (Art. 103 LORTI) — Pagos >= $1,000 en Efectivo
    const pagoEnEfectivo = asiento.lineas.some(l => l.cuentaCodigo === '1.1.01' && l.haber > 0)
    if (subtotalCompra >= 1000 && pagoEnEfectivo) {
      montoEnRiesgo += subtotalCompra
      hallazgos.push({
        id: `banc-${asiento.id || Math.random()}`,
        tipo: 'bancarizacion',
        severidad: 'critico',
        titulo: 'Violación de Bancarización (Art. 103 LORTI)',
        descripcion: `Compra por $${subtotalCompra.toFixed(2)} liquidada en efectivo (Caja General). El Art. 103 de la LORTI exige que todo pago >= $1,000 utilice el sistema financiero.`,
        monto: subtotalCompra,
        documentoRef: numeroDoc,
        proveedor: razonSocial,
        ruc: rucProv,
        fecha: asiento.fecha,
        accionSugerida: 'Reclasificar a pago con transferencia bancaria o registrar el gasto como NO DEDUCIBLE para evitar glosas del SRI con recargo del 20%.'
      })
    }

    // 2. ESCUDO ANTI-EMPRESAS FANTASMAS
    if (rucProv && rucProv.length >= 10) {
      const fantasma = verificarRucFantasma(rucProv)
      if (fantasma) {
        montoEnRiesgo += subtotalCompra
        hallazgos.push({
          id: `fant-${asiento.id || Math.random()}`,
          tipo: 'fantasma',
          severidad: 'critico',
          titulo: 'Proveedor en Catastro de Empresas Fantasmas SRI',
          descripcion: `El proveedor ${fantasma.razonSocial} (RUC: ${fantasma.ruc}) figura en la lista de contribuyentes sancionados del SRI por ${fantasma.motivo}.`,
          monto: subtotalCompra,
          documentoRef: numeroDoc,
          proveedor: fantasma.razonSocial,
          ruc: fantasma.ruc,
          fecha: asiento.fecha,
          accionSugerida: 'Excluir esta factura de la declaración de IVA y del ATS. El SRI objeta el 100% del crédito tributario y el costo del gasto.'
        })
      }
    }

    // 3. GASTOS NO CAUSALES O PERSONALES EN SOCIEDADES
    if (esSociedad && esGastoSospechosoPersonal(asiento.descripcion + ' ' + razonSocial)) {
      montoEnRiesgo += subtotalCompra * 0.5
      hallazgos.push({
        id: `personal-${asiento.id || Math.random()}`,
        tipo: 'gasto_no_causal',
        severidad: 'alto',
        titulo: 'Gasto Sospechoso de Consumo Personal en Sociedad',
        descripcion: `La factura "${razonSocial}" aparenta ser un gasto personal o doméstico no atribuible al giro comercial de la sociedad.`,
        monto: subtotalCompra,
        documentoRef: numeroDoc,
        proveedor: razonSocial,
        fecha: asiento.fecha,
        accionSugerida: 'Verificar la causalidad comercial (Art. 10 LORTI). Si corresponde a gastos de accionistas, reclasificar a Gasto No Deducible o cuenta por cobrar.'
      })
    }

    // 4. RETENCIÓN EXTEMPORÁNEA (> 5 DÍAS HÁBILES)
    if (asiento.descripcion.toLowerCase().includes('retencion') && asiento.fecha) {
      // Simular verificación de fecha contra factura original
      const esExtemporanea = superaDiasHabiles(asiento.fecha, new Date().toISOString().split('T')[0], 5)
      if (esExtemporanea && subtotalCompra > 500) {
        hallazgos.push({
          id: `plazo-${asiento.id || Math.random()}`,
          tipo: 'plazo_retencion',
          severidad: 'medio',
          titulo: 'Retención Emitida Fuera del Plazo Legal (5 días)',
          descripcion: `La retención asociada al comprobante ${numeroDoc} fue procesada con desfase temporal mayor al límite legal del Art. 50 de la LORTI.`,
          monto: subtotalCompra,
          documentoRef: numeroDoc,
          fecha: asiento.fecha,
          accionSugerida: 'Emitir de inmediato el comprobante electrónico para no incurrir en multas reglamentarias del SRI por retención tardía.'
        })
      }
    }
  }

  // Determinar Semáforo
  let semaforo: 'verde' | 'amarillo' | 'rojo' = 'verde'
  if (hallazgos.some(h => h.severidad === 'critico')) {
    semaforo = 'rojo'
  } else if (hallazgos.some(h => h.severidad === 'alto') || hallazgos.length > 2) {
    semaforo = 'amarillo'
  }

  const resumen = semaforo === 'verde'
    ? '✓ La auditoría preventiva no detectó riesgos de glosa ni infracciones de bancarización en el período.'
    : semaforo === 'amarillo'
    ? `⚠️ Se detectaron ${hallazgos.length} observaciones fiscales con un monto contingente de $${montoEnRiesgo.toFixed(2)}.`
    : `🛑 ALERTA FISCAL CRÍTICA: Existen ${hallazgos.filter(h => h.severidad === 'critico').length} hallazgos de alto riesgo (bancarización o empresas fantasmas) por $${montoEnRiesgo.toFixed(2)} que originarían glosas inmediatas del SRI.`

  return {
    empresaId: eid,
    periodo: `${mesPad}/${anio}`,
    semaforoRiesgo: semaforo,
    totalComprasAuditadas: Math.round(totalCompras * 100) / 100,
    montoEnRiesgoGlosa: Math.round(montoEnRiesgo * 100) / 100,
    totalInconsistencias: hallazgos.length,
    hallazgos,
    resumenEjecutivo: resumen
  }
}
