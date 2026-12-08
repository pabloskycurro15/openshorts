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
import { Animated, Platform, Pressable, View, type LayoutChangeEvent } from 'react-native';
import { usePalette } from '../../state/AppContext';
import { alpha, font } from '../theme/theme';
import { Core } from './Core';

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

export function OrbitTabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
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
