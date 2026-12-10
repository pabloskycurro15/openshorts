/**
 * Bloques del panel de inicio calculados con datos reales del usuario:
 * accesos rápidos, "¿qué hago primero?", aviso de carga, objetivos, viaje
 * próximo y actividad reciente. Si un bloque no tiene datos, no se muestra
 * (salvo los accesos, que siempre son útiles).
 */
import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import React, { useMemo } from 'react';
import { View } from 'react-native';
import { addDays, parseDate } from '../../domain/dates';
import { forecastLoad, rankNext } from '../../domain/planning';
import { goalProgress, inProfile, PROFILE_META } from '../../domain/profiles';
import { tripCountdown, tripPhase } from '../../domain/trips';
import type { Reminder } from '../../domain/types';
import { useApp, useLiveQuery } from '../../state/AppContext';
import { openPalette } from '../commands';
import { alpha, families, radius, spacing } from '../theme/theme';
import { AppText, Card, ScalePressable, SectionHeader } from './primitives';

const QUICK: { label: string; icon: string; href?: string; run?: () => void }[] = [
  { label: 'Buscar', icon: 'search', run: openPalette },
  { label: 'Asistente', icon: 'sparkles-outline', href: '/(tabs)/assistant' },
  { label: 'Organizar día', icon: 'git-compare-outline', href: '/plan?tab=day' },
  { label: '¿Qué primero?', icon: 'compass-outline', href: '/plan?tab=decide' },
  { label: 'Escanear', icon: 'scan-outline', href: '/scan' },
  { label: 'Herramientas', icon: 'apps-outline', href: '/tools' },
];

export function QuickActions() {
  const { palette: p } = useApp();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.lg }}>
      {QUICK.map((q) => (
        <ScalePressable
          key={q.label}
          onPress={() => (q.run ? q.run() : router.push(q.href as Href))}
          accessibilityRole="button"
          accessibilityLabel={q.label}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingVertical: 8,
            paddingHorizontal: 12,
            borderRadius: radius.pill ?? 999,
            borderWidth: 1,
            borderColor: p.border,
            backgroundColor: p.dark ? alpha(p.surface, 0.75) : p.surface,
          }}
        >
          <Ionicons name={q.icon as 'search'} size={15} color={p.primary} />
          <AppText variant="small" style={{ fontFamily: families.semibold }}>
            {q.label}
          </AppText>
        </ScalePressable>
      ))}
    </View>
  );
}

/** Píldora del perfil activo: abre Perfiles. */
export function ProfilePill() {
  const { palette: p, settings } = useApp();
  const id = settings.activeProfile;
  const label = id === 'all' ? 'Todos' : PROFILE_META[id].label;
  const icon = id === 'all' ? 'albums-outline' : PROFILE_META[id].icon;
  return (
    <ScalePressable
      onPress={() => router.push('/profiles')}
      accessibilityRole="button"
      accessibilityLabel={`Perfil: ${id === 'all' ? 'todos los perfiles' : label}. Cambiar`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 999, backgroundColor: alpha(p.primary, 0.12) }}
    >
      <Ionicons name={icon as 'person'} size={13} color={p.primary} />
      <AppText variant="tiny" color="primary">
        {label}
      </AppText>
      <Ionicons name="chevron-down" size={12} color={p.primary} />
    </ScalePressable>
  );
}

interface InsightsData {
  ranked: ReturnType<typeof rankNext>;
  advice: ReturnType<typeof forecastLoad>['advice'];
  overloaded: number;
  goals: { id: string; title: string; done: number; target: number; ratio: number; reached: boolean; color: string }[];
  trip: { id: string; name: string; destination: string; countdown: string } | null;
  recent: { key: string; title: string; date: string }[];
}

function fmtDate(d: string) {
  const { d: day, m } = parseDate(d);
  return `${day}/${m}`;
}

