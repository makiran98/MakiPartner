import { afterEach, describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { createFileIndexStore } from './fileIndexStore.cjs'

describe('fileIndexStore', () => {
  let database: InstanceType<typeof Database>
  afterEach(() => {
    if (database?.open) database.close()
  })

  function setup() {
    database = new Database(':memory:')
    return createFileIndexStore(database)
  }

  it('migrates the previous index schema and preserves its rows', () => {
    database = new Database(':memory:')
    database.exec(`
      CREATE TABLE file_index (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        path TEXT NOT NULL UNIQUE,
        size INTEGER DEFAULT 0,
        extension TEXT,
        smart_tag TEXT,
        modified_at INTEGER,
        indexed_at INTEGER DEFAULT (strftime('%s','now'))
      );
      INSERT INTO file_index (name, path, size, extension) VALUES ('factura.pdf', 'factura.pdf', 10, 'pdf');
    `)
    const index = createFileIndexStore(database)
    expect(index.search('factura')).toMatchObject([{ name: 'factura.pdf', path: 'factura.pdf', rootPath: '' }])
  })

  it('keeps the previous successful index until a replacement scan commits', () => {
    const index = setup()
    index.beginScan('/data/client-a', 'scan-1')
    index.addFile('/data/client-a', 'scan-1', { name: 'old.pdf', path: '/data/client-a/old.pdf', size: 10, extension: 'pdf', smartTag: 'factura', modifiedAt: 100 })
    expect(index.commitScan('/data/client-a', 'scan-1')).toBe(1)

    index.beginScan('/data/client-a', 'scan-2')
    index.addFile('/data/client-a', 'scan-2', { name: 'new.pdf', path: '/data/client-a/new.pdf', size: 20, extension: 'pdf', smartTag: null, modifiedAt: 200 })
    index.abortScan('/data/client-a', 'scan-2')

    expect(index.search('old')).toHaveLength(1)
    expect(index.search('new')).toHaveLength(0)
    expect(index.getStats()).toEqual({ total: 1, totalBytes: 10 })
  })

  it('replaces only the scanned root and does not mix different folders', () => {
    const index = setup()
    index.beginScan('/data/a', 'a-1')
    index.addFile('/data/a', 'a-1', { name: 'same.pdf', path: '/data/a/same.pdf', size: 1, modifiedAt: 1 })
    index.commitScan('/data/a', 'a-1')

    index.beginScan('/data/b', 'b-1')
    index.addFile('/data/b', 'b-1', { name: 'same.pdf', path: '/data/b/same.pdf', size: 2, modifiedAt: 2 })
    index.commitScan('/data/b', 'b-1')

    expect(index.search('same').map(row => row.rootPath).sort()).toEqual(['/data/a', '/data/b'])
    expect(index.getStats()).toEqual({ total: 2, totalBytes: 3 })
  })

  it('escapes LIKE wildcards and caps result limits', () => {
    const index = setup()
    index.beginScan('/data', 'scan')
    index.addFile('/data', 'scan', { name: '100%_done.pdf', path: '/data/100%_done.pdf', size: 1, modifiedAt: 1 })
    index.addFile('/data', 'scan', { name: '100Xdone.pdf', path: '/data/100Xdone.pdf', size: 1, modifiedAt: 1 })
    index.commitScan('/data', 'scan')

    expect(index.search('%_')).toHaveLength(1)
    expect(index.search('100', 100000)).toHaveLength(2)
  })
})
