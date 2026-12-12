/* eslint-disable react-refresh/only-export-components */
/* eslint-disable react/only-export-components */
import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react'
import { db } from '../db/database'
import {
  auth,
  firestore,
  loginWithGoogle as fbLoginWithGoogle,
  loginWithEmail as fbLoginWithEmail,
  registerWithEmail as fbRegisterWithEmail,
  sendPasswordReset as fbSendPasswordReset,
  logoutFirebase as fbLogoutFirebase,
  type FirebaseUser
} from '../firebase/config'
import { onAuthStateChanged } from 'firebase/auth'
import { isFirebaseSelfRegistrationAllowed } from '../services/firebaseRegistrationPolicy'
import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore'
import { enviarCorreoBienvenida } from '../services/googleCalendar'

export type RoleType = 'jefe' | 'empleado_full'

export interface User {
  id: string
  nombre: string
  email: string
  role: RoleType
  pin?: string
  password?: string
  codigoDespacho?: string
  cargo?: string
  avatar?: string
}

interface AuthContextType {
  currentUser: User | null
  isHost: boolean
  isLoading: boolean
  firebaseUser: FirebaseUser | null
  loginWithGoogle: (customCodigoDespacho?: string) => Promise<boolean>
  loginWithEmail: (email: string, pass: string) => Promise<boolean>
  registerWithEmail: (nombre: string, email: string, pass: string, role?: RoleType, codigoDespacho?: string) => Promise<boolean>
  sendPasswordReset: (email: string) => Promise<void>
  loginAsHost: (email: string, password: string) => Promise<boolean>
  loginAsClient: (email: string, pin: string) => Promise<boolean>
  loginFromP2P: (user: User, hostId?: string, email?: string, pin?: string) => void
  logout: () => void
  team: User[]
  addTeamMember: (u: Omit<User, 'id'>) => Promise<User>
  removeTeamMember: (id: string) => Promise<void>
  updateUser: (id: string, data: Partial<User>) => Promise<void>
  checkEmail: (email: string) => Promise<'jefe' | 'empleado' | 'not_found' | 'locked'>
  reloadTeam: () => Promise<void>
  registerHost: (nombre: string, email: string, password: string, codigoDespacho: string) => Promise<boolean>
  updateCodigoDespacho: (newCode: string) => Promise<void>
  getSavedP2PCredentials: () => { hostId: string; email: string; pin: string } | null
}

// Detectar si estamos en Electron con la DB disponible
const isElectron = typeof window !== 'undefined' && !!(window as any).makiElectron?.db
const electronDB = isElectron ? (window as any).makiElectron.db : null

