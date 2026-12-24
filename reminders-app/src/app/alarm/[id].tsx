/**
 * Alarma a pantalla completa de un recordatorio urgente. Se abre sola si la app
 * está abierta, o al tocar el aviso si estaba cerrada.
 */
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TEST_ALARM_ID } from '../../services/notifications/alarms';
import { startAlarmSound, stopAlarmSound } from '../../services/notifications/alarmSound';
import { useApp, useLiveQuery } from '../../state/AppContext';
import { Core } from '../../ui/components/Core';
import { AppText, Button } from '../../ui/components/primitives';
import { Starfield } from '../../ui/motion';
import { families, spacing } from '../../ui/theme/theme';
import { toUserMessage } from '../../utils/errors';

/** Deja de sonar sola a los 3 minutos (los avisos siguen su propio plan). */
const MAX_RING_MS = 3 * 60_000;

export default function AlarmScreen() {
  const { container, settings, palette: p } = useApp();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id: string; date?: string; time?: string }>();
  const isTest = params.id === TEST_ALARM_ID;
  const { data: reminder, loading } = useLiveQuery(async (c) => (isTest ? null : c.service.getReminder(params.id).catch(() => null)), [params.id]);
  const [blocked, setBlocked] = useState(false);
  const [ringing, setRinging] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const closed = useRef(false);
  const sound = settings.notificationSound;
  const vibration = settings.notificationVibration;

  // Al abrirla desde un aviso ya atendido no debe sonar.
  const stale = !isTest && !loading && (!reminder || reminder.status !== 'pending' || (!!params.date && reminder.date > params.date));

  const ring = useCallback(async () => {
    const ok = await startAlarmSound({ sound, vibration });
    if (closed.current) stopAlarmSound();
    else setBlocked(!ok);
  }, [sound, vibration]);

  useEffect(() => {
    if (loading || stale || !ringing) return;
    closed.current = false;
    const start = setTimeout(ring, 0);
    const end = setTimeout(() => {
      stopAlarmSound();
      setRinging(false);
    }, MAX_RING_MS);
    return () => {
      closed.current = true;
      clearTimeout(start);
      clearTimeout(end);
      stopAlarmSound();
    };
  }, [loading, stale, ringing, ring]);

  const leave = () => {
    closed.current = true;
    stopAlarmSound();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const finish = async (action?: () => Promise<unknown>) => {
    stopAlarmSound();
    setRinging(false);
    if (isTest || stale) return leave();
    setBusy(true);
    setError(null);
    try {
      if (reminder) await container.stopAlarm(reminder.id, params.date || reminder.date, params.time || reminder.time);
      await action?.();
      leave();
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const title = isTest ? 'Prueba de alarma' : (reminder?.title ?? (loading ? '' : 'Este recordatorio ya no existe'));
  const time = params.time || reminder?.time || '';

  return (
    // Un toque en cualquier parte activa el sonido si el navegador lo tenía bloqueado.
    <Pressable
      onPress={() => {
        if (blocked && ringing) ring();
      }}
      accessible={false}
      style={{ flex: 1, backgroundColor: p.bgDeep, paddingTop: insets.top + spacing.lg, paddingBottom: Math.max(insets.bottom, 16) + spacing.md, paddingHorizontal: spacing.xl }}
    >
      <Starfield density={130} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      <AppText variant="tiny" style={{ color: stale ? p.textMuted : p.danger, textAlign: 'center' }}>
        {stale ? 'Alarma atendida' : 'Órbita · Alarma urgente'}
      </AppText>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md }}>
        <Core size={230} state={ringing && !stale ? 'speaking' : 'idle'} level={0} color={p.primary} accent={p.secondary} />
        {!!time && <AppText style={{ fontFamily: families.bold, fontSize: 56, lineHeight: 62, color: p.text }}>{time}</AppText>}
        <AppText variant="title" style={{ textAlign: 'center' }} numberOfLines={4} accessibilityRole="header" accessibilityLiveRegion="assertive">
          {title}
        </AppText>
        {!!reminder?.notes && (
          <AppText color="muted" style={{ textAlign: 'center' }} numberOfLines={5}>
            {reminder.notes}
          </AppText>
        )}
        {blocked && ringing && !stale && (
          <AppText style={{ color: p.secondary, textAlign: 'center' }}>Toca la pantalla para que suene</AppText>
        )}
        {error && <AppText style={{ color: p.danger, textAlign: 'center' }}>{error}</AppText>}
      </View>
      <View style={{ gap: spacing.sm, width: '100%', maxWidth: 480, alignSelf: 'center' }}>
        {!isTest && !stale && reminder && (
          <>
            <Button title="Completar" icon="checkmark" disabled={busy} onPress={() => finish(() => container.service.completeReminder(reminder.id))} />
            <Button title="Posponer 10 min" icon="alarm-outline" variant="secondary" disabled={busy} onPress={() => finish(() => container.service.snoozeReminder(reminder.id, 10))} />
          </>
        )}
        <Button title={stale ? 'Cerrar' : 'Parar alarma'} icon={stale ? 'close' : 'stop'} variant={isTest ? 'primary' : 'ghost'} disabled={busy} onPress={() => finish()} />
      </View>
    </Pressable>
  );
}
