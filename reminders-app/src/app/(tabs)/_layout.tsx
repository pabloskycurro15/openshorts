import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router/tabs';
import React from 'react';
import type { ColorValue } from 'react-native';
import { usePalette } from '../../state/AppContext';

type IconName = keyof typeof Ionicons.glyphMap;

function TabIcon({ name, active, color, focused, size }: { name: IconName; active: IconName; color: ColorValue; focused: boolean; size: number }) {
  return <Ionicons name={focused ? active : name} size={size} color={typeof color === 'string' ? color : undefined} />;
}

const icon = (name: IconName, active: IconName) => {
  const Icon = (props: { color: ColorValue; focused: boolean; size: number }) => <TabIcon name={name} active={active} {...props} />;
  Icon.displayName = `TabIcon(${name})`;
  return Icon;
};

export default function TabsLayout() {
  const p = usePalette();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: p.primary,
        tabBarInactiveTintColor: p.textFaint,
        tabBarStyle: { backgroundColor: p.surface, borderTopColor: p.border },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        sceneStyle: { backgroundColor: p.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Inicio', tabBarIcon: icon('home-outline', 'home') }} />
      <Tabs.Screen name="calendar" options={{ title: 'Calendario', tabBarIcon: icon('calendar-outline', 'calendar') }} />
      <Tabs.Screen name="assistant" options={{ title: 'Asistente', tabBarIcon: icon('sparkles-outline', 'sparkles') }} />
      <Tabs.Screen name="settings" options={{ title: 'Ajustes', tabBarIcon: icon('settings-outline', 'settings') }} />
    </Tabs>
  );
}
