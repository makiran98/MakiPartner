import path from 'node:path'
import { fileURLToPath } from 'node:url'

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const Tesseract = await import('tesseract.js')
const SCALE = 12
const GLYPHS = {
  '0': ['01110','10001','10011','10101','11001','10001','01110'],
  '2': ['01110','10001','00001','00010','00100','01000','11111'],
  '6': ['00110','01000','10000','11110','10001','10001','01110'],
  'A': ['01110','10001','10001','11111','10001','10001','10001'],
  'E': ['11111','10000','10000','11110','10000','10000','11111'],
  'I': ['11111','00100','00100','00100','00100','00100','11111'],
  'K': ['10001','10010','10100','11000','10100','10010','10001'],
  'M': ['10001','11011','10101','10101','10001','10001','10001'],
  'S': ['01111','10000','10000','01110','00001','00001','11110'],
  'T': ['11111','00100','00100','00100','00100','00100','00100']
}

function crearBmp(textLines) {
  const margin = 36
  const lineGap = 24
  const maxChars = Math.max(...textLines.map(line => line.length))
  const width = margin * 2 + maxChars * 6 * SCALE
  const height = margin * 2 + textLines.length * 7 * SCALE + (textLines.length - 1) * lineGap
  const rowSize = Math.ceil((width * 3) / 4) * 4
  const pixelBytes = rowSize * height
  const bmp = Buffer.alloc(54 + pixelBytes, 0)
  bmp.write('BM', 0)
  bmp.writeUInt32LE(54 + pixelBytes, 2)
  bmp.writeUInt32LE(54, 10)
  bmp.writeUInt32LE(40, 14)
  bmp.writeInt32LE(width, 18)
  bmp.writeInt32LE(height, 22)
  bmp.writeUInt16LE(1, 26)
  bmp.writeUInt16LE(24, 28)
  bmp.writeUInt32LE(pixelBytes, 34)
  bmp.writeInt32LE(2835, 38)
  bmp.writeInt32LE(2835, 42)

  // Fondo blanco.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = 54 + (height - 1 - y) * rowSize + x * 3
      bmp[offset] = 255
      bmp[offset + 1] = 255
      bmp[offset + 2] = 255
    }
  }

  textLines.forEach((line, lineIndex) => {
    const top = margin + lineIndex * (7 * SCALE + lineGap)
    for (let charIndex = 0; charIndex < line.length; charIndex++) {
      const glyph = GLYPHS[line[charIndex]]
      if (!glyph && line[charIndex] !== ' ') throw new Error(`Glifo de prueba no definido: ${line[charIndex]}`)
      if (!glyph) continue
      glyph.forEach((row, gy) => {
        for (let gx = 0; gx < 5; gx++) {
          if (row[gx] !== '1') continue
          for (let sy = 0; sy < SCALE; sy++) {
            for (let sx = 0; sx < SCALE; sx++) {
              const x = margin + (charIndex * 6 + gx) * SCALE + sx
              const y = top + gy * SCALE + sy
              const offset = 54 + (height - 1 - y) * rowSize + x * 3
              bmp[offset] = 0
              bmp[offset + 1] = 0
              bmp[offset + 2] = 0
            }
          }
        }
      })
    }
  })
  return bmp
}

let worker
try {
  worker = await Tesseract.createWorker('spa+eng', 1, {
    langPath: path.join(appRoot, 'public', 'tesseract', 'lang'),
    corePath: path.join(appRoot, 'public', 'tesseract', 'core'),
    gzip: true,
    cacheMethod: 'none'
  })

  const fixture = crearBmp(['MAKI TEST', '2026'])
  const { data } = await worker.recognize(fixture)
  const normalized = String(data.text || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (!normalized.includes('MAKI') || !normalized.includes('2026')) {
    throw new Error(`El motor OCR local no reconoció el texto sintético esperado. Resultado: "${String(data.text || '').trim()}"`)
  }
  console.log(`OCR offline validado: reconoció texto sintético (" ${String(data.text).trim().replace(/\s+/g, ' ')} ").`)
} finally {
  if (worker) await worker.terminate()
}
