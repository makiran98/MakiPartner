import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react'
import * as SecureStore from 'expo-secure-store'
import { clearFirebaseCredentials, getFirebaseIdToken } from '../services/firebaseAuth'

export type RoleType = 'jefe' | 'empleado_full'

export interface MobileUser {
  id: string
  nombre: string
  email: string
  role: RoleType
  codigoDespacho?: string
  cargo?: string
}

interface AuthContextType {
  currentUser: MobileUser | null
  isLoading: boolean
  isJefe: boolean
  login: (user: MobileUser) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

const STORAGE_KEY = 'maki_mobile_user'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<MobileUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    // Restaurar sesión guardada
    SecureStore.getItemAsync(STORAGE_KEY).then(async stored => {
      if (stored) {
        try {
          const user = JSON.parse(stored) as MobileUser
          await getFirebaseIdToken()
          setCurrentUser(user)
        } catch {
          await SecureStore.deleteItemAsync(STORAGE_KEY)
          await clearFirebaseCredentials()
        }
      }
      setIsLoading(false)
    }).catch(() => setIsLoading(false))
  }, [])

  const login = async (user: MobileUser) => {
    const { pin: _pin, ...safeUser } = user as MobileUser & { pin?: string }
    setCurrentUser(safeUser)
    await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(safeUser))
  }

  const logout = async () => {
    setCurrentUser(null)
    await SecureStore.deleteItemAsync(STORAGE_KEY)
    await clearFirebaseCredentials()
  }

  return (
    <AuthContext.Provider value={{
      currentUser,
      isLoading,
      isJefe: currentUser?.role === 'jefe',
      login,
      logout,
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
