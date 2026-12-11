import { describe, expect, it } from 'vitest'
import { parseInventoryText } from './inventoryImportParser'

describe('parseInventoryText',()=>{
  it('separa cantidad y precio con moneda y conserva decimales',()=>{
    const [item]=parseInventoryText('Silla ergonómica x4 $180.00')
    expect(item).toMatchObject({nombre:'Silla ergonómica',cantidad:4,valorUnitario:180,categoria:'Mobiliario'})
  })
  it('interpreta miles y decimales en formato ecuatoriano',()=>{
    const [item]=parseInventoryText('Monitor 2 unidades USD 1.234,56')
    expect(item).toMatchObject({nombre:'Monitor',cantidad:2,valorUnitario:1234.56})
  })
  it('no inventa artículos si el archivo está vacío o no contiene importes',()=>{
    expect(parseInventoryText('')).toEqual([])
    expect(parseInventoryText('Documento de inventario sin precios')).toEqual([])
  })
  it('acepta una cantidad sin unidad y no confunde el primer número con el precio',()=>{
    const [item]=parseInventoryText('Teclado 7 unidades $12,50')
    expect(item).toMatchObject({nombre:'Teclado',cantidad:7,valorUnitario:12.5})
  })
})
