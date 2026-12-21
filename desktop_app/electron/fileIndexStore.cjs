'use strict'

function createFileIndexStore(database) {
  if (!database || database.open !== true || typeof database.prepare !== 'function' || typeof database.transaction !== 'function') {
    throw new TypeError('Se requiere una conexión SQLite abierta')
  }

  const existing = database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'file_index'").get()
  if (existing) {
    const columns = database.prepare('PRAGMA table_info(file_index)').all()
    if (!columns.some(column => column.name === 'root_path')) {
      const migrate = database.transaction(() => {
        database.exec('ALTER TABLE file_index RENAME TO file_index_legacy')
        database.exec(`
          CREATE TABLE file_index (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            root_path TEXT NOT NULL DEFAULT '',
            name TEXT NOT NULL,
            path TEXT NOT NULL,
            size INTEGER NOT NULL DEFAULT 0,
            extension TEXT,
            smart_tag TEXT,
            modified_at INTEGER,
            indexed_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),
            UNIQUE(root_path, path)
          )
        `)
        database.exec(`
          INSERT OR IGNORE INTO file_index (root_path, name, path, size, extension, smart_tag, modified_at, indexed_at)
          SELECT '', name, path, COALESCE(size, 0), extension, smart_tag, modified_at, COALESCE(indexed_at, strftime('%s','now'))
          FROM file_index_legacy
        `)
        database.exec('DROP TABLE file_index_legacy')
      })
      migrate()
    }
  } else {
    database.exec(`
      CREATE TABLE file_index (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        root_path TEXT NOT NULL DEFAULT '',
        name TEXT NOT NULL,
        path TEXT NOT NULL,
        size INTEGER NOT NULL DEFAULT 0,
        extension TEXT,
        smart_tag TEXT,
        modified_at INTEGER,
        indexed_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),
        UNIQUE(root_path, path)
      )
    `)
  }

  database.exec('CREATE INDEX IF NOT EXISTS idx_file_index_name ON file_index(name)')
  database.exec('CREATE INDEX IF NOT EXISTS idx_file_index_ext ON file_index(extension)')
  database.exec('CREATE INDEX IF NOT EXISTS idx_file_index_root ON file_index(root_path)')

  database.exec(`
    CREATE TABLE IF NOT EXISTS file_index_staging (
      root_path TEXT NOT NULL,
      scan_id TEXT NOT NULL,
      name TEXT NOT NULL,
      path TEXT NOT NULL,
      size INTEGER NOT NULL DEFAULT 0,
      extension TEXT,
      smart_tag TEXT,
      modified_at INTEGER,
      PRIMARY KEY(root_path, scan_id, path)
    )
  `)

  const begin = database.prepare('DELETE FROM file_index_staging WHERE root_path = ?')
  const add = database.prepare(`
    INSERT INTO file_index_staging (root_path, scan_id, name, path, size, extension, smart_tag, modified_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(root_path, scan_id, path) DO UPDATE SET
      name = excluded.name, size = excluded.size, extension = excluded.extension,
      smart_tag = excluded.smart_tag, modified_at = excluded.modified_at
  `)
  const abort = database.prepare('DELETE FROM file_index_staging WHERE root_path = ? AND scan_id = ?')
  const commit = database.transaction((rootPath, scanId) => {
    database.prepare('DELETE FROM file_index WHERE root_path = ?').run(rootPath)
    database.prepare(`
      INSERT INTO file_index (root_path, name, path, size, extension, smart_tag, modified_at)
      SELECT root_path, name, path, size, extension, smart_tag, modified_at
      FROM file_index_staging WHERE root_path = ? AND scan_id = ?
    `).run(rootPath, scanId)
    abort.run(rootPath, scanId)
    return database.prepare('SELECT COUNT(*) AS total FROM file_index WHERE root_path = ?').get(rootPath).total
  })

  return Object.freeze({
    beginScan(rootPath, scanId) {
      if (typeof rootPath !== 'string' || !rootPath || typeof scanId !== 'string' || !scanId) throw new Error('FILE_INDEX_SCAN_INVALID')
      begin.run(rootPath)
    },
    addFile(rootPath, scanId, file) {
      if (!file || typeof file.name !== 'string' || typeof file.path !== 'string' ||
          !Number.isFinite(file.size) || file.size < 0 || !Number.isFinite(file.modifiedAt)) {
        throw new Error('FILE_INDEX_RECORD_INVALID')
      }
      add.run(rootPath, scanId, file.name, file.path, file.size, file.extension || '', file.smartTag || null, file.modifiedAt)
    },
    commitScan(rootPath, scanId) {
      return commit(rootPath, scanId)
    },
    abortScan(rootPath, scanId) {
      return abort.run(rootPath, scanId).changes
    },
    search(query, limit = 200) {
      const safeLimit = Number.isSafeInteger(limit) ? Math.max(1, Math.min(limit, 500)) : 200
      return database.prepare(`
        SELECT name, path, root_path AS rootPath, size, extension, smart_tag AS smartTag, modified_at AS modifiedAt
        FROM file_index
        WHERE name LIKE ? ESCAPE char(92)
        ORDER BY indexed_at DESC, name COLLATE NOCASE
        LIMIT ?
      `).all('%' + query.replace(/[\\%_]/g, '\\$&') + '%', safeLimit)
    },
    getStats() {
      return database.prepare('SELECT COUNT(*) AS total, COALESCE(SUM(size), 0) AS totalBytes FROM file_index').get()
    }
  })
}

module.exports = { createFileIndexStore }
