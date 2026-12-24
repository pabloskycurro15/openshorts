/**
 * Memoria: preferencias que Órbita tiene en cuenta al usar la IA. El usuario
 * las ve, edita, desactiva y borra. El asistente añade lo que le cuentan; las
 * sugerencias de esta pantalla se calculan en el dispositivo y se aceptan a mano.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { learnSuggestions, MEMORY_KIND_LABEL, MEMORY_TEXT_MAX, type MemoryItem, type MemoryKind } from '../domain/memory';
import { useApp, useLiveQuery } from '../state/AppContext';
import { confirmDialog } from '../ui/components/Dialog';
import { AppText, Banner, Button, Card, EmptyState, Field, Screen, Segmented } from '../ui/components/primitives';
import { alpha, families, radius, spacing } from '../ui/theme/theme';
import { toUserMessage } from '../utils/errors';

export default function MemoryScreen() {
  const { container, settings, updateSettings, palette: p } = useApp();
  const { data } = useLiveQuery(async (c) => {
    const [items, dismissed, reminders, completions] = await Promise.all([c.ws.memories(), c.ws.dismissedKeys(), c.service.getReminders(), c.service.getCompletions()]);
    const known = new Set([...dismissed, ...items.map((m) => m.key).filter((k): k is string => !!k)]);
    return { items, suggestions: learnSuggestions(reminders, completions, known) };
  });
  const [editing, setEditing] = useState<{ id?: string; text: string; kind: MemoryKind } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!editing) return;
    setError(null);
    try {
      const prev = data?.items.find((m) => m.id === editing.id);
      await container.ws.saveMemory({ ...(prev ?? {}), id: editing.id, text: editing.text, kind: editing.kind });
      setEditing(null);
    } catch (e) {
      setError(toUserMessage(e));
    }
  };
  const toggle = (m: MemoryItem) => {
    container.ws.saveMemory({ ...m, enabled: !m.enabled }).catch((e) => setError(toUserMessage(e)));
  };

  return (
    <Screen edges={['bottom']}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Ionicons name="bulb-outline" size={22} color={p.secondary} />
          <View style={{ flex: 1 }}>
            <AppText style={{ fontFamily: families.semibold }}>Usar la memoria con la IA</AppText>
            <AppText variant="small" color="muted">
              El asistente guarda aquí lo importante que le cuentas (te avisa y puedes deshacerlo) y lo tiene en cuenta en sus respuestas, al organizar, dividir tareas o planear viajes.
            </AppText>
          </View>
          <Switch value={settings.memoryEnabled} onValueChange={(memoryEnabled) => updateSettings({ memoryEnabled })} trackColor={{ true: p.primary, false: p.border }} accessibilityLabel="Usar la memoria con la IA" />
        </View>
      </Card>

      {error && <Banner tone="danger" title={error} />}

      {data && data.suggestions.length > 0 && (
        <>
          <AppText variant="tiny" color="muted" style={{ marginTop: spacing.xl, marginBottom: spacing.sm }}>
            HE NOTADO ESTO EN TUS DATOS · ¿LO RECUERDO?
          </AppText>
          {data.suggestions.map((s) => (
            <Card key={s.key} style={{ marginBottom: spacing.sm, borderStyle: 'dashed' }}>
              <AppText>{s.text}</AppText>
              <AppText variant="small" color="faint" style={{ marginTop: 2 }}>
                Basado en {s.evidence}
              </AppText>
              <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
                <Button title="Recordar" icon="checkmark" compact onPress={() => container.ws.saveMemory({ text: s.text, kind: s.kind, source: 'learned', key: s.key }).catch((e) => setError(toUserMessage(e)))} />
                <Button title="No, gracias" variant="ghost" compact onPress={() => container.ws.dismissKey(s.key)} />
              </View>
            </Card>
          ))}
        </>
      )}

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xl, marginBottom: spacing.sm }}>
        <AppText variant="tiny" color="muted">
          LO QUE RECUERDO ({data?.items.length ?? 0})
        </AppText>
        {!editing && <Button title="Añadir" icon="add" compact variant="secondary" onPress={() => setEditing({ text: '', kind: 'preference' })} />}
      </View>

      {editing && (
        <Card style={{ marginBottom: spacing.md, gap: spacing.sm }}>
          <Field label={editing.id ? 'Editar memoria' : 'Nueva memoria'} value={editing.text} onChangeText={(text) => setEditing({ ...editing, text })} placeholder="Ej.: Los martes tengo clase hasta las 19:00" maxLength={MEMORY_TEXT_MAX} multiline autoFocus />
          <Segmented<MemoryKind> value={editing.kind} onChange={(kind) => setEditing({ ...editing, kind })} options={(Object.keys(MEMORY_KIND_LABEL) as MemoryKind[]).map((k) => ({ value: k, label: MEMORY_KIND_LABEL[k] }))} />
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Button title="Guardar" icon="checkmark" onPress={save} style={{ flex: 1 }} />
            <Button title="Cancelar" variant="ghost" onPress={() => setEditing(null)} />
          </View>
        </Card>
      )}

      {data && data.items.length === 0 && !editing && <EmptyState icon="bulb-outline" title="Aún no recuerdo nada" subtitle="Añade preferencias, rutinas o datos útiles. Tú decides qué se guarda." />}

      {data?.items.map((m) => (
        <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, marginBottom: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface, opacity: m.enabled ? 1 : 0.55 }}>
          <View style={{ flex: 1 }}>
            <AppText>{m.text}</AppText>
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 4, alignItems: 'center' }}>
              <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: alpha(p.primary, 0.1) }}>
                <AppText variant="tiny" color="primary" style={{ fontSize: 9 }}>
                  {MEMORY_KIND_LABEL[m.kind]}
                </AppText>
              </View>
              <AppText variant="small" color="faint">
                {m.source === 'learned' ? 'Aprendida de lo que cuentas' : 'Añadida por ti'}
                {m.enabled ? '' : ' · desactivada'}
              </AppText>
            </View>
          </View>
          <Switch value={m.enabled} onValueChange={() => toggle(m)} trackColor={{ true: p.primary, false: p.border }} accessibilityLabel={`${m.enabled ? 'Desactivar' : 'Activar'} ${m.text}`} />
          <Pressable onPress={() => setEditing({ id: m.id, text: m.text, kind: m.kind })} accessibilityLabel={`Editar ${m.text}`} hitSlop={6} style={{ padding: 4 }}>
            <Ionicons name="create-outline" size={19} color={p.textMuted} />
          </Pressable>
          <Pressable onPress={async () => (await confirmDialog('Olvidar', `¿Borrar «${m.text}»?`, 'Borrar', true)) && container.ws.removeMemory(m.id)} accessibilityLabel={`Borrar ${m.text}`} hitSlop={6} style={{ padding: 4 }}>
            <Ionicons name="trash-outline" size={19} color={p.danger} />
          </Pressable>
        </View>
      ))}

      {data && data.items.length > 0 && (
        <Button
          title="Borrar toda la memoria"
          icon="trash-outline"
          variant="ghost"
          style={{ marginTop: spacing.md }}
          onPress={async () => {
            if (!(await confirmDialog('Borrar toda la memoria', 'Se eliminarán todas las memorias de este dispositivo y de tu cuenta.', 'Borrar todo', true))) return;
            for (const m of data.items) await container.ws.removeMemory(m.id);
          }}
        />
      )}
      <AppText variant="small" color="faint" style={{ marginTop: spacing.lg }}>
        La memoria se guarda en este dispositivo y, si tienes la copia activada, en tu cuenta (solo tú puedes leerla). Nunca se envía a la IA si desactivas el interruptor de arriba.
      </AppText>
    </Screen>
  );
}
