import { describe, expect, it, vi } from 'vitest'
import { assertWalCheckpointComplete } from './sqliteBackupSafety.cjs'

describe('assertWalCheckpointComplete', () => {
  it('permite copiar cuando todas las páginas WAL quedaron checkpointed', () => {
    const database = { pragma: vi.fn(() => [{ busy: 0, log: 12, checkpointed: 12 }]) }
    expect(assertWalCheckpointComplete(database)).toEqual({ busy: 0, log: 12, checkpointed: 12 })
    expect(database.pragma).toHaveBeenCalledWith('wal_checkpoint(TRUNCATE)')
  })

  it('cancela el respaldo si SQLite informa conexiones ocupadas', () => {
    const database = { pragma: () => [{ busy: 1, log: 12, checkpointed: 0 }] }
    expect(() => assertWalCheckpointComplete(database)).toThrowError(/no terminó/)
  })

  it('cancela el respaldo si quedan páginas WAL sin checkpoint', () => {
    const database = { pragma: () => [{ busy: 0, log: 12, checkpointed: 8 }] }
    expect(() => assertWalCheckpointComplete(database)).toThrowError(/no terminó/)
  })

  it('falla de forma cerrada si SQLite no entrega un estado verificable', () => {
    expect(() => assertWalCheckpointComplete({ pragma: () => [] })).toThrowError(/no verificable/)
    expect(() => assertWalCheckpointComplete(null)).toThrowError(/no disponible/)
  })

  it('propaga errores del motor en lugar de copiar una base sin validar', () => {
    const database = { pragma: () => { throw new Error('disk I/O error') } }
    expect(() => assertWalCheckpointComplete(database)).toThrowError('disk I/O error')
  })
})
