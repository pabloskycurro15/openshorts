/**
 * Editor de subtareas: añadir, editar, completar, reordenar y borrar. El botón
 * "Dividir con IA" pide a Gemini una PROPUESTA de pasos; se muestran antes de
 * añadirlos y el usuario decide cuáles se quedan.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { decomposeTask } from '../../ai/tools';
import { SUBTASK_MAX, SUBTASK_TITLE_MAX, type Subtask } from '../../domain/extras';
import type { CategoryId } from '../../domain/types';
import { useApp } from '../../state/AppContext';
import { toUserMessage } from '../../utils/errors';
import { alpha, families, radius, spacing } from '../theme/theme';
import { AppText, Button } from './primitives';

const newId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function SubtasksEditor({
  value,
  onChange,
  task,
}: {
  value: Subtask[];
  onChange: (next: Subtask[]) => void;
  task: { title: string; notes: string; category: CategoryId; durationMin: number | null };
}) {
  const { container, palette: p } = useApp();
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<{ title: string; keep: boolean }[] | null>(null);

  const add = (title: string) => {
    const t = title.trim().replace(/\s+/g, ' ').slice(0, SUBTASK_TITLE_MAX);
    if (!t || value.length >= SUBTASK_MAX) return;
    onChange([...value, { id: newId(), title: t, done: false }]);
  };
  const update = (id: string, patch: Partial<Subtask>) => onChange(value.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  const askAi = async () => {
    setError(null);
    if (!task.title.trim()) {
      setError('Escribe primero el título de la tarea.');
      return;
    }
    const transport = container.getAiTransport();
    if (!transport) {
      setError('La IA no está disponible: inicia sesión o configúrala en Ajustes → Gemini.');
      return;
    }
    setBusy(true);
    try {
      const steps = await decomposeTask(transport, task, await container.memoryContext());
      setProposal(steps.map((title) => ({ title, keep: true })));
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const done = value.filter((s) => s.done).length;

  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <AppText variant="tiny" color="muted">
          SUBTAREAS {value.length ? `· ${done}/${value.length}` : ''}
        </AppText>
        <Button title="Dividir con IA" icon="sparkles-outline" variant="ghost" compact loading={busy} onPress={askAi} />
      </View>

      {value.map((s, i) => (
        <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: p.surface, borderRadius: radius.md, borderWidth: 1, borderColor: p.border, paddingHorizontal: spacing.sm }}>
          <Pressable onPress={() => update(s.id, { done: !s.done })} accessibilityRole="checkbox" accessibilityState={{ checked: s.done }} accessibilityLabel={`Completar ${s.title}`} hitSlop={8} style={{ padding: 6 }}>
            <Ionicons name={s.done ? 'checkbox' : 'square-outline'} size={20} color={s.done ? p.primary : p.textFaint} />
          </Pressable>
          <TextInput
            value={s.title}
            onChangeText={(t) => update(s.id, { title: t.slice(0, SUBTASK_TITLE_MAX) })}
            onBlur={() => !s.title.trim() && onChange(value.filter((x) => x.id !== s.id))}
            accessibilityLabel={`Subtarea ${i + 1}`}
            style={{ flex: 1, minHeight: 44, color: s.done ? p.textFaint : p.text, fontFamily: families.regular, fontSize: 14, textDecorationLine: s.done ? 'line-through' : 'none' }}
          />
          <Pressable onPress={() => move(i, -1)} disabled={i === 0} accessibilityLabel="Subir" hitSlop={6} style={{ padding: 4, opacity: i === 0 ? 0.3 : 1 }}>
            <Ionicons name="chevron-up" size={18} color={p.textMuted} />
          </Pressable>
          <Pressable onPress={() => move(i, 1)} disabled={i === value.length - 1} accessibilityLabel="Bajar" hitSlop={6} style={{ padding: 4, opacity: i === value.length - 1 ? 0.3 : 1 }}>
            <Ionicons name="chevron-down" size={18} color={p.textMuted} />
          </Pressable>
          <Pressable onPress={() => onChange(value.filter((x) => x.id !== s.id))} accessibilityLabel={`Eliminar ${s.title}`} hitSlop={6} style={{ padding: 4 }}>
            <Ionicons name="close" size={18} color={p.danger} />
          </Pressable>
        </View>
      ))}

      {value.length < SUBTASK_MAX && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: p.border, paddingHorizontal: spacing.md }}>
          <Ionicons name="add" size={18} color={p.textFaint} />
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Añadir un paso y pulsar Intro"
            placeholderTextColor={p.textFaint}
            returnKeyType="done"
            blurOnSubmit={false}
            onSubmitEditing={() => {
              add(draft);
              setDraft('');
            }}
            accessibilityLabel="Nueva subtarea"
            style={{ flex: 1, minHeight: 44, color: p.text, fontFamily: families.regular, fontSize: 14 }}
          />
          {draft.trim() ? (
            <Pressable
              onPress={() => {
                add(draft);
                setDraft('');
              }}
              accessibilityLabel="Añadir subtarea"
              style={{ padding: 6 }}
            >
              <Ionicons name="arrow-forward-circle" size={22} color={p.primary} />
            </Pressable>
          ) : null}
        </View>
      )}

      {error ? (
        <AppText variant="small" color="danger">
          {error}
        </AppText>
      ) : null}

      {proposal && (
        <View style={{ borderRadius: radius.md, borderWidth: 1, borderColor: alpha(p.primary, 0.45), backgroundColor: alpha(p.primary, 0.07), padding: spacing.md, gap: spacing.sm }}>
          <AppText variant="small" style={{ fontFamily: families.semibold }}>
            Propuesta de la IA · elige qué pasos añadir
          </AppText>
          {proposal.map((s, i) => (
            <Pressable key={i} onPress={() => setProposal(proposal.map((x, j) => (j === i ? { ...x, keep: !x.keep } : x)))} accessibilityRole="checkbox" accessibilityState={{ checked: s.keep }} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 36 }}>
              <Ionicons name={s.keep ? 'checkbox' : 'square-outline'} size={18} color={s.keep ? p.primary : p.textFaint} />
              <AppText variant="small" style={{ flex: 1 }}>
                {s.title}
              </AppText>
            </Pressable>
          ))}
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Button
              title="Añadir seleccionados"
              compact
              style={{ flex: 1 }}
              onPress={() => {
                const add = proposal.filter((x) => x.keep).map((x) => ({ id: newId(), title: x.title, done: false }));
                onChange([...value, ...add].slice(0, SUBTASK_MAX));
                setProposal(null);
              }}
            />
            <Button title="Descartar" variant="ghost" compact onPress={() => setProposal(null)} />
          </View>
        </View>
      )}
    </View>
  );
}
