import { beforeEach, describe, expect, it, vi } from 'vitest'

const { listMock, commitMock } = vi.hoisted(() => ({ listMock: vi.fn(), commitMock: vi.fn() }))
vi.mock('./inventorySqliteRepository', () => ({ sqliteInventoryList:listMock, sqliteInventoryCommit:commitMock }))
import { registrarOperacionDocumentoSQLite } from './inventorySqliteDocumentService'

const product={id:'p1',empresaId:1,stock:10,costoPromedio:2,activo:true}
const warehouse={id:'w1',empresaId:1,activo:true}
const balance={id:'s1',empresaId:1,productoId:'p1',bodegaId:'w1',cantidad:10,actualizadoEn:'2026-12-17T10:00:00.000Z'}
function setup(overrides:Record<string,unknown[]>={}) {
 const data:Record<string,unknown[]>={inventarioProductos:[product],inventarioBodegas:[warehouse],inventarioExistencias:[balance],inventarioLotes:[],inventarioOperaciones:[],inventarioMovimientos:[],...overrides}
 listMock.mockImplementation(async(store:string)=>data[store]??[])
}
const base={empresaId:1,documentoRef:'FAC-001',idempotencyKey:'request-1',tipo:'compra' as const,fecha:'2026-12-17'}

describe('SQLite atomic purchase/sales documents',()=>{
 beforeEach(()=>{vi.clearAllMocks();commitMock.mockResolvedValue(undefined)})
 it('commits every line and the idempotency record in exactly one batch',async()=>{
  setup()
  const result=await registrarOperacionDocumentoSQLite({...base,lineas:[
   {productoId:'p1',cantidad:2,bodegaId:'w1',costoUnitario:4},
   {productoId:'p1',cantidad:3,bodegaId:'w1',costoUnitario:5},
  ]})
  expect(result.duplicate).toBe(false)
  expect(result.movements).toHaveLength(2)
  expect(commitMock).toHaveBeenCalledTimes(1)
  const [ops,company]=commitMock.mock.calls[0]
  expect(company).toBe(1)
  expect(ops).toEqual(expect.arrayContaining([
   expect.objectContaining({type:'put',store:'inventarioProductos',record:expect.objectContaining({stock:15,costoPromedio:2.86})}),
   expect.objectContaining({type:'put',store:'inventarioExistencias',record:expect.objectContaining({cantidad:15})}),
   expect.objectContaining({type:'add',store:'inventarioOperaciones',record:expect.objectContaining({idempotencyKey:'request-1',movimientosIds:expect.arrayContaining([result.movements[0].id,result.movements[1].id])})}),
  ]))
 })
 it('rejects a document if a later line has insufficient stock without committing earlier lines',async()=>{
  setup()
  await expect(registrarOperacionDocumentoSQLite({...base,tipo:'venta',lineas:[
   {productoId:'p1',cantidad:2,bodegaId:'w1'},
   {productoId:'p1',cantidad:20,bodegaId:'w1'},
  ]})).rejects.toThrow('Stock insuficiente')
  expect(commitMock).not.toHaveBeenCalled()
 })
 it('returns the prior operation for the same idempotency key and matching payload',async()=>{
  const previous={id:'op1',empresaId:1,documentoRef:'FAC-001',idempotencyKey:'request-1',tipo:'compra',fecha:'2026-12-17',payloadHash:'p1|2|w1|4||',movimientosIds:['m1'],creadoEn:'2026-12-17T10:00:00.000Z'}
  const movement={id:'m1',empresaId:1,productoId:'p1',tipo:'entrada',cantidad:2}
  setup({inventarioOperaciones:[previous],inventarioMovimientos:[movement]})
  const result=await registrarOperacionDocumentoSQLite({...base,lineas:[{productoId:'p1',cantidad:2,bodegaId:'w1',costoUnitario:4}]})
  expect(previous.payloadHash).toBe('p1|2|w1|4||')
  expect(result.duplicate).toBe(true)
  expect(result.movements).toEqual([movement])
  expect(commitMock).not.toHaveBeenCalled()
 })
 it('rejects reuse of an idempotency key with a different payload',async()=>{
  const previous={id:'op1',empresaId:1,documentoRef:'FAC-001',idempotencyKey:'request-1',tipo:'compra',fecha:'2026-12-17',payloadHash:'different',movimientosIds:[],creadoEn:'2026-12-17T10:00:00.000Z'}
  setup({inventarioOperaciones:[previous]})
  await expect(registrarOperacionDocumentoSQLite({...base,lineas:[{productoId:'p1',cantidad:2,bodegaId:'w1',costoUnitario:4}]})).rejects.toThrow('La clave idempotente ya fue usada')
  expect(commitMock).not.toHaveBeenCalled()
 })
 it('consumes valid lots in FEFO order on a sale',async()=>{
  const lots=[
   {id:'lot-late',empresaId:1,productoId:'p1',bodegaId:'w1',numeroLote:'L2',fechaCaducidad:'2028-12-31',cantidadInicial:5,cantidadDisponible:5,costoUnitario:3,creadoEn:'2026-01-01'},
   {id:'lot-first',empresaId:1,productoId:'p1',bodegaId:'w1',numeroLote:'L1',fechaCaducidad:'2027-01-01',cantidadInicial:5,cantidadDisponible:5,costoUnitario:2,creadoEn:'2026-01-01'},
  ]
  setup({inventarioProductos:[{...product,controlaLotes:true}],inventarioExistencias:[balance],inventarioLotes:lots})
  const result=await registrarOperacionDocumentoSQLite({...base,tipo:'venta',lineas:[{productoId:'p1',cantidad:6,bodegaId:'w1'}]})
  expect(result.movements[0].costoUnitario).toBe(2.17)
  const [ops]=commitMock.mock.calls[0]
  expect(ops).toEqual(expect.arrayContaining([
   expect.objectContaining({type:'put',store:'inventarioLotes',record:expect.objectContaining({id:'lot-first',cantidadDisponible:0})}),
   expect.objectContaining({type:'put',store:'inventarioLotes',record:expect.objectContaining({id:'lot-late',cantidadDisponible:4})}),
  ]))
 })
})
