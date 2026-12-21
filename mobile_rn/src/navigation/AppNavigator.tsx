import React from 'react'
import { NavigationContainer } from '@react-navigation/native'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { View, Text, StyleSheet } from 'react-native'
import { Colors, Radius } from '../theme/colors'

import DashboardScreen from '../screens/DashboardScreen'
import EmpresasScreen from '../screens/EmpresasScreen'
import ArchivosScreen from '../screens/ArchivosScreen'

const Tab = createBottomTabNavigator()

// ── Icono de Tab ───────────────────────────────────────────────────────────────
function TabIcon({ focused, emoji, label }: { focused: boolean; emoji: string; label: string }) {
  return (
    <View style={[styles.tabItem, focused && styles.tabItemActive]}>
      <Text style={[styles.tabEmoji, focused && styles.tabEmojiActive]}>{emoji}</Text>
      <Text style={[styles.tabLabel, focused && styles.tabLabelActive]}>{label}</Text>
      {focused && <View style={styles.tabDot} />}
    </View>
  )
}

export default function AppNavigator() {
  return (
    <NavigationContainer>
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarStyle: styles.tabBar,
          tabBarShowLabel: false,
        }}
      >
        <Tab.Screen
          name="Dashboard"
          component={DashboardScreen}
          options={{
            tabBarIcon: ({ focused }) => (
              <TabIcon focused={focused} emoji="📊" label="Inicio" />
            ),
          }}
        />
        <Tab.Screen
          name="Empresas"
          component={EmpresasScreen}
          options={{
            tabBarIcon: ({ focused }) => (
              <TabIcon focused={focused} emoji="🏢" label="Empresas" />
            ),
          }}
        />
        <Tab.Screen
          name="Archivos"
          component={ArchivosScreen}
          options={{
            tabBarIcon: ({ focused }) => (
              <TabIcon focused={focused} emoji="📁" label="Archivos" />
            ),
          }}
        />
      </Tab.Navigator>
    </NavigationContainer>
  )
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: Colors.bgCard,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
    height: 80,
    paddingTop: 8,
    paddingBottom: 12,
  },
  tabItem: {
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 20,
    paddingVertical: 6,
    borderRadius: Radius.md,
    position: 'relative',
  },
  tabItemActive: {
    backgroundColor: Colors.glowBlue,
  },
  tabEmoji: {
    fontSize: 22,
    opacity: 0.5,
  },
  tabEmojiActive: {
    opacity: 1,
  },
  tabLabel: {
    fontSize: 10,
    color: Colors.textMuted,
    fontWeight: '600',
  },
  tabLabelActive: {
    color: Colors.accent,
  },
  tabDot: {
    position: 'absolute',
    top: -2,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.accent,
  },
})
