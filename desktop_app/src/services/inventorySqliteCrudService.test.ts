import { beforeEach, describe, expect, it, vi } from 'vitest'
const {listMock,commitMock}=vi.hoisted(()=>({listMock:vi.fn(),commitMock:vi.fn()}))
vi.mock('./inventorySqliteRepository',()=>({sqliteInventoryList:listMock,sqliteInventoryCommit:commitMock}))
import {crearBodegaSQLite,crearProductoSQLite,actualizarProductoSQLite,desactivarBodegaSQLite,desactivarProductoSQLite} from './inventorySqliteCrudService'
const product={id:'p1',empresaId:1,sku:'SKU1',nombre:'Producto',categoria:'General',unidad:'u',costoPromedio:0,precioVenta:2,stock:0,stockMinimo:1,activo:true,creadoEn:'2026-01-01',actualizadoEn:'2026-01-01'}
const warehouse={id:'w1',empresaId:1,nombre:'Principal',nombreClave:'principal',activo:true,creadoEn:'2026-01-01'}
function setup(overrides:Record<string,unknown[]>={}){const data:Record<string,unknown[]>={inventarioProductos:[product],inventarioBodegas:[warehouse],inventarioExistencias:[],inventarioMovimientos:[],...overrides};listMock.mockImplementation(async(store:string)=>data[store]??[])}
describe('SQLite inventory CRUD',()=>{
 beforeEach(()=>{vi.clearAllMocks();commitMock.mockResolvedValue(undefined)})
 it('creates a product with normalized SKU and guarded insert',async()=>{setup();const row=await crearProductoSQLite({empresaId:1,sku:' sku-2 ',nombre:'Nuevo',categoria:'General',unidad:'u',precioVenta:3,stockMinimo:0});expect(row.sku).toBe('SKU-2');const [ops,company]=commitMock.mock.calls[0];expect(company).toBe(1);expect(ops).toEqual(expect.arrayContaining([expect.objectContaining({type:'check',store:'inventarioProductos',expected:null}),expect.objectContaining({type:'add',store:'inventarioProductos',record:expect.objectContaining({sku:'SKU-2',stock:0})})]))})
 it('rejects duplicate SKU without committing',async()=>{setup();await expect(crearProductoSQLite({empresaId:1,sku:'sku1',nombre:'Otro',categoria:'General',unidad:'u',precioVenta:1,stockMinimo:0})).rejects.toThrow('Ya existe un producto');expect(commitMock).not.toHaveBeenCalled()})
 it('updates product with snapshots of company products',async()=>{setup();const row=await actualizarProductoSQLite(1,'p1',{sku:'new'});expect(row.sku).toBe('NEW');const [ops]=commitMock.mock.calls[0];expect(ops).toEqual(expect.arrayContaining([expect.objectContaining({type:'check',store:'inventarioProductos',key:'p1'}),expect.objectContaining({type:'put',store:'inventarioProductos',record:expect.objectContaining({sku:'NEW'})})]))})
 it('creates a warehouse with normalized unique key',async()=>{setup();const row=await crearBodegaSQLite({empresaId:1,nombre:'  Secundaria '});expect(row.nombreClave).toBe('secundaria');expect(commitMock).toHaveBeenCalledTimes(1)})
 it('prevents deactivating a warehouse with positive stock',async()=>{setup({inventarioExistencias:[{id:'s1',empresaId:1,productoId:'p1',bodegaId:'w1',cantidad:2}]});await expect(desactivarBodegaSQLite(1,'w1')).rejects.toThrow('conserva existencias');expect(commitMock).not.toHaveBeenCalled()})
 it('prevents deactivating a product with stock',async()=>{setup({inventarioProductos:[{...product,stock:1}]});await expect(desactivarProductoSQLite(1,'p1')).rejects.toThrow('conserva existencias');expect(commitMock).not.toHaveBeenCalled()})
})
