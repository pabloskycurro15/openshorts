import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import type { ReminderDraft } from '../../ai/commands';
import { BUILTIN_CATEGORY_META, PRIORITY_META } from '../../domain/catalog';
import { addDays, isValidLocalDate, localDateOf, localTimeOf, weekdayOf } from '../../domain/dates';
import { describeRecurrence } from '../../domain/recurrence';
import { NO_RECURRENCE, PRIORITIES, type CategoryId, type Priority, type Recurrence, type Reminder, type Weekday } from '../../domain/types';
import { validateReminderInput, type ValidationErrors } from '../../domain/validation';
import { useApp } from '../../state/AppContext';
import { DateTimeField } from '../../ui/components/DateTimeField';
import { AppText, Banner, Button, Chip, Field, Screen, Segmented } from '../../ui/components/primitives';
import { radius, spacing, families } from '../../ui/theme/theme';
import { AppError, toAppError, toUserMessage } from '../../utils/errors';
import { formatLongDate, formatRelativeDate, WEEKDAYS } from '../../utils/format';

// Lunes primero (España).
const WEEK_ORDER: Weekday[] = [1, 2, 3, 4, 5, 6, 0];
const WEEK_LABELS: Record<number, string> = { 0: 'D', 1: 'L', 2: 'M', 3: 'X', 4: 'J', 5: 'V', 6: 'S' };

interface FormState {
  title: string;
  notes: string;
  category: CategoryId;
  priority: Priority;
  date: string;
  time: string;
  recurrence: Recurrence;
}

/** Estado inicial de un recordatorio nuevo (fecha del calendario o borrador del asistente). */
function initialNewForm(paramDate: string | undefined, rawDraft: string | undefined, defaultTime: string): FormState {
  const now = new Date();
  let draft: Partial<ReminderDraft> = {};
  try {
    draft = rawDraft ? JSON.parse(rawDraft) : {};
  } catch {
    draft = {};
  }
  const date = paramDate && isValidLocalDate(paramDate) ? paramDate : draft.date ?? localDateOf(now);
  // Hora por defecto: la configurada, o la siguiente hora en punto si es hoy y ya pasó.
  let time = draft.time ?? defaultTime;
  if (date === localDateOf(now) && time <= localTimeOf(now)) time = `${String(Math.min(now.getHours() + 1, 23)).padStart(2, '0')}:00`;
  return {
    title: draft.title ?? '',
    notes: draft.notes ?? '',
    category: draft.category ?? 'other',
    priority: draft.priority ?? 'medium',
    date,
    time,
    recurrence: draft.recurrence ?? { ...NO_RECURRENCE },
  };
}

