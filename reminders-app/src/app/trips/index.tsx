import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { addDays, localDateOf } from '../../domain/dates';
import { checklistProgress, tripCountdown, tripPhase, type Trip } from '../../domain/trips';
import { useApp, useLiveQuery } from '../../state/AppContext';
import { DateTimeField } from '../../ui/components/DateTimeField';
import { AppText, Banner, Button, Card, EmptyState, Field, Screen } from '../../ui/components/primitives';
import { families, spacing } from '../../ui/theme/theme';
import { toUserMessage } from '../../utils/errors';
import { formatLongDate } from '../../utils/format';

export default function TripsScreen() {
  const { container, palette: p } = useApp();
  const today = localDateOf(new Date());
  const { data: trips } = useLiveQuery((c) => c.ws.trips());
  const [form, setForm] = useState<{ name: string; destination: string; startDate: string; endDate: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    if (!form) return;
    setError(null);
    try {
      const t = await container.ws.saveTrip({ ...form, name: form.name || form.destination });
      setForm(null);
      router.push(`/trips/${t.id}`);
    } catch (e) {
      setError(toUserMessage(e));
    }
  };

  const groups: [string, Trip[]][] = [
    ['EN CURSO', (trips ?? []).filter((t) => tripPhase(t, today) === 'ongoing')],
    ['PRÓXIMOS', (trips ?? []).filter((t) => tripPhase(t, today) === 'upcoming')],
    ['ANTERIORES', (trips ?? []).filter((t) => tripPhase(t, today) === 'past').reverse()],
  ];

  return (
    <Screen edges={['bottom']}>
      <AppText color="muted">Organiza cada viaje: transportes, reservas que ya tienes, maleta, documentos, actividades y recordatorios. Tú escribes los datos; Órbita no consulta ni crea reservas.</AppText>

      {form ? (
        <Card style={{ marginTop: spacing.lg, gap: spacing.sm }}>
          <Field label="Destino" value={form.destination} onChangeText={(destination) => setForm({ ...form, destination })} placeholder="Ej.: Lisboa" maxLength={160} autoFocus />
          <Field label="Nombre del viaje (opcional)" value={form.name} onChangeText={(name) => setForm({ ...form, name })} placeholder="Ej.: Escapada de primavera" maxLength={160} />
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <DateTimeField mode="date" label="Ida" value={form.startDate} minimumDate={today} display={formatLongDate(form.startDate)} onChange={(startDate) => setForm({ ...form, startDate, endDate: form.endDate < startDate ? startDate : form.endDate })} />
            <DateTimeField mode="date" label="Vuelta" value={form.endDate} minimumDate={form.startDate} display={formatLongDate(form.endDate)} onChange={(endDate) => setForm({ ...form, endDate })} />
          </View>
          {error && <Banner tone="danger" title={error} />}
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Button title="Crear viaje" icon="airplane" onPress={create} style={{ flex: 1 }} />
            <Button title="Cancelar" variant="ghost" onPress={() => setForm(null)} />
          </View>
        </Card>
      ) : (
        <Button title="Nuevo viaje" icon="add" style={{ marginTop: spacing.lg }} onPress={() => setForm({ name: '', destination: '', startDate: addDays(today, 7), endDate: addDays(today, 10) })} />
      )}

      {trips && trips.length === 0 && !form && <EmptyState icon="airplane-outline" title="Sin viajes" subtitle="Crea uno para tener todo a mano y una cuenta atrás." />}

      {groups.map(([label, list]) =>
        list.length ? (
          <View key={label}>
            <AppText variant="tiny" color="muted" style={{ marginTop: spacing.xl, marginBottom: spacing.sm }}>
              {label}
            </AppText>
            {list.map((t) => {
              const pack = checklistProgress(t.packing);
              const docs = checklistProgress(t.documents);
              const phase = tripPhase(t, today);
              return (
                <Card key={t.id} style={{ marginBottom: spacing.sm, opacity: phase === 'past' ? 0.65 : 1 }} glow={phase === 'ongoing' ? p.secondary : undefined} onPress={() => router.push(`/trips/${t.id}`)} accessibilityLabel={`Viaje ${t.name}`}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
                    <Ionicons name="airplane" size={22} color={phase === 'past' ? p.textFaint : p.secondary} />
                    <View style={{ flex: 1 }}>
                      <AppText style={{ fontFamily: families.semibold }}>{t.name}</AppText>
                      <AppText variant="small" color="muted">
                        {t.destination} · {formatLongDate(t.startDate)} → {formatLongDate(t.endDate)}
                      </AppText>
                    </View>
                    <AppText variant="mono" style={{ color: p.secondary, fontSize: 12 }}>
                      {tripCountdown(t, today)}
                    </AppText>
                  </View>
                  {(pack.total > 0 || docs.total > 0) && (
                    <AppText variant="small" color="faint" style={{ marginTop: spacing.sm }}>
                      {pack.total ? `Maleta ${pack.done}/${pack.total}` : ''}
                      {pack.total && docs.total ? ' · ' : ''}
                      {docs.total ? `Documentos ${docs.done}/${docs.total}` : ''}
                    </AppText>
                  )}
                </Card>
              );
            })}
          </View>
        ) : null,
      )}
    </Screen>
  );
}
