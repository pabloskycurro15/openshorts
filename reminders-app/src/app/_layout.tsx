import { JetBrainsMono_500Medium, JetBrainsMono_700Bold } from '@expo-google-fonts/jetbrains-mono';
import {
  SpaceGrotesk_400Regular,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
  SpaceGrotesk_700Bold,
} from '@expo-google-fonts/space-grotesk';
import { useFonts } from 'expo-font';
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
import { families } from '../ui/theme/theme';
import { NotificationResponder } from '../ui/components/NotificationResponder';
import { NotificationPrompt } from '../ui/components/NotificationPrompt';
import { DialogHost } from '../ui/components/Dialog';
import { CommandPalette } from '../ui/components/CommandPalette';
import { AlarmHost } from '../ui/components/AlarmHost';
import { Welcome } from '../ui/components/Welcome';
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
  // Si una fuente no carga, se sigue con la del sistema (fontError) en lugar de bloquear la app.
  const [fontsLoaded, fontError] = useFonts({
    SpaceGrotesk_400Regular,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
    JetBrainsMono_500Medium,
    JetBrainsMono_700Bold,
  });

  useEffect(() => {
    bootstrap()
      .then(setContainer)
      .catch((e) => setError(toUserMessage(reportError(e, 'bootstrap'))));
  }, []);

  if (error) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#070A12' }}>
        <Text style={{ color: '#E9F1EC', fontSize: 18, fontWeight: '700', marginBottom: 8 }}>No se pudo iniciar la app</Text>
        <Text style={{ color: '#A3B0C5', textAlign: 'center' }}>{error}</Text>
      </View>
    );
  }
  if (!container || (!fontsLoaded && !fontError)) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#070A12' }}>
        <ActivityIndicator color="#34E89E" />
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
  const { palette: p, account } = useApp();
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(p.bg).catch(() => undefined);
  }, [p.bg]);
  if (!account) {
    return (
      <>
        <StatusBar style="light" />
        <Welcome />
      </>
    );
  }
  return (
    <>
      <StatusBar style={p.dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: p.bg },
          headerTintColor: p.text,
          headerTitleStyle: { fontFamily: families.semibold, fontSize: 17 },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: p.bg },
          headerBackTitle: 'Atrás',
          animation: 'slide_from_right',
          animationDuration: 320,
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="reminder/[id]" options={{ presentation: 'modal', title: 'Recordatorio', animation: 'fade_from_bottom' }} />
        <Stack.Screen name="alarm/[id]" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="settings/ai" options={{ title: 'Inteligencia artificial' }} />
        <Stack.Screen name="settings/voice" options={{ title: 'Asistente de voz' }} />
        <Stack.Screen name="settings/notifications" options={{ title: 'Notificaciones' }} />
        <Stack.Screen name="settings/jarvis" options={{ title: 'Integración JARVIS' }} />
        <Stack.Screen name="settings/account" options={{ title: 'Cuenta' }} />
        <Stack.Screen name="settings/categories" options={{ title: 'Categorías' }} />
        <Stack.Screen name="settings/about" options={{ title: 'Acerca de' }} />
        <Stack.Screen name="tools" options={{ title: 'Centro de control' }} />
        <Stack.Screen name="plan" options={{ title: 'Planificar' }} />
        <Stack.Screen name="profiles" options={{ title: 'Perfiles y objetivos' }} />
        <Stack.Screen name="memory" options={{ title: 'Memoria' }} />
        <Stack.Screen name="automations/index" options={{ title: 'Automatizaciones' }} />
        <Stack.Screen name="automations/[id]" options={{ title: 'Regla', presentation: 'modal', animation: 'fade_from_bottom' }} />
        <Stack.Screen name="trips/index" options={{ title: 'Modo viaje' }} />
        <Stack.Screen name="trips/[id]" options={{ title: 'Viaje' }} />
        <Stack.Screen name="scan" options={{ title: 'Escáner de documentos' }} />
        <Stack.Screen name="import" options={{ title: 'Importar' }} />
        <Stack.Screen name="backups" options={{ title: 'Copias de seguridad' }} />
        <Stack.Screen name="shortcuts" options={{ title: 'Comandos y atajos' }} />
      </Stack>
      <NotificationPrompt />
      <CommandPalette />
      <AlarmHost />
      <DialogHost />
    </>
  );
}
