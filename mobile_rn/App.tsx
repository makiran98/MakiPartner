import React, { useState, useRef } from 'react'
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  SafeAreaView,
  Platform,
  Alert
} from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { WebView } from 'react-native-webview'

// IP local de tu computadora en la red Wi-Fi
const DEFAULT_HOST = '192.168.18.50'
const DEFAULT_PORT = '5177'
const DEFAULT_URL = `http://${DEFAULT_HOST}:${DEFAULT_PORT}`

export default function App() {
  const [serverUrl, setServerUrl] = useState(DEFAULT_URL)
  const [inputUrl, setInputUrl] = useState(DEFAULT_URL)
  const [showConfig, setShowConfig] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [hasError, setHasError] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const webViewRef = useRef<WebView>(null)

  const handleReload = () => {
    setHasError(false)
    setIsLoading(true)
    webViewRef.current?.reload()
  }

  const handleApplyUrl = () => {
    let clean = inputUrl.trim()
    if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
      clean = `http://${clean}`
    }
    setServerUrl(clean)
    setShowConfig(false)
    setHasError(false)
    setIsLoading(true)
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />

      {/* Barra superior de estado para Expo Go */}
      <View style={styles.header}>
        <View style={styles.headerTitleContainer}>
          <View style={styles.dot} />
          <Text style={styles.headerTitle}>MakiPartner Mobile</Text>
          <Text style={styles.expoBadge}>Expo Go</Text>
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.headerBtn}
            onPress={() => setShowConfig(!showConfig)}
          >
            <Text style={styles.headerBtnText}>⚙️ Red</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.headerBtn}
            onPress={handleReload}
          >
            <Text style={styles.headerBtnText}>🔄</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Panel para cambiar la IP si cambia tu Wi-Fi */}
      {showConfig && (
        <View style={styles.configBar}>
          <Text style={styles.configLabel}>Dirección de tu PC (Wi-Fi):</Text>
          <View style={styles.configInputRow}>
            <TextInput
              style={styles.configInput}
              value={inputUrl}
              onChangeText={setInputUrl}
              placeholder="http://192.168.18.50:5177"
              placeholderTextColor="#64748b"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TouchableOpacity style={styles.saveBtn} onPress={handleApplyUrl}>
              <Text style={styles.saveBtnText}>Conectar</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Contenedor del WebView con la App Móvil Completa */}
      <View style={styles.webviewWrapper}>
        <WebView
          ref={webViewRef}
          source={{ uri: serverUrl }}
          style={styles.webview}
          onLoadStart={() => setIsLoading(true)}
          onLoadEnd={() => setIsLoading(false)}
          onError={(syntheticEvent) => {
            const { nativeEvent } = syntheticEvent
            setHasError(true)
            setIsLoading(false)
            setErrorMessage(nativeEvent.description || 'No se pudo conectar')
          }}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          allowFileAccess={true}
          allowFileAccessFromFileURLs={true}
          allowUniversalAccessFromFileURLs={true}
          allowsInlineMediaPlayback={true}
          mediaPlaybackRequiresUserAction={false}
          originWhitelist={['*']}
          mixedContentMode="always"
        />

        {/* Indicador de carga inicial */}
        {isLoading && !hasError && (
          <View style={styles.centerOverlay}>
            <ActivityIndicator size="large" color="#00e5ff" />
            <Text style={styles.loadingText}>Conectando con MakiPartner Mobile...</Text>
            <Text style={styles.loadingSubtext}>{serverUrl}</Text>
          </View>
        )}

        {/* Pantalla de Contingencia si no se puede conectar */}
        {hasError && (
          <View style={styles.errorOverlay}>
            <Text style={styles.errorEmoji}>📡</Text>
            <Text style={styles.errorTitle}>Sin conexión con el servidor</Text>
            <Text style={styles.errorDesc}>
              No se pudo conectar a {serverUrl}.{'\n'}
              Verifica que:
            </Text>
            <View style={styles.checklist}>
              <Text style={styles.checkItem}>1. Tu teléfono esté en el MISMO Wi-Fi que tu PC.</Text>
              <Text style={styles.checkItem}>2. El servidor móvil esté activo en tu PC (puerto 5177).</Text>
              <Text style={styles.checkItem}>3. Tu IP sea {DEFAULT_HOST}.</Text>
            </View>

            <View style={styles.actionRow}>
              <TouchableOpacity style={styles.retryBtn} onPress={handleReload}>
                <Text style={styles.retryBtnText}>Reintentar Conexión</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.changeIpBtn}
                onPress={() => setShowConfig(true)}
              >
                <Text style={styles.changeIpBtnText}>Cambiar IP</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#090d16',
    paddingTop: Platform.OS === 'android' ? 28 : 0
  },
  header: {
    height: 48,
    backgroundColor: '#0a0e1a',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14
  },
  headerTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10b981'
  },
  headerTitle: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '800'
  },
  expoBadge: {
    color: '#00e5ff',
    backgroundColor: 'rgba(0, 229, 255, 0.12)',
    borderColor: 'rgba(0, 229, 255, 0.3)',
    borderWidth: 1,
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  headerBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8
  },
  headerBtnText: {
    color: '#cbd5e1',
    fontSize: 12,
    fontWeight: '600'
  },
  configBar: {
    backgroundColor: '#0d1322',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0, 229, 255, 0.25)',
    padding: 12
  },
  configLabel: {
    color: '#94a3b8',
    fontSize: 11,
    marginBottom: 6,
    fontWeight: '600'
  },
  configInputRow: {
    flexDirection: 'row',
    gap: 8
  },
  configInput: {
    flex: 1,
    backgroundColor: '#040711',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    borderRadius: 8,
    color: '#fff',
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13
  },
  saveBtn: {
    backgroundColor: '#00e5ff',
    paddingHorizontal: 14,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center'
  },
  saveBtnText: {
    color: '#000',
    fontSize: 12,
    fontWeight: '800'
  },
  webviewWrapper: {
    flex: 1,
    backgroundColor: '#090d16'
  },
  webview: {
    flex: 1,
    backgroundColor: '#090d16'
  },
  centerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#090d16',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20
  },
  loadingText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
    marginTop: 14
  },
  loadingSubtext: {
    color: '#64748b',
    fontSize: 12,
    marginTop: 4
  },
  errorOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#090d16',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24
  },
  errorEmoji: {
    fontSize: 48,
    marginBottom: 12
  },
  errorTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 8,
    textAlign: 'center'
  },
  errorDesc: {
    color: '#94a3b8',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 14
  },
  checklist: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 12,
    padding: 14,
    width: '100%',
    marginBottom: 20,
    gap: 8
  },
  checkItem: {
    color: '#cbd5e1',
    fontSize: 12,
    lineHeight: 16
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10
  },
  retryBtn: {
    backgroundColor: '#00e5ff',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10
  },
  retryBtnText: {
    color: '#000',
    fontWeight: '800',
    fontSize: 13
  },
  changeIpBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10
  },
  changeIpBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 13
  }
})
