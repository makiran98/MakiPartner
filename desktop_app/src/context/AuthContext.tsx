/* eslint-disable react-refresh/only-export-components */
/* eslint-disable react/only-export-components */
import { createContext, useContext, useState, type ReactNode } from 'react'

export type RoleType = 'jefe' | 'empleado_inventario' | 'empleado_rrhh' | 'empleado_finanzas' | 'empleado_full'

export interface User {
  id: string
  nombre: string
  email: string
  role: RoleType
  pin?: string
  password?: string
}

interface AuthContextType {
  currentUser: User | null
  isHost: boolean
  loginAsHost: (email: string, password: string) => boolean
  loginAsClient: (codigo: string, email: string, pin: string) => boolean
  logout: () => void
  team: User[]
  addTeamMember: (u: User) => void
  removeTeamMember: (id: string) => void
  checkEmail: (email: string) => 'jefe' | 'empleado' | 'not_found'
}

// Datos de demostración
const DEMO_TEAM: User[] = [
  { id: '1', nombre: 'Jefe Despacho',       email: 'jefe@despacho.com',   role: 'jefe',                 password: 'admin' },
  { id: '2', nombre: 'María Rodríguez',     email: 'maria@despacho.com',  role: 'empleado_inventario',  pin: '1111' },
  { id: '3', nombre: 'Carlos Mendoza',      email: 'carlos@despacho.com', role: 'empleado_rrhh',        pin: '2222' },
]

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<User | null>(null)
  const [isHost, setIsHost] = useState(true)
  const [team, setTeam] = useState<User[]>(DEMO_TEAM)

  const loginAsHost = (email: string, password: string) => {
    const jefe = team.find(u => u.role === 'jefe' && u.email.toLowerCase() === email.toLowerCase() && u.password === password)
    if (jefe) {
      setCurrentUser(jefe)
      setIsHost(true)
      return true
    }
    return false
  }

  const loginAsClient = (_codigo: string, email: string, pin: string) => {
    // En el mundo real: conectar por P2P con el código, luego validar email+PIN contra la BD del Jefe
    const empleado = team.find(u => u.role !== 'jefe' && u.email.toLowerCase() === email.toLowerCase() && u.pin === pin)
    if (empleado) {
      setCurrentUser(empleado)
      setIsHost(false)
      return true
    }
    return false
  }

  const checkEmail = (email: string): 'jefe' | 'empleado' | 'not_found' => {
    const user = team.find(u => u.email.toLowerCase() === email.toLowerCase())
    if (!user) return 'not_found'
    if (user.role === 'jefe') return 'jefe'
    return 'empleado'
  }

  const logout = () => setCurrentUser(null)

  const addTeamMember = (u: User) => setTeam([...team, u])
  const removeTeamMember = (id: string) => setTeam(team.filter(u => u.id !== id))

  return (
    <AuthContext.Provider value={{ currentUser, isHost, loginAsHost, loginAsClient, logout, team, addTeamMember, removeTeamMember, checkEmail }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