export function HomeInsights({ today, nowMin, wide }: { today: string; nowMin: number; wide: boolean }) {
  const { palette: p, settings } = useApp();
  const active = settings.activeProfile;
  const capacity = settings.workday.capacityMin;
  const { data } = useLiveQuery<InsightsData | null>(
    async (c) => {
      if (!today) return null;
      const [all, comps, occ, goals, configs, trips] = await Promise.all([
        c.service.getReminders(),
        c.service.getCompletions(addDays(today, -40), today),
        c.service.getOccurrences(today, addDays(today, 6)),
        c.ws.goals(),
        c.ws.profileConfigs(),
        c.ws.trips(),
      ]);
      const mine = inProfile(all, active);
      const pending = mine.filter((r) => r.status === 'pending');
      const occMine = occ.filter((o) => active === 'all' || o.reminder.profile === active);
      const load = forecastLoad(occMine, today, 7, capacity);
      const byId = new Map(all.map((r) => [r.id, r] as const));
      const recent = comps
        .filter((x) => {
          const r = byId.get(x.reminderId);
          return r && (active === 'all' || r.profile === active);
        })
        .sort((a, b) => b.occurrenceDate.localeCompare(a.occurrenceDate))
        .slice(0, 5)
        .map((x) => ({ key: `${x.reminderId}|${x.occurrenceDate}`, title: (byId.get(x.reminderId) as Reminder).title, date: x.occurrenceDate }));
      const upcomingTrip = trips
        .filter((t) => tripPhase(t, today) !== 'past')
        .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
      return {
        ranked: rankNext(pending, today, nowMin, 3),
        advice: load.advice,
        overloaded: load.days.filter((d) => d.level === 'overloaded').length,
        goals: goals
          .filter((g) => active === 'all' || g.profile === active)
          .slice(0, 4)
          .map((g) => ({ id: g.id, title: g.title, color: configs[g.profile].color, ...goalProgress(g, all, comps, today) })),
        trip: upcomingTrip ? { id: upcomingTrip.id, name: upcomingTrip.name, destination: upcomingTrip.destination, countdown: tripCountdown(upcomingTrip, today) } : null,
        recent,
      };
    },
    [today, active, capacity, Math.floor(nowMin / 15)],
  );

  const blocks = useMemo(() => {
    if (!data) return [] as React.ReactNode[];
    const out: React.ReactNode[] = [];
    if (data.ranked.length) {
      const [top, ...rest] = data.ranked;
      out.push(
        <View key="decide">
          <SectionHeader title="¿Qué hago primero?" action="Ver más" onAction={() => router.push('/plan?tab=decide')} />
          <Card onPress={() => router.push(`/reminder/${top.reminder.id}`)} accessibilityLabel={`Primero: ${top.reminder.title}`} style={{ borderColor: alpha(p.primary, 0.5) }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Ionicons name="compass" size={20} color={p.primary} />
              <AppText style={{ flex: 1, fontFamily: families.semibold }} numberOfLines={2}>
                {top.reminder.title}
              </AppText>
            </View>
            {!!top.reasons.length && (
              <AppText variant="small" color="muted" style={{ marginTop: 4 }}>
                {top.reasons.join(' · ')}
              </AppText>
            )}
            {rest.map((r) => (
              <AppText key={r.reminder.id} variant="small" color="muted" numberOfLines={1} style={{ marginTop: 6 }}>
                Después: {r.reminder.title}
              </AppText>
            ))}
          </Card>
        </View>,
      );
    }
    if (data.advice.length) {
      const a = data.advice[0];
      out.push(
        <View key="load">
          <SectionHeader title="Carga de la semana" tone="secondary" action="Revisar" onAction={() => router.push('/plan?tab=load')} />
          <Card onPress={() => router.push('/plan?tab=load')} accessibilityLabel="Ver la carga de la semana">
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Ionicons name="pulse-outline" size={20} color={p.secondary} />
              <View style={{ flex: 1 }}>
                <AppText variant="small">{a.text}</AppText>
                {data.advice.length > 1 && (
                  <AppText variant="tiny" color="muted" style={{ marginTop: 4 }}>
                    +{data.advice.length - 1} sugerencia{data.advice.length > 2 ? 's' : ''} más
                  </AppText>
                )}
              </View>
            </View>
          </Card>
        </View>,
      );
    }
    if (data.trip) {
      const t = data.trip;
      out.push(
        <View key="trip">
          <SectionHeader title="Viaje" tone="secondary" />
          <Card onPress={() => router.push(`/trips/${t.id}`)} accessibilityLabel={`Viaje ${t.name}`}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Ionicons name="airplane" size={20} color={p.secondary} />
              <View style={{ flex: 1 }}>
                <AppText style={{ fontFamily: families.semibold }} numberOfLines={1}>
                  {t.name}
                </AppText>
                <AppText variant="small" color="muted" numberOfLines={1}>
                  {t.destination} · {t.countdown}
                </AppText>
              </View>
            </View>
          </Card>
        </View>,
      );
    }
    if (data.goals.length) {
      out.push(
        <View key="goals">
          <SectionHeader title="Objetivos" action="Gestionar" onAction={() => router.push('/profiles')} />
          <Card>
            {data.goals.map((g, i) => (
              <View key={g.id} style={{ marginTop: i ? spacing.md : 0 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
                  <AppText variant="small" numberOfLines={1} style={{ flex: 1 }}>
                    {g.reached ? '✓ ' : ''}
                    {g.title}
                  </AppText>
                  <AppText variant="mono" style={{ fontSize: 12, color: g.color }}>
                    {g.done}/{g.target}
                  </AppText>
                </View>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: alpha(g.color, 0.15), marginTop: 4, overflow: 'hidden' }}>
                  <View style={{ height: 6, width: `${Math.round(g.ratio * 100)}%`, backgroundColor: g.color, borderRadius: 3 }} />
                </View>
              </View>
            ))}
          </Card>
        </View>,
      );
    }
    if (data.recent.length) {
      out.push(
        <View key="recent">
          <SectionHeader title="Actividad reciente" />
          <Card>
            {data.recent.map((r, i) => (
              <View key={r.key} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: i ? spacing.sm : 0 }}>
                <Ionicons name="checkmark-circle" size={16} color={p.success ?? p.primary} />
                <AppText variant="small" numberOfLines={1} style={{ flex: 1 }}>
                  {r.title}
                </AppText>
                <AppText variant="tiny" color="muted">
                  {r.date === today ? 'hoy' : fmtDate(r.date)}
                </AppText>
              </View>
            ))}
          </Card>
        </View>,
      );
    }
    return out;
  }, [data, p, today]);

  if (!blocks.length) return null;
  if (!wide) return <View>{blocks}</View>;
  // En pantallas anchas, dos columnas.
  const left = blocks.filter((_, i) => i % 2 === 0);
  const right = blocks.filter((_, i) => i % 2 === 1);
  return (
    <View style={{ flexDirection: 'row', gap: spacing.lg }}>
      <View style={{ flex: 1 }}>{left}</View>
      <View style={{ flex: 1 }}>{right}</View>
    </View>
  );
}
