/**
 * Kit de movimiento: entradas escalonadas, números que cuentan, pulsos y el
 * campo de estrellas. Todo respeta "Reducir movimiento" del sistema.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Text } from 'react-native';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';

export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => alive && setReduce(v))
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

/** Aparición escalonada: sube y se desvanece hacia dentro. */
export function Reveal({
  index = 0,
  delay = 0,
  distance = 18,
  from = 'bottom',
  style,
  children,
}: {
  index?: number;
  delay?: number;
  distance?: number;
  from?: 'bottom' | 'left' | 'right' | 'scale';
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const reduce = useReduceMotion();
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) {
      v.setValue(1);
      return;
    }
    const a = Animated.timing(v, {
      toValue: 1,
      duration: 620,
      delay: delay + index * 70,
      easing: Easing.out(Easing.exp),
      useNativeDriver: true,
    });
    a.start();
    return () => a.stop();
  }, [v, index, delay, reduce]);
  const move = v.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] });
  const transform =
    from === 'scale'
      ? [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) }]
      : from === 'left'
        ? [{ translateX: Animated.multiply(move, -1) }]
        : from === 'right'
          ? [{ translateX: move }]
          : [{ translateY: move }];
  return <Animated.View style={[style, { opacity: v, transform }]}>{children}</Animated.View>;
}

/** Número que cuenta hasta su valor al cambiar. */
export function AnimatedNumber({ value, style, pad = 0 }: { value: number; style?: StyleProp<TextStyle>; pad?: number }) {
  const reduce = useReduceMotion();
  const [anim] = useState(() => new Animated.Value(0));
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const id = anim.addListener(({ value: v }) => setShown(Math.round(v)));
    return () => anim.removeListener(id);
  }, [anim]);
  useEffect(() => {
    if (reduce) {
      anim.setValue(value);
      return;
    }
    Animated.timing(anim, { toValue: value, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [anim, value, reduce]);
  return <Text style={style}>{String(shown).padStart(pad, '0')}</Text>;
}

/** Valor que oscila 0→1→0 en bucle (latidos, brillos). */
export function useLoop(duration: number, enabled = true): Animated.Value {
  const reduce = useReduceMotion();
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!enabled || reduce) {
      v.setValue(0.5);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: duration / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: duration / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v, duration, enabled, reduce]);
  return v;
}

/** Rotación continua 0→1 (para interpolar a grados). */
export function useSpin(duration: number, enabled = true): Animated.Value {
  const reduce = useReduceMotion();
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!enabled || reduce) return;
    v.setValue(0);
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [v, duration, enabled, reduce]);
  return v;
}

// ---------------------------------------------------------------------------
// Campo de estrellas
// ---------------------------------------------------------------------------

/** Generador pseudoaleatorio con semilla: las estrellas no "saltan" entre renders. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Star {
  x: number;
  y: number;
  size: number;
  base: number;
  group: number;
  tint: string;
}

const TINTS = ['#FFFFFF', '#FFFFFF', '#FFFFFF', '#CFFAE6', '#FFE2B0', '#BFD9FF'];

function makeStars(count: number, seed: number): Star[] {
  const rnd = mulberry32(seed);
  return Array.from({ length: count }, () => {
    const big = rnd() > 0.93;
    return {
      x: rnd(),
      y: rnd(),
      size: big ? 2 + rnd() * 1.6 : 0.8 + rnd() * 1.2,
      base: 0.25 + rnd() * 0.6,
      group: Math.floor(rnd() * 3),
      tint: TINTS[Math.floor(rnd() * TINTS.length)],
    };
  });
}

/**
 * Fondo estrellado animado: dos capas con paralaje, parpadeo en tres fases,
 * nebulosas suaves y estrellas fugaces ocasionales.
 */
