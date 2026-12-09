/**
 * Paleta de comandos: Ctrl/Cmd+K (o el botón de búsqueda). Busca comandos y
 * también tus recordatorios. En la web escucha los atajos de teclado
 * configurables (ver Comandos y atajos).
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import type { Reminder } from '../../domain/types';
import { useApp } from '../../state/AppContext';
import { comboFromEvent, COMMANDS, effectiveShortcuts, formatShortcut, isMac, setPaletteOpener, type Command, type CommandCtx } from '../commands';
import { alpha, families, radius, spacing } from '../theme/theme';
import { AppText } from './primitives';

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

export function CommandPalette() {
  const { container, settings, updateSettings, palette: p } = useApp();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [found, setFound] = useState<Reminder[]>([]);
  const [toastText, setToastText] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mac = isMac();
  const shortcuts = useMemo(() => effectiveShortcuts(settings.shortcuts), [settings.shortcuts]);

  const toast = useCallback((text: string) => {
    setToastText(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastText(null), 2200);
  }, []);
  const ctx = useMemo<CommandCtx>(() => ({ container, settings, updateSettings: (patch) => updateSettings(patch), toast }), [container, settings, updateSettings, toast]);

  const show = useCallback(() => {
    setQ('');
    setSel(0);
    setOpen(true);
  }, []);
  useEffect(() => {
    setPaletteOpener(show);
    return () => setPaletteOpener(null);
  }, [show]);

  const run = useCallback(
    (c: Command) => {
      setOpen(false);
      if (c.id === 'palette') return;
      // Se deja cerrar el modal antes de navegar.
      setTimeout(() => Promise.resolve(c.run(ctx)).catch(() => toast('No se pudo completar')), 30);
    },
    [ctx, toast],
  );

  // Atajos globales (web).
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const byCombo = new Map(Object.entries(shortcuts).map(([id, combo]) => [combo, id]));
    const onKey = (e: KeyboardEvent) => {
      const combo = comboFromEvent(e);
      if (!combo) return;
      const id = byCombo.get(combo);
      if (!id) return;
      e.preventDefault();
      if (id === 'palette') {
        setOpen((o) => !o);
        setQ('');
        setSel(0);
        return;
      }
      const cmd = COMMANDS.find((c) => c.id === id);
      if (cmd) run(cmd);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shortcuts, run]);

  const commands = useMemo(() => {
    const nq = norm(q.trim());
    if (!nq) return COMMANDS.filter((c) => c.id !== 'palette');
    return COMMANDS.filter((c) => c.id !== 'palette' && norm(`${c.label} ${c.keywords ?? ''} ${c.group}`).includes(nq));
  }, [q]);

  useEffect(() => {
    let alive = true;
    const run = q.trim().length < 2 ? Promise.resolve([]) : container.service.findReminders(q, { includeCompleted: true });
    run.then((r) => alive && setFound(r.slice(0, 6)));
    return () => {
      alive = false;
    };
  }, [q, container]);

  type Item = { kind: 'cmd'; cmd: Command } | { kind: 'rem'; r: Reminder };
  const items: Item[] = [...found.map((r) => ({ kind: 'rem' as const, r })), ...commands.map((cmd) => ({ kind: 'cmd' as const, cmd }))];
  const activate = (it: Item | undefined) => {
    if (!it) return;
    if (it.kind === 'cmd') run(it.cmd);
    else {
      setOpen(false);
      setTimeout(() => router.push(`/reminder/${it.r.id}`), 30);
    }
  };

  return (
    <>
      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(3,6,12,0.6)', alignItems: 'center', paddingTop: Platform.OS === 'web' ? 90 : 60, paddingHorizontal: spacing.lg }} accessibilityLabel="Cerrar paleta">
          <Pressable onPress={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 620, maxHeight: '75%', backgroundColor: p.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: alpha(p.primary, 0.35), overflow: 'hidden' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderBottomColor: p.border }}>
              <Ionicons name="search" size={18} color={p.primary} />
              <TextInput
                autoFocus
                value={q}
                onChangeText={(t) => {
                  setQ(t);
                  setSel(0);
                }}
                placeholder="Busca un comando o un recordatorio…"
                placeholderTextColor={p.textFaint}
                accessibilityLabel="Buscar comandos y recordatorios"
                onSubmitEditing={() => activate(items[sel])}
                onKeyPress={(e) => {
                  const k = (e.nativeEvent as { key: string }).key;
                  if (k === 'ArrowDown') {
                    e.preventDefault?.();
                    setSel((s) => Math.min(items.length - 1, s + 1));
                  } else if (k === 'ArrowUp') {
                    e.preventDefault?.();
                    setSel((s) => Math.max(0, s - 1));
                  } else if (k === 'Escape') setOpen(false);
                }}
                style={{ flex: 1, minHeight: 56, color: p.text, fontFamily: families.regular, fontSize: 16, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}) }}
              />
              <AppText variant="tiny" color="faint">
                ESC
              </AppText>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.sm }}>
              {items.length === 0 && (
                <AppText color="muted" style={{ padding: spacing.lg, textAlign: 'center' }}>
                  Sin resultados para «{q}»
                </AppText>
              )}
              {items.map((it, i) => {
                const active = i === sel;
                const prevGroup = i > 0 ? (items[i - 1].kind === 'rem' ? 'Recordatorios' : (items[i - 1] as { cmd: Command }).cmd.group) : null;
                const group = it.kind === 'rem' ? 'Recordatorios' : it.cmd.group;
                return (
                  <View key={it.kind === 'rem' ? `r-${it.r.id}` : it.cmd.id}>
                    {group !== prevGroup && (
                      <AppText variant="tiny" color="faint" style={{ marginTop: i ? spacing.sm : 0, marginBottom: 4, marginLeft: spacing.sm }}>
                        {group}
                      </AppText>
                    )}
                    <Pressable
                      onPress={() => activate(it)}
                      onHoverIn={() => setSel(i)}
                      accessibilityRole="button"
                      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, minHeight: 44, borderRadius: radius.md, backgroundColor: active ? alpha(p.primary, 0.14) : 'transparent' }}
                    >
                      <Ionicons name={(it.kind === 'rem' ? 'alarm-outline' : it.cmd.icon) as 'add'} size={18} color={active ? p.primary : p.textMuted} />
                      <AppText style={{ flex: 1 }} numberOfLines={1}>
                        {it.kind === 'rem' ? it.r.title : it.cmd.label}
                      </AppText>
                      {it.kind === 'rem' ? (
                        <AppText variant="mono" color="faint" style={{ fontSize: 12 }}>
                          {it.r.date} {it.r.time}
                        </AppText>
                      ) : shortcuts[it.cmd.id] && Platform.OS === 'web' ? (
                        <AppText variant="mono" color="faint" style={{ fontSize: 12 }}>
                          {formatShortcut(shortcuts[it.cmd.id], mac)}
                        </AppText>
                      ) : null}
                    </Pressable>
                  </View>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
      {toastText && (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 110, left: 0, right: 0, alignItems: 'center' }}>
          <View accessibilityLiveRegion="polite" style={{ backgroundColor: p.surface, borderColor: alpha(p.primary, 0.5), borderWidth: 1, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radius.pill }}>
            <AppText variant="small">{toastText}</AppText>
          </View>
        </View>
      )}
    </>
  );
}
