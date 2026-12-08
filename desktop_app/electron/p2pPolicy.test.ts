import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { createInviteToken, isValidDeviceIdentity, isPathInside } = require('./p2pPolicy.cjs');

describe('políticas P2P', () => {
  it('genera invitaciones criptográficamente aleatorias y con formato inequívoco', () => {
    const first = createInviteToken();
    const second = createInviteToken();
    expect(first).toMatch(/^MP-[A-F0-9]{32}$/);
    expect(second).toMatch(/^MP-[A-F0-9]{32}$/);
    expect(first).not.toBe(second);
  });

  it('rechaza identidades incompletas o excesivamente largas', () => {
    expect(isValidDeviceIdentity('device-123', 'user-1', 'Operador')).toBe(true);
    expect(isValidDeviceIdentity('', 'user-1', 'Operador')).toBe(false);
    expect(isValidDeviceIdentity('device-123', '', 'Operador')).toBe(false);
    expect(isValidDeviceIdentity('device-123', 'user-1', ' '.repeat(3))).toBe(false);
    expect(isValidDeviceIdentity('x'.repeat(129), 'user-1', 'Operador')).toBe(false);
  });

  it('impide salir de la carpeta raíz y escapar mediante enlaces simbólicos', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-p2p-root-'));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-p2p-out-'));
    try {
      fs.writeFileSync(path.join(outside, 'secret.txt'), 'secret');
      expect(isPathInside(root, path.join(root, 'file.txt'))).toBe(true);
      expect(isPathInside(root, path.join(root, '..', 'escape.txt'))).toBe(false);
      const link = path.join(root, 'outside-link');
      try {
        fs.symlinkSync(outside, link, 'junction');
        expect(isPathInside(root, path.join(link, 'secret.txt'))).toBe(false);
      } catch (error) {
        if (process.platform !== 'win32') throw error;
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
});
