import { translations } from '../i18n/translations'
import { useConfig } from './ConfigContext'

/**
 * useT — devuelve el objeto de traducciones correcto segun el pais.
 * USA -> ingles. Todos los demas -> espanol.
 */
export function useT() {
  const { config } = useConfig()
  const lang = config.idioma === 'en' ? 'en' : 'es'
  return translations[lang]
}
