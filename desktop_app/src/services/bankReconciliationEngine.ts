export interface MovimientoParaConciliar {
  fechaRaw: string
  fechaTime: number
  montoNum: number
  desc: string
  comprobante: string
  esGastoBancario?: boolean
}

export interface ResultadoConciliacion {
  id: string
  comprobanteBanco: string
  comprobanteContable: string
  fechaBanco: string
  fechaContable: string
  descripcion: string
  monto: number
  estado: 'perfecto' | 'parcial' | 'no_registrado'
  detalles: string
  esGastoBancario?: boolean
}

export interface OpcionesConciliacion {
  toleranciaDias?: number
  toleranciaMonto?: number
}

export function conciliarMovimientos(
  movimientosBanco: MovimientoParaConciliar[],
  movimientosContables: MovimientoParaConciliar[],
  opciones: OpcionesConciliacion = {}
): ResultadoConciliacion[] {
  const toleranciaDias = Math.max(0, opciones.toleranciaDias ?? 3)
  const toleranciaMonto = Math.max(0, opciones.toleranciaMonto ?? 0.01)
  const resultados: ResultadoConciliacion[] = []
  const indicesContablesConciliados = new Set<number>()

  movimientosBanco.forEach((banco, indiceBanco) => {
    let mejorIndice = -1
    let mejorDiferenciaDias = Infinity
    let mejorDiferenciaMonto = Infinity
    let mejorPuntuacion = Infinity
    let mejoresIndices: number[] = []

    for (let indiceLibro = 0; indiceLibro < movimientosContables.length; indiceLibro++) {
      if (indicesContablesConciliados.has(indiceLibro)) continue

      const libro = movimientosContables[indiceLibro]
      const diferenciaMonto = Math.abs(Number(libro.montoNum) - Number(banco.montoNum))
      if (!Number.isFinite(diferenciaMonto) || diferenciaMonto > toleranciaMonto + 0.000001) continue

      const fechaBanco = Number(banco.fechaTime)
      const fechaLibro = Number(libro.fechaTime)
      if (!Number.isFinite(fechaBanco) || !Number.isFinite(fechaLibro) || !fechaBanco || !fechaLibro) continue

      // Los valores provienen de fechas normalizadas a medianoche; round evita errores de DST.
      const diferenciaDias = Math.round(Math.abs(fechaLibro - fechaBanco) / 86400000)
      if (diferenciaDias > toleranciaDias) continue

      const referenciaBanco = String(banco.comprobante || '').toUpperCase().trim()
      const referenciaLibro = String(libro.comprobante || '').toUpperCase().trim()
      const mismaReferencia = Boolean(
        referenciaBanco &&
        referenciaLibro &&
        referenciaBanco !== '---' &&
        referenciaLibro !== '---' &&
        referenciaBanco === referenciaLibro
      )

      const puntuacion = diferenciaDias * 100 + diferenciaMonto * 10 - (mismaReferencia ? 1000 : 0)
      if (puntuacion < mejorPuntuacion - 0.000001) {
        mejorIndice = indiceLibro
        mejorDiferenciaDias = diferenciaDias
        mejorDiferenciaMonto = diferenciaMonto
        mejorPuntuacion = puntuacion
        mejoresIndices = [indiceLibro]
      } else if (Math.abs(puntuacion - mejorPuntuacion) <= 0.000001) {
        mejoresIndices.push(indiceLibro)
      }
    }

    const comprobanteBanco = banco.comprobante && banco.comprobante !== '---'
      ? banco.comprobante
      : 'L' + (indiceBanco + 1)

    if (mejoresIndices.length > 1) {
      // Si dos o más líneas tienen la misma puntuación no se debe elegir
      // arbitrariamente una: podría vincular pagos distintos del mismo importe.
      resultados.push({
        id: 'B' + indiceBanco,
        comprobanteBanco,
        comprobanteContable: '---',
        fechaBanco: banco.fechaRaw,
        fechaContable: '---',
        descripcion: banco.desc,
        monto: banco.montoNum,
        estado: 'no_registrado',
        detalles: `Coincidencia ambigua: ${mejoresIndices.length} movimientos contables tienen la misma fecha, importe y prioridad. Requiere revisión manual.`
      })
    } else if (mejorIndice >= 0) {
      indicesContablesConciliados.add(mejorIndice)
      const libro = movimientosContables[mejorIndice]
      const referenciaBanco = String(banco.comprobante || '').toUpperCase().trim()
      const referenciaLibro = String(libro.comprobante || '').toUpperCase().trim()
      const mismaReferencia = Boolean(
        referenciaBanco &&
        referenciaLibro &&
        referenciaBanco !== '---' &&
        referenciaLibro !== '---' &&
        referenciaBanco === referenciaLibro
      )
      const coincidenciaExacta =
        mejorDiferenciaDias === 0 &&
        mejorDiferenciaMonto < 0.005 &&
        mismaReferencia

      resultados.push({
        id: 'B' + indiceBanco,
        comprobanteBanco,
        comprobanteContable: libro.comprobante || 'ASIENTO',
        fechaBanco: banco.fechaRaw,
        fechaContable: libro.fechaRaw,
        descripcion: banco.desc,
        monto: banco.montoNum,
        estado: coincidenciaExacta ? 'perfecto' : 'parcial',
        detalles: coincidenciaExacta
          ? 'Coincidencia exacta de fecha, importe y referencia'
          : 'Coincidencia parcial: diferencia de ' + mejorDiferenciaDias +
            ' día(s) y 
      const descripcionNormalizada = String(banco.desc || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      let observacion = 'Movimiento presente solo en el banco'
      if (banco.esGastoBancario) {
        observacion = 'Cargo / Comisión Bancaria detectada automáticamente'
      } else if (descripcionNormalizada.includes('comision')) {
        observacion = 'Comisión bancaria pendiente de registrar'
      } else if (descripcionNormalizada.includes('mantenimiento') || descripcionNormalizada.includes('debito')) {
        observacion = 'Cargo bancario pendiente de registrar'
      }

      resultados.push({
        id: 'B' + indiceBanco,
        comprobanteBanco,
        comprobanteContable: '---',
        fechaBanco: banco.fechaRaw,
        fechaContable: '---',
        descripcion: banco.desc,
        monto: banco.montoNum,
        estado: 'no_registrado',
        detalles: observacion,
        esGastoBancario: banco.esGastoBancario === true
      })
    }
  })

  movimientosContables.forEach((libro, indiceLibro) => {
    if (indicesContablesConciliados.has(indiceLibro)) return
    resultados.push({
      id: 'C' + indiceLibro,
      comprobanteBanco: '---',
      comprobanteContable: libro.comprobante || 'ASIENTO',
      fechaBanco: '---',
      fechaContable: libro.fechaRaw,
      descripcion: libro.desc,
      monto: libro.montoNum,
      estado: 'no_registrado',
      detalles: 'Solo en contabilidad (Tránsito/Cheque no cobrado)'
    })
  })

  return resultados
}
 + mejorDiferenciaMonto.toFixed(2) +
            (mismaReferencia ? '; referencia coincidente' : '; referencia distinta o no disponible')
      })
    } else {
      const descripcionNormalizada = String(banco.desc || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      let observacion = 'Movimiento presente solo en el banco'
      if (banco.esGastoBancario) {
        observacion = 'Cargo / Comisión Bancaria detectada automáticamente'
      } else if (descripcionNormalizada.includes('comision')) {
        observacion = 'Comisión bancaria pendiente de registrar'
      } else if (descripcionNormalizada.includes('mantenimiento') || descripcionNormalizada.includes('debito')) {
        observacion = 'Cargo bancario pendiente de registrar'
      }

      resultados.push({
        id: 'B' + indiceBanco,
        comprobanteBanco,
        comprobanteContable: '---',
        fechaBanco: banco.fechaRaw,
        fechaContable: '---',
        descripcion: banco.desc,
        monto: banco.montoNum,
        estado: 'no_registrado',
        detalles: observacion,
        esGastoBancario: banco.esGastoBancario === true
      })
    }
  })

  movimientosContables.forEach((libro, indiceLibro) => {
    if (indicesContablesConciliados.has(indiceLibro)) return
    resultados.push({
      id: 'C' + indiceLibro,
      comprobanteBanco: '---',
      comprobanteContable: libro.comprobante || 'ASIENTO',
      fechaBanco: '---',
      fechaContable: libro.fechaRaw,
      descripcion: libro.desc,
      monto: libro.montoNum,
      estado: 'no_registrado',
      detalles: 'Solo en contabilidad (Tránsito/Cheque no cobrado)'
    })
  })

  return resultados
}
