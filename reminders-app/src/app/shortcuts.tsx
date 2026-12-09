/**
 * Guía de comandos: atajos de teclado (configurables en la web), paleta de
 * comandos y frases que entiende el asistente.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { useApp } from '../state/AppContext';
import { comboFromEvent, COMMANDS, effectiveShortcuts, formatShortcut, isMac, openPalette } from '../ui/commands';
import { AppText, Banner, Button, Card, Screen } from '../ui/components/primitives';
import { alpha, families, radius, spacing } from '../ui/theme/theme';

const PHRASES = [
  'Recuérdame llamar al médico mañana a las 10',
  'Cada lunes a las 8 ir al gimnasio',
  '¿Qué tengo hoy?',
  'Pospón la reunión al viernes a las 17:00',
  'Organiza mi semana',
  'Marca como hecho comprar pan',
  'Abre la agenda',
  'Pon el tema claro',
];

export default function ShortcutsScreen() {
  const { settings, updateSettings, palette: p } = useApp();
  const [recording, setRecording] = useState<string | null>(null);
  const [warn, setWarn] = useState<string | null>(null);
  const mac = isMac();
  const web = Platform.OS === 'web';
  const current = effectiveShortcuts(settings.shortcuts);

  useEffect(() => {
    if (!recording || !web) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') return setRecording(null);
      const combo = comboFromEvent(e);
      if (!combo) return;
      const clash = Object.entries(current).find(([id, c]) => c === combo && id !== recording);
      if (clash) {
        setWarn(`${formatShortcut(combo, mac)} ya lo usa «${COMMANDS.find((c) => c.id === clash[0])?.label}».`);
        return;
      }
      setWarn(null);
      updateSettings({ shortcuts: { ...settings.shortcuts, [recording]: combo } });
      setRecording(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [recording, web, current, settings.shortcuts, updateSettings, mac]);

  const groups = [...new Set(COMMANDS.map((c) => c.group))];

  return (
    <Screen edges={['bottom']}>
      <Card glow={p.primary}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Ionicons name="search" size={22} color={p.primary} />
          <View style={{ flex: 1 }}>
            <AppText style={{ fontFamily: families.semibold }}>Paleta de comandos</AppText>
            <AppText variant="small" color="muted">
              {web ? `Pulsa ${formatShortcut(current.palette ?? 'mod+k', mac)} en cualquier pantalla para buscar comandos y recordatorios.` : 'Toca el botón de búsqueda del Inicio para buscar comandos y recordatorios.'}
            </AppText>
          </View>
          <Button title="Abrir" compact onPress={openPalette} />
        </View>
      </Card>

      {!web && <Banner title="Los atajos de teclado funcionan en la versión web (ordenador o tableta con teclado)." />}
      {warn && <Banner tone="warning" title={warn} />}

      {groups.map((g) => (
        <View key={g}>
          <AppText variant="tiny" color="muted" style={{ marginTop: spacing.xl, marginBottom: spacing.sm }}>
            {g.toUpperCase()}
          </AppText>
          {COMMANDS.filter((c) => c.group === g).map((c) => {
            const isRec = recording === c.id;
            const custom = settings.shortcuts[c.id];
            return (
              <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48, borderBottomWidth: 1, borderBottomColor: p.border }}>
                <Ionicons name={c.icon as 'add'} size={18} color={p.textMuted} />
                <AppText style={{ flex: 1 }}>{c.label}</AppText>
                {web && (
                  <Pressable
                    onPress={() => {
                      setWarn(null);
                      setRecording(isRec ? null : c.id);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={isRec ? 'Pulsa la combinación nueva' : `Cambiar atajo de ${c.label}`}
                    style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.sm, borderWidth: 1, borderColor: isRec ? p.secondary : p.border, backgroundColor: isRec ? alpha(p.secondary, 0.12) : p.surfaceAlt, minWidth: 92, alignItems: 'center' }}
                  >
                    <AppText variant="mono" style={{ fontSize: 12, color: isRec ? p.secondary : current[c.id] ? p.text : p.textFaint }}>
                      {isRec ? 'Pulsa teclas…' : current[c.id] ? formatShortcut(current[c.id], mac) : 'Asignar'}
                    </AppText>
                  </Pressable>
                )}
                {web && custom && (
                  <Pressable
                    onPress={() => {
                      const { [c.id]: _, ...rest } = settings.shortcuts;
                      updateSettings({ shortcuts: rest });
                    }}
                    accessibilityLabel={`Restablecer atajo de ${c.label}`}
                    style={{ padding: 4 }}
                  >
                    <Ionicons name="refresh" size={16} color={p.textFaint} />
                  </Pressable>
                )}
              </View>
            );
          })}
        </View>
      ))}
      {web && Object.keys(settings.shortcuts).length > 0 && <Button title="Restablecer todos los atajos" variant="ghost" icon="refresh" style={{ marginTop: spacing.lg }} onPress={() => updateSettings({ shortcuts: {} })} />}
      {web && (
        <AppText variant="small" color="faint" style={{ marginTop: spacing.md }}>
          Los atajos necesitan Ctrl/⌘ o Alt. Esc cancela la grabación. Algunos atajos del navegador (como Ctrl+T) no se pueden reemplazar.
        </AppText>
      )}

      <AppText variant="tiny" color="muted" style={{ marginTop: spacing.xl, marginBottom: spacing.sm }}>
        FRASES PARA EL NÚCLEO (VOZ O TEXTO)
      </AppText>
      <Card style={{ gap: 6 }}>
        {PHRASES.map((ph) => (
          <AppText key={ph} variant="small">
            «{ph}»
          </AppText>
        ))}
      </Card>
    </Screen>
  );
}
