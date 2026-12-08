import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { registerBackgroundSync } from '../services/backgroundSync';
import {
  ACTION_COMPLETE,
  ACTION_SNOOZE,
  configureForegroundPresentation,
  setupNotificationCategories,
  setupNotificationChannels,
} from '../services/notifications/expoGateway';
import { AppProvider, useApp } from '../state/AppContext';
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

/**
 * Gestiona toques y botones de las notificaciones (también si la app estaba
 * cerrada: `useLastNotificationResponse` entrega la respuesta que la abrió).
 */
function NotificationResponder() {
  const { container } = useApp();
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef(new Set<string>());

  useEffect(() => {
    if (!response) return;
    const key = `${response.notification.request.identifier}|${response.actionIdentifier}|${response.notification.date}`;
    if (handled.current.has(key)) return;
    handled.current.add(key);
    const data = response.notification.request.content.data as { reminderId?: string; date?: string } | undefined;
    const id = data?.reminderId;
    if (!id) return;
    const { service } = container;
    (async () => {
      try {
        if (response.actionIdentifier === ACTION_COMPLETE) {
          const r = await service.getReminder(id);
          // Solo completa si la notificación corresponde a la aparición pendiente actual.
          if (r.status === 'pending' && (!data?.date || data.date === r.date)) await service.completeReminder(id);
          await Notifications.dismissNotificationAsync(response.notification.request.identifier).catch(() => undefined);
        } else if (response.actionIdentifier === ACTION_SNOOZE) {
          await service.snoozeReminder(id, 10);
          await Notifications.dismissNotificationAsync(response.notification.request.identifier).catch(() => undefined);
        } else {
          router.push(`/reminder/${id}`);
        }
      } catch (e) {
        reportError(e, 'notification-response');
      }
    })();
  }, [response, container]);
  return null;
}
