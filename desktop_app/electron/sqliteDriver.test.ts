import { describe, expect, it, vi } from 'vitest'
import { loadEncryptedSqliteDriver } from './sqliteDriver.cjs'

describe('loadEncryptedSqliteDriver', () => {
  it('carga exclusivamente el controlador SQLite con cifrado', () => {
    const driver = vi.fn()
    const loader = vi.fn(() => driver)

    expect(loadEncryptedSqliteDriver(loader)).toBe(driver)
    expect(loader).toHaveBeenCalledTimes(1)
    expect(loader).toHaveBeenCalledWith('better-sqlite3-multiple-ciphers')
  })

  it('falla de forma cerrada y nunca recurre a better-sqlite3', () => {
    const loader = vi.fn(() => { throw new Error('module not found') })

    expect(() => loadEncryptedSqliteDriver(loader)).toThrow(/se bloquea la apertura/)
    expect(loader).toHaveBeenCalledTimes(1)
    expect(loader).toHaveBeenCalledWith('better-sqlite3-multiple-ciphers')
    expect(loader).not.toHaveBeenCalledWith('better-sqlite3')
  })

  it('rechaza módulos que no exportan un constructor', () => {
    expect(() => loadEncryptedSqliteDriver(() => ({}))).toThrow(/interfaz válida/)
  })
})
