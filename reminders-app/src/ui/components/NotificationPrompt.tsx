/**
 * Al abrir la app (o la web instalada como PWA) por primera vez con la cuenta
 * iniciada: pregunta si quieres activar las notificaciones. El permiso del
 * sistema solo se pide al pulsar «Activar» (en iPhone es obligatorio que lo
 * pida un toque del usuario).
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Animated, Modal, View } from 'react-native';
import { requestNotificationPermission } from '../../services/notifications/permissions';
import { enablePush } from '../../services/pwa';
import { useApp } from '../../state/AppContext';
import { useLoop, useSpin } from '../motion';
import { alpha, radius, spacing } from '../theme/theme';
import { AppText, Button } from './primitives';

const DISMISSED_KEY = 'notif-prompt.dismissed';

export function NotificationPrompt() {
  const { container, health, refreshHealth, palette: p } = useApp();
  const [dismissed, setDismissed] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [anim] = useState(() => new Animated.Value(0));
  const spin = useSpin(6000);
  const pulse = useLoop(1800);

  useEffect(() => {
    container.kv.get<boolean>(DISMISSED_KEY).then((v) => setDismissed(!!v));
  }, [container]);

  const visible = dismissed === false && health?.notifications === 'undetermined';
  useEffect(() => {
    if (visible) Animated.spring(anim, { toValue: 1, useNativeDriver: true, friction: 7, tension: 50 }).start();
  }, [visible, anim]);

  const close = async () => {
    await container.kv.set(DISMISSED_KEY, true);
    setDismissed(true);
  };

  const activate = async () => {
    setBusy(true);
    try {
      const ok = await requestNotificationPermission();
      if (ok) {
        await enablePush();
        await container.service.syncNotifications();
      }
    } finally {
      await refreshHealth();
      await close();
      setBusy(false);
    }
  };

  if (!visible) return null;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={close} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: 'rgba(2,4,8,0.78)', alignItems: 'center', justifyContent: 'center', padding: spacing.xl }}>
        <Animated.View
          accessibilityViewIsModal
          style={{
            width: '100%',
            maxWidth: 380,
            borderRadius: radius.xl,
            borderWidth: 1,
            borderColor: alpha(p.primary, 0.35),
            backgroundColor: p.bgDeep,
            padding: spacing.xl,
            alignItems: 'center',
            shadowColor: p.primary,
            shadowOpacity: 0.35,
            shadowRadius: 30,
            opacity: anim,
            transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }],
          }}
        >
          <View style={{ width: 120, height: 120, alignItems: 'center', justifyContent: 'center' }}>
            <Animated.View
              style={{
                position: 'absolute',
                width: 120,
                height: 120,
                borderRadius: 60,
                borderWidth: 1,
                borderStyle: 'dashed',
                borderColor: alpha(p.secondary, 0.6),
                transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
              }}
            >
              <View style={{ position: 'absolute', top: -5, left: 55, width: 10, height: 10, borderRadius: 5, backgroundColor: p.secondary }} />
            </Animated.View>
            <Animated.View
              style={{
                width: 72,
                height: 72,
                borderRadius: 36,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: alpha(p.primary, 0.14),
                transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.06] }) }],
              }}
            >
              <Ionicons name="notifications" size={34} color={p.primary} />
            </Animated.View>
          </View>
          <AppText variant="tiny" color="secondary" style={{ marginTop: spacing.lg }}>
            Señal entrante
          </AppText>
          <AppText variant="h2" style={{ textAlign: 'center', marginTop: 6 }}>
            ¿Quieres activar las notificaciones?
          </AppText>
          <AppText color="muted" style={{ textAlign: 'center', marginTop: spacing.sm }}>
            Te avisaré a la hora de cada recordatorio, aunque tengas la app cerrada.
          </AppText>
          <Button title="Activar" icon="notifications-outline" loading={busy} onPress={activate} style={{ alignSelf: 'stretch', marginTop: spacing.xl }} />
          <Button title="Ahora no" variant="ghost" onPress={close} style={{ alignSelf: 'stretch', marginTop: spacing.sm }} />
        </Animated.View>
      </View>
    </Modal>
  );
}
