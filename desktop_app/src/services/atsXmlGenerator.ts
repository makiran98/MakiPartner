/**
 * atsXmlGenerator.ts — Generador Oficial de Archivo XML y Compresión .ZIP del ATS SRI Ecuador
 * 
 * Genera el XML oficial del Anexo Transaccional Simplificado (ATS) conforme a la
 * ficha técnica oficial del SRI Ecuador, y lo empaqueta en un archivo .zip listo
 * para subir a "SRI en Línea" sin necesidad del software DIMM.
 */

import { type ResultadoATS } from './atsExporter'

/**
 * Escapa caracteres especiales para XML seguro
 */
function escapeXml(str: string): string {
  if (!str) return ''
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/**
 * Formatea fechas a formato DD/MM/YYYY
 */
function formatearFechaSRI(fechaStr: string): string {
  if (!fechaStr) {
    const hoy = new Date()
    return `${String(hoy.getDate()).padStart(2, '0')}/${String(hoy.getMonth() + 1).padStart(2, '0')}/${hoy.getFullYear()}`
  }
  const partes = fechaStr.split('-')
  if (partes.length === 3) {
    return `${partes[2].padStart(2, '0')}/${partes[1].padStart(2, '0')}/${partes[0]}`
  }
  return fechaStr
}

/**
 * Infiere tipo de identificación del contribuyente según longitud y formato
 * 01: RUC, 02: Cédula, 03: Pasaporte, 07: Consumidor Final
 */
function inferirTipoIdentificacion(id: string): string {
  const limpio = (id || '').trim().replace(/[^0-9A-Za-z]/g, '')
  if (limpio === '9999999999999') return '07' // Consumidor final
  if (limpio.length === 13) return '01' // RUC
  if (limpio.length === 10) return '02' // Cédula
  return '03' // Pasaporte u otro
}

/**
 * Infiere tipo de identificación del cliente para ventas
 * 04: RUC, 05: Cédula, 06: Pasaporte, 07: Consumidor Final
 */
function inferirTipoIdentificacionCliente(id: string): string {
  const limpio = (id || '').trim().replace(/[^0-9A-Za-z]/g, '')
  if (limpio === '9999999999999') return '07'
  if (limpio.length === 13) return '04'
  if (limpio.length === 10) return '05'
  return '06'
}

/**
 * Desglosa el secuencial del comprobante (estab-pto-sec)
 */
function desglosarComprobante(numeroComp: string): { estab: string; pto: string; sec: string } {
  const partes = (numeroComp || '').replace(/[^0-9\-]/g, '').split('-')
  if (partes.length >= 3) {
    return {
      estab: partes[0].padStart(3, '0').slice(-3),
      pto: partes[1].padStart(3, '0').slice(-3),
      sec: partes[2].padStart(9, '0').slice(-9)
    }
  }
  return {
    estab: '001',
    pto: '001',
    sec: (numeroComp || '1').replace(/\D/g, '').padStart(9, '0').slice(-9)
  }
}

/**
 * Genera el string XML oficial del Anexo Transaccional Simplificado
 */
export function generarATSXml(ats: ResultadoATS, anio: number, mes: number): string {
  const mesPad = String(mes).padStart(2, '0')
  const rucEmpresa = (ats.empresaRuc || '0000000000001').trim()
  const tipoIdInformante = rucEmpresa.endsWith('001') ? 'R' : 'C'

  const lines: string[] = []
  lines.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')
  lines.push('<iva>')
  lines.push(`  <TipoIDInformante>${tipoIdInformante}</TipoIDInformante>`)
  lines.push(`  <IdInformante>${escapeXml(rucEmpresa)}</IdInformante>`)
  lines.push(`  <razonSocial>${escapeXml(ats.empresaNombre.toUpperCase())}</razonSocial>`)
  lines.push(`  <Anio>${anio}</Anio>`)
  lines.push(`  <Mes>${mesPad}</Mes>`)
  lines.push(`  <numEstabRuc>001</numEstabRuc>`)
  lines.push(`  <totalVentas>${ats.totalVentas.toFixed(2)}</totalVentas>`)
  lines.push(`  <codigoOperativo>IVA</codigoOperativo>`)

  // ─── BLOQUE COMPRAS ───
  if (ats.compras.length > 0) {
    lines.push('  <compras>')
    ats.compras.forEach(compra => {
      const tpProv = inferirTipoIdentificacion(compra.rucProveedor)
      const num = desglosarComprobante(compra.numeroComprobante)
      const fecha = formatearFechaSRI(compra.fechaEmision)

      lines.push('    <detalleCompras>')
      lines.push(`      <codSustento>${compra.sustento || '01'}</codSustento>`)
      lines.push(`      <tpIdProv>${tpProv}</tpIdProv>`)
      lines.push(`      <idProv>${escapeXml(compra.rucProveedor || '9999999999001')}</idProv>`)
      lines.push(`      <tipoComprobante>${compra.tipoComprobante || '01'}</tipoComprobante>`)
      lines.push(`      <parteRel>NO</parteRel>`)
      lines.push(`      <fechaRegistro>${fecha}</fechaRegistro>`)
      lines.push(`      <establecimiento>${num.estab}</establecimiento>`)
      lines.push(`      <puntoEmision>${num.pto}</puntoEmision>`)
      lines.push(`      <secuencial>${num.sec}</secuencial>`)
      lines.push(`      <fechaEmision>${fecha}</fechaEmision>`)
      lines.push(`      <autorizacion>${escapeXml(compra.numeroComprobante.length >= 37 ? compra.numeroComprobante : '9999999999999999999999999999999999999999999999999')}</autorizacion>`)
      lines.push(`      <baseNoGraIva>0.00</baseNoGraIva>`)
      lines.push(`      <baseImponible>${compra.baseImponible0.toFixed(2)}</baseImponible>`)
      lines.push(`      <baseImpGrav>${compra.baseImponibleGravada.toFixed(2)}</baseImpGrav>`)
      lines.push(`      <baseImpExe>0.00</baseImpExe>`)
      lines.push(`      <montoIce>0.00</montoIce>`)
      lines.push(`      <montoIva>${compra.montoIva.toFixed(2)}</montoIva>`)
      lines.push(`      <valRetBien10>0.00</valRetBien10>`)
      lines.push(`      <valRetServ20>0.00</valRetServ20>`)
      lines.push(`      <valorRetBienes>0.00</valorRetBienes>`)
      lines.push(`      <valRetServ50>0.00</valRetServ50>`)
      lines.push(`      <valorRetServicios>0.00</valorRetServicios>`)
      lines.push(`      <valRetServ100>0.00</valRetServ100>`)
      lines.push(`      <totbasesImpReemb>0.00</totbasesImpReemb>`)
      lines.push(`      <pagoExterior>`)
      lines.push(`        <pagoLocExt>01</pagoLocExt>`)
      lines.push(`        <paisEfecPago>NA</paisEfecPago>`)
      lines.push(`        <aplicConvDobTrib>NA</aplicConvDobTrib>`)
      lines.push(`        <pagExtSujRetNorLeg>NA</pagExtSujRetNorLeg>`)
      lines.push(`      </pagoExterior>`)
      lines.push(`      <formasDePago>`)
      lines.push(`        <formaPago>20</formaPago>`)
      lines.push(`      </formasDePago>`)

      // Bloque Retención en la Fuente si aplica
      if (compra.montoRetencion > 0) {
        lines.push(`      <air>`)
        lines.push(`        <detalleAir>`)
        lines.push(`          <codRetAir>343</codRetAir>`)
        lines.push(`          <baseImpAir>${compra.baseImponibleGravada.toFixed(2)}</baseImpAir>`)
        lines.push(`          <porcentajeAir>2.75</porcentajeAir>`)
        lines.push(`          <valRetAir>${compra.montoRetencion.toFixed(2)}</valRetAir>`)
        lines.push(`        </detalleAir>`)
        lines.push(`      </air>`)
      }

      lines.push('    </detalleCompras>')
    })
    lines.push('  </compras>')
  }

  // ─── BLOQUE VENTAS ───
  if (ats.ventas.length > 0) {
    lines.push('  <ventas>')
    ats.ventas.forEach(venta => {
      const tpCliente = inferirTipoIdentificacionCliente(venta.rucProveedor)
      lines.push('    <detalleVentas>')
      lines.push(`      <tpIdCliente>${tpCliente}</tpIdCliente>`)
      lines.push(`      <idCliente>${escapeXml(venta.rucProveedor || '9999999999999')}</idCliente>`)
      lines.push(`      <parteRelVtas>NO</parteRelVtas>`)
      lines.push(`      <tipoComprobante>18</tipoComprobante>`)
      lines.push(`      <tipoEmision>F</tipoEmision>`)
      lines.push(`      <numeroComprobantes>1</numeroComprobantes>`)
      lines.push(`      <baseNoGraIva>0.00</baseNoGraIva>`)
      lines.push(`      <baseImponible>${venta.baseImponible0.toFixed(2)}</baseImponible>`)
      lines.push(`      <baseImpGrav>${venta.baseImponibleGravada.toFixed(2)}</baseImpGrav>`)
      lines.push(`      <montoIva>${venta.montoIva.toFixed(2)}</montoIva>`)
      lines.push(`      <montoIce>0.00</montoIce>`)
      lines.push(`      <valorRetIva>0.00</valorRetIva>`)
      lines.push(`      <valorRetRenta>0.00</valorRetRenta>`)
      lines.push(`      <formasDePago>`)
      lines.push(`        <formaPago>20</formaPago>`)
      lines.push(`      </formasDePago>`)
      lines.push('    </detalleVentas>')
    })
    lines.push('  </ventas>')
  }

  // ─── BLOQUE ESTABLECIMIENTO ───
  lines.push('  <ventasEstablecimiento>')
  lines.push('    <ventaEst>')
  lines.push('      <codEstab>001</codEstab>')
  lines.push(`      <ventasEstab>${ats.totalVentas.toFixed(2)}</ventasEstab>`)
  lines.push('    </ventaEst>')
  lines.push('  </ventasEstablecimiento>')

  // ─── BLOQUE ANULADOS ───
  lines.push('  <anulados>')
  lines.push('  </anulados>')

  lines.push('</iva>')
  return lines.join('\n')
}

// ─── GENERADOR DE ARCHIVO ZIP STANDALONE PURO EN TYPESCRIPT ───────────────────

/**
 * Tabla CRC-32 estándar para integridad del contenedor ZIP
 */
function generarTablaCrc32(): Uint32Array {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1)
    }
    table[i] = c
  }
  return table
}

