import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    port: 5177,
    host: true // Permite probar en el teléfono ingresando a http://IP_LOCAL:5177
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true
  }
})
