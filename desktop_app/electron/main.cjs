/**
 * MakiPartner — Electron Main Process
 * Gestiona la ventana principal, la bandeja del sistema y el servidor P2P embebido.
 */

const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain } = require('electron')
const path = require('path')
const { spawn } = require('child_process')

// ─── Auto-Update ───────────────────────────────────────────────────────
const { autoUpdater } = require('electron-updater')

const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged

let mainWindow = null
let tray = null
let signalingProcess = null

// ─── Configuración del Auto-Updater ─────────────────────────────────────────
// La URL apunta a tu repositorio de GitHub Releases.
// Reemplaza 'tu-usuario/makipartner' con tu repo real cuando lo crees.
autoUpdater.setFeedURL({
  provider: 'github',
  owner: 'tu-usuario',       // ← Cambia esto a tu usuario de GitHub
  repo: 'makipartner',       // ← Cambia esto al nombre de tu repo
  private: false
})

// Deshabilitar auto-update en desarrollo para no interferir
autoUpdater.autoDownload = true          // Descarga silenciosa en background
autoUpdater.autoInstallOnAppQuit = false // NO instalar al cerrar: mejor pedir confirmación
autoUpdater.logger = null                // Silenciar logs en consola

function setupAutoUpdater() {
  if (isDev) return // No buscar actualizaciones en modo desarrollo

  // Revisar actualizaciones al iniciar (con 10s de delay para no interferir con el inicio)
  setTimeout(() => { autoUpdater.checkForUpdates() }, 10000)

  // Revisar cada 2 horas durante la sesión
  setInterval(() => { autoUpdater.checkForUpdates() }, 2 * 60 * 60 * 1000)

  // ─── Eventos del updater ───

  // Descarga comenzada silenciosamente
  autoUpdater.on('download-progress', (progressObj) => {
    const percent = Math.round(progressObj.percent)
    mainWindow?.webContents.send('update-download-progress', percent)
  })

  // Descarga completada: notificar al renderer con detalles de la versión
  autoUpdater.on('update-downloaded', (info) => {
    mainWindow?.webContents.send('update-ready', {
      version: info.version,
      releaseNotes: info.releaseNotes || 'Mejoras de rendimiento y correcciones.'
    })
  })

  // Cuando el renderer pide instalar
  ipcMain.on('install-update', () => {
    autoUpdater.quitAndInstall(false, true) // Instalar y reiniciar automáticamente
  })

  // Error al actualizar (no fatal, solo logear)
  autoUpdater.on('error', (err) => {
    console.error('[AutoUpdater] Error:', err?.message)
  })
}

// ─── Lanzar el servidor de señalización P2P como proceso hijo ────────────────
function startSignalingServer() {
  const serverPath = app.isPackaged
    ? path.join(process.resourcesPath, 'signaling-server.cjs')
    : path.join(__dirname, '..', 'signaling-server.cjs')

  signalingProcess = spawn('node', [serverPath], {
    stdio: ['ignore', 'pipe', 'pipe']
  })

  signalingProcess.stdout.on('data', data => {
    console.log(`[P2P Server] ${data.toString().trim()}`)
  })

  signalingProcess.stderr.on('data', data => {
    console.error(`[P2P Server Error] ${data.toString().trim()}`)
  })

  signalingProcess.on('exit', code => {
    console.log(`[P2P Server] Terminó con código ${code}`)
    signalingProcess = null
  })

  console.log('[Electron] Servidor de señalización P2P iniciado.')
}

// ─── Crear la ventana principal ───────────────────────────────────────────────
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#0f111a',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#0a0c10',
      symbolColor: '#00e5ff',
      height: 32
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
    show: false, // Mostrar solo cuando esté lista
    icon: path.join(__dirname, '..', 'public', 'icon.png'),
  })

  // Cargar la app: en dev desde Vite, en producción desde el build
  const startUrl = isDev
    ? 'http://localhost:5173'
    : `file://${path.join(__dirname, '..', 'dist', 'index.html')}`

  mainWindow.loadURL(startUrl)

  mainWindow.once('ready-to-show', () => {
    mainWindow.show()
    if (isDev) mainWindow.webContents.openDevTools()
  })

  mainWindow.on('minimize', (event) => {
    event.preventDefault()
    mainWindow.hide()
    tray?.displayBalloon?.({
      iconType: 'info',
      title: 'MakiPartner',
      content: 'La app sigue activa en la bandeja del sistema.',
    })
  })

  mainWindow.on('close', (event) => {
    if (!app.isQuiting) {
      event.preventDefault()
      mainWindow.hide()
    }
  })
}

// ─── Bandeja del sistema (System Tray) ───────────────────────────────────────
function createTray() {
  const iconPath = path.join(__dirname, '..', 'public', 'icon.png')
  const icon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })
  tray = new Tray(icon)

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Abrir MakiPartner',
      click: () => { mainWindow?.show(); mainWindow?.focus() }
    },
    { type: 'separator' },
    {
      label: 'Red P2P: Activa',
      enabled: false,
    },
    { type: 'separator' },
    {
      label: 'Cerrar',
      click: () => {
        app.isQuiting = true
        app.quit()
      }
    },
  ])

  tray.setToolTip('MakiPartner — Contabilidad P2P')
  tray.setContextMenu(contextMenu)

  tray.on('double-click', () => {
    mainWindow?.show()
    mainWindow?.focus()
  })
}

// ─── Ciclo de vida de la app ──────────────────────────────────────────────────
app.whenReady().then(() => {
  ipcMain.handle('set-login-item', (event, startOnLogin) => {
    app.setLoginItemSettings({
      openAtLogin: startOnLogin,
      path: app.getPath('exe')
    })
  })

  startSignalingServer()
  createWindow()
  createTray()
  setupAutoUpdater()
})

app.on('window-all-closed', () => {
  // En Mac, la app no cierra al cerrar todas las ventanas (estándar de macOS)
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('activate', () => {
  // En Mac, recrear la ventana si se hace clic en el dock y no hay ventanas
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow()
  }
})

app.on('before-quit', () => {
  app.isQuiting = true
  // Detener el servidor de señalización
  if (signalingProcess) {
    signalingProcess.kill()
    signalingProcess = null
  }
})
