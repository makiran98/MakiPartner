'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SYNCABLE_TABLES = new Set(['empresas', 'activosEstudio', 'empleadosCliente', 'inventarioCliente', 'eventosFiscales', 'vacacionesCliente', 'referenciasCliente', 'archiveroDocumentos', 'cuentasContables', 'asientosContables', 'cobrosPagos', 'inventarioProductos', 'inventarioBodegas', 'inventarioMovimientos', 'inventarioExistencias', 'inventarioOperaciones', 'inventarioLotes', 'inventarioConfigContable', 'inventarioFacturasOCR', 'archiveroConfig']);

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

module.exports = { SYNCABLE_TABLES, createInviteToken, isValidSyncMutation, isPrivateNetworkAddress, isValidDeviceIdentity, isFolderAllowed, isFolderAccessible, isFolderVisible, isSafeFileName, isPathInside, normalizeAssignedCompanySubdir, isSafeCompanyFileName, filterAssignedCompanyRootEntries };
