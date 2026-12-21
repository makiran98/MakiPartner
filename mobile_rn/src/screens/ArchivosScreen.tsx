import React, { useState, useEffect } from 'react'
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  TextInput, ActivityIndicator, RefreshControl, Alert,
  Modal, ScrollView
} from 'react-native'
import * as FileSystem from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import { Colors, Radius } from '../theme/colors'
import { useAuth } from '../context/AuthContext'

// ── Tipos ─────────────────────────────────────────────────────────────────────
interface ArchivoItem {
  id: string
  nombre: string
  carpeta: string
  extension: string
  tamanioBytes: number
  fechaCreacion: string
  smartTag?: string
  empresaNombre?: string
  origen: string
}

// ── Helpers ───────────────────────────────────────────────────────────────────
const FIREBASE_BASE = 'https://firestore.googleapis.com/v1/projects/makipartner/databases/(default)/documents'

function formatSize(bytes: number) {
  if (!bytes || bytes === 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1048576).toFixed(1)} MB`
}

const EXT_COLORS: Record<string, { color: string; bg: string }> = {
  pdf: { color: '#ff003c', bg: 'rgba(255,0,60,0.1)' },
  xlsx: { color: '#22c55e', bg: 'rgba(34,197,94,0.1)' },
  xls: { color: '#22c55e', bg: 'rgba(34,197,94,0.1)' },
  docx: { color: '#3b82f6', bg: 'rgba(59,130,246,0.1)' },
  xml: { color: '#00aaff', bg: 'rgba(0,170,255,0.1)' },
}

const TAG_COLORS: Record<string, string> = {
  factura: '#22c55e',
  retencion: '#0055ff',
  comprobante: '#00aaff',
  balance: '#f59e0b',
  conciliacion: '#8b5cf6',
}

const CARPETA_ICONS: Record<string, string> = {
  facturas: '🧾',
  retenciones: '📋',
  extractos: '🏦',
  conciliaciones: '⚖️',
  balances: '📊',
  otros: '📁',
}

// ── Tarjeta de archivo ─────────────────────────────────────────────────────────
function ArchivoCard({ archivo, onDownload }: { archivo: ArchivoItem; onDownload: (a: ArchivoItem) => void }) {
  const ext = archivo.extension?.toLowerCase() || ''
  const extStyle = EXT_COLORS[ext] || { color: '#9ca3af', bg: 'rgba(255,255,255,0.05)' }
  const tagColor = archivo.smartTag ? TAG_COLORS[archivo.smartTag] : null
  const folderIcon = CARPETA_ICONS[archivo.carpeta] || '📁'

  return (
    <View style={styles.card}>
      <View style={styles.cardRow}>
        <View style={[styles.extBadge, { backgroundColor: extStyle.bg }]}>
          <Text style={[styles.extText, { color: extStyle.color }]}>{ext.toUpperCase()}</Text>
        </View>
        <View style={styles.cardInfo}>
          <Text style={styles.cardName} numberOfLines={2}>{archivo.nombre}</Text>
          <View style={styles.cardMeta}>
            <Text style={styles.metaText}>{folderIcon} {archivo.carpeta}</Text>
            <Text style={styles.metaText}>• {formatSize(archivo.tamanioBytes)}</Text>
            {tagColor && (
              <View style={[styles.tagBadge, { backgroundColor: `${tagColor}15`, borderColor: `${tagColor}40` }]}>
                <Text style={[styles.tagText, { color: tagColor }]}>{archivo.smartTag}</Text>
              </View>
            )}
          </View>
          {archivo.empresaNombre && (
            <Text style={styles.empresaName}>🏢 {archivo.empresaNombre}</Text>
          )}
          <Text style={styles.fechaText}>📅 {archivo.fechaCreacion}</Text>
        </View>
        <TouchableOpacity
          style={styles.downloadBtn}
          onPress={() => onDownload(archivo)}
          activeOpacity={0.8}
        >
          <Text style={styles.downloadIcon}>⬇️</Text>
        </TouchableOpacity>
      </View>
    </View>
  )
}

// ── Pantalla principal de Archivos ─────────────────────────────────────────────
export default function ArchivosScreen() {
  const { currentUser, getIdToken } = useAuth()
  const [archivos, setArchivos] = useState<ArchivoItem[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [filtroExt, setFiltroExt] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [downloading, setDownloading] = useState<string | null>(null)
  const [downloadPercent, setDownloadPercent] = useState(0)

  const fetchArchivos = async () => {
    if (!currentUser?.codigoDespacho) return
    setIsLoading(true)
    try {
      const codigo = currentUser.codigoDespacho
      const url = `${FIREBASE_BASE}/despachos/${codigo.toUpperCase().trim().replace(/[^A-Z0-9_-]/g, '_')}/archivos_digitales`
      const token = await getIdToken()
      if (!token) {
        setArchivos([])
        Alert.alert('Sesión vencida', 'Vuelve a iniciar sesión para consultar los archivos del despacho.')
        return
      }
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
      if (res.ok) {
        const data = await res.json()
        const docs = data.documents || []
        const parsed: ArchivoItem[] = docs.map((doc: any) => {
          const f = doc.fields || {}
          return {
            id: doc.name.split('/').pop() || String(Date.now()),
            nombre: f.nombre?.stringValue || 'Sin nombre',
            carpeta: f.carpeta?.stringValue || 'otros',
            extension: f.extension?.stringValue || '',
            tamanioBytes: Number(f.tamanioBytes?.integerValue || f.tamanioBytes?.doubleValue || 0),
            fechaCreacion: f.fechaCreacion?.stringValue || '',
            smartTag: f.smartTag?.stringValue,
            empresaNombre: f.empresaNombre?.stringValue,
            origen: f.origen?.stringValue || 'disco_duro',
          }
        })
        setArchivos(parsed)
      }
    } catch (err) {
      console.warn('[ArchivosScreen] Error:', err)
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    fetchArchivos()
  }, [currentUser?.codigoDespacho])

  const onRefresh = async () => {
    setRefreshing(true)
    await fetchArchivos()
    setRefreshing(false)
  }

  const handleDownload = async (archivo: ArchivoItem) => {
    // En móvil, los archivos se descargan del catálogo de Firebase.
    // Si el Jefe los sincronizó con URLs de descarga, se puede usar FileSystem.
    // Por ahora mostramos info del archivo y opción de solicitar al Jefe.
    Alert.alert(
      `📄 ${archivo.nombre}`,
      `Tamaño: ${formatSize(archivo.tamanioBytes)}\nCarpeta: ${archivo.carpeta}\nOrigen: ${archivo.origen}\n\nEste archivo está en el disco del Jefe. Para descargarlo, asegúrate de estar conectado vía LAN o Puente Digital y solicita la descarga desde el módulo de Archivos del desktop.`,
      [{ text: 'Entendido' }]
    )
  }

  // Agrupar por carpeta
  const carpetas = [...new Set(archivos.map(a => a.carpeta))].sort()
  const extensiones = [...new Set(archivos.map(a => a.extension?.toLowerCase()).filter(Boolean))]

  const filtrados = archivos.filter(a => {
    const matchBusq = !busqueda || a.nombre.toLowerCase().includes(busqueda.toLowerCase())
    const matchExt = !filtroExt || a.extension?.toLowerCase() === filtroExt
    return matchBusq && matchExt
  })

  // Agrupar filtrados por carpeta
  const grouped: Record<string, ArchivoItem[]> = {}
  filtrados.forEach(a => {
    const key = a.carpeta || 'otros'
    if (!grouped[key]) grouped[key] = []
    grouped[key].push(a)
  })

  return (
    <View style={styles.screen}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Archivos</Text>
          <Text style={styles.headerSub}>{archivos.length} archivos indexados</Text>
        </View>
        <TouchableOpacity style={styles.refreshBtn} onPress={onRefresh}>
          <Text style={{ fontSize: 20 }}>🔄</Text>
        </TouchableOpacity>
      </View>

      {/* Buscador */}
      <View style={styles.searchRow}>
        <Text style={styles.searchIcon}>🔍</Text>
        <TextInput
          style={styles.searchInput}
          value={busqueda}
          onChangeText={setBusqueda}
          placeholder="Buscar archivos..."
          placeholderTextColor={Colors.textMuted}
        />
      </View>

      {/* Filtros de extensión */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filtersRow}>
        <TouchableOpacity
          style={[styles.filterChip, !filtroExt && styles.filterChipActive]}
          onPress={() => setFiltroExt(null)}
        >
          <Text style={[styles.filterText, !filtroExt && { color: Colors.accent }]}>Todos</Text>
        </TouchableOpacity>
        {extensiones.map(ext => (
          <TouchableOpacity
            key={ext}
            style={[styles.filterChip, filtroExt === ext && styles.filterChipActive]}
            onPress={() => setFiltroExt(filtroExt === ext ? null : ext)}
          >
            <Text style={[styles.filterText, filtroExt === ext && { color: Colors.accent }]}>
              .{ext.toUpperCase()}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Lista agrupada */}
      {isLoading && archivos.length === 0 ? (
        <View style={styles.emptyCenter}>
          <ActivityIndicator size="large" color={Colors.accent} />
          <Text style={styles.emptyText}>Cargando catálogo de archivos...</Text>
        </View>
      ) : (
        <ScrollView
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}
          contentContainerStyle={{ paddingBottom: 100 }}
        >
          {filtrados.length === 0 ? (
            <View style={styles.emptyCenter}>
              <Text style={styles.emptyIcon}>📂</Text>
              <Text style={styles.emptyTitle}>Sin archivos</Text>
              <Text style={styles.emptyText}>
                El Jefe debe sincronizar los archivos del disco desde el módulo de Archivos en el desktop.
              </Text>
            </View>
          ) : (
            Object.entries(grouped).map(([carpeta, items]) => (
              <View key={carpeta}>
                <View style={styles.groupHeader}>
                  <Text style={styles.groupIcon}>{CARPETA_ICONS[carpeta] || '📁'}</Text>
                  <Text style={styles.groupName}>{carpeta}</Text>
                  <Text style={styles.groupCount}>{items.length}</Text>
                </View>
                {items.map(archivo => (
                  <ArchivoCard key={archivo.id} archivo={archivo} onDownload={handleDownload} />
                ))}
              </View>
            ))
          )}
        </ScrollView>
      )}

      {/* Indicador de descarga */}
      {downloading && (
        <View style={styles.downloadOverlay}>
          <ActivityIndicator color={Colors.accent} />
          <Text style={styles.downloadText}>Preparando descarga... {downloadPercent}%</Text>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg, paddingTop: 56 },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingBottom: 16,
  },
  headerTitle: { fontSize: 24, fontWeight: '800', color: Colors.textPrimary, letterSpacing: -0.5 },
  headerSub: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  refreshBtn: { padding: 8 },
  searchRow: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.bgCard, borderRadius: Radius.md,
    marginHorizontal: 16, marginBottom: 12, borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: 12,
  },
  searchIcon: { fontSize: 16, marginRight: 8 },
  searchInput: { flex: 1, color: Colors.textPrimary, fontSize: 14, paddingVertical: 12 },
  filtersRow: { paddingHorizontal: 16, marginBottom: 12 },
  filterChip: {
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: Radius.round,
    borderWidth: 1, borderColor: Colors.border, marginRight: 8,
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  filterChipActive: { backgroundColor: Colors.glowBlue, borderColor: Colors.accent },
  filterText: { fontSize: 12, color: Colors.textMuted, fontWeight: '600' },
  card: {
    backgroundColor: Colors.bgCard, borderRadius: Radius.md, marginHorizontal: 16,
    marginBottom: 10, borderWidth: 1, borderColor: Colors.borderSubtle,
  },
  cardRow: { flexDirection: 'row', alignItems: 'center', padding: 14 },
  extBadge: {
    width: 46, height: 46, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginRight: 12,
  },
  extText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  cardInfo: { flex: 1 },
  cardName: { color: Colors.textPrimary, fontSize: 13, fontWeight: '600', marginBottom: 6, lineHeight: 18 },
  cardMeta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 4 },
  metaText: { fontSize: 11, color: Colors.textMuted },
  tagBadge: { borderRadius: Radius.sm, paddingHorizontal: 8, paddingVertical: 2, borderWidth: 1 },
  tagText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.5, textTransform: 'uppercase' },
  empresaName: { fontSize: 11, color: Colors.textMuted, marginBottom: 2 },
  fechaText: { fontSize: 11, color: Colors.textMuted },
  downloadBtn: {
    width: 38, height: 38, borderRadius: Radius.sm, backgroundColor: Colors.glowBlue,
    alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Colors.border,
    marginLeft: 8,
  },
  downloadIcon: { fontSize: 18 },
  emptyCenter: { alignItems: 'center', paddingTop: 60, paddingHorizontal: 40 },
  emptyIcon: { fontSize: 48, marginBottom: 16 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: Colors.textPrimary, marginBottom: 8 },
  emptyText: { fontSize: 13, color: Colors.textSecondary, textAlign: 'center', lineHeight: 20 },
  groupHeader: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20,
    paddingVertical: 10, marginTop: 8,
  },
  groupIcon: { fontSize: 16, marginRight: 8 },
  groupName: { fontSize: 13, fontWeight: '700', color: Colors.textSecondary, flex: 1, textTransform: 'capitalize' },
  groupCount: {
    fontSize: 11, color: Colors.accent, backgroundColor: Colors.glowBlue,
    paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.round,
    fontWeight: '700', borderWidth: 1, borderColor: Colors.border,
  },
  downloadOverlay: {
    position: 'absolute', bottom: 90, left: 20, right: 20,
    backgroundColor: Colors.bgCard, borderRadius: Radius.md, padding: 16,
    flexDirection: 'row', alignItems: 'center', gap: 12,
    borderWidth: 1, borderColor: Colors.border,
    shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 20, elevation: 10,
  },
  downloadText: { color: Colors.textPrimary, fontSize: 14, fontWeight: '600' },
})
