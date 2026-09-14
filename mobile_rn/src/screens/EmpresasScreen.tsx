import React, { useState } from 'react'
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  TextInput, Modal, ScrollView, ActivityIndicator,
  RefreshControl, Alert, KeyboardAvoidingView, Platform
} from 'react-native'
import { Colors, Radius } from '../theme/colors'
import { useAuth } from '../context/AuthContext'
import { useEmpresas, type Empresa } from '../context/EmpresasContext'

// ── Helpers de categoría ───────────────────────────────────────────────────────
const CAT_COLORS: Record<string, string> = {
  'Sociedad': '#0055ff',
  'Persona Natural Obligada': '#00aaff',
  'Persona Natural No Obligada': '#22c55e',
  'Contribuyente Especial': '#f59e0b',
  'Persona Natural con Negocio': '#00aaff',
  'Persona Jurídica': '#0055ff',
  'Gran Contribuyente': '#f59e0b',
}

function getCatColor(cat: string) {
  return CAT_COLORS[cat] || '#8b5cf6'
}

const ESTADO_COLORS: Record<string, string> = {
  'Al día': '#22c55e',
  'Pendiente': '#f59e0b',
  'Urgente': '#ff003c',
  'Inactivo': '#6b7280',
}

function getSaludColor(salud: number) {
  if (salud > 70) return '#22c55e'
  if (salud > 50) return '#f59e0b'
  return '#ff003c'
}

// ── Tarjeta de empresa ─────────────────────────────────────────────────────────
function EmpresaCard({ empresa, onPress }: { empresa: Empresa; onPress: () => void }) {
  const catColor = getCatColor(empresa.categoriaNegocio)
  const estadoColor = ESTADO_COLORS[empresa.estado] || '#6b7280'
  const saludColor = getSaludColor(empresa.salud)

  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.85}>
      <View style={styles.cardHeader}>
        <View style={[styles.avatar, { backgroundColor: `${catColor}18`, borderColor: `${catColor}40` }]}>
          <Text style={[styles.avatarText, { color: catColor }]}>
            {empresa.nombre.charAt(0).toUpperCase()}
          </Text>
        </View>
        <View style={styles.cardInfo}>
          <Text style={styles.cardName} numberOfLines={1}>{empresa.nombre}</Text>
          <Text style={styles.cardRuc}>RUC: {empresa.ruc}</Text>
        </View>
        <View style={[styles.estadoBadge, { backgroundColor: `${estadoColor}18`, borderColor: `${estadoColor}40` }]}>
          <Text style={[styles.estadoText, { color: estadoColor }]}>{empresa.estado}</Text>
        </View>
      </View>
      {/* Barra de salud */}
      <View style={styles.saludRow}>
        <Text style={styles.saludLabel}>Salud fiscal</Text>
        <Text style={[styles.saludValue, { color: saludColor }]}>{empresa.salud}%</Text>
      </View>
      <View style={styles.saludBar}>
        <View style={[styles.saludFill, { width: `${empresa.salud}%`, backgroundColor: saludColor }]} />
      </View>
      {/* Footer */}
      <View style={styles.cardFooter}>
        <Text style={styles.cardFooterText}>📍 {empresa.ciudad || '—'}</Text>
        <Text style={styles.cardFooterText}>👤 {empresa.responsable || '—'}</Text>
        <Text style={[styles.cardFooterText, { color: catColor }]}>{empresa.categoriaNegocio}</Text>
      </View>
    </TouchableOpacity>
  )
}

