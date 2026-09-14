import React, { useState } from 'react'
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ScrollView, KeyboardAvoidingView, Platform, ActivityIndicator,
  StatusBar, Alert
} from 'react-native'
import { Colors, Radius } from '../theme/colors'
import { useAuth, type MobileUser } from '../context/AuthContext'

// ── Firebase Auth REST API ─────────────────────────────────────────────────────
const FIREBASE_API_KEY = 'AIzaSyCp0iOyLMQcFHJFeFIwF9oTGDf9E0m7jeo' // tu API key de Firebase
const FB_BASE = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_API_KEY}`
const FS_BASE = 'https://firestore.googleapis.com/v1/projects/makipartner/databases/(default)/documents'

// ── Helpers ────────────────────────────────────────────────────────────────────
function Input({ label, value, onChangeText, placeholder, secureTextEntry = false, keyboardType = 'default' }: any) {
  const [focused, setFocused] = useState(false)
  return (
    <View style={{ marginBottom: 16 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, focused && styles.inputFocused]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={Colors.textMuted}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize="none"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
    </View>
  )
}

function Btn({ label, onPress, loading, secondary }: any) {
  return (
    <TouchableOpacity
      style={[styles.btn, secondary && styles.btnSecondary]}
      onPress={onPress}
      activeOpacity={0.8}
      disabled={loading}
    >
      {loading
        ? <ActivityIndicator color={secondary ? Colors.accent : '#000'} />
        : <Text style={[styles.btnText, secondary && styles.btnTextSecondary]}>{label}</Text>
      }
    </TouchableOpacity>
  )
}

// ── Pantalla de Login ──────────────────────────────────────────────────────────
export default function LoginScreen() {
  const { login } = useAuth()
  const [mode, setMode] = useState<'select' | 'jefe' | 'empleado'>('select')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [codigoDespacho, setCodigoDespacho] = useState('')
  const [pin, setPin] = useState('')
  const [loading, setLoading] = useState(false)

  // ── Login Jefe (Firebase Email/Password) ──────────────────────────────────
  const loginJefe = async () => {
    if (!email || !password) {
      Alert.alert('Campos requeridos', 'Ingresa tu email y contraseña.')
      return
    }
    setLoading(true)
    try {
      const res = await fetch(FB_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, returnSecureToken: true })
      })
      const data = await res.json()
      if (!res.ok) {
        Alert.alert('Error', data.error?.message === 'INVALID_PASSWORD'
          ? 'Contraseña incorrecta'
          : data.error?.message || 'Error al iniciar sesión')
        return
      }
      // Obtener perfil de Firestore
      const profileRes = await fetch(`${FS_BASE}/users/${data.localId}`, {
        headers: { 'Authorization': `Bearer ${data.idToken}` }
      })
      let nombre = email.split('@')[0]
      let codigoDS = ''
      let cargo = 'Director Contable'
      if (profileRes.ok) {
        const profile = await profileRes.json()
        const f = profile.fields || {}
        nombre = f.nombre?.stringValue || nombre
        codigoDS = f.codigoDespacho?.stringValue || ''
        cargo = f.cargo?.stringValue || cargo
      }
      const user: MobileUser = {
        id: data.localId,
        nombre,
        email,
        role: 'jefe',
        codigoDespacho: codigoDS,
        cargo,
      }
      await login(user)
    } catch (err: any) {
      Alert.alert('Error de conexión', err.message || 'No se pudo conectar con el servidor.')
    } finally {
      setLoading(false)
    }
  }

  // ── Login Empleado (Código de Despacho + PIN) ──────────────────────────────
  const loginEmpleado = async () => {
    if (!codigoDespacho || !pin) {
      Alert.alert('Campos requeridos', 'Ingresa el código de despacho y tu PIN.')
      return
    }
    setLoading(true)
    try {
      const safeCode = codigoDespacho.toUpperCase().trim()
      // Buscar empleado por código de despacho en Firestore
      const res = await fetch(
        `${FS_BASE}/maki_despachos/${safeCode}/miembros?pageSize=50`
      )
      if (!res.ok) {
        Alert.alert('Error', 'Código de despacho no encontrado. Verifica el código.')
        return
      }
      const data = await res.json()
      const docs = data.documents || []
      // Buscar empleado cuyo PIN coincide
      const match = docs.find((doc: any) => {
        const f = doc.fields || {}
        return f.pin?.stringValue === pin || f.pin?.integerValue === pin
      })
      if (!match) {
        Alert.alert('PIN incorrecto', 'El PIN ingresado no corresponde a ningún empleado de este despacho.')
        return
      }
      const f = match.fields || {}
      const user: MobileUser = {
        id: f.id?.stringValue || match.name.split('/').pop(),
        nombre: f.nombre?.stringValue || 'Empleado',
        email: f.email?.stringValue || '',
        role: 'empleado_full',
        pin,
        codigoDespacho: safeCode,
        cargo: f.cargo?.stringValue || 'Colaborador',
      }
      await login(user)
    } catch (err: any) {
      Alert.alert('Error de conexión', err.message || 'No se pudo verificar las credenciales.')
    } finally {
      setLoading(false)
    }
  }

  // ── Pantalla de selección de rol ───────────────────────────────────────────
  if (mode === 'select') {
    return (
      <View style={styles.container}>
        <StatusBar barStyle="light-content" backgroundColor={Colors.bg} />
        <View style={styles.logo}>
          <View style={styles.logoIcon}>
            <Text style={styles.logoText}>M</Text>
          </View>
          <Text style={styles.appName}>MakiPartner</Text>
          <Text style={styles.tagline}>Sistema Contable Profesional</Text>
        </View>
        <View style={styles.roleCards}>
          <TouchableOpacity style={styles.roleCard} onPress={() => setMode('jefe')} activeOpacity={0.85}>
            <Text style={styles.roleIcon}>🏢</Text>
            <Text style={styles.roleTitle}>Jefe del Despacho</Text>
            <Text style={styles.roleDesc}>Acceso completo con email y contraseña</Text>
            <View style={styles.rolePill}>
              <Text style={styles.rolePillText}>Administrador</Text>
            </View>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.roleCard, styles.roleCardEmployee]} onPress={() => setMode('empleado')} activeOpacity={0.85}>
            <Text style={styles.roleIcon}>👤</Text>
            <Text style={styles.roleTitle}>Empleado</Text>
            <Text style={styles.roleDesc}>Acceso con código de despacho y PIN</Text>
            <View style={[styles.rolePill, styles.rolePillEmployee]}>
              <Text style={[styles.rolePillText, { color: Colors.purple }]}>Colaborador</Text>
            </View>
          </TouchableOpacity>
        </View>
        <Text style={styles.version}>MakiPartner v2.0 · 2026</Text>
      </View>
    )
  }

  // ── Formulario Jefe ────────────────────────────────────────────────────────
  if (mode === 'jefe') {
    return (
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <StatusBar barStyle="light-content" backgroundColor={Colors.bg} />
        <ScrollView contentContainerStyle={styles.formContainer} keyboardShouldPersistTaps="handled">
          <TouchableOpacity onPress={() => setMode('select')} style={styles.back}>
            <Text style={styles.backText}>← Volver</Text>
          </TouchableOpacity>
          <Text style={styles.formTitle}>Acceso Jefe</Text>
          <Text style={styles.formSubtitle}>Ingresa tus credenciales de administrador</Text>
          <Input label="Email" value={email} onChangeText={setEmail} placeholder="jefe@despacho.com" keyboardType="email-address" />
          <Input label="Contraseña" value={password} onChangeText={setPassword} placeholder="••••••••" secureTextEntry />
          <Btn label="Iniciar sesión" onPress={loginJefe} loading={loading} />
        </ScrollView>
      </KeyboardAvoidingView>
    )
  }

  // ── Formulario Empleado ────────────────────────────────────────────────────
  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.bg} />
      <ScrollView contentContainerStyle={styles.formContainer} keyboardShouldPersistTaps="handled">
        <TouchableOpacity onPress={() => setMode('select')} style={styles.back}>
          <Text style={styles.backText}>← Volver</Text>
        </TouchableOpacity>
        <Text style={styles.formTitle}>Acceso Empleado</Text>
        <Text style={styles.formSubtitle}>Pide el código de despacho a tu jefe</Text>
        <Input
          label="Código de Despacho"
          value={codigoDespacho}
          onChangeText={(t: string) => setCodigoDespacho(t.toUpperCase())}
          placeholder="DESPACHO-2026"
        />
        <Input
          label="PIN de acceso"
          value={pin}
          onChangeText={setPin}
          placeholder="••••"
          secureTextEntry
          keyboardType="numeric"
        />
        <Btn label="Entrar" onPress={loginEmpleado} loading={loading} />
        <Btn
          label="Iniciar como Jefe"
          onPress={() => setMode('jefe')}
          secondary
        />
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  logo: {
    alignItems: 'center',
    paddingTop: 80,
    paddingBottom: 40,
  },
  logoIcon: {
    width: 80,
    height: 80,
    borderRadius: 24,
    backgroundColor: Colors.glowBlue,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  logoText: {
    fontSize: 36,
    fontWeight: '900',
    color: Colors.accent,
  },
  appName: {
    fontSize: 28,
    fontWeight: '800',
    color: Colors.textPrimary,
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  tagline: {
    fontSize: 13,
    color: Colors.textSecondary,
    letterSpacing: 0.5,
  },
  roleCards: {
    paddingHorizontal: 20,
    gap: 16,
    flex: 1,
  },
  roleCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: Radius.lg,
    padding: 24,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
  },
  roleCardEmployee: {
    borderColor: 'rgba(139,92,246,0.25)',
  },
  roleIcon: {
    fontSize: 40,
    marginBottom: 12,
  },
  roleTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.textPrimary,
    marginBottom: 6,
  },
  roleDesc: {
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginBottom: 14,
    lineHeight: 20,
  },
  rolePill: {
    backgroundColor: Colors.glowBlue,
    borderRadius: Radius.round,
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  rolePillEmployee: {
    backgroundColor: Colors.glowPurple,
    borderColor: 'rgba(139,92,246,0.2)',
  },
  rolePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.accent,
    letterSpacing: 0.5,
  },
  version: {
    textAlign: 'center',
    color: Colors.textMuted,
    fontSize: 11,
    paddingBottom: 30,
  },
  formContainer: {
    padding: 24,
    paddingTop: 60,
    flexGrow: 1,
  },
  back: {
    marginBottom: 24,
  },
  backText: {
    color: Colors.accent,
    fontSize: 14,
    fontWeight: '600',
  },
  formTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: Colors.textPrimary,
    marginBottom: 6,
    letterSpacing: -0.5,
  },
  formSubtitle: {
    fontSize: 14,
    color: Colors.textSecondary,
    marginBottom: 32,
    lineHeight: 20,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.textSecondary,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  input: {
    backgroundColor: Colors.bgInput,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    paddingVertical: 13,
    color: Colors.textPrimary,
    fontSize: 15,
  },
  inputFocused: {
    borderColor: Colors.accent,
  },
  btn: {
    backgroundColor: Colors.accent,
    borderRadius: Radius.md,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 8,
  },
  btnSecondary: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  btnText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#000',
    letterSpacing: 0.3,
  },
  btnTextSecondary: {
    color: Colors.textSecondary,
  },
})
