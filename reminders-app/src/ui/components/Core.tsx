/**
 * Núcleo del asistente: un "átomo" de energía con tres órbitas elípticas y
 * electrones que las recorren con sensación de profundidad, halo que respira
 * (o reacciona al volumen de la voz) y un anillo HUD de escaneo.
 *
 * Todo se anima con transformaciones nativas (60 fps) y respeta
 * "Reducir movimiento".
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, G } from 'react-native-svg';
import { useLoop, useReduceMotion, useSpin } from '../motion';
import { alpha } from '../theme/theme';

export type CoreState = 'idle' | 'listening' | 'thinking' | 'speaking';

interface Props {
  size: number;
  state?: CoreState;
  /** Volumen del micrófono normalizado 0-1 (solo en "listening"). */
  level?: number;
  color: string;
  accent: string;
  /** Versión ligera (botón de la barra de pestañas). */
  compact?: boolean;
}

const ORBITS = [
  { tilt: -28, ratio: 0.34, duration: 5200, phase: 0 },
  { tilt: 32, ratio: 0.3, duration: 6800, phase: 0.33 },
  { tilt: 90, ratio: 0.26, duration: 8600, phase: 0.66 },
];
const STEPS = 32;

/** Precalcula la trayectoria elíptica rotada de un electrón para interpolarla. */
function orbitPath(radius: number, ratio: number, tiltDeg: number, phase: number) {
  const t = (tiltDeg * Math.PI) / 180;
  const input: number[] = [];
  const xs: number[] = [];
  const ys: number[] = [];
  const depth: number[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const a = (i / STEPS + phase) * Math.PI * 2;
    const ex = radius * Math.cos(a);
    const ey = radius * ratio * Math.sin(a);
    input.push(i / STEPS);
    xs.push(ex * Math.cos(t) - ey * Math.sin(t));
    ys.push(ex * Math.sin(t) + ey * Math.cos(t));
    // Mitad "delantera" de la órbita: electrón más grande y brillante.
    depth.push(Math.sin(a));
  }
  return { input, xs, ys, depth };
}

function Electron({ spin, path, size, color, center }: { spin: Animated.Value; path: ReturnType<typeof orbitPath>; size: number; color: string; center: number }) {
  const tx = spin.interpolate({ inputRange: path.input, outputRange: path.xs });
  const ty = spin.interpolate({ inputRange: path.input, outputRange: path.ys });
  const scale = spin.interpolate({ inputRange: path.input, outputRange: path.depth.map((d) => 0.75 + 0.45 * (d + 1) * 0.5) });
  const opacity = spin.interpolate({ inputRange: path.input, outputRange: path.depth.map((d) => 0.55 + 0.45 * (d + 1) * 0.5) });
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: center - size / 2,
        top: center - size / 2,
        width: size,
        height: size,
        borderRadius: size,
        backgroundColor: '#F4FFF9',
        shadowColor: color,
        shadowOpacity: 1,
        shadowRadius: size * 1.4,
        shadowOffset: { width: 0, height: 0 },
        opacity,
        transform: [{ translateX: tx }, { translateY: ty }, { scale }],
      }}
    />
  );
}

