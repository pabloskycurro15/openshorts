import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, View } from 'react-native';
import { usePalette } from '../../state/AppContext';

export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking';

const LABELS: Record<OrbState, string> = {
  idle: 'Pulsa para hablar',
  listening: 'Escuchando. Pulsa para terminar',
  thinking: 'Procesando',
  speaking: 'Respondiendo. Pulsa para detener',
};

/**
 * Orbe animado del asistente. Anillos que pulsan al escuchar (siguiendo el
 * volumen del micrófono), giro al procesar y respiración suave al hablar.
 * Respeta la opción del sistema "reducir movimiento".
 */
export function VoiceOrb({ state, level = 0, onPress, size = 132 }: { state: OrbState; level?: number; onPress: () => void; size?: number }) {
  const p = usePalette();
  const [pulse] = useState(() => new Animated.Value(0));
  const [spin] = useState(() => new Animated.Value(0));
  const [vol] = useState(() => new Animated.Value(0));
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    pulse.stopAnimation();
    spin.stopAnimation();
    if (reduceMotion || state === 'idle') {
      pulse.setValue(0);
      return;
    }
    const duration = state === 'listening' ? 1100 : 1800;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );
    loop.start();
    let spinLoop: Animated.CompositeAnimation | null = null;
    if (state === 'thinking') {
      spin.setValue(0);
      spinLoop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 1200, easing: Easing.linear, useNativeDriver: true }));
      spinLoop.start();
    }
    return () => {
      loop.stop();
      spinLoop?.stop();
    };
  }, [state, pulse, spin, reduceMotion]);

  useEffect(() => {
    // volumechange: -2..10 → 0..1
    const v = Math.max(0, Math.min(1, (level + 2) / 12));
    Animated.timing(vol, { toValue: state === 'listening' ? v : 0, duration: 110, useNativeDriver: true }).start();
  }, [level, state, vol]);

  const ring = (delay: number) => ({
    position: 'absolute' as const,
    width: size,
    height: size,
    borderRadius: size / 2,
    backgroundColor: p.primary,
    opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35 - delay * 0.1, 0] }),
    transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6 + delay * 0.2] }) }],
  });
  const coreScale = Animated.add(1, Animated.multiply(vol, 0.18));
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const icon = state === 'listening' ? 'stop' : state === 'thinking' ? 'sparkles' : state === 'speaking' ? 'volume-high' : 'mic';

  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={LABELS[state]} accessibilityState={{ busy: state === 'thinking' }} disabled={state === 'thinking'}>
      <View style={{ width: size * 1.7, height: size * 1.7, alignItems: 'center', justifyContent: 'center' }}>
        {state !== 'idle' && <Animated.View style={ring(0)} />}
        {state !== 'idle' && <Animated.View style={ring(1)} />}
        <Animated.View
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: p.primary,
            alignItems: 'center',
            justifyContent: 'center',
            shadowColor: p.primary,
            shadowOpacity: 0.5,
            shadowRadius: 24,
            shadowOffset: { width: 0, height: 8 },
            elevation: 10,
            transform: [{ scale: coreScale }, { rotate: state === 'thinking' ? rotate : '0deg' }],
          }}
        >
          <Ionicons name={icon} size={size * 0.36} color={p.onPrimary} />
        </Animated.View>
      </View>
    </Pressable>
  );
}
