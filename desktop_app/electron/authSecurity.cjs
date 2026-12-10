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
  stripCredentials,
}
