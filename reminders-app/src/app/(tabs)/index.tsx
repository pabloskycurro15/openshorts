/**
 * Inicio: cabecera editorial, cuenta atrás del siguiente aviso, franja de la
 * semana y la línea temporal de hoy con la marca de "ahora".
 */
import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  Animated,
  Easing,
  LayoutAnimation,
  Platform,
  Pressable,
  UIManager,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Circle } from "react-native-svg";
import { categoryMeta } from "../../domain/catalog";
import {
  addDays,
  localTimeOf,
  parseDate,
  toInstant,
  weekdayOf,
} from "../../domain/dates";
import type { Occurrence, Reminder } from "../../domain/types";
import {
  openAppSettings,
  requestNotificationPermission,
} from "../../services/notifications/permissions";
import { useApp, useLiveQuery } from "../../state/AppContext";
import {
  AppText,
  Banner,
  Card,
  EmptyState,
  ScalePressable,
  SectionHeader,
} from "../../ui/components/primitives";
import { ReminderItem } from "../../ui/components/ReminderItem";
import { AnimatedNumber, Reveal, Starfield, useLoop } from "../../ui/motion";
import { alpha, families, font, radius, spacing } from "../../ui/theme/theme";
import { reportError } from "../../utils/errors";
import { formatRelativeDate } from "../../utils/format";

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

function greetingParts(now: Date): [string, string] {
  const h = now.getHours();
  if (h < 6) return ["Buenas", "noches."];
  if (h < 13) return ["Buenos", "días."];
  if (h < 21) return ["Buenas", "tardes."];
  return ["Buenas", "noches."];
}

