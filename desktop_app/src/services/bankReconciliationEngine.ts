export interface MovimientoParaConciliar {
  fechaRaw: string
  fechaTime: number
  montoNum: number
  desc: string
  comprobante: string
  esGastoBancario?: boolean
  archivoOrigen?: string
  cuentaCodigo?: string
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
  comprobantesContables?: string[]
  cuentaCodigo?: string
  archivosBanco?: string[]
  archivosContables?: string[]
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
  const cuentasContables = new Set(movimientosContables.map(item => String(item.cuentaCodigo || '').trim()).filter(Boolean))
  const mismaCuentaCompatible = (banco: MovimientoParaConciliar, libro: MovimientoParaConciliar) => {
    const cuentaBanco = String(banco.cuentaCodigo || '').trim()
    const cuentaLibro = String(libro.cuentaCodigo || '').trim()
    if (cuentasContables.size <= 1) return !cuentaBanco || !cuentaLibro || cuentaBanco === cuentaLibro
    return Boolean(cuentaBanco && cuentaLibro && cuentaBanco === cuentaLibro)
  }
  const resultados: ResultadoConciliacion[] = []
  const indicesContablesConciliados = new Set<number>()

  const normalizarReferencia = (valor: string) => {
    const referencia = String(valor || '').toUpperCase().trim()
    // BCO-n y BCO-Pn-Fn son identificadores de fila creados por el parser,
    // no comprobantes del banco ni referencias contables verificables.
    if (/^BCO-(?:\d+|P\d+-F\d+)$/.test(referencia)) return ''
    return referencia
  }
  const referenciaIgual = (banco: MovimientoParaConciliar, libro: MovimientoParaConciliar) => {
    const refBanco = normalizarReferencia(banco.comprobante)
    const refLibro = normalizarReferencia(libro.comprobante)
    return Boolean(refBanco && refLibro && refBanco !== '---' && refLibro !== '---' && refBanco === refLibro)
  }
  const MILISEGUNDOS_DIA = 86400000
  const crearIndiceFecha = (movimientos: MovimientoParaConciliar[]) => {
    const indice = new Map<number, number[]>()
    movimientos.forEach((movimiento, posicion) => {
      if (!Number.isFinite(movimiento.fechaTime) || !movimiento.fechaTime) return
      const dia = Math.floor(movimiento.fechaTime / MILISEGUNDOS_DIA)
      const posiciones = indice.get(dia) || []
      posiciones.push(posicion)
      indice.set(dia, posiciones)
    })
    return indice
  }
  const indicesEnVentana = (indice: Map<number, number[]>, fechaTime: number): number[] => {
    if (!Number.isFinite(fechaTime) || !fechaTime) return []
    const dia = Math.floor(fechaTime / MILISEGUNDOS_DIA)
    const radio = Math.ceil(toleranciaDias)
    const encontrados: number[] = []
    for (let offset = -radio; offset <= radio; offset++) {
      const posiciones = indice.get(dia + offset)
      if (posiciones) encontrados.push(...posiciones)
    }
    return encontrados
  }
  const indiceFechaBanco = crearIndiceFecha(movimientosBanco)
  const indiceFechaContable = crearIndiceFecha(movimientosContables)
  const indiceReferenciaContable = new Map<string, number[]>()
  movimientosContables.forEach((libro, indice) => {
    const referencia = normalizarReferencia(libro.comprobante)
    if (!referencia || referencia === '---') return
    const posiciones = indiceReferenciaContable.get(referencia) || []
    posiciones.push(indice)
    indiceReferenciaContable.set(referencia, posiciones)
  })

  const fechaDentroDeTolerancia = (banco: MovimientoParaConciliar, libro: MovimientoParaConciliar) => {
    const fechaBanco = Number(banco.fechaTime)
    const fechaLibro = Number(libro.fechaTime)
    return Number.isFinite(fechaBanco) && Number.isFinite(fechaLibro) && Boolean(fechaBanco) && Boolean(fechaLibro) &&
      Math.abs(fechaLibro - fechaBanco) <= toleranciaDias * MILISEGUNDOS_DIA
  }
  const dentroDeTolerancia = (banco: MovimientoParaConciliar, libro: MovimientoParaConciliar) => {
    if (!mismaCuentaCompatible(banco, libro)) return false
    const montoBanco = Number(banco.montoNum)
    const montoLibro = Number(libro.montoNum)
    const diferenciaMonto = Math.abs(montoLibro - montoBanco)
    const fechaBanco = Number(banco.fechaTime)
    const fechaLibro = Number(libro.fechaTime)
    if (!Number.isFinite(montoBanco) || !Number.isFinite(montoLibro)) return false
    if (Math.sign(montoBanco) !== Math.sign(montoLibro)) return false
    if (!Number.isFinite(diferenciaMonto) || diferenciaMonto > toleranciaMonto + 0.000001) return false
    if (!Number.isFinite(fechaBanco) || !Number.isFinite(fechaLibro) || !fechaBanco || !fechaLibro) return false
    const diferenciaMilisegundos = Math.abs(fechaLibro - fechaBanco)
    return diferenciaMilisegundos <= toleranciaDias * 86400000
  }

  // Reservar primero las coincidencias inequívocas por referencia. Así una
  // fila previa sin referencia no consume el asiento exacto de otra operación.
  const candidatosReferencia = movimientosBanco.map(banco => {
    const referencia = normalizarReferencia(banco.comprobante)
    if (!referencia || referencia === '---') return []
    return (indiceReferenciaContable.get(referencia) || [])
      .filter(indice => mismaCuentaCompatible(banco, movimientosContables[indice]) && dentroDeTolerancia(banco, movimientosContables[indice]))
  })
  const bancosQueApuntanAlLibro = new Map<number, number[]>()
  candidatosReferencia.forEach((candidatos, indiceBanco) => {
    candidatos.forEach(indiceLibro => {
      const bancos = bancosQueApuntanAlLibro.get(indiceLibro) || []
      bancos.push(indiceBanco)
      bancosQueApuntanAlLibro.set(indiceLibro, bancos)
    })
  })
  const reservasPorBanco = new Map<number, number>()
  const indicesContablesReservados = new Set<number>()
  candidatosReferencia.forEach((candidatos, indiceBanco) => {
    if (candidatos.length !== 1) return
    const indiceLibro = candidatos[0]
    const bancos = bancosQueApuntanAlLibro.get(indiceLibro) || []
    if (bancos.length !== 1) return
    reservasPorBanco.set(indiceBanco, indiceLibro)
    indicesContablesReservados.add(indiceLibro)
  })

  // Reservar también los asientos que son la única posibilidad individual
  // de un movimiento bancario. Esto evita que una fila flexible, procesada antes,
  // consuma el único asiento que puede explicar otra fila.
  const candidatosIndividualesUnicos = new Map<number, number>()
  const bancosUnicosPorLibro = new Map<number, number[]>()
  movimientosBanco.forEach((banco, indiceBanco) => {
    if (reservasPorBanco.has(indiceBanco)) return
    const candidatos = indicesEnVentana(indiceFechaContable, banco.fechaTime)
      .filter(indiceLibro =>
        !indicesContablesReservados.has(indiceLibro) &&
        mismaCuentaCompatible(banco, movimientosContables[indiceLibro]) &&
        dentroDeTolerancia(banco, movimientosContables[indiceLibro])
      )
    if (candidatos.length !== 1) return
    candidatosIndividualesUnicos.set(indiceBanco, candidatos[0])
    const bancos = bancosUnicosPorLibro.get(candidatos[0]) || []
    bancos.push(indiceBanco)
    bancosUnicosPorLibro.set(candidatos[0], bancos)
  })

  const bancosConCandidatosEnConflicto = new Set<number>()
  candidatosIndividualesUnicos.forEach((indiceLibro, indiceBanco) => {
    const bancos = bancosUnicosPorLibro.get(indiceLibro) || []
    if (bancos.length > 1) {
      bancos.forEach(indice => bancosConCandidatosEnConflicto.add(indice))
      return
    }
    reservasPorBanco.set(indiceBanco, indiceLibro)
    indicesContablesReservados.add(indiceLibro)
  })

  // Búsqueda de subconjuntos acotada por suma y presupuesto. A diferencia
  // del DFS anterior, admite más de 14 candidatos sin explorar 2^N caminos.
  // Si se agota el presupuesto, nunca declara una coincidencia única.
  const buscarCombinacionUnica = (
    candidatos: { indice: number; centavos: number }[],
    objetivo: number,
    tolerancia: number
  ): { indices: number[] | null; ambiguo: boolean } => {
    if (candidatos.length < 2) return { indices: null, ambiguo: false }
    const limiteSuma = objetivo + tolerancia
    const maxEstados = 20000
    const maxOperaciones = 300000
    let operaciones = 0
    let estados = new Map<number, number[][]>([[0, [[]]]])

    for (const candidato of candidatos) {
      if (!Number.isSafeInteger(candidato.centavos) || candidato.centavos <= 0 || candidato.centavos >= limiteSuma) continue
      const nuevos = new Map<number, number[][]>()
      for (const [suma, caminos] of estados) {
        for (const camino of caminos) {
          operaciones++
          if (operaciones > maxOperaciones) return { indices: null, ambiguo: true }
          const nuevaSuma = suma + candidato.centavos
          if (nuevaSuma > limiteSuma) continue
          const lista = nuevos.get(nuevaSuma) || []
          if (lista.length < 2) nuevos.set(nuevaSuma, [...lista, [...camino, candidato.indice]])
        }
      }
      for (const [suma, caminos] of nuevos) {
        const existentes = estados.get(suma) || []
        estados.set(suma, [...existentes, ...caminos].slice(0, 2))
      }
      if (estados.size > maxEstados) return { indices: null, ambiguo: true }
    }

    const soluciones: number[][] = []
    for (const [suma, caminos] of estados) {
      if (caminos[0]?.length >= 2 && Math.abs(suma - objetivo) <= tolerancia) {
        soluciones.push(...caminos.slice(0, 2 - soluciones.length))
        if (soluciones.length > 1) return { indices: null, ambiguo: true }
      }
    }
    return { indices: soluciones.length === 1 ? soluciones[0] : null, ambiguo: false }
  }

  const buscarGrupoUnico = (banco: MovimientoParaConciliar, indiceBanco: number): { indices: number[] | null; ambiguo: boolean } => {
    const objetivoCentavos = Math.round(Math.abs(banco.montoNum) * 100)
    const signo = Math.sign(banco.montoNum)
    if (!Number.isSafeInteger(objetivoCentavos) || objetivoCentavos <= 0 || !signo) return { indices: null, ambiguo: false }

    const candidatos = indicesEnVentana(indiceFechaContable, banco.fechaTime)
      .map(indice => ({ libro: movimientosContables[indice], indice }))
      .filter(({ libro, indice }) => {
        if (indicesContablesConciliados.has(indice) || indicesContablesReservados.has(indice)) return false
        if (!mismaCuentaCompatible(banco, libro)) return false
        if (!Number.isFinite(libro.montoNum) || Math.sign(libro.montoNum) !== signo) return false
        if (!fechaDentroDeTolerancia(banco, libro)) return false
        if (Math.round(Math.abs(libro.montoNum) * 100) >= objetivoCentavos + Math.round(toleranciaMonto * 100)) return false
        return !indicesEnVentana(indiceFechaBanco, libro.fechaTime).some(otroIndice =>
          otroIndice !== indiceBanco && mismaCuentaCompatible(movimientosBanco[otroIndice], libro) && dentroDeTolerancia(movimientosBanco[otroIndice], libro)
        )
      })
      .map(({ libro, indice }) => ({ indice, centavos: Math.round(Math.abs(libro.montoNum) * 100) }))
    return buscarCombinacionUnica(candidatos, objetivoCentavos, Math.round(toleranciaMonto * 100))
  }

  // Detectar pagos en cuotas: varias líneas bancarias que liquidan un único
  // movimiento contable. Solo se reserva una combinación única y no ambigua.
  const gruposBancoPorLibro = new Map<number, number[]>()
  const bancosEnGrupoInverso = new Map<number, number>()
  const toleranciaCentavosInversa = Math.round(toleranciaMonto * 100)

  movimientosContables.forEach((libro, indiceLibro) => {
    const objetivo = Math.round(Math.abs(libro.montoNum) * 100)
    const signo = Math.sign(libro.montoNum)
    if (!Number.isSafeInteger(objetivo) || objetivo <= 0 || !signo) return
    // Una coincidencia individual válida del extracto tiene prioridad: no
    // generar además un grupo de cuotas para el mismo asiento.
    if (indicesEnVentana(indiceFechaBanco, libro.fechaTime).some(indice => mismaCuentaCompatible(movimientosBanco[indice], libro) && dentroDeTolerancia(movimientosBanco[indice], libro))) return

    const candidatos = indicesEnVentana(indiceFechaBanco, libro.fechaTime)
      .map(indice => ({ banco: movimientosBanco[indice], indice }))
      .filter(({ banco }) => {
        if (!mismaCuentaCompatible(banco, libro)) return false
        if (!Number.isFinite(banco.montoNum) || Math.sign(banco.montoNum) !== signo) return false
        if (!fechaDentroDeTolerancia(banco, libro)) return false
        if (Math.round(Math.abs(banco.montoNum) * 100) >= objetivo + toleranciaCentavosInversa) return false
        // No dividir un movimiento que ya tiene una coincidencia individual posible.
        return !indicesEnVentana(indiceFechaContable, banco.fechaTime).some(otroIndice =>
          otroIndice !== indiceLibro && mismaCuentaCompatible(banco, movimientosContables[otroIndice]) && dentroDeTolerancia(banco, movimientosContables[otroIndice])
        )
      })
      .sort((a, b) => Math.abs(b.banco.montoNum) - Math.abs(a.banco.montoNum))

    const combinacion = buscarCombinacionUnica(
      candidatos.map(({ banco, indice }) => ({ indice, centavos: Math.round(Math.abs(banco.montoNum) * 100) })),
      objetivo,
      toleranciaCentavosInversa
    )
    if (combinacion.indices) gruposBancoPorLibro.set(indiceLibro, combinacion.indices)
  })

  // Si dos grupos candidatos comparten un movimiento bancario, ninguno se
  // aplica automáticamente: se conserva para revisión manual.
  const usosPorBanco = new Map<number, number>()
  gruposBancoPorLibro.forEach(indices => indices.forEach(indice => {
    usosPorBanco.set(indice, (usosPorBanco.get(indice) || 0) + 1)
  }))
  gruposBancoPorLibro.forEach((indices, indiceLibro) => {
    if (indices.some(indice => usosPorBanco.get(indice) !== 1)) {
      gruposBancoPorLibro.delete(indiceLibro)
      return
    }
    indices.forEach(indice => bancosEnGrupoInverso.set(indice, indiceLibro))
  })

  const bancosProcesadosEnGrupoInverso = new Set<number>()

  movimientosBanco.forEach((banco, indiceBanco) => {
    if (bancosConCandidatosEnConflicto.has(indiceBanco)) {
      const comprobanteBanco = banco.comprobante && banco.comprobante !== '---'
        ? banco.comprobante
        : 'L' + (indiceBanco + 1)
      resultados.push({
        id: 'B' + indiceBanco,
        comprobanteBanco,
        comprobanteContable: '---',
        fechaBanco: banco.fechaRaw,
        fechaContable: '---',
        descripcion: banco.desc,
        monto: banco.montoNum,
        cuentaCodigo: banco.cuentaCodigo,
        estado: 'no_registrado',
        detalles: 'Coincidencia ambigua: varios movimientos bancarios tienen como única opción el mismo asiento contable. Requiere revisión manual.'
      })
      return
    }
    const indiceLibroAgrupado = bancosEnGrupoInverso.get(indiceBanco)
    if (indiceLibroAgrupado !== undefined) {
      if (bancosProcesadosEnGrupoInverso.has(indiceBanco)) return
      const indicesGrupo = gruposBancoPorLibro.get(indiceLibroAgrupado) || []
      indicesGrupo.forEach(indice => bancosProcesadosEnGrupoInverso.add(indice))
      indicesContablesConciliados.add(indiceLibroAgrupado)
      const indicesGrupoOrdenados = [...indicesGrupo].sort((a, b) => a - b)
      const lineasBanco = indicesGrupoOrdenados.map(indice => movimientosBanco[indice])
      const referenciasBanco = lineasBanco.map((linea, posicion) =>
        linea.comprobante && linea.comprobante !== '---' ? linea.comprobante : 'L' + (indicesGrupoOrdenados[posicion] + 1)
      )
      const libro = movimientosContables[indiceLibroAgrupado]
      const sumaBanco = lineasBanco.reduce((suma, linea) => suma + Math.round(linea.montoNum * 100), 0) / 100
      resultados.push({
        id: 'B' + indiceBanco,
        comprobanteBanco: referenciasBanco.join(' + '),
        comprobanteContable: libro.comprobante || 'ASIENTO',
        comprobantesContables: [libro.comprobante || 'ASIENTO'],
        fechaBanco: lineasBanco.map(linea => linea.fechaRaw).join(', '),
        fechaContable: libro.fechaRaw,
        descripcion: lineasBanco.map(linea => linea.desc).filter(Boolean).join(' / '),
        monto: sumaBanco,
        cuentaCodigo: lineasBanco[0]?.cuentaCodigo,
        estado: 'parcial',
        detalles: 'Pagos bancarios agrupados: ' + lineasBanco.length +
          ' movimientos suman ' + Math.abs(sumaBanco).toFixed(2) +
          '. Requiere confirmación contable antes de cerrar.'
      })
      return
    }
    let mejorPuntuacion = Infinity
    let mejoresIndices: number[] = []
    const referenciaBanco = normalizarReferencia(banco.comprobante)
    const reservado = reservasPorBanco.get(indiceBanco)

    if (reservado !== undefined) {
      mejoresIndices = [reservado]
    } else {
      // Consultar únicamente asientos dentro de la ventana temporal. El índice
      // evita recorrer todo el Libro Mayor por cada movimiento bancario.
      for (const indiceLibro of indicesEnVentana(indiceFechaContable, banco.fechaTime)) {
        if (indicesContablesConciliados.has(indiceLibro) || indicesContablesReservados.has(indiceLibro)) continue

        const libro = movimientosContables[indiceLibro]
        if (!mismaCuentaCompatible(banco, libro)) continue
        if (!dentroDeTolerancia(banco, libro)) continue
        const diferenciaMonto = Math.abs(Number(libro.montoNum) - Number(banco.montoNum))
        const fechaBanco = Number(banco.fechaTime)
        const fechaLibro = Number(libro.fechaTime)
        const diferenciaDias = Math.round(Math.abs(fechaLibro - fechaBanco) / 86400000)
        const mismaReferencia = referenciaIgual(banco, libro)

        const puntuacion = diferenciaDias * 100 + diferenciaMonto * 10 - (mismaReferencia ? 1000 : 0)
        if (puntuacion < mejorPuntuacion - 0.000001) {
          mejorPuntuacion = puntuacion
          mejoresIndices = [indiceLibro]
        } else if (Math.abs(puntuacion - mejorPuntuacion) <= 0.000001) {
          mejoresIndices.push(indiceLibro)
        }
      }
    }

    const comprobanteBanco = banco.comprobante && banco.comprobante !== '---'
      ? banco.comprobante
      : 'L' + (indiceBanco + 1)

    if (mejoresIndices.length > 1) {
      // No elegir arbitrariamente cuando varios asientos tienen la misma
      // prioridad de fecha/importe/referencia: requiere revisión manual.
      resultados.push({
        id: 'B' + indiceBanco,
        comprobanteBanco,
        comprobanteContable: '---',
        fechaBanco: banco.fechaRaw,
        fechaContable: '---',
        descripcion: banco.desc,
        monto: banco.montoNum,
        cuentaCodigo: banco.cuentaCodigo,
        estado: 'no_registrado',
        detalles: 'Coincidencia ambigua: ' + mejoresIndices.length +
          ' movimientos contables tienen la misma fecha, importe y prioridad. Requiere revisión manual.'
      })
      return
    }

    if (mejoresIndices.length === 0) {
      const busquedaGrupo = buscarGrupoUnico(banco, indiceBanco)
      const grupo = busquedaGrupo.indices
      if (busquedaGrupo.ambiguo) {
        resultados.push({
          id: 'B' + indiceBanco,
          comprobanteBanco,
          comprobanteContable: '---',
          fechaBanco: banco.fechaRaw,
          fechaContable: '---',
          descripcion: banco.desc,
          monto: banco.montoNum,
          cuentaCodigo: banco.cuentaCodigo,
          estado: 'no_registrado',
          detalles: 'Coincidencia agrupada ambigua o no verificable: puede haber varias combinaciones o haberse alcanzado el límite seguro de búsqueda. Requiere revisión manual.'
        })
        return
      }
      if (grupo) {
        grupo.forEach(indice => indicesContablesConciliados.add(indice))
        const lineas = [...grupo].sort((a, b) => a - b).map(indice => movimientosContables[indice])
        const referencias = lineas.map(linea => linea.comprobante || 'ASIENTO')
        const montoGrupo = lineas.reduce((suma, linea) => suma + linea.montoNum, 0)
        resultados.push({
          id: 'B' + indiceBanco,
          comprobanteBanco,
          comprobanteContable: referencias.join(' + '),
          comprobantesContables: referencias,
          fechaBanco: banco.fechaRaw,
          fechaContable: lineas.map(linea => linea.fechaRaw).join(', '),
          descripcion: banco.desc,
          monto: banco.montoNum,
          cuentaCodigo: banco.cuentaCodigo,
          estado: 'parcial',
          detalles: 'Coincidencia agrupada única: ' + referencias.length +
            ' asientos suman ' + Math.abs(montoGrupo).toFixed(2) +
            '. Requiere confirmación contable antes de cerrar.'
        })
        return
      }
      // Si no existe combinación agrupada, conservar el movimiento como pendiente;
      // nunca continuar con un índice contable inexistente.
      if (!grupo) {
        const descripcionNormalizada = String(banco.desc || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
        let observacion = 'Movimiento presente solo en el banco'
        if (banco.esGastoBancario) observacion = 'Cargo / Comisión Bancaria detectada automáticamente'
        else if (descripcionNormalizada.includes('comision')) observacion = 'Comisión bancaria pendiente de registrar'
        else if (descripcionNormalizada.includes('mantenimiento') || descripcionNormalizada.includes('debito')) observacion = 'Cargo bancario pendiente de registrar'
        resultados.push({
          id: 'B' + indiceBanco,
          comprobanteBanco,
          comprobanteContable: '---',
          fechaBanco: banco.fechaRaw,
          fechaContable: '---',
          descripcion: banco.desc,
          monto: banco.montoNum,
          cuentaCodigo: banco.cuentaCodigo,
          estado: 'no_registrado',
          detalles: observacion,
          esGastoBancario: banco.esGastoBancario === true
        })
        return
      }
    }

    if (mejoresIndices.length > 0) {
      const mejorIndice = mejoresIndices[0]
      const libro = movimientosContables[mejorIndice]
      const diferenciaMonto = Math.abs(Number(libro.montoNum) - Number(banco.montoNum))
      const diferenciaDias = Math.round(
        Math.abs(Number(libro.fechaTime) - Number(banco.fechaTime)) / 86400000
      )
      const referenciaLibro = String(libro.comprobante || '').toUpperCase().trim()
      const referenciaCoincide = Boolean(
        referenciaBanco &&
        referenciaLibro &&
        referenciaBanco !== '---' &&
        referenciaLibro !== '---' &&
        referenciaBanco === referenciaLibro
      )
      const coincidenciaExacta =
        diferenciaDias === 0 &&
        diferenciaMonto < 0.005 &&
        referenciaCoincide

      indicesContablesConciliados.add(mejorIndice)
      resultados.push({
        id: 'B' + indiceBanco,
        comprobanteBanco,
        comprobanteContable: libro.comprobante || 'ASIENTO',
        fechaBanco: banco.fechaRaw,
        fechaContable: libro.fechaRaw,
        descripcion: banco.desc,
        monto: banco.montoNum,
        cuentaCodigo: banco.cuentaCodigo,
        estado: coincidenciaExacta ? 'perfecto' : 'parcial',
        detalles: coincidenciaExacta
          ? 'Coincidencia exacta de fecha, importe y referencia'
          : 'Coincidencia parcial: diferencia de ' + diferenciaDias +
            ' día(s) y $' + diferenciaMonto.toFixed(2) +
            (referenciaCoincide ? '; referencia coincidente' : '; referencia distinta o no disponible')
      })
      return
    }

    const descripcionNormalizada = String(banco.desc || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
    let observacion = 'Movimiento presente solo en el banco'
    if (banco.esGastoBancario) {
      observacion = 'Cargo / Comisión Bancaria detectada automáticamente'
    } else if (descripcionNormalizada.includes('comision')) {
      observacion = 'Comisión bancaria pendiente de registrar'
    } else if (
      descripcionNormalizada.includes('mantenimiento') ||
      descripcionNormalizada.includes('debito')
    ) {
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
      cuentaCodigo: banco.cuentaCodigo,
      estado: 'no_registrado',
      detalles: observacion,
      esGastoBancario: banco.esGastoBancario === true
    })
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
      cuentaCodigo: libro.cuentaCodigo,
      estado: 'no_registrado',
      detalles: 'Solo en contabilidad (Tránsito/Cheque no cobrado)'
    })
  })

  // Adjuntar trazabilidad de origen sin alterar la lógica ni el estado del match.
  const origenesBancoPorReferencia = new Map<string, Set<string>>()
  movimientosBanco.forEach(movimiento => {
    const referencia = String(movimiento.comprobante || '').trim()
    if (!referencia || referencia === '---' || !movimiento.archivoOrigen) return
    const origenes = origenesBancoPorReferencia.get(referencia) || new Set<string>()
    origenes.add(movimiento.archivoOrigen)
    origenesBancoPorReferencia.set(referencia, origenes)
  })
  const origenesContablesPorReferencia = new Map<string, Set<string>>()
  movimientosContables.forEach(movimiento => {
    const referencia = String(movimiento.comprobante || '').trim()
    if (!referencia || referencia === '---' || !movimiento.archivoOrigen) return
    const origenes = origenesContablesPorReferencia.get(referencia) || new Set<string>()
    origenes.add(movimiento.archivoOrigen)
    origenesContablesPorReferencia.set(referencia, origenes)
  })
  return resultados.map(resultado => {
    const indiceBanco = resultado.id.startsWith('B') ? Number(resultado.id.slice(1)) : -1
    const indiceContable = resultado.id.startsWith('C') ? Number(resultado.id.slice(1)) : -1
    const referenciasBanco = resultado.comprobanteBanco.split(' + ')
    const archivosBanco = referenciasBanco.length > 1
      ? referenciasBanco.flatMap(referencia => {
          const numeroLinea = /^L(\d+)$/.exec(referencia)
          if (numeroLinea) {
            const movimiento = movimientosBanco[Number(numeroLinea[1]) - 1]
            return movimiento?.archivoOrigen ? [movimiento.archivoOrigen] : []
          }
          return [...(origenesBancoPorReferencia.get(referencia) || [])]
        })
      : indiceBanco >= 0 && movimientosBanco[indiceBanco]?.archivoOrigen
        ? [movimientosBanco[indiceBanco].archivoOrigen as string]
        : []
    const referencias = resultado.comprobantesContables?.length
      ? resultado.comprobantesContables
      : indiceContable >= 0
        ? [movimientosContables[indiceContable]?.comprobante || '']
        : [resultado.comprobanteContable]
    const archivosContables = [...new Set(referencias.flatMap(referencia =>
      [...(origenesContablesPorReferencia.get(referencia) || [])]
    ))]
    const bancoUnico = [...new Set(archivosBanco)]
    const contableUnico = [...new Set(archivosContables)]
    const trazabilidad = [
      bancoUnico.length ? 'Origen banco: ' + bancoUnico.join(', ') : '',
      contableUnico.length ? 'Origen contable: ' + contableUnico.join(', ') : ''
    ].filter(Boolean).join(' | ')
    return {
      ...resultado,
      archivosBanco: bancoUnico,
      archivosContables: contableUnico,
      detalles: trazabilidad ? resultado.detalles + ' | ' + trazabilidad : resultado.detalles
    }
  })
}
