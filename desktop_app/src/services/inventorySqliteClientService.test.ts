import { beforeEach, describe, expect, it, vi } from 'vitest'
const {listMock,commitMock,legacyRows,deleteMock}=vi.hoisted(()=>({listMock:vi.fn(),commitMock:vi.fn(),legacyRows:[] as any[],deleteMock:vi.fn()}))
vi.mock('../db/database',()=>({db:{inventarioCliente:{where:()=>({equals:()=>({toArray:async()=>legacyRows})}),delete:deleteMock}}}))
vi.mock('./inventorySqliteRepository',()=>({sqliteInventoryList:listMock,sqliteInventoryCommit:commitMock}))
import {listarHistorialInventarioClienteSQLite,agregarDocumentoInventarioClienteSQLite} from './inventorySqliteClientService'
const legacy={id:7,empresaId:1,empresaNombre:'Empresa A',empresaRuc:'111',documentos:[{id:'d1',titulo:'Antiguo'}]}
const current={id:'inventario-cliente-1',empresaId:1,empresaNombre:'Empresa A',empresaRuc:'111',documentos:[{id:'d2',titulo:'SQLite'}]}
describe('SQLite client asset history migration',()=>{
 beforeEach(()=>{legacyRows.splice(0,legacyRows.length);deleteMock.mockReset();commitMock.mockReset().mockResolvedValue(undefined);listMock.mockReset().mockResolvedValue([])})
 it('returns only the active company SQLite history when no legacy rows exist',async()=>{listMock.mockResolvedValue([current]);expect(await listarHistorialInventarioClienteSQLite(1)).toEqual([current]);expect(commitMock).not.toHaveBeenCalled()})
 it('copies legacy history before deleting Dexie rows',async()=>{legacyRows.push(legacy);const rows=await listarHistorialInventarioClienteSQLite(1);expect(rows[0].documentos).toEqual(legacy.documentos);expect(commitMock).toHaveBeenCalledTimes(1);expect(deleteMock).toHaveBeenCalledWith(7)})
 it('merges legacy and SQLite documents without duplicates',async()=>{legacyRows.push({...legacy,documentos:[{id:'same',titulo:'legacy'},{id:'legacy',titulo:'extra'}]});listMock.mockResolvedValue([{...current,documentos:[{id:'same',titulo:'sqlite'},{id:'d2',titulo:'SQLite'}]}]);const [row]=await listarHistorialInventarioClienteSQLite(1);expect(row.documentos).toHaveLength(3);expect(row.documentos.find(d=>d.id==='same')?.titulo).toBe('sqlite')})
 it('keeps legacy rows when the SQLite transaction fails',async()=>{legacyRows.push(legacy);commitMock.mockRejectedValueOnce(new Error('disk error'));await expect(listarHistorialInventarioClienteSQLite(1)).rejects.toThrow('disk error');expect(deleteMock).not.toHaveBeenCalled()})
 it('appends a document and persists it in SQLite',async()=>{listMock.mockResolvedValue([current]);const saved=await agregarDocumentoInventarioClienteSQLite(1,{empresaNombre:'Empresa A',empresaRuc:'111'},{id:'d3',titulo:'Nuevo'});expect(saved.documentos.map(d=>d.id)).toEqual(['d2','d3']);expect(commitMock).toHaveBeenCalledTimes(1)})
 it('uses a numeric primary key for new histories to match the Dexie store contract',async()=>{const [row]=await listarHistorialInventarioClienteSQLite(9).catch(()=>[] as any[]);expect(row).toBeUndefined();const saved=await agregarDocumentoInventarioClienteSQLite(9,{empresaNombre:'Empresa B',empresaRuc:'222'},{id:'d9',titulo:'Inicial'});expect(typeof saved.id).toBe('number')})

})
