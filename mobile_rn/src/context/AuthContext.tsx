import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react'
import * as SecureStore from 'expo-secure-store'

export type RoleType = 'jefe' | 'empleado_full'

export interface MobileUser {
  id: string
  nombre: string
  email: string
  role: RoleType
  codigoDespacho?: string
  cargo?: string
  idToken?: string
  refreshToken?: string
  tokenExpiresAt?: number
}

interface AuthContextType {
  currentUser: MobileUser | null
  isLoading: boolean
  isJefe: boolean
  login: (user: MobileUser) => Promise<void>
  logout: () => Promise<void>
  getIdToken: () => Promise<string | null>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)
const STORAGE_KEY = 'maki_mobile_user'
const FIREBASE_API_KEY = 'AIzaSyCp0iOyLMQcFHJFeFIwF9oTGDf9E0m7jeo'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<MobileUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    SecureStore.getItemAsync(STORAGE_KEY).then(stored => {
      if (stored) {
        try { setCurrentUser(JSON.parse(stored)) } catch { void SecureStore.deleteItemAsync(STORAGE_KEY) }
      }
      setIsLoading(false)
    }).catch(() => setIsLoading(false))
  }, [])

  const persistUser = async (user: MobileUser | null) => {
    setCurrentUser(user)
    if (user) await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(user))
    else await SecureStore.deleteItemAsync(STORAGE_KEY)
  }

  const login = async (user: MobileUser) => persistUser(user)

  const getIdToken = async (): Promise<string | null> => {
    const user = currentUser
    if (!user?.idToken) return null
    if (user.tokenExpiresAt && user.tokenExpiresAt > Date.now() + 60_000) return user.idToken
    if (!user.refreshToken) return null

    const response = await fetch(`https://securetoken.googleapis.com/v1/token?key=${FIREBASE_API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(user.refreshToken)}`,
    })
    const data = await response.json()
    if (!response.ok || !data.id_token || !data.refresh_token) {
      await persistUser(null)
      return null
    }
    const refreshed: MobileUser = {
      ...user,
      idToken: data.id_token,
      refreshToken: data.refresh_token,
      tokenExpiresAt: Date.now() + Number(data.expires_in || 3600) * 1000,
    }
    await persistUser(refreshed)
    return refreshed.idToken || null
  }

  const logout = async () => persistUser(null)

  return (
    <AuthContext.Provider value={{
      currentUser,
      isLoading,
      isJefe: currentUser?.role === 'jefe',
      login,
      logout,
      getIdToken,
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