// ── Modal de formulario ────────────────────────────────────────────────────────
function FormModal({
  visible, onClose, onSave, empresa
}: {
  visible: boolean
  onClose: () => void
  onSave: (data: Partial<Empresa>) => Promise<void>
  empresa?: Empresa
}) {
  const [nombre, setNombre] = useState(empresa?.nombre || '')
  const [ruc, setRuc] = useState(empresa?.ruc || '')
  const [responsable, setResponsable] = useState(empresa?.responsable || '')
  const [ciudad, setCiudad] = useState(empresa?.ciudad || '')
  const [email, setEmail] = useState(empresa?.email || '')
  const [telefono, setTelefono] = useState(empresa?.telefono || '')
  const [sector, setSector] = useState(empresa?.sector || '')
  const [categoriaNegocio, setCategoriaNegocio] = useState(empresa?.categoriaNegocio || 'Sociedad')
  const [regimen, setRegimen] = useState(empresa?.regimen || 'Régimen General')
  const [saving, setSaving] = useState(false)

  const categorias = [
    'Sociedad', 'Persona Natural Obligada', 'Persona Natural No Obligada',
    'Contribuyente Especial', 'Persona Jurídica', 'Gran Contribuyente'
  ]
  const regimenes = ['Régimen General', 'Régimen Simplificado (RISE)', 'Contribuyente Especial']

  const handleSave = async () => {
    if (!nombre.trim() || !ruc.trim()) {
      Alert.alert('Campos requeridos', 'El nombre y el RUC/ID fiscal son obligatorios.')
      return
    }
    setSaving(true)
    try {
      await onSave({
        nombre: nombre.trim(),
        ruc: ruc.trim(),
        responsable: responsable.trim(),
        ciudad: ciudad.trim(),
        email: email.trim(),
        telefono: telefono.trim(),
        sector: sector.trim(),
        categoriaNegocio,
        regimen,
        obligadoContabilidad: true,
        estado: empresa?.estado || 'Al día',
        salud: empresa?.salud ?? 100,
        pendientes: empresa?.pendientes ?? 0,
        completados: empresa?.completados ?? 0,
        ultimaActividad: 'Ahora',
        fechaInicio: empresa?.fechaInicio || new Date().toISOString().split('T')[0],
        tipo: empresa?.tipo || 'S.A.',
      })
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const inputStyle = (val: string) => [styles.fInput, val ? styles.fInputFilled : {}]

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.modalContainer} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.modalHeader}>
          <Text style={styles.modalTitle}>{empresa ? '✏️ Editar Empresa' : '➕ Nueva Empresa'}</Text>
          <TouchableOpacity onPress={onClose} style={styles.modalClose}>
            <Text style={styles.modalCloseText}>✕</Text>
          </TouchableOpacity>
        </View>
        <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
          <Text style={styles.fLabel}>Nombre completo *</Text>
          <TextInput style={inputStyle(nombre)} value={nombre} onChangeText={setNombre}
            placeholder="Empresa S.A." placeholderTextColor={Colors.textMuted} />

          <Text style={styles.fLabel}>RUC / ID Fiscal *</Text>
          <TextInput style={inputStyle(ruc)} value={ruc} onChangeText={setRuc}
            placeholder="1234567890001" placeholderTextColor={Colors.textMuted} keyboardType="numeric" maxLength={13} />

          <Text style={styles.fLabel}>Representante legal</Text>
          <TextInput style={inputStyle(responsable)} value={responsable} onChangeText={setResponsable}
            placeholder="Nombre del representante" placeholderTextColor={Colors.textMuted} />

          <Text style={styles.fLabel}>Ciudad</Text>
          <TextInput style={inputStyle(ciudad)} value={ciudad} onChangeText={setCiudad}
            placeholder="Quito" placeholderTextColor={Colors.textMuted} />

          <Text style={styles.fLabel}>Email</Text>
          <TextInput style={inputStyle(email)} value={email} onChangeText={setEmail}
            placeholder="empresa@mail.com" placeholderTextColor={Colors.textMuted} keyboardType="email-address" autoCapitalize="none" />

          <Text style={styles.fLabel}>Teléfono</Text>
          <TextInput style={inputStyle(telefono)} value={telefono} onChangeText={setTelefono}
            placeholder="0999999999" placeholderTextColor={Colors.textMuted} keyboardType="phone-pad" />

          <Text style={styles.fLabel}>Actividad económica</Text>
          <TextInput style={inputStyle(sector)} value={sector} onChangeText={setSector}
            placeholder="Servicios contables" placeholderTextColor={Colors.textMuted} />

          <Text style={styles.fLabel}>Tipo de contribuyente</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}>
            {categorias.map(cat => (
              <TouchableOpacity
                key={cat}
                style={[styles.chip, categoriaNegocio === cat && { backgroundColor: `${getCatColor(cat)}20`, borderColor: getCatColor(cat) }]}
                onPress={() => setCategoriaNegocio(cat)}
              >
                <Text style={[styles.chipText, categoriaNegocio === cat && { color: getCatColor(cat) }]}>{cat}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={styles.fLabel}>Régimen tributario</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}>
            {regimenes.map(r => (
              <TouchableOpacity
                key={r}
                style={[styles.chip, regimen === r && styles.chipActive]}
                onPress={() => setRegimen(r)}
              >
                <Text style={[styles.chipText, regimen === r && { color: Colors.accent }]}>{r}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <View style={{ height: 20 }} />
          <TouchableOpacity style={styles.saveBtn} onPress={handleSave} disabled={saving} activeOpacity={0.85}>
            {saving
              ? <ActivityIndicator color="#000" />
              : <Text style={styles.saveBtnText}>{empresa ? 'Guardar cambios' : 'Registrar empresa'}</Text>
            }
          </TouchableOpacity>
          <View style={{ height: 40 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  )
}

// ── Pantalla principal de Empresas ─────────────────────────────────────────────
export default function EmpresasScreen() {
  const { isJefe } = useAuth()
  const { empresas, isLoading, addEmpresa, updateEmpresa, removeEmpresa, refetch } = useEmpresas()
  const [busqueda, setBusqueda] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editingEmpresa, setEditingEmpresa] = useState<Empresa | undefined>()
  const [selectedEmpresa, setSelectedEmpresa] = useState<Empresa | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const filtradas = empresas.filter(e =>
    e.nombre.toLowerCase().includes(busqueda.toLowerCase()) ||
    e.ruc.includes(busqueda)
  )

  const onRefresh = async () => {
    setRefreshing(true)
    await refetch()
    setRefreshing(false)
  }

  const handleSave = async (data: Partial<Empresa>) => {
    if (editingEmpresa) {
      await updateEmpresa({ ...editingEmpresa, ...data })
    } else {
      await addEmpresa(data as Omit<Empresa, 'id'>)
    }
    setEditingEmpresa(undefined)
  }

  const handleDelete = (empresa: Empresa) => {
    Alert.alert(
      'Eliminar empresa',
      `¿Eliminar "${empresa.nombre}"? Esta acción no se puede deshacer.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar', style: 'destructive',
          onPress: () => {
            removeEmpresa(empresa.id)
            setSelectedEmpresa(null)
          }
        }
      ]
    )
  }

  return (
    <View style={styles.screen}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Empresas</Text>
          <Text style={styles.headerSub}>{filtradas.length} de {empresas.length} registros</Text>
        </View>
        <TouchableOpacity
          style={styles.addBtn}
          onPress={() => { setEditingEmpresa(undefined); setShowForm(true) }}
          activeOpacity={0.85}
        >
          <Text style={styles.addBtnText}>+ Nueva</Text>
        </TouchableOpacity>
      </View>

      {/* Buscador */}
      <View style={styles.searchRow}>
        <Text style={styles.searchIcon}>🔍</Text>
        <TextInput
          style={styles.searchInput}
          value={busqueda}
          onChangeText={setBusqueda}
          placeholder="Buscar empresa o RUC..."
          placeholderTextColor={Colors.textMuted}
        />
        {busqueda.length > 0 && (
          <TouchableOpacity onPress={() => setBusqueda('')}>
            <Text style={{ color: Colors.textMuted, paddingHorizontal: 8 }}>✕</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Lista */}
      {isLoading && empresas.length === 0 ? (
        <View style={styles.emptyCenter}>
          <ActivityIndicator size="large" color={Colors.accent} />
          <Text style={styles.emptyText}>Cargando empresas...</Text>
        </View>
      ) : (
        <FlatList
          data={filtradas}
          keyExtractor={item => String(item.id)}
          renderItem={({ item }) => (
            <EmpresaCard
              empresa={item}
              onPress={() => setSelectedEmpresa(item)}
            />
          )}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 100 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}
          ListEmptyComponent={
            <View style={styles.emptyCenter}>
              <Text style={styles.emptyIcon}>🏢</Text>
              <Text style={styles.emptyTitle}>{busqueda ? 'Sin resultados' : 'Sin empresas'}</Text>
              <Text style={styles.emptyText}>
                {busqueda
                  ? `No hay empresas que coincidan con "${busqueda}"`
                  : 'Toca "+ Nueva" para registrar tu primera empresa'}
              </Text>
            </View>
          }
        />
      )}

      {/* Modal detalle empresa */}
      <Modal visible={!!selectedEmpresa} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setSelectedEmpresa(null)}>
        {selectedEmpresa && (
          <View style={styles.detailContainer}>
            <View style={styles.detailHeader}>
              <View style={[styles.detailAvatar, { backgroundColor: `${getCatColor(selectedEmpresa.categoriaNegocio)}18` }]}>
                <Text style={[styles.detailAvatarText, { color: getCatColor(selectedEmpresa.categoriaNegocio) }]}>
                  {selectedEmpresa.nombre.charAt(0)}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.detailName}>{selectedEmpresa.nombre}</Text>
                <Text style={styles.detailRuc}>RUC: {selectedEmpresa.ruc}</Text>
              </View>
              <TouchableOpacity onPress={() => setSelectedEmpresa(null)}>
                <Text style={{ color: Colors.textMuted, fontSize: 20, padding: 8 }}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={{ padding: 20 }}>
              {/* Stats */}
              <View style={styles.statsRow}>
                <View style={[styles.statCard, { borderColor: `${getSaludColor(selectedEmpresa.salud)}30` }]}>
                  <Text style={[styles.statValue, { color: getSaludColor(selectedEmpresa.salud) }]}>{selectedEmpresa.salud}%</Text>
                  <Text style={styles.statLabel}>Salud</Text>
                </View>
                <View style={[styles.statCard, { borderColor: 'rgba(245,158,11,0.3)' }]}>
                  <Text style={[styles.statValue, { color: '#f59e0b' }]}>{selectedEmpresa.pendientes}</Text>
                  <Text style={styles.statLabel}>Pendientes</Text>
                </View>
                <View style={[styles.statCard, { borderColor: 'rgba(34,197,94,0.3)' }]}>
                  <Text style={[styles.statValue, { color: '#22c55e' }]}>{selectedEmpresa.completados}</Text>
                  <Text style={styles.statLabel}>Completados</Text>
                </View>
              </View>

              {/* Info */}
              {[
                { label: '📍 Ciudad', value: selectedEmpresa.ciudad },
                { label: '👤 Representante', value: selectedEmpresa.responsable },
                { label: '✉️ Email', value: selectedEmpresa.email },
                { label: '📞 Teléfono', value: selectedEmpresa.telefono },
                { label: '🏭 Actividad', value: selectedEmpresa.sector },
                { label: '📋 Régimen', value: selectedEmpresa.regimen },
                { label: '🏷️ Categoría', value: selectedEmpresa.categoriaNegocio },
                { label: '📅 Última actividad', value: selectedEmpresa.ultimaActividad },
              ].map((row, i) => row.value ? (
                <View key={i} style={styles.infoRow}>
                  <Text style={styles.infoLabel}>{row.label}</Text>
                  <Text style={styles.infoValue}>{row.value}</Text>
                </View>
              ) : null)}

              {/* Acciones */}
              <View style={{ marginTop: 24, gap: 10 }}>
                {selectedEmpresa.is_locked !== 1 && (
                  <TouchableOpacity
                    style={styles.editBtn}
                    onPress={() => { setEditingEmpresa(selectedEmpresa); setSelectedEmpresa(null); setShowForm(true) }}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.editBtnText}>✏️ Editar empresa</Text>
                  </TouchableOpacity>
                )}
                {isJefe && selectedEmpresa.is_locked !== 1 && (
                  <TouchableOpacity style={styles.deleteBtn} onPress={() => handleDelete(selectedEmpresa)} activeOpacity={0.85}>
                    <Text style={styles.deleteBtnText}>🗑️ Eliminar empresa</Text>
                  </TouchableOpacity>
                )}
                {selectedEmpresa.is_locked === 1 && (
                  <View style={styles.lockedBanner}>
                    <Text style={styles.lockedText}>🔒 Esta empresa está bloqueada. Solo el Jefe puede desbloquearla desde el desktop.</Text>
                  </View>
                )}
              </View>
            </ScrollView>
          </View>
        )}
      </Modal>

      {/* Formulario nueva/editar */}
      <FormModal
        visible={showForm}
        onClose={() => { setShowForm(false); setEditingEmpresa(undefined) }}
        onSave={handleSave}
        empresa={editingEmpresa}
      />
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
  addBtn: {
    backgroundColor: Colors.accent, borderRadius: Radius.md,
    paddingHorizontal: 18, paddingVertical: 10,
  },
  addBtnText: { color: '#000', fontWeight: '800', fontSize: 14 },
  searchRow: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.bgCard, borderRadius: Radius.md, marginHorizontal: 16, marginBottom: 12,
    borderWidth: 1, borderColor: Colors.border, paddingHorizontal: 12,
  },
  searchIcon: { fontSize: 16, marginRight: 8 },
  searchInput: { flex: 1, color: Colors.textPrimary, fontSize: 14, paddingVertical: 12 },
  card: {
    backgroundColor: Colors.bgCard, borderRadius: Radius.lg, padding: 16,
    marginBottom: 12, borderWidth: 1, borderColor: Colors.borderSubtle,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  avatar: {
    width: 44, height: 44, borderRadius: 12, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center', marginRight: 12,
  },
  avatarText: { fontSize: 18, fontWeight: '800' },
  cardInfo: { flex: 1 },
  cardName: { color: Colors.textPrimary, fontSize: 15, fontWeight: '700', marginBottom: 2 },
  cardRuc: { color: Colors.textMuted, fontSize: 11 },
  estadoBadge: {
    borderRadius: Radius.sm, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1,
  },
  estadoText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  saludRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  saludLabel: { fontSize: 11, color: Colors.textMuted },
  saludValue: { fontSize: 11, fontWeight: '700' },
  saludBar: { height: 4, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 99, marginBottom: 12, overflow: 'hidden' },
  saludFill: { height: 4, borderRadius: 99 },
  cardFooter: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cardFooterText: { fontSize: 11, color: Colors.textMuted },
  emptyCenter: { alignItems: 'center', paddingTop: 60, paddingHorizontal: 40 },
  emptyIcon: { fontSize: 48, marginBottom: 16 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: Colors.textPrimary, marginBottom: 8 },
  emptyText: { fontSize: 13, color: Colors.textSecondary, textAlign: 'center', lineHeight: 20 },
  // Form Modal
  modalContainer: { flex: 1, backgroundColor: Colors.bgCard },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.borderSubtle,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: Colors.textPrimary },
  modalClose: { padding: 4 },
  modalCloseText: { color: Colors.textMuted, fontSize: 18 },
  modalBody: { flex: 1, padding: 20 },
  fLabel: {
    fontSize: 11, fontWeight: '700', color: Colors.textSecondary,
    letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 8, marginTop: 16,
  },
  fInput: {
    backgroundColor: Colors.bgInput, borderWidth: 1, borderColor: Colors.border,
    borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 13,
    color: Colors.textPrimary, fontSize: 15,
  },
  fInputFilled: { borderColor: 'rgba(0,170,255,0.3)' },
  chipsRow: { flexDirection: 'row', marginBottom: 4 },
  chip: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: Radius.round,
    borderWidth: 1, borderColor: Colors.border, marginRight: 8,
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  chipActive: { backgroundColor: Colors.glowBlue, borderColor: Colors.accent },
  chipText: { fontSize: 12, color: Colors.textSecondary, fontWeight: '600' },
  saveBtn: {
    backgroundColor: Colors.accent, borderRadius: Radius.md,
    paddingVertical: 16, alignItems: 'center', marginTop: 8,
  },
  saveBtnText: { color: '#000', fontWeight: '800', fontSize: 16 },
  // Detail modal
  detailContainer: { flex: 1, backgroundColor: Colors.bg },
  detailHeader: {
    flexDirection: 'row', alignItems: 'center',
    padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.borderSubtle,
  },
  detailAvatar: {
    width: 56, height: 56, borderRadius: 16, alignItems: 'center',
    justifyContent: 'center', marginRight: 14,
  },
  detailAvatarText: { fontSize: 24, fontWeight: '900' },
  detailName: { fontSize: 18, fontWeight: '800', color: Colors.textPrimary, marginBottom: 4 },
  detailRuc: { fontSize: 12, color: Colors.textMuted },
  statsRow: { flexDirection: 'row', gap: 12, marginBottom: 24 },
  statCard: {
    flex: 1, backgroundColor: Colors.bgCard, borderRadius: Radius.md,
    padding: 14, alignItems: 'center', borderWidth: 1,
  },
  statValue: { fontSize: 26, fontWeight: '800', marginBottom: 4 },
  statLabel: { fontSize: 10, color: Colors.textMuted, fontWeight: '700', textTransform: 'uppercase' },
  infoRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.borderSubtle,
  },
  infoLabel: { fontSize: 13, color: Colors.textSecondary },
  infoValue: { fontSize: 13, color: Colors.textPrimary, fontWeight: '500', maxWidth: '55%', textAlign: 'right' },
  editBtn: {
    backgroundColor: Colors.glowBlue, borderRadius: Radius.md,
    paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: Colors.border,
  },
  editBtnText: { color: Colors.accent, fontWeight: '700', fontSize: 14 },
  deleteBtn: {
    backgroundColor: 'rgba(255,0,60,0.08)', borderRadius: Radius.md,
    paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,0,60,0.2)',
  },
  deleteBtnText: { color: Colors.danger, fontWeight: '700', fontSize: 14 },
  lockedBanner: {
    backgroundColor: 'rgba(255,0,60,0.06)', borderRadius: Radius.md, padding: 14,
    borderWidth: 1, borderColor: 'rgba(255,0,60,0.2)',
  },
  lockedText: { color: Colors.danger, fontSize: 13, lineHeight: 20 },
})
