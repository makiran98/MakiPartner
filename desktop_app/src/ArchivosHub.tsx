import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { HardDrive, Archive, Sparkles } from 'lucide-react'
import FileManager from './FileManager'
import Archivero from './Archivero'

export type ArchivosSubTab = 'explorador' | 'archivero'

export default function ArchivosHub() {
  const [subTab, setSubTab] = useState<ArchivosSubTab>('explorador')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, gap: 14 }}>
      {/* Barra de Navegación Superior Unificada tipo Segmented Control */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        background: 'rgba(15,17,26,0.85)',
        border: '1px solid rgba(0,229,255,0.12)',
        borderRadius: 12,
        padding: '6px 10px',
        backdropFilter: 'blur(8px)',
        flexShrink: 0
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(255,255,255,0.03)', padding: 4, borderRadius: 9 }}>
          <button
            onClick={() => setSubTab('explorador')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 18px',
              borderRadius: 8,
              border: subTab === 'explorador' ? '1px solid rgba(0,229,255,0.3)' : '1px solid transparent',
              background: subTab === 'explorador'
                ? 'linear-gradient(90deg, rgba(0,229,255,0.18), rgba(0,170,255,0.12))'
                : 'transparent',
              color: subTab === 'explorador' ? '#00e5ff' : '#9ca3af',
              fontSize: 13,
              fontWeight: subTab === 'explorador' ? 700 : 500,
              cursor: 'pointer',
              transition: 'all 0.18s ease',
              boxShadow: subTab === 'explorador' ? '0 0 12px rgba(0,229,255,0.15)' : 'none'
            }}
          >
            <HardDrive size={15} style={{ color: subTab === 'explorador' ? '#00e5ff' : '#6b7280' }} />
            <span>Explorador de Archivos</span>
          </button>

          <button
            onClick={() => setSubTab('archivero')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 18px',
              borderRadius: 8,
              border: subTab === 'archivero' ? '1px solid rgba(138,43,226,0.4)' : '1px solid transparent',
              background: subTab === 'archivero'
                ? 'linear-gradient(90deg, rgba(138,43,226,0.22), rgba(168,85,247,0.14))'
                : 'transparent',
              color: subTab === 'archivero' ? '#c084fc' : '#9ca3af',
              fontSize: 13,
              fontWeight: subTab === 'archivero' ? 700 : 500,
              cursor: 'pointer',
              transition: 'all 0.18s ease',
              boxShadow: subTab === 'archivero' ? '0 0 12px rgba(138,43,226,0.18)' : 'none'
            }}
          >
            <Archive size={15} style={{ color: subTab === 'archivero' ? '#c084fc' : '#6b7280' }} />
            <span>Archivero Inteligente & Reglas</span>
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#6b7280', fontSize: 11, paddingRight: 8 }}>
          <Sparkles size={12} style={{ color: subTab === 'archivero' ? '#c084fc' : '#00e5ff' }} />
          <span>{subTab === 'explorador' ? 'Almacenamiento P2P & OCR de Documentos' : 'Auto-clasificación y Reglas Contables'}</span>
        </div>
      </div>

      {/* Contenido Dinámico de la Pestaña */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <AnimatePresence mode="wait">
          {subTab === 'explorador' ? (
            <motion.div
              key="explorador"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
              style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}
            >
              <FileManager />
            </motion.div>
          ) : (
            <motion.div
              key="archivero"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
              style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflowY: 'auto' }}
            >
              <Archivero />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
