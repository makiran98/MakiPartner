import { useConfig } from './context/ConfigContext'
import EcuadorCalculators from './countries/calculators/EcuadorCalculators'
import PeruCalculators from './countries/calculators/PeruCalculators'
import ColombiaCalculators from './countries/calculators/ColombiaCalculators'
import USACalculators from './countries/calculators/USACalculators'

export default function CalculadoraTributariaRouter() {
  const { config } = useConfig()

  if (config.pais === 'peru') {
    return <PeruCalculators />
  }
  
  if (config.pais === 'colombia') {
    return <ColombiaCalculators />
  }
  
  if (config.pais === 'usa') {
    return <USACalculators />
  }

  // Por defecto (ec)
  return <EcuadorCalculators />
}
