/**
 * Historial del Inventario de activos: migración segura Dexie -> SQLite.
 * Cada operación se limita a una sola empresa. Dexie solo se elimina después
 * de confirmar la copia SQLite, evitando pérdida ante fallos.
 */
import { db } from '../db/database'
import { sqliteInventoryCommit, sqliteInventoryList, type InventoryBatchOperation } from './inventorySqliteRepository'

export type InventoryClientHistory = {
  id: string | number
  empresaId: number
  empresaNombre: string
  empresaRuc: string
  documentos: Array<{ id: string; [key:string]: unknown }>
  [key:string]: unknown
}
const assertCompany=(id:number)=>{if(!Number.isSafeInteger(id)||id<=0)throw new Error('Selecciona una empresa válida.')}
function numericHistoryId(value: string | number): number {
 const id = typeof value === 'number' ? value : Number(value)
 if (!Number.isSafeInteger(id) || id <= 0) throw new Error('INVENTORY_CLIENT_HISTORY_ID_INVALID')
 return id
}
const historyId=(companyId:number)=>{
 // inventarioCliente conserva la clave primaria numérica histórica de Dexie.
 let hash=2166136261
 for(const char of 'inventario-cliente:'+companyId){hash^=char.charCodeAt(0);hash=Math.imul(hash,16777619)}
 return (hash>>>0)+1
}
function mergeDocuments(...groups:Array<InventoryClientHistory['documentos']|undefined>){
 const byId=new Map<string,InventoryClientHistory['documentos'][number]>()
 for(const group of groups)for(const document of group??[])if(document?.id)byId.set(document.id,document)
 return [...byId.values()]
}
async function legacyRows(companyId:number):Promise<InventoryClientHistory[]>{
 return await db.inventarioCliente.where('empresaId').equals(companyId).toArray() as unknown as InventoryClientHistory[]
}
async function removeLegacy(rows:InventoryClientHistory[]){
 for(const row of rows)if(row.id!==undefined&&row.id!==null)await db.inventarioCliente.delete(row.id as number)
}
export async function listarHistorialInventarioClienteSQLite(companyId:number):Promise<InventoryClientHistory[]>{
 assertCompany(companyId)
 const [sqliteRows,legacy]=await Promise.all([
  sqliteInventoryList<InventoryClientHistory&Record<string,unknown>>('inventarioCliente',companyId),
  legacyRows(companyId),
 ])
 const current=sqliteRows.find(row=>Number(row.empresaId)===companyId)
 if(!legacy.length)return current?[current]:[]
 const merged:InventoryClientHistory={
  ...(legacy[0]??{}),...(current??{}),
  id:current ? numericHistoryId(current.id) : legacy[0] ? numericHistoryId(legacy[0].id) : historyId(companyId),empresaId:companyId,
  empresaNombre:current?.empresaNombre??legacy[0].empresaNombre,
  empresaRuc:current?.empresaRuc??legacy[0].empresaRuc,
  documentos:mergeDocuments(legacy.flatMap(row=>row.documentos??[]),current?.documentos),
 }
 const ops:InventoryBatchOperation[]=[]
 if(current)ops.push({type:'check',store:'inventarioCliente',key:current.id,expected:current as Record<string,unknown>},{type:'put',store:'inventarioCliente',record:merged as Record<string,unknown>})
 else ops.push({type:'check',store:'inventarioCliente',key:merged.id,expected:null},{type:'add',store:'inventarioCliente',record:merged as Record<string,unknown>})
 await sqliteInventoryCommit(ops,companyId)
 await removeLegacy(legacy)
 return [merged]
}
export type InventoryClientHistoryInput = {
  id?: number
  empresaId: number
  empresaNombre: string
  empresaRuc: string
  documentos: InventoryClientHistory['documentos']
  [key: string]: unknown
}
export async function guardarHistorialInventarioClienteSQLite(history:InventoryClientHistoryInput):Promise<InventoryClientHistory>{
 assertCompany(history.empresaId)
 const [rows,legacy]=await Promise.all([
  sqliteInventoryList<InventoryClientHistory&Record<string,unknown>>('inventarioCliente',history.empresaId),
  legacyRows(history.empresaId),
 ])
 const current=rows.find(row=>Number(row.empresaId)===history.empresaId)
 const record:InventoryClientHistory={
  ...history,id:current ? numericHistoryId(current.id) : history.id ?? (legacy[0] ? numericHistoryId(legacy[0].id) : historyId(history.empresaId)),
  documentos:mergeDocuments(current?.documentos,legacy.flatMap(row=>row.documentos??[]),history.documentos),
 }
 const ops:InventoryBatchOperation[]=[]
 if(current)ops.push({type:'check',store:'inventarioCliente',key:current.id,expected:current as Record<string,unknown>},{type:'put',store:'inventarioCliente',record:record as Record<string,unknown>})
 else ops.push({type:'check',store:'inventarioCliente',key:record.id,expected:null},{type:'add',store:'inventarioCliente',record:record as Record<string,unknown>})
 await sqliteInventoryCommit(ops,history.empresaId)
 await removeLegacy(legacy)
 return record
}
export async function agregarDocumentoInventarioClienteSQLite(
 companyId:number,metadata:{empresaNombre:string;empresaRuc:string},document:{id:string;[key:string]:unknown}
){
 assertCompany(companyId)
 const histories=await listarHistorialInventarioClienteSQLite(companyId)
 const current=histories[0]
 return guardarHistorialInventarioClienteSQLite({
  id:current ? numericHistoryId(current.id) : undefined,empresaId:companyId,
  empresaNombre:metadata.empresaNombre,empresaRuc:metadata.empresaRuc,
  documentos:mergeDocuments(current?.documentos,[document]),
 })
}
