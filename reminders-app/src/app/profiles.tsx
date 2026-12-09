import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { BUILTIN_CATEGORY_META, PRIORITY_META } from '../domain/catalog';
import { localDateOf } from '../domain/dates';
import { isProfileId, PROFILES, type ProfileId } from '../domain/extras';
import { goalProgress, PROFILE_META, profileStats, type Goal, type ProfileConfig } from '../domain/profiles';
import { PRIORITIES, type CategoryId, type Priority } from '../domain/types';
import { useApp, useLiveQuery } from '../state/AppContext';
import { DateTimeField } from '../ui/components/DateTimeField';
import { confirmDialog } from '../ui/components/Dialog';
import { AppText, Button, Card, Chip, EmptyState, Field, Screen, Segmented } from '../ui/components/primitives';
import { alpha, families, radius, spacing } from '../ui/theme/theme';
import { toUserMessage } from '../utils/errors';

const COLORS = ['#34E89E', '#4FC3F7', '#C3A6FF', '#FF8A5C', '#FFB648', '#FF5C8A', '#5CF2D6', '#B8F35A'];

export default function ProfilesScreen() {
  const params = useLocalSearchParams<{ p?: string }>();
  const { container, settings, updateSettings, palette: p } = useApp();
  const [current, setCurrent] = useState<ProfileId>(isProfileId(params.p) ? params.p : settings.activeProfile === 'all' ? 'personal' : settings.activeProfile);
  const today = localDateOf(new Date());
  const { data, loading } = useLiveQuery(async (c) => {
    const [reminders, completions, configs, goals] = await Promise.all([c.service.getReminders(), c.service.getCompletions(), c.ws.profileConfigs(), c.ws.goals()]);
    return { reminders, completions, configs, goals };
  });
  const [error, setError] = useState<string | null>(null);
  const [goalForm, setGoalForm] = useState<{ title: string; target: string; metric: Goal['metric']; period: Goal['period'] } | null>(null);

  const stats = useMemo(() => (data ? profileStats(current, data.reminders, data.completions, today) : null), [data, current, today]);
  if (!data || !stats) return <Screen edges={['bottom']}>{loading ? <AppText color="muted">Cargando…</AppText> : null}</Screen>;

  const cfg = data.configs[current];
  const color = cfg.color;
  const save = (patch: Partial<ProfileConfig>) => container.ws.saveProfileConfig(current, { ...cfg, ...patch }).catch((e) => setError(toUserMessage(e)));
  const goals = data.goals.filter((g) => g.profile === current);
  const max = Math.max(1, ...stats.last7);
  const categories = [...Object.values(BUILTIN_CATEGORY_META), ...settings.customCategories.map((c) => ({ id: c.id, label: c.name, color: c.color }))];

  const addGoal = async () => {
    if (!goalForm) return;
    setError(null);
    try {
      await container.ws.saveGoal({ title: goalForm.title, target: Number(goalForm.target), metric: goalForm.metric, period: goalForm.period, profile: current, progress: 0 });
      setGoalForm(null);
    } catch (e) {
      setError(toUserMessage(e));
    }
  };

  return (
    <Screen edges={['bottom']}>
      <AppText variant="tiny" color="muted" style={{ marginBottom: spacing.sm }}>
        PERFIL QUE ESTÁS VIENDO EN LA APP
      </AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        <Chip label="Todos" icon="albums-outline" selected={settings.activeProfile === 'all'} onPress={() => updateSettings({ activeProfile: 'all' })} />
        {PROFILES.map((id) => (
          <Chip key={id} label={PROFILE_META[id].label} color={data.configs[id].color} selected={settings.activeProfile === id} onPress={() => updateSettings({ activeProfile: id })} />
        ))}
      </View>
      <AppText variant="small" color="faint" style={{ marginTop: 6 }}>
        Inicio, Agenda y el planificador muestran solo las tareas del perfil elegido. Las nuevas se crean en él.
      </AppText>

      <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xl, flexWrap: 'wrap' }}>
        {PROFILES.map((id) => {
          const sel = id === current;
          const c = data.configs[id].color;
          return (
            <Pressable
              key={id}
              onPress={() => setCurrent(id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: sel }}
              style={{ flexGrow: 1, minWidth: 92, alignItems: 'center', gap: 4, paddingVertical: spacing.md, borderRadius: radius.md, borderWidth: 1.5, borderColor: sel ? c : p.border, backgroundColor: sel ? alpha(c, 0.12) : p.surface }}
            >
              <Ionicons name={PROFILE_META[id].icon as 'person-outline'} size={20} color={c} />
              <AppText variant="small" style={{ fontFamily: families.semibold, color: sel ? c : p.textMuted }}>
                {PROFILE_META[id].label}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      <Card style={{ marginTop: spacing.lg }} glow={color}>
        <AppText variant="tiny" style={{ color }}>
          ESTADÍSTICAS · {PROFILE_META[current].label.toUpperCase()}
        </AppText>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.md }}>
          {[
            ['Pendientes', stats.pending],
            ['Atrasadas', stats.overdue],
            ['Hechas 7 d', stats.completed7d],
            ['Hechas 30 d', stats.completed30d],
          ].map(([label, n]) => (
            <View key={label as string} style={{ alignItems: 'center', flex: 1 }}>
              <AppText variant="monoBig" style={{ fontSize: 26, color: label === 'Atrasadas' && n ? p.danger : p.text }}>
                {n}
              </AppText>
              <AppText variant="small" color="muted">
                {label}
              </AppText>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 56, marginTop: spacing.lg }} accessibilityLabel={`Completadas en los últimos 7 días: ${stats.last7.join(', ')}`}>
          {stats.last7.map((n, i) => (
            <View key={i} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
              <View style={{ width: '70%', height: Math.max(3, (n / max) * 40), borderRadius: 4, backgroundColor: n ? color : p.border }} />
              <AppText variant="tiny" color="faint" style={{ fontSize: 8 }}>
                {i === 6 ? 'hoy' : `-${6 - i}`}
              </AppText>
            </View>
          ))}
        </View>
      </Card>

      <AppText variant="h3" style={{ marginTop: spacing.xl }}>
        Objetivos
      </AppText>
      {goals.length === 0 && !goalForm && <EmptyState icon="flag-outline" title="Sin objetivos en este perfil" subtitle="Por ejemplo: completar 10 tareas de estudio a la semana." />}
      {goals.map((g) => {
        const pr = goalProgress(g, data.reminders, data.completions, today);
        return (
          <Card key={g.id} style={{ marginTop: spacing.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Ionicons name={pr.reached ? 'trophy' : 'flag-outline'} size={18} color={pr.reached ? p.secondary : color} />
              <AppText style={{ flex: 1, fontFamily: families.semibold }}>{g.title}</AppText>
              <AppText variant="mono" color="muted">
                {pr.done}/{pr.target}
              </AppText>
            </View>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: p.surfaceAlt, marginTop: spacing.sm, overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: pr.target, now: pr.done }}>
              <View style={{ width: `${pr.ratio * 100}%`, height: '100%', backgroundColor: pr.reached ? p.secondary : color }} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm }}>
              <AppText variant="small" color="faint" style={{ flex: 1 }}>
                {g.metric === 'completions' ? 'Se cuenta solo al completar tareas de este perfil' : 'Progreso anotado a mano'} · {g.period === 'week' ? 'esta semana' : 'este mes'}
              </AppText>
              {g.metric === 'manual' && (
                <>
                  <Button title="−1" compact variant="ghost" onPress={() => container.ws.saveGoal({ ...g, progress: Math.max(0, g.progress - 1) })} />
                  <Button title="+1" compact variant="secondary" onPress={() => container.ws.saveGoal({ ...g, progress: g.progress + 1 })} />
                </>
              )}
              <Pressable
                accessibilityLabel={`Eliminar objetivo ${g.title}`}
                onPress={async () => (await confirmDialog('Eliminar objetivo', `¿Eliminar «${g.title}»?`, 'Eliminar', true)) && container.ws.removeGoal(g.id)}
                style={{ padding: 8 }}
              >
                <Ionicons name="trash-outline" size={18} color={p.danger} />
              </Pressable>
            </View>
          </Card>
        );
      })}
      {goalForm ? (
        <Card style={{ marginTop: spacing.md, gap: spacing.sm }}>
          <Field label="Objetivo" value={goalForm.title} onChangeText={(title) => setGoalForm({ ...goalForm, title })} placeholder="Ej.: Estudiar 5 sesiones" maxLength={120} />
          <Segmented<Goal['metric']>
            value={goalForm.metric}
            onChange={(metric) => setGoalForm({ ...goalForm, metric })}
            options={[
              { value: 'completions', label: 'Contar tareas hechas' },
              { value: 'manual', label: 'Lo anoto yo' },
            ]}
          />
          <Segmented<Goal['period']>
            value={goalForm.period}
            onChange={(period) => setGoalForm({ ...goalForm, period })}
            options={[
              { value: 'week', label: 'Por semana' },
              { value: 'month', label: 'Por mes' },
            ]}
          />
          <Field label="Meta (número)" value={goalForm.target} onChangeText={(target) => setGoalForm({ ...goalForm, target: target.replace(/[^0-9]/g, '') })} keyboardType="number-pad" maxLength={4} />
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Button title="Guardar objetivo" icon="checkmark" onPress={addGoal} style={{ flex: 1 }} />
            <Button title="Cancelar" variant="ghost" onPress={() => setGoalForm(null)} />
          </View>
        </Card>
      ) : (
        <Button title="Añadir objetivo" icon="add" variant="secondary" style={{ marginTop: spacing.md }} onPress={() => setGoalForm({ title: '', target: '5', metric: 'completions', period: 'week' })} />
      )}

      <AppText variant="h3" style={{ marginTop: spacing.xl }}>
        Preferencias de {PROFILE_META[current].label}
      </AppText>
      <Card style={{ marginTop: spacing.sm, gap: spacing.md }}>
        <AppText variant="tiny" color="muted">
          COLOR
        </AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
          {COLORS.map((c) => (
            <Pressable key={c} onPress={() => save({ color: c })} accessibilityRole="radio" accessibilityState={{ selected: c === color }} accessibilityLabel={`Color ${c}`} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c, borderWidth: c === color ? 3 : 0, borderColor: p.text }} />
          ))}
        </View>
        <AppText variant="tiny" color="muted">
          PRIORIDAD POR DEFECTO
        </AppText>
        <Segmented<Priority> value={cfg.defaultPriority} onChange={(defaultPriority) => save({ defaultPriority })} options={PRIORITIES.map((pr) => ({ value: pr, label: PRIORITY_META[pr].label }))} />
        <AppText variant="tiny" color="muted">
          HORA POR DEFECTO
        </AppText>
        <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
          <Chip label="La general" selected={!cfg.defaultTime} onPress={() => save({ defaultTime: null })} />
          <View style={{ width: 130 }}>
            <DateTimeField mode="time" label="Hora" value={cfg.defaultTime ?? settings.defaultTime} display={cfg.defaultTime ?? '—'} onChange={(v) => save({ defaultTime: v })} />
          </View>
        </View>
        <AppText variant="tiny" color="muted">
          CATEGORÍAS QUE SE MUESTRAN PRIMERO
        </AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {categories.map((c) => {
            const on = cfg.categories.includes(c.id as CategoryId);
            return <Chip key={c.id} label={c.label} color={c.color} selected={on} onPress={() => save({ categories: on ? cfg.categories.filter((x) => x !== c.id) : [...cfg.categories, c.id as CategoryId] })} />;
          })}
        </View>
      </Card>
      {error ? (
        <AppText color="danger" style={{ marginTop: spacing.md }}>
          {error}
        </AppText>
      ) : null}
    </Screen>
  );
}
