import { Tabs } from 'expo-router/tabs';
import React from 'react';
import { usePalette } from '../../state/AppContext';
import { OrbitTabBar } from '../../ui/components/OrbitTabBar';

export default function TabsLayout() {
  const p = usePalette();
  return (
    <Tabs
      tabBar={(props) => <OrbitTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        // Transición entre pestañas: desplazamiento lateral suave.
        animation: 'shift',
        sceneStyle: { backgroundColor: p.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Inicio' }} />
      <Tabs.Screen name="calendar" options={{ title: 'Agenda' }} />
      <Tabs.Screen name="assistant" options={{ title: 'Núcleo' }} />
      <Tabs.Screen name="settings" options={{ title: 'Ajustes' }} />
    </Tabs>
  );
}
