import React from 'react'
import {
  View, Text, ScrollView, StyleSheet,
  TouchableOpacity, Alert
} from 'react-native'
import { Colors, Radius } from '../theme/colors'
import { useAuth } from '../context/AuthContext'
import { useEmpresas } from '../context/EmpresasContext'

function StatCard({ icon, label, value, color }: { icon: string; label: string; value: string | number; color: string }) {
  return (
    <View style={[styles.statCard, { borderColor: `${color}30` }]}>
      <Text style={styles.statIcon}>{icon}</Text>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  )
}

function MiniEmpresaCard({ empresa }: { empresa: any }) {
  const saludColor = empresa.salud > 70 ? '#22c55e' : empresa.salud > 50 ? '#f59e0b' : '#ff003c'
  return (
    <View style={styles.miniCard}>
      <View style={styles.miniCardLeft}>
        <View style={[styles.miniAvatar, { backgroundColor: `${saludColor}15` }]}>
          <Text style={[styles.miniAvatarText, { color: saludColor }]}>
            {empresa.nombre.charAt(0)}
          </Text>
        </View>
        <View>
          <Text style={styles.miniName} numberOfLines={1}>{empresa.nombre}</Text>
          <Text style={styles.miniRuc}>{empresa.ruc}</Text>
        </View>
      </View>
      <View style={[styles.saludPill, { backgroundColor: `${saludColor}15` }]}>
        <Text style={[styles.saludPillText, { color: saludColor }]}>{empresa.salud}%</Text>
      </View>
    </View>
  )
}

