/**
 * MakiPartner — Database Layer (SQLite local)
 * Base de datos local cifrada. Todo vive en la computadora del usuario.
 */

const path = require('path')
const fs = require('fs')
const crypto = require('crypto')
const { loadEncryptedSqliteDriver } = require('./sqliteDriver.cjs')
const { createSqliteSnapshot } = require('./sqliteSnapshot.cjs')
const { createBackupContainer } = require('./backupContainer.cjs')
const { assertWalCheckpointComplete } = require('./sqliteBackupSafety.cjs')
const { serializarCamposFiscalesEmpresa, deserializarCamposFiscalesEmpresa } = require('./empresaFiscalPersistence.cjs')
const { hashSecret, isPasswordHash, verifyCredential, verifyEmployeePin, authenticateUserRecord, stripCredentials } = require('./authSecurity.cjs')

const MAKI_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIICIjANBgkqhkiG9w0BAQEFAAOCAg8AMIICCgKCAgEAxgH7pY+tUVNzwHkt3uhV
EAUqnRrgqcQQy/XgS40dikZAe3bzXnPiXbmbhx2y10gnLUsLEvt046yI6falgL9V
HGrna4CLuS9AAVXCpKQ5pHwFuKUWmKPqlsBb8muaGSuqdDaWEjlLDKTaKeJWqGNN
lLSYvU5zYtWZqN+qgWSQpzf2kCTPerpGjFw1O491UuLZcAfpBYFAYtTqH2ZTfrW8
lPB2w7koPYKhF0Fg9L2TtpOHjvVF0eadvW6PQoby1iDaBCmT36pjzLmkiIruslNb
shCZZc6x++S9YIFQIDOy3zM31XOJKochg3B9WtzmNALz3IrM+PPAkgrVtMk/LCPe
x0pGavvfU7ghtjd9pEwUMkeb0WeFeKkb2jbd4mMUnMiPsLz4GfIitAByfiLX30qw
XSdJLzlbd14C7y3fF96TDI6Q8afbhq/HyMSedT0g4B4SfOsRZihoNKx6zJ3bfO4j
61zCKlEdnBdvo07peOSsXwvu9LSctSv3Z2LNod0ONZh8yYMXEhqvL9/NuNR1Ctkg
TrPBtFE6hdCGUbHjtZ/li95CgchuJ19MRy+GFdWaLS51scO/d9OhaUCTvh1tWMpE
X6vXQ+AAUgbKzDXzeLLPaqW/TNXSZ9MVNIqNxlEkH2FnRuHy+OCZzL7UAQ24vCjk
f6Wu7p9beFmte0Xagp1asAMCAwEAAQ==
-----END PUBLIC KEY-----`

let db = null

// ─── Whitelists Anti-Inyección SQL ───────────────────────────────────────────
// Solo se permiten estas columnas en operaciones UPDATE dinámicas.
const ALLOWED_USUARIO_COLS = new Set([
  'nombre', 'email', 'role', 'password', 'pin', 'avatar', 'cargo', 'activo',
  'telefono', 'ciudad', 'descripcion', 'permisos', 'codigoDespacho', 'empresasAsignadas'
])
const ALLOWED_EMPRESA_COLS = new Set([
  'nombre', 'ruc', 'tipo', 'sector', 'categoriaNegocio', 'responsable', 'email',
  'telefono', 'ciudad', 'fechaInicio', 'estado', 'salud', 'pendientes',
  'completados', 'ultimaActividad', 'regimen', 'obligadoContabilidad', 'is_locked',
  'responsabilidadesTributarias', 'esContribuyenteEspecial', 'esAgenteRetencion',
  'esSectorPublico', 'domicilioGalapagos', 'feriadosLocales', 'fuenteFeriadosLocales',
  'provincia', 'canton'
])
const ALLOWED_INVENTARIO_COLS = new Set([
  // Campos históricos y actuales: conservar compatibilidad de inventario legado.
  'nombre', 'descripcion', 'categoria', 'cantidad', 'precioCompra',
  'precioVenta', 'unidad', 'codigoBarras', 'proveedor', 'estado',
  'precio_unitario', 'ubicacion'
])

function buildSafeSetClause(data, allowed) {
  const safe = Object.keys(data).filter(k => allowed.has(k))
  if (safe.length === 0) throw new Error('No hay columnas válidas para actualizar')
  return {
    clause: safe.map(k => `${k} = ?`).join(', '),
    values: safe.map(k => data[k])
  }
}

// ─── PBKDF2 — Hash seguro de contraseñas ─────────────────────────────────────
function hashPassword(plaintext) {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.pbkdf2Sync(plaintext, salt, 100_000, 64, 'sha512').toString('hex')
  return `pbkdf2:${salt}:${hash}`
}

function verifyPassword(plaintext, stored) {
  if (!stored) return false
  if (!stored.startsWith('pbkdf2:')) {
    // Compatibilidad: contraseña legacy en texto plano
    return plaintext === stored
  }
  const [, salt, hash] = stored.split(':')
  const check = crypto.pbkdf2Sync(plaintext, salt, 100_000, 64, 'sha512').toString('hex')
  return crypto.timingSafeEqual(Buffer.from(check, 'hex'), Buffer.from(hash, 'hex'))
}

function updateEscrow(app, password) {
  const escrowPath = path.join(app.getPath('userData'), 'maki_recovery.dat')
  try {
    const encrypted = crypto.publicEncrypt(
      MAKI_PUBLIC_KEY,
      Buffer.from(password, 'utf8')
    )
    fs.writeFileSync(escrowPath, encrypted)
    console.log('[DB] Escrow (Llave de Recuperación) actualizada ✓')
  } catch (err) {
    console.error('[DB] Error creando escrow:', err.message)
  }
}

function getDbPath(app) {
  const userData = app.getPath('userData')
  return path.join(userData, 'makipartner.db')
}

function initDatabase(app, password) {
  try {
    // Nunca degradar silenciosamente a SQLite sin cifrado.
    const Database = loadEncryptedSqliteDriver()

    const dbPath = getDbPath(app)
    console.log('[DB] Iniciando base de datos en:', dbPath)
    db = new Database(dbPath)

    // Aplicar cifrado si se proporciona contraseña
    if (password && typeof password === 'string' && password.length > 0) {
      try {
        db.pragma(`cipher = 'chacha20'`)
        // Escapar comillas simples para evitar inyección en PRAGMA key
        const safePass = String(password).replace(/'/g, "''")
        db.pragma(`key = '${safePass}'`)
        // Verificar que la clave funciona intentando una query simple
        db.exec('SELECT count(*) FROM sqlite_master;')
        console.log('[DB] Cifrado SQLite activado con ChaCha20 ✓')
        
        // Actualizar el archivo Escrow de recuperación (para el juez)
        updateEscrow(app, password)
        
      } catch (cipherErr) {
        console.error('[DB] Contraseña incorrecta o DB corrupta:', cipherErr.message)
        db.close()
        db = null
        return { ok: false, error: 'wrong_password' }
      }
    } else {
      console.warn('[DB] Sin contraseña — base de datos en modo no cifrado')
    }

    // Optimizaciones de rendimiento
    db.pragma('journal_mode = WAL')
    db.pragma('foreign_keys = ON')

    createSchema()
    seedInitialData()

    console.log('[DB] Base de datos inicializada correctamente')
    return { ok: true }
  } catch (err) {
    console.error('[DB] Error al inicializar:', err.message)
    return { ok: false, error: err.message }
  }
}

function createSchema() {
  db.exec(`
    -- Usuarios del despacho
    CREATE TABLE IF NOT EXISTS usuarios (
      id TEXT PRIMARY KEY,
      nombre TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      role TEXT NOT NULL DEFAULT 'empleado_full',
      password TEXT,
      pin TEXT,
      avatar TEXT DEFAULT '',
      cargo TEXT DEFAULT '',
      activo INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    -- Empresas / Clientes del despacho
    CREATE TABLE IF NOT EXISTS empresas (
      id TEXT PRIMARY KEY,
      nombre TEXT NOT NULL,
      ruc TEXT UNIQUE,
      tipo TEXT DEFAULT 'cliente',
      regimen TEXT DEFAULT 'general',
      email TEXT,
      telefono TEXT,
      direccion TEXT,
      contacto TEXT,
      estado TEXT DEFAULT 'activo',
      notas TEXT DEFAULT '',
      is_locked INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Mensajes del chat P2P
    CREATE TABLE IF NOT EXISTS mensajes (
      id TEXT PRIMARY KEY,
      autor_id TEXT NOT NULL,
      autor_nombre TEXT NOT NULL,
      receptor_id TEXT,
      texto TEXT NOT NULL,
      tipo TEXT DEFAULT 'texto',
      archivo_nombre TEXT,
      archivo_ruta TEXT,
      archivo_size INTEGER,
      leido INTEGER DEFAULT 0,
      hora TEXT DEFAULT (datetime('now')),
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Artículos de inventario
    CREATE TABLE IF NOT EXISTS inventario (
      id TEXT PRIMARY KEY,
      nombre TEXT NOT NULL,
      categoria TEXT,
      cantidad INTEGER DEFAULT 0,
      precio_unitario REAL DEFAULT 0,
      proveedor TEXT,
      ubicacion TEXT,
      estado TEXT DEFAULT 'activo',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    -- Transacciones / conciliación bancaria
    CREATE TABLE IF NOT EXISTS transacciones (
      id TEXT PRIMARY KEY,
      empresa_id TEXT,
      fecha TEXT NOT NULL,
      descripcion TEXT NOT NULL,
      monto REAL NOT NULL,
      tipo TEXT DEFAULT 'debito',
      categoria TEXT,
      conciliado INTEGER DEFAULT 0,
      banco TEXT,
      referencia TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Documentos clasificados por IA
    CREATE TABLE IF NOT EXISTS documentos (
      id TEXT PRIMARY KEY,
      nombre TEXT NOT NULL,
      ruta TEXT,
      tipo TEXT DEFAULT 'otro',
      empresa_id TEXT,
      fecha_doc TEXT,
      ruc_emisor TEXT,
      monto REAL,
      numero_doc TEXT,
      raw_text TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Bitácora de auditoría
    CREATE TABLE IF NOT EXISTS auditoria (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      usuario_id TEXT,
      usuario_nombre TEXT,
      accion TEXT NOT NULL,
      modulo TEXT,
      detalle TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Configuración del despacho
    CREATE TABLE IF NOT EXISTS configuracion (
      clave TEXT PRIMARY KEY,
      valor TEXT
    );
  `)
  
  // Migrations for empresas columns
  const cols = [
    "ALTER TABLE empresas ADD COLUMN is_locked INTEGER DEFAULT 0",
    "ALTER TABLE empresas ADD COLUMN ciudad TEXT DEFAULT ''",
    "ALTER TABLE empresas ADD COLUMN responsable TEXT DEFAULT ''",
    "ALTER TABLE empresas ADD COLUMN sector TEXT DEFAULT ''",
    "ALTER TABLE empresas ADD COLUMN categoriaNegocio TEXT DEFAULT ''",
    "ALTER TABLE empresas ADD COLUMN fechaInicio TEXT DEFAULT ''",
    "ALTER TABLE empresas ADD COLUMN salud INTEGER DEFAULT 100",
    "ALTER TABLE empresas ADD COLUMN pendientes INTEGER DEFAULT 0",
    "ALTER TABLE empresas ADD COLUMN completados INTEGER DEFAULT 0",
    "ALTER TABLE empresas ADD COLUMN ultimaActividad TEXT DEFAULT 'Ahora'",
    "ALTER TABLE empresas ADD COLUMN obligadoContabilidad INTEGER DEFAULT 0",
    "ALTER TABLE empresas ADD COLUMN responsabilidadesTributarias TEXT",
    "ALTER TABLE empresas ADD COLUMN esContribuyenteEspecial INTEGER",
    "ALTER TABLE empresas ADD COLUMN esAgenteRetencion INTEGER",
    "ALTER TABLE empresas ADD COLUMN esSectorPublico INTEGER",
    "ALTER TABLE empresas ADD COLUMN domicilioGalapagos INTEGER",
    "ALTER TABLE empresas ADD COLUMN feriadosLocales TEXT DEFAULT '[]'",
    "ALTER TABLE empresas ADD COLUMN fuenteFeriadosLocales TEXT DEFAULT ''",
    "ALTER TABLE empresas ADD COLUMN provincia TEXT DEFAULT ''",
    "ALTER TABLE empresas ADD COLUMN canton TEXT DEFAULT ''"
  ];
  for (const sql of cols) {
    try { db.exec(sql) } catch {}
  }

  try {
    db.exec("ALTER TABLE usuarios ADD COLUMN codigoDespacho TEXT DEFAULT ''");
  } catch (e) {
    // Column might already exist, ignore
  }
  try {
    db.exec("ALTER TABLE usuarios ADD COLUMN empresasAsignadas TEXT NOT NULL DEFAULT '[]'");
  } catch (e) {
    // Column might already exist, ignore
  }
}

function seedInitialData() {
  // Solo poblar si la tabla de usuarios está vacía
  const count = db.prepare('SELECT COUNT(*) as c FROM usuarios').get()
  if (count.c > 0) return

  console.log('[DB] Insertando datos iniciales...')

  const insertUser = db.prepare(`
    INSERT INTO usuarios (id, nombre, email, role, password, pin, cargo)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)

  const users = db.transaction(() => {
    // Ya no se insertan usuarios de prueba
  })
  users()

  // Configuración inicial
  const setConfig = db.prepare('INSERT OR IGNORE INTO configuracion (clave, valor) VALUES (?, ?)')
  setConfig.run('setup_done', '1')
  setConfig.run('despacho_nombre', 'Mi Despacho Contable')
  setConfig.run('licencia_plan', 'trial')
  
  console.log('[DB] Datos iniciales insertados.')
}

// ─── API de Usuarios ────────────────────────────────────────────────────────

function parseEmpresasAsignadas(user) {
  if (!user) return user
  let empresasAsignadas = []
  try {
    const parsed = typeof user.empresasAsignadas === 'string' ? JSON.parse(user.empresasAsignadas) : user.empresasAsignadas
    if (Array.isArray(parsed)) empresasAsignadas = [...new Set(parsed.filter(id => (typeof id === 'string' || typeof id === 'number') && String(id).trim()).map(String))]
  } catch {}
  return { ...user, empresasAsignadas }
}

function serializarEmpresasAsignadas(value) {
  if (!Array.isArray(value)) throw new Error('La cartera asignada debe ser una lista de IDs de empresas')
  const ids = [...new Set(value.filter(id => (typeof id === 'string' || typeof id === 'number') && String(id).trim()).map(id => String(id).trim()))]
  if (ids.length) {
    const placeholders = ids.map(() => '?').join(', ')
    const existing = db.prepare(`SELECT id FROM empresas WHERE id IN (${placeholders})`).all(...ids)
    if (existing.length !== ids.length) {
      throw new Error('La asignación contiene empresas que no existen en el catálogo del despacho.')
    }
  }
  return JSON.stringify(ids)
}

function getUsers() {
  try {
    return db.prepare('SELECT id, nombre, email, role, cargo, avatar, activo, codigoDespacho, empresasAsignadas FROM usuarios WHERE activo = 1').all().map(parseEmpresasAsignadas)
  } catch (err) {
    if (err.message.includes('file is not a database') || err.message.includes('malformed') || err.message.includes('encrypted')) return { error: 'locked' }
    throw err
  }
}

function getUserByEmail(email) {
  try {
    return parseEmpresasAsignadas(stripCredentials(db.prepare('SELECT id, nombre, email, role, cargo, avatar, activo, codigoDespacho, empresasAsignadas FROM usuarios WHERE LOWER(email) = LOWER(?) AND activo = 1').get(String(email || '').trim())))
  } catch (err) {
    if (err.message.includes('file is not a database') || err.message.includes('malformed') || err.message.includes('encrypted')) return { error: 'locked' }
    throw err
  }
}

function authenticateLocalUser(email, secret, mode) {
  if (!db) return { ok: false, reason: 'DATABASE_LOCKED' }
  const cleanEmail = String(email || '').trim().toLowerCase()
  if (!cleanEmail || typeof secret !== 'string' || !secret) return { ok: false, reason: 'INVALID_CREDENTIALS' }
  if (mode !== 'host' && mode !== 'employee') return { ok: false, reason: 'INVALID_LOGIN_MODE' }

  const user = db.prepare('SELECT * FROM usuarios WHERE LOWER(email) = ? AND activo = 1').get(cleanEmail)
  const result = authenticateUserRecord(user, secret, mode)
  if (!result.ok) return result

  if (result.credentialField && result.replacement) {
    db.prepare(`UPDATE usuarios SET ${result.credentialField} = ?, updated_at = datetime('now') WHERE id = ?`)
      .run(result.replacement, user.id)
  }
  return { ok: true, user: parseEmpresasAsignadas(result.user) }
}

function getUserById(id) {
  try {
    return parseEmpresasAsignadas(stripCredentials(db.prepare('SELECT id, nombre, email, role, cargo, avatar, activo, codigoDespacho, empresasAsignadas FROM usuarios WHERE id = ? AND activo = 1').get(id)))
  } catch (err) {
    if (err.message.includes('file is not a database') || err.message.includes('malformed') || err.message.includes('encrypted')) return { error: 'locked' }
    throw err
  }
}

function addUser(user) {
  try {
    const cleanEmail = (user.email || '').trim().toLowerCase()
    const existing = db.prepare('SELECT id, nombre, email, role, pin, cargo, avatar, activo, empresasAsignadas FROM usuarios WHERE LOWER(email) = LOWER(?)').get(cleanEmail)
    if (existing) {
      if (existing.role === 'jefe') {
        throw new Error('Este correo pertenece a la cuenta principal del Jefe del despacho y no puede registrarse como empleado.')
      }
      const cleanNombre = (user.nombre || existing.nombre || '').trim()
      const cleanRole = user.role || existing.role || 'empleado_full'
      const cleanPin = user.pin ? hashSecret(String(user.pin).trim()) : (existing.pin || null)
      const cleanCargo = user.cargo !== undefined ? user.cargo : (existing.cargo || '')
      const cleanAvatar = user.avatar !== undefined ? user.avatar : (existing.avatar || '')
      const cleanEmpresas = user.empresasAsignadas !== undefined ? serializarEmpresasAsignadas(user.empresasAsignadas) : (existing.empresasAsignadas || '[]')

      db.prepare(`
        UPDATE usuarios 
        SET nombre = ?, role = ?, pin = ?, cargo = ?, avatar = ?, empresasAsignadas = ?, activo = 1, updated_at = datetime('now')
        WHERE id = ?
      `).run(cleanNombre, cleanRole, cleanPin, cleanCargo, cleanAvatar, cleanEmpresas, existing.id)

      return { 
        ...stripCredentials(user), 
        id: existing.id, 
        nombre: cleanNombre, 
        email: cleanEmail, 
        role: cleanRole, 
        activo: 1 
      }
    } else {
      const id = user.id || ('u' + Date.now())
      const cleanPin = user.pin ? hashSecret(String(user.pin).trim()) : null
      db.prepare(`
        INSERT INTO usuarios (id, nombre, email, role, password, pin, cargo, avatar, empresasAsignadas, activo)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
      `).run(
        id, 
        (user.nombre || '').trim(), 
        cleanEmail, 
        user.role || 'empleado_full', 
        user.password ? hashSecret(String(user.password)) : null, 
        cleanPin, 
        user.cargo || '', 
        user.avatar || '',
        serializarEmpresasAsignadas(user.empresasAsignadas || [])
      )
      return parseEmpresasAsignadas(stripCredentials({ ...user, id, email: cleanEmail, activo: 1 }))
    }
  } catch (err) {
    console.error('[DB] Error in addUser:', err.message)
    if (err.message && err.message.includes('UNIQUE constraint failed')) {
      throw new Error('Ya existe un usuario registrado con este correo electrónico.')
    }
    throw err
  }
}

function updateUser(id, data) {
  try {
    if (data && data.email) {
      data.email = data.email.trim().toLowerCase()
      const existing = db.prepare('SELECT id FROM usuarios WHERE LOWER(email) = LOWER(?) AND id != ?').get(data.email, id)
      if (existing) {
        throw new Error('Ya existe otro usuario registrado con este correo electrónico.')
      }
    }
    const safeData = { ...(data || {}) }
    if (Object.prototype.hasOwnProperty.call(safeData, 'empresasAsignadas')) safeData.empresasAsignadas = serializarEmpresasAsignadas(safeData.empresasAsignadas)
    if (Object.prototype.hasOwnProperty.call(safeData, 'password')) safeData.password = safeData.password ? hashSecret(String(safeData.password)) : null
    if (Object.prototype.hasOwnProperty.call(safeData, 'pin')) safeData.pin = safeData.pin ? hashSecret(String(safeData.pin).trim()) : null
    const { clause, values } = buildSafeSetClause(safeData, ALLOWED_USUARIO_COLS)
    db.prepare(`UPDATE usuarios SET ${clause}, updated_at = datetime('now') WHERE id = ?`).run(...values, id)
  } catch (err) {
    console.error('[DB] Error in updateUser:', err.message)
    if (err.message && err.message.includes('UNIQUE constraint failed')) {
      throw new Error('Ya existe otro usuario registrado con este correo electrónico.')
    }
    throw err
  }
}

function deleteUser(id) {
  db.prepare("UPDATE usuarios SET activo = 0 WHERE id = ?").run(id)
}

// ─── API de Mensajes (Chat) ─────────────────────────────────────────────────

function getMessages(limit = 100) {
  return db.prepare(`
    SELECT * FROM mensajes 
    ORDER BY created_at ASC 
    LIMIT ?
  `).all(limit)
}

function getMessagesBetween(userId1, userId2, limit = 50) {
  return db.prepare(`
    SELECT * FROM mensajes 
    WHERE (autor_id = ? AND receptor_id = ?) 
       OR (autor_id = ? AND receptor_id = ?)
       OR (receptor_id IS NULL)
    ORDER BY created_at ASC 
    LIMIT ?
  `).all(userId1, userId2, userId2, userId1, limit)
}

function saveMessage(msg) {
  const id = 'msg' + Date.now() + Math.random().toString(36).substr(2, 5)
  db.prepare(`
    INSERT INTO mensajes (id, autor_id, autor_nombre, receptor_id, texto, tipo, leido, hora)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
  `).run(id, msg.autorId, msg.autorNombre, msg.receptorId || null, msg.texto, msg.tipo || 'texto', 0)
  return id
}

function markMessageRead(msgId) {
  db.prepare("UPDATE mensajes SET leido = 1 WHERE id = ?").run(msgId)
}

// ─── API de Empresas ─────────────────────────────────────────────────────────

function getEmpresas() {
  return db.prepare('SELECT * FROM empresas ORDER BY nombre').all().map(deserializarCamposFiscalesEmpresa)
}

function addEmpresa(emp) {
  const id = String(emp.id || ('emp' + Date.now()))
  const fiscal = serializarCamposFiscalesEmpresa(emp)
  db.prepare(`
    INSERT INTO empresas (
      id, nombre, ruc, tipo, regimen, email, telefono, direccion, ciudad,
      contacto, responsable, sector, categoriaNegocio, fechaInicio, estado,
      salud, pendientes, completados, ultimaActividad, obligadoContabilidad, notas, is_locked,
      responsabilidadesTributarias, esContribuyenteEspecial, esAgenteRetencion,
      esSectorPublico, domicilioGalapagos, feriadosLocales, fuenteFeriadosLocales, provincia, canton
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?, ?
    )
  `).run(
    id,
    emp.nombre,
    emp.ruc || '',
    emp.tipo || 'cliente',
    emp.regimen || 'general',
    emp.email || '',
    emp.telefono || '',
    emp.direccion || emp.ciudad || '',
    emp.ciudad || '',
    emp.contacto || emp.responsable || '',
    emp.responsable || '',
    emp.sector || '',
    emp.categoriaNegocio || '',
    emp.fechaInicio || '',
    emp.estado || 'Al día',
    emp.salud ?? 100,
    emp.pendientes ?? 0,
    emp.completados ?? 0,
    emp.ultimaActividad || 'Ahora',
    emp.obligadoContabilidad ? 1 : 0,
    emp.notas || '',
    emp.is_locked ? 1 : 0,
    fiscal.responsabilidadesTributarias ?? null,
    fiscal.esContribuyenteEspecial ?? null,
    fiscal.esAgenteRetencion ?? null,
    fiscal.esSectorPublico ?? null,
    fiscal.domicilioGalapagos ?? null,
    fiscal.feriadosLocales ?? '[]',
    fiscal.fuenteFeriadosLocales ?? '',
    fiscal.provincia ?? '',
    fiscal.canton ?? ''
  )
  return { ...emp, id }
}

function updateEmpresa(id, data) {
  const normalized = { ...data, ...serializarCamposFiscalesEmpresa(data) }
  const { clause, values } = buildSafeSetClause(normalized, ALLOWED_EMPRESA_COLS)
  db.prepare(`UPDATE empresas SET ${clause} WHERE id = ? AND is_locked = 0`).run(...values, id)
}

function bloquearEmpresa(id) {
  db.prepare('UPDATE empresas SET is_locked = 1 WHERE id = ?').run(id);
}

function desbloquearEmpresa(id) {
  db.prepare('UPDATE empresas SET is_locked = 0 WHERE id = ?').run(id);
}

// ─── API de Inventario ───────────────────────────────────────────────────────

function getInventario() {
  return db.prepare("SELECT * FROM inventario WHERE estado = 'activo' ORDER BY nombre").all()
}

function addInventarioItem(item) {
  const id = 'inv' + Date.now()
  db.prepare(`
    INSERT INTO inventario (id, nombre, categoria, cantidad, precio_unitario, proveedor, ubicacion)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, item.nombre, item.categoria || '', item.cantidad || 0,
         item.precio_unitario || 0, item.proveedor || '', item.ubicacion || '')
  return { ...item, id }
}

function updateInventarioItem(id, data) {
  const { clause, values } = buildSafeSetClause(data, ALLOWED_INVENTARIO_COLS)
  db.prepare(`UPDATE inventario SET ${clause}, updated_at = datetime('now') WHERE id = ?`)
    .run(...values, id)
}

// ─── API de Documentos ───────────────────────────────────────────────────────

function getDocumentos() {
  return db.prepare('SELECT * FROM documentos ORDER BY created_at DESC').all()
}

function saveDocumento(doc) {
  const id = 'doc' + Date.now()
  db.prepare(`
    INSERT INTO documentos (id, nombre, ruta, tipo, empresa_id, fecha_doc, ruc_emisor, monto, numero_doc, raw_text)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, doc.nombre, doc.ruta || '', doc.tipo || 'otro', doc.empresa_id || null,
         doc.fecha_doc || null, doc.ruc_emisor || null, doc.monto || null,
         doc.numero_doc || null, doc.raw_text || null)
  return id
}

// ─── API de Auditoría ────────────────────────────────────────────────────────

function logAudit(userId, userName, accion, modulo, detalle = '') {
  db.prepare(`
    INSERT INTO auditoria (usuario_id, usuario_nombre, accion, modulo, detalle)
    VALUES (?, ?, ?, ?, ?)
  `).run(userId, userName, accion, modulo, detalle)
}

function getAuditLog(limit = 200) {
  return db.prepare('SELECT * FROM auditoria ORDER BY created_at DESC LIMIT ?').all(limit)
}

// ─── Configuración ───────────────────────────────────────────────────────────

function getConfig(clave) {
  const row = db.prepare('SELECT valor FROM configuracion WHERE clave = ?').get(clave)
  return row ? row.valor : null
}

function setConfig(clave, valor) {
  db.prepare('INSERT OR REPLACE INTO configuracion (clave, valor) VALUES (?, ?)').run(clave, valor)
}

// ─── Respaldo de Base de Datos ────────────────────────────────────────────────

let _appRef = null

function exportBackup(app, dialog) {
  const appToUse = app || _appRef
  if (!appToUse) return { ok: false, error: 'App no inicializada' }
  
  const dbPath = getDbPath(appToUse)
  const fecha = new Date().toISOString().split('T')[0]
  
  const result = dialog.showSaveDialogSync({
    title: 'Guardar Respaldo de MakiPartner',
    defaultPath: `MakiPartner_Respaldo_${fecha}.sqlite`,
    filters: [{ name: 'Base de datos SQLite', extensions: ['sqlite'] }]
  })

  if (!result) return { cancelled: true }
  
  try {
    // No copiar el archivo principal si SQLite no confirmó el checkpoint WAL completo.
    // De lo contrario, transacciones confirmadas aún presentes en -wal podrían omitirse.
    assertWalCheckpointComplete(db)
    fs.copyFileSync(dbPath, result)
    console.log('[DB] Respaldo exportado a:', result)
    return { ok: true, path: result }
  } catch (err) {
    console.error('[DB] Error exportando respaldo:', err.message)
    return { ok: false, error: err.message }
  }
}

function importBackup(app, dialog) {
  // No restaurar solo SQLite: los datos contables principales (plan de cuentas,
  // asientos y otros módulos) también viven en Dexie/IndexedDB. Reemplazar una
  // sola base dejaría la instalación en un estado inconsistente y puede perder
  // información. Se mantiene bloqueado hasta implementar restauración integral
  // con validación, staging, rollback y reapertura de ambas bases.
  return {
    ok: false,
    error: 'La restauración de respaldos SQLite aislados está deshabilitada para proteger tus datos. Usa el respaldo integral cuando la restauración SQLite + Dexie esté disponible.'
  }
}

// ─── Exportar BD completa en formato Dexie-compatible para sincronización P2P ─
function exportFullJSON() {
  try {
    // Leer todas las tablas que participan en la sincronización
    const empresas         = db.prepare('SELECT * FROM empresas').all()
    const activosEstudio   = (() => { try { return db.prepare('SELECT * FROM activos_estudio').all() } catch { return [] } })()
    const empleadosCliente = (() => { try { return db.prepare('SELECT * FROM empleados_cliente').all() } catch { return [] } })()
    const inventarioCliente= (() => { try { return db.prepare('SELECT * FROM inventario').all() } catch { return [] } })()
    const eventosFiscales  = (() => { try { return db.prepare('SELECT * FROM eventos_fiscales').all() } catch { return [] } })()

    // Formato compatible con Dexie exportDB/importInto (simplificado)
    const dump = {
      formatName: 'dexie',
      formatVersion: 1,
      data: {
        databaseName: 'MakiPartnerDB',
        databaseVersion: 1,
        tables: [
          { name: 'empresas',          schema: '++id', rowCount: empresas.length },
          { name: 'activosEstudio',    schema: '++id', rowCount: activosEstudio.length },
          { name: 'empleadosCliente',  schema: '++id', rowCount: empleadosCliente.length },
          { name: 'inventarioCliente', schema: '++id', rowCount: inventarioCliente.length },
          { name: 'eventosFiscales',   schema: '++id', rowCount: eventosFiscales.length },
        ],
        data: [
          { tableName: 'empresas',          inbound: true, rows: empresas },
          { tableName: 'activosEstudio',    inbound: true, rows: activosEstudio },
          { tableName: 'empleadosCliente',  inbound: true, rows: empleadosCliente },
          { tableName: 'inventarioCliente', inbound: true, rows: inventarioCliente },
          { tableName: 'eventosFiscales',   inbound: true, rows: eventosFiscales },
        ]
      }
    }
    return dump
  } catch (err) {
    console.error('[DB] Error en exportFullJSON:', err.message)
    throw err
  }
}


async function createFullBackup(dexieBytes, sqlitePassword, backupPassword, dialog, appVersion = 'unknown') {
  if (!db || db.open !== true) throw new Error('SQLite debe estar desbloqueada para crear el respaldo integral')
  if (typeof sqlitePassword !== 'string' || sqlitePassword.length === 0) {
    throw new Error('Se requiere la contraseña actual de SQLite para verificar el snapshot')
  }
  if (typeof backupPassword !== 'string' || backupPassword.length < 12) {
    throw new Error('La contraseña del respaldo debe tener al menos 12 caracteres')
  }
  if (!(Buffer.isBuffer(dexieBytes) || dexieBytes instanceof Uint8Array) || dexieBytes.byteLength === 0) {
    throw new Error('La exportación Dexie no contiene datos binarios válidos')
  }
  if (!dialog || typeof dialog.showSaveDialog !== 'function') {
    throw new Error('No está disponible el diálogo para guardar el respaldo')
  }

  const Database = loadEncryptedSqliteDriver()
  const configureVerifier = (verifier) => {
    verifier.pragma("cipher = 'chacha20'")
    const safePass = sqlitePassword.replace(/'/g, "''")
    verifier.pragma(`key = '${safePass}'`)
    verifier.prepare('SELECT count(*) AS count FROM sqlite_master').get()
  }
  const sqliteSnapshot = createSqliteSnapshot(db, Database, configureVerifier)
  const encryptedContainer = createBackupContainer({
    sqlite: sqliteSnapshot,
    dexie: Buffer.from(dexieBytes),
    appVersion,
    dexieSchemaVersion: 18
  }, backupPassword)

  const defaultPath = `MakiPartner-Backup-${new Date().toISOString().slice(0, 10)}.makibak`
  const result = await dialog.showSaveDialog({
    title: 'Guardar respaldo integral de MakiPartner',
    defaultPath,
    filters: [{ name: 'Respaldo MakiPartner cifrado', extensions: ['makibak'] }]
  })
  if (result.canceled || !result.filePath) return { ok: false, canceled: true }

  const temporaryPath = path.join(
    path.dirname(result.filePath),
    `.${path.basename(result.filePath)}.${process.pid}.${crypto.randomBytes(8).toString('hex')}.tmp`
  )
  try {
    fs.writeFileSync(temporaryPath, encryptedContainer, { flag: 'wx', mode: 0o600 })
    fs.renameSync(temporaryPath, result.filePath)
  } catch (error) {
    try { fs.rmSync(temporaryPath, { force: true }) } catch {}
    throw error
  }

  return {
    ok: true,
    filePath: result.filePath,
    bytes: encryptedContainer.length,
    format: 'MakiPartnerBackup'
  }
}

module.exports = {
  initDatabase: (app, password) => { _appRef = app; return initDatabase(app, password) },
  // Users
  getUsers, getUserByEmail, getUserById, authenticateLocalUser, addUser, updateUser, deleteUser,
  // Messages
  getMessages, getMessagesBetween, saveMessage, markMessageRead,
  // Empresas
  getEmpresas, addEmpresa, updateEmpresa, bloquearEmpresa, desbloquearEmpresa,
  // Inventario
  getInventario, addInventarioItem, updateInventarioItem,
  // Documentos
  getDocumentos, saveDocumento,
  // Auditoría
  logAudit, getAuditLog,
  // Config
  getConfig, setConfig,
  // Respaldo
  exportBackup, importBackup,
  // Sincronización P2P
  exportFullJSON,
  createFullBackup,
  // Seguridad — hash seguro de contraseñas PBKDF2
  hashPassword, verifyPassword,
  get __dbInstance() { return db }
}

