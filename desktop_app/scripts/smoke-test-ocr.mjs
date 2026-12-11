import path from 'node:path'
import { fileURLToPath } from 'node:url'

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const Tesseract = await import('tesseract.js')
let worker

try {
  worker = await Tesseract.createWorker('spa+eng', 1, {
    langPath: path.join(appRoot, 'public', 'tesseract', 'lang'),
    corePath: path.join(appRoot, 'public', 'tesseract', 'core'),
    gzip: true,
    cacheMethod: 'none'
  })
  console.log('OCR local inicializado correctamente con motor WASM y modelos spa+eng.')
} finally {
  if (worker) await worker.terminate()
}
