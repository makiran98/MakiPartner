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
  role: 'jefe', password: 'admin', cargo: 'Director Contable'
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<User | null>(null)
  const [isHost, setIsHost] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [team, setTeam] = useState<User[]>([])
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null)

  // ── Cargar equipo desde Electron SQLite o Dexie ───────────────────────────
  const reloadTeam = async () => {
    if (electronDB) {
      try {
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
      const dexieTeam = await db.miembrosEquipo.toArray() as any[]
      const mapped: User[] = dexieTeam.map(u => ({
        ...u,
        password: u.password || '',
        pin: u.pin || '',
        codigoDespacho: u.codigoDespacho || ''
      }))
      setTeam(mapped)
    }
  }

  // ── Sincronizar usuario de Firebase con Firestore y estado local ───────────
  const syncFirebaseUser = async (fbUser: FirebaseUser, customCodigo?: string) => {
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
          role: 'jefe',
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

      const mappedUser: User = {
        id: fbUser.uid,
        nombre: profileData.nombre || fbUser.displayName || 'Usuario',
        email: fbUser.email || '',
        role: (profileData.role as RoleType) || 'jefe',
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
      localStorage.setItem('maki_saved_user', JSON.stringify(mappedUser))
      localStorage.setItem('maki_session_user_id', mappedUser.id)

      if (electronDB) {
        await electronDB.setConfig('session_user_id', mappedUser.id)
        await electronDB.setConfig('codigo_despacho', mappedUser.codigoDespacho || '')
      }
    } catch (err) {
      console.error('[Auth] Error sincronizando usuario de Firebase:', err)
      // Fallback básico usando solo datos del Auth de Firebase
      const fallbackUser: User = {
        id: fbUser.uid,
        nombre: fbUser.displayName || fbUser.email?.split('@')[0] || 'Usuario',
        email: fbUser.email || '',
        role: 'jefe',
        codigoDespacho: 'MAKI-' + fbUser.uid.substring(0, 5).toUpperCase(),
        avatar: fbUser.photoURL || ''
      }
      setCurrentUser(fallbackUser)
      setIsHost(true)
      if (fallbackUser.email) localStorage.setItem('maki_remembered_email', fallbackUser.email)
      localStorage.setItem('maki_saved_user', JSON.stringify(fallbackUser))
      localStorage.setItem('maki_session_user_id', fallbackUser.id)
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
    // Si ya hay un usuario en sesión (por ejemplo, empleado acaba de ingresar), no sobrescribir
    if (currentUser) {
      console.log('[Auth] Sesión ya activa para:', currentUser.email, '— omitiendo restoreLocalSession')
      setIsLoading(false)
      return
    }

    await reloadTeam()
    try {
      let savedId: string | null = null
      if (electronDB) {
        savedId = await electronDB.getConfig('session_user_id')
      }
      if (!savedId) {
        savedId = localStorage.getItem('maki_session_user_id')
      }

      let user: User | null = null

      if (savedId && electronDB) {
        const users = await electronDB.getUsers() as User[]
        user = users.find(u => u.id === savedId) || null
      }

      if (!user && savedId) {
        const all = await db.miembrosEquipo.toArray() as any[]
        user = all.find((u: any) => u.id === savedId) as User | undefined || null
      }

      // Si no se encontró por ID directo, revisar maki_saved_user (por ejemplo, cuenta Firebase en reinicio offline)
      if (!user) {
        const savedUserStr = localStorage.getItem('maki_saved_user')
        if (savedUserStr) {
          try {
            const parsed = JSON.parse(savedUserStr) as User
            if (parsed && parsed.id) {
              user = parsed
            }
          } catch {}
        }
      }

      // Si aún no hay usuario, revisar sesión P2P
      if (!user) {
        const p2pSession = localStorage.getItem('maki_p2p_session')
        if (p2pSession) {
          try {
            const parsed = JSON.parse(p2pSession) as User
            if (parsed && parsed.id) {
              user = parsed
            }
          } catch { localStorage.removeItem('maki_p2p_session') }
        }
      }

      if (user) {
        let codigo = user.codigoDespacho || ''
        if (!codigo && electronDB) {
          codigo = await electronDB.getConfig('codigo_despacho') || ''
        }
        const fullUser = { ...user, codigoDespacho: codigo }
        setCurrentUser(fullUser)
        setIsHost(fullUser.role === 'jefe')

        if (fullUser.email) {
          localStorage.setItem('maki_remembered_email', fullUser.email)
        }
        localStorage.setItem('maki_session_user_id', fullUser.id)
        localStorage.setItem('maki_saved_user', JSON.stringify(fullUser))

        if (fullUser.role === 'jefe') {
          const chatApi = (window as any).makiElectron?.chat
          const p2pApi = (window as any).makiElectron?.p2p
          if (chatApi) chatApi.startServer(fullUser.id, fullUser.nombre).catch(() => {})
          if (p2pApi && codigo) {
            p2pApi.startServer(codigo).catch(() => {})
          }
        }
        setIsLoading(false)
        return
      }
    } catch (e) {
      console.warn('[Auth] No se pudo restaurar sesión local:', e)
    }
    setIsLoading(false)
  }

  // Escuchar el evento db_synced para recargar el equipo en modo empleado
  useEffect(() => {
    const handleDbSynced = () => {
      console.log('[Auth] db_synced recibido — recargando equipo...')
      reloadTeam()
    }
    window.addEventListener('db_synced', handleDbSynced)
    return () => window.removeEventListener('db_synced', handleDbSynced)
  }, [])

  // ── Métodos de Firebase ────────────────────────────────────────────────────
  const loginWithGoogle = async (customCodigoDespacho?: string): Promise<boolean> => {
    try {
      const user = await fbLoginWithGoogle()
      await syncFirebaseUser(user, customCodigoDespacho)
      return true
    } catch (err: any) {
      console.error('[Auth] Error en loginWithGoogle:', err)
      throw err
    }
  }

  const loginWithEmail = async (email: string, pass: string): Promise<boolean> => {
    try {
      const user = await fbLoginWithEmail(email, pass)
      await syncFirebaseUser(user)
      return true
    } catch (err: any) {
      console.error('[Auth] Error en loginWithEmail:', err)
      throw err
    }
  }

  const registerWithEmail = async (
    nombre: string,
    email: string,
    pass: string,
    role: RoleType = 'jefe',
    codigoDespacho?: string
  ): Promise<boolean> => {
    try {
      const user = await fbRegisterWithEmail(email, pass, nombre)
      const code = codigoDespacho?.trim().toUpperCase() || ('MAKI-' + user.uid.substring(0, 5).toUpperCase())
      const userDocRef = doc(firestore, 'usuarios', user.uid)
      await setDoc(userDocRef, {
        uid: user.uid,
        nombre,
        email,
        role,
        codigoDespacho: code,
        cargo: role === 'jefe' ? 'Director de Despacho' : 'Asistente Contable',
        createdAt: serverTimestamp()
      })
      await syncFirebaseUser(user, code)
      enviarCorreoBienvenida(email, nombre, code)
      return true
    } catch (err: any) {
      console.error('[Auth] Error en registerWithEmail:', err)
      throw err
    }
  }

  const sendPasswordReset = async (email: string): Promise<void> => {
    await fbSendPasswordReset(email)
  }

  // ── Login Local como Jefe ──────────────────────────────────────────────────
  const loginAsHost = async (email: string, password: string): Promise<boolean> => {
    if (electronDB) {
      try {
        const user = await electronDB.getUserByEmail(email) as User | null
        if (user && user.role === 'jefe' && user.password === password) {
          let codigo = await electronDB.getConfig('codigo_despacho')
          if (!codigo) {
            codigo = 'MAKI-' + Math.random().toString(36).substr(2, 4).toUpperCase()
            await electronDB.setConfig('codigo_despacho', codigo)
          }
          const fullUser = { ...user, codigoDespacho: codigo }
          setCurrentUser(fullUser)
          setIsHost(true)
          if (fullUser.email) localStorage.setItem('maki_remembered_email', fullUser.email)
          localStorage.setItem('maki_saved_user', JSON.stringify(fullUser))
          localStorage.setItem('maki_session_user_id', user.id)
          await electronDB.setConfig('session_user_id', user.id)
          const chatApi = (window as any).makiElectron?.chat
          const p2pApi = (window as any).makiElectron?.p2p
          if (chatApi) chatApi.startServer(user.id, user.nombre).catch(() => {})
          if (p2pApi) p2pApi.startServer(codigo).catch(() => {})
          electronDB.logAudit(user.id, user.nombre, 'login', 'Sistema', 'Inicio de sesión local exitoso')
          return true
        }
        return false
      } catch (e) {
        console.error('[Auth] Error en loginAsHost:', e)
        const u = team.find((u: User) => u.role === 'jefe' && u.email.toLowerCase() === email.toLowerCase() && u.password === password)
        if (u) {
          setCurrentUser(u)
          setIsHost(true)
          if (u.email) localStorage.setItem('maki_remembered_email', u.email)
          localStorage.setItem('maki_saved_user', JSON.stringify(u))
          localStorage.setItem('maki_session_user_id', u.id)
          return true
        }
        return false
      }
    } else {
      const u = team.find(u =>
        u.role === 'jefe' &&
        u.email.toLowerCase() === email.toLowerCase() &&
        (u.password === password || (u as any).pin === password)
      )
      if (u) {
        setCurrentUser(u)
        setIsHost(true)
        if (u.email) localStorage.setItem('maki_remembered_email', u.email)
        localStorage.setItem('maki_saved_user', JSON.stringify(u))
        localStorage.setItem('maki_session_user_id', u.id)
        return true
      }
      return false
    }
  }

  // ── Login Local como Empleado ──────────────────────────────────────────────
  const loginAsClient = async (email: string, pin: string): Promise<boolean> => {
    const cleanEmail = email.trim().toLowerCase()
    if (electronDB) {
      try {
        const user = await electronDB.getUserByEmail(cleanEmail) as User | null
        if (user && user.role !== 'jefe' && (!pin || !user.pin || user.pin === pin)) {
          const codigo = user.codigoDespacho || await electronDB.getConfig('codigo_despacho') || ''
          const fullUser = { ...user, codigoDespacho: codigo }
          setCurrentUser(fullUser)
          setIsHost(false)
          if (fullUser.email) localStorage.setItem('maki_remembered_email', fullUser.email)
          localStorage.setItem('maki_saved_user', JSON.stringify(fullUser))
          localStorage.setItem('maki_session_user_id', user.id)
          await electronDB.setConfig('session_user_id', user.id)
          electronDB.logAudit(user.id, user.nombre, 'login', 'Sistema', 'Empleado inició sesión')
          return true
        }
        return false
      } catch (e) {
        console.error('[Auth] Error en loginAsClient:', e)
        const u = team.find((u: User) => u.role !== 'jefe' && u.email.toLowerCase() === cleanEmail && (!pin || !u.pin || u.pin === pin))
        if (u) {
          const codigo = u.codigoDespacho || (electronDB ? await electronDB.getConfig('codigo_despacho') : '') || ''
          const fullUser = { ...u, codigoDespacho: codigo }
          setCurrentUser(fullUser)
          setIsHost(false)
          if (fullUser.email) localStorage.setItem('maki_remembered_email', fullUser.email)
          localStorage.setItem('maki_saved_user', JSON.stringify(fullUser))
          localStorage.setItem('maki_session_user_id', fullUser.id)
          return true
        }
        return false
      }
    } else {
      try {
        const allUsers = await db.miembrosEquipo.toArray() as any[]
        const dexieUser = allUsers.find((u: any) =>
          u.role !== 'jefe' &&
          (u.email || '').toLowerCase() === cleanEmail &&
          (!pin || !u.pin || u.pin === pin)
        )
        if (dexieUser) {
          const mapped: User = { ...dexieUser, password: dexieUser.password || '', pin: dexieUser.pin || '' }
          setCurrentUser(mapped)
          setIsHost(false)
          if (mapped.email) localStorage.setItem('maki_remembered_email', mapped.email)
          localStorage.setItem('maki_saved_user', JSON.stringify(mapped))
          localStorage.setItem('maki_session_user_id', mapped.id)
          return true
        }
      } catch (e) {
        console.error('[Auth] Error leyendo Dexie en loginAsClient:', e)
      }
      const u = team.find(u => u.role !== 'jefe' && u.email.toLowerCase() === cleanEmail && (!pin || !u.pin || u.pin === pin))
      if (u) {
        setCurrentUser(u)
        setIsHost(false)
        if (u.email) localStorage.setItem('maki_remembered_email', u.email)
        localStorage.setItem('maki_saved_user', JSON.stringify(u))
        localStorage.setItem('maki_session_user_id', u.id)
        return true
      }
      return false
    }
  }

  // ── Registro de Nuevo Jefe (Local) ──────────────────────────────────────────
  const registerHost = async (nombre: string, email: string, password: string, codigoDespacho: string): Promise<boolean> => {
    try {
      const type = await checkEmail(email)
      if (type !== 'not_found') return false
      // No borramos las empresas ni datos de despacho existentes al registrarse

      const newUser: Omit<User, 'id'> = {
        nombre,
        email,
        password,
        role: 'jefe',
        cargo: 'Propietario / Jefe de Despacho',
        codigoDespacho
      }

      const user = await addTeamMember(newUser)
      const fullUser = { ...user, codigoDespacho }
      setCurrentUser(fullUser)
      setIsHost(true)
      if (fullUser.email) localStorage.setItem('maki_remembered_email', fullUser.email)
      localStorage.setItem('maki_saved_user', JSON.stringify(fullUser))
      localStorage.setItem('maki_session_user_id', user.id)

      if (electronDB) {
        await electronDB.setConfig('codigo_despacho', codigoDespacho)
        await electronDB.setConfig('session_user_id', user.id)
        electronDB.logAudit(user.id, user.nombre, 'registro', 'Sistema', 'Nuevo Jefe registrado localmente')
      }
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

  const loginFromP2P = useCallback((user: User, hostId?: string, email?: string, pin?: string) => {
    setCurrentUser(user)
    setIsHost(false)
    if (user.email) {
      localStorage.setItem('maki_remembered_email', user.email)
    }
    localStorage.setItem('maki_saved_user', JSON.stringify(user))
    localStorage.setItem('maki_session_user_id', user.id)
    try {
      const { pin: _p, password: _pw, ...safeUser } = user as any
      localStorage.setItem('maki_p2p_session', JSON.stringify(safeUser))
    } catch { /* cuota excedida */ }
    if (hostId && email && pin) {
      try {
        localStorage.setItem('maki_p2p_credentials', JSON.stringify({ hostId, email, pin }))
      } catch { /* silencioso */ }
    }
    if (electronDB && user.id) {
      electronDB.setConfig('session_user_id', user.id).catch(() => {})
      if (user.codigoDespacho) {
        electronDB.setConfig('codigo_despacho', user.codigoDespacho).catch(() => {})
      }
    }
  }, [])

  const getSavedP2PCredentials = (): { hostId: string; email: string; pin: string } | null => {
    try {
      const raw = localStorage.getItem('maki_p2p_credentials')
      if (raw) return JSON.parse(raw)
    } catch { /* silencioso */ }
    return null
  }

  const logout = async () => {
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
          pin: newUser.pin || '',
          password: newUser.password || '',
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
      pin: newUser.pin || '',
      password: newUser.password || '',
      codigoDespacho: newUser.codigoDespacho || ''
    })
    await reloadTeam()
    return newUser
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
    if (electronDB) {
      await electronDB.updateUser(id, data)
      await reloadTeam()
    } else {
      setTeam(prev => prev.map(u => u.id === id ? { ...u, ...data } : u))
    }
    if (currentUser?.id === id) {
      setCurrentUser(prev => {
        if (!prev) return null
        const updated = { ...prev, ...data }
        try {
          const { pin: _p, password: _pw, ...safeUser } = updated as any
          localStorage.setItem('maki_p2p_session', JSON.stringify(safeUser))
          localStorage.setItem('maki_saved_user', JSON.stringify(updated))
          if (updated.email) localStorage.setItem('maki_remembered_email', updated.email)
          if (updated.codigoDespacho) {
            localStorage.setItem('maki_p2p_credentials', JSON.stringify({
              hostId: updated.codigoDespacho,
              email: updated.email,
              pin: updated.pin || ''
            }))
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
