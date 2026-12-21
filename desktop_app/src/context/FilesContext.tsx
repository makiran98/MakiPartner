// @ts-nocheck
import React, { createContext, useContext, useState, ReactNode } from 'react'

interface FilesState {
  facturasOCR: File[]
  importador: File[]
  bancoCruce: File[]
  contableCruce: File[]
}

interface FilesContextType {
  files: FilesState
  addFiles: (category: keyof FilesState, newFiles: File[]) => void
  clearCategory: (category: keyof FilesState) => void
  clearAll: () => void
}

const FilesContext = createContext<FilesContextType | undefined>(undefined)

export function FilesProvider({ children }: { children: ReactNode }) {
  const [files, setFiles] = useState<FilesState>({
    facturasOCR: [],
    importador: [],
    bancoCruce: [],
    contableCruce: []
  })

  const addFiles = (category: keyof FilesState, newFiles: File[]) => {
    setFiles(prev => ({
      ...prev,
      [category]: [...prev[category], ...newFiles]
    }))
  }

  const clearCategory = (category: keyof FilesState) => {
    setFiles(prev => ({
      ...prev,
      [category]: []
    }))
  }

  const clearAll = () => {
    setFiles({
      facturasOCR: [],
      importador: [],
      bancoCruce: [],
      contableCruce: []
    })
  }

  return (
    <FilesContext.Provider value={{ files, addFiles, clearCategory, clearAll }}>
      {children}
    </FilesContext.Provider>
  )
}

export function useFiles() {
  const context = useContext(FilesContext)
  if (context === undefined) {
    throw new Error('useFiles must be used within a FilesProvider')
  }
  return context
}
