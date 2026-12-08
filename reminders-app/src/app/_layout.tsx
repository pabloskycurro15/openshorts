import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { registerBackgroundSync } from '../services/backgroundSync';
import {
  configureForegroundPresentation,
  setupNotificationCategories,
  setupNotificationChannels,
} from '../services/notifications/expoGateway';
import { AppProvider, useApp } from '../state/AppContext';
import { NotificationResponder } from '../ui/components/NotificationResponder';
import { getContainer, type Container } from '../state/container';
import { reportError, toUserMessage } from '../utils/errors';

async function bootstrap(): Promise<Container> {
  const c = await getContainer();
  configureForegroundPresentation(() => ({ sound: c.getSettings().notificationSound, vibration: c.getSettings().notificationVibration }));
  await Promise.all([setupNotificationChannels(), setupNotificationCategories()]).catch((e) => reportError(e, 'notifications-setup'));
  // Reprograma al iniciar: recupera avisos tras actualizaciones, cambios de zona horaria, etc.
  c.service.syncNotifications();
  registerBackgroundSync();
  return c;
}

export default function RootLayout() {
  const [container, setContainer] = useState<Container | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    bootstrap()
      .then(setContainer)
      .catch((e) => setError(toUserMessage(reportError(e, 'bootstrap'))));
  }, []);

  if (error) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#0A0E17' }}>
        <Text style={{ color: '#fff', fontSize: 18, fontWeight: '700', marginBottom: 8 }}>No se pudo iniciar la app</Text>
        <Text style={{ color: '#A3B0C5', textAlign: 'center' }}>{error}</Text>
      </View>
    );
  }
  if (!container) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0A0E17' }}>
        <ActivityIndicator color="#6C5CE7" />
      </View>
    );
  }
  return (
    <SafeAreaProvider>
      <AppProvider container={container}>
        <ThemedStack />
        <NotificationResponder />
      </AppProvider>
    </SafeAreaProvider>
  );
}

function ThemedStack() {
  const { palette: p } = useApp();
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(p.bg).catch(() => undefined);
  }, [p.bg]);
  return (
    <>
      <StatusBar style={p.dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: p.bg },
          headerTintColor: p.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: p.bg },
          headerBackTitle: 'Atrás',
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="reminder/[id]" options={{ presentation: 'modal', title: 'Recordatorio', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="settings/ai" options={{ title: 'Inteligencia artificial' }} />
        <Stack.Screen name="settings/voice" options={{ title: 'Asistente de voz' }} />
        <Stack.Screen name="settings/notifications" options={{ title: 'Notificaciones' }} />
        <Stack.Screen name="settings/jarvis" options={{ title: 'Integración JARVIS' }} />
        <Stack.Screen name="settings/categories" options={{ title: 'Categorías' }} />
        <Stack.Screen name="settings/about" options={{ title: 'Acerca de' }} />
      </Stack>
    </>
  );
}
