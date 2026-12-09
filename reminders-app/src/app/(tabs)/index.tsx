/**
 * Inicio: saludo con tu nombre, los próximos 7 días, hoy (con la marca de
 * "ahora" y lo que quedó pendiente) y esta semana.
 */
import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  Animated,
  LayoutAnimation,
  Platform,
  Pressable,
  UIManager,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  addDays,
  localTimeOf,
  parseDate,
  weekdayOf,
} from "../../domain/dates";
import type { Occurrence, Reminder } from "../../domain/types";
import { useApp, useLiveQuery } from "../../state/AppContext";
import {
  AppText,
  ScalePressable,
  SectionHeader,
} from "../../ui/components/primitives";
import { Planet } from "../../ui/components/Planet";
import { ReminderItem } from "../../ui/components/ReminderItem";
import { monthRange, TodayCalendar } from "../../ui/components/TodayCalendar";
import { AnimatedNumber, Reveal, Starfield, useLoop } from "../../ui/motion";
import { alpha, families, font, radius, spacing } from "../../ui/theme/theme";
import { reportError } from "../../utils/errors";
import { inProfile } from "../../domain/profiles";
import { timeToMinutes } from "../../domain/planning";
import { HomeInsights, ProfilePill, QuickActions } from "../../ui/components/HomeInsights";
import { useWide } from "../../ui/components/OrbitTabBar";

if (Platform.OS === "android")
  UIManager.setLayoutAnimationEnabledExperimental?.(true);

const DAY_LETTER = ["D", "L", "M", "X", "J", "V", "S"];
const MONTH_SHORT = [
  "ENE",
  "FEB",
  "MAR",
  "ABR",
  "MAY",
  "JUN",
  "JUL",
  "AGO",
  "SEP",
  "OCT",
  "NOV",
  "DIC",
];
const DAY_SHORT = ["DOM", "LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB"];

function greeting(now: Date): string {
  const h = now.getHours();
  if (h < 6) return "Buenas noches,";
  if (h < 13) return "Buenos días,";
  if (h < 21) return "Buenas tardes,";
  return "Buenas noches,";
}

