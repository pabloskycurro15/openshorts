/**
 * Planeta decorativo con anillos y una luna en órbita (Inicio). Flota y gira
 * despacio; respeta "Reducir movimiento" a través de useLoop/useSpin.
 */
import React from 'react';
import { Animated, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, RadialGradient, Stop, ClipPath, G } from 'react-native-svg';
import { useLoop, useSpin } from '../motion';

export function Planet({ size, color, accent }: { size: number; color: string; accent: string }) {
  const float = useLoop(7000);
  const orbit = useSpin(14000);
  const r = size * 0.27;
  const c = size / 2;
  return (
    <Animated.View
      pointerEvents="none"
      style={{ width: size, height: size, transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [-6, 6] }) }] }}
    >
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id="pl-body" cx="35%" cy="30%" r="75%">
            <Stop offset="0" stopColor={color} stopOpacity="0.95" />
            <Stop offset="0.55" stopColor={color} stopOpacity="0.35" />
            <Stop offset="1" stopColor="#03050A" stopOpacity="1" />
          </RadialGradient>
          <RadialGradient id="pl-glow" cx="50%" cy="50%" r="50%">
            <Stop offset="0.5" stopColor={color} stopOpacity="0.22" />
            <Stop offset="1" stopColor={color} stopOpacity="0" />
          </RadialGradient>
          <ClipPath id="pl-back">
            <Ellipse cx={c} cy={c - r * 0.15} rx={size * 0.5} ry={r * 0.55} />
          </ClipPath>
        </Defs>
        <Circle cx={c} cy={c} r={size * 0.46} fill="url(#pl-glow)" />
        <G rotation={-18} origin={`${c}, ${c}`}>
          {/* Anillo de detrás */}
          <Ellipse cx={c} cy={c} rx={r * 1.85} ry={r * 0.42} stroke={accent} strokeOpacity={0.35} strokeWidth={1.2} fill="none" />
          <Circle cx={c} cy={c} r={r} fill="url(#pl-body)" />
          {/* Bandas */}
          <Ellipse cx={c} cy={c - r * 0.25} rx={r * 0.98} ry={r * 0.12} fill={color} fillOpacity={0.12} />
          <Ellipse cx={c} cy={c + r * 0.3} rx={r * 0.9} ry={r * 0.08} fill={accent} fillOpacity={0.1} />
          {/* Anillo de delante (mitad inferior) */}
          <Ellipse cx={c} cy={c} rx={r * 1.85} ry={r * 0.42} stroke={accent} strokeOpacity={0.75} strokeWidth={2} fill="none" strokeDasharray={`${Math.PI * r * 1.9} ${Math.PI * r * 3}`} strokeDashoffset={-Math.PI * r * 0.05} />
          <Ellipse cx={c} cy={c} rx={r * 1.55} ry={r * 0.33} stroke={color} strokeOpacity={0.3} strokeWidth={1} fill="none" />
        </G>
      </Svg>
      {/* Luna */}
      <Animated.View
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: size,
          height: size,
          transform: [{ rotate: orbit.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
        }}
      >
        <View style={{ position: 'absolute', left: c + size * 0.4 - 4, top: c - 4, width: 8, height: 8, borderRadius: 4, backgroundColor: '#E9F1EC', shadowColor: '#fff', shadowOpacity: 0.8, shadowRadius: 6 }} />
      </Animated.View>
    </Animated.View>
  );
}
