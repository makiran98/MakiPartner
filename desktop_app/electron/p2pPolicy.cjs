'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function createInviteToken(prefix = 'MP') {
  return `${prefix}-${crypto.randomBytes(16).toString('hex').toUpperCase()}`;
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
    typeof userId === 'string' && userId.trim().length > 0 && userId.length <= 128 &&
    typeof userName === 'string' && userName.trim().length > 0 && userName.length <= 128;
}

/**
 * Verifies lexical containment and resolves existing symlinks before allowing
 * a filesystem operation. For a not-yet-created file, validates its nearest
 * existing parent directory.
 */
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

module.exports = { createInviteToken, isPrivateNetworkAddress, isValidDeviceIdentity, isPathInside };
