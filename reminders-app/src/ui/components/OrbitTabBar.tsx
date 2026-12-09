/**
 * Barra de navegación flotante: Inicio · Calendario · NÚCLEO · Nuevo · Ajustes.
 * El indicador se desliza con muelle entre pestañas, los iconos rebotan al
 * activarse y el núcleo central abre el asistente.
 */
import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from 'expo-router/tabs';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Animated, Platform, Pressable, ScrollView, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import { PROFILES } from '../../domain/extras';
import { PROFILE_META } from '../../domain/profiles';
import { useApp, usePalette } from '../../state/AppContext';
import { formatShortcut, isMac, openPalette } from '../commands';
import { alpha, families, font, radius, spacing } from '../theme/theme';
import { Core } from './Core';
import { AppText } from './primitives';

/** Ancho a partir del cual la navegación pasa a ser una barra lateral. */
export const SIDEBAR_BREAKPOINT = 1000;
export const SIDEBAR_WIDTH = 248;
export function useWide(): boolean {
  const { width } = useWindowDimensions();
  return width >= SIDEBAR_BREAKPOINT;
}

type IconName = keyof typeof Ionicons.glyphMap;

const ROUTES: Record<string, { label: string; icon: IconName; active: IconName }> = {
  index: { label: 'Inicio', icon: 'planet-outline', active: 'planet' },
  calendar: { label: 'Agenda', icon: 'calendar-clear-outline', active: 'calendar-clear' },
  settings: { label: 'Ajustes', icon: 'options-outline', active: 'options' },
};

/** Orden visual: [index, calendar, núcleo, nuevo, settings]. */
const SLOTS = ['index', 'calendar', 'assistant', 'new', 'settings'] as const;

function tap() {
  if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => undefined);
}

function TabItem({ focused, name, onPress }: { focused: boolean; name: string; onPress: () => void }) {
  const p = usePalette();
  const meta = ROUTES[name];
  const [v] = useState(() => new Animated.Value(focused ? 1 : 0));
  useEffect(() => {
    Animated.spring(v, { toValue: focused ? 1 : 0, useNativeDriver: true, speed: 16, bounciness: 12 }).start();
  }, [v, focused]);
  return (
    <Pressable onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={meta.label} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', height: 64 }}>
      <Animated.View style={{ transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [5, -2] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) }] }}>
        <Ionicons name={focused ? meta.active : meta.icon} size={22} color={focused ? p.primary : p.textFaint} />
      </Animated.View>
      <Animated.Text style={[font.tiny, { fontSize: 8.5, marginTop: 4, color: p.primary, opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }]}>
        {meta.label}
      </Animated.Text>
    </Pressable>
  );
}

export function OrbitTabBar(props: BottomTabBarProps) {
  const wide = useWide();
  return wide ? <SideBar {...props} /> : <BottomBar {...props} />;
}

const SIDE_NAV: { name: string; label: string; icon: IconName; active: IconName }[] = [
  { name: 'index', label: 'Inicio', icon: 'planet-outline', active: 'planet' },
  { name: 'calendar', label: 'Agenda', icon: 'calendar-clear-outline', active: 'calendar-clear' },
  { name: 'assistant', label: 'Núcleo', icon: 'radio-button-on-outline', active: 'radio-button-on' },
  { name: 'settings', label: 'Ajustes', icon: 'options-outline', active: 'options' },
];
const SIDE_TOOLS: { href: string; label: string; icon: IconName }[] = [
  { href: '/plan?tab=day', label: 'Planificar el día', icon: 'git-compare-outline' },
  { href: '/plan?tab=decide', label: '¿Qué hago primero?', icon: 'compass-outline' },
  { href: '/trips', label: 'Modo viaje', icon: 'airplane-outline' },
  { href: '/profiles', label: 'Perfiles y objetivos', icon: 'people-outline' },
  { href: '/tools', label: 'Centro de control', icon: 'grid-outline' },
];

