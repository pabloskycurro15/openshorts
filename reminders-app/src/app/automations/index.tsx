import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { categoryMeta } from '../../domain/catalog';
import { describeRule, type Rule } from '../../domain/automations';
import { PROFILE_META } from '../../domain/profiles';
import { useApp, useLiveQuery } from '../../state/AppContext';
import { AppText, Banner, Button, Card, EmptyState, Screen } from '../../ui/components/primitives';
import { families, spacing } from '../../ui/theme/theme';
import { toUserMessage } from '../../utils/errors';

const TEMPLATES: { name: string; rule: Partial<Rule> }[] = [
  { name: 'Exámenes siempre urgentes', rule: { name: 'Exámenes siempre urgentes', trigger: { type: 'created' }, conditions: { category: 'exam' }, action: { type: 'set_priority', priority: 'urgent' } } },
  { name: 'Rescatar lo atrasado cada mañana', rule: { name: 'Rescatar lo atrasado cada mañana', trigger: { type: 'daily', time: '08:00' }, conditions: {}, action: { type: 'move_overdue_today' } } },
  { name: 'Subir prioridad de lo que vence mañana', rule: { name: 'Subir prioridad de lo que vence mañana', trigger: { type: 'daily', time: '09:00' }, conditions: {}, action: { type: 'raise_due_soon', days: 1, priority: 'high' } } },
  { name: 'Sugerir fecha a lo atrasado', rule: { name: 'Sugerir fecha a lo atrasado', trigger: { type: 'daily', time: '20:00' }, conditions: {}, action: { type: 'suggest_reschedule' } } },
  { name: 'Seguimiento tras una cita', rule: { name: 'Seguimiento tras una cita', trigger: { type: 'completed' }, conditions: { category: 'appointment' }, action: { type: 'create_followup', title: 'Revisar notas de {titulo}', days: 1, time: '19:00' } } },
];

export default function AutomationsScreen() {
  const { container, settings, palette: p } = useApp();
  const { data: rules } = useLiveQuery((c) => c.ws.rules());
  const [error, setError] = useState<string | null>(null);
  const describe = (r: Rule) => describeRule(r, (c) => categoryMeta(c, settings.customCategories).label, (pr) => PROFILE_META[pr].label);

  return (
    <Screen edges={['bottom']}>
      <AppText color="muted">Reglas del tipo «cuando pase esto, haz aquello». Tú las creas y puedes pausarlas o borrarlas cuando quieras.</AppText>
      <Banner
        icon="information-circle-outline"
        title="Se ejecutan mientras Órbita está abierta"
        text="Las reglas «al crear» y «al completar» actúan en el momento. Las diarias se ejecutan a su hora si la app está abierta, o al abrirla ese mismo día. Los cambios que hace una regla no disparan otras (sin bucles)."
      />
      {error && <Banner tone="danger" title={error} />}

      <Button title="Nueva regla" icon="add" style={{ marginTop: spacing.lg }} onPress={() => router.push('/automations/new')} />

      {rules && rules.length === 0 && (
        <>
          <EmptyState icon="flash-outline" title="Sin automatizaciones" subtitle="Empieza con una plantilla (podrás editarla):" />
          {TEMPLATES.map((t) => (
            <Card
              key={t.name}
              style={{ marginBottom: spacing.sm }}
              onPress={() => container.ws.saveRule(t.rule).catch((e) => setError(toUserMessage(e)))}
              accessibilityLabel={`Añadir plantilla ${t.name}`}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
                <Ionicons name="add-circle-outline" size={20} color={p.primary} />
                <AppText style={{ flex: 1 }}>{t.name}</AppText>
              </View>
            </Card>
          ))}
        </>
      )}

      {rules?.map((r) => (
        <Card key={r.id} style={{ marginTop: spacing.md, opacity: r.enabled ? 1 : 0.6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <Ionicons name="flash" size={18} color={r.enabled ? p.secondary : p.textFaint} />
            <Pressable style={{ flex: 1 }} onPress={() => router.push(`/automations/${r.id}`)} accessibilityRole="button" accessibilityLabel={`Editar ${r.name}`}>
              <AppText style={{ fontFamily: families.semibold }}>{r.name}</AppText>
              <AppText variant="small" color="muted">
                {describe(r)}
              </AppText>
            </Pressable>
            <Switch value={r.enabled} onValueChange={(enabled) => container.ws.storeRule({ ...r, enabled })} trackColor={{ true: p.primary, false: p.border }} accessibilityLabel={`${r.enabled ? 'Pausar' : 'Activar'} ${r.name}`} />
          </View>
          {r.history[0] && (
            <AppText variant="small" color={r.history[0].ok ? 'faint' : 'danger'} style={{ marginTop: spacing.sm }}>
              Última vez: {new Date(r.history[0].at).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })} · {r.history[0].summary}
            </AppText>
          )}
        </Card>
      ))}
    </Screen>
  );
}