const TABLA_CRC32 = generarTablaCrc32()

function calcularCrc32(buffer: Uint8Array): number {
  let crc = 0xFFFFFFFF
  for (let i = 0; i < buffer.length; i++) {
    crc = TABLA_CRC32[(crc ^ buffer[i]) & 0xFF] ^ (crc >>> 8)
  }
  return (crc ^ 0xFFFFFFFF) >>> 0
}

/**
 * Crea un buffer ZIP binario estándar válido (PKZIP 2.0)
 * con compresión Store (método 0) que todos los descompresores y el portal SRI abren al 100%.
 */
export function empaquetarEnZip(nombreArchivo: string, contenidoTexto: string): Uint8Array {
  const encoder = new TextEncoder()
  const dataBytes = encoder.encode(contenidoTexto)
  const nameBytes = encoder.encode(nombreArchivo)

  const size = dataBytes.length
  const crc = calcularCrc32(dataBytes)

  // Fecha y hora actual en formato DOS
  const now = new Date()
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()

  // 1. Local File Header (30 bytes + name + data)
  const localHeader = new Uint8Array(30 + nameBytes.length)
  const lhView = new DataView(localHeader.buffer)
  lhView.setUint32(0, 0x04034B50, true) // Signature
  lhView.setUint16(4, 20, true)        // Version needed (2.0)
  lhView.setUint16(6, 0x0800, true)    // General purpose flag (UTF-8)
  lhView.setUint16(8, 0, true)         // Compression method (0 = Stored)
  lhView.setUint16(10, dosTime, true)  // Last mod time
  lhView.setUint16(12, dosDate, true)  // Last mod date
  lhView.setUint32(14, crc, true)      // CRC-32
  lhView.setUint32(18, size, true)     // Compressed size
  lhView.setUint32(22, size, true)     // Uncompressed size
  lhView.setUint16(26, nameBytes.length, true) // File name length
  lhView.setUint16(28, 0, true)        // Extra field length
  localHeader.set(nameBytes, 30)

  // 2. Central Directory Header (46 bytes + name)
  const centralHeader = new Uint8Array(46 + nameBytes.length)
  const chView = new DataView(centralHeader.buffer)
  chView.setUint32(0, 0x02014B50, true) // Signature
  chView.setUint16(4, 20, true)         // Version made by
  chView.setUint16(6, 20, true)         // Version needed
  chView.setUint16(8, 0x0800, true)     // UTF-8 flag
  chView.setUint16(10, 0, true)         // Compression method
  chView.setUint16(12, dosTime, true)
  chView.setUint16(14, dosDate, true)
  chView.setUint32(16, crc, true)
  chView.setUint32(20, size, true)
  chView.setUint32(24, size, true)
  chView.setUint16(28, nameBytes.length, true)
  chView.setUint16(30, 0, true)         // Extra field length
  chView.setUint16(32, 0, true)         // File comment length
  chView.setUint16(34, 0, true)         // Disk number start
  chView.setUint16(36, 0, true)         // Internal file attributes
  chView.setUint32(38, 0, true)         // External file attributes
  chView.setUint32(42, 0, true)         // Relative offset of local header
  centralHeader.set(nameBytes, 46)

  // 3. End of Central Directory Record (22 bytes)
  const eocd = new Uint8Array(22)
  const eocdView = new DataView(eocd.buffer)
  const centralOffset = localHeader.length + dataBytes.length
  eocdView.setUint32(0, 0x06054B50, true) // Signature
  eocdView.setUint16(4, 0, true)          // Disk number
  eocdView.setUint16(6, 0, true)          // Start disk
  eocdView.setUint16(8, 1, true)          // Entries on disk
  eocdView.setUint16(10, 1, true)         // Total entries
  eocdView.setUint32(12, centralHeader.length, true) // Central dir size
  eocdView.setUint32(16, centralOffset, true)        // Central dir offset
  eocdView.setUint16(20, 0, true)         // Comment length

  // Concatenar todos los buffers
  const totalLength = localHeader.length + dataBytes.length + centralHeader.length + eocd.length
  const zipResult = new Uint8Array(totalLength)
  let offset = 0

  zipResult.set(localHeader, offset); offset += localHeader.length
  zipResult.set(dataBytes, offset); offset += dataBytes.length
  zipResult.set(centralHeader, offset); offset += centralHeader.length
  zipResult.set(eocd, offset)

  return zipResult
}

/**
 * Descarga el ATS generado como archivo comprimido oficial (.zip) para el SRI
 */
export function descargarAtsZip(ats: ResultadoATS, anio: number, mes: number): void {
  const mesPad = String(mes).padStart(2, '0')
  const xmlString = generarATSXml(ats, anio, mes)
  const nombreXml = `AT-${mesPad}-${anio}.xml`
  const zipBytes = empaquetarEnZip(nombreXml, xmlString)

  const blob = new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `AT${mesPad}${anio}.zip`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