function SideBar({ state, navigateToTab }: BottomTabBarProps) {
  const { palette: p, settings, updateSettings, account } = useApp();
  const current = state.routes[state.index]?.name;
  const go = (name: string) => {
    const route = state.routes.find((r) => r.name === name);
    if (route) navigateToTab(route.key);
  };
  const item = (key: string, label: string, icon: IconName, active: boolean, onPress: () => void, right?: string) => (
    <Pressable
      key={key}
      onPress={onPress}
      accessibilityRole={active !== undefined ? 'tab' : 'button'}
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      style={(st) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        height: 42,
        paddingHorizontal: 12,
        borderRadius: radius.md,
        backgroundColor: active ? alpha(p.primary, 0.14) : (st as { hovered?: boolean }).hovered || st.pressed ? p.surfaceAlt : 'transparent',
      })}
    >
      <Ionicons name={icon} size={19} color={active ? p.primary : p.textMuted} />
      <AppText style={{ flex: 1, fontFamily: active ? families.semibold : families.regular, color: active ? p.primary : p.text, fontSize: 14 }}>{label}</AppText>
      {right ? (
        <AppText variant="mono" color="faint" style={{ fontSize: 11 }}>
          {right}
        </AppText>
      ) : null}
    </Pressable>
  );
  return (
    <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: SIDEBAR_WIDTH, backgroundColor: p.dark ? alpha('#070B14', 0.96) : p.surface, borderRightWidth: 1, borderRightColor: p.border }}>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: 4, minHeight: '100%' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: spacing.lg }}>
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: '#03050A', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: alpha(p.primary, 0.5) }}>
            <Core size={30} color={p.primary} accent={p.secondary} compact />
          </View>
          <AppText variant="h2" style={{ fontSize: 20 }}>
            Órbita
          </AppText>
        </View>
        <Pressable
          onPress={() => router.push('/reminder/new')}
          accessibilityRole="button"
          accessibilityLabel="Nuevo recordatorio"
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 44, borderRadius: radius.md, backgroundColor: p.primary, marginBottom: spacing.sm }}
        >
          <Ionicons name="add" size={20} color={p.onPrimary} />
          <AppText style={{ color: p.onPrimary, fontFamily: families.semibold }}>Nuevo recordatorio</AppText>
        </Pressable>
        {item('search', 'Buscar…', 'search-outline', false, openPalette, formatShortcut('mod+k', isMac()))}
        <View style={{ height: spacing.md }} />
        {SIDE_NAV.map((n) => item(n.name, n.label, current === n.name ? n.active : n.icon, current === n.name, () => go(n.name)))}
        <AppText variant="tiny" color="faint" style={{ marginTop: spacing.lg, marginBottom: 4, marginLeft: 12 }}>
          HERRAMIENTAS
        </AppText>
        {SIDE_TOOLS.map((t) => item(t.href, t.label, t.icon, false, () => router.push(t.href as '/tools')))}
        <View style={{ flex: 1, minHeight: spacing.xl }} />
        <AppText variant="tiny" color="faint" style={{ marginBottom: 6, marginLeft: 12 }}>
          PERFIL
        </AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 6 }}>
          {(['all', ...PROFILES] as const).map((id) => {
            const sel = settings.activeProfile === id;
            const c = id === 'all' ? p.primary : PROFILE_META[id].color;
            return (
              <Pressable
                key={id}
                onPress={() => updateSettings({ activeProfile: id })}
                accessibilityRole="radio"
                accessibilityState={{ selected: sel }}
                accessibilityLabel={id === 'all' ? 'Todos los perfiles' : `Perfil ${PROFILE_META[id].label}`}
                style={{ paddingHorizontal: 10, height: 28, borderRadius: 14, justifyContent: 'center', borderWidth: 1, borderColor: sel ? c : p.border, backgroundColor: sel ? alpha(c, 0.15) : 'transparent' }}
              >
                <AppText variant="small" style={{ color: sel ? c : p.textMuted, fontSize: 12 }}>
                  {id === 'all' ? 'Todos' : PROFILE_META[id].label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
        {account ? (
          <AppText variant="small" color="faint" numberOfLines={1} style={{ marginTop: spacing.md, marginLeft: 12 }}>
            {account.name} · {account.email}
          </AppText>
        ) : null}
      </ScrollView>
    </View>
  );
}

function BottomBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  const p = usePalette();
  const [width, setWidth] = useState(0);
  const current = state.routes[state.index]?.name;
  const slot = Math.max(0, SLOTS.indexOf(current as (typeof SLOTS)[number]));
  const [pos] = useState(() => new Animated.Value(slot));
  const onCore = current === 'assistant';

  useEffect(() => {
    Animated.spring(pos, { toValue: slot, useNativeDriver: true, speed: 14, bounciness: 8 }).start();
  }, [pos, slot]);

  const go = (name: string) => {
    const route = state.routes.find((r) => r.name === name);
    if (!route) return;
    tap();
    navigateToTab(route.key);
  };

  const slotW = width / SLOTS.length;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: Math.max(insets.bottom, 10), paddingHorizontal: 14 }}>
      <View
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          height: 64,
          borderRadius: 32,
          backgroundColor: onCore ? alpha('#03050A', 0.55) : p.dark ? alpha('#0B111C', 0.94) : alpha('#FFFFFF', 0.96),
          borderWidth: 1,
          borderColor: onCore ? alpha(p.primary, 0.25) : p.border,
          shadowColor: '#000',
          shadowOpacity: 0.35,
          shadowRadius: 24,
          shadowOffset: { width: 0, height: 10 },
          elevation: 12,
        }}
      >
        {width > 0 && slot !== 2 && slot !== 3 && (
          <Animated.View
            style={{
              position: 'absolute',
              bottom: 7,
              left: slotW / 2 - 10,
              width: 20,
              height: 3,
              borderRadius: 2,
              backgroundColor: p.primary,
              shadowColor: p.primary,
              shadowOpacity: 0.9,
              shadowRadius: 6,
              transform: [{ translateX: Animated.multiply(pos, slotW) }],
            }}
          />
        )}
        {SLOTS.map((name) => {
          if (name === 'assistant') {
            return (
              <Pressable
                key={name}
                onPress={() => go('assistant')}
                accessibilityRole="tab"
                accessibilityLabel="Núcleo, asistente"
                accessibilityState={{ selected: onCore }}
                style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
              >
                <View
                  style={{
                    marginTop: -30,
                    width: 66,
                    height: 66,
                    borderRadius: 33,
                    backgroundColor: '#03050A',
                    borderWidth: 1,
                    borderColor: alpha(p.primary, onCore ? 0.9 : 0.45),
                    alignItems: 'center',
                    justifyContent: 'center',
                    shadowColor: p.primary,
                    shadowOpacity: onCore ? 0.8 : 0.45,
                    shadowRadius: 16,
                    shadowOffset: { width: 0, height: 0 },
                  }}
                >
                  <Core size={56} color={p.dark ? p.primary : '#34E89E'} accent={p.secondary} compact />
                </View>
              </Pressable>
            );
          }
          if (name === 'new') {
            return (
              <Pressable
                key={name}
                onPress={() => {
                  tap();
                  router.push('/reminder/new');
                }}
                accessibilityRole="button"
                accessibilityLabel="Nuevo recordatorio"
                style={{ flex: 1, alignItems: 'center', justifyContent: 'center', height: 64 }}
              >
                <View style={{ width: 34, height: 34, borderRadius: 12, borderWidth: 1, borderColor: alpha(p.secondary, 0.6), alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="add" size={20} color={p.secondary} />
                </View>
              </Pressable>
            );
          }
          return <TabItem key={name} name={name} focused={current === name} onPress={() => go(name)} />;
        })}
      </View>
    </View>
  );
}
