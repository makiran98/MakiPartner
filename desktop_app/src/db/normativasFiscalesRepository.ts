import { sqliteRecords } from './sqliteRecords'

export type NormativaFiscalMetadata = {
  id: string
  pais: string
  anio: number
  reglas: string
  fechaImportacion: string
  pdfNombre?: string
  archivoNombre?: string
  formatoArchivo?: string
  pdfDocumentId?: string
  archivoDocumentId?: string
  pdfBlob?: Blob
  archivoBlob?: Blob
}

function electronBridge(): any {
  return typeof window !== 'undefined' ? (window as any).makiElectron : undefined
}

function isElectron(): boolean {
  return electronBridge()?.isElectron === true
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary)
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

async function saveEncryptedAttachment(
  metadata: Pick<NormativaFiscalMetadata, 'pais' | 'anio'>,
  kind: 'pdf' | 'source',
  file: Blob,
  fileName: string
): Promise<string> {
  const fiscal = electronBridge()?.fiscal
  if (!fiscal?.saveDocument) throw new Error('FISCAL_DOCUMENT_BRIDGE_UNAVAILABLE')
  if (file.size <= 0 || file.size > 25 * 1024 * 1024) throw new Error('FISCAL_DOCUMENT_INVALID')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const id = `${metadata.pais}-${metadata.anio}-${kind}`
  await fiscal.saveDocument({
    id: `${metadata.pais}-${metadata.anio}`,
    pais: metadata.pais,
    anio: metadata.anio,
    kind,
    fileName,
    base64: toBase64(bytes)
  })
  return id
}

async function readEncryptedAttachment(id: string): Promise<Blob | undefined> {
  const fiscal = electronBridge()?.fiscal
  if (!fiscal?.readDocument) throw new Error('FISCAL_DOCUMENT_BRIDGE_UNAVAILABLE')
  const result = await fiscal.readDocument(id)
  if (!result?.base64) return undefined
  return new Blob([fromBase64(result.base64)], { type: result.fileName?.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream' })
}

/** Metadata is persisted in SQLite on Electron; binary attachments are stored separately with AES-GCM. */
export const normativasFiscalesRepository = {
  async get(id: string): Promise<NormativaFiscalMetadata | undefined> {
    if (isElectron()) return (await sqliteRecords.get<NormativaFiscalMetadata>('normativasFiscales', id)) ?? undefined
    const { db } = await import('./database')
    return (await db.normativasFiscales.get(id)) as NormativaFiscalMetadata | undefined
  },

  async listByCountry(pais: string): Promise<NormativaFiscalMetadata[]> {
    if (isElectron()) {
      return (await sqliteRecords.list<NormativaFiscalMetadata>('normativasFiscales'))
        .filter(row => row.pais === pais)
    }
    const { db } = await import('./database')
    return (await db.normativasFiscales.where('pais').equals(pais).toArray()) as NormativaFiscalMetadata[]
  },

  async save(record: NormativaFiscalMetadata): Promise<void> {
    if (!record.id || record.id !== `${record.pais}-${record.anio}`) throw new Error('FISCAL_NORMATIVE_SCOPE_MISMATCH')
    if (isElectron()) {
      const { pdfBlob: _pdfBlob, archivoBlob: _archivoBlob, ...metadata } = record
      await sqliteRecords.put('normativasFiscales', metadata)
      return
    }
    const { db } = await import('./database')
    await db.normativasFiscales.put(record as any)
  },

  async remove(id: string): Promise<void> {
    const current = await this.get(id)
    if (isElectron()) {
      const fiscal = electronBridge()?.fiscal
      if (current?.pdfDocumentId) await fiscal?.deleteDocument?.(current.pdfDocumentId)
      if (current?.archivoDocumentId) await fiscal?.deleteDocument?.(current.archivoDocumentId)
      await sqliteRecords.remove('normativasFiscales', id)
      return
    }
    const { db } = await import('./database')
    await db.normativasFiscales.delete(id)
  },

  async saveAttachment(
    record: NormativaFiscalMetadata,
    kind: 'pdf' | 'source',
    file: Blob,
    fileName: string
  ): Promise<string | undefined> {
    if (!isElectron()) return undefined
    return saveEncryptedAttachment(record, kind, file, fileName)
  },

  async readAttachment(id: string | undefined): Promise<Blob | undefined> {
    if (!id || !isElectron()) return undefined
    return readEncryptedAttachment(id)
  }
}
