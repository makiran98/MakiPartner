'use strict';

const crypto = require('crypto');

/**
 * Fail-closed validation for remote P2P PIN authentication.
 * A missing server PIN must never turn authentication into an open door.
 */
function validateExternalPin(serverPin, providedPin) {
  if (typeof serverPin !== 'string' || serverPin.trim().length === 0) {
    return { ok: false, reason: 'PIN_NOT_CONFIGURED' };
  }
  if (typeof providedPin !== 'string' || providedPin.trim().length === 0) {
    return { ok: false, reason: 'PIN_REQUIRED' };
  }

  const expected = crypto.createHash('sha256').update(serverPin.trim(), 'utf8').digest();
  const actual = crypto.createHash('sha256').update(providedPin.trim(), 'utf8').digest();
  return crypto.timingSafeEqual(expected, actual)
    ? { ok: true, reason: null }
    : { ok: false, reason: 'PIN_INVALID' };
}

module.exports = { validateExternalPin };
