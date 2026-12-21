import { beforeEach, describe, expect, it, vi } from 'vitest'
const state = vi.hoisted(() => ({ legacyRows: [] as Array<Record<string, unknown>>, extraRows: {} as Record<string, Array<Record<string, unknown>>>, deleteMock: vi.fn(), listMock: vi.fn(), commitMock: vi.fn() }))
vi.mock('../db/database', () => ({ db: { transaction: async (_mode: string, _table: unknown, callback: () => Promise<unknown>) => callback(), table: (store: string) => ({ where: () => ({ equals: () => ({ toArray: async () => (store === 'inventarioProductos' ? state.legacyRows : state.extraRows[store] ?? []).map(row => ({ ...row })) }) }), get: async (id: unknown) => (store === 'inventarioProductos' ? state.legacyRows : state.extraRows[store] ?? []).find(row => row.id === id), delete: state.deleteMock }) } }))
vi.mock('./inventorySqliteRepository', () => ({ sqliteInventoryList: state.listMock, sqliteInventoryCommit: state.commitMock }))
import { migrarInventarioEmpresaSQLite } from './inventorySqliteMigrationService'
describe('safe company-scoped inventory migration', () => {
 beforeEach(() => { state.legacyRows.splice(0); state.extraRows = {}; state.deleteMock.mockReset().mockResolvedValue(undefined); state.listMock.mockReset().mockResolvedValue([]); state.commitMock.mockReset().mockResolvedValue(undefined) })
 it('copies a company row to SQLite before deleting its Dexie copy', async () => {
  state.legacyRows.push({id:'p1',empresaId:4,sku:'A'})
  const result=await migrarInventarioEmpresaSQLite(4)
  expect(result).toEqual({empresaId:4,migrated:1,preserved:0})
  expect(state.commitMock).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({type:'check',store:'inventarioProductos',key:'p1',expected:null}),expect.objectContaining({type:'add',store:'inventarioProductos',record:expect.objectContaining({id:'p1',empresaId:4})})]),4)
  expect(state.deleteMock).toHaveBeenCalledWith('p1')
 })
 it('retains conflicting copies when the same primary key has different content', async () => {
  state.legacyRows.push({id:'p1',empresaId:4,sku:'legacy'})
  state.listMock.mockImplementation(async(store:string)=>store==='inventarioProductos'?[{id:'p1',empresaId:4,sku:'sqlite'}]:[])
  await expect(migrarInventarioEmpresaSQLite(4)).rejects.toThrow('INVENTORY_MIGRATION_CONFLICT')
  expect(state.commitMock).not.toHaveBeenCalled(); expect(state.deleteMock).not.toHaveBeenCalled()
 })
 it('never deletes Dexie data if SQLite rejects the transaction', async () => {
  state.legacyRows.push({id:'p1',empresaId:4,sku:'A'}); state.commitMock.mockRejectedValueOnce(new Error('disk full'))
  await expect(migrarInventarioEmpresaSQLite(4)).rejects.toThrow('disk full'); expect(state.deleteMock).not.toHaveBeenCalled()
 })
 it('migrates company accounting configuration into its scoped SQLite store', async () => {
  state.extraRows.inventarioConfigContable=[{id:'cfg-4',empresaId:4,cuentaInventarioId:'inv-1'}]
  const result=await migrarInventarioEmpresaSQLite(4)
  expect(result.migrated).toBe(1)
  expect(state.commitMock).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({type:'add',store:'inventarioConfigContable',record:expect.objectContaining({id:'cfg-4',empresaId:4})})]),4)
 })
 it('migrates company OCR invoice records into their scoped SQLite store', async () => {
  state.extraRows.inventarioFacturasOCR=[{id:'ocr-4',empresaId:4,documentoRef:'001-001-1'}]
  const result=await migrarInventarioEmpresaSQLite(4)
  expect(result.migrated).toBe(1)
  expect(state.commitMock).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({type:'add',store:'inventarioFacturasOCR',record:expect.objectContaining({id:'ocr-4',empresaId:4})})]),4)
 })
 it('preserves a legacy row changed while SQLite migration is committing', async () => {
  state.legacyRows.push({id:'p1',empresaId:4,sku:'before'})
  state.commitMock.mockImplementationOnce(async () => { state.legacyRows[0].sku='after' })
  await expect(migrarInventarioEmpresaSQLite(4)).rejects.toThrow('INVENTORY_MIGRATION_LEGACY_CHANGED:inventarioProductos:p1')
  expect(state.deleteMock).not.toHaveBeenCalled()
 })
 it('rejects invalid company identifiers before reading legacy data', async () => {
  await expect(migrarInventarioEmpresaSQLite(0)).rejects.toThrow('empresa válida'); expect(state.listMock).not.toHaveBeenCalled()
 })
 it('splits large migrations into commits within the 5,000-operation SQLite limit', async () => {
  state.legacyRows.push(...Array.from({length:2501},(_,index)=>({id:'p-'+index,empresaId:4,sku:'SKU-'+index})))
  const result=await migrarInventarioEmpresaSQLite(4)
  expect(result).toEqual({empresaId:4,migrated:2501,preserved:0})
  expect(state.commitMock).toHaveBeenCalledTimes(2)
  for(const [operations] of state.commitMock.mock.calls){
   expect(operations.length).toBeLessThanOrEqual(5000)
  }
  expect(state.commitMock.mock.calls[0][0]).toHaveLength(5000)
  expect(state.commitMock.mock.calls[1][0]).toHaveLength(2)
  expect(state.deleteMock).toHaveBeenCalledTimes(2501)
 })

})