export default function DashboardScreen() {
  const { currentUser, isJefe, logout } = useAuth()
  const { empresas, lastSynced } = useEmpresas()

  const totalPendientes = empresas.reduce((s, e) => s + (e.pendientes || 0), 0)
  const totalCompletados = empresas.reduce((s, e) => s + (e.completados || 0), 0)
  const promedioSalud = empresas.length
    ? Math.round(empresas.reduce((s, e) => s + e.salud, 0) / empresas.length)
    : 0
  const urgentes = empresas.filter(e => e.estado === 'Urgente').length
  const empresasRecientes = [...empresas].slice(-5).reverse()

  const handleLogout = () => {
    Alert.alert('Cerrar sesión', '¿Estás seguro?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Salir', style: 'destructive', onPress: logout },
    ])
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: 100 }}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarLetter}>
              {(currentUser?.nombre || '?').charAt(0).toUpperCase()}
            </Text>
          </View>
          <View>
            <Text style={styles.greeting}>Buen día 👋</Text>
            <Text style={styles.userName}>{currentUser?.nombre || 'Usuario'}</Text>
            <View style={styles.roleBadge}>
              <Text style={styles.roleText}>
                {isJefe ? '🏢 Jefe del Despacho' : '👤 ' + (currentUser?.cargo || 'Colaborador')}
              </Text>
            </View>
          </View>
        </View>
        <TouchableOpacity onPress={handleLogout} style={styles.logoutBtn}>
          <Text style={styles.logoutText}>⏻</Text>
        </TouchableOpacity>
      </View>

      {/* Código de despacho */}
      {currentUser?.codigoDespacho && (
        <View style={styles.codigoCard}>
          <Text style={styles.codigoLabel}>📡 Código de Despacho</Text>
          <Text style={styles.codigoValue}>{currentUser.codigoDespacho}</Text>
        </View>
      )}

      {/* Stats cards */}
      <View style={styles.statsGrid}>
        <StatCard icon="🏢" label="Empresas" value={empresas.length} color="#00aaff" />
        <StatCard icon="⚠️" label="Pendientes" value={totalPendientes} color="#f59e0b" />
        <StatCard icon="✅" label="Completados" value={totalCompletados} color="#22c55e" />
        <StatCard icon="🚨" label="Urgentes" value={urgentes} color="#ff003c" />
      </View>

      {/* Salud general */}
      {empresas.length > 0 && (
        <View style={styles.saludCard}>
          <View style={styles.saludRow}>
            <Text style={styles.saludTitle}>Salud Fiscal Promedio</Text>
            <Text style={[styles.saludPct, { color: promedioSalud > 70 ? '#22c55e' : promedioSalud > 50 ? '#f59e0b' : '#ff003c' }]}>
              {promedioSalud}%
            </Text>
          </View>
          <View style={styles.saludBarContainer}>
            <View style={[styles.saludBarFill, {
              width: `${promedioSalud}%`,
              backgroundColor: promedioSalud > 70 ? '#22c55e' : promedioSalud > 50 ? '#f59e0b' : '#ff003c'
            }]} />
          </View>
        </View>
      )}

      {/* Empresas recientes */}
      {empresasRecientes.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>📋 Empresas Recientes</Text>
          {empresasRecientes.map(e => (
            <MiniEmpresaCard key={e.id} empresa={e} />
          ))}
        </View>
      )}

      {/* Última sincronización */}
      {lastSynced && (
        <Text style={styles.syncText}>
          🔄 Última sync: {lastSynced.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}
        </Text>
      )}

      {/* Tips */}
      <View style={styles.tipCard}>
        <Text style={styles.tipTitle}>💡 Acciones rápidas</Text>
        {!isJefe ? (
          <Text style={styles.tipText}>
            Como empleado, puedes crear y editar empresas en el módulo "Empresas". Los cambios se sincronizan automáticamente con el Jefe.
          </Text>
        ) : (
          <Text style={styles.tipText}>
            Gestiona tu equipo y empresas desde aquí. Los empleados conectados pueden ver y editar datos en tiempo real.
          </Text>
        )}
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: 20, paddingTop: 60,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatarCircle: {
    width: 52, height: 52, borderRadius: 16, backgroundColor: Colors.glowBlue,
    borderWidth: 1, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center',
  },
  avatarLetter: { fontSize: 22, fontWeight: '800', color: Colors.accent },
  greeting: { fontSize: 12, color: Colors.textMuted, marginBottom: 2 },
  userName: { fontSize: 17, fontWeight: '800', color: Colors.textPrimary, marginBottom: 4 },
  roleBadge: {
    backgroundColor: Colors.glowBlue, borderRadius: Radius.round,
    paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start',
    borderWidth: 1, borderColor: Colors.border,
  },
  roleText: { fontSize: 10, color: Colors.accent, fontWeight: '700' },
  logoutBtn: {
    width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(255,0,60,0.1)',
    alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,0,60,0.2)',
  },
  logoutText: { fontSize: 18 },
  codigoCard: {
    backgroundColor: Colors.bgCard, borderRadius: Radius.md, marginHorizontal: 20,
    marginBottom: 20, padding: 14, borderWidth: 1, borderColor: Colors.border,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
  },
  codigoLabel: { fontSize: 12, color: Colors.textMuted },
  codigoValue: { fontSize: 14, fontWeight: '800', color: Colors.accent, letterSpacing: 1 },
  statsGrid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 12,
    paddingHorizontal: 20, marginBottom: 16,
  },
  statCard: {
    width: '47%', backgroundColor: Colors.bgCard, borderRadius: Radius.lg,
    padding: 18, alignItems: 'center', borderWidth: 1,
  },
  statIcon: { fontSize: 24, marginBottom: 8 },
  statValue: { fontSize: 28, fontWeight: '900', marginBottom: 4 },
  statLabel: { fontSize: 11, color: Colors.textMuted, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  saludCard: {
    backgroundColor: Colors.bgCard, borderRadius: Radius.md, marginHorizontal: 20,
    marginBottom: 16, padding: 18, borderWidth: 1, borderColor: Colors.border,
  },
  saludRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  saludTitle: { fontSize: 14, fontWeight: '700', color: Colors.textPrimary },
  saludPct: { fontSize: 18, fontWeight: '900' },
  saludBarContainer: { height: 8, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 99, overflow: 'hidden' },
  saludBarFill: { height: 8, borderRadius: 99 },
  section: { paddingHorizontal: 20, marginBottom: 16 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: Colors.textSecondary, marginBottom: 12, letterSpacing: 0.3 },
  miniCard: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: Colors.bgCard, borderRadius: Radius.md, padding: 14, marginBottom: 8,
    borderWidth: 1, borderColor: Colors.borderSubtle,
  },
  miniCardLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  miniAvatar: {
    width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
  },
  miniAvatarText: { fontSize: 16, fontWeight: '800' },
  miniName: { fontSize: 13, fontWeight: '700', color: Colors.textPrimary, maxWidth: 180 },
  miniRuc: { fontSize: 11, color: Colors.textMuted },
  saludPill: { borderRadius: Radius.round, paddingHorizontal: 10, paddingVertical: 4 },
  saludPillText: { fontSize: 12, fontWeight: '800' },
  syncText: { textAlign: 'center', color: Colors.textMuted, fontSize: 11, marginBottom: 16 },
  tipCard: {
    backgroundColor: Colors.bgCard, borderRadius: Radius.md, marginHorizontal: 20,
    marginBottom: 20, padding: 18, borderWidth: 1, borderColor: 'rgba(139,92,246,0.2)',
  },
  tipTitle: { fontSize: 14, fontWeight: '700', color: Colors.textPrimary, marginBottom: 8 },
  tipText: { fontSize: 13, color: Colors.textSecondary, lineHeight: 20 },
})