export default function HomeScreen() {
  const { container, palette: p, health, refreshHealth, settings } = useApp();
  const { data } = useLiveQuery((c) => c.service.getDaySummary());
  const today = data?.today ?? "";
  const { data: week } = useLiveQuery(
    (c) =>
      today
        ? c.service.getOccurrences(today, addDays(today, 6))
        : Promise.resolve([] as Occurrence[]),
    [today],
  );
  const [now, setNow] = useState(() => new Date());
  const [showDone, setShowDone] = useState(false);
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

  const [g1, g2] = greetingParts(now);
  const pendingToday = data?.todayPending.length ?? 0;
  const overdueN = data?.overdue.length ?? 0;
  const next = data?.next ?? null;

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
      {p.dark && <Starfield density={70} />}
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <Animated.ScrollView
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: 150 }}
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
                {g1}
              </AppText>
            </Reveal>
            <Reveal index={2}>
              <AppText variant="display" color="primary">
                {g2}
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

          {/* Avisos de permisos / web */}
          {Platform.OS === "web" && (
            <Banner
              tone="warning"
              icon="globe-outline"
              title="Versión web"
              text="Los avisos solo llegan con esta pestaña abierta. Para avisos con la app cerrada, usa la app del móvil."
            />
          )}
          {health?.notifications === "undetermined" && (
            <Banner
              icon="notifications-outline"
              title="Activa los avisos"
              text="Sin permiso, los recordatorios se guardan pero no suenan."
              action="Permitir"
              onAction={async () => {
                await requestNotificationPermission();
                await refreshHealth();
                container.service.syncNotifications();
              }}
            />
          )}
          {health?.notifications === "denied" && (
            <Banner
              tone="danger"
              title="Avisos desactivados"
              text="No recibirás notificaciones."
              action="Abrir ajustes"
              onAction={openAppSettings}
            />
          )}

          {/* Siguiente aviso */}
          <Reveal index={4} from="scale" style={{ marginTop: spacing.xl }}>
            <NextCard
              next={next}
              today={today}
              onOpen={open}
              customCategories={settings.customCategories}
            />
          </Reveal>

          {/* Semana */}
          <Reveal index={5}>
            <WeekStrip today={today} occurrences={week ?? []} />
          </Reveal>

          {/* Vencidos */}
          {overdueN > 0 && (
            <>
              <SectionHeader title="Vencidos" count={overdueN} tone="danger" />
              {data!.overdue.map((r, i) => (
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
            </>
          )}

          {/* Línea temporal de hoy */}
          <SectionHeader
            title="Hoy"
            count={pendingToday}
            action="+ Añadir"
            onAction={() =>
              router.push({
                pathname: "/reminder/[id]",
                params: { id: "new", date: today },
              })
            }
          />
          {data && pendingToday === 0 ? (
            <Card>
              <EmptyState
                icon="moon-outline"
                title="Día despejado"
                subtitle="Nada pendiente hoy. Toca el núcleo y di: «Recuérdame estudiar a las seis»."
              />
            </Card>
          ) : (
            <Timeline
              items={data?.todayPending ?? []}
              now={now}
              today={today}
              onOpen={open}
              onToggle={(r) => toggle(r, false)}
            />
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

          {/* Completadas */}
          {!!data?.completedToday.length && (
            <>
              <SectionHeader
                title="Hechas hoy"
                count={data.completedToday.length}
                action={showDone ? "Ocultar" : "Ver"}
                onAction={() => {
                  LayoutAnimation.configureNext(
                    LayoutAnimation.Presets.easeInEaseOut,
                  );
                  setShowDone((v) => !v);
                }}
              />
              {showDone &&
                data.completedToday.map((o) => (
                  <ReminderItem
                    key={`${o.reminder.id}-${o.date}`}
                    reminder={{ ...o.reminder, date: o.date }}
                    today={today}
                    completed
                    onPress={() => open(o.reminder)}
                    onToggle={() => toggle(o.reminder, true)}
                  />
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
// Tarjeta del siguiente aviso: anillo de progreso y cuenta atrás con segundos.
// ---------------------------------------------------------------------------

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const RING = 92;
const STROKE = 4;
const CIRC = 2 * Math.PI * ((RING - STROKE) / 2);

function splitCountdown(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return {
    d,
    hms: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`,
  };
}

function NextCard({
  next,
  today,
  onOpen,
  customCategories,
}: {
  next: Reminder | null;
  today: string;
  onOpen: (r: Reminder) => void;
  customCategories: Parameters<typeof categoryMeta>[1];
}) {
  const { palette: p } = useApp();
  const [tick, setTick] = useState(() => Date.now());
  const [progress] = useState(() => new Animated.Value(0));
  const target = next ? toInstant(next.date, next.time).getTime() : 0;

  useEffect(() => {
    if (!next) return;
    const t = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, [next]);

  const remaining = target - tick;
  // El anillo se llena a medida que se acerca el aviso (ventana de 24 h).
  const fraction = next
    ? Math.min(1, Math.max(0.02, 1 - remaining / 86_400_000))
    : 0;
  useEffect(() => {
    Animated.timing(progress, {
      toValue: fraction,
      duration: 1200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [progress, fraction]);

  if (!next) {
    return (
      <Card>
        <AppText variant="tiny" color="faint">
          Siguiente aviso
        </AppText>
        <AppText variant="h2" style={{ marginTop: 8 }}>
          Sin avisos programados
        </AppText>
        <AppText color="muted" style={{ marginTop: 4 }}>
          Crea uno con el botón + o pídeselo al núcleo.
        </AppText>
      </Card>
    );
  }

  const cat = categoryMeta(next.category, customCategories);
  const { d, hms } = splitCountdown(remaining);
  const offset = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [CIRC, 0],
  });

  return (
    <Card
      onPress={() => onOpen(next)}
      glow={p.primary}
      accessibilityLabel={`Siguiente aviso: ${next.title}, ${formatRelativeDate(next.date, today)} a las ${next.time}`}
      style={{ padding: spacing.lg + 2 }}
    >
      <View
        style={{ flexDirection: "row", alignItems: "center", gap: spacing.lg }}
      >
        <View
          style={{
            width: RING,
            height: RING,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Svg
            width={RING}
            height={RING}
            style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}
          >
            <Circle
              cx={RING / 2}
              cy={RING / 2}
              r={(RING - STROKE) / 2}
              stroke={alpha(p.primary, 0.15)}
              strokeWidth={STROKE}
              fill="none"
            />
            <AnimatedCircle
              cx={RING / 2}
              cy={RING / 2}
              r={(RING - STROKE) / 2}
              stroke={p.primary}
              strokeWidth={STROKE}
              strokeLinecap="round"
              strokeDasharray={`${CIRC} ${CIRC}`}
              strokeDashoffset={offset}
              fill="none"
            />
          </Svg>
          <AppText
            variant="mono"
            style={{
              color: p.secondary,
              fontSize: 22,
              fontFamily: families.monoBold,
            }}
          >
            {next.time}
          </AppText>
          <AppText variant="tiny" color="faint" style={{ fontSize: 8.5 }}>
            {formatRelativeDate(next.date, today)}
          </AppText>
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="tiny" color="primary">
            Siguiente aviso
          </AppText>
          <AppText variant="h2" numberOfLines={2} style={{ marginTop: 4 }}>
            {next.title}
          </AppText>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              marginTop: 6,
            }}
          >
            <View
              style={{
                width: 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: cat.color,
              }}
            />
            <AppText variant="small" color="muted">
              {cat.label}
            </AppText>
          </View>
        </View>
      </View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "baseline",
          justifyContent: "space-between",
          marginTop: spacing.lg,
          paddingTop: spacing.md,
          borderTopWidth: 1,
          borderTopColor: p.border,
        }}
      >
        <AppText variant="tiny" color="faint">
          Faltan
        </AppText>
        <AppText
          style={[font.monoBig, { color: p.secondary, fontSize: 26 }]}
          accessibilityLabel={`Faltan ${d ? d + " días y " : ""}${hms}`}
        >
          {d > 0 ? `${d}d ` : ""}
          {hms}
        </AppText>
      </View>
    </Card>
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
