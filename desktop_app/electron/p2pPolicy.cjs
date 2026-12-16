'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Campos de perfil no sensibles que pueden actualizarse desde un dispositivo autorizado.
const USER_PROFILE_UPDATE_FIELDS = new Set(['nombre', 'password', 'avatar', 'cargo', 'telefono', 'ciudad', 'descripcion']);

const SYNCABLE_TABLES = new Set(['empresas', 'activosEstudio', 'inventarioCliente', 'eventosFiscales', 'cuentasContables', 'asientosContables', 'cobrosPagos', 'inventarioProductos', 'inventarioBodegas', 'inventarioMovimientos', 'inventarioExistencias', 'inventarioOperaciones', 'inventarioLotes', 'inventarioConfigContable', 'inventarioFacturasOCR']);


function sanitizeUserProfileUpdate(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new TypeError('INVALID_USER_UPDATE');
  return Object.fromEntries(Object.entries(data).filter(([key]) => USER_PROFILE_UPDATE_FIELDS.has(key)));
}



function isValidSyncSnapshot(snapshot) {
  if (typeof snapshot !== 'string' || snapshot.length === 0 || snapshot.length > 128 * 1024 * 1024) return false;
  let parsed;
  try { parsed = JSON.parse(snapshot); } catch { return false; }
  const data = parsed?.data;
  if (!data || !Array.isArray(data.tables) || !Array.isArray(data.data) || data.tables.length === 0) return false;
  // La lista blanca se valida en el proceso principal: un renderer comprometido
  // no puede incluir expedientes laborales en un snapshot P2P.
  if (data.tables.some(table => !table || typeof table.name !== 'string' || !SYNCABLE_TABLES.has(table.name))) return false;
  if (data.data.some(table => !table || typeof table.tableName !== 'string' ||
      !SYNCABLE_TABLES.has(table.tableName) || !Array.isArray(table.rows))) return false;
  const schemaNames = new Set(data.tables.map(table => table.name));
  return data.data.every(table => schemaNames.has(table.tableName));
}



function filterSyncSnapshotByCompany(snapshot, companyIds) {
  if (!isValidSyncSnapshot(snapshot)) return null
  const allowed = new Set((Array.isArray(companyIds) ? companyIds : [])
    .filter(id => (typeof id === 'string' || typeof id === 'number') && String(id).trim())
    .map(id => String(id).trim()))
  const parsed = JSON.parse(snapshot)
  const payload = parsed.data
  for (const table of payload.data) {
    if (table.tableName === 'empresas') {
      table.rows = table.rows.filter(row => allowed.has(String(row?.id ?? '')))
    } else if (table.tableName === 'eventosFiscales') {
      table.rows = table.rows.flatMap(row => {
        const clientes = Array.isArray(row?.clientesIds) ? row.clientesIds.map(String).filter(id => allowed.has(id)) : []
        if (!clientes.length) return []
        const declaradoPor = row.declaradoPor && typeof row.declaradoPor === 'object'
          ? Object.fromEntries(Object.entries(row.declaradoPor).filter(([id]) => allowed.has(String(id))))
          : {}
        return [{ ...row, clientesIds: clientes, declaradoPor }]
      })
    } else {
      table.rows = table.rows.filter(row => {
        const companyId = row?.empresaId ?? row?.empresa_id
        return companyId !== null && companyId !== undefined && allowed.has(String(companyId))
      })
    }
    const schema = payload.tables.find(item => item.name === table.tableName)
    if (schema) schema.rowCount = table.rows.length
  }
  return JSON.stringify(parsed)
}

function isMutationWithinCompanyPortfolio(mutation, companyIds) {
  if (!isValidSyncMutation(mutation)) return false
  const allowed = new Set((Array.isArray(companyIds) ? companyIds : [])
    .filter(id => (typeof id === 'string' || typeof id === 'number') && String(id).trim())
    .map(id => String(id).trim()))
  if (!allowed.size) return false
  if (mutation.table === 'empresas') {
    if (mutation.action === 'delete') return allowed.has(String(mutation.key ?? ''))
    return mutation.action === 'put' && allowed.has(String(mutation.obj?.id ?? mutation.key ?? ''))
  }
  if (mutation.action === 'delete') return false
  if (mutation.table === 'eventosFiscales') {
    const ids = mutation.obj?.clientesIds
    return Array.isArray(ids) && ids.length > 0 && ids.every(id => allowed.has(String(id)))
  }
  const companyId = mutation.obj?.empresaId ?? mutation.obj?.empresa_id
  return companyId !== null && companyId !== undefined && allowed.has(String(companyId))
}

