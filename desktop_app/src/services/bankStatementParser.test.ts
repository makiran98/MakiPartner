import { describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import * as XLSX from 'xlsx'
import {
  parsearEstadoCuentaBancario,
  parsearItemsPDF,
  detectarDuplicadosEntreArchivos,
  filtrarMovimientosCuentaBancaria,
  detectarCodigosCuentaBancaria,
  evaluarCuentaContableUnica,
  detectarCuentaPadreYSubcuentas
} from './bankStatementParser'

const pdfItem = (str: string, x: number, y: number, width: number) => ({
  str,
  width,
  transform: [1, 0, 0, 1, x, y]
})

describe('parsearEstadoCuentaBancario', () => {
  it('consolida movimientos de todas las hojas XLSX y no cuenta encabezados repetidos', async () => {
    const workbook = new ExcelJS.Workbook()
    const enero = workbook.addWorksheet('Enero')
    enero.addRows([
      ['Fecha', 'Referencia', 'Descripción', 'Débito', 'Crédito'],
      ['01/07/2026', 'DEP-ENE-01', 'Depósito enero', 0, 125.5]
    ])
    const febrero = workbook.addWorksheet('Febrero')
    febrero.addRows([
      ['Fecha', 'Referencia', 'Descripción', 'Débito', 'Crédito'],
      ['02/08/2026', 'PAG-FEB-01', 'Pago febrero', 25.5, 0]
    ])

    const buffer = await workbook.xlsx.writeBuffer()
    const file = new File([buffer], 'extractos-mensuales.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.ok).toBe(true)
    expect(result.totalMovimientos).toBe(2)
    expect(result.movimientos.map(item => item.referencia)).toEqual(['DEP-ENE-01', 'PAG-FEB-01'])
    expect(result.movimientos.map(item => item.monto)).toEqual([125.5, -25.5])
    expect(result.totalCreditos).toBe(125.5)
    expect(result.totalDebitos).toBe(25.5)
    expect(result.filasConFechaInvalida).toBe(0)
    expect(result.movimientos.map(item => item.archivoOrigen)).toEqual([
      'extractos-mensuales.xlsx',
      'extractos-mensuales.xlsx'
    ])
    expect(result.movimientos.map(item => item.hojaOrigen)).toEqual(['Enero', 'Febrero'])
    expect(result.movimientos.map(item => item.filaOrigen)).toEqual([2, 2])
  })

  it('procesa hojas XLSX con columnas reordenadas usando el mapa independiente de cada hoja', async () => {
    const workbook = new ExcelJS.Workbook()
    const enero = workbook.addWorksheet('Enero')
    enero.addRows([
      ['Fecha', 'Referencia', 'Descripción', 'Débito', 'Crédito'],
      ['01/07/2026', 'DEP-ENE-01', 'Depósito enero', 0, 125.5]
    ])
    const febrero = workbook.addWorksheet('Febrero')
    febrero.addRows([
      ['Referencia', 'Fecha', 'Descripción', 'Crédito', 'Débito'],
      ['PAG-FEB-01', '02/08/2026', 'Pago febrero', 0, 25.5]
    ])

    const buffer = await workbook.xlsx.writeBuffer()
    const file = new File([buffer], 'columnas-incompatibles.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.ok).toBe(true)
    expect(result.totalMovimientos).toBe(2)
    expect(result.movimientos.map(item => item.monto)).toEqual([125.5, -25.5])
    expect(result.totalCreditos).toBe(125.5)
    expect(result.totalDebitos).toBe(25.5)
    expect(result.filasLeidas).toBe(2)
    expect(result.filasProcesadas).toBe(2)
    expect(result.filasOmitidas).toBe(0)
    expect(result.filasPendientes).toBe(0)
    expect(result.movimientos.map(item => item.hojaOrigen)).toEqual(['Enero', 'Febrero'])
    expect(result.movimientos.map(item => item.filaOrigen)).toEqual([2, 2])
  })

  it('conserva el código de cuenta al importar un Libro Mayor con varias cuentas', async () => {
    const workbook = new ExcelJS.Workbook()
    const hoja = workbook.addWorksheet('Mayor')
    hoja.addRows([
      ['Fecha', 'Código de cuenta', 'Referencia', 'Concepto', 'Debe', 'Haber'],
      ['01/07/2026', '1.1.03', 'DEP-01', 'Depósito banco', 100, 0],
      ['01/07/2026', '2.1.01', 'PROV-01', 'Proveedor', 0, 100],
      ['02/07/2026', '1.1.03.01', 'PAG-02', 'Pago banco', 0, 25]
    ])
    const buffer = await workbook.xlsx.writeBuffer()
    const file = new File([buffer], 'libro-mayor-cuentas.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    })

    const result = await parsearEstadoCuentaBancario(file, 'libro')

    expect(result.ok).toBe(true)
    expect(result.movimientos.map(m => m.cuentaCodigo)).toEqual(['1.1.03', '2.1.01', '1.1.03.01'])
  })

  it('conserva códigos de cuenta aunque cada hoja tenga columnas en distinto orden', async () => {
    const workbook = new ExcelJS.Workbook()
    workbook.addWorksheet('Enero').addRows([
      ['Fecha', 'Código de cuenta', 'Referencia', 'Concepto', 'Debe', 'Haber'],
      ['01/07/2026', '1.1.03', 'ENE-01', 'Depósito', 100, 0]
    ])
    workbook.addWorksheet('Febrero').addRows([
      ['Haber', 'Concepto', 'Código de cuenta', 'Fecha', 'Referencia', 'Debe'],
      [25, 'Pago', '1.1.03.02', '02/07/2026', 'FEB-01', 0]
    ])
    const buffer = await workbook.xlsx.writeBuffer()
    const file = new File([buffer], 'mayor-multihoja-cuentas.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    })

    const result = await parsearEstadoCuentaBancario(file, 'libro')

    expect(result.ok).toBe(true)
    expect(result.movimientos.map(m => m.cuentaCodigo)).toEqual(['1.1.03', '1.1.03.02'])
    expect(result.movimientos.map(m => m.monto)).toEqual([100, -25])
  })

  it('normaliza Debe/Haber por hoja en un Libro Mayor XLSX con columnas reordenadas', async () => {
    const workbook = new ExcelJS.Workbook()
    const enero = workbook.addWorksheet('Enero')
    enero.addRows([
      ['Fecha', 'Referencia', 'Concepto', 'Debe', 'Haber'],
      ['01/07/2026', 'DEP-ENE-01', 'Cobro enero', 125.5, 0]
    ])
    const febrero = workbook.addWorksheet('Febrero')
    febrero.addRows([
      ['Referencia', 'Haber', 'Concepto', 'Fecha', 'Debe'],
      ['PAG-FEB-01', 25.5, 'Pago febrero', '02/08/2026', 0]
    ])

    const buffer = await workbook.xlsx.writeBuffer()
    const file = new File([buffer], 'libro-mayor-multisheet.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    })
    const result = await parsearEstadoCuentaBancario(file, 'libro')

    expect(result.totalMovimientos).toBe(2)
    expect(result.movimientos.map(item => item.monto)).toEqual([125.5, -25.5])
    expect(result.movimientos.map(item => item.hojaOrigen)).toEqual(['Enero', 'Febrero'])
    expect(result.totalCreditos).toBe(125.5)
    expect(result.totalDebitos).toBe(25.5)
  })

  it('no compara saldos consecutivos entre hojas distintas', async () => {
    const workbook = new ExcelJS.Workbook()
    const enero = workbook.addWorksheet('Enero')
    enero.addRows([
      ['Fecha', 'Referencia', 'Descripción', 'Débito', 'Crédito', 'Saldo'],
      ['01/07/2026', 'DEP-ENE', 'Depósito enero', 0, 100, 100]
    ])
    const febrero = workbook.addWorksheet('Febrero')
    febrero.addRows([
      ['Fecha', 'Referencia', 'Descripción', 'Débito', 'Crédito', 'Saldo'],
      ['01/08/2026', 'DEP-FEB', 'Depósito febrero', 0, 50, 50]
    ])

    const buffer = await workbook.xlsx.writeBuffer()
    const file = new File([buffer], 'saldos-por-hoja.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(2)
    expect(result.advertencias.some(texto => texto.includes('Control de integridad'))).toBe(false)
  })

  it('usa el número físico de fila de Excel en las advertencias', async () => {
    const workbook = new ExcelJS.Workbook()
    const hoja = workbook.addWorksheet('Movimientos')
    hoja.addRow(['Fecha', 'Referencia', 'Descripción', 'Débito', 'Crédito'])
    hoja.getRow(2).values = []
    hoja.addRow(['01/07/2026', 'BAD-01', 'Importe ilegible', 'NO-DISPONIBLE', 0])

    const buffer = await workbook.xlsx.writeBuffer()
    const file = new File([buffer], 'fila-fisica.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(0)
    expect(result.advertencias).toContain(
      'Fila 3: importe inválido en Débito/Crédito; se omitió para evitar alterar los totales.'
    )
  })

  it('importa todas las hojas de un XLS binario con encabezados independientes', async () => {
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
      ['Fecha', 'Referencia', 'Descripción', 'Débito', 'Crédito'],
      ['01/07/2026', 'XLS-ENE', 'Depósito', 0, 80]
    ]), 'Enero')
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
      ['Referencia', 'Fecha', 'Concepto', 'Crédito', 'Débito'],
      ['XLS-FEB', '02/08/2026', 'Pago', 0, 20]
    ]), 'Febrero')
    const buffer = XLSX.write(workbook, { type: 'array', bookType: 'xls' })
    const file = new File([buffer], 'extractos-mensuales.xls', { type: 'application/vnd.ms-excel' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(2)
    expect(result.movimientos.map(item => item.monto)).toEqual([80, -20])
    expect(result.movimientos.map(item => item.hojaOrigen)).toEqual(['Enero', 'Febrero'])
    expect(result.movimientos.map(item => item.filaOrigen)).toEqual([2, 2])
  })

  it('conserva la fila física cuando el rango usado de una hoja XLS empieza después de A1', async () => {
    const workbook = XLSX.utils.book_new()
    const hoja = XLSX.utils.aoa_to_sheet([
      ['Fecha', 'Referencia', 'Descripción', 'Débito', 'Crédito'],
      ['01/07/2026', 'XLS-OFFSET', 'Importe ilegible', 'NO-DISPONIBLE', 0]
    ])
    // SheetJS no aplica origin en aoa_to_sheet; desplaza explícitamente las celdas a las filas 5 y 6.
    for (const address of Object.keys(hoja).filter(key => !key.startsWith('!'))) {
      const cell = XLSX.utils.decode_cell(address)
      cell.r += 4
      hoja[XLSX.utils.encode_cell(cell)] = hoja[address]
      delete hoja[address]
    }
    hoja['!ref'] = 'A5:E6'
    // Asegura que el fixture realmente empieza en la fila física 5; evita una prueba falsa positiva.
    expect(XLSX.utils.decode_range(hoja['!ref']).s.r).toBe(4)
    XLSX.utils.book_append_sheet(workbook, hoja, 'Movimientos')
    const buffer = XLSX.write(workbook, { type: 'array', bookType: 'xls' })
    const file = new File([buffer], 'rango-desplazado.xls', { type: 'application/vnd.ms-excel' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(0)
    expect(result.advertencias).toContain(
      'Fila 6: importe inválido en Débito/Crédito; se omitió para evitar alterar los totales.'
    )
  })

  it('encuentra encabezados desplazados por títulos y conserva la fila física XLSX', async () => {
    const workbook = new ExcelJS.Workbook()
    const hoja = workbook.addWorksheet('Estado')
    hoja.addRows([
      ['Estado de cuenta - julio'],
      ['Cuenta corriente'],
      [],
      ['Fecha', 'Referencia', 'Detalle', 'Débito', 'Crédito'],
      ['01/07/2026', 'HDR-01', 'Depósito', 0, 45]
    ])
    const buffer = await workbook.xlsx.writeBuffer()
    const file = new File([buffer], 'encabezado-desplazado.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(1)
    expect(result.movimientos[0].hojaOrigen).toBe('Estado')
    expect(result.movimientos[0].filaOrigen).toBe(5)
  })

  it('detiene de forma segura la importación si una hoja no tiene encabezados reconocibles', async () => {
    const workbook = new ExcelJS.Workbook()
    workbook.addWorksheet('Valida').addRows([
      ['Fecha', 'Referencia', 'Descripción', 'Débito', 'Crédito'],
      ['01/07/2026', 'OK-01', 'Depósito', 0, 45]
    ])
    workbook.addWorksheet('Sin formato').addRows([
      ['Reporte auxiliar'],
      ['Totales del mes', 100]
    ])
    const buffer = await workbook.xlsx.writeBuffer()
    const file = new File([buffer], 'hoja-no-reconocida.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.ok).toBe(false)
    expect(result.totalMovimientos).toBe(0)
    expect(result.advertencias.some(texto => texto.includes('Sin formato'))).toBe(true)
  })

  it('detecta punto y coma aunque los importes tengan comas decimales y pocas columnas', async () => {
    const csv = [
      'Fecha;Descripción;Valor',
      '01/07/2026;Depósito inicial;1.234,56',
      '02/07/2026;Pago proveedor;25,50',
      '03/07/2026;Comisión bancaria;10,00'
    ].join('\n')

    const file = new File([csv], 'extracto-simple.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(3)
    expect(result.movimientos.map(item => item.monto)).toEqual([1234.56, -25.5, -10])
    expect(result.totalCreditos).toBe(1234.56)
    expect(result.totalDebitos).toBe(35.5)
  })

  it('interpreta importes con código ISO de moneda y signo menos Unicode', async () => {
    const csv = [
      'Fecha;Descripción;Valor',
      '01/07/2026;Depósito;USD 1.234,56',
      '02/07/2026;Pago; (USD 25,50)',
      '03/07/2026;Ajuste;−10,00'
    ].join('\n')

    const file = new File([csv], 'importes-con-moneda.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(3)
    expect(result.movimientos.map(item => item.monto)).toEqual([1234.56, -25.5, -10])
    expect(result.totalCreditos).toBe(1234.56)
    expect(result.totalDebitos).toBe(35.5)
  })

  it('lee débitos y créditos de un CSV con formato decimal ecuatoriano', async () => {
    const csv = [
      'Fecha;Referencia;Descripción;Débito;Crédito;Saldo',
      '01/07/2026;DEP-100;Depósito en efectivo;0;1.500,00;1.500,00',
      '08/07/2026;CHQ-055;Pago cheque;500,00;0;1.000,00',
      '10/07/2026;TRF-889;Transferencia recibida;0;3.200,00;4.200,00',
      '16/07/2026;COM-01;Comisión transferencias;5,50;0;4.194,50'
    ].join('\n')

    const file = new File([csv], 'extracto.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.ok).toBe(true)
    expect(result.totalMovimientos).toBe(4)
    expect(result.movimientos.map(item => item.monto)).toEqual([1500, -500, 3200, -5.5])
    expect(result.movimientos[3].esGastoBancario).toBe(true)
    expect(result.totalDebitos).toBe(505.5)
    expect(result.totalCreditos).toBe(4700)
  })

  it('conserva el número físico de fila CSV cuando existen líneas vacías', async () => {
    const csv = [
      'Fecha;Referencia;Descripción;Débito;Crédito',
      '',
      '01/07/2026;DEP-01;Depósito;0;100,00'
    ].join('\n')
    const file = new File([csv], 'extracto-con-linea-vacia.csv', { type: 'text/csv' })

    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(1)
    expect(result.movimientos[0].filaOrigen).toBe(3)
  })

  it('advierte saltos de saldo que no cuadran sin perder los movimientos', async () => {
    const csv = [
      'Fecha;Referencia;Descripción;Débito;Crédito;Saldo',
      '01/07/2026;DEP-01;Depósito;0;100,00;100,00',
      '02/07/2026;PAG-01;Pago proveedor;25,00;0;75,00',
      '03/07/2026;PAG-02;Pago omitido en saldo;10,00;0;20,00',
      '04/07/2026;DEP-02;Depósito;0;50,00;70,00'
    ].join('\n')
    const file = new File([csv], 'saldos-inconsistentes.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(4)
    expect(result.movimientos.map(item => item.monto)).toEqual([100, -25, -10, 50])
    expect(result.advertencias.some(texto => texto.includes('Control de integridad'))).toBe(true)
    expect(result.advertencias.some(texto => texto.includes('Filas 3-4'))).toBe(true)
  })

  it('importa miles de filas XLSX conservando el total y la trazabilidad', async () => {
    const workbook = new ExcelJS.Workbook()
    const hoja = workbook.addWorksheet('Movimientos')
    hoja.addRow(['Fecha', 'Referencia', 'Descripción', 'Débito', 'Crédito'])
    for (let indice = 0; indice < 2500; indice++) {
      hoja.addRow([
        '01/07/2026',
        'XLSX-' + indice,
        'Movimiento ' + indice,
        0,
        indice + 1
      ])
    }
    const buffer = await workbook.xlsx.writeBuffer()
    const file = new File([buffer], 'extracto-xlsx-2500.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    })

    const result = await parsearEstadoCuentaBancario(file)

    expect(result.ok).toBe(true)
    expect(result.totalMovimientos).toBe(2500)
    expect(result.filasLeidas).toBe(2500)
    expect(result.filasProcesadas).toBe(2500)
    expect(result.filasOmitidas).toBe(0)
    expect(result.movimientos[0].referencia).toBe('XLSX-0')
    expect(result.movimientos[2499].referencia).toBe('XLSX-2499')
    expect(result.movimientos[2499].filaOrigen).toBe(2501)
  })

  it('procesa miles de líneas y verifica la continuidad de saldos sin omitir registros', async () => {
    const filas = ['Fecha;Referencia;Descripción;Débito;Crédito;Saldo']
    for (let i = 1; i <= 2500; i++) {
      filas.push(`01/07/2026;TRF-${i};Movimiento ${i};0;1,00;${(1000 + i).toFixed(2).replace('.', ',')}`)
    }
    const file = new File([filas.join('\n')], 'extracto-2500.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(2500)
    expect(result.totalCreditos).toBe(2500)
    expect(result.movimientos[0].referencia).toBe('TRF-1')
    expect(result.movimientos[2499].referencia).toBe('TRF-2500')
    expect(result.advertencias.some(texto => texto.includes('Control de integridad'))).toBe(false)
  })

  it('no clasifica retenciones ni IVA de comisiones como gasto bancario automático', async () => {
    const csv = [
      'Fecha;Referencia;Descripción;Débito;Crédito;Saldo',
      '01/07/2026;RET-01;Retención IVA Banco;5,00;0;995,00',
      '02/07/2026;RET-02;Retención fuente banco;2,00;0;993,00',
      '03/07/2026;IVA-01;IVA comisión banco;0,75;0;992,25',
      '04/07/2026;COM-01;Comisión bancaria;3,50;0;988,75'
    ].join('\n')

    const file = new File([csv], 'cargos-y-retenciones.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(4)
    expect(result.movimientos.slice(0, 3).every(item => !item.esGastoBancario)).toBe(true)
    expect(result.movimientos[3].esGastoBancario).toBe(true)
  })

  it('advierte importes ilegibles en vez de omitirlos silenciosamente', async () => {
    const csv = [
      'Fecha;Descripción;Valor',
      '01/07/2026;Depósito válido;100,00',
      '02/07/2026;Pago con importe ilegible;NO-DISPONIBLE'
    ].join('\n')

    const file = new File([csv], 'importe-ilegible.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(1)
    expect(result.totalCreditos).toBe(100)
    expect(result.advertencias).toContain(
      'Fila 3: importe inválido en la columna Monto/Valor; se omitió para evitar alterar los totales.'
    )
  })

  it('advierte importes ilegibles en columnas de débito y crédito', async () => {
    const csv = [
      'Fecha;Descripción;Débito;Crédito',
      '01/07/2026;Pago proveedor;NO-DISPONIBLE;0',
      '02/07/2026;Depósito válido;0;50,00'
    ].join('\n')

    const file = new File([csv], 'debito-ilegible.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(1)
    expect(result.totalCreditos).toBe(50)
    expect(result.advertencias).toContain(
      'Fila 2: importe inválido en Débito/Crédito; se omitió para evitar alterar los totales.'
    )
  })

  it('advierte y contabiliza filas con importe pero sin fecha', async () => {
    const csv = [
      'Fecha;Referencia;Descripción;Débito;Crédito',
      ';SIN-FECHA;Pago sin fecha;25,00;0',
      '01/03/2026;OK-01;Movimiento válido;0;50,00'
    ].join('\n')
    const file = new File([csv], 'movimiento-sin-fecha.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(1)
    expect(result.filasConFechaInvalida).toBe(1)
    expect(result.filasOmitidas).toBe(1)
    expect(result.movimientos[0].referencia).toBe('OK-01')
    expect(result.advertencias).toContain(
      'Fila 2: contiene un importe, pero no tiene fecha; se omitió y requiere revisión.'
    )
  })

  it('descarta fechas imposibles y advierte cuántas filas omitió', async () => {
    const csv = [
      'Fecha;Referencia;Descripción;Débito;Crédito;Saldo',
      '31/02/2026;INV-01;Pago proveedor;100,00;0;900,00',
      '2026-03-01;DEP-01;Depósito válido;0;50,00;950,00'
    ].join('\n')

    const file = new File([csv], 'fechas-invalidas.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(1)
    expect(result.movimientos[0].fecha).toBe('01/03/2026')
    expect(result.advertencias.some(texto => texto.includes('1 fila(s)'))).toBe(true)
  })

  it('expone conteos de filas omitidas por fecha, importe y ambigüedad', async () => {
    const csv = [
      'Fecha;Referencia;Descripción;Débito;Crédito',
      '31/02/2026;BAD-FECHA;Fecha inválida;10,00;0',
      '01/03/2026;BAD-IMPORTE;Importe inválido;NO-DISPONIBLE;0',
      '02/03/2026;AMB-01;Débito y crédito;10,00;10,00',
      '03/03/2026;OK-01;Movimiento válido;5,00;0'
    ].join('\n')
    const file = new File([csv], 'conteo-filas.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(1)
    expect(result.filasLeidas).toBe(4)
    expect(result.filasProcesadas).toBe(1)
    expect(result.filasOmitidas).toBe(3)
    expect(result.filasPendientes).toBe(0)
    expect(result.filasConFechaInvalida).toBe(1)
    expect(result.filasConImporteInvalido).toBe(1)
    expect(result.filasAmbiguas).toBe(1)
  })
  it('valida las fechas ISO y DD/MM/AAAA sin aceptar días fuera del mes', async () => {
    const csv = [
      'Fecha;Referencia;Descripción;Débito;Crédito',
      '2026-02-30;BAD-01;Fecha imposible;100,00;0',
      '29/02/2028;OK-01;Fecha bisiesta;0;100,00'
    ].join('\n')

    const file = new File([csv], 'fechas-bisiestas.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(1)
    expect(result.movimientos[0].fecha).toBe('29/02/2028')
    expect(result.advertencias.some(texto => texto.includes('1 fila(s)'))).toBe(true)
  })

  it('determina el signo desde tipo de operación cuando solo existe una columna valor', async () => {
    const csv = [
      'Fecha;Tipo;Descripción;Valor',
      '01/07/2026;DÉBITO;RETIRO EN CAJERO;25,00',
      '02/07/2026;CRÉDITO;DEPÓSITO EN EFECTIVO;100,00'
    ].join('\n')

    const file = new File([csv], 'movimientos.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(2)
    expect(result.movimientos.map(item => item.monto)).toEqual([-25, 100])
  })

  it('admite archivos que solo contienen una columna de débitos', async () => {
    const csv = [
      'Fecha;Descripción;Débito',
      '08/07/26;Pago cheque;500,00',
      '09/07/26;Pago transferencia;-125,75'
    ].join('\n')

    const file = new File([csv], 'debitos.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(2)
    expect(result.movimientos[0].fecha).toBe('08/07/2026')
    expect(result.movimientos.map(item => item.monto)).toEqual([-500, -125.75])
  })
})

describe('detectarCodigosCuentaBancaria', () => {
  it('identifica Bancos desde el plan contable y no confunde Cuentas por Cobrar', () => {
    const codigos = detectarCodigosCuentaBancaria([
      { codigo: '1.1.01', nombre: 'Caja General', tipo: 'activo' },
      { codigo: '1.1.02', nombre: 'Bancos', tipo: 'activo' },
      { codigo: '1.1.03', nombre: 'Cuentas por Cobrar Clientes', tipo: 'activo' },
      { codigo: '1.1.04', nombre: 'Banco Pichincha', tipo: 'activo' },
      { codigo: '1.1.06', nombre: 'Cuenta corriente bancaria', tipo: 'activo' },
      { codigo: '2.1.01', nombre: 'Banco por Pagar', tipo: 'pasivo' }
    ])

    expect(codigos).toEqual(['1.1.02', '1.1.04', '1.1.06'])
  })
})

describe('filtrarMovimientosCuentaBancaria', () => {
  it('calcula débitos y créditos únicamente de las cuentas bancarias y subcuentas seleccionadas', () => {
    const result = filtrarMovimientosCuentaBancaria([
      { cuentaCodigo: '1.1.02.01', monto: 1500 },
      { cuentaCodigo: '1.1.02.01', monto: -500 },
      { cuentaCodigo: '1.1.02.02', monto: 3200 },
      { cuentaCodigo: '1.1.03', monto: 999 },
      { cuentaCodigo: '2.1.01', monto: -800 },
      { cuentaCodigo: '', monto: 999 }
    ], ['1.1.02'])

    expect(result.movimientos).toHaveLength(3)
    expect(result.totalDebitos).toBe(500)
    expect(result.totalCreditos).toBe(4700)
    expect(result.cuentas).toEqual(['1.1.02.01', '1.1.02.02'])
    expect(result.excluidos).toBe(3)
    expect(result.sinCodigo).toBe(1)
  })

  it('acepta códigos con descripción anexa sin incluir cuentas ajenas', () => {
    const result = filtrarMovimientosCuentaBancaria([
      { cuentaCodigo: '1.1.02 - Bancos', id: 'banco' },
      { cuentaCodigo: '1.1.02.01 Produbanco', id: 'subcuenta' },
      { cuentaCodigo: '1.1.03 - Cuentas por Cobrar', id: 'clientes' }
    ], ['1.1.02'])

    expect(result.movimientos.map(item => item.id)).toEqual(['banco', 'subcuenta'])
    expect(result.excluidos).toBe(1)
  })
})

describe('detectarCuentaPadreYSubcuentas', () => {
  it('detecta movimientos en la cuenta padre y una subcuenta', () => {
    expect(detectarCuentaPadreYSubcuentas(['1.1.03', '1.1.03.01'])).toBe(true)
  })

  it('no confunde dos subcuentas hermanas con una cuenta padre', () => {
    expect(detectarCuentaPadreYSubcuentas(['1.1.03.01', '1.1.03.02'])).toBe(false)
  })

  it('acepta una cuenta única sin subcuentas', () => {
    expect(detectarCuentaPadreYSubcuentas(['1.1.03'])).toBe(false)
  })

  it('normaliza espacios y descripciones anexas al código', () => {
    expect(detectarCuentaPadreYSubcuentas(['1.1.03 - Banco principal', '1.1.03.01 Cuenta corriente'])).toBe(true)
  })
})

describe('parsearEstadoCuentaBancario en modo libro', () => {
  it('interpreta Cargo como salida y Abono como entrada en el Libro Mayor de demostración', async () => {
    const csv = [
      'Fecha,Concepto,Referencia,Cargo,Abono',
      '2026-07-01,Cobro Factura 001,DEP-100,0,1500.00',
      '2026-07-05,Pago Proveedor A (Cheque),CHQ-055,500.00,0',
      '2026-07-10,Cobro Factura 002 (Transferencia),TRF-889,0,3200.00',
      '2026-07-14,Pago Proveedor B (Cheque no cobrado aún),CHQ-056,800.00,0',
      '2026-07-20,Cobro Factura 003,DEP-101,0,1200.00',
      '2026-07-25,Pago Nómina,NOM-07,2500.00,0'
    ].join('\n')

    const file = new File([csv], 'libro-mayor.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file, 'libro')

    expect(result.totalMovimientos).toBe(6)
    expect(result.movimientos.map(item => item.monto)).toEqual([1500, -500, 3200, -800, 1200, -2500])
  })

  it('interpreta Debe como entrada y Haber como salida en la cuenta bancaria', async () => {
    const csv = [
      'Fecha;Concepto;Referencia;Debe;Haber',
      '01/07/2026;Cobro cliente;DEP-100;1500,00;0',
      '05/07/2026;Pago proveedor;CHQ-055;0;500,00'
    ].join('\n')

    const file = new File([csv], 'mayor-debe-haber.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file, 'libro')

    expect(result.totalMovimientos).toBe(2)
    expect(result.movimientos.map(item => item.monto)).toEqual([1500, -500])
  })
})

describe('clasificación conservadora de cargos bancarios', () => {
  it('no confunde pagos de cheques o compras con comisiones bancarias', async () => {
    const csv = [
      'Fecha;Descripción;Débito',
      '10/07/2026;Emisión cheque proveedor;30,00',
      '11/07/2026;Cargo por compra con tarjeta;12,00',
      '12/07/2026;Mantenimiento cuenta corriente;5,00',
      '13/07/2026;Comisión transferencias;1,00'
    ].join('\n')

    const file = new File([csv], 'cargos.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(4)
    expect(result.movimientos.map(item => item.esGastoBancario)).toEqual([false, false, true, true])
  })
})

describe('parsearItemsPDF', () => {
  it('separa las filas y asigna el signo usando las columnas Retiros y Depósitos', () => {
    const items = [
      pdfItem('FECHA', 10, 700, 40),
      pdfItem('DESCRIPCIÓN', 100, 700, 100),
      pdfItem('RETIROS (-)', 300, 700, 60),
      pdfItem('DEPÓSITOS (+)', 430, 700, 80),

      pdfItem('01/07/2026', 10, 675, 55),
      pdfItem('DEPOSITO EN EFECTIVO DEP-100', 100, 675, 190),
      pdfItem('$1,500.00', 455, 675, 50),

      pdfItem('08/07/2026', 10, 655, 55),
      pdfItem('COBRO CHEQUE CHQ-055', 100, 655, 150),
      pdfItem('$500.00', 310, 655, 50),

      pdfItem('10/07/2026', 10, 635, 55),
      pdfItem('TRANSFERENCIA RECIBIDA TRF-889', 100, 635, 190),
      pdfItem('$3,200.00', 455, 635, 50),

      pdfItem('15/07/2026', 10, 615, 55),
      pdfItem('NOTA DE DEBITO MANTENIMIENTO', 100, 615, 190),
      pdfItem('$25.00', 310, 615, 50),

      pdfItem('16/07/2026', 10, 595, 55),
      pdfItem('COMISION TRANSFERENCIAS COM-01', 100, 595, 190),
      pdfItem('$5.50', 310, 595, 50),

      pdfItem('21/07/2026', 10, 585, 55),
      pdfItem('DEPOSITO CHEQUE DEP-101', 100, 585, 190),
      pdfItem('$1,200.00', 455, 585, 50),

      pdfItem('25/07/2026', 10, 575, 55),
      pdfItem('TRANSFERENCIA PAGO NOMINA', 100, 575, 190),
      pdfItem('$2,500.00', 310, 575, 50),

      pdfItem('30/07/2026', 10, 565, 55),
      pdfItem('TRANSFERENCIA DESCONOCIDA', 100, 565, 220),
      pdfItem('$450.00', 455, 565, 50)
    ]

    const result = parsearItemsPDF(items, 1)

    expect(result).toHaveLength(8)
    expect(result.map(item => item.monto)).toEqual([1500, -500, 3200, -25, -5.5, 1200, -2500, 450])
    expect(result[0].referencia).toBe('DEP-100')
    expect(result[4].esGastoBancario).toBe(true)
    expect(result[7].esGastoBancario).toBe(false)
  })

  it('conserva las columnas detectadas cuando la página siguiente omite la cabecera', () => {
    const anchors: any = {}
    const firstPage = [
      pdfItem('FECHA', 10, 700, 40),
      pdfItem('DESCRIPCIÓN', 100, 700, 100),
      pdfItem('RETIROS (-)', 300, 700, 60),
      pdfItem('DEPÓSITOS (+)', 430, 700, 80),
      pdfItem('01/07/2026', 10, 675, 55),
      pdfItem('DEPÓSITO EN EFECTIVO DEP-100', 100, 675, 190),
      pdfItem('$1,500.00', 455, 675, 50)
    ]
    const secondPage = [
      pdfItem('08/07/2026', 10, 700, 55),
      pdfItem('PAGO CHEQUE CHQ-055', 100, 700, 170),
      pdfItem('$500.00', 310, 700, 50)
    ]

    const first = parsearItemsPDF(firstPage, 1, anchors)
    const second = parsearItemsPDF(secondPage, 2, anchors)

    expect(first[0].monto).toBe(1500)
    expect(second[0].monto).toBe(-500)
  })

  it('invierte Debe/Haber al leer un Libro Mayor en PDF', () => {
    const items = [
      pdfItem('FECHA', 10, 700, 40),
      pdfItem('DESCRIPCIÓN', 100, 700, 100),
      pdfItem('DEBE', 300, 700, 40),
      pdfItem('HABER', 430, 700, 45),
      pdfItem('01/07/2026', 10, 675, 55),
      pdfItem('COBRO CLIENTE DEP-100', 100, 675, 160),
      pdfItem('1.500,00', 300, 675, 55),
      pdfItem('05/07/2026', 10, 655, 55),
      pdfItem('PAGO PROVEEDOR CHQ-055', 100, 655, 160),
      pdfItem('500,00', 430, 655, 55)
    ]

    const result = parsearItemsPDF(items, 1, {}, 'libro')

    expect(result.map(item => item.monto)).toEqual([1500, -500])
  })

  it('extrae el código de cuenta del Libro Mayor PDF y no lo confunde con un importe', () => {
    const items = [
      pdfItem('FECHA', 10, 700, 40),
      pdfItem('CÓDIGO DE CUENTA', 90, 700, 115),
      pdfItem('CONCEPTO', 230, 700, 80),
      pdfItem('DEBE', 390, 700, 40),
      pdfItem('HABER', 490, 700, 45),
      pdfItem('01/07/2026', 10, 675, 55),
      pdfItem('1.1.03.01', 90, 675, 65),
      pdfItem('DEPÓSITO CLIENTE DEP-100', 230, 675, 145),
      pdfItem('1.500,00', 390, 675, 55),
      pdfItem('02/07/2026', 10, 655, 55),
      pdfItem('2.1.01', 90, 655, 45),
      pdfItem('PAGO PROVEEDOR PROV-01', 230, 655, 145),
      pdfItem('500,00', 490, 655, 55)
    ]

    const result = parsearItemsPDF(items, 1, {}, 'libro')

    expect(result).toHaveLength(2)
    expect(result.map(item => item.cuentaCodigo)).toEqual(['1.1.03.01', '2.1.01'])
    expect(result.map(item => item.monto)).toEqual([1500, -500])
    expect(result.map(item => item.descripcion)).toEqual(['DEPÓSITO CLIENTE DEP-100', 'PAGO PROVEEDOR PROV-01'])
  })

  it('conserva códigos numéricos con puntos como referencia/descripción en extractos bancarios PDF', () => {
    const items = [
      pdfItem('FECHA', 10, 700, 40),
      pdfItem('DESCRIPCIÓN', 100, 700, 100),
      pdfItem('RETIROS (-)', 300, 700, 60),
      pdfItem('DEPÓSITOS (+)', 430, 700, 80),
      pdfItem('09/07/2026', 10, 675, 55),
      pdfItem('1.1.03.01', 100, 675, 65),
      pdfItem('DEPÓSITO CLIENTE', 180, 675, 130),
      pdfItem('$50.00', 455, 675, 50)
    ]

    const result = parsearItemsPDF(items, 1, {}, 'banco')

    expect(result).toHaveLength(1)
    expect(result[0].monto).toBe(50)
    expect(result[0].descripcion).toContain('1.1.03.01')
  })

  it('reconoce un débito PDF con importe encerrado entre paréntesis', () => {
    const items = [
      pdfItem('FECHA', 10, 700, 40),
      pdfItem('DESCRIPCIÓN', 100, 700, 100),
      pdfItem('RETIROS (-)', 300, 700, 60),
      pdfItem('DEPÓSITOS (+)', 430, 700, 80),
      pdfItem('09/07/2026', 10, 675, 55),
      pdfItem('COMISIÓN BANCARIA', 100, 675, 150),
      pdfItem('($25.00)', 310, 675, 55)
    ]

    const result = parsearItemsPDF(items)

    expect(result).toHaveLength(1)
    expect(result[0].monto).toBe(-25)
    expect(result[0].esGastoBancario).toBe(true)
  })

})


describe('auditoría de filas omitidas en PDF', () => {
  it('cuenta filas con importe sin fecha y filas con fecha sin importe, sin perder la fila válida', () => {
    const diagnostics = {
      filasLeidas: 0,
      filasProcesadas: 0,
      filasOmitidas: 0,
      filasConFechaInvalida: 0,
      filasConImporteInvalido: 0
    }
    const items = [
      pdfItem('FECHA', 10, 700, 40),
      pdfItem('DESCRIPCIÓN', 100, 700, 100),
      pdfItem('RETIROS (-)', 300, 700, 60),
      pdfItem('DEPÓSITOS (+)', 430, 700, 80),

      pdfItem('PAGO SIN FECHA', 100, 675, 130),
      pdfItem('$25.00', 310, 675, 50),

      pdfItem('08/12/2026', 10, 655, 55),
      pdfItem('DEPÓSITO SIN IMPORTE', 100, 655, 150),

      pdfItem('09/12/2026', 10, 635, 55),
      pdfItem('DEPÓSITO VÁLIDO DEP-09', 100, 635, 160),
      pdfItem('$50.00', 455, 635, 50)
    ]

    const result = parsearItemsPDF(items, 1, {}, 'banco', diagnostics)

    expect(result).toHaveLength(1)
    expect(result[0].referencia).toBe('DEP-09')
    expect(diagnostics).toEqual({
      filasLeidas: 3,
      filasProcesadas: 1,
      filasOmitidas: 2,
      filasConFechaInvalida: 1,
      filasConImporteInvalido: 1
    })
  })
})

describe('controles de ambigüedad y duplicados del parser', () => {
  it('omite filas con débito y crédito simultáneos y deja una advertencia explícita', async () => {
    const csv = [
      'Fecha;Referencia;Descripción;Débito;Crédito',
      '08/12/2026;AMB-01;Fila ambigua;100,00;100,00',
      '08/12/2026;OK-01;Pago válido;25,00;'
    ].join('\n')
    const file = new File([csv], 'ambiguedad.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file, 'banco')

    expect(result.totalMovimientos).toBe(1)
    expect(result.movimientos[0].referencia).toBe('OK-01')
    expect(result.movimientos[0].monto).toBe(-25)
    expect(result.advertencias.some(texto => texto.includes('simultáneos en Débito y Crédito'))).toBe(true)
  })

  it('detecta posibles duplicados por fecha, referencia e importe sin borrar filas', async () => {
    const csv = [
      'Fecha;Referencia;Descripción;Débito;Crédito',
      '08/12/2026;DUP-01;Pago servicio;10,00;',
      '08/12/2026;DUP-01;Pago servicio;10,00;'
    ].join('\n')
    const file = new File([csv], 'duplicados.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file, 'banco')

    expect(result.totalMovimientos).toBe(2)
    expect(result.totalDebitos).toBe(20)
    expect(result.advertencias.some(texto => texto.includes('posible(s) duplicado(s)'))).toBe(true)
  })

  it('omite asientos con Debe y Haber simultáneos en modo libro', async () => {
    const csv = [
      'Fecha;Referencia;Descripción;Debe;Haber',
      '08/12/2026;AMB-02;Asiento ambiguo;50,00;50,00',
      '08/12/2026;OK-02;Débito de banco;75,00;'
    ].join('\n')
    const file = new File([csv], 'libro-ambiguo.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file, 'libro')

    expect(result.totalMovimientos).toBe(1)
    expect(result.movimientos[0].referencia).toBe('OK-02')
    expect(result.movimientos[0].monto).toBe(75)
    expect(result.advertencias.some(texto => texto.includes('simultáneos en Debe y Haber'))).toBe(true)
  })
})


describe('detectarDuplicadosEntreArchivos', () => {
  it('advierte referencias iguales entre archivos y conserva la decisión al usuario', () => {
    const movimientos = [
      { fechaRaw: '08/12/2026', comprobante: 'TRF-100', montoNum: -25, archivoOrigen: 'banco-a.csv' },
      { fechaRaw: '08/12/2026', comprobante: ' trf-100 ', montoNum: -25, archivoOrigen: 'banco-b.csv' }
    ]
    const advertencias = detectarDuplicadosEntreArchivos(movimientos, 'Estados de cuenta bancarios')

    expect(advertencias).toHaveLength(1)
    expect(advertencias[0]).toContain('1 posible(s) movimiento(s) repetido(s)')
    expect(movimientos).toHaveLength(2)
  })

  it('no advierte operaciones iguales repetidas dentro del mismo archivo', () => {
    const movimientos = [
      { fechaRaw: '08/12/2026', comprobante: 'TRF-100', montoNum: -25, archivoOrigen: 'banco.csv' },
      { fechaRaw: '08/12/2026', comprobante: 'TRF-100', montoNum: -25, archivoOrigen: 'banco.csv' }
    ]

    expect(detectarDuplicadosEntreArchivos(movimientos, 'Banco')).toEqual([])
  })

  it('ignora referencias sintéticas y movimientos con fecha o importe distinto', () => {
    const movimientos = [
      { fechaRaw: '08/12/2026', comprobante: 'BCO-12', montoNum: -25, archivoOrigen: 'a.csv' },
      { fechaRaw: '08/12/2026', comprobante: 'BCO-12', montoNum: -25, archivoOrigen: 'b.csv' },
      { fechaRaw: '08/12/2026', comprobante: 'TRF-100', montoNum: -25, archivoOrigen: 'a.csv' },
      { fechaRaw: '09/12/2026', comprobante: 'TRF-100', montoNum: -25, archivoOrigen: 'b.csv' }
    ]

    expect(detectarDuplicadosEntreArchivos(movimientos, 'Banco')).toEqual([])
  })
})


describe('fechas no normalizadas', () => {
  it('conserva el movimiento con fecha desconocida y advierte que no puede conciliarse automáticamente', async () => {
    const csv = [
      'Fecha;Referencia;Descripción;Débito;Crédito',
      'fecha pendiente;REF-77;Pago con fecha por verificar;25,00;0',
      '09/12/2026;REF-78;Pago con fecha válida;10,00;0'
    ].join('\n')
    const file = new File([csv], 'fechas-no-normalizadas.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(2)
    expect(result.filasConFechaNoNormalizada).toBe(1)
    expect(result.movimientos[0].fecha).toBe('fecha pendiente')
    expect(result.advertencias.some(texto => texto.includes('no se conciliará automáticamente'))).toBe(true)
  })

  it('permite una sola subcuenta bancaria y bloquea lotes con varias', () => {
    const unaCuenta = evaluarCuentaContableUnica([
      { cuentaCodigo: '1.1.03.01' },
      { cuentaCodigo: '1.1.03.01' },
      { cuentaCodigo: '' }
    ])
    expect(unaCuenta).toEqual({ esUnica: true, cuentas: ['1.1.03.01'] })

    const variasCuentas = evaluarCuentaContableUnica([
      { cuentaCodigo: '1.1.03.01' },
      { cuentaCodigo: '1.1.03.02' }
    ])
    expect(variasCuentas.esUnica).toBe(false)
    expect(variasCuentas.cuentas).toEqual(['1.1.03.01', '1.1.03.02'])
  })

  it('no inventa una cuenta cuando los movimientos no traen código contable', () => {
    expect(evaluarCuentaContableUnica([
      { cuentaCodigo: '' },
      {}
    ])).toEqual({ esUnica: true, cuentas: [] })
  })

})


describe('fechas Excel con zona horaria', () => {
  it('conserva el día serial de Excel aunque el equipo use una zona horaria negativa', async () => {
    const zonaHorariaAnterior = process.env.TZ
    process.env.TZ = 'America/Los_Angeles'
    try {
      const workbook = new ExcelJS.Workbook()
      const hoja = workbook.addWorksheet('Movimientos')
      hoja.addRow(['Fecha', 'Referencia', 'Descripción', 'Débito', 'Crédito'])
      hoja.addRow([new Date(Date.UTC(2026, 6, 1)), 'DATE-UTC-01', 'Depósito', 0, 125])

      const buffer = await workbook.xlsx.writeBuffer()
      const file = new File([buffer], 'fecha-excel-zona-horaria.xlsx', {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      })
      const result = await parsearEstadoCuentaBancario(file)

      expect(result.totalMovimientos).toBe(1)
      expect(result.movimientos[0].fecha).toBe('01/07/2026')
      expect(result.movimientos[0].monto).toBe(125)
    } finally {
      if (zonaHorariaAnterior === undefined) delete process.env.TZ
      else process.env.TZ = zonaHorariaAnterior
    }
  })
})

describe('importación CSV con encabezados desconocidos', () => {
  it('rechaza archivos sin cabecera reconocible en vez de adivinar que la cuarta columna es el importe', async () => {
    const csv = [
      '01/07/2026;TRF-001;Depósito cliente;125,00',
      '02/07/2026;TRF-002;Pago proveedor;75,00'
    ].join('\n')
    const file = new File([csv], 'sin-encabezados.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.ok).toBe(false)
    expect(result.totalMovimientos).toBe(0)
    expect(result.movimientos).toHaveLength(0)
    expect(result.advertencias.join(' ')).toContain('no se encontró una cabecera')
  })

  it('no acepta una cabecera que tenga fecha y descripción pero ninguna columna de importe', async () => {
    const csv = [
      'Fecha;Referencia;Descripción',
      '01/07/2026;TRF-001;Depósito cliente'
    ].join('\n')
    const file = new File([csv], 'sin-columna-importe.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.ok).toBe(false)
    expect(result.totalMovimientos).toBe(0)
    expect(result.movimientos).toHaveLength(0)
  })
})


describe('encabezados ampliados de importe', () => {
  it('reconoce Monto de transacción sin confundir la columna Saldo', async () => {
    const csv = [
      'Fecha;Referencia;Descripción;Monto de transacción;Saldo',
      '01/07/2026;TRF-010;Depósito cliente;125,00;1.125,00'
    ].join('\n')
    const file = new File([csv], 'monto-transaccion.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.totalMovimientos).toBe(1)
    expect(result.movimientos[0].monto).toBe(125)
    expect(result.totalCreditos).toBe(125)
  })
})


describe('compatibilidad entre planes contables históricos', () => {
  it('identifica Bancos aunque el código sea 1.1.03 en el plan NEC/NIIF', () => {
    const codigos = detectarCodigosCuentaBancaria([
      { codigo: '1.1.02', nombre: 'Caja Chica', tipo: 'activo' },
      { codigo: '1.1.03', nombre: 'Bancos e Instituciones Financieras', tipo: 'activo' },
      { codigo: '1.1.05', nombre: 'Cuentas y Documentos por Cobrar Clientes', tipo: 'activo' }
    ])

    expect(codigos).toEqual(['1.1.03'])
  })
})


describe('control de saldo inicial y final por hoja', () => {
  it('detecta saldos explícitos en el resumen previo a la tabla y cuadra por hoja', async () => {
    const workbook = new ExcelJS.Workbook()
    const hoja = workbook.addWorksheet('Julio')
    hoja.addRows([
      ['Estado de cuenta'],
      ['Saldo inicial', 100],
      ['Saldo final', 145],
      [],
      ['Fecha', 'Referencia', 'Descripción', 'Débito', 'Crédito', 'Saldo'],
      ['01/07/2026', 'DEP-01', 'Depósito', 0, 60, 160],
      ['02/07/2026', 'PAG-01', 'Pago', 15, 0, 145]
    ])
    const buffer = await workbook.xlsx.writeBuffer()
    const file = new File([buffer], 'resumen-explicito.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.controlesSaldo).toHaveLength(1)
    expect(result.controlesSaldo?.[0].hoja).toBe('Julio')
    expect(result.controlesSaldo?.[0].saldoInicial).toBe(100)
    expect(result.controlesSaldo?.[0].saldoFinal).toBe(145)
    expect(result.controlesSaldo?.[0].resultado.estado).toBe('correcto')
    expect(result.controlesSaldo?.[0].filaSaldoInicial).toBe(2)
    expect(result.controlesSaldo?.[0].filaSaldoFinal).toBe(3)
  })

  it('no mezcla saldos ni movimientos de hojas distintas', async () => {
    const workbook = new ExcelJS.Workbook()
    workbook.addWorksheet('Cuenta A').addRows([
      ['Saldo inicial', 100], ['Saldo final', 110],
      ['Fecha', 'Referencia', 'Descripción', 'Débito', 'Crédito'],
      ['01/07/2026', 'A-01', 'Abono', 0, 10]
    ])
    workbook.addWorksheet('Cuenta B').addRows([
      ['Saldo inicial', 500], ['Saldo final', 480],
      ['Fecha', 'Referencia', 'Descripción', 'Débito', 'Crédito'],
      ['01/07/2026', 'B-01', 'Cargo', 20, 0]
    ])
    const buffer = await workbook.xlsx.writeBuffer()
    const file = new File([buffer], 'dos-cuentas-resumen.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.controlesSaldo).toHaveLength(2)
    expect(result.controlesSaldo?.map(x => x.resultado.estado)).toEqual(['correcto', 'correcto'])
    expect(result.controlesSaldo?.map(x => x.saldoInicial)).toEqual([100, 500])
  })

  it('marca no verificable cuando no hay saldos explícitos', async () => {
    const workbook = new ExcelJS.Workbook()
    workbook.addWorksheet('Movimientos').addRows([
      ['Fecha', 'Referencia', 'Descripción', 'Débito', 'Crédito', 'Saldo'],
      ['01/07/2026', 'DEP-01', 'Depósito', 0, 50, 150]
    ])
    const buffer = await workbook.xlsx.writeBuffer()
    const file = new File([buffer], 'sin-saldos-resumen.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.controlesSaldo?.[0].resultado.estado).toBe('no_verificable')
    expect(result.controlesSaldo?.[0].saldoInicial).toBeUndefined()
    expect(result.controlesSaldo?.[0].saldoFinal).toBeUndefined()
  })

  it('marca revisión cuando el resumen repite etiquetas con valores contradictorios', async () => {
    const workbook = new ExcelJS.Workbook()
    workbook.addWorksheet('Movimientos').addRows([
      ['Saldo inicial', 100],
      ['Saldo inicial', 200],
      ['Saldo final', 150],
      ['Fecha', 'Referencia', 'Descripción', 'Débito', 'Crédito'],
      ['01/07/2026', 'DEP-01', 'Depósito', 0, 50]
    ])
    const buffer = await workbook.xlsx.writeBuffer()
    const file = new File([buffer], 'resumen-ambiguo.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.controlesSaldo?.[0].resultado.estado).toBe('requiere_revision')
  })
})


describe('control de saldos explícitos en CSV', () => {
  it('detecta resumen de apertura y cierre antes de la cabecera CSV', async () => {
    const csv = [
      'Estado de cuenta',
      'Saldo inicial;100,00',
      'Saldo final;130,00',
      'Fecha;Referencia;Descripción;Débito;Crédito',
      '01/07/2026;DEP-01;Depósito;0;40,00',
      '02/07/2026;PAG-01;Pago;10,00;0'
    ].join('\n')
    const file = new File([csv], 'resumen-csv.csv', { type: 'text/csv' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.controlesSaldo?.[0].saldoInicial).toBe(100)
    expect(result.controlesSaldo?.[0].saldoFinal).toBe(130)
    expect(result.controlesSaldo?.[0].resultado.estado).toBe('correcto')
  })
})


describe('control de saldos explícitos en XLS heredado', () => {
  it('detecta resumen de apertura y cierre en XLS sin mezclarlo con los movimientos', async () => {
    const workbook = XLSX.utils.book_new()
    const hoja = XLSX.utils.aoa_to_sheet([
      ['Estado de cuenta'],
      ['Saldo inicial', 250],
      ['Saldo final', 275],
      ['Fecha', 'Referencia', 'Descripción', 'Débito', 'Crédito'],
      ['01/07/2026', 'DEP-XLS', 'Depósito', 0, 30],
      ['02/07/2026', 'PAG-XLS', 'Pago', 5, 0]
    ])
    XLSX.utils.book_append_sheet(workbook, hoja, 'Julio')
    const buffer = XLSX.write(workbook, { type: 'array', bookType: 'xls' })
    const file = new File([buffer], 'resumen-xls.xls', { type: 'application/vnd.ms-excel' })
    const result = await parsearEstadoCuentaBancario(file)

    expect(result.controlesSaldo?.[0].saldoInicial).toBe(250)
    expect(result.controlesSaldo?.[0].saldoFinal).toBe(275)
    expect(result.controlesSaldo?.[0].resultado.estado).toBe('correcto')
  })
})
