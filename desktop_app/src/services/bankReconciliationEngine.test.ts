import { describe, expect, it } from 'vitest'
import { conciliarMovimientos, type MovimientoParaConciliar } from './bankReconciliationEngine'

const fecha = (value: string) => new Date(value + 'T00:00:00').getTime()

const movimiento = (
  fechaRaw: string,
  montoNum: number,
  comprobante: string,
  desc: string,
  esGastoBancario = false,
  cuentaCodigo?: string
): MovimientoParaConciliar => ({
  fechaRaw,
  fechaTime: fecha(fechaRaw),
  montoNum,
  comprobante,
  desc,
  esGastoBancario,
  ...(cuentaCodigo ? { cuentaCodigo } : {})
})

describe('conciliarMovimientos', () => {
  it('cruza 1.200 comprobantes bancarios y contables por referencia sin perder registros', () => {
    const banco = Array.from({ length: 1200 }, (_, indice) =>
      movimiento('2026-07-01', -(indice + 1), `CHQ-${indice + 1}`, `Pago ${indice + 1}`)
    )
    const libro = Array.from({ length: 1200 }, (_, indice) =>
      movimiento('2026-07-01', -(indice + 1), `CHQ-${indice + 1}`, `Asiento ${indice + 1}`)
    )

    const result = conciliarMovimientos(banco, libro)

    expect(result).toHaveLength(1200)
    expect(result.every(item => item.estado === 'perfecto')).toBe(true)
    expect(new Set(result.map(item => item.comprobanteBanco)).size).toBe(1200)
  })

  it('procesa 1.200 movimientos contra un Libro Mayor de más de 10.000 líneas sin perder coincidencias', () => {
    const libroBase = Array.from({ length: 10000 }, (_, indice) =>
      movimiento('2010-01-01', -1, 'HIST-' + indice, 'Asiento histórico ' + indice)
    )
    const libroObjetivo = Array.from({ length: 1200 }, (_, indice) => {
      const fechaObjetivo = new Date(Date.UTC(2026, 0, 1 + indice * 5)).toISOString().slice(0, 10)
      return movimiento(fechaObjetivo, -(indice + 10), 'OBJ-' + indice, 'Asiento objetivo ' + indice)
    })
    const banco = libroObjetivo.map(item =>
      movimiento(item.fechaRaw, item.montoNum, 'OBJ-' + item.comprobante.slice(4), 'Movimiento bancario')
    )

    const result = conciliarMovimientos(banco, [...libroBase, ...libroObjetivo])

    expect(result).toHaveLength(11200)
    expect(result.slice(0, 1200).every(item => item.estado === 'perfecto')).toBe(true)
    expect(result.slice(1200).every(item => item.estado === 'no_registrado')).toBe(true)
  })

  it('usa la ventana de fechas para localizar coincidencias en un Libro Mayor de 10.000 líneas', () => {
    const libro = Array.from({ length: 10000 }, (_, indice) =>
      movimiento(new Date(Date.UTC(2020, 0, 1 + indice * 10)).toISOString().slice(0, 10), -1, 'AS-' + indice, 'Asiento ' + indice)
    )
    const fechaObjetivo = '2026-07-10'
    libro.push(movimiento(fechaObjetivo, -125, 'AS-OBJETIVO', 'Asiento objetivo'))
    const banco = [movimiento(fechaObjetivo, -125, 'BCO-OBJETIVO', 'Pago objetivo')]

    const result = conciliarMovimientos(banco, libro)

    expect(result[0].estado).toBe('parcial')
    expect(result[0].comprobanteContable).toBe('AS-OBJETIVO')
    expect(result).toHaveLength(10001)
  })
  it('concilia el extracto y el Libro Mayor de demostración sin inventar registros', () => {
    const banco = [
      movimiento('2026-07-01', 1500, 'DEP-100', 'DEPOSITO EN EFECTIVO DEP-100'),
      movimiento('2026-07-08', -500, 'BCO-P1-F2', 'COBRO CHEQUE 055'),
      movimiento('2026-07-10', 3200, 'TRF-889', 'TRANSFERENCIA RECIBIDA TRF-889'),
      movimiento('2026-07-15', -25, 'BCO-P1-F5', 'NOTA DE DEBITO - MANTENIMIENTO', true),
      movimiento('2026-07-16', -5.5, 'BCO-P1-F6', 'COMISION TRANSFERENCIAS', true),
      movimiento('2026-07-21', 1200, 'DEP-101', 'DEPOSITO CHEQUE DEP-101'),
      movimiento('2026-07-25', -2500, 'BCO-P1-F8', 'TRANSFERENCIA PAGO NOMINA'),
      movimiento('2026-07-30', 450, 'BCO-P1-F9', 'TRANSFERENCIA DESCONOCIDA')
    ]

    const libro = [
      movimiento('2026-07-01', 1500, 'DEP-100', 'Cobro Factura 001'),
      movimiento('2026-07-05', -500, 'CHQ-055', 'Pago Proveedor A'),
      movimiento('2026-07-10', 3200, 'TRF-889', 'Cobro Factura 002'),
      movimiento('2026-07-14', -800, 'CHQ-056', 'Pago Proveedor B - Cheque en tránsito'),
      movimiento('2026-07-20', 1200, 'DEP-101', 'Cobro Factura 003'),
      movimiento('2026-07-25', -2500, 'NOM-07', 'Pago Nómina')
    ]

    const result = conciliarMovimientos(banco, libro)

    expect(result).toHaveLength(9)
    expect(result.filter(item => item.estado === 'perfecto')).toHaveLength(2)
    expect(result.filter(item => item.estado === 'parcial')).toHaveLength(3)
    expect(result.filter(item => item.estado === 'no_registrado')).toHaveLength(4)

    const chequeCobradoTarde = result.find(item => item.comprobanteBanco === 'BCO-P1-F2')
    expect(chequeCobradoTarde?.estado).toBe('parcial')
    expect(chequeCobradoTarde?.comprobanteContable).toBe('CHQ-055')
    expect(chequeCobradoTarde?.detalles).toContain('3 día(s)')

    const chequeEnTransito = result.find(item => item.comprobanteContable === 'CHQ-056')
    expect(chequeEnTransito?.comprobanteBanco).toBe('---')
    expect(chequeEnTransito?.estado).toBe('no_registrado')

    const cargosBancarios = result.filter(item => item.esGastoBancario)
    expect(cargosBancarios).toHaveLength(2)
    expect(cargosBancarios.map(item => item.monto)).toEqual([-25, -5.5])
  })

  it('reconoce un pago bancario que agrupa dos asientos contables cuando la suma es única', () => {
    const banco = [movimiento('2026-07-10', -300, 'PAGO-LOTE-01', 'Pago agrupado a proveedores')]
    const libro = [
      movimiento('2026-07-10', -100, 'FAC-101', 'Factura proveedor A'),
      movimiento('2026-07-11', -200, 'FAC-102', 'Factura proveedor B')
    ]

    const result = conciliarMovimientos(banco, libro)

    expect(result).toHaveLength(1)
    expect(result[0].estado).toBe('parcial')
    expect(result[0].comprobantesContables).toEqual(['FAC-101', 'FAC-102'])
    expect(result[0].comprobanteContable).toBe('FAC-101 + FAC-102')
    expect(result[0].detalles).toContain('Coincidencia agrupada única')
  })

  it('encuentra una agrupación única con más de 14 candidatos', () => {
    const banco = [movimiento('2026-07-10', -100, 'PAGO-LOTE-15', 'Pago con muchos candidatos')]
    const libro = [
      movimiento('2026-07-10', -60, 'FAC-060', 'Factura 60'),
      movimiento('2026-07-10', -40, 'FAC-040', 'Factura 40'),
      ...Array.from({ length: 13 }, (_, indice) =>
        movimiento('2026-07-10', -((indice % 3) + 1), 'FAC-PEQ-' + indice, 'Factura pequeña')
      )
    ]

    const result = conciliarMovimientos(banco, libro)

    expect(result[0].estado).toBe('parcial')
    expect(result[0].comprobantesContables).toEqual(['FAC-060', 'FAC-040'])
    expect(result).toHaveLength(14)
  })

  it('no elige una combinación agrupada cuando existen dos sumas posibles', () => {
    const banco = [movimiento('2026-07-10', -300, 'PAGO-LOTE-02', 'Pago agrupado ambiguo')]
    const libro = [
      movimiento('2026-07-10', -100, 'FAC-201', 'Factura A'),
      movimiento('2026-07-10', -200, 'FAC-202', 'Factura B'),
      movimiento('2026-07-10', -120, 'FAC-203', 'Factura C'),
      movimiento('2026-07-10', -180, 'FAC-204', 'Factura D')
    ]

    const result = conciliarMovimientos(banco, libro)

    expect(result).toHaveLength(5)
    expect(result[0].estado).toBe('no_registrado')
    expect(result[0].detalles).toContain('Coincidencia agrupada ambigua')
    expect(result.slice(1).every(item => item.estado === 'no_registrado')).toBe(true)
  })

  it('no cruza montos iguales si las fechas superan la tolerancia', () => {
    const banco = [movimiento('2026-07-01', 100, 'DEP-1', 'Depósito')]
    const libro = [movimiento('2026-07-06', 100, 'DEP-1', 'Cobro')]

    const result = conciliarMovimientos(banco, libro, { toleranciaDias: 3 })

    expect(result).toHaveLength(2)
    expect(result.every(item => item.estado === 'no_registrado')).toBe(true)
  })

  it('no cruza signos contrarios aunque la tolerancia monetaria sea amplia', () => {
    const banco = [movimiento('2026-07-01', -125, 'TR-AMPLIA', 'Pago')]
    const libro = [movimiento('2026-07-01', 125, 'TR-AMPLIA', 'Depósito')]

    const result = conciliarMovimientos(banco, libro, { toleranciaMonto: 250 })

    expect(result).toHaveLength(2)
    expect(result.every(item => item.estado === 'no_registrado')).toBe(true)
  })

  it('no cruza movimientos con signo contrario', () => {
    const banco = [movimiento('2026-07-01', -125, 'TR-1', 'Pago')]
    const libro = [movimiento('2026-07-01', 125, 'TR-1', 'Depósito')]

    const result = conciliarMovimientos(banco, libro)

    expect(result).toHaveLength(2)
    expect(result.every(item => item.estado === 'no_registrado')).toBe(true)
  })
  it('reserva primero la referencia exacta aunque el movimiento parcial aparezca antes', () => {
    const banco = [
      movimiento('2026-07-01', -100, 'BCO-SIN-REF', 'Pago en lote'),
      movimiento('2026-07-01', -100, 'FAC-002', 'Pago factura 002'),
    ]
    const libro = [
      movimiento('2026-07-01', -100, 'FAC-002', 'Pago factura'),
      movimiento('2026-07-02', -100, 'CHQ-101', 'Pago cheque'),
    ]

    const result = conciliarMovimientos(banco, libro)

    expect(result).toHaveLength(2)
    expect(result[0].comprobanteContable).toBe('CHQ-101')
    expect(result[0].estado).toBe('parcial')
    expect(result[1].comprobanteContable).toBe('FAC-002')
    expect(result[1].estado).toBe('perfecto')
  })

  it('no reserva una referencia si más de una línea contable o bancaria la comparte', () => {
    const banco = [
      movimiento('2026-07-01', -100, 'FAC-DUP', 'Pago 1'),
      movimiento('2026-07-01', -100, 'FAC-DUP', 'Pago 2'),
    ]
    const libro = [
      movimiento('2026-07-01', -100, 'FAC-DUP', 'Asiento 1'),
      movimiento('2026-07-01', -100, 'FAC-DUP', 'Asiento 2'),
    ]

    const result = conciliarMovimientos(banco, libro)

    expect(result).toHaveLength(4)
    expect(result.slice(0, 2).every(item => item.estado === 'no_registrado')).toBe(true)
    expect(result.slice(0, 2).every(item => item.detalles.includes('ambigua'))).toBe(true)
  })

  it('no considera perfecta una coincidencia basada en referencias sintéticas del parser', () => {
    const banco = [movimiento('2026-07-01', -100, 'BCO-42', 'Pago sin comprobante real')]
    const libro = [movimiento('2026-07-01', -100, 'BCO-42', 'Asiento sin comprobante real')]

    const result = conciliarMovimientos(banco, libro)

    expect(result).toHaveLength(1)
    expect(result[0].estado).toBe('parcial')
    expect(result[0].detalles).toContain('referencia distinta o no disponible')
  })

  it('no marca como perfecta una coincidencia de fecha e importe sin la misma referencia', () => {
    const banco = [movimiento('2026-07-01', -100, 'BCO-1', 'Pago proveedor')]
    const libro = [movimiento('2026-07-01', -100, 'CHQ-100', 'Pago proveedor')]

    const result = conciliarMovimientos(banco, libro)

    expect(result).toHaveLength(1)
    expect(result[0].estado).toBe('parcial')
    expect(result[0].detalles).toContain('referencia distinta')
  })

  it('deja sin conciliar movimientos ambiguos con igual fecha e importe', () => {
    const banco = [movimiento('2026-07-01', -100, 'BCO-99', 'Pago en lote')]
    const libro = [
      movimiento('2026-07-01', -100, 'CHQ-101', 'Pago proveedor A'),
      movimiento('2026-07-01', -100, 'CHQ-102', 'Pago proveedor B'),
    ]

    const result = conciliarMovimientos(banco, libro)

    expect(result).toHaveLength(3)
    expect(result[0].estado).toBe('no_registrado')
    expect(result[0].comprobanteContable).toBe('---')
    expect(result[0].detalles).toContain('Coincidencia ambigua')
    expect(result.filter(item => item.comprobanteBanco === '---')).toHaveLength(2)
  })

  it('reserva primero el asiento único de una fila aunque otra fila tenga más candidatos y aparezca antes', () => {
    const banco = [
      movimiento('2026-07-10', -100, 'BCO-FLEXIBLE', 'Pago con dos opciones'),
      movimiento('2026-07-07', -100, 'BCO-UNICO', 'Pago con una sola opción')
    ]
    const libro = [
      movimiento('2026-07-10', -100, 'AS-1', 'Asiento cercano'),
      movimiento('2026-07-12', -100, 'AS-2', 'Asiento alternativo')
    ]

    const result = conciliarMovimientos(banco, libro, { toleranciaDias: 3 })

    expect(result).toHaveLength(2)
    expect(result[0].comprobanteContable).toBe('AS-2')
    expect(result[0].estado).toBe('parcial')
    expect(result[1].comprobanteContable).toBe('AS-1')
    expect(result[1].estado).toBe('parcial')
  })

  it('no asigna por orden cuando dos movimientos solo pueden usar el mismo asiento', () => {
    const banco = [
      movimiento('2026-07-10', -100, 'BCO-1', 'Pago A'),
      movimiento('2026-07-11', -100, 'BCO-2', 'Pago B')
    ]
    const libro = [
      movimiento('2026-07-10', -100, 'AS-UNICO', 'Asiento único')
    ]

    const result = conciliarMovimientos(banco, libro, { toleranciaDias: 3 })

    expect(result).toHaveLength(3)
    expect(result.slice(0, 2).every(item => item.estado === 'no_registrado')).toBe(true)
    expect(result.slice(0, 2).every(item => item.detalles.includes('Coincidencia ambigua'))).toBe(true)
    expect(result[2].comprobanteContable).toBe('AS-UNICO')
  })

  it('usa la referencia coincidente para resolver dos movimientos del mismo importe', () => {
    const banco = [movimiento('2026-07-01', -100, 'CHQ-102', 'Pago en lote')]
    const libro = [
      movimiento('2026-07-01', -100, 'CHQ-101', 'Pago proveedor A'),
      movimiento('2026-07-01', -100, 'CHQ-102', 'Pago proveedor B'),
    ]

    const result = conciliarMovimientos(banco, libro)

    expect(result).toHaveLength(2)
    expect(result[0].estado).toBe('perfecto')
    expect(result[0].comprobanteContable).toBe('CHQ-102')
    expect(result[1].comprobanteContable).toBe('CHQ-101')
    expect(result[1].estado).toBe('no_registrado')
  })

  it('no acepta una diferencia de más de tres días aunque el redondeo la acerque', () => {
    const banco = [movimiento('2026-07-01', -100, 'REF-1', 'Pago')]
    const libro = [movimiento('2026-07-04', -100, 'REF-1', 'Pago')]
    banco[0].fechaTime = fecha('2026-07-01')
    libro[0].fechaTime = fecha('2026-07-01') + 3.5 * 86400000

    const result = conciliarMovimientos(banco, libro, { toleranciaDias: 3 })

    expect(result).toHaveLength(2)
    expect(result.every(item => item.estado === 'no_registrado')).toBe(true)
  })

  it('agrupa varios cobros bancarios para liquidar un único asiento contable', () => {
    const banco = [
      movimiento('2026-07-10', 120, 'ABONO-1', 'Primer abono'),
      movimiento('2026-07-11', 180, 'ABONO-2', 'Segundo abono')
    ]
    const libro = [movimiento('2026-07-10', 300, 'FAC-300', 'Cobro total de factura')]

    const result = conciliarMovimientos(banco, libro)

    expect(result).toHaveLength(1)
    expect(result[0].estado).toBe('parcial')
    expect(result[0].comprobanteBanco).toBe('ABONO-1 + ABONO-2')
    expect(result[0].comprobanteContable).toBe('FAC-300')
    expect(result[0].monto).toBe(300)
    expect(result[0].detalles).toContain('Pagos bancarios agrupados')
  })

  it('no agrupa pagos bancarios si existen varias combinaciones posibles', () => {
    const banco = [
      movimiento('2026-07-10', 100, 'AB-1', 'Abono A'),
      movimiento('2026-07-10', 200, 'AB-2', 'Abono B'),
      movimiento('2026-07-10', 120, 'AB-3', 'Abono C'),
      movimiento('2026-07-10', 180, 'AB-4', 'Abono D')
    ]
    const libro = [movimiento('2026-07-10', 300, 'FAC-300', 'Cobro total')]

    const result = conciliarMovimientos(banco, libro)

    expect(result).toHaveLength(5)
    expect(result.every(item => item.estado === 'no_registrado')).toBe(true)
  })

  it('no agrupa pagos bancarios con signos opuestos ni fuera de la tolerancia de fecha', () => {
    const banco = [
      movimiento('2026-07-10', 120, 'AB-1', 'Abono'),
      movimiento('2026-07-15', 180, 'AB-2', 'Abono tardío')
    ]
    const libro = [movimiento('2026-07-10', 300, 'FAC-300', 'Cobro total')]

    const result = conciliarMovimientos(banco, libro, { toleranciaDias: 3 })

    expect(result).toHaveLength(3)
    expect(result.every(item => item.estado === 'no_registrado')).toBe(true)
  })

  it('no reutiliza movimientos bancarios al agrupar pagos de distintos asientos', () => {
    const banco = [
      movimiento('2026-07-10', 100, 'AB-1', 'Abono compartido'),
      movimiento('2026-07-10', 150, 'AB-2', 'Abono adicional'),
      movimiento('2026-07-10', 200, 'AB-3', 'Abono adicional')
    ]
    const libro = [
      movimiento('2026-07-10', 250, 'FAC-250', 'Factura A'),
      movimiento('2026-07-10', 300, 'FAC-300', 'Factura B')
    ]

    const result = conciliarMovimientos(banco, libro)

    expect(result).toHaveLength(5)
    expect(result.every(item => item.estado === 'no_registrado')).toBe(true)
  })


  it('agrupa cuotas de egresos bancarios con signo negativo', () => {
    const banco = [
      movimiento('2026-07-10', -125.25, 'PAGO-1', 'Primer débito'),
      movimiento('2026-07-12', -74.75, 'PAGO-2', 'Segundo débito')
    ]
    const libro = [movimiento('2026-07-10', -200, 'PROV-200', 'Pago total proveedor')]

    const result = conciliarMovimientos(banco, libro)

    expect(result).toHaveLength(1)
    expect(result[0].estado).toBe('parcial')
    expect(result[0].monto).toBe(-200)
    expect(result[0].comprobanteBanco).toBe('PAGO-1 + PAGO-2')
  })

  it('prioriza una coincidencia individual y no la duplica como pago en cuotas', () => {
    const banco = [
      movimiento('2026-07-10', 300, 'ABONO-COMPLETO', 'Abono total'),
      movimiento('2026-07-10', 120, 'ABONO-1', 'Abono parcial'),
      movimiento('2026-07-11', 180, 'ABONO-2', 'Abono parcial')
    ]
    const libro = [movimiento('2026-07-10', 300, 'FAC-300', 'Factura')]

    const result = conciliarMovimientos(banco, libro)

    expect(result).toHaveLength(3)
    expect(result[0].comprobanteBanco).toBe('ABONO-COMPLETO')
    // La coincidencia individual evita el falso agrupamiento, pero sin
    // referencia contable coincidente debe seguir requiriendo revisión.
    expect(result[0].estado).toBe('parcial')
    expect(result[0].detalles).toContain('referencia distinta')
    expect(result.filter(item => item.estado === 'parcial')).toHaveLength(1)
    expect(result.filter(item => item.estado === 'no_registrado')).toHaveLength(2)
  })

  it('no reutiliza la misma cuota en dos grupos contables posibles', () => {
    const banco = [
      movimiento('2026-07-10', 100, 'AB-1', 'Cuota compartida'),
      movimiento('2026-07-10', 150, 'AB-2', 'Cuota A'),
      movimiento('2026-07-10', 200, 'AB-3', 'Cuota B')
    ]
    const libro = [
      movimiento('2026-07-10', 250, 'FAC-250', 'Factura A'),
      movimiento('2026-07-10', 300, 'FAC-300', 'Factura B')
    ]

    const result = conciliarMovimientos(banco, libro)
    const grupos = result.filter(item => item.detalles.includes('Pagos bancarios agrupados'))

    expect(grupos).toHaveLength(0)
    expect(result).toHaveLength(5)
    expect(result.every(item => item.estado === 'no_registrado')).toBe(true)
  })


  it('conserva el archivo de una cuota sin referencia dentro de un pago agrupado', () => {
    const banco = [
      { ...movimiento('2026-07-10', -120, '', 'Cuota sin comprobante'), archivoOrigen: 'extracto-julio.csv (#1)' },
      { ...movimiento('2026-07-11', -180, 'PAGO-2', 'Cuota con comprobante'), archivoOrigen: 'extracto-agosto.xlsx (#2)' }
    ]
    const libro = [
      { ...movimiento('2026-07-10', -300, 'FAC-300', 'Factura total'), archivoOrigen: 'mayor.xlsx (#1)' }
    ]

    const result = conciliarMovimientos(banco, libro)
    const grupo = result[0]

    expect(grupo.estado).toBe('parcial')
    expect(grupo.archivosBanco).toEqual(['extracto-julio.csv (#1)', 'extracto-agosto.xlsx (#2)'])
    expect(grupo.archivosContables).toEqual(['mayor.xlsx (#1)'])
  })

  it('conserva el origen de varios archivos en coincidencias agrupadas y pendientes', () => {
    const banco = [
      { ...movimiento('2026-07-10', -120, 'PAGO-1', 'Cuota 1'), archivoOrigen: 'extracto-julio.csv (#1)' },
      { ...movimiento('2026-07-11', -180, 'PAGO-2', 'Cuota 2'), archivoOrigen: 'extracto-agosto.xlsx (#2)' },
      { ...movimiento('2026-07-20', -77, 'PEND-77', 'Pendiente'), archivoOrigen: 'extracto-septiembre.csv (#3)' }
    ]
    const libro = [
      { ...movimiento('2026-07-10', -300, 'FAC-300', 'Factura total'), archivoOrigen: 'mayor-enero.xlsx (#1)' }
    ]

    const result = conciliarMovimientos(banco, libro)
    const grupo = result.find(item => item.comprobanteBanco.includes('PAGO-1') && item.comprobanteBanco.includes('PAGO-2'))

    expect(grupo?.archivosBanco).toEqual(['extracto-julio.csv (#1)', 'extracto-agosto.xlsx (#2)'])
    expect(grupo?.archivosContables).toEqual(['mayor-enero.xlsx (#1)'])
    expect(grupo?.detalles).toContain('Origen banco:')
    expect(grupo?.detalles).toContain('Origen contable:')

    const pendiente = result.find(item => item.comprobanteBanco === 'PEND-77')
    expect(pendiente?.archivosBanco).toEqual(['extracto-septiembre.csv (#3)'])
    expect(pendiente?.detalles).toContain('Origen banco:')
  })


  it('no cruza movimientos entre subcuentas bancarias distintas aunque coincidan fecha e importe', () => {
    const banco = [movimiento('2026-07-10', -100, 'BCO-1', 'Pago cuenta A', false, '1.1.03.01')]
    const libro = [
      movimiento('2026-07-10', -100, 'AS-A', 'Asiento cuenta A', false, '1.1.03.01'),
      movimiento('2026-07-10', -100, 'AS-B', 'Asiento cuenta B', false, '1.1.03.02')
    ]

    const result = conciliarMovimientos(banco, libro)

    expect(result).toHaveLength(2)
    expect(result[0].comprobanteContable).toBe('AS-A')
    expect(result[0].estado).toBe('parcial')
    expect(result.some(item => item.comprobanteContable === 'AS-B' && item.estado === 'no_registrado')).toBe(true)
  })

  it('no concilia automáticamente extractos sin subcuenta cuando el Libro Mayor contiene varias', () => {
    const banco = [movimiento('2026-07-10', -100, 'BCO-1', 'Pago sin cuenta asignada')]
    const libro = [
      movimiento('2026-07-10', -100, 'AS-A', 'Asiento cuenta A', false, '1.1.03.01'),
      movimiento('2026-07-10', -100, 'AS-B', 'Asiento cuenta B', false, '1.1.03.02')
    ]

    const result = conciliarMovimientos(banco, libro)

    expect(result).toHaveLength(3)
    expect(result[0].estado).toBe('no_registrado')
    expect(result[0].detalles).toContain('Movimiento presente solo en el banco')
    expect(result.filter(item => item.estado === 'perfecto' || item.estado === 'parcial')).toHaveLength(0)
  })


  it('no reserva por referencia un asiento que pertenece a otra subcuenta', () => {
    const banco = [movimiento('2026-07-10', -100, 'REF-COMUN', 'Pago cuenta A', false, '1.1.03.01')]
    const libro = [
      movimiento('2026-07-10', -100, 'REF-COMUN', 'Asiento cuenta B', false, '1.1.03.02'),
      movimiento('2026-07-10', -100, 'OTRA-REF', 'Asiento cuenta A', false, '1.1.03.01')
    ]

    const result = conciliarMovimientos(banco, libro)

    expect(result).toHaveLength(2)
    expect(result[0].comprobanteContable).toBe('OTRA-REF')
    expect(result[0].estado).toBe('parcial')
    expect(result.some(item => item.comprobanteContable === 'REF-COMUN' && item.estado !== 'no_registrado')).toBe(false)
  })

  it('agrupa cuotas solo dentro de la subcuenta explícitamente asignada', () => {
    const banco = [
      movimiento('2026-07-10', -40, 'CUOTA-A1', 'Primera cuota cuenta A', false, '1.1.03.01'),
      movimiento('2026-07-11', -60, 'CUOTA-A2', 'Segunda cuota cuenta A', false, '1.1.03.01')
    ]
    const libro = [
      movimiento('2026-07-10', -100, 'AS-A', 'Factura cuenta A', false, '1.1.03.01'),
      movimiento('2026-07-10', -100, 'AS-B', 'Factura cuenta B', false, '1.1.03.02')
    ]

    const result = conciliarMovimientos(banco, libro)
    const grupo = result.find(item => item.detalles.includes('Pagos bancarios agrupados'))

    expect(grupo).toBeDefined()
    expect(grupo?.comprobanteContable).toBe('AS-A')
    expect(grupo?.estado).toBe('parcial')
    expect(result.some(item => item.comprobanteContable === 'AS-B' && item.estado !== 'no_registrado')).toBe(false)
  })

  it('no agrupa cuotas de un extracto sin subcuenta entre varias cuentas contables', () => {
    const banco = [
      movimiento('2026-07-10', -40, 'CUOTA-1', 'Primera cuota'),
      movimiento('2026-07-11', -60, 'CUOTA-2', 'Segunda cuota')
    ]
    const libro = [
      movimiento('2026-07-10', -100, 'AS-A', 'Factura cuenta A', false, '1.1.03.01'),
      movimiento('2026-07-10', -100, 'AS-B', 'Factura cuenta B', false, '1.1.03.02')
    ]

    const result = conciliarMovimientos(banco, libro)

    expect(result).toHaveLength(4)
    expect(result.every(item => item.estado === 'no_registrado')).toBe(true)
    expect(result.some(item => item.detalles.includes('Pagos bancarios agrupados'))).toBe(false)
  })


})


describe('trazabilidad de subcuenta bancaria', () => {
  it('conserva el código de la cuenta bancaria en el resultado de conciliación', () => {
    const banco = [movimiento('2026-07-10', -100, 'CHQ-102', 'Pago proveedor', false, '1.1.02.01')]
    const libro = [movimiento('2026-07-10', -100, 'CHQ-102', 'Asiento proveedor', false, '1.1.02.01')]

    const result = conciliarMovimientos(banco, libro)

    expect(result).toHaveLength(1)
    expect(result[0].estado).toBe('perfecto')
    expect(result[0].cuentaCodigo).toBe('1.1.02.01')
  })
})
