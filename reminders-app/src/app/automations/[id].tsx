import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { ACTION_LABEL, actionsFor, TRIGGER_LABEL, type Action, type ActionType, type Rule, type TriggerType } from '../../domain/automations';
import { BUILTIN_CATEGORY_META, PRIORITY_META } from '../../domain/catalog';
import { PROFILES, type ProfileId } from '../../domain/extras';
import { PROFILE_META } from '../../domain/profiles';
import { PRIORITIES, type CategoryId, type Priority } from '../../domain/types';
import { useApp } from '../../state/AppContext';
import { DateTimeField } from '../../ui/components/DateTimeField';
import { confirmDialog } from '../../ui/components/Dialog';
import { AppText, Banner, Button, Card, Chip, Field, Screen } from '../../ui/components/primitives';
import { families, spacing } from '../../ui/theme/theme';
import { toUserMessage } from '../../utils/errors';

function defaultAction(t: ActionType): Action {
  switch (t) {
    case 'set_priority':
      return { type: t, priority: 'high' };
    case 'set_profile':
      return { type: t, profile: 'work' };
    case 'set_duration':
      return { type: t, minutes: 30 };
    case 'add_subtasks':
      return { type: t, items: [] };
    case 'create_followup':
      return { type: t, title: 'Seguimiento: {titulo}', days: 1, time: '18:00' };
    case 'raise_due_soon':
      return { type: t, days: 1, priority: 'high' };
    default:
      return { type: t } as Action;
  }
}

