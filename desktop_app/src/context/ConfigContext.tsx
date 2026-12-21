import { createContext, useContext, useState, useEffect, type ReactNode } from 'react'

interface AppConfig {
  // General
  pais: 'ecuador' | 'peru' | 'colombia' | 'usa' | 'mexico'
  idioma: string
  productKey: string
  formatoFecha: string
  tema: string
  arranqueAuto: boolean
  inactividadMinutos: string
  // Seguridad
  modoDiscreto: boolean
  dosPasos: boolean
  // Notificaciones
  alertaSonido: boolean
  pushDesktop: boolean
  alertaImpuestosDias: string
  alertaConciliacion: boolean
  // P2P
  autoAceptarP2P: boolean
  limiteP2P: string
  comprimirPDF: boolean
  directorioBackup: string
}

const defaultConfig: AppConfig = {
  pais: 'ecuador',
  idioma: 'es',
  productKey: '',
  formatoFecha: 'DD/MM/AAAA',
  tema: 'dark',
  arranqueAuto: true,
  inactividadMinutos: '15',
  modoDiscreto: false,
  dosPasos: false,
  alertaSonido: true,
  pushDesktop: true,
  alertaImpuestosDias: '5',
  alertaConciliacion: true,
  autoAceptarP2P: false,
  limiteP2P: '100',
  comprimirPDF: true,
  directorioBackup: 'D:\\MakiPartner\\Backups'
}

interface ConfigContextValue {
  config: AppConfig
  updateConfig: (newConfig: Partial<AppConfig>) => void
}

const ConfigContext = createContext<ConfigContextValue | undefined>(undefined)

export function ConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<AppConfig>(() => {
    try {
      const saved = localStorage.getItem('makipartner_config')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (parsed.arranqueAuto === undefined) {
          parsed.arranqueAuto = true
        }
        return { ...defaultConfig, ...parsed }
      }
    } catch (e) {
      console.error('Error loading config from localStorage', e)
    }
    return defaultConfig
  })

  // Guardar en localStorage cuando cambie
  useEffect(() => {
    localStorage.setItem('makipartner_config', JSON.stringify(config))
    
    // Si estamos en desktop, enviamos la configuración de auto-arranque al proceso principal
    const electron = (window as any).makiElectron
    if (electron && electron.setLoginItem) {
      electron.setLoginItem(config.arranqueAuto).catch(console.error)
    }
  }, [config])

  const updateConfig = (newConfig: Partial<AppConfig>) => {
    setConfig(prev => ({ ...prev, ...newConfig }))
  }

  return (
    <ConfigContext.Provider value={{ config, updateConfig }}>
      {children}
    </ConfigContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useConfig() {
  const context = useContext(ConfigContext)
  if (!context) throw new Error('useConfig must be used within a ConfigProvider')
  return context
}
