/**
 * MakiPartner — Electron Preload Script
 * Puente seguro entre el proceso principal de Electron y la app React.
 * Expone solo las APIs necesarias, sin abrir el proceso completo de Node.
 */

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('makiElectron', {
  // Versión de la app
  getVersion: () => ipcRenderer.invoke('get-version'),
  
  // Plataforma (win32, darwin, linux)
  platform: process.platform,
  
  // Indicar si estamos en Electron (para mostrar/ocultar features específicas)
  isElectron: true,

  // Sistema
  setLoginItem: (enabled) => ipcRenderer.invoke('set-login-item', enabled),

  // ─── Auto-Update ────────────────────────────────────────────────────────────
  // Escuchar cuando la actualización esté lista para instalar
  onUpdateReady: (callback) => ipcRenderer.on('update-ready', (_event, info) => callback(info)),
  // Escuchar progreso de descarga (0-100%)
  onUpdateProgress: (callback) => ipcRenderer.on('update-download-progress', (_event, percent) => callback(percent)),
  // Pedir al proceso principal que instale y reinicie
  installUpdate: () => ipcRenderer.send('install-update'),
  // Limpiar listeners al desmontar
  removeUpdateListeners: () => {
    ipcRenderer.removeAllListeners('update-ready')
    ipcRenderer.removeAllListeners('update-download-progress')
  }
})