export default function RuleEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const { container, settings, palette: p } = useApp();
  const [rule, setRule] = useState<Partial<Rule> | null>(isNew ? { name: '', enabled: true, trigger: { type: 'created' }, conditions: {}, action: { type: 'set_priority', priority: 'high' } } : null);
  const [subtasksText, setSubtasksText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (isNew) return;
    container.ws.rules().then((all) => {
      const r = all.find((x) => x.id === id);
      if (!r) return router.back();
      setRule(r);
      if (r.action.type === 'add_subtasks') setSubtasksText(r.action.items.join('\n'));
    });
  }, [id, isNew, container]);

  if (!rule || !rule.trigger || !rule.action) return <Screen edges={['bottom']}>{null}</Screen>;
  const set = (patch: Partial<Rule>) => setRule((r) => ({ ...r, ...patch }));
  const setCond = (patch: Partial<Rule['conditions']>) => set({ conditions: { ...rule.conditions, ...patch } });
  const action = rule.action;
  const categories = [...Object.values(BUILTIN_CATEGORY_META), ...settings.customCategories.map((c) => ({ id: c.id, label: c.name, color: c.color }))];

  const save = async () => {
    setError(null);
    const final = action.type === 'add_subtasks' ? { ...rule, action: { type: 'add_subtasks' as const, items: subtasksText.split('\n') } } : rule;
    try {
      await container.ws.saveRule(final);
      router.back();
    } catch (e) {
      setError(toUserMessage(e));
    }
  };

  const remove = async () => {
    if (!rule.id || !(await confirmDialog('Eliminar regla', `¿Eliminar «${rule.name}» y su historial?`, 'Eliminar', true))) return;
    await container.ws.removeRule(rule.id);
    router.back();
  };

  const runNow = async () => {
    if (!rule.id) return;
    const stored = (await container.ws.rules()).find((r) => r.id === rule.id);
    if (!stored) return;
    const what =
      stored.action.type === 'raise_due_soon'
        ? 'Se subirá la prioridad de las tareas que vencen pronto y cumplan las condiciones.'
        : stored.action.type === 'suggest_reschedule'
          ? 'Se calcularán sugerencias de fecha para lo atrasado. No se moverá nada.'
          : 'Se pasarán a hoy las tareas atrasadas que cumplan las condiciones.';
    if (!(await confirmDialog('Ejecutar ahora', what, 'Ejecutar'))) return;
    try {
      setNotice(await container.automations.runDaily(stored));
      setRule((await container.ws.rules()).find((r) => r.id === rule.id) ?? rule);
    } catch (e) {
      setError(toUserMessage(e));
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: isNew ? 'Nueva regla' : 'Editar regla' }} />
      <Field label="Nombre" value={rule.name ?? ''} onChangeText={(name) => set({ name })} placeholder="Ej.: Exámenes siempre urgentes" maxLength={80} />

      <AppText variant="tiny" color="muted" style={{ marginBottom: 6 }}>
        1 · CUÁNDO
      </AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {(Object.keys(TRIGGER_LABEL) as TriggerType[]).map((t) => (
          <Chip key={t} label={TRIGGER_LABEL[t]} selected={rule.trigger!.type === t} onPress={() => set({ trigger: t === 'daily' ? { type: t, time: '08:00' } : { type: t }, action: defaultAction(actionsFor(t)[0]) })} />
        ))}
      </View>
      {rule.trigger.type === 'daily' && (
        <View style={{ width: 140, marginTop: spacing.sm }}>
          <DateTimeField mode="time" label="Hora" value={rule.trigger.time ?? '08:00'} display={rule.trigger.time ?? '08:00'} onChange={(time) => set({ trigger: { type: 'daily', time } })} />
        </View>
      )}

      <AppText variant="tiny" color="muted" style={{ marginTop: spacing.xl, marginBottom: 6 }}>
        2 · SOLO SI (OPCIONAL)
      </AppText>
      <Card style={{ gap: spacing.sm }}>
        <AppText variant="small" color="muted">
          Perfil
        </AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          <Chip label="Cualquiera" selected={!rule.conditions?.profile} onPress={() => setCond({ profile: null })} />
          {PROFILES.map((pr) => (
            <Chip key={pr} label={PROFILE_META[pr].label} color={PROFILE_META[pr].color} selected={rule.conditions?.profile === pr} onPress={() => setCond({ profile: pr })} />
          ))}
        </View>
        <AppText variant="small" color="muted">
          Categoría
        </AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          <Chip label="Cualquiera" selected={!rule.conditions?.category} onPress={() => setCond({ category: null })} />
          {categories.map((c) => (
            <Chip key={c.id} label={c.label} color={c.color} selected={rule.conditions?.category === c.id} onPress={() => setCond({ category: c.id as CategoryId })} />
          ))}
        </View>
        <AppText variant="small" color="muted">
          Prioridad
        </AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          <Chip label="Cualquiera" selected={!rule.conditions?.priority} onPress={() => setCond({ priority: null })} />
          {PRIORITIES.map((pr) => (
            <Chip key={pr} label={PRIORITY_META[pr].label} color={PRIORITY_META[pr].color} selected={rule.conditions?.priority === pr} onPress={() => setCond({ priority: pr })} />
          ))}
        </View>
        <Field label="El título contiene" value={rule.conditions?.titleContains ?? ''} onChangeText={(t) => setCond({ titleContains: t })} placeholder="Ej.: entrega" maxLength={60} />
      </Card>

      <AppText variant="tiny" color="muted" style={{ marginTop: spacing.xl, marginBottom: 6 }}>
        3 · ENTONCES
      </AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {actionsFor(rule.trigger.type).map((t) => (
          <Chip key={t} label={ACTION_LABEL[t]} selected={action.type === t} onPress={() => set({ action: defaultAction(t) })} />
        ))}
      </View>
      <Card style={{ marginTop: spacing.sm, gap: spacing.sm }}>
        {action.type === 'set_priority' && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {PRIORITIES.map((pr) => (
              <Chip key={pr} label={PRIORITY_META[pr].label} color={PRIORITY_META[pr].color} selected={action.priority === pr} onPress={() => set({ action: { type: 'set_priority', priority: pr as Priority } })} />
            ))}
          </View>
        )}
        {action.type === 'set_profile' && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {PROFILES.map((pr) => (
              <Chip key={pr} label={PROFILE_META[pr].label} color={PROFILE_META[pr].color} selected={action.profile === pr} onPress={() => set({ action: { type: 'set_profile', profile: pr as ProfileId } })} />
            ))}
          </View>
        )}
        {action.type === 'set_duration' && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {[15, 30, 45, 60, 90, 120].map((m) => (
              <Chip key={m} label={`${m} min`} selected={action.minutes === m} onPress={() => set({ action: { type: 'set_duration', minutes: m } })} />
            ))}
          </View>
        )}
        {action.type === 'add_subtasks' && <Field label="Subtareas (una por línea)" value={subtasksText} onChangeText={setSubtasksText} multiline style={{ minHeight: 100, textAlignVertical: 'top' }} />}
        {action.type === 'lock' && <AppText color="muted">Marca la tarea como horario fijo: el planificador no la moverá.</AppText>}
        {action.type === 'create_followup' && (
          <>
            <Field label="Título (usa {titulo} para el original)" value={action.title} onChangeText={(title) => set({ action: { ...action, title } })} maxLength={200} />
            <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' }}>
              <View style={{ flex: 1 }}>
                <Field label="Días después" value={String(action.days)} onChangeText={(t) => set({ action: { ...action, days: Number(t.replace(/\D/g, '') || 0) } })} keyboardType="number-pad" maxLength={3} />
              </View>
              <View style={{ width: 130, marginBottom: spacing.md }}>
                <DateTimeField mode="time" label="Hora" value={action.time} display={action.time} onChange={(time) => set({ action: { ...action, time } })} />
              </View>
            </View>
          </>
        )}
        {action.type === 'raise_due_soon' && (
          <>
            <AppText color="muted">Las tareas pendientes que vencen en los próximos días suben a esta prioridad (nunca se baja ninguna).</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {[0, 1, 2, 3, 7].map((d) => (
                <Chip key={d} label={d === 0 ? 'Vence hoy' : `En ${d} ${d === 1 ? 'día' : 'días'}`} selected={action.days === d} onPress={() => set({ action: { ...action, days: d } })} />
              ))}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {PRIORITIES.filter((pr) => pr === 'high' || pr === 'urgent').map((pr) => (
                <Chip key={pr} label={PRIORITY_META[pr].label} color={PRIORITY_META[pr].color} selected={action.priority === pr} onPress={() => set({ action: { ...action, priority: pr as Priority } })} />
              ))}
            </View>
          </>
        )}
        {action.type === 'suggest_reschedule' && <AppText color="muted">Propone el día más libre de la semana para cada tarea atrasada y lo apunta en el historial. No mueve nada: tú decides en Planificar → Carga.</AppText>}
        {action.type === 'move_overdue_today' && <AppText color="muted">Las tareas atrasadas (sin repetición y sin horario fijo) pasan a hoy, a su misma hora.</AppText>}
      </Card>

      {error && <Banner tone="danger" title={error} />}
      {notice && <Banner title={notice} />}

      <Button title={isNew ? 'Crear regla' : 'Guardar cambios'} icon="checkmark" style={{ marginTop: spacing.xl }} onPress={save} />
      {!isNew && rule.trigger.type === 'daily' && <Button title="Ejecutar ahora" icon="play-outline" variant="secondary" style={{ marginTop: spacing.sm }} onPress={runNow} />}
      {!isNew && <Button title="Eliminar regla" icon="trash-outline" variant="ghost" style={{ marginTop: spacing.sm }} onPress={remove} />}

      {!isNew && (rule.history?.length ?? 0) > 0 && (
        <>
          <AppText variant="tiny" color="muted" style={{ marginTop: spacing.xl, marginBottom: spacing.sm }}>
            HISTORIAL DE EJECUCIONES
          </AppText>
          {rule.history!.map((h, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: spacing.sm, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: p.border }}>
              <Ionicons name={h.ok ? 'checkmark-circle' : 'alert-circle'} size={16} color={h.ok ? p.success : p.danger} />
              <View style={{ flex: 1 }}>
                <AppText variant="small" style={{ fontFamily: families.medium }}>
                  {h.summary}
                </AppText>
                <AppText variant="small" color="faint">
                  {new Date(h.at).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })}
                </AppText>
              </View>
            </View>
          ))}
        </>
      )}
    </Screen>
  );
}
