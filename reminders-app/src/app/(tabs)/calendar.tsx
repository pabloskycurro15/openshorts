import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Animated, PanResponder, Pressable, View } from 'react-native';
import { categoryMeta } from '../../domain/catalog';
import { addDays, addMonthsClamped, isValidLocalDate, localDateOf, monthMatrix, parseDate, startOfWeekMonday, weekdayOf } from '../../domain/dates';
import type { LocalDate, Occurrence } from '../../domain/types';
import { useApp, useLiveQuery } from '../../state/AppContext';
import { AppText, Button, Card, EmptyState, IconButton, Screen, Segmented } from '../../ui/components/primitives';
import { ReminderItem } from '../../ui/components/ReminderItem';
import { spacing, families } from '../../ui/theme/theme';
import { reportError } from '../../utils/errors';
import { formatLongDate, formatMonthYear, MONTHS, WEEKDAYS } from '../../utils/format';

const HEAD = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
type View_ = 'month' | 'week';

export default function CalendarScreen() {
  const { container, palette: p, settings } = useApp();
  const today = localDateOf(new Date());
  const [mode, setMode] = useState<View_>('month');
  const [selected, setSelected] = useState<LocalDate>(today);
  const [anchor, setAnchor] = useState<LocalDate>(today); // fecha que define el mes/semana visible
  // Abrir un día concreto (desde la franja semanal del inicio o el asistente).
  const params = useLocalSearchParams<{ date?: string }>();
  const [lastParam, setLastParam] = useState<string | undefined>(undefined);
  if (params.date !== lastParam) {
    setLastParam(params.date);
    if (params.date && isValidLocalDate(params.date)) {
      setSelected(params.date);
      setAnchor(params.date);
    }
  }
  const [slide] = useState(() => new Animated.Value(0));

  const { y, m } = parseDate(anchor);
  const weeks = useMemo(() => (mode === 'month' ? monthMatrix(y, m) : [Array.from({ length: 7 }, (_, i) => addDays(startOfWeekMonday(anchor), i))]), [mode, y, m, anchor]);
  const from = weeks[0][0];
  const to = weeks[weeks.length - 1][6];

  const { data: occurrences } = useLiveQuery((c) => c.service.getOccurrences(from, to), [from, to]);

  const byDay = useMemo(() => {
    const map = new Map<LocalDate, Occurrence[]>();
    for (const o of occurrences ?? []) {
      const list = map.get(o.date) ?? [];
      list.push(o);
      map.set(o.date, list);
    }
    return map;
  }, [occurrences]);

  const move = (dir: 1 | -1) => {
    slide.setValue(dir * 40);
    Animated.spring(slide, { toValue: 0, useNativeDriver: true, speed: 20, bounciness: 4 }).start();
    const next = mode === 'month' ? addMonthsClamped(anchor, dir, 1) : addDays(anchor, dir * 7);
    setAnchor(next);
    setSelected(mode === 'week' ? addDays(selected, dir * 7) : next);
  };
  const goToday = () => {
    setAnchor(today);
    setSelected(today);
  };

  // Deslizar a izquierda/derecha para cambiar de mes o semana.
  // Se recrea en cada render (es barato) para usar siempre el estado actual.
  const pan = PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 25 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
    onPanResponderRelease: (_e, g) => {
      if (g.dx < -50) move(1);
      else if (g.dx > 50) move(-1);
    },
  });

  const title =
    mode === 'month'
      ? formatMonthYear(y, m)
      : (() => {
          const a = parseDate(weeks[0][0]);
          const b = parseDate(weeks[0][6]);
          return a.m === b.m ? `${a.d}–${b.d} ${MONTHS[a.m - 1]}` : `${a.d} ${MONTHS[a.m - 1].slice(0, 3)} – ${b.d} ${MONTHS[b.m - 1].slice(0, 3)}`;
        })();

  const dayList = mode === 'week' ? weeks[0] : [selected];

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
        <AppText variant="title" style={{ flex: 1 }} accessibilityRole="header">
          {title}
        </AppText>
        <IconButton icon="chevron-back" label={mode === 'month' ? 'Mes anterior' : 'Semana anterior'} onPress={() => move(-1)} />
        <IconButton icon="chevron-forward" label={mode === 'month' ? 'Mes siguiente' : 'Semana siguiente'} onPress={() => move(1)} />
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm, alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Segmented
            value={mode}
            onChange={(v) => {
              setMode(v);
              setAnchor(selected);
            }}
            options={[
              { value: 'month', label: 'Mes' },
              { value: 'week', label: 'Semana' },
            ]}
          />
        </View>
        <Button title="Hoy" compact variant="secondary" icon="locate-outline" onPress={goToday} />
      </View>

      <Animated.View {...pan.panHandlers} style={{ transform: [{ translateX: slide }] }}>
        <Card style={{ marginTop: spacing.md, paddingHorizontal: spacing.sm, paddingVertical: spacing.md }}>
          <View style={{ flexDirection: 'row' }}>
            {HEAD.map((h) => (
              <AppText key={h} variant="tiny" color="faint" style={{ flex: 1, textAlign: 'center', marginBottom: spacing.sm }}>
                {h}
              </AppText>
            ))}
          </View>
          {weeks.map((week) => (
            <View key={week[0]} style={{ flexDirection: 'row' }}>
              {week.map((d) => {
                const occ = byDay.get(d) ?? [];
                const inMonth = mode === 'week' || parseDate(d).m === m;
                const isSel = d === selected;
                const isToday = d === today;
                const colors = Array.from(new Set(occ.filter((o) => !o.completed).map((o) => categoryMeta(o.reminder.category, settings.customCategories).color))).slice(0, 3);
                const pending = occ.filter((o) => !o.completed).length;
                return (
                  <Pressable
                    key={d}
                    onPress={() => setSelected(d)}
                    onLongPress={() => router.push({ pathname: '/reminder/[id]', params: { id: 'new', date: d } })}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSel }}
                    accessibilityLabel={`${formatLongDate(d)}${isToday ? ', hoy' : ''}. ${pending ? `${pending} pendientes` : 'Sin recordatorios'}`}
                    accessibilityHint="Mantén pulsado para crear un recordatorio"
                    style={{ flex: 1, alignItems: 'center', paddingVertical: mode === 'week' ? 10 : 6 }}
                  >
                    <View
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 19,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: isSel ? p.primary : 'transparent',
                        borderWidth: isToday && !isSel ? 1.5 : 0,
                        borderColor: p.primary,
                      }}
                    >
                      <AppText style={{ fontFamily: isSel || isToday ? families.bold : families.medium, color: isSel ? p.onPrimary : inMonth ? p.text : p.textFaint }}>{parseDate(d).d}</AppText>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 3, height: 8, marginTop: 3 }}>
                      {colors.map((c) => (
                        <View key={c} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c }} />
                      ))}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </Card>
      </Animated.View>

      {dayList.map((d) => {
        const occ = byDay.get(d) ?? [];
        if (mode === 'week' && occ.length === 0 && d !== selected) return null;
        return (
          <View key={d} style={{ marginTop: spacing.xl }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <AppText variant="h3">
                  {d === today ? 'Hoy · ' : ''}
                  {formatLongDate(d).replace(/^./, (c) => c.toUpperCase()).replace(/ de \d{4}$/, '')}
                </AppText>
                <AppText variant="small" color="faint">
                  {occ.length === 0 ? 'Sin recordatorios' : `${occ.filter((o) => !o.completed).length} pendientes · ${occ.filter((o) => o.completed).length} completados`}
                </AppText>
              </View>
              <IconButton icon="add-circle" color={p.primary} label={`Crear recordatorio el ${WEEKDAYS[weekdayOf(d)]}`} onPress={() => router.push({ pathname: '/reminder/[id]', params: { id: 'new', date: d } })} />
            </View>
            {occ.length === 0 ? (
              mode === 'month' ? (
                <Card>
                  <EmptyState icon="calendar-clear-outline" title="Día libre" subtitle="Pulsa + para añadir un recordatorio en esta fecha." />
                </Card>
              ) : null
            ) : (
              occ.map((o) => (
                <ReminderItem
                  key={`${o.reminder.id}-${o.date}`}
                  reminder={{ ...o.reminder, date: o.date }}
                  today={today}
                  completed={o.completed}
                  overdue={!o.completed && o.date < today}
                  onPress={() => router.push(`/reminder/${o.reminder.id}`)}
                  onToggle={
                    // Solo se puede completar la aparición pendiente actual (evita saltarse fechas).
                    o.date === o.reminder.date || o.completed
                      ? () => (o.completed ? container.service.uncompleteReminder(o.reminder.id) : container.service.completeReminder(o.reminder.id)).catch((e) => reportError(e, 'calendar'))
                      : () => router.push(`/reminder/${o.reminder.id}`)
                  }
                />
              ))
            )}
          </View>
        );
      })}
      {mode === 'month' && (
        <AppText variant="small" color="faint" style={{ textAlign: 'center', marginTop: spacing.lg }}>
          <Ionicons name="hand-left-outline" size={12} /> Desliza para cambiar de mes · Mantén pulsado un día para crear
        </AppText>
      )}
    </Screen>
  );
}
