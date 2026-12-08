import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { categoryMeta, PRIORITY_META } from '../../domain/catalog';
import type { Reminder } from '../../domain/types';
import { useApp } from '../../state/AppContext';
import { formatShortDate } from '../../utils/format';
import { radius, spacing } from '../theme/theme';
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

/** Fila de recordatorio: casilla animada, título, hora, categoría y prioridad. */
export const ReminderItem = React.memo(function ReminderItem({ reminder: r, today, showDate, completed, overdue, onPress, onToggle }: Props) {
  const { palette: p, settings } = useApp();
  const cat = categoryMeta(r.category, settings.customCategories);
  const pr = PRIORITY_META[r.priority];
  const [check] = useState(() => new Animated.Value(completed ? 1 : 0));
  const isDone = completed ?? r.status === 'completed';

  const toggle = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    Animated.sequence([
      Animated.timing(check, { toValue: 1, duration: 160, useNativeDriver: true }),
      Animated.timing(check, { toValue: isDone ? 0 : 1, duration: 120, useNativeDriver: true }),
    ]).start();
    onToggle?.();
  };

  const scale = check.interpolate({ inputRange: [0, 1], outputRange: [1, 1.15] });
  const label = `${r.title}, ${showDate ? formatShortDate(r.date, today) + ', ' : ''}${r.time}, ${cat.label}, prioridad ${pr.label}${isDone ? ', completada' : ''}${overdue ? ', vencida' : ''}`;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Abre el detalle"
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? p.surfaceAlt : p.surface, borderColor: p.border, borderLeftColor: cat.color },
      ]}
    >
      <Pressable onPress={toggle} hitSlop={12} accessibilityRole="checkbox" accessibilityState={{ checked: isDone }} accessibilityLabel={isDone ? 'Marcar como pendiente' : 'Marcar como completada'}>
        <Animated.View
          style={[
            styles.check,
            { borderColor: isDone ? p.success : overdue ? p.danger : p.textFaint, backgroundColor: isDone ? p.success : 'transparent', transform: [{ scale }] },
          ]}
        >
          {isDone && <Ionicons name="checkmark" size={15} color="#fff" />}
        </Animated.View>
      </Pressable>
      <View style={{ flex: 1, gap: 3 }}>
        <AppText numberOfLines={2} style={isDone ? { textDecorationLine: 'line-through', color: p.textFaint } : undefined}>
          {r.title}
        </AppText>
        <View style={styles.meta}>
          <Ionicons name="time-outline" size={13} color={overdue ? p.danger : p.textFaint} />
          <AppText variant="small" color={overdue ? 'danger' : 'muted'}>
            {showDate ? `${formatShortDate(r.date, today)} · ` : ''}
            {r.time}
          </AppText>
          <View style={[styles.dot, { backgroundColor: cat.color }]} />
          <AppText variant="small" color="faint" numberOfLines={1}>
            {cat.label}
          </AppText>
          {r.recurrence.freq !== 'none' && <Ionicons name="repeat" size={13} color={p.textFaint} />}
        </View>
      </View>
      {(r.priority === 'high' || r.priority === 'urgent') && !isDone ? (
        <View style={[styles.badge, { backgroundColor: `${pr.color}22` }]}>
          <AppText variant="tiny" style={{ color: pr.color }}>
            {pr.label.toUpperCase()}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 4,
    marginBottom: spacing.sm,
    minHeight: 60,
  },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
  dot: { width: 6, height: 6, borderRadius: 3, marginLeft: 4 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
});
