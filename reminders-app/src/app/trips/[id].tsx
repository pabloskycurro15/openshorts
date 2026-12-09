/**
 * Detalle de un viaje. Todo es editable por el usuario. El plan de la IA es
 * una sugerencia que se revisa antes de guardarla; nunca crea reservas.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { suggestTripPlan } from '../../ai/tools';
import { localDateOf } from '../../domain/dates';
import { BOOKING_LABEL, checklistProgress, planToText, TRANSPORT_LABEL, tripCountdown, tripPhase, type CheckItem, type Trip, type TripBooking, type TripPlanSuggestion, type TripTransport } from '../../domain/trips';
import { useApp, useLiveQuery } from '../../state/AppContext';
import { DateTimeField } from '../../ui/components/DateTimeField';
import { confirmDialog } from '../../ui/components/Dialog';
import { ReminderItem } from '../../ui/components/ReminderItem';
import { AppText, Banner, Button, Card, Chip, Field, Screen } from '../../ui/components/primitives';
import { alpha, families, radius, spacing } from '../../ui/theme/theme';
import { toUserMessage } from '../../utils/errors';
import { formatLongDate } from '../../utils/format';

const uid = () => `i${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export default function TripDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { container, palette: p } = useApp();
  const today = localDateOf(new Date());
  const [trip, setTrip] = useState<Trip | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<TripPlanSuggestion | null>(null);
  const [busy, setBusy] = useState(false);
  const [editBasics, setEditBasics] = useState(false);
  const linked = useLiveQuery(async (c) => (await c.service.getReminders()).filter((r) => r.tripId === id), [id]).data ?? [];

  useEffect(() => {
    container.ws.trip(id).then((t) => (t ? setTrip(t) : router.back()));
  }, [id, container]);

  if (!trip) return <Screen edges={['bottom']}>{null}</Screen>;

  const save = async (next: Trip) => {
    setTrip(next);
    setError(null);
    try {
      setTrip(await container.ws.saveTrip(next));
    } catch (e) {
      setError(toUserMessage(e));
    }
  };
  const patch = (k: Partial<Trip>) => save({ ...trip, ...k });

  const askPlan = async () => {
    const t = container.getAiTransport();
    if (!t) {
      setError('La IA no está disponible: inicia sesión o configúrala en Ajustes → Gemini.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setPlan(await suggestTripPlan(t, trip, await container.memoryContext()));
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const newReminder = (title: string, date: string | null, time: string | null) =>
    router.push({ pathname: '/reminder/[id]', params: { id: 'new', trip: trip.id, title, date: date ?? trip.startDate, ...(time ? { time } : {}) } });

  const pack = checklistProgress(trip.packing);
  const docs = checklistProgress(trip.documents);

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: trip.name }} />
      <Card glow={p.secondary}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Ionicons name="airplane" size={26} color={p.secondary} />
          <View style={{ flex: 1 }}>
            <AppText variant="h2">{trip.destination}</AppText>
            <AppText color="muted">
              {formatLongDate(trip.startDate)} → {formatLongDate(trip.endDate)}
            </AppText>
          </View>
          <Pressable onPress={() => setEditBasics((v) => !v)} accessibilityLabel="Editar datos del viaje" style={{ padding: 6 }}>
            <Ionicons name="create-outline" size={20} color={p.textMuted} />
          </Pressable>
        </View>
        <AppText variant="monoBig" style={{ color: p.secondary, fontSize: 24, marginTop: spacing.md }}>
          {tripCountdown(trip, today)}
        </AppText>
        {editBasics && (
          <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
            <Field label="Nombre" value={trip.name} onChangeText={(name) => setTrip({ ...trip, name })} onBlur={() => patch({})} maxLength={160} />
            <Field label="Destino" value={trip.destination} onChangeText={(destination) => setTrip({ ...trip, destination })} onBlur={() => patch({})} maxLength={160} />
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <DateTimeField mode="date" label="Ida" value={trip.startDate} display={formatLongDate(trip.startDate)} onChange={(startDate) => patch({ startDate, endDate: trip.endDate < startDate ? startDate : trip.endDate })} />
              <DateTimeField mode="date" label="Vuelta" value={trip.endDate} minimumDate={trip.startDate} display={formatLongDate(trip.endDate)} onChange={(endDate) => patch({ endDate })} />
            </View>
          </View>
        )}
      </Card>
      {error && <Banner tone="danger" title={error} />}

      {/* Transportes */}
      <Section title="Transportes" icon="train-outline" onAdd={() => patch({ transports: [...trip.transports, { id: uid(), mode: 'plane', from: '', to: trip.destination, date: trip.startDate, time: null, reference: '' }] })}>
        {trip.transports.map((t) => (
          <TransportRow
            key={t.id}
            value={t}
            onChange={(v) => setTrip({ ...trip, transports: trip.transports.map((x) => (x.id === t.id ? v : x)) })}
            onCommit={(v) => patch({ transports: trip.transports.map((x) => (x.id === t.id ? (v ?? x) : x)) })}
            onRemove={() => patch({ transports: trip.transports.filter((x) => x.id !== t.id) })}
            onRemind={() => newReminder(`${TRANSPORT_LABEL[t.mode]} ${t.from || ''}→${t.to || ''}`.trim(), t.date, t.time)}
          />
        ))}
      </Section>

      {/* Reservas */}
      <Section title="Reservas que ya tengo" icon="bed-outline" hint="Solo las que tú confirmes. Órbita no reserva nada." onAdd={() => patch({ bookings: [...trip.bookings, { id: uid(), kind: 'lodging', name: '', date: trip.startDate, reference: '' }] })}>
        {trip.bookings.map((b) => (
          <BookingRow
            key={b.id}
            value={b}
            onChange={(v) => setTrip({ ...trip, bookings: trip.bookings.map((x) => (x.id === b.id ? v : x)) })}
            onCommit={(v) => patch({ bookings: v ? trip.bookings.map((x) => (x.id === b.id ? v : x)) : trip.bookings })}
            onRemove={() => patch({ bookings: trip.bookings.filter((x) => x.id !== b.id) })}
          />
        ))}
      </Section>

      <Checklist title={`Maleta ${pack.total ? `· ${pack.done}/${pack.total}` : ''}`} icon="briefcase-outline" items={trip.packing} onChange={(packing) => patch({ packing })} placeholder="Añadir a la maleta" />
      <Checklist title={`Documentos ${docs.total ? `· ${docs.done}/${docs.total}` : ''}`} icon="document-text-outline" items={trip.documents} onChange={(documents) => patch({ documents })} placeholder="Ej.: Pasaporte, seguro, visado…" />

      {/* Actividades */}
      <Section title="Actividades" icon="map-outline" onAdd={() => patch({ activities: [...trip.activities, { id: uid(), title: '', date: trip.startDate, time: null }] })}>
        {trip.activities.map((a) => (
          <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm }}>
            <TextInput
              value={a.title}
              placeholder="Actividad"
              placeholderTextColor={p.textFaint}
              onChangeText={(title) => setTrip({ ...trip, activities: trip.activities.map((x) => (x.id === a.id ? { ...x, title } : x)) })}
              onBlur={() => patch({})}
              accessibilityLabel="Actividad"
              style={{ flex: 1, minHeight: 44, color: p.text, borderBottomWidth: 1, borderBottomColor: p.border, fontFamily: families.regular }}
            />
            <View style={{ width: 120 }}>
              <DateTimeField mode="date" label="Día" value={a.date ?? trip.startDate} minimumDate={trip.startDate} display={a.date ? a.date.slice(5).split('-').reverse().join('/') : '—'} onChange={(date) => patch({ activities: trip.activities.map((x) => (x.id === a.id ? { ...x, date } : x)) })} />
            </View>
            <Pressable onPress={() => a.title.trim() && newReminder(a.title, a.date, a.time)} accessibilityLabel={`Crear recordatorio para ${a.title}`} style={{ padding: 6 }}>
              <Ionicons name="alarm-outline" size={20} color={p.primary} />
            </Pressable>
            <Pressable onPress={() => patch({ activities: trip.activities.filter((x) => x.id !== a.id) })} accessibilityLabel="Eliminar actividad" style={{ padding: 6 }}>
              <Ionicons name="close" size={18} color={p.danger} />
            </Pressable>
          </View>
        ))}
      </Section>

      {/* Recordatorios vinculados */}
      <Section title={`Recordatorios del viaje (${linked.length})`} icon="alarm-outline" onAdd={() => newReminder('', trip.startDate, null)}>
        {linked.map((r) => (
          <ReminderItem key={r.id} reminder={r} today={today} showDate onPress={() => router.push(`/reminder/${r.id}`)} onToggle={() => (r.status === 'completed' ? container.service.uncompleteReminder(r.id) : container.service.completeReminder(r.id))} />
        ))}
      </Section>

      <AppText variant="tiny" color="muted" style={{ marginTop: spacing.xl, marginBottom: spacing.sm }}>
        NOTAS
      </AppText>
      <Field label="Notas del viaje" value={trip.notes} onChangeText={(notes) => setTrip({ ...trip, notes })} onBlur={() => patch({})} multiline style={{ minHeight: 90, textAlignVertical: 'top' }} maxLength={4000} />

      {/* Plan con IA */}
      <Card style={{ marginTop: spacing.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Ionicons name="sparkles-outline" size={18} color={p.primary} />
          <AppText style={{ flex: 1, fontFamily: families.semibold }}>Plan sugerido por la IA</AppText>
        </View>
        <AppText variant="small" color="muted" style={{ marginTop: 4 }}>
          Se envían destino, fechas, actividades y tipos de transporte/reserva (nunca localizadores ni referencias). Es orientativo: verifica horarios y precios.
        </AppText>
        {trip.aiPlan && !plan && (
          <View style={{ marginTop: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: p.surfaceAlt }}>
            <AppText variant="small">{trip.aiPlan}</AppText>
            <Button title="Borrar plan guardado" variant="ghost" compact onPress={() => patch({ aiPlan: null })} style={{ alignSelf: 'flex-start', marginTop: spacing.sm }} />
          </View>
        )}
        {plan ? (
          <View style={{ marginTop: spacing.sm, gap: spacing.sm }}>
            {plan.days.map((d) => (
              <View key={d.date}>
                <AppText variant="tiny" color="primary">
                  {formatLongDate(d.date)}
                </AppText>
                {d.items.map((i, k) => (
                  <AppText key={k} variant="small">
                    • {i}
                  </AppText>
                ))}
              </View>
            ))}
            {plan.tips.length > 0 && (
              <AppText variant="small" color="muted">
                {plan.tips.map((t) => `💡 ${t}`).join('\n')}
              </AppText>
            )}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              <Button title="Guardar plan" icon="save-outline" compact onPress={() => (patch({ aiPlan: planToText(plan) }), setPlan(null))} />
              {plan.packing.length > 0 && (
                <Button
                  title={`Añadir ${plan.packing.length} a la maleta`}
                  icon="briefcase-outline"
                  variant="secondary"
                  compact
                  onPress={() => {
                    const have = new Set(trip.packing.map((x) => x.title.toLowerCase()));
                    patch({ packing: [...trip.packing, ...plan.packing.filter((x) => !have.has(x.toLowerCase())).map((title) => ({ id: uid(), title, done: false }))] });
                  }}
                />
              )}
              <Button title="Descartar" variant="ghost" compact onPress={() => setPlan(null)} />
            </View>
          </View>
        ) : (
          <Button title={trip.aiPlan ? 'Generar otra propuesta' : 'Generar plan'} icon="sparkles-outline" variant="secondary" compact loading={busy} onPress={askPlan} style={{ alignSelf: 'flex-start', marginTop: spacing.sm }} />
        )}
      </Card>

      <Button
        title="Eliminar viaje"
        icon="trash-outline"
        variant="ghost"
        style={{ marginTop: spacing.xl }}
        onPress={async () => {
          if (!(await confirmDialog('Eliminar viaje', `Se borrará «${trip.name}». Sus recordatorios se conservan sin viaje asociado.`, 'Eliminar', true))) return;
          for (const r of linked) await container.service.updateReminder(r.id, { tripId: null });
          await container.ws.removeTrip(trip.id);
          router.back();
        }}
      />
      {tripPhase(trip, today) === 'past' && (
        <AppText variant="small" color="faint" style={{ marginTop: spacing.sm }}>
          Este viaje ya terminó.
        </AppText>
      )}
    </Screen>
  );
}

