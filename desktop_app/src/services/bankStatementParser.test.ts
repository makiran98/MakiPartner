import { describe, expect, it } from 'vitest'
import {
  parsearEstadoCuentaBancario,
  parsearItemsPDF
} from './bankStatementParser'

const pdfItem = (str: string, x: number, y: number, width: number) => ({
  str,
  width,
  transform: [1, 0, 0, 1, x, y]
})

describe('parsearEstadoCuentaBancario', () => {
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

      pdfItem('30/07/2026', 10, 575, 55),
      pdfItem('TRANSFERENCIA DESCONOCIDA TRF-999', 100, 575, 220),
      pdfItem('$450.00', 455, 575, 50)
    ]

    const result = parsearItemsPDF(items, 1)

    expect(result).toHaveLength(6)
    expect(result.map(item => item.monto)).toEqual([1500, -500, 3200, -25, -5.5, 450])
    expect(result[0].referencia).toBe('DEP-100')
    expect(result[4].esGastoBancario).toBe(true)
    expect(result[5].esGastoBancario).toBe(false)
  })
})
