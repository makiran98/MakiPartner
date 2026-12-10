'use strict'

const crypto = require('crypto')

const ITERATIONS = 100_000
const KEY_LENGTH = 64
const DIGEST = 'sha512'

function hashSecret(plaintext) {
  if (typeof plaintext !== 'string' || plaintext.length === 0) {
    throw new TypeError('La credencial no puede estar vacía')
  }
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.pbkdf2Sync(plaintext, salt, ITERATIONS, KEY_LENGTH, DIGEST).toString('hex')
  return `pbkdf2:${salt}:${hash}`
}

function isPasswordHash(stored) {
  return typeof stored === 'string' && /^pbkdf2:[a-f0-9]{32}:[a-f0-9]{128}$/i.test(stored)
}

function verifySecret(plaintext, stored) {
  if (typeof plaintext !== 'string' || typeof stored !== 'string' || !stored) return false
  if (!isPasswordHash(stored)) return plaintext === stored

  const [, salt, expectedHex] = stored.split(':')
  const actual = crypto.pbkdf2Sync(plaintext, salt, ITERATIONS, KEY_LENGTH, DIGEST)
  const expected = Buffer.from(expectedHex, 'hex')
  return expected.length === actual.length && crypto.timingSafeEqual(actual, expected)
}

function verifyCredential(plaintext, stored) {
  const ok = verifySecret(plaintext, stored)
  return { ok, needsRehash: ok && !isPasswordHash(stored) }
}

function verifyEmployeePin(pin, storedPin) {
  if (typeof pin !== 'string' || pin.trim() === '') {
    return { ok: false, reason: 'PIN_REQUIRED' }
  }
  if (typeof storedPin !== 'string' || storedPin.trim() === '') {
    return { ok: false, reason: 'PIN_NOT_CONFIGURED' }
  }
  return verifyCredential(pin.trim(), storedPin.trim())
}

function authenticateUserRecord(user, secret, mode) {
  if (!user || user.activo !== 1) return { ok: false, reason: 'INVALID_CREDENTIALS' }
  if (mode !== 'host' && mode !== 'employee') return { ok: false, reason: 'INVALID_LOGIN_MODE' }
  if (mode === 'host' && user.role !== 'jefe') return { ok: false, reason: 'INVALID_CREDENTIALS' }
  if (mode === 'employee' && user.role === 'jefe') return { ok: false, reason: 'INVALID_CREDENTIALS' }

  const checked = mode === 'host'
    ? verifyCredential(secret, user.password)
    : verifyEmployeePin(secret, user.pin)
  if (!checked.ok) return { ok: false, reason: checked.reason || 'INVALID_CREDENTIALS' }

  const credentialField = mode === 'host' ? 'password' : 'pin'
  const replacement = checked.needsRehash
    ? hashSecret(mode === 'host' ? secret : secret.trim())
    : null
  return {
    ok: true,
    user: stripCredentials(user),
    credentialField: replacement ? credentialField : null,
    replacement
  }
}

function stripCredentials(user) {
  if (!user || typeof user !== 'object') return user
  const { password, pin, ...safeUser } = user
  return safeUser
}

module.exports = {
  hashSecret,
  isPasswordHash,
  verifySecret,
  verifyCredential,
  verifyEmployeePin,
  authenticateUserRecord,
  stripCredentials,
}
