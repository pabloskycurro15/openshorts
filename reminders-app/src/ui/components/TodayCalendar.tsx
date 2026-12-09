/**
 * Calendario de «Hoy» en el inicio:
 * - Hoja de calendario con el día de hoy (número grande, día y mes).
 * - Si hay cosas pendientes hoy, debajo va la agenda del día (lo que se pase en `children`).
 * - Si no hay nada, se muestra el calendario del mes con puntos en los días que
 *   tienen recordatorios; al tocar un día se abre ese día en la Agenda.
 */
import { router } from 'expo-router';
import React, { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { monthMatrix, parseDate, weekdayOf } from '../../domain/dates';
import type { LocalDate, Occurrence } from '../../domain/types';
import { usePalette } from '../../state/AppContext';
import { alpha, families, radius, spacing } from '../theme/theme';
import { MONTHS, WEEKDAYS } from '../../utils/format';
import { AppText } from './primitives';

const HEAD = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Primer y último día que se ven en la cuadrícula del mes de `today`. */
export function monthRange(today: LocalDate): { from: LocalDate; to: LocalDate } {
  const { y, m } = parseDate(today);
  const weeks = monthMatrix(y, m);
  return { from: weeks[0][0], to: weeks[weeks.length - 1][6] };
}

export function TodayCalendar({
  today,
  pending,
  monthOccurrences,
  children,
}: {
  today: LocalDate;
  /** Pendientes de hoy (incluidos los vencidos que se arrastran). */
  pending: number;
  /** Apariciones del mes visible (para los puntos cuando no hay nada hoy). */
  monthOccurrences: Occurrence[];
  children?: React.ReactNode;
}) {
  const p = usePalette();
  const { y, m, d } = parseDate(today);
  const weeks = useMemo(() => monthMatrix(y, m), [y, m]);
  const perDay = useMemo(() => {
    const map = new Map<LocalDate, { total: number; done: number }>();
    for (const o of monthOccurrences) {
      const c = map.get(o.date) ?? { total: 0, done: 0 };
      c.total++;
      if (o.completed) c.done++;
      map.set(o.date, c);
    }
    return map;
  }, [monthOccurrences]);
  const empty = pending === 0;
  const openDay = (date: LocalDate) => router.push({ pathname: '/(tabs)/calendar', params: { date } });

  return (
    <View
      style={{
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: alpha(p.primary, 0.3),
        backgroundColor: p.dark ? alpha(p.surface, 0.9) : p.surface,
        overflow: 'hidden',
        marginBottom: spacing.md,
      }}
    >
      {/* Hoja de calendario */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, backgroundColor: alpha(p.primary, p.dark ? 0.1 : 0.08), borderBottomWidth: 1, borderBottomColor: alpha(p.primary, 0.2) }}>
        <View style={{ width: 64, borderRadius: radius.md, overflow: 'hidden', borderWidth: 1, borderColor: alpha(p.primary, 0.45), backgroundColor: p.bg }}>
          <View style={{ backgroundColor: p.primary, paddingVertical: 3, alignItems: 'center' }}>
            <AppText variant="tiny" style={{ color: p.bg, fontFamily: families.bold }}>
              {MONTHS[m - 1].slice(0, 3).toUpperCase()}
            </AppText>
          </View>
          <AppText style={{ textAlign: 'center', fontFamily: families.bold, fontSize: 30, lineHeight: 40, color: p.text }}>{d}</AppText>
        </View>
        <View style={{ flex: 1 }}>
          <AppText style={{ fontFamily: families.bold, fontSize: 18 }}>{cap(WEEKDAYS[weekdayOf(today)])}</AppText>
          <AppText color="muted">
            {d} de {MONTHS[m - 1]} de {y}
          </AppText>
          <AppText variant="small" color={empty ? 'faint' : 'secondary'} style={{ marginTop: 2 }}>
            {empty ? 'Nada pendiente hoy' : `${pending} ${pending === 1 ? 'cosa pendiente' : 'cosas pendientes'} hoy`}
          </AppText>
        </View>
      </View>

      {empty ? (
        <View style={{ padding: spacing.md }} accessibilityLabel={`Calendario de ${MONTHS[m - 1]} de ${y}`}>
          <AppText style={{ fontFamily: families.semibold, marginBottom: spacing.sm }}>{cap(MONTHS[m - 1])} {y}</AppText>
          <View style={{ flexDirection: 'row' }}>
            {HEAD.map((h) => (
              <AppText key={h} variant="tiny" color="faint" style={{ flex: 1, textAlign: 'center' }}>
                {h}
              </AppText>
            ))}
          </View>
          {weeks.map((week) => (
            <View key={week[0]} style={{ flexDirection: 'row', marginTop: 4 }}>
              {week.map((day) => {
                const inMonth = parseDate(day).m === m;
                const isToday = day === today;
                const past = day < today;
                const c = perDay.get(day);
                const pendingHere = c ? c.total - c.done : 0;
                return (
                  <Pressable
                    key={day}
                    onPress={() => openDay(day)}
                    accessibilityRole="button"
                    accessibilityLabel={`${parseDate(day).d} de ${MONTHS[parseDate(day).m - 1]}${c ? `, ${c.total} recordatorios` : ''}`}
                    style={{ flex: 1, alignItems: 'center', paddingVertical: 4 }}
                  >
                    <View
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 17,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: isToday ? p.primary : 'transparent',
                        borderWidth: isToday ? 0 : pendingHere ? 1 : 0,
                        borderColor: alpha(p.secondary, 0.5),
                      }}
                    >
                      <AppText
                        variant="small"
                        style={{
                          fontFamily: isToday ? families.bold : families.regular,
                          color: isToday ? p.bg : !inMonth ? alpha(p.textFaint, 0.5) : past ? p.textFaint : p.text,
                        }}
                      >
                        {parseDate(day).d}
                      </AppText>
                    </View>
                    <View style={{ height: 6, flexDirection: 'row', gap: 2, marginTop: 2 }}>
                      {c &&
                        Array.from({ length: Math.min(c.total, 3) }, (_, i) => (
                          <View key={i} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: i < pendingHere ? p.secondary : alpha(p.primary, 0.6) }} />
                        ))}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
          <AppText variant="small" color="faint" style={{ textAlign: 'center', marginTop: spacing.sm }}>
            Toca un día para ver o añadir recordatorios.
          </AppText>
        </View>
      ) : (
        <View style={{ padding: spacing.md }}>{children}</View>
      )}
    </View>
  );
}