export function Core({ size, state = 'idle', level = 0, color, accent, compact }: Props) {
  const reduce = useReduceMotion();
  const tint = state === 'thinking' ? accent : color;
  const radius = size * 0.42;
  const spins = [useSpin(ORBITS[0].duration), useSpin(ORBITS[1].duration), useSpin(ORBITS[2].duration)];
  const scan = useSpin(state === 'thinking' ? 1400 : 14000, !compact);
  const breathe = useLoop(state === 'speaking' ? 700 : 3600);
  const [voice] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.spring(voice, { toValue: state === 'listening' ? Math.min(1, level) : 0, useNativeDriver: true, speed: 30, bounciness: 0 }).start();
  }, [voice, level, state]);

  const paths = useMemo(() => ORBITS.map((o) => orbitPath(radius, o.ratio, o.tilt, o.phase)), [radius]);

  const haloScale = Animated.add(
    breathe.interpolate({ inputRange: [0, 1], outputRange: [0.92, state === 'speaking' ? 1.12 : 1.04] }),
    voice.interpolate({ inputRange: [0, 1], outputRange: [0, 0.38] }),
  );
  const nucleusScale = Animated.add(
    breathe.interpolate({ inputRange: [0, 1], outputRange: [0.94, state === 'speaking' ? 1.18 : 1.05] }),
    voice.interpolate({ inputRange: [0, 1], outputRange: [0, 0.25] }),
  );
  const scanRot = scan.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const c = size / 2;
  const electron = compact ? 3.5 : Math.max(5, size * 0.03);

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} pointerEvents="none">
      {/* Halo */}
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { alignItems: 'center', justifyContent: 'center', transform: [{ scale: haloScale }], opacity: state === 'idle' ? 0.8 : 1 },
        ]}
      >
        <View style={{ position: 'absolute', width: size * 0.95, height: size * 0.95, borderRadius: size, backgroundColor: alpha(tint, 0.05) }} />
        <View style={{ position: 'absolute', width: size * 0.7, height: size * 0.7, borderRadius: size, backgroundColor: alpha(tint, 0.08) }} />
        <View style={{ position: 'absolute', width: size * 0.48, height: size * 0.48, borderRadius: size, backgroundColor: alpha(tint, 0.12) }} />
      </Animated.View>

      {/* Anillo HUD de escaneo */}
      {!compact && (
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: scanRot }] }]}>
          <Svg width={size} height={size}>
            <Circle cx={c} cy={c} r={size * 0.49} stroke={alpha(tint, 0.35)} strokeWidth={1} strokeDasharray={`2 ${size * 0.03}`} fill="none" />
            <Circle
              cx={c}
              cy={c}
              r={size * 0.465}
              stroke={alpha(tint, state === 'thinking' ? 0.9 : 0.5)}
              strokeWidth={1.5}
              strokeDasharray={`${size * 0.35} ${size * 2.6}`}
              strokeLinecap="round"
              fill="none"
            />
          </Svg>
        </Animated.View>
      )}

      {/* Órbitas */}
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <G>
          {ORBITS.map((o, i) => (
            <Ellipse
              key={i}
              cx={c}
              cy={c}
              rx={radius}
              ry={radius * o.ratio}
              stroke={alpha(tint, compact ? 0.55 : 0.4)}
              strokeWidth={compact ? 1 : 1.2}
              fill="none"
              transform={`rotate(${o.tilt} ${c} ${c})`}
            />
          ))}
        </G>
      </Svg>

      {/* Núcleo */}
      <Animated.View style={{ position: 'absolute', alignItems: 'center', justifyContent: 'center', transform: [{ scale: nucleusScale }] }}>
        <View
          style={{
            width: size * 0.24,
            height: size * 0.24,
            borderRadius: size,
            backgroundColor: alpha(tint, 0.35),
            alignItems: 'center',
            justifyContent: 'center',
            shadowColor: tint,
            shadowOpacity: 0.9,
            shadowRadius: size * 0.12,
            shadowOffset: { width: 0, height: 0 },
          }}
        >
          <View style={{ width: size * 0.15, height: size * 0.15, borderRadius: size, backgroundColor: tint, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: size * 0.065, height: size * 0.065, borderRadius: size, backgroundColor: '#F4FFF9' }} />
          </View>
        </View>
      </Animated.View>

      {/* Electrones */}
      {!reduce &&
        paths.map((p, i) => (
          <Electron key={i} spin={spins[i]} path={p} size={electron} color={tint} center={c} />
        ))}
    </View>
  );
}

/** Pulso de entrada al montar (útil para transiciones hacia la pantalla del núcleo). */
export function useCoreEntrance(): Animated.Value {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 900, easing: Easing.out(Easing.back(1.4)), useNativeDriver: true }).start();
  }, [v]);
  return v;
}
