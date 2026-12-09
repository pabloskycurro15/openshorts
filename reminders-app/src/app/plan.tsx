/**
 * Planificar: reorganizar el día (propuesta con comparación antes/después que
 * el usuario acepta o rechaza), carga de la semana con recomendaciones y
 * "¿qué hago primero?". Nada cambia sin confirmación.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { secondOpinion } from '../ai/tools';
import { PRIORITY_META } from '../domain/catalog';
import { addDays, localDateOf, localTimeOf } from '../domain/dates';
import { forecastLoad, proposeDayPlan, rankNext, timeToMinutes, type DayPlan, type LoadLevel } from '../domain/planning';
import { inProfile, PROFILE_META } from '../domain/profiles';
import { useApp, useLiveQuery } from '../state/AppContext';
import { DateTimeField } from '../ui/components/DateTimeField';
import { confirmDialog } from '../ui/components/Dialog';
import { AppText, Banner, Button, Card, Chip, EmptyState, Screen, Segmented } from '../ui/components/primitives';
import { alpha, families, radius, spacing } from '../ui/theme/theme';
import { toUserMessage } from '../utils/errors';
import { formatRelativeDate, formatShortDate, WEEKDAYS } from '../utils/format';

type Tab = 'day' | 'load' | 'decide';

export default function PlanScreen() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab === 'load' || params.tab === 'decide' ? params.tab : 'day');
  const { settings } = useApp();
  return (
    <Screen edges={['bottom']}>
      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: 'day', label: 'Reorganizar' },
          { value: 'load', label: 'Carga' },
          { value: 'decide', label: '¿Qué primero?' },
        ]}
      />
      {settings.activeProfile !== 'all' && (
        <AppText variant="small" color="faint" style={{ marginTop: spacing.sm }}>
          Solo perfil {PROFILE_META[settings.activeProfile].label}. Cámbialo en Perfiles.
        </AppText>
      )}
      <View style={{ height: spacing.lg }} />
      {tab === 'day' ? <DayTab /> : tab === 'load' ? <LoadTab /> : <DecideTab />}
    </Screen>
  );
}

// ---------------------------------------------------------------- Reorganizar

function DayTab() {
  const { container, settings, updateSettings, palette: p } = useApp();
  const today = localDateOf(new Date());
  const [day, setDay] = useState(today);
  // Selección ligada a la propuesta actual: al cambiar la propuesta se vuelve a marcar lo que cambia.
  const [picked, setPicked] = useState<{ plan: unknown; ids: Set<string> } | null>(null);
  const [applied, setApplied] = useState<{ undo: { id: string; date: string; time: string }[]; count: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHours, setShowHours] = useState(false);
  const wd = settings.workday;

  const { data: plan, loading } = useLiveQuery(
    async (c): Promise<DayPlan> => {
      const occ = inProfile(
        (await c.service.getOccurrences(day, day)).map((o) => ({ ...o, profile: o.reminder.profile })),
        settings.activeProfile,
      );
      const overdue = day === today ? inProfile(await c.service.getPending(), settings.activeProfile).filter((r) => r.date < today) : [];
      const now = new Date();
      return proposeDayPlan(day, occ, overdue, wd, day === today ? now.getHours() * 60 + now.getMinutes() : null);
    },
    [day, settings.activeProfile, wd.start, wd.end, wd.capacityMin],
  );

  const selected = useMemo(
    () => (picked && picked.plan === plan ? picked.ids : new Set(plan ? plan.items.filter((i) => i.changed).map((i) => i.reminderId) : [])),
    [picked, plan],
  );
  const setSelected = (ids: Set<string>) => setPicked({ plan, ids });

  const apply = async () => {
    if (!plan) return;
    const changes = plan.items.filter((i) => i.changed && selected.has(i.reminderId));
    if (!changes.length) return;
    if (!(await confirmDialog('Aplicar la nueva organización', `Se moverán ${changes.length} ${changes.length === 1 ? 'tarea' : 'tareas'} y se reprogramarán sus avisos. Podrás deshacerlo.`, 'Aplicar'))) return;
    setBusy(true);
    setError(null);
    const undo: { id: string; date: string; time: string }[] = [];
    try {
      for (const c of changes) {
        await container.service.updateReminder(c.reminderId, { date: c.after.date, time: c.after.time });
        undo.push({ id: c.reminderId, date: c.before.date, time: c.before.time });
      }
      setApplied({ undo, count: changes.length });
    } catch (e) {
      setError(`Se aplicaron ${undo.length} de ${changes.length}. ${toUserMessage(e)}`);
      setApplied({ undo, count: undo.length });
    } finally {
      setBusy(false);
    }
  };

  const revert = async () => {
    if (!applied) return;
    setBusy(true);
    try {
      for (const u of applied.undo) await container.service.updateReminder(u.id, { date: u.date, time: u.time });
      setApplied(null);
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const load = plan ? Math.min(1.5, plan.totalMin / Math.max(1, plan.capacityMin)) : 0;

  return (
    <View>
      <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', alignItems: 'center' }}>
        <Chip label="Hoy" selected={day === today} onPress={() => setDay(today)} />
        <Chip label="Mañana" selected={day === addDays(today, 1)} onPress={() => setDay(addDays(today, 1))} />
        <View style={{ flex: 1, minWidth: 150 }}>
          <DateTimeField mode="date" label="Día" value={day} minimumDate={today} display={formatRelativeDate(day, today).replace(/^./, (c) => c.toUpperCase())} onChange={setDay} />
        </View>
      </View>

      <Pressable onPress={() => setShowHours((s) => !s)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.md }}>
        <Ionicons name="time-outline" size={15} color={p.textMuted} />
        <AppText variant="small" color="muted">
          Tu jornada: {wd.start}–{wd.end} · capacidad {Math.round(wd.capacityMin / 6) / 10} h
        </AppText>
        <Ionicons name={showHours ? 'chevron-up' : 'chevron-down'} size={14} color={p.textMuted} />
      </Pressable>
      {showHours && (
        <Card style={{ marginTop: spacing.sm, gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <DateTimeField mode="time" label="Empiezo" value={wd.start} display={wd.start} onChange={(start) => start < wd.end && updateSettings({ workday: { ...wd, start } })} />
            <DateTimeField mode="time" label="Termino" value={wd.end} display={wd.end} onChange={(end) => end > wd.start && updateSettings({ workday: { ...wd, end } })} />
          </View>
          <AppText variant="small" color="muted">
            Horas de tareas que te parecen razonables al día
          </AppText>
          <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
            {[3, 4, 5, 6, 7, 8, 10].map((h) => (
              <Chip key={h} label={`${h} h`} selected={wd.capacityMin === h * 60} onPress={() => updateSettings({ workday: { ...wd, capacityMin: h * 60 } })} />
            ))}
          </View>
        </Card>
      )}

      {applied && (
        <Banner tone="info" icon="checkmark-circle-outline" title={`Listo: ${applied.count} ${applied.count === 1 ? 'tarea movida' : 'tareas movidas'}`} text="Los avisos se han reprogramado." action="Deshacer" onAction={revert} />
      )}
      {error && <Banner tone="danger" title={error} />}

      {!plan ? (
        <AppText color="muted" style={{ marginTop: spacing.lg }}>
          {loading ? 'Analizando tu día…' : ''}
        </AppText>
      ) : plan.items.length === 0 ? (
        <EmptyState icon="sunny-outline" title="Nada que organizar" subtitle="No hay tareas pendientes para ese día." />
      ) : (
        <>
          <Card style={{ marginTop: spacing.lg }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <AppText variant="tiny" color="muted">
                CARGA DEL DÍA
              </AppText>
              <AppText variant="mono" color="muted" style={{ fontSize: 12 }}>
                {Math.round(plan.totalMin / 6) / 10} h / {Math.round(plan.capacityMin / 6) / 10} h
              </AppText>
            </View>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: p.surfaceAlt, marginTop: spacing.sm, overflow: 'hidden' }}>
              <View style={{ width: `${Math.min(100, load * 100)}%`, height: '100%', backgroundColor: load > 1 ? p.danger : load > 0.75 ? p.secondary : p.primary }} />
            </View>
            <AppText variant="small" color="muted" style={{ marginTop: spacing.sm }}>
              {plan.conflicts.length ? `${plan.conflicts.length} ${plan.conflicts.length === 1 ? 'solapamiento' : 'solapamientos'} detectados. ` : 'Sin solapamientos. '}
              {plan.changes ? `Propongo ${plan.changes} ${plan.changes === 1 ? 'cambio' : 'cambios'}.` : 'Tu día ya está bien organizado.'}
            </AppText>
          </Card>

          <View style={{ flexDirection: 'row', marginTop: spacing.lg, paddingHorizontal: spacing.sm }}>
            <AppText variant="tiny" color="faint" style={{ width: 70 }}>
              ANTES
            </AppText>
            <AppText variant="tiny" color="faint" style={{ width: 82 }}>
              PROPUESTA
            </AppText>
            <AppText variant="tiny" color="faint" style={{ flex: 1 }}>
              TAREA
            </AppText>
          </View>
          {plan.items.map((it) => {
            const sel = selected.has(it.reminderId);
            return (
              <Pressable
                key={it.reminderId}
                disabled={!it.changed}
                onPress={() => {
                  const next = new Set(selected);
                  if (sel) next.delete(it.reminderId);
                  else next.add(it.reminderId);
                  setSelected(next);
                }}
                accessibilityRole={it.changed ? 'checkbox' : undefined}
                accessibilityState={it.changed ? { checked: sel } : undefined}
                accessibilityLabel={`${it.title}: ${it.changed ? `de ${it.before.time} a ${it.after.date !== it.before.date ? formatShortDate(it.after.date, today) + ' ' : ''}${it.after.time}` : 'sin cambios'}. ${it.reason}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, marginTop: 6, borderRadius: radius.md, borderWidth: 1, borderColor: it.changed && sel ? alpha(p.secondary, 0.6) : p.border, backgroundColor: it.changed && sel ? alpha(p.secondary, 0.08) : p.surface }}
              >
                <AppText variant="mono" style={{ width: 62, fontSize: 13, color: it.changed ? p.textFaint : p.text, textDecorationLine: it.changed ? 'line-through' : 'none' }}>
                  {it.before.date !== day ? formatShortDate(it.before.date, today).slice(0, 5) : it.before.time}
                </AppText>
                <View style={{ width: 82, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  {it.fixed ? <Ionicons name={it.fixedReason === 'locked' ? 'lock-closed' : 'repeat'} size={12} color={p.textFaint} /> : it.changed ? <Ionicons name="arrow-forward" size={12} color={p.secondary} /> : null}
                  <AppText variant="mono" style={{ fontSize: 13, color: it.changed ? p.secondary : p.textMuted }}>
                    {it.after.date !== day ? 'mañana' : it.after.time}
                  </AppText>
                </View>
                <View style={{ flex: 1 }}>
                  <AppText numberOfLines={1} style={{ fontFamily: families.medium }}>
                    {it.title}
                  </AppText>
                  <AppText variant="small" color="faint" numberOfLines={2}>
                    {it.durationMin} min{it.estimated ? ' (estimado)' : ''} · {PRIORITY_META[it.priority].label} · {it.reason}
                  </AppText>
                </View>
                {it.changed && <Ionicons name={sel ? 'checkbox' : 'square-outline'} size={20} color={sel ? p.secondary : p.textFaint} />}
              </Pressable>
            );
          })}

          {plan.changes > 0 && !applied && (
            <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg }}>
              <Button title={`Aplicar ${[...selected].length} ${[...selected].length === 1 ? 'cambio' : 'cambios'}`} icon="checkmark-done" onPress={apply} loading={busy} disabled={selected.size === 0} style={{ flex: 1 }} />
              <Button title="Rechazar" variant="ghost" onPress={() => setSelected(new Set())} />
            </View>
          )}
          <AppText variant="small" color="faint" style={{ marginTop: spacing.md }}>
            Las tareas con horario fijo y las que se repiten nunca se mueven. La propuesta se calcula en tu dispositivo; no se envía nada a la IA.
          </AppText>
        </>
      )}
    </View>
  );
}

// ---------------------------------------------------------------- Carga

const LEVEL: Record<LoadLevel, { label: string; color: (p: ReturnType<typeof useApp>['palette']) => string }> = {
  free: { label: 'Libre', color: (p) => p.textFaint },
  ok: { label: 'Equilibrado', color: (p) => p.primary },
  busy: { label: 'Intenso', color: (p) => p.secondary },
  overloaded: { label: 'Sobrecargado', color: (p) => p.danger },
};

function LoadTab() {
  const { container, settings, palette: p } = useApp();
  const today = localDateOf(new Date());
  const { data } = useLiveQuery(
    async (c) => {
      const occ = inProfile(
        (await c.service.getOccurrences(today, addDays(today, 6))).map((o) => ({ ...o, profile: o.reminder.profile })),
        settings.activeProfile,
      );
      return forecastLoad(occ, today, 7, settings.workday.capacityMin);
    },
    [settings.activeProfile, settings.workday.capacityMin],
  );
  const [msg, setMsg] = useState<string | null>(null);
  if (!data) return <AppText color="muted">Calculando…</AppText>;
  const maxMin = Math.max(settings.workday.capacityMin, ...data.days.map((d) => d.minutes));

  return (
    <View>
      <Card>
        <AppText variant="tiny" color="muted">
          PRÓXIMOS 7 DÍAS
        </AppText>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 140, marginTop: spacing.md }}>
          {data.days.map((d) => {
            const c = LEVEL[d.level].color(p);
            const wd = new Date(`${d.date}T12:00:00`).getDay();
            return (
              <View key={d.date} style={{ flex: 1, alignItems: 'center', gap: 4 }} accessibilityLabel={`${WEEKDAYS[wd]}: ${d.count} tareas, ${Math.round(d.minutes / 6) / 10} horas, ${LEVEL[d.level].label}`}>
                <AppText variant="mono" color="faint" style={{ fontSize: 10 }}>
                  {d.count}
                </AppText>
                <View style={{ width: '80%', height: Math.max(4, (d.minutes / maxMin) * 100), borderRadius: 6, backgroundColor: alpha(c, d.level === 'free' ? 0.3 : 0.85) }} />
                <AppText variant="tiny" style={{ fontSize: 9, color: d.date === today ? p.primary : p.textFaint }}>
                  {d.date === today ? 'HOY' : WEEKDAYS[wd].slice(0, 3)}
                </AppText>
              </View>
            );
          })}
        </View>
        <View style={{ height: 1, backgroundColor: p.border, marginTop: spacing.md }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.sm }}>
          {(Object.keys(LEVEL) as LoadLevel[]).map((l) => (
            <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: LEVEL[l].color(p) }} />
              <AppText variant="small" color="muted">
                {LEVEL[l].label}
              </AppText>
            </View>
          ))}
        </View>
      </Card>
      {msg && <Banner title={msg} />}
      {data.advice.length === 0 ? (
        <EmptyState icon="leaf-outline" title="Semana equilibrada" subtitle="No veo días con demasiada carga. ¡Bien repartido!" />
      ) : (
        data.advice.map((a) => (
          <Card key={a.date} style={{ marginTop: spacing.md }}>
            <AppText variant="tiny" style={{ color: p.secondary }}>
              {formatRelativeDate(a.date, today).toUpperCase()}
            </AppText>
            <AppText style={{ marginTop: 4 }}>{a.text}</AppText>
            {a.move && (
              <Button
                title={`Mover a ${formatRelativeDate(a.move.to, today)}`}
                icon="arrow-redo-outline"
                variant="secondary"
                compact
                style={{ marginTop: spacing.sm, alignSelf: 'flex-start' }}
                onPress={async () => {
                  const m = a.move!;
                  if (!(await confirmDialog('Mover tarea', `¿Mover «${m.title}» a ${formatRelativeDate(m.to, today)}? Su aviso se reprogramará.`, 'Mover'))) return;
                  try {
                    await container.service.updateReminder(m.reminderId, { date: m.to });
                    setMsg(`«${m.title}» movida.`);
                  } catch (e) {
                    setMsg(toUserMessage(e));
                  }
                }}
              />
            )}
          </Card>
        ))
      )}
      <AppText variant="small" color="faint" style={{ marginTop: spacing.md }}>
        Calculado con la duración de cada tarea (30 min si no la indicas) y tu capacidad diaria. Es una estimación, no un juicio.
      </AppText>
    </View>
  );
}

// ---------------------------------------------------------------- ¿Qué primero?

function DecideTab() {
  const { container, settings, palette: p } = useApp();
  const today = localDateOf(new Date());
  const [ai, setAi] = useState<{ id: string; why: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data } = useLiveQuery(
    async (c) => {
      const now = new Date();
      return rankNext(inProfile(await c.service.getPending(), settings.activeProfile), today, timeToMinutes(localTimeOf(now)), 5);
    },
    [settings.activeProfile],
  );
  const ranked = useMemo(() => data ?? [], [data]);

  const ask = async () => {
    const t = container.getAiTransport();
    if (!t) {
      setError('La IA no está disponible: inicia sesión o configúrala en Ajustes → Gemini.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const now = new Date();
      const r = await secondOpinion(t, ranked, `Ahora: ${localDateOf(now)} ${localTimeOf(now)}`, await container.memoryContext());
      setAi({ id: r.reminderId, why: r.why });
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (!data) return <AppText color="muted">Pensando…</AppText>;
  if (!ranked.length) return <EmptyState icon="happy-outline" title="Nada urgente" subtitle="No tienes tareas pendientes para hoy ni los próximos dos días." />;
  const top = ranked[0];

  return (
    <View>
      <Card glow={p.primary} onPress={() => router.push(`/reminder/${top.reminder.id}`)} accessibilityLabel={`Empieza por ${top.reminder.title}`}>
        <AppText variant="tiny" color="primary">
          EMPIEZA POR
        </AppText>
        <AppText variant="h2" style={{ marginTop: 4 }}>
          {top.reminder.title}
        </AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: spacing.sm }}>
          {top.reasons.map((r) => (
            <View key={r} style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: alpha(p.primary, 0.12) }}>
              <AppText variant="small" color="primary">
                {r}
              </AppText>
            </View>
          ))}
        </View>
        {top.reminder.subtasks.length > 0 && (
          <AppText variant="small" color="muted" style={{ marginTop: spacing.sm }}>
            Siguiente paso: {top.reminder.subtasks.find((s) => !s.done)?.title ?? 'todos los pasos hechos'}
          </AppText>
        )}
      </Card>

      <AppText variant="tiny" color="muted" style={{ marginTop: spacing.xl, marginBottom: spacing.sm }}>
        DESPUÉS
      </AppText>
      {ranked.slice(1).map((r, i) => (
        <Card key={r.reminder.id} style={{ marginBottom: spacing.sm }} onPress={() => router.push(`/reminder/${r.reminder.id}`)}>
          <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}>
            <AppText variant="monoBig" style={{ fontSize: 22, color: p.textFaint }}>
              {i + 2}
            </AppText>
            <View style={{ flex: 1 }}>
              <AppText style={{ fontFamily: families.semibold }}>{r.reminder.title}</AppText>
              <AppText variant="small" color="muted">
                {r.reasons.join(' · ')}
              </AppText>
            </View>
          </View>
        </Card>
      ))}

      <Card style={{ marginTop: spacing.lg }}>
        <AppText style={{ fontFamily: families.semibold }}>¿Quieres una segunda opinión?</AppText>
        <AppText variant="small" color="muted" style={{ marginTop: 4 }}>
          Se envían a Gemini solo estas {Math.min(6, ranked.length)} tareas (título, fecha, hora, prioridad y motivos).
        </AppText>
        {ai ? (
          <View style={{ marginTop: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: alpha(p.secondary, 0.1) }}>
            <AppText style={{ fontFamily: families.semibold, color: p.secondary }}>{ranked.find((r) => r.reminder.id === ai.id)?.reminder.title}</AppText>
            <AppText variant="small" style={{ marginTop: 4 }}>
              {ai.why}
            </AppText>
          </View>
        ) : (
          <Button title="Preguntar a la IA" icon="sparkles-outline" variant="secondary" compact loading={busy} onPress={ask} style={{ marginTop: spacing.sm, alignSelf: 'flex-start' }} />
        )}
        {error && (
          <AppText variant="small" color="danger" style={{ marginTop: spacing.sm }}>
            {error}
          </AppText>
        )}
      </Card>
    </View>
  );
}