function decodeP2PUploadBase64(value, maxBytes = 15 * 1024 * 1024) {
  if (typeof value !== 'string' || value.length === 0 ||
      value.length > Math.ceil(maxBytes / 3) * 4 ||
      value.length % 4 !== 0 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error('INVALID_UPLOAD_BASE64');
  }
  const buffer = Buffer.from(value, 'base64');
  if (buffer.length === 0 || buffer.length > maxBytes || buffer.toString('base64') !== value) {
    throw new Error('INVALID_UPLOAD_SIZE_OR_ENCODING');
  }
  return buffer;
}



function normalizeAssignedCompanySubdir(subdir, companies, rootFolderName = '') {
  if (!Array.isArray(companies) || companies.length === 0 || typeof subdir !== 'string') return null;
  const parts = subdir.split(/[\\/]/).filter(Boolean);
  if (parts.some(part => part === '.' || part === '..' || part.includes(':'))) return null;
  if (parts.length && rootFolderName && parts[0].toLowerCase() === String(rootFolderName).toLowerCase()) parts.shift();
  if (!parts.length) return '';
  const root = parts[0].normalize('NFKC').trim().toLocaleLowerCase();
  const allowed = companies.some(company => {
    const name = String(company?.nombre || '').normalize('NFKC').trim().toLocaleLowerCase();
    const ruc = String(company?.ruc || '').replace(/\D/g, '');
    return (!!name && root === name) || (!!ruc && root === ruc);
  });
  return allowed ? parts.join(path.sep) : null;
}



function isSafeCompanyFileName(name) {
  return typeof name === 'string' && !!name.trim() && name === name.trim() &&
    name !== '.' && name !== '..' && !/[\\/\u0000-\u001f:]/.test(name);
}



function filterAssignedCompanyRootEntries(entries, companies) {
  const allowed = new Set();
  for (const company of Array.isArray(companies) ? companies : []) {
    if (company?.nombre) allowed.add(String(company.nombre).normalize('NFKC').trim().toLocaleLowerCase());
    const ruc = String(company?.ruc || '').replace(/\D/g, '');
    if (ruc) allowed.add(ruc);
  }
  return entries.filter(entry => {
    if (!entry?.isDirectory?.()) return false;
    const name = String(entry.name || '').normalize('NFKC').trim().toLocaleLowerCase();
    return allowed.has(name) || allowed.has(name.replace(/\D/g, ''));
  });
}



function createInviteToken(prefix = 'MP') {
  return `${prefix}-${crypto.randomBytes(16).toString('hex').toUpperCase()}`;
}

function isValidSyncMutation(mutation) {
  if (!mutation || typeof mutation !== 'object' || !SYNCABLE_TABLES.has(mutation.table)) return false;
  if (!['add', 'put', 'delete'].includes(mutation.action)) return false;
  if (mutation.action !== 'delete' && (!mutation.obj || typeof mutation.obj !== 'object' || Array.isArray(mutation.obj))) return false;
  try { return JSON.stringify(mutation).length <= 1024 * 1024; } catch { return false; }
}

function isPrivateNetworkAddress(address) {
  if (typeof address !== 'string') return false;
  let ip = address.trim().toLowerCase();
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  const parts = ip.split('.').map(Number);
  if (parts.length === 4 && parts.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) {
    const [a, b] = parts;
    return a === 10 || a === 127 || (a === 192 && b === 168) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254);
  }
  return ip === '::1' || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:');
}

function isValidDeviceIdentity(deviceId, userId, userName) {
  return typeof deviceId === 'string' && deviceId.length >= 8 && deviceId.length <= 128 &&
    (typeof userId === 'string' || typeof userId === 'number') && String(userId).trim().length > 0 && String(userId).length <= 128 &&
    typeof userName === 'string' && userName.trim().length > 0 && userName.length <= 128;
}

