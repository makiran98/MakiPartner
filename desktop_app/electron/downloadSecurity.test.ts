import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isAllowedExternalUrl, sanitizeDownloadFileName, saveDownloadedFile } from './downloadSecurity.cjs'

const temporaryDirectories: string[] = []
function tempDirectory() {
  const directory = mkdtempSync(join(tmpdir(), 'maki-download-'))
  temporaryDirectories.push(directory)
  return directory
}
afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('download and external navigation security', () => {
  it('allows only HTTPS URLs on the exact official allowlist', () => {
    expect(isAllowedExternalUrl('https://www.sri.gob.ec/')).toBe(true)
    expect(isAllowedExternalUrl('https://www.sri.gob.ec.evil.example/')).toBe(false)
    expect(isAllowedExternalUrl('https://evil.example/?next=https://www.sri.gob.ec')).toBe(false)
    expect(isAllowedExternalUrl('http://www.sri.gob.ec/')).toBe(false)
    expect(isAllowedExternalUrl('https://user:pass@www.sri.gob.ec/')).toBe(false)
    expect(isAllowedExternalUrl('https://www.sri.gob.ec:444/')).toBe(false)
    expect(isAllowedExternalUrl('not a URL')).toBe(false)
  })

  it('uses a safe fallback for an omitted filename', () => {
    expect(sanitizeDownloadFileName(undefined)).toBe('archivo_descargado')
    expect(sanitizeDownloadFileName('')).toBe('archivo_descargado')
  })

  it('accepts ordinary filenames without changing their extension', () => {
    expect(sanitizeDownloadFileName('reporte-2026.pdf')).toBe('reporte-2026.pdf')
  })

  it.each(['../secreto.txt', '..\\secreto.txt', '/tmp/secreto.txt', 'C:\\temp\\x.txt', '.', '..', 'NUL.txt'])
    ('rejects path traversal and reserved filenames: %s', name => {
      expect(() => sanitizeDownloadFileName(name)).toThrow()
    })

  it('rejects control characters, non-string values and oversized names', () => {
    expect(() => sanitizeDownloadFileName('reporte\nmalicioso.pdf')).toThrow()
    expect(() => sanitizeDownloadFileName(42)).toThrow()
    expect(() => sanitizeDownloadFileName('a'.repeat(181))).toThrow()
  })

  it('creates downloads exclusively and chooses a new name on collision', () => {
    const directory = tempDirectory()
    const first = saveDownloadedFile(directory, 'reporte.pdf', Buffer.from('uno'))
    const second = saveDownloadedFile(directory, 'reporte.pdf', Buffer.from('dos'))
    expect(readFileSync(first, 'utf8')).toBe('uno')
    expect(readFileSync(second, 'utf8')).toBe('dos')
    expect(second).toBe(join(directory, 'reporte (1).pdf'))
  })

  it('does not follow a pre-existing symlink in the downloads folder', () => {
    const directory = tempDirectory()
    const outside = join(directory, 'outside.txt')
    const link = join(directory, 'reporte.pdf')
    writeFileSync(outside, 'no tocar')
    symlinkSync(outside, link)
    const created = saveDownloadedFile(directory, 'reporte.pdf', Buffer.from('nuevo'))
    expect(created).toBe(join(directory, 'reporte (1).pdf'))
    expect(readFileSync(outside, 'utf8')).toBe('no tocar')
    expect(readFileSync(created, 'utf8')).toBe('nuevo')
  })

})