export function Starfield({ density = 90, style, nebula = true, shooting = true }: { density?: number; style?: StyleProp<ViewStyle>; nebula?: boolean; shooting?: boolean }) {
  const reduce = useReduceMotion();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const far = useMemo(() => makeStars(Math.round(density * 0.65), 7), [density]);
  const near = useMemo(() => makeStars(Math.round(density * 0.35), 42), [density]);
  const [tw] = useState(() => [new Animated.Value(0), new Animated.Value(0), new Animated.Value(0)]);
  const [drift] = useState(() => new Animated.Value(0));
  const [shoot] = useState(() => new Animated.Value(0));
  const [shootPos, setShootPos] = useState({ x: 0.2, y: 0.2, angle: 22 });

  useEffect(() => {
    if (reduce) return;
    const loops = tw.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 700),
          Animated.timing(v, { toValue: 1, duration: 1600 + i * 500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(v, { toValue: 0, duration: 1600 + i * 500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
      ),
    );
    const d = Animated.loop(Animated.timing(drift, { toValue: 1, duration: 90000, easing: Easing.linear, useNativeDriver: true }));
    loops.forEach((l) => l.start());
    d.start();
    return () => {
      loops.forEach((l) => l.stop());
      d.stop();
    };
  }, [tw, drift, reduce]);

  useEffect(() => {
    if (reduce || !shooting) return;
    let timer: ReturnType<typeof setTimeout>;
    let alive = true;
    const fire = () => {
      setShootPos({ x: 0.1 + Math.random() * 0.6, y: Math.random() * 0.45, angle: 15 + Math.random() * 25 });
      shoot.setValue(0);
      Animated.timing(shoot, { toValue: 1, duration: 900, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => {
        if (alive) timer = setTimeout(fire, 4000 + Math.random() * 7000);
      });
    };
    timer = setTimeout(fire, 2500);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [shoot, reduce, shooting]);

  const { w, h } = size;
  const layer = (stars: Star[], travel: number) => {
    const ty = drift.interpolate({ inputRange: [0, 1], outputRange: [0, -travel] });
    return (
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY: ty }] }]}>
        {[0, 1].map((copy) =>
          stars.map((s, i) => {
            const opacity = tw[s.group].interpolate({ inputRange: [0, 1], outputRange: [s.base * 0.35, s.base] });
            return (
              <Animated.View
                key={`${copy}-${i}`}
                style={{
                  position: 'absolute',
                  left: s.x * w,
                  top: s.y * h + copy * h,
                  width: s.size,
                  height: s.size,
                  borderRadius: s.size,
                  backgroundColor: s.tint,
                  opacity,
                }}
              />
            );
          }),
        )}
      </Animated.View>
    );
  };

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, style]} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {nebula && w > 0 && (
        <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id="nebA" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#34E89E" stopOpacity={0.11} />
              <Stop offset="1" stopColor="#34E89E" stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id="nebB" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#FFB648" stopOpacity={0.07} />
              <Stop offset="1" stopColor="#FFB648" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Ellipse cx={w * 0.15} cy={h * 0.18} rx={w * 0.75} ry={w * 0.6} fill="url(#nebA)" />
          <Ellipse cx={w * 0.95} cy={h * 0.62} rx={w * 0.7} ry={w * 0.7} fill="url(#nebB)" />
        </Svg>
      )}
      {w > 0 && layer(far, h * 0.25)}
      {w > 0 && layer(near, h * 0.6)}
      {w > 0 && shooting && !reduce && (
        <Animated.View
          style={{
            position: 'absolute',
            left: shootPos.x * w,
            top: shootPos.y * h,
            width: 110,
            height: 1.5,
            borderRadius: 2,
            backgroundColor: '#FFFFFF',
            opacity: shoot.interpolate({ inputRange: [0, 0.15, 0.8, 1], outputRange: [0, 0.9, 0.6, 0] }),
            transform: [
              { rotate: `${shootPos.angle}deg` },
              { translateX: shoot.interpolate({ inputRange: [0, 1], outputRange: [0, 260] }) },
              { scaleX: shoot.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.2, 1, 0.4] }) },
            ],
          }}
        />
      )}
    </View>
  );
}
