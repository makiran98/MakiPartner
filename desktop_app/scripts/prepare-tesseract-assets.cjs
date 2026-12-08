/**
 * Prepara los recursos de OCR para desarrollo y producción.
 * Todos los archivos se copian desde dependencias npm fijadas en package-lock;
 * la aplicación no necesita descargar workers, WASM ni modelos durante el uso.
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const publicDir = path.join(root, 'public', 'tesseract');
const workerSource = path.join(root, 'node_modules', 'tesseract.js', 'dist', 'worker.min.js');
const coreSource = path.join(root, 'node_modules', 'tesseract.js-core');
const languageSource = path.join(
  root,
  'node_modules',
  '@tesseract.js-data',
  'spa',
  '4.0.0_best_int',
  'spa.traineddata.gz',
);

function requireFile(filePath, label) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    throw new Error(
      `No se encontró ${label} en ${path.relative(root, filePath)}. Ejecuta npm ci para instalar las dependencias.`,
    );
  }
}

requireFile(workerSource, 'el worker de Tesseract.js');
requireFile(languageSource, 'el modelo español de Tesseract');

if (!fs.existsSync(coreSource) || !fs.statSync(coreSource).isDirectory()) {
  throw new Error('No se encontró node_modules/tesseract.js-core. Ejecuta npm ci.');
}

const coreFiles = fs.readdirSync(coreSource)
  .filter(name => /lstm\\.wasm\\.js$/i.test(name))
  .sort();

if (coreFiles.length === 0) {
  throw new Error('No se encontraron variantes WASM LSTM de Tesseract.js-core.');
}

fs.rmSync(publicDir, { recursive: true, force: true });
fs.mkdirSync(path.join(publicDir, 'core'), { recursive: true });
fs.mkdirSync(path.join(publicDir, 'lang'), { recursive: true });

fs.copyFileSync(workerSource, path.join(publicDir, 'worker.min.js'));
for (const fileName of coreFiles) {
  fs.copyFileSync(path.join(coreSource, fileName), path.join(publicDir, 'core', fileName));
}
fs.copyFileSync(languageSource, path.join(publicDir, 'lang', 'spa.traineddata.gz'));

const notices = [
  'Recursos OCR incluidos localmente en Tecont.',
  'Tesseract.js 7.0.0 — Apache-2.0.',
  'tesseract.js-core 7.0.0 — Apache-2.0.',
  '@tesseract.js-data/spa 1.0.0 — MIT; modelo Spanish 4.0.0_best_int.',
  'El motor, sus núcleos WebAssembly y el modelo español se cargan desde archivos locales.',
].join('\\n') + '\\n';
fs.writeFileSync(path.join(publicDir, 'THIRD_PARTY_NOTICES.txt'), notices, 'utf8');

console.log(
  `Recursos OCR locales preparados: worker, ${coreFiles.length} núcleo(s) WASM y modelo español.`,
);
