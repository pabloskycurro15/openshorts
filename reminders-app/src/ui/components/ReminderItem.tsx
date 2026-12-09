import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { categoryMeta, PRIORITY_META } from '../../domain/catalog';
import { PROFILE_META } from '../../domain/profiles';
import type { Reminder } from '../../domain/types';
import { useApp } from '../../state/AppContext';
import { formatShortDate } from '../../utils/format';
import { alpha, families, radius, spacing } from '../theme/theme';
import { AppText } from './primitives';

interface Props {
  reminder: Reminder;
  today: string;
  showDate?: boolean;
  completed?: boolean;
  overdue?: boolean;
  onPress?: () => void;
  onToggle?: () => void;
}

/**
 * Fila de recordatorio. Al completar: la casilla se llena con un "pop", un
 * destello verde barre la fila y el título se tacha.
 */
export const ReminderItem = React.memo(function ReminderItem({ reminder: r, today, showDate, completed, overdue, onPress, onToggle }: Props) {
  const { palette: p, settings } = useApp();
  const cat = categoryMeta(r.category, settings.customCategories);
  const pr = PRIORITY_META[r.priority];
  const isDone = completed ?? r.status === 'completed';
  const [fill] = useState(() => new Animated.Value(isDone ? 1 : 0));
  const [pop] = useState(() => new Animated.Value(1));
  const [sweep] = useState(() => new Animated.Value(0));
  const [rowW, setRowW] = useState(0);

  useEffect(() => {
    Animated.timing(fill, { toValue: isDone ? 1 : 0, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [fill, isDone]);

  const toggle = () => {
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    pop.setValue(0.6);
    Animated.spring(pop, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 18 }).start();
    if (!isDone) {
      sweep.setValue(0);
      Animated.timing(sweep, { toValue: 1, duration: 520, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    }
    onToggle?.();
  };

  const urgent = (r.priority === 'high' || r.priority === 'urgent') && !isDone;
  const label = `${r.title}, ${showDate ? formatShortDate(r.date, today) + ', ' : ''}${r.time}, ${cat.label}, prioridad ${pr.label}${isDone ? ', completada' : ''}${overdue ? ', vencida' : ''}`;
  const checkBg = fill.interpolate({ inputRange: [0, 1], outputRange: [alpha(p.primary, 0), p.primary] });
  const timeColor = overdue && !isDone ? p.danger : isDone ? p.textFaint : p.secondary;

  return (
    <Pressable
      onPress={onPress}
      onLayout={(e) => setRowW(e.nativeEvent.layout.width)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Abre el detalle"
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed ? p.surfaceAlt : p.dark ? alpha(p.surface, 0.9) : p.surface,
          borderColor: overdue && !isDone ? alpha(p.danger, 0.4) : p.border,
          opacity: isDone ? 0.72 : 1,
        },
      ]}
    >
      {/* Destello al completar */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          borderRadius: radius.md,
          backgroundColor: alpha(p.primary, 0.18),
          opacity: sweep.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 0] }),
          transform: [{ translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [-rowW, 0] }) }],
        }}
      />
      {urgent && <View style={[styles.flag, { backgroundColor: pr.color }]} />}

      <Pressable onPress={toggle} hitSlop={12} accessibilityRole="checkbox" accessibilityState={{ checked: isDone }} accessibilityLabel={isDone ? 'Marcar como pendiente' : 'Marcar como completada'}>
        <Animated.View style={[styles.check, { borderColor: isDone ? p.primary : overdue ? p.danger : p.textFaint, backgroundColor: checkBg, transform: [{ scale: pop }] }]}>
          {isDone && <Ionicons name="checkmark" size={15} color={p.onPrimary} />}
        </Animated.View>
      </Pressable>

      <View style={{ flex: 1, gap: 4 }}>
        <AppText numberOfLines={2} style={[{ fontFamily: families.medium }, isDone ? { textDecorationLine: 'line-through', color: p.textFaint } : undefined]}>
          {r.title}
        </AppText>
        <View style={styles.meta}>
          <View style={[styles.dot, { backgroundColor: cat.color }]} />
          <AppText variant="small" color="faint" numberOfLines={1}>
            {cat.label}
          </AppText>
          {r.recurrence.freq !== 'none' && <Ionicons name="repeat" size={12} color={p.textFaint} />}
          {settings.activeProfile === 'all' && r.profile !== 'personal' && <Ionicons name={PROFILE_META[r.profile].icon as 'person-outline'} size={12} color={PROFILE_META[r.profile].color} accessibilityLabel={`Perfil ${PROFILE_META[r.profile].label}`} />}
          {r.locked && <Ionicons name="lock-closed" size={11} color={p.textFaint} accessibilityLabel="Horario fijo" />}
          {r.subtasks.length > 0 && (
            <AppText variant="mono" color="faint" style={{ fontSize: 11 }}>
              {r.subtasks.filter((s) => s.done).length}/{r.subtasks.length}
            </AppText>
          )}
          {r.durationMin ? (
            <AppText variant="mono" color="faint" style={{ fontSize: 11 }}>
              {r.durationMin}′
            </AppText>
          ) : null}
          {urgent && (
            <AppText variant="tiny" style={{ color: pr.color, fontSize: 9 }}>
              {pr.label}
            </AppText>
          )}
        </View>
      </View>

      <View style={{ alignItems: 'flex-end' }}>
        <AppText variant="mono" style={{ color: timeColor, fontSize: 15 }}>
          {r.time}
        </AppText>
        {showDate ? (
          <AppText variant="tiny" color="faint" style={{ fontSize: 9 }}>
            {formatShortDate(r.date, today)}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: 13,
    paddingHorizontal: spacing.md + 2,
    borderRadius: radius.md,
    borderWidth: 1,
    marginBottom: spacing.sm,
    minHeight: 62,
    overflow: 'hidden',
  },
  flag: { position: 'absolute', left: 0, top: 12, bottom: 12, width: 3, borderTopRightRadius: 3, borderBottomRightRadius: 3 },
  check: { width: 24, height: 24, borderRadius: 8, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