export default function ReminderEditor() {
  const params = useLocalSearchParams<{ id: string; date?: string; draft?: string }>();
  const { container, settings, palette: p } = useApp();
  const isNew = params.id === 'new';
  const [original, setOriginal] = useState<Reminder | null>(null);
  const [form, setForm] = useState<FormState | null>(() =>
    isNew ? initialNewForm(params.date, params.draft, settings.defaultTime) : null,
  );
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (isNew) return;
    let alive = true;
    container.service
      .getReminder(params.id)
      .then((r) => {
        if (!alive) return;
        setOriginal(r);
        setForm({ title: r.title, notes: r.notes, category: r.category, priority: r.priority, date: r.startDate, time: r.time, recurrence: r.recurrence });
      })
      .catch(() => {
        if (!alive) return;
        Alert.alert('No encontrado', 'Este recordatorio ya no existe.');
        router.back();
      });
    return () => {
      alive = false;
    };
  }, [params.id, isNew, container]);

  const today = localDateOf(new Date());
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const setRec = (patch: Partial<Recurrence>) => setForm((f) => (f ? { ...f, recurrence: { ...f.recurrence, ...patch } } : f));

  const recurrenceText = useMemo(() => (form ? describeRecurrence({ startDate: form.date, recurrence: form.recurrence }) : ''), [form]);

  if (!form) return <Screen>{null}</Screen>;

  const save = async () => {
    const v = validateReminderInput(form);
    if (!v.ok) {
      setErrors(v.errors);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      if (isNew) await container.service.createReminder(form);
      else await container.service.updateReminder(params.id, form);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      const sync = container.service.getSyncStatus();
      if (sync.error) Alert.alert('Guardado', toUserMessage(new AppError('notifications_failed', '')));
      router.back();
    } catch (e) {
      const err = toAppError(e);
      if (err.code === 'validation' && err.details && typeof err.details === 'object') setErrors(err.details as ValidationErrors);
      setNotice(err.code === 'validation' ? err.message : toUserMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    if (!original) return;
    Alert.alert('Eliminar recordatorio', original.recurrence.freq !== 'none' ? 'Se eliminará toda la serie y sus avisos.' : '¿Seguro? Esta acción no se puede deshacer.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          try {
            await container.service.deleteReminder(original.id);
            router.back();
          } catch (e) {
            setNotice(toUserMessage(e));
          }
        },
      },
    ]);
  };

  const toggleDone = async () => {
    if (!original) return;
    try {
      const r = original.status === 'completed' ? await container.service.uncompleteReminder(original.id) : await container.service.completeReminder(original.id);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      if (r.status === 'pending' && original.recurrence.freq !== 'none' && original.status === 'pending') {
        setNotice(`Hecho. La próxima aparición es ${formatRelativeDate(r.date, today)} a las ${r.time}.`);
        setOriginal(r);
      } else router.back();
    } catch (e) {
      setNotice(toUserMessage(e));
    }
  };

  const snooze = async () => {
    if (!original) return;
    try {
      const at = await container.service.snoozeReminder(original.id, 10);
      setNotice(`Te avisaré de nuevo a las ${localTimeOf(at)}.`);
    } catch (e) {
      setNotice(toUserMessage(e));
    }
  };

  const categories = [...Object.values(BUILTIN_CATEGORY_META), ...settings.customCategories.map((c) => ({ id: c.id, label: c.name, color: c.color }))];
  const rec = form.recurrence;
  const weekdays = rec.weekdays.length ? rec.weekdays : [weekdayOf(form.date)];

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: isNew ? 'Nuevo recordatorio' : 'Editar recordatorio' }} />
      <Screen edges={['bottom']}>
        {original && original.status === 'pending' && (
          <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.lg }}>
            <Button title="Completar" icon="checkmark-circle-outline" onPress={toggleDone} style={{ flex: 1 }} compact />
            <Button title="Posponer 10 min" icon="alarm-outline" variant="secondary" onPress={snooze} style={{ flex: 1 }} compact />
          </View>
        )}
        {original && original.status === 'completed' && (
          <Button title="Marcar como pendiente" icon="refresh-outline" variant="secondary" onPress={toggleDone} style={{ marginBottom: spacing.lg }} compact />
        )}
        {original && original.recurrence.freq !== 'none' && original.status === 'pending' && (
          <AppText variant="small" color="muted" style={{ marginBottom: spacing.md }}>
            Próxima aparición: {formatLongDate(original.date)} a las {original.time}
          </AppText>
        )}

        <Field label="Título" value={form.title} onChangeText={(t) => set('title', t)} placeholder="Ej.: Estudiar inglés" error={errors.title} maxLength={200} autoFocus={isNew && !form.title} returnKeyType="done" />

        <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: errors.date || errors.time ? 4 : spacing.md }}>
          <DateTimeField mode="date" label={rec.freq === 'none' ? 'Fecha' : 'Empieza'} value={form.date} display={formatRelativeDate(form.date, today).replace(/^el /, '').replace(/^./, (c) => c.toUpperCase())} onChange={(v) => set('date', v)} />
          <View style={{ width: 120 }}>
            <DateTimeField mode="time" label="Hora" value={form.time} display={form.time} onChange={(v) => set('time', v)} />
          </View>
        </View>
        {(errors.date || errors.time) && (
          <AppText variant="small" color="danger" style={{ marginBottom: spacing.md }}>
            {errors.date ?? errors.time}
          </AppText>
        )}

        <AppText variant="tiny" color="muted" style={{ marginBottom: 6 }}>
          CATEGORÍA
        </AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.lg }}>
          {categories.map((c) => (
            <Chip key={c.id} label={c.label} color={c.color} selected={form.category === c.id} onPress={() => set('category', c.id as CategoryId)} />
          ))}
          <Chip label="Gestionar" icon="add" onPress={() => router.push('/settings/categories')} />
        </View>

        <AppText variant="tiny" color="muted" style={{ marginBottom: 6 }}>
          PRIORIDAD
        </AppText>
        <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.lg }}>
          {PRIORITIES.map((pr) => (
            <Pressable
              key={pr}
              onPress={() => set('priority', pr)}
              accessibilityRole="radio"
              accessibilityState={{ selected: form.priority === pr }}
              accessibilityLabel={`Prioridad ${PRIORITY_META[pr].label}`}
              style={{
                flex: 1,
                minHeight: 44,
                borderRadius: radius.md,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 1.5,
                borderColor: form.priority === pr ? PRIORITY_META[pr].color : p.border,
                backgroundColor: form.priority === pr ? `${PRIORITY_META[pr].color}1F` : p.surface,
                gap: 2,
              }}
            >
              <View style={{ flexDirection: 'row', gap: 2 }}>
                {Array.from({ length: PRIORITY_META[pr].rank + 1 }).map((_, i) => (
                  <View key={i} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: PRIORITY_META[pr].color }} />
                ))}
              </View>
              <AppText variant="small" style={{ fontFamily: families.semibold, color: form.priority === pr ? PRIORITY_META[pr].color : p.textMuted }}>
                {PRIORITY_META[pr].label}
              </AppText>
            </Pressable>
          ))}
        </View>

        <AppText variant="tiny" color="muted" style={{ marginBottom: 6 }}>
          REPETICIÓN
        </AppText>
        <Segmented
          value={rec.freq}
          onChange={(freq) => setRec({ freq, interval: 1, weekdays: freq === 'weekly' ? [weekdayOf(form.date)] : [], until: freq === 'none' ? null : rec.until })}
          options={[
            { value: 'none', label: 'No' },
            { value: 'daily', label: 'Días' },
            { value: 'weekly', label: 'Semanas' },
            { value: 'monthly', label: 'Meses' },
          ]}
        />
        {rec.freq !== 'none' && (
          <View style={{ backgroundColor: p.surface, borderRadius: radius.md, borderWidth: 1, borderColor: p.border, padding: spacing.md, marginTop: spacing.sm, gap: spacing.md }}>
            <Stepper
              label={rec.freq === 'daily' ? (rec.interval === 1 ? 'Cada día' : `Cada ${rec.interval} días`) : rec.freq === 'weekly' ? (rec.interval === 1 ? 'Cada semana' : `Cada ${rec.interval} semanas`) : rec.interval === 1 ? 'Cada mes' : `Cada ${rec.interval} meses`}
              value={rec.interval}
              onChange={(interval) => setRec({ interval })}
            />
            {rec.freq === 'weekly' && (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                {WEEK_ORDER.map((d) => {
                  const sel = weekdays.includes(d);
                  return (
                    <Pressable
                      key={d}
                      onPress={() => {
                        const next = sel ? weekdays.filter((x) => x !== d) : [...weekdays, d];
                        if (next.length) setRec({ weekdays: next as Weekday[] });
                      }}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: sel }}
                      accessibilityLabel={WEEKDAYS[d]}
                      style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: sel ? p.primary : p.surfaceAlt }}
                    >
                      <AppText style={{ fontFamily: families.bold, color: sel ? p.onPrimary : p.textMuted }}>{WEEK_LABELS[d]}</AppText>
                    </Pressable>
                  );
                })}
              </View>
            )}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Segmented
                value={rec.until ? 'until' : 'forever'}
                onChange={(v) => setRec({ until: v === 'forever' ? null : addDays(form.date, 30) })}
                options={[
                  { value: 'forever', label: 'Sin fin' },
                  { value: 'until', label: 'Hasta una fecha' },
                ]}
              />
            </View>
            {rec.until && <DateTimeField mode="date" label="Termina" value={rec.until} minimumDate={form.date} display={formatLongDate(rec.until)} onChange={(until) => setRec({ until })} />}
            <AppText variant="small" color="muted">
              <Ionicons name="repeat" size={13} /> {recurrenceText}
            </AppText>
          </View>
        )}
        {errors.recurrence && (
          <AppText variant="small" color="danger" style={{ marginTop: 6 }}>
            {errors.recurrence}
          </AppText>
        )}

        <View style={{ height: spacing.lg }} />
        <Field label="Notas" value={form.notes} onChangeText={(t) => set('notes', t)} placeholder="Detalles opcionales" multiline style={{ minHeight: 90, textAlignVertical: 'top' }} error={errors.notes} maxLength={2000} />

        {notice && <Banner title={notice} />}

        <Button title={isNew ? 'Guardar recordatorio' : 'Guardar cambios'} icon="checkmark" onPress={save} loading={saving} style={{ marginTop: spacing.lg }} />
        {!isNew && <Button title="Eliminar" icon="trash-outline" variant="ghost" onPress={remove} style={{ marginTop: spacing.sm }} />}
      </Screen>
    </KeyboardAvoidingView>
  );
}

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const p = useApp().palette;
  const btn = (icon: 'remove' | 'add', delta: number) => (
    <Pressable
      onPress={() => onChange(Math.min(365, Math.max(1, value + delta)))}
      accessibilityRole="button"
      accessibilityLabel={delta > 0 ? 'Aumentar intervalo' : 'Reducir intervalo'}
      style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: p.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}
    >
      <Ionicons name={icon} size={18} color={p.text} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }} accessibilityLabel={label}>
      <AppText style={{ flex: 1, fontFamily: families.semibold }}>{label}</AppText>
      {btn('remove', -1)}
      <AppText variant="h3" style={{ minWidth: 28, textAlign: 'center' }}>
        {value}
      </AppText>
      {btn('add', 1)}
    </View>
  );
}