// ─── Fallback demo (cuando corre en navegador sin Electron) ──────────────────
const DEMO_JEFE: User = {
  id: 'u_jefe', nombre: 'Jefe Despacho', email: 'jefe@despacho.com',
  role: 'jefe', cargo: 'Director Contable'
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<User | null>(null)
  const [isHost, setIsHost] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [team, setTeam] = useState<User[]>([])
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null)

  // Los secretos locales se verifican exclusivamente en el proceso principal de Electron.
  // ── Cargar equipo desde Electron SQLite o Dexie ───────────────────────────
  const reloadTeam = async () => {
    if (electronDB) {
      try {
        await db.miembrosEquipo.toCollection().modify((member: any) => {
          delete member.password
          delete member.pin
        })
        const users = await electronDB.getUsers() as User[]
        const codigo = await electronDB.getConfig('codigo_despacho') || ''
        const withCode = users.map(u => ({
          ...u,
          codigoDespacho: u.codigoDespacho || codigo
        }))
        setTeam(withCode)
      } catch (e) {
        console.error('[Auth] Error cargando usuarios:', e)
        const dexieTeam = await db.miembrosEquipo.toArray() as unknown as User[]
        setTeam(dexieTeam.length > 0 ? dexieTeam : [DEMO_JEFE])
      }
    } else {
      await db.miembrosEquipo.toCollection().modify((member: any) => {
        delete member.password
        delete member.pin
      })
      const dexieTeam = await db.miembrosEquipo.toArray() as any[]
      const mapped: User[] = dexieTeam.map(({ password: _password, pin: _pin, ...u }) => ({
        ...u,
        codigoDespacho: u.codigoDespacho || ''
      }))
      setTeam(mapped)
    }
  }

  // ── Sincronizar usuario de Firebase con Firestore y estado local ───────────
  const syncFirebaseUser = async (fbUser: FirebaseUser, customCodigo?: string): Promise<boolean> => {
    try {
      const userDocRef = doc(firestore, 'usuarios', fbUser.uid)
      const userDocSnap = await getDoc(userDocRef)

      let profileData: any = null

      if (userDocSnap.exists()) {
        profileData = userDocSnap.data()
        if (customCodigo && customCodigo.trim() && customCodigo.trim().toUpperCase() !== profileData.codigoDespacho) {
          const clean = customCodigo.trim().toUpperCase()
          profileData.codigoDespacho = clean
          await updateDoc(userDocRef, { codigoDespacho: clean })
        }
      } else {
        // Nuevo usuario en Firebase (por ejemplo, primer login con Google)
        const finalCode = customCodigo?.trim().toUpperCase() || ('MAKI-' + fbUser.uid.substring(0, 5).toUpperCase())
        profileData = {
          uid: fbUser.uid,
          nombre: fbUser.displayName || fbUser.email?.split('@')[0] || 'Usuario',
          email: fbUser.email || '',
          // El autorregistro no puede conceder privilegios administrativos.
          // Un jefe debe recibir su rol mediante un proceso de alta confiable.
          role: 'empleado_full',
          codigoDespacho: finalCode,
          avatar: fbUser.photoURL || '',
          cargo: 'Director de Despacho',
          createdAt: serverTimestamp()
        }
        await setDoc(userDocRef, profileData)
        if (profileData.email) {
          enviarCorreoBienvenida(profileData.email, profileData.nombre, finalCode)
        }
      }

      if (typeof profileData.role !== 'string' || !profileData.role.trim()) {
        throw new Error('El perfil de Firebase no contiene un rol verificable.')
      }

      const mappedUser: User = {
        id: fbUser.uid,
        nombre: profileData.nombre || fbUser.displayName || 'Usuario',
        email: fbUser.email || '',
        role: profileData.role as RoleType,
        codigoDespacho: profileData.codigoDespacho || '',
        avatar: profileData.avatar || fbUser.photoURL || '',
        cargo: profileData.cargo || (profileData.role === 'jefe' ? 'Director de Despacho' : 'Asistente Contable')
      }

      setCurrentUser(mappedUser)
      setIsHost(mappedUser.role === 'jefe')

      // Inicializar servidores locales si es Jefe
      if (mappedUser.role === 'jefe') {
        const chatApi = (window as any).makiElectron?.chat
        const p2pApi = (window as any).makiElectron?.p2p
        if (chatApi) {
          chatApi.startServer(mappedUser.id, mappedUser.nombre)
            .then(() => console.log('[Auth] Servidor de chat auto-iniciado para Firebase User'))
            .catch((e: Error) => console.error('[Auth] Error auto-iniciando chat:', e))
        }
        if (p2pApi && mappedUser.codigoDespacho) {
          p2pApi.startServer(mappedUser.codigoDespacho)
            .then(() => console.log('[Auth] Servidor P2P y Puente MQTT iniciados para:', mappedUser.codigoDespacho))
            .catch((e: Error) => console.error('[Auth] Error auto-iniciando P2P:', e))
        }
      }

      // Guardar sesión y correo para persistencia completa en reinicios / arranque
      if (mappedUser.email) {
        localStorage.setItem('maki_remembered_email', mappedUser.email)
      }
      localStorage.removeItem('maki_saved_user')
      localStorage.setItem('maki_session_user_id', mappedUser.id)

      if (electronDB) {
        await electronDB.setConfig('session_user_id', mappedUser.id)
        await electronDB.setConfig('codigo_despacho', mappedUser.codigoDespacho || '')
      }
      return true
    } catch (err) {
      console.error('[Auth] Error sincronizando usuario de Firebase:', err)
      // Fallar cerrado: Firebase Auth por sí solo no acredita rol ni pertenencia.
      // Si Firestore no entrega un perfil verificable, no crear un usuario jefe ficticio.
      setCurrentUser(null)
      setIsHost(false)
      localStorage.removeItem('maki_session_user_id')
      localStorage.removeItem('maki_saved_user')
      if (electronDB) {
        try { await electronDB.setConfig('session_user_id', '') } catch {}
      }
      return false
    }
  }

  // ── Suscribirse a cambios de Firebase Auth ──────────────────────────────────
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser)
      if (fbUser) {
        await syncFirebaseUser(fbUser)
        setIsLoading(false)
      } else {
        // Si no hay sesión en Firebase, intentar restaurar sesión local existente
        await restoreLocalSession()
      }
    })

    return () => unsubscribe()
  }, [])

  // ── Restaurar sesión local (Electron SQLite o Dexie) ───────────────────────
  const restoreLocalSession = async () => {
    // Las sesiones locales/P2P no se restauran solo por un ID guardado en el renderer.
    // Se exige autenticación nuevamente al iniciar la aplicación.
    localStorage.removeItem('maki_session_user_id')
    localStorage.removeItem('maki_saved_user')
    localStorage.removeItem('maki_p2p_session')
    localStorage.removeItem('maki_p2p_credentials')
    if (electronDB) {
      try { await electronDB.setConfig('session_user_id', '') } catch {}
    }
    await reloadTeam()
    setCurrentUser(null)
    setIsHost(false)
    setIsLoading(false)
  }

  // ── Login Local como Jefe ──────────────────────────────────────────────────
  const loginAsHost = async (email: string, password: string): Promise<boolean> => {
    if (electronDB) {
      try {
        const result = await electronDB.authenticateLocal({ email, secret: password, mode: 'host' })
        if (!result?.ok || !result.user) return false
        const user = result.user as User
        let codigo = await electronDB.getConfig('codigo_despacho')
        if (!codigo) {
          codigo = 'MAKI-' + Math.random().toString(36).substr(2, 4).toUpperCase()
          await electronDB.setConfig('codigo_despacho', codigo)
        }
        const safeUser = { ...user, codigoDespacho: codigo }
        setCurrentUser(safeUser)
        setIsHost(true)
        if (safeUser.email) localStorage.setItem('maki_remembered_email', safeUser.email)
        localStorage.removeItem('maki_saved_user')
        localStorage.setItem('maki_session_user_id', safeUser.id)
        await electronDB.setConfig('session_user_id', safeUser.id)
        const chatApi = (window as any).makiElectron?.chat
        const p2pApi = (window as any).makiElectron?.p2p
        if (chatApi) chatApi.startServer(safeUser.id, safeUser.nombre).catch(() => {})
        if (p2pApi) p2pApi.startServer(codigo).catch(() => {})
        electronDB.logAudit(safeUser.id, safeUser.nombre, 'login', 'Sistema', 'Inicio de sesión local exitoso')
        await reloadTeam()
        return true
      } catch (error) {
        console.error('[Auth] Error en loginAsHost:', error)
        return false
      }
    }

    // Sin Electron no se autentican credenciales locales en el renderer.
    return false
  }

  // ── Login Local como Empleado ──────────────────────────────────────────────
  const loginAsClient = async (email: string, pin: string): Promise<boolean> => {
    const cleanEmail = email.trim().toLowerCase()
    if (electronDB) {
      try {
        const result = await electronDB.authenticateLocal({ email: cleanEmail, secret: pin, mode: 'employee' })
        if (!result?.ok || !result.user) return false
        const user = result.user as User
        const codigo = user.codigoDespacho || await electronDB.getConfig('codigo_despacho') || ''
        const safeUser = { ...user, codigoDespacho: codigo }
        setCurrentUser(safeUser)
        setIsHost(false)
        if (safeUser.email) localStorage.setItem('maki_remembered_email', safeUser.email)
        localStorage.removeItem('maki_saved_user')
        localStorage.setItem('maki_session_user_id', safeUser.id)
        await electronDB.setConfig('session_user_id', safeUser.id)
        electronDB.logAudit(safeUser.id, safeUser.nombre, 'login', 'Sistema', 'Empleado inició sesión')
        await reloadTeam()
        return true
      } catch (error) {
        console.error('[Auth] Error en loginAsClient:', error)
        return false
      }
    }

    // Sin Electron no se autentican PIN locales en el renderer.
    return false
  }

  // ── Autenticación Firebase (se mantiene separada del login local Electron) ──
  const loginWithGoogle = async (customCodigoDespacho?: string): Promise<boolean> => {
    try {
      const fbUser = await fbLoginWithGoogle()
      return await syncFirebaseUser(fbUser, customCodigoDespacho)
    } catch (error) {
      console.error('[Auth] Error en loginWithGoogle:', error)
      return false
    }
  }

  const loginWithEmail = async (email: string, pass: string): Promise<boolean> => {
    try {
      const fbUser = await fbLoginWithEmail(email, pass)
      return await syncFirebaseUser(fbUser)
    } catch (error) {
      console.error('[Auth] Error en loginWithEmail:', error)
      return false
    }
  }

  const registerWithEmail = async (
    nombre: string,
    email: string,
    pass: string,
    role: RoleType = 'empleado_full',
    codigoDespacho?: string
  ): Promise<boolean> => {
    try {
      // El rol administrativo no se puede autoconceder desde el renderer.
      // El alta de jefatura requiere invitación/provisionamiento confiable.
      if (!isFirebaseSelfRegistrationAllowed(role)) {
        throw new Error('El registro de jefatura requiere una invitación administrativa.')
      }
      const fbUser = await fbRegisterWithEmail(email, pass, nombre)
      const synced = await syncFirebaseUser(fbUser, codigoDespacho)
      if (!synced) return false
      if (role !== 'jefe') {
        await updateDoc(doc(firestore, 'usuarios', fbUser.uid), { role })
        setCurrentUser(prev => prev ? { ...prev, role } : prev)
        setIsHost(false)
      }
      return true
    } catch (error) {
      console.error('[Auth] Error en registerWithEmail:', error)
      return false
    }
  }

  const sendPasswordReset = async (email: string): Promise<void> => {
    await fbSendPasswordReset(email)
  }

  // ── Registro de Nuevo Jefe (Local) ──────────────────────────────────────────
  const registerHost = async (nombre: string, email: string, password: string, codigoDespacho: string): Promise<boolean> => {
    try {
      // El proceso principal valida los campos, comprueba que no exista ningún
      // usuario y crea al jefe dentro de una transacción SQLite atómica.
      // La sesión se establece allí mismo; el renderer no puede autoconcederse rol.
      if (!electronDB?.registerInitialHost) return false
      const user = await electronDB.registerInitialHost({ nombre, email, password, codigoDespacho }) as User
      if (!user?.id || user.role !== 'jefe') return false
      const fullUser = { ...user, codigoDespacho }
      setCurrentUser(fullUser)
      setIsHost(true)
      if (fullUser.email) localStorage.setItem('maki_remembered_email', fullUser.email)
      localStorage.removeItem('maki_saved_user')
      localStorage.setItem('maki_session_user_id', user.id)

      await electronDB.setConfig('codigo_despacho', codigoDespacho)
      await electronDB.setConfig('session_user_id', user.id)
      electronDB.logAudit(user.id, user.nombre, 'registro', 'Sistema', 'Nuevo Jefe registrado localmente')
      await reloadTeam()
      return true
    } catch (e) {
      console.error('[Auth] Error registrando jefe:', e)
      return false
    }
  }

  const checkEmail = async (email: string): Promise<'jefe' | 'empleado' | 'not_found' | 'locked'> => {
    if (electronDB) {
      try {
        const user = await electronDB.getUserByEmail(email) as User | null | { error: string }
        if (user && 'error' in user && user.error === 'locked') return 'locked'
        if (!user) return 'not_found'
        return (user as User).role === 'jefe' ? 'jefe' : 'empleado'
      } catch (e: any) {
        if (e.message?.includes('locked')) return 'locked'
        const u = team.find(u => u.email.toLowerCase() === email.toLowerCase())
        if (!u) return 'not_found'
        return u.role === 'jefe' ? 'jefe' : 'empleado'
      }
    }
    try {
      const allUsers = await db.miembrosEquipo.toArray() as any[]
      const u = allUsers.find((u: any) => (u.email || '').toLowerCase() === email.toLowerCase())
      if (!u) return 'not_found'
      return u.role === 'jefe' ? 'jefe' : 'empleado'
    } catch {
      const u = team.find(u => u.email.toLowerCase() === email.toLowerCase())
      if (!u) return 'not_found'
      return u.role === 'jefe' ? 'jefe' : 'empleado'
    }
  }

  const loginFromP2P = useCallback((user: User) => {
    const { pin: _pin, password: _password, ...safeP2PUser } = user as any
    setCurrentUser(safeP2PUser)
    setIsHost(false)
    if (user.email) {
      localStorage.setItem('maki_remembered_email', user.email)
    }
    localStorage.removeItem('maki_saved_user')
    localStorage.setItem('maki_session_user_id', user.id)
    try {
      localStorage.setItem('maki_p2p_session', JSON.stringify(safeP2PUser))
    } catch { /* cuota excedida */ }
    localStorage.removeItem('maki_p2p_credentials')
    if (electronDB && user.id) {
      electronDB.setConfig('session_user_id', user.id).catch(() => {})
      if (user.codigoDespacho) {
        electronDB.setConfig('codigo_despacho', user.codigoDespacho).catch(() => {})
      }
    }
  }, [])

  const getSavedP2PCredentials = (): { hostId: string; email: string; pin: string } | null => {
    // Las credenciales P2P no se persisten en almacenamiento accesible al renderer.
    localStorage.removeItem('maki_p2p_credentials')
    return null
  }

  const logout = async () => {
    // Revocar primero la sesión IPC local mantenida por Electron main.
    try { await electronDB?.logout?.() } catch (e) {
      console.warn('[Auth] Error revocando sesión IPC local:', e)
    }

    // Cerrar sesión en Firebase si existía
    try {
      await fbLogoutFirebase()
    } catch (e) {
      console.warn('[Auth] Error cerrando sesión en Firebase:', e)
    }

    if (currentUser && electronDB) {
      electronDB.logAudit(currentUser.id, currentUser.nombre, 'logout', 'Sistema', 'Cierre de sesión')
      electronDB.setConfig('session_user_id', '').catch(() => {})
    }

    localStorage.removeItem('maki_session_user_id')
    localStorage.removeItem('maki_saved_user')
    localStorage.removeItem('maki_p2p_session')
    localStorage.removeItem('maki_p2p_credentials')
    // Nota: conservamos maki_remembered_email para que el usuario no tenga que reescribir su correo al volver a iniciar sesión
    console.log('[Auth] Sesión cerrada — empresas y datos locales conservados.')
    setCurrentUser(null)
    setIsHost(false)
  }

  const addTeamMember = async (u: Omit<User, 'id'>): Promise<User> => {
    if (electronDB) {
      const newUser = await electronDB.addUser(u) as User
      try {
        await db.miembrosEquipo.put({
          id: newUser.id,
          nombre: newUser.nombre,
          email: newUser.email,
          role: newUser.role,
          codigoDespacho: newUser.codigoDespacho || ''
        } as any)
      } catch (e) {
        console.warn('[Auth] No se pudo espejear empleado en Dexie:', e)
      }
      await reloadTeam()
      return newUser
    }
    const newUser = { ...u, id: 'u' + Date.now() } as User
    await db.miembrosEquipo.put({
      id: newUser.id,
      nombre: newUser.nombre,
      email: newUser.email,
      role: newUser.role,
      codigoDespacho: newUser.codigoDespacho || ''
    })
    await reloadTeam()
    const { password: _password, pin: _pin, ...safeUser } = newUser
    return safeUser
  }

  const removeTeamMember = async (id: string): Promise<void> => {
    if (electronDB) {
      await electronDB.deleteUser(id)
      await reloadTeam()
    } else {
      await db.miembrosEquipo.delete(id)
      await reloadTeam()
    }
  }

  const updateUser = async (id: string, data: Partial<User>): Promise<void> => {
    const { password: _password, pin: _pin, ...safeData } = data as any
    if (electronDB) {
      await electronDB.updateUser(id, data)
      await reloadTeam()
    } else {
      setTeam(prev => prev.map(u => u.id === id ? { ...u, ...safeData } : u))
    }
    if (currentUser?.id === id) {
      setCurrentUser(prev => {
        if (!prev) return null
        const updated = { ...prev, ...safeData }
        try {
          const { pin: _p, password: _pw, ...safeUser } = updated as any
          localStorage.setItem('maki_p2p_session', JSON.stringify(safeUser))
          localStorage.removeItem('maki_saved_user')
          if (updated.email) localStorage.setItem('maki_remembered_email', updated.email)
          if (updated.codigoDespacho) {
            localStorage.removeItem('maki_p2p_credentials')
          }
        } catch {}
        return updated
      })
      if (electronDB && data.codigoDespacho) {
        electronDB.setConfig('codigo_despacho', data.codigoDespacho).catch(() => {})
      }
    }
  }

  const updateCodigoDespacho = async (newCode: string): Promise<void> => {
    const cleanCode = newCode.trim().toUpperCase()
    if (electronDB) {
      await electronDB.setConfig('codigo_despacho', cleanCode)
    } else {
      if (currentUser) {
        await db.miembrosEquipo.update(currentUser.id, { codigoDespacho: cleanCode })
      }
    }
    try {
      if (currentUser?.id) {
        const userDocRef = doc(firestore, 'usuarios', currentUser.id)
        await updateDoc(userDocRef, { codigoDespacho: cleanCode })
      }
    } catch (e) {
      console.warn('[Auth] No se pudo sincronizar código en Firestore:', e)
    }
    await reloadTeam()
    if (currentUser) setCurrentUser(prev => prev ? { ...prev, codigoDespacho: cleanCode } : null)
  }

  return (
    <AuthContext.Provider value={{
      currentUser, isHost, isLoading, firebaseUser,
      loginWithGoogle, loginWithEmail, registerWithEmail, sendPasswordReset,
      loginAsHost, loginAsClient, loginFromP2P, logout,
      team, addTeamMember, removeTeamMember, updateUser,
      checkEmail, reloadTeam, registerHost, updateCodigoDespacho,
      getSavedP2PCredentials
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
