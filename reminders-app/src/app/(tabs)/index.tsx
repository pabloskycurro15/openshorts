import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Animated, LayoutAnimation, Platform, Pressable, UIManager, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { categoryMeta } from '../../domain/catalog';
import { toInstant } from '../../domain/dates';
import type { Reminder } from '../../domain/types';
import { requestNotificationPermission, openAppSettings } from '../../services/notifications/permissions';
import { useApp, useLiveQuery } from '../../state/AppContext';
import { AppText, Banner, Card, EmptyState, IconButton, ScalePressable, Screen, SectionHeader } from '../../ui/components/primitives';
import { ReminderItem } from '../../ui/components/ReminderItem';
import { radius, spacing } from '../../ui/theme/theme';
import { reportError } from '../../utils/errors';
import { formatCountdown, formatLongDate, formatRelativeDate, greeting } from '../../utils/format';

if (Platform.OS === 'android') UIManager.setLayoutAnimationEnabledExperimental?.(true);

export default function HomeScreen() {
  const { container, palette: p, health, refreshHealth, settings } = useApp();
  const { data } = useLiveQuery((c) => c.service.getDaySummary());
  const [showDone, setShowDone] = useState(false);
  const [now, setNow] = useState(new Date());
  const insets = useSafeAreaInsets();
  const [fade] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    Animated.timing(fade, { toValue: 1, duration: 350, useNativeDriver: true }).start();
    return () => clearInterval(t);
  }, [fade]);

  const toggle = (r: Reminder, done: boolean) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    (done ? container.service.uncompleteReminder(r.id) : container.service.completeReminder(r.id)).catch((e) => reportError(e, 'home'));
  };
  const open = (r: Reminder) => router.push(`/reminder/${r.id}`);

  const today = data?.today ?? '';
  const next = data?.next;
  const nextCat = next ? categoryMeta(next.category, settings.customCategories) : null;

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <Screen>
        <Animated.View style={{ opacity: fade }}>
          {/* Cabecera */}
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <AppText variant="title" accessibilityRole="header">
                {greeting(now)}
              </AppText>
              <AppText color="muted" style={{ marginTop: 2 }}>
                {today ? formatLongDate(today).replace(/^./, (c) => c.toUpperCase()) : ''}
              </AppText>
            </View>
            <IconButton icon="settings-outline" label="Ajustes" filled onPress={() => router.push('/(tabs)/settings')} />
          </View>

          {Platform.OS === 'web' && (
            <Banner
              tone="warning"
              icon="globe-outline"
              title="Versión web (limitada)"
              text="En el navegador, los avisos solo llegan con esta pestaña abierta. Para avisos con la app cerrada, instala la app en el móvil."
            />
          )}

          {/* Permisos */}
          {health?.notifications === 'undetermined' && (
            <Banner
              icon="notifications-outline"
              title="Activa las notificaciones"
              text="Sin permiso, los recordatorios se guardan pero no recibirás avisos."
              action="Permitir notificaciones"
              onAction={async () => {
                await requestNotificationPermission();
                await refreshHealth();
                container.service.syncNotifications();
              }}
            />
          )}
          {health?.notifications === 'denied' && (
            <Banner tone="danger" title="Notificaciones desactivadas" text="No recibirás avisos. Actívalas en los ajustes del sistema." action="Abrir ajustes del sistema" onAction={openAppSettings} />
          )}

          {/* Resumen (solo contadores, sin estadísticas) */}
          <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg }}>
            <Counter label="Pendientes" value={data?.pendingCount ?? 0} icon="ellipse-outline" color={p.primary} />
            <Counter label="Hoy" value={(data?.todayPending.length ?? 0) + (data?.completedToday.length ?? 0)} icon="today-outline" color="#0EA5E9" />
            <Counter label="Hechas hoy" value={data?.completedCount ?? 0} icon="checkmark-done-outline" color={p.success} />
          </View>

          {/* Próximo recordatorio */}
          <Card
            onPress={next ? () => open(next) : undefined}
            accessibilityLabel={next ? `Próximo recordatorio: ${next.title}, ${formatRelativeDate(next.date, today)} a las ${next.time}` : undefined}
            style={{ marginTop: spacing.lg, backgroundColor: p.primary, borderColor: p.primary, overflow: 'hidden' }}
          >
            <View style={{ position: 'absolute', right: -30, top: -30, width: 140, height: 140, borderRadius: 70, backgroundColor: 'rgba(255,255,255,0.10)' }} />
            <View style={{ position: 'absolute', right: 40, bottom: -50, width: 100, height: 100, borderRadius: 50, backgroundColor: 'rgba(255,255,255,0.07)' }} />
            <AppText variant="tiny" style={{ color: p.onPrimary, opacity: 0.8 }}>
              PRÓXIMO RECORDATORIO{next ? ` · ${formatCountdown(toInstant(next.date, next.time), now).toUpperCase()}` : ''}
            </AppText>
            {next ? (
              <>
                <AppText variant="h2" style={{ color: p.onPrimary, marginTop: 6 }} numberOfLines={2}>
                  {next.title}
                </AppText>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
                  <Ionicons name="time-outline" size={15} color={p.onPrimary} />
                  <AppText style={{ color: p.onPrimary }}>
                    {formatRelativeDate(next.date, today).replace(/^./, (c) => c.toUpperCase())} · {next.time}
                  </AppText>
                  {nextCat && <AppText style={{ color: p.onPrimary, opacity: 0.8 }}>· {nextCat.label}</AppText>}
                </View>
              </>
            ) : (
              <AppText variant="h3" style={{ color: p.onPrimary, marginTop: 6 }}>
                No tienes recordatorios próximos
              </AppText>
            )}
          </Card>

          {/* Accesos rápidos */}
          <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }}>
            <Quick icon="add-circle-outline" label="Nuevo" onPress={() => router.push('/reminder/new')} />
            <Quick icon="calendar-outline" label="Calendario" onPress={() => router.push('/(tabs)/calendar')} />
            <Quick icon="sparkles-outline" label="Asistente" onPress={() => router.push('/(tabs)/assistant')} />
          </View>

          {/* Listas */}
          {!!data?.overdue.length && (
            <>
              <SectionHeader title="Vencidos" count={data.overdue.length} />
              {data.overdue.map((r) => (
                <ReminderItem key={r.id} reminder={r} today={today} showDate overdue onPress={() => open(r)} onToggle={() => toggle(r, false)} />
              ))}
            </>
          )}

          <SectionHeader title="Hoy" count={data?.todayPending.length ?? 0} action="Añadir" onAction={() => router.push({ pathname: '/reminder/[id]', params: { id: 'new', date: today } })} />
          {data && data.todayPending.length === 0 ? (
            <Card>
              <EmptyState icon="sunny-outline" title="Nada pendiente para hoy" subtitle="Crea un recordatorio o pídeselo al asistente: «Recuérdame estudiar a las seis»." />
            </Card>
          ) : (
            data?.todayPending.map((r) => (
              <ReminderItem key={r.id} reminder={r} today={today} overdue={toInstant(r.date, r.time) < now} onPress={() => open(r)} onToggle={() => toggle(r, false)} />
            ))
          )}

          {!!data?.upcoming.length && (
            <>
              <SectionHeader title="Próximos 7 días" count={data.upcoming.length} />
              {data.upcoming.slice(0, 8).map((r) => (
                <ReminderItem key={r.id} reminder={r} today={today} showDate onPress={() => open(r)} onToggle={() => toggle(r, false)} />
              ))}
            </>
          )}

          {!!data?.completedToday.length && (
            <>
              <SectionHeader
                title="Completadas hoy"
                count={data.completedToday.length}
                action={showDone ? 'Ocultar' : 'Mostrar'}
                onAction={() => {
                  LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                  setShowDone((v) => !v);
                }}
              />
              {showDone &&
                data.completedToday.map((o) => (
                  <ReminderItem key={`${o.reminder.id}-${o.date}`} reminder={{ ...o.reminder, date: o.date }} today={today} completed onPress={() => open(o.reminder)} onToggle={() => toggle(o.reminder, true)} />
                ))}
            </>
          )}
        </Animated.View>
      </Screen>

      {/* Botón destacado del asistente de voz */}
      <View style={{ position: 'absolute', right: spacing.lg, bottom: spacing.lg + Math.max(insets.bottom - 40, 0), alignItems: 'center', gap: spacing.sm }}>
        <ScalePressable
          onPress={() => router.push('/reminder/new')}
          accessibilityRole="button"
          accessibilityLabel="Crear recordatorio"
          style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name="add" size={26} color={p.primary} />
        </ScalePressable>
        <ScalePressable
          onPress={() => router.push({ pathname: '/(tabs)/assistant', params: { listen: String(Date.now()) } })}
          accessibilityRole="button"
          accessibilityLabel="Hablar con el asistente de voz"
          style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: p.primary, alignItems: 'center', justifyContent: 'center', shadowColor: p.primary, shadowOpacity: 0.45, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 8 }}
        >
          <Ionicons name="mic" size={28} color={p.onPrimary} />
        </ScalePressable>
      </View>
    </View>
  );
}

function Counter({ label, value, icon, color }: { label: string; value: number; icon: keyof typeof Ionicons.glyphMap; color: string }) {
  const { palette: p } = useApp();
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={{ flex: 1, backgroundColor: p.surface, borderRadius: radius.md, padding: spacing.md, borderWidth: 1, borderColor: p.border }}>
      <Ionicons name={icon} size={16} color={color} />
      <AppText variant="h2" style={{ marginTop: 4 }}>
        {value}
      </AppText>
      <AppText variant="small" color="muted">
        {label}
      </AppText>
    </View>
  );
}

function Quick({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  const { palette: p } = useApp();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 4, paddingVertical: spacing.md, borderRadius: radius.md, backgroundColor: pressed ? p.primarySoft : p.surface, borderWidth: 1, borderColor: p.border })}
    >
      <Ionicons name={icon} size={22} color={p.primary} />
      <AppText variant="small" style={{ fontWeight: '600' }}>
        {label}
      </AppText>
    </Pressable>
  );
}
