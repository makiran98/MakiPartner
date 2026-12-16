import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { inventoryRestoreTree, verifyRestoreTree } = require('./restoreTreeIntegrity.cjs')

describe('integridad del árbol de snapshots', () => {
  let root: string | undefined
  afterEach(() => {
    if (root) fs.rmSync(root, { recursive: true, force: true })
    root = undefined
  })

  it('crea inventario estable y verifica hashes de archivos', () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-tree-'))
    fs.mkdirSync(path.join(root, 'private'))
    fs.writeFileSync(path.join(root, 'private', 'doc.rrhhd'), Buffer.from([1, 2, 3, 4]))
    fs.writeFileSync(path.join(root, '.key'), 'encrypted-key')
    const inventory = inventoryRestoreTree(root)
    expect(inventory.map((item: { path: string }) => item.path)).toEqual(['.key', 'private/doc.rrhhd'])
    expect(verifyRestoreTree(root, inventory)).toMatchObject({ ok: true, fileCount: 2 })
  })

  it('rechaza modificación y archivo adicional después del inventario', () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-tree-'))
    fs.writeFileSync(path.join(root, 'document.rrhhd'), Buffer.from([1, 2, 3]))
    const inventory = inventoryRestoreTree(root)
    fs.writeFileSync(path.join(root, 'document.rrhhd'), Buffer.from([1, 2, 9]))
    expect(() => verifyRestoreTree(root!, inventory)).toThrow(/Integridad/)
    fs.writeFileSync(path.join(root, 'document.rrhhd'), Buffer.from([1, 2, 3]))
    fs.writeFileSync(path.join(root, 'unexpected.bin'), 'unexpected')
    expect(() => verifyRestoreTree(root!, inventory)).toThrow(/Cantidad/)
  })

  it('rechaza enlaces simbólicos en el árbol', () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'maki-tree-'))
    const outside = path.join(os.tmpdir(), 'maki-tree-outside-' + Date.now())
    fs.writeFileSync(outside, 'outside')
    try {
      fs.symlinkSync(outside, path.join(root, 'linked-file'))
      expect(() => inventoryRestoreTree(root!)).toThrow(/simbólico/)
    } finally {
      fs.rmSync(outside, { force: true })
    }
  })
})