/**
 * Verifies lexical containment and resolves existing symlinks before allowing
 * a filesystem operation. For a not-yet-created file, validates its nearest
 * existing parent directory.
 */
function normalizeRelativePath(value) {
  if (typeof value !== 'string') return null;
  const normalized = value.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/$/, '');
  if (normalized.startsWith('/') || normalized.split('/').some(part => part === '..' || part === '.')) return null;
  return normalized;
}

function isFolderAllowed(allowedFolders, requestedPath) {
  if (allowedFolders == null) return true;
  if (!Array.isArray(allowedFolders)) return false;
  const requested = normalizeRelativePath(requestedPath || '');
  if (requested == null) return false;
  return allowedFolders.some(folder => {
    const allowed = normalizeRelativePath(folder);
    if (allowed == null) return false;
    return allowed === '' || requested === allowed || requested.startsWith(allowed + '/');
  });
}

function isFolderAccessible(allowedFolders, requestedPath) {
  if (allowedFolders == null) return true;
  if (!Array.isArray(allowedFolders)) return false;
  const requested = normalizeRelativePath(requestedPath || '');
  if (requested == null) return false;
  if (requested === '') return allowedFolders.some(folder => normalizeRelativePath(folder) !== null);
  return allowedFolders.some(folder => {
    const allowed = normalizeRelativePath(folder);
    if (allowed == null) return false;
    return allowed === '' || requested === allowed ||
      requested.startsWith(allowed + '/') || allowed.startsWith(requested + '/');
  });
}

function isFolderVisible(allowedFolders, currentPath, entryName) {
  if (allowedFolders == null) return true;
  if (!Array.isArray(allowedFolders)) return false;
  const current = normalizeRelativePath(currentPath || '');
  const entry = normalizeRelativePath(entryName);
  if (current == null || entry == null || entry.includes('/')) return false;
  const candidate = current ? current + '/' + entry : entry;
  return allowedFolders.some(folder => {
    const allowed = normalizeRelativePath(folder);
    if (allowed == null) return false;
    return allowed === candidate || allowed.startsWith(candidate + '/') ||
      candidate === allowed || candidate.startsWith(allowed + '/');
  });
}

function isSafeFileName(fileName) {
  return typeof fileName === 'string' && fileName.length > 0 && fileName.length <= 255 &&
    fileName !== '.' && fileName !== '..' && !fileName.includes('/') &&
    !fileName.includes('\\') && !fileName.includes('\0') &&
    path.basename(fileName) === fileName;
}

function isPathInside(basePath, targetPath, fsImpl = fs) {
  if (typeof basePath !== 'string' || typeof targetPath !== 'string') return false;
  try {
    const base = path.resolve(basePath);
    const target = path.resolve(targetPath);
    const lexical = path.relative(base, target);
    if (lexical === '..' || lexical.startsWith('..' + path.sep) || path.isAbsolute(lexical)) return false;

    const realBase = fsImpl.realpathSync(base);
    let existing = target;
    const suffix = [];
    while (!fsImpl.existsSync(existing)) {
      const parent = path.dirname(existing);
      if (parent === existing) return false;
      suffix.unshift(path.basename(existing));
      existing = parent;
    }
    const realExisting = fsImpl.realpathSync(existing);
    const realTarget = path.resolve(realExisting, ...suffix);
    const realRelative = path.relative(realBase, realTarget);
    return realRelative === '' ||
      (realRelative !== '..' && !realRelative.startsWith('..' + path.sep) && !path.isAbsolute(realRelative));
  } catch {
    return false;
  }
}

module.exports = { USER_PROFILE_UPDATE_FIELDS, sanitizeUserProfileUpdate, SYNCABLE_TABLES, createInviteToken, isValidSyncMutation, isValidSyncSnapshot, decodeP2PUploadBase64, isPrivateNetworkAddress, isValidDeviceIdentity, isFolderAllowed, isFolderAccessible, isFolderVisible, isSafeFileName, isPathInside, normalizeAssignedCompanySubdir, isSafeCompanyFileName, filterAssignedCompanyRootEntries, filterSyncSnapshotByCompany, isMutationWithinCompanyPortfolio };
