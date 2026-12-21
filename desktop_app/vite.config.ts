import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react()
  ],
  // base './' es necesario para que Electron pueda cargar los assets
  // desde el sistema de archivos local (file://) en producción
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 5000,
    rollupOptions: {
      output: {
        // CRÍTICO: inlineDynamicImports evita que Vite divida el código en chunks
        // separados. Los dynamic imports (React.lazy) fallan sobre file:// en Electron
        // porque el renderer no puede cargar archivos JS secundarios por CORS.
        // Con esto, todo queda en un solo bundle que carga sin problemas.
        inlineDynamicImports: true,
      }
    }
  }
})

