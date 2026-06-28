import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  // base './' es necesario para que Electron pueda cargar los assets
  // desde el sistema de archivos local (file://) en producción
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  }
})
