import { Tabs } from 'expo-router/tabs';
import React from 'react';
import { usePalette } from '../../state/AppContext';
import { OrbitTabBar, SIDEBAR_WIDTH, useWide } from '../../ui/components/OrbitTabBar';

export default function TabsLayout() {
  const p = usePalette();
  const wide = useWide();
  return (
    <Tabs
      tabBar={(props) => <OrbitTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        // Transición entre pestañas: desplazamiento lateral suave.
        animation: 'shift',
        sceneStyle: { backgroundColor: p.bg, paddingLeft: wide ? SIDEBAR_WIDTH : 0 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Inicio' }} />
      <Tabs.Screen name="calendar" options={{ title: 'Agenda' }} />
      <Tabs.Screen name="assistant" options={{ title: 'Núcleo' }} />
      <Tabs.Screen name="settings" options={{ title: 'Ajustes' }} />
    </Tabs>
  );
}