export default function HomeScreen() {
  const { container, palette: p, account, settings } = useApp();
  const active = settings.activeProfile;
  const wide = useWide();
  // El perfil activo filtra todo el inicio ("Todos" no filtra nada).
  const { data } = useLiveQuery(
    async (c) => {
      const s = await c.service.getDaySummary();
      return {
        ...s,
        todayPending: inProfile(s.todayPending, active),
        overdue: inProfile(s.overdue, active),
        upcoming: inProfile(s.upcoming, active),
      };
    },
    [active],
  );
  const today = data?.today ?? "";
  const { data: week } = useLiveQuery(
    (c) =>
      today
        ? c.service.getOccurrences(today, addDays(today, 6)).then((o) => o.filter((x) => active === "all" || x.reminder.profile === active))
        : Promise.resolve([] as Occurrence[]),
    [today, active],
  );
  const month = today ? monthRange(today) : null;
  const { data: monthOcc } = useLiveQuery(
    (c) =>
      month
        ? c.service.getOccurrences(month.from, month.to).then((o) => o.filter((x) => active === "all" || x.reminder.profile === active))
        : Promise.resolve([] as Occurrence[]),
    [month?.from, month?.to, active],
  );
  const [now, setNow] = useState(() => new Date());
  const [scrollY] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const toggle = (r: Reminder, done: boolean) => {
    LayoutAnimation.configureNext(
      LayoutAnimation.create(280, "easeInEaseOut", "opacity"),
    );
    (done
      ? container.service.uncompleteReminder(r.id)
      : container.service.completeReminder(r.id)
    ).catch((e) => reportError(e, "home"));
  };
  const open = (r: Reminder) => router.push(`/reminder/${r.id}`);

  const pendingToday = data?.todayPending.length ?? 0;
  const overdueN = data?.overdue.length ?? 0;

  // Hero con paralaje al hacer scroll.
  const heroShift = scrollY.interpolate({
    inputRange: [-100, 0, 200],
    outputRange: [30, 0, -60],
    extrapolate: "clamp",
  });
  const heroFade = scrollY.interpolate({
    inputRange: [0, 180],
    outputRange: [1, 0.15],
    extrapolate: "clamp",
  });

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      {p.dark && <Starfield density={120} />}
      {/* Planeta al fondo, detrás del saludo */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 40,
          right: -60,
          opacity: heroFade,
          transform: [{ translateY: Animated.multiply(heroShift, 0.6) }],
        }}
      >
        <Planet size={250} color={p.primary} accent={p.secondary} />
      </Animated.View>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <Animated.ScrollView
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: wide ? 60 : 150, width: "100%", maxWidth: 1040, alignSelf: "center" }}
          scrollEventThrottle={16}
          onScroll={Animated.event(
            [{ nativeEvent: { contentOffset: { y: scrollY } } }],
            { useNativeDriver: true },
          )}
        >
          {/* Barra superior HUD */}
          <Reveal index={0} from="left">
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
              >
                <LiveDot color={p.primary} />
                <AppText variant="tiny" color="muted">
                  {today
                    ? `${DAY_SHORT[weekdayOf(today)]} · ${String(parseDate(today).d).padStart(2, "0")} ${MONTH_SHORT[parseDate(today).m - 1]}`
                    : ""}
                </AppText>
                <AppText variant="tiny" color="secondary">
                  {localTimeOf(now)}
                </AppText>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <ProfilePill />
              <Pressable
                onPress={() => router.push("/(tabs)/calendar")}
                accessibilityRole="button"
                accessibilityLabel="Abrir agenda"
                hitSlop={10}
              >
                <AppText variant="tiny" color="primary">
                  Agenda →
                </AppText>
              </Pressable>
              </View>
            </View>
          </Reveal>

          {/* Saludo editorial */}
          <Animated.View
            style={{
              transform: [{ translateY: heroShift }],
              opacity: heroFade,
              marginTop: spacing.xl,
            }}
          >
            <Reveal index={1}>
              <AppText variant="display" accessibilityRole="header">
                {greeting(now)}
              </AppText>
            </Reveal>
            <Reveal index={2}>
              <AppText
                variant="display"
                color="primary"
                numberOfLines={2}
                adjustsFontSizeToFit
                style={{ textShadowColor: alpha(p.primary, 0.45), textShadowRadius: 18 }}
              >
                {account?.name ?? ""}.
              </AppText>
            </Reveal>
            <Reveal index={3}>
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  alignItems: "baseline",
                  marginTop: spacing.md,
                }}
              >
                <AppText color="muted">Hoy tienes </AppText>
                <AnimatedNumber
                  value={pendingToday}
                  style={[font.mono, { color: p.secondary, fontSize: 16 }]}
                />
                <AppText color="muted">
                  {pendingToday === 1 ? " pendiente" : " pendientes"}
                </AppText>
                {overdueN > 0 ? (
                  <>
                    <AppText color="muted"> y </AppText>
                    <AnimatedNumber
                      value={overdueN}
                      style={[font.mono, { color: p.danger, fontSize: 16 }]}
                    />
                    <AppText color="muted">
                      {overdueN === 1 ? " vencido" : " vencidos"}
                    </AppText>
                  </>
                ) : null}
                <AppText color="muted">.</AppText>
              </View>
            </Reveal>
          </Animated.View>

          <Reveal index={4}>
            <QuickActions />
          </Reveal>

          {/* Semana */}
          <Reveal index={5}>
            <WeekStrip today={today} occurrences={week ?? []} />
          </Reveal>

          {/* Línea temporal de hoy */}
          <SectionHeader
            title="Hoy"
            count={pendingToday + overdueN}
            action="+ Añadir"
            onAction={() =>
              router.push({
                pathname: "/reminder/[id]",
                params: { id: "new", date: today },
              })
            }
          />
          {/* Calendario de hoy: la agenda del día o, si no hay nada, el mes */}
          {data && (
            <Reveal index={6}>
              <TodayCalendar
                today={today}
                pending={pendingToday + overdueN}
                monthOccurrences={monthOcc ?? []}
              >
                {/* Lo que se quedó pendiente de días anteriores va al principio de hoy */}
                {data.overdue.map((r, i) => (
                  <Reveal key={r.id} index={i} from="right">
                    <ReminderItem
                      reminder={r}
                      today={today}
                      showDate
                      overdue
                      onPress={() => open(r)}
                      onToggle={() => toggle(r, false)}
                    />
                  </Reveal>
                ))}
                {pendingToday > 0 && (
                  <Timeline
                    items={data.todayPending}
                    now={now}
                    today={today}
                    onOpen={open}
                    onToggle={(r) => toggle(r, false)}
                  />
                )}
              </TodayCalendar>
            </Reveal>
          )}

          {/* Prioridades, carga, viaje, objetivos y actividad (solo con datos reales) */}
          {!!today && (
            <HomeInsights today={today} nowMin={timeToMinutes(localTimeOf(now))} wide={wide} />
          )}

          {/* Más adelante */}
          {!!data?.upcoming.length && (
            <>
              <SectionHeader
                title="Esta semana"
                count={data.upcoming.length}
                tone="secondary"
              />
              {data.upcoming.slice(0, 6).map((r, i) => (
                <Reveal key={r.id} index={i}>
                  <ReminderItem
                    reminder={r}
                    today={today}
                    showDate
                    onPress={() => open(r)}
                    onToggle={() => toggle(r, false)}
                  />
                </Reveal>
              ))}
            </>
          )}

        </Animated.ScrollView>
      </SafeAreaView>
    </View>
  );
}