function Section({ title, icon, hint, onAdd, children }: { title: string; icon: string; hint?: string; onAdd: () => void; children: React.ReactNode }) {
  const p = useApp().palette;
  return (
    <View style={{ marginTop: spacing.xl }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm }}>
        <Ionicons name={icon as 'map-outline'} size={16} color={p.textMuted} />
        <AppText variant="tiny" color="muted" style={{ flex: 1 }}>
          {title.toUpperCase()}
        </AppText>
        <Pressable onPress={onAdd} accessibilityRole="button" accessibilityLabel={`Añadir en ${title}`} hitSlop={8} style={{ padding: 4 }}>
          <Ionicons name="add-circle" size={22} color={p.primary} />
        </Pressable>
      </View>
      {hint ? (
        <AppText variant="small" color="faint" style={{ marginBottom: spacing.sm }}>
          {hint}
        </AppText>
      ) : null}
      {children}
    </View>
  );
}

function TransportRow({ value: t, onChange, onCommit, onRemove, onRemind }: { value: TripTransport; onChange: (v: TripTransport) => void; onCommit: (v?: TripTransport) => void; onRemove: () => void; onRemind: () => void }) {
  const p = useApp().palette;
  const input = { flex: 1, minHeight: 40, color: p.text, borderBottomWidth: 1, borderBottomColor: p.border, fontFamily: families.regular } as const;
  return (
    <Card style={{ marginBottom: spacing.sm, gap: spacing.sm, padding: spacing.md }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {(Object.keys(TRANSPORT_LABEL) as TripTransport['mode'][]).map((m) => (
          <Chip key={m} label={TRANSPORT_LABEL[m]} selected={t.mode === m} onPress={() => onCommit({ ...t, mode: m })} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <TextInput value={t.from} placeholder="Desde" placeholderTextColor={p.textFaint} onChangeText={(from) => onChange({ ...t, from })} onBlur={() => onCommit()} style={input} accessibilityLabel="Desde" />
        <TextInput value={t.to} placeholder="Hasta" placeholderTextColor={p.textFaint} onChangeText={(to) => onChange({ ...t, to })} onBlur={() => onCommit()} style={input} accessibilityLabel="Hasta" />
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' }}>
        <DateTimeField mode="date" label="Fecha" value={t.date ?? localDateOf(new Date())} display={t.date ? formatLongDate(t.date) : '—'} onChange={(date) => onCommit({ ...t, date })} />
        <View style={{ width: 100 }}>
          <DateTimeField mode="time" label="Hora" value={t.time ?? '09:00'} display={t.time ?? '—'} onChange={(time) => onCommit({ ...t, time })} />
        </View>
      </View>
      <TextInput value={t.reference} placeholder="Localizador (opcional, solo para ti)" placeholderTextColor={p.textFaint} onChangeText={(reference) => onChange({ ...t, reference })} onBlur={() => onCommit()} style={input} maxLength={60} accessibilityLabel="Localizador" />
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button title="Crear recordatorio" icon="alarm-outline" compact variant="secondary" onPress={onRemind} />
        <Button title="Quitar" icon="close" compact variant="ghost" onPress={onRemove} />
      </View>
    </Card>
  );
}

function BookingRow({ value: b, onChange, onCommit, onRemove }: { value: TripBooking; onChange: (v: TripBooking) => void; onCommit: (v?: TripBooking) => void; onRemove: () => void }) {
  const p = useApp().palette;
  const input = { flex: 1, minHeight: 40, color: p.text, borderBottomWidth: 1, borderBottomColor: p.border, fontFamily: families.regular } as const;
  return (
    <Card style={{ marginBottom: spacing.sm, gap: spacing.sm, padding: spacing.md }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {(Object.keys(BOOKING_LABEL) as TripBooking['kind'][]).map((k) => (
          <Chip key={k} label={BOOKING_LABEL[k]} selected={b.kind === k} onPress={() => onCommit({ ...b, kind: k })} />
        ))}
      </View>
      <TextInput value={b.name} placeholder="Nombre (p. ej. Hotel Avenida)" placeholderTextColor={p.textFaint} onChangeText={(name) => onChange({ ...b, name })} onBlur={() => onCommit()} style={input} accessibilityLabel="Nombre de la reserva" />
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' }}>
        <DateTimeField mode="date" label="Fecha" value={b.date ?? localDateOf(new Date())} display={b.date ? formatLongDate(b.date) : '—'} onChange={(date) => onCommit({ ...b, date })} />
        <TextInput value={b.reference} placeholder="Referencia" placeholderTextColor={p.textFaint} onChangeText={(reference) => onChange({ ...b, reference })} onBlur={() => onCommit()} style={input} maxLength={60} accessibilityLabel="Referencia" />
      </View>
      <Button title="Quitar" icon="close" compact variant="ghost" onPress={onRemove} style={{ alignSelf: 'flex-start' }} />
    </Card>
  );
}

function Checklist({ title, icon, items, onChange, placeholder }: { title: string; icon: string; items: CheckItem[]; onChange: (v: CheckItem[]) => void; placeholder: string }) {
  const p = useApp().palette;
  const [draft, setDraft] = useState('');
  const add = () => {
    const t = draft.trim();
    if (!t) return;
    onChange([...items, { id: uid(), title: t.slice(0, 160), done: false }]);
    setDraft('');
  };
  return (
    <View style={{ marginTop: spacing.xl }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm }}>
        <Ionicons name={icon as 'map-outline'} size={16} color={p.textMuted} />
        <AppText variant="tiny" color="muted">
          {title.toUpperCase()}
        </AppText>
      </View>
      {items.map((i) => (
        <View key={i.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 40 }}>
          <Pressable onPress={() => onChange(items.map((x) => (x.id === i.id ? { ...x, done: !x.done } : x)))} accessibilityRole="checkbox" accessibilityState={{ checked: i.done }} accessibilityLabel={i.title} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 }}>
            <Ionicons name={i.done ? 'checkbox' : 'square-outline'} size={20} color={i.done ? p.primary : p.textFaint} />
            <AppText style={{ flex: 1, textDecorationLine: i.done ? 'line-through' : 'none', color: i.done ? p.textFaint : p.text }}>{i.title}</AppText>
          </Pressable>
          <Pressable onPress={() => onChange(items.filter((x) => x.id !== i.id))} accessibilityLabel={`Quitar ${i.title}`} style={{ padding: 6 }}>
            <Ionicons name="close" size={16} color={p.textFaint} />
          </Pressable>
        </View>
      ))}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: alpha(p.border, 1), paddingHorizontal: spacing.md, marginTop: 4 }}>
        <Ionicons name="add" size={16} color={p.textFaint} />
        <TextInput value={draft} onChangeText={setDraft} onSubmitEditing={add} blurOnSubmit={false} placeholder={placeholder} placeholderTextColor={p.textFaint} returnKeyType="done" accessibilityLabel={placeholder} style={{ flex: 1, minHeight: 42, color: p.text, fontFamily: families.regular }} />
      </View>
    </View>
  );
}
