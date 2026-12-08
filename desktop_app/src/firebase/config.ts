import { initializeApp, getApps, getApp } from 'firebase/app'
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithCredential,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  type User as FirebaseUser
} from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage'

// Configuración oficial de Firebase para MakiPartner
const firebaseConfig = {
  apiKey: "AIzaSyD7rr4OQ_QK0UDG2HQryqm0Lk_0ASfs05I",
  authDomain: "makipartner.firebaseapp.com",
  projectId: "makipartner",
  storageBucket: "makipartner.firebasestorage.app",
  messagingSenderId: "33569784360",
  appId: "1:33569784360:web:f5bb87a2363ad7b2606b1d",
  measurementId: "G-P9LVC6PTJM"
}

// Inicialización segura (Singleton)
export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig)
export const auth = getAuth(app)
export const firestore = getFirestore(app)
export const storage = getStorage(app)

// Proveedor de Google con permisos de Calendario y Gmail
export const googleProvider = new GoogleAuthProvider()
googleProvider.setCustomParameters({ prompt: 'select_account' })
googleProvider.addScope('https://www.googleapis.com/auth/calendar.events')
googleProvider.addScope('https://www.googleapis.com/auth/gmail.send')

/**
 * Iniciar sesión con Google (Soporta Electron mediante navegador externo y Web vía Popup)
 */
export async function loginWithGoogle(): Promise<FirebaseUser> {
  const isElectronAuth = typeof window !== 'undefined' && (window as any).makiElectron?.auth?.loginWithGoogleExternal

  if (isElectronAuth) {
    const tokens = await (window as any).makiElectron.auth.loginWithGoogleExternal()
    if (!tokens || !tokens.idToken) {
      throw new Error('No se recibió la autorización de Google.')
    }
    const credential = GoogleAuthProvider.credential(tokens.idToken, tokens.accessToken || undefined)
    const result = await signInWithCredential(auth, credential)
    if (tokens.accessToken) {
      localStorage.setItem('maki_google_access_token', tokens.accessToken)
    }
    return result.user
  }

  // En navegador web tradicional (localhost / hosting)
  const result = await signInWithPopup(auth, googleProvider)
  const credential = GoogleAuthProvider.credentialFromResult(result)
  if (credential?.accessToken) {
    localStorage.setItem('maki_google_access_token', credential.accessToken)
  }
  return result.user
}

/**
 * Iniciar sesión con Correo y Contraseña
 */
export async function loginWithEmail(email: string, pass: string): Promise<FirebaseUser> {
  const result = await signInWithEmailAndPassword(auth, email.trim(), pass)
  return result.user
}

/**
 * Registrar nuevo usuario con Correo y Contraseña
 */
export async function registerWithEmail(email: string, pass: string, displayName?: string): Promise<FirebaseUser> {
  const result = await createUserWithEmailAndPassword(auth, email.trim(), pass)
  if (displayName && result.user) {
    await updateProfile(result.user, { displayName })
  }
  return result.user
}

/**
 * Enviar correo de restablecimiento de contraseña
 */
export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim())
}

/**
 * Cerrar sesión en Firebase
 */
export async function logoutFirebase(): Promise<void> {
  await signOut(auth)
}

export type { FirebaseUser }