/** Punto que late (indicador "en vivo"). */
function LiveDot({ color }: { color: string }) {
  const v = useLoop(1800);
  return (
    <View
      style={{
        width: 10,
        height: 10,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Animated.View
        style={{
          position: "absolute",
          width: 10,
          height: 10,
          borderRadius: 5,
          backgroundColor: color,
          opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
          transform: [
            {
              scale: v.interpolate({
                inputRange: [0, 1],
                outputRange: [0.6, 2],
              }),
            },
          ],
        }}
      />
      <View
        style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }}
      />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Franja semanal con barras de carga animadas.
// ---------------------------------------------------------------------------

function WeekStrip({
  today,
  occurrences,
}: {
  today: string;
  occurrences: Occurrence[];
}) {
  const { palette: p } = useApp();
  const days = useMemo(
    () => (today ? Array.from({ length: 7 }, (_, i) => addDays(today, i)) : []),
    [today],
  );
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const o of occurrences)
      if (!o.completed) m.set(o.date, (m.get(o.date) ?? 0) + 1);
    return m;
  }, [occurrences]);
  const max = Math.max(1, ...days.map((d) => counts.get(d) ?? 0));
  if (!today) return null;
  return (
    <View style={{ marginTop: spacing.xl }}>
      <SectionHeader title="Próximos 7 días" />
      <View style={{ flexDirection: "row", gap: 6 }}>
        {days.map((d, i) => (
          <DayBar
            key={d}
            date={d}
            count={counts.get(d) ?? 0}
            max={max}
            isToday={i === 0}
            index={i}
            palette={p}
          />
        ))}
      </View>
    </View>
  );
}

