import * as SecureStore from 'expo-secure-store'

const API_KEY = 'AIzaSyCp0iOyLMQcFHJFeFIwF9oTGDf9E0m7jeo'
const TOKEN_KEY = 'maki_firebase_auth'
const IDENTITY_BASE = 'https://securetoken.googleapis.com/v1/token'

type StoredAuth = {
  idToken: string
  refreshToken: string
  expiresAt: number
}

export async function saveFirebaseCredentials(credentials: {
  idToken: string
  refreshToken: string
  expiresIn?: string
}) {
  if (!credentials.idToken || !credentials.refreshToken) {
    throw new Error('Firebase no devolvió credenciales renovables.')
  }
  const expiresIn = Math.max(60, Number(credentials.expiresIn || 3600))
  const value: StoredAuth = {
    idToken: credentials.idToken,
    refreshToken: credentials.refreshToken,
    expiresAt: Date.now() + expiresIn * 1000
  }
  await SecureStore.setItemAsync(TOKEN_KEY, JSON.stringify(value))
}

export async function clearFirebaseCredentials() {
  await SecureStore.deleteItemAsync(TOKEN_KEY)
}

/** Devuelve un token vigente; renueva con el refresh token antes de expirar. */
export async function getFirebaseIdToken(): Promise<string> {
  const raw = await SecureStore.getItemAsync(TOKEN_KEY)
  if (!raw) throw new Error('Sesión Firebase no disponible. Inicia sesión nuevamente.')
  let stored: StoredAuth
  try {
    stored = JSON.parse(raw)
  } catch {
    await clearFirebaseCredentials()
    throw new Error('Sesión Firebase inválida. Inicia sesión nuevamente.')
  }
  if (stored.idToken && stored.expiresAt > Date.now() + 60_000) return stored.idToken
  if (!stored.refreshToken) {
    await clearFirebaseCredentials()
    throw new Error('La sesión no puede renovarse. Inicia sesión nuevamente.')
  }
  const response = await fetch(`${IDENTITY_BASE}?key=${API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: stored.refreshToken }).toString()
  })
  const data = await response.json()
  if (!response.ok || !data.id_token || !data.refresh_token) {
    await clearFirebaseCredentials()
    throw new Error('La sesión Firebase expiró. Inicia sesión nuevamente.')
  }
  await saveFirebaseCredentials({
    idToken: data.id_token,
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in
  })
  return data.id_token as string
}

export async function authenticatedFirestoreFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const token = await getFirebaseIdToken()
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${token}`)
  return fetch(input, { ...init, headers })
}
