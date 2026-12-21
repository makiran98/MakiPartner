import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const appRoot = path.resolve(here, '..')
const modules = path.join(appRoot, 'node_modules')
const publicRoot = path.join(appRoot, 'public', 'tesseract')
const coreSource = path.join(modules, 'tesseract.js-core')
const workerSource = path.join(modules, 'tesseract.js', 'dist', 'worker.min.js')
const languagePackages = {
  eng: path.join(modules, '@tesseract.js-data', 'eng', '4.0.0_best_int', 'eng.traineddata.gz'),
  spa: path.join(modules, '@tesseract.js-data', 'spa', '4.0.0_best_int', 'spa.traineddata.gz')
}

const verifyDist = process.argv.includes('--verify-dist')
if (verifyDist) {
  const distRoot = path.join(appRoot, 'dist', 'tesseract')
  const required = [
    path.join(distRoot, 'worker.min.js'),
    path.join(distRoot, 'core', 'tesseract-core.wasm.js'),
    path.join(distRoot, 'core', 'tesseract-core-simd.wasm.js'),
    path.join(distRoot, 'core', 'tesseract-core-lstm.wasm.js'),
    path.join(distRoot, 'core', 'tesseract-core-simd-lstm.wasm.js'),
    path.join(distRoot, 'lang', 'eng.traineddata.gz'),
    path.join(distRoot, 'lang', 'spa.traineddata.gz')
  ]
  for (const filePath of required) requireFile(filePath, 'recurso OCR compilado')
  const wasmFiles = fs.readdirSync(path.join(distRoot, 'core')).filter(name => name.endsWith('.wasm'))
  if (wasmFiles.length < 4) throw new Error('El build no contiene todos los binarios WASM de OCR.')
  console.log('Verificación OCR offline del directorio dist completada.')
  process.exit(0)
}

function requireFile(filePath, label) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    throw new Error(`Falta el recurso OCR requerido (${label}): ${filePath}`)
  }
}

requireFile(workerSource, 'worker Tesseract.js')
for (const [language, filePath] of Object.entries(languagePackages)) {
  requireFile(filePath, `modelo ${language}`)
}

if (!fs.existsSync(coreSource) || !fs.statSync(coreSource).isDirectory()) {
  throw new Error('No se encontró tesseract.js-core instalado. Ejecuta npm ci antes de compilar.')
}

const coreFiles = fs.readdirSync(coreSource)
  .filter(name => name.startsWith('tesseract-core') && /\.wasm(?:\.js)?$/.test(name))

const requiredCoreBuilds = [
  'tesseract-core.wasm.js',
  'tesseract-core-simd.wasm.js',
  'tesseract-core-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm.js'
]
for (const name of requiredCoreBuilds) {
  if (!coreFiles.includes(name)) {
    throw new Error(`La versión instalada de tesseract.js-core no contiene el build requerido: ${name}`)
  }
}
if (!coreFiles.some(name => name.endsWith('.wasm'))) {
  throw new Error('No se encontraron binarios WASM de Tesseract.js-core.')
}

fs.rmSync(publicRoot, { recursive: true, force: true })
const coreDestination = path.join(publicRoot, 'core')
const languageDestination = path.join(publicRoot, 'lang')
fs.mkdirSync(coreDestination, { recursive: true })
fs.mkdirSync(languageDestination, { recursive: true })

fs.copyFileSync(workerSource, path.join(publicRoot, 'worker.min.js'))
for (const name of coreFiles) {
  fs.copyFileSync(path.join(coreSource, name), path.join(coreDestination, name))
}
for (const [language, filePath] of Object.entries(languagePackages)) {
  fs.copyFileSync(filePath, path.join(languageDestination, `${language}.traineddata.gz`))
}

console.log(`Recursos OCR locales preparados: worker, ${coreFiles.length} archivos core y modelos ${Object.keys(languagePackages).join(', ')}.`)
