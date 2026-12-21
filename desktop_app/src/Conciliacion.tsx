// @ts-nocheck
import { useState } from 'react'
import {
  Upload, FileText, Scale, BarChart3, Receipt, Globe, Calculator, ArrowLeftRight, BookOpen
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { useT } from './context/i18nContext'

// Sub-módulos
import ConciliacionBancaria from './ConciliacionBancaria'
import ImportadorGeneral from './ImportadorGeneral'
import OCRFacturas from './OCRFacturas'
import EstadosFinancieros from './EstadosFinancieros'
import ExportacionFiscal from './ExportacionFiscal'
import LibroMayor from './LibroMayor'

type TabId = 'cruce' | 'importador' | 'ocr' | 'estados' | 'fiscal' | 'mayor'

export default function ConciliacionHub() {
  const t = useT()
  const [activeTab, setActiveTab] = useState<TabId>('cruce')

  const tabs: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: 'cruce', label: (t as any).hub?.cruceMaestro || 'Cruce Maestro', icon: <ArrowLeftRight size={15} /> },
    { id: 'importador', label: (t as any).hub?.importadorDatos || 'Importador Datos', icon: <Upload size={15} /> },
    { id: 'ocr', label: (t as any).hub?.ocrFacturas || 'OCR Facturas', icon: <FileText size={15} /> },
    { id: 'estados', label: (t as any).hub?.estFinancieros || 'Est. Financieros', icon: <Scale size={15} /> },
    { id: 'fiscal', label: (t as any).hub?.exportacionFiscal || 'Exportación Fiscal', icon: <Receipt size={15} /> },
    { id: 'mayor', label: 'Libro Mayor', icon: <BookOpen size={15} /> },
  ]

  const renderContent = () => {
    switch (activeTab) {
      case 'cruce': return <ConciliacionBancaria />
      case 'importador': return <ImportadorGeneral />
      case 'ocr': return <OCRFacturas />
      case 'estados': return <EstadosFinancieros />
      case 'fiscal': return <ExportacionFiscal />
      case 'mayor': return <LibroMayor />
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Navbar Interno del Hub */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 20, borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 16 }}>
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            style={{
              display: 'flex', alignItems: 'center', gap: 8,
              padding: '10px 18px', borderRadius: 10, border: 'none',
              background: activeTab === tab.id ? 'rgba(0,170,255,0.15)' : 'transparent',
              color: activeTab === tab.id ? '#00aaff' : '#9ca3af',
              fontWeight: activeTab === tab.id ? 700 : 500,
              fontSize: 13, cursor: 'pointer', transition: 'all 0.2s'
            }}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* Contenedor del módulo activo */}
      <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.15 }}
            style={{ height: '100%' }}
          >
            {renderContent()}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}