function DayBar({
  date,
  count,
  max,
  isToday,
  index,
  palette: p,
}: {
  date: string;
  count: number;
  max: number;
  isToday: boolean;
  index: number;
  palette: ReturnType<typeof useApp>["palette"];
}) {
  const [h] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.spring(h, {
      toValue: count / max,
      delay: 200 + index * 60,
      useNativeDriver: true,
      speed: 8,
      bounciness: 10,
    }).start();
  }, [h, count, max, index]);
  const color = isToday ? p.primary : count > 0 ? p.secondary : p.textFaint;
  return (
    <View style={{ flex: 1 }}>
      <ScalePressable
        onPress={() =>
          router.push({ pathname: "/(tabs)/calendar", params: { date } })
        }
        accessibilityRole="button"
        accessibilityLabel={`${DAY_SHORT[weekdayOf(date)]} ${parseDate(date).d}: ${count} recordatorios`}
        style={{
          flex: 1,
          alignItems: "center",
          paddingVertical: 10,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: isToday ? alpha(p.primary, 0.6) : p.border,
          backgroundColor: isToday
            ? alpha(p.primary, 0.08)
            : p.dark
              ? alpha(p.surface, 0.7)
              : p.surface,
        }}
      >
        <AppText
          variant="tiny"
          style={{ color: isToday ? p.primary : p.textFaint, fontSize: 9 }}
        >
          {DAY_LETTER[weekdayOf(date)]}
        </AppText>
        <AppText
          style={{
            fontFamily: families.bold,
            fontSize: 17,
            color: isToday ? p.primary : p.text,
            marginTop: 2,
          }}
        >
          {parseDate(date).d}
        </AppText>
        <View
          style={{
            height: 30,
            width: 6,
            marginTop: 6,
            borderRadius: 3,
            backgroundColor: alpha(
              color.startsWith("#") ? color : "#888888",
              0.12,
            ),
            justifyContent: "flex-end",
            overflow: "hidden",
          }}
        >
          <Animated.View
            style={{
              height: 30,
              width: 6,
              borderRadius: 3,
              backgroundColor: color,
              transform: [
                {
                  translateY: h.interpolate({
                    inputRange: [0, 1],
                    outputRange: [30, 0],
                  }),
                },
              ],
            }}
          />
        </View>
        <AppText
          variant="mono"
          style={{
            fontSize: 10,
            color: count ? color : p.textFaint,
            marginTop: 4,
          }}
        >
          {count}
        </AppText>
      </ScalePressable>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Línea temporal de hoy, con la marca "ahora" en su sitio.
// ---------------------------------------------------------------------------

function Timeline({
  items,
  now,
  today,
  onOpen,
  onToggle,
}: {
  items: Reminder[];
  now: Date;
  today: string;
  onOpen: (r: Reminder) => void;
  onToggle: (r: Reminder) => void;
}) {
  const { palette: p } = useApp();
  const sorted = [...items].sort((a, b) => a.time.localeCompare(b.time));
  const nowT = localTimeOf(now);
  const nowIndex = sorted.findIndex((r) => r.time > nowT);
  const pulse = useLoop(1600);
  const rows: React.ReactNode[] = [];
  const marker = (
    <View
      key="now"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        marginVertical: 6,
        marginLeft: 2,
      }}
    >
      <Animated.View
        style={{
          width: 10,
          height: 10,
          borderRadius: 5,
          backgroundColor: p.secondary,
          transform: [
            {
              scale: pulse.interpolate({
                inputRange: [0, 1],
                outputRange: [0.8, 1.25],
              }),
            },
          ],
        }}
      />
      <AppText variant="tiny" color="secondary">
        Ahora · {nowT}
      </AppText>
      <View
        style={{ flex: 1, height: 1, backgroundColor: alpha(p.secondary, 0.5) }}
      />
    </View>
  );
  sorted.forEach((r, i) => {
    if (i === nowIndex) rows.push(marker);
    const past = r.time <= nowT;
    rows.push(
      <Reveal key={r.id} index={i} from="right">
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ alignItems: "center", width: 14 }}>
            <View
              style={{
                width: 1,
                flex: 1,
                backgroundColor: i === 0 ? "transparent" : p.border,
              }}
            />
            <View
              style={{
                width: 9,
                height: 9,
                borderRadius: 5,
                borderWidth: 2,
                borderColor: past ? p.danger : p.primary,
                backgroundColor: p.bg,
              }}
            />
            <View
              style={{
                width: 1,
                flex: 1,
                backgroundColor:
                  i === sorted.length - 1 ? "transparent" : p.border,
              }}
            />
          </View>
          <View style={{ flex: 1 }}>
            <ReminderItem
              reminder={r}
              today={today}
              overdue={past}
              onPress={() => onOpen(r)}
              onToggle={() => onToggle(r)}
            />
          </View>
        </View>
      </Reveal>,
    );
  });
  if (nowIndex === -1) rows.push(marker);
  return <View>{rows}</View>;
}
