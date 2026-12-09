/**
 * Componentes base de la identidad "Órbita", con accesibilidad
 * (roles, etiquetas y áreas táctiles de al menos 44 pt) y micro-animaciones.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
  type PressableProps,
  type ScrollViewProps,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { usePalette } from '../../state/AppContext';
import { Starfield } from '../motion';
import { alpha, font, radius, spacing } from '../theme/theme';

type Variant = keyof typeof font;
type ColorName = 'muted' | 'faint' | 'primary' | 'secondary' | 'danger' | 'success';

export function AppText({ variant = 'body', color, style, ...rest }: TextProps & { variant?: Variant; color?: ColorName | string }) {
  const p = usePalette();
  const map: Record<ColorName, string> = { muted: p.textMuted, faint: p.textFaint, primary: p.primary, secondary: p.secondary, danger: p.danger, success: p.success };
  const c = color ? (map[color as ColorName] ?? color) : p.text;
  return <Text {...rest} style={[font[variant], { color: c }, style]} maxFontSizeMultiplier={1.6} />;
}

/** Pantalla con fondo de la identidad (estrellas tenues en modo oscuro). */
export function Screen({
  children,
  scroll = true,
  contentStyle,
  edges = ['top'],
  ambient = true,
  ...rest
}: { children: React.ReactNode; scroll?: boolean; contentStyle?: StyleProp<ViewStyle>; edges?: ('top' | 'bottom')[]; ambient?: boolean } & ScrollViewProps) {
  const p = usePalette();
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: p.bg }}>
      {ambient && p.dark ? <Starfield density={46} nebula={false} shooting={false} /> : null}
      {scroll ? (
        <ScrollView contentContainerStyle={[{ padding: spacing.lg, paddingBottom: 140, width: '100%', maxWidth: 920, alignSelf: 'center' }, contentStyle]} keyboardShouldPersistTaps="handled" {...rest}>
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, contentStyle]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Card({
  children,
  style,
  onPress,
  accessibilityLabel,
  glow,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  accessibilityLabel?: string;
  glow?: string;
}) {
  const p = usePalette();
  const base: ViewStyle = {
    backgroundColor: p.dark ? alpha(p.surface, 0.86) : p.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: glow ? alpha(glow, 0.45) : p.border,
    shadowColor: glow ?? p.shadow,
    shadowOpacity: glow ? 0.35 : p.dark ? 0 : 0.06,
    shadowRadius: glow ? 22 : 14,
    shadowOffset: { width: 0, height: glow ? 0 : 6 },
    elevation: p.dark ? 0 : 2,
  };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <ScalePressable onPress={onPress} style={[base, style]} accessibilityRole="button" accessibilityLabel={accessibilityLabel}>
      {children}
    </ScalePressable>
  );
}

/** Pressable con escala elástica al pulsar. */
export function ScalePressable({ style, children, pressScale = 0.96, ...rest }: PressableProps & { style?: StyleProp<ViewStyle>; children: React.ReactNode; pressScale?: number }) {
  const [scale] = useState(() => new Animated.Value(1));
  const to = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 38, bounciness: 9 }).start();
  return (
    <Pressable {...rest} onPressIn={(e) => (to(pressScale), rest.onPressIn?.(e))} onPressOut={(e) => (to(1), rest.onPressOut?.(e))}>
      <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  loading,
  style,
  compact,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'amber';
  icon?: keyof typeof Ionicons.glyphMap;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}) {
  const p = usePalette();
  const bg =
    variant === 'primary' ? p.primary : variant === 'amber' ? p.secondary : variant === 'danger' ? p.danger : variant === 'secondary' ? p.primarySoft : 'transparent';
  const fg = variant === 'primary' ? p.onPrimary : variant === 'amber' ? '#1A0F00' : variant === 'danger' ? '#fff' : p.primary;
  const glowing = variant === 'primary' || variant === 'amber';
  return (
    <ScalePressable
      onPress={disabled || loading ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      style={[
        {
          backgroundColor: bg,
          minHeight: compact ? 40 : 52,
          paddingHorizontal: compact ? spacing.md + 2 : spacing.xl,
          borderRadius: radius.pill,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: spacing.sm,
          opacity: disabled ? 0.45 : 1,
          borderWidth: variant === 'ghost' ? 1 : 0,
          borderColor: p.border,
          shadowColor: bg,
          shadowOpacity: glowing && p.dark ? 0.45 : 0,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 0 },
        },
        style,
      ]}
    >
      {icon && <Ionicons name={loading ? 'hourglass-outline' : icon} size={compact ? 16 : 18} color={fg} />}
      <Text style={[font.h3, { color: fg, fontSize: compact ? 14 : 15 }]}>{loading ? 'Un momento…' : title}</Text>
    </ScalePressable>
  );
}

export function IconButton({ icon, onPress, label, size = 22, color, filled }: { icon: keyof typeof Ionicons.glyphMap; onPress: () => void; label: string; size?: number; color?: string; filled?: boolean }) {
  const p = usePalette();
  return (
    <ScalePressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      pressScale={0.88}
      style={{
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: filled ? p.surfaceAlt : 'transparent',
        borderWidth: filled ? 1 : 0,
        borderColor: p.border,
      }}
    >
      <Ionicons name={icon} size={size} color={color ?? p.text} />
    </ScalePressable>
  );
}

export function Chip({ label, selected, onPress, color, icon }: { label: string; selected?: boolean; onPress?: () => void; color?: string; icon?: keyof typeof Ionicons.glyphMap }) {
  const p = usePalette();
  const c = color ?? p.primary;
  return (
    <ScalePressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      accessibilityLabel={label}
      pressScale={0.92}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        paddingHorizontal: 13,
        minHeight: 36,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: selected ? c : p.border,
        backgroundColor: selected ? alpha(c.startsWith('#') ? c : '#34E89E', 0.14) : p.surface,
      }}
    >
      {icon ? <Ionicons name={icon} size={14} color={selected ? c : p.textMuted} /> : color ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c }} /> : null}
      <Text style={[font.small, { color: selected ? c : p.textMuted }]}>{label}</Text>
    </ScalePressable>
  );
}

/** Selector segmentado con indicador que se desliza entre opciones. */
export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const p = usePalette();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const [pos] = useState(() => new Animated.Value(index));
  useEffect(() => {
    Animated.spring(pos, { toValue: index, useNativeDriver: true, speed: 18, bounciness: 7 }).start();
  }, [pos, index]);
  const seg = width > 0 ? (width - 6) / options.length : 0;
  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', backgroundColor: p.surfaceAlt, borderRadius: radius.pill, padding: 3, borderWidth: 1, borderColor: p.border }}
    >
      {seg > 0 && (
        <Animated.View
          style={{
            position: 'absolute',
            top: 3,
            bottom: 3,
            left: 3,
            width: seg,
            borderRadius: radius.pill,
            backgroundColor: p.primary,
            transform: [{ translateX: Animated.multiply(pos, seg) }],
          }}
        />
      )}
      {options.map((o) => {
        const sel = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: sel }}
            style={{ flex: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill }}
          >
            <Text style={[font.small, { color: sel ? p.onPrimary : p.textMuted }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Cabecera de sección estilo HUD: etiqueta mono, contador y línea. */
export function SectionHeader({ title, action, onAction, count, tone }: { title: string; action?: string; onAction?: () => void; count?: number; tone?: 'primary' | 'secondary' | 'danger' }) {
  const p = usePalette();
  const c = tone === 'secondary' ? p.secondary : tone === 'danger' ? p.danger : p.primary;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xl + 4, marginBottom: spacing.md }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c }} />
      <AppText variant="tiny" accessibilityRole="header" style={{ color: c }}>
        {title}
      </AppText>
      {count !== undefined ? (
        <AppText variant="tiny" color="faint">
          {String(count).padStart(2, '0')}
        </AppText>
      ) : null}
      <View style={{ flex: 1, height: 1, backgroundColor: p.border }} />
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={10} accessibilityRole="button">
          <AppText variant="small" color="primary">
            {action}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

export function EmptyState({ icon, title, subtitle }: { icon: keyof typeof Ionicons.glyphMap; title: string; subtitle?: string }) {
  const p = usePalette();
  const [float] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(float, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [float]);
  return (
    <View style={{ alignItems: 'center', paddingVertical: spacing.xl, gap: spacing.sm }}>
      <Animated.View
        style={{
          width: 56,
          height: 56,
          borderRadius: 28,
          borderWidth: 1,
          borderColor: alpha(p.primary.startsWith('#') ? p.primary : '#34E89E', 0.4),
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, -6] }) }],
        }}
      >
        <Ionicons name={icon} size={24} color={p.primary} />
      </Animated.View>
      <AppText variant="h3">{title}</AppText>
      {subtitle ? (
        <AppText variant="small" color="muted" style={{ textAlign: 'center', maxWidth: 290 }}>
          {subtitle}
        </AppText>
      ) : null}
    </View>
  );
}

export function Banner({ tone = 'info', icon, title, text, action, onAction }: { tone?: 'info' | 'warning' | 'danger'; icon?: keyof typeof Ionicons.glyphMap; title: string; text?: string; action?: string; onAction?: () => void }) {
  const p = usePalette();
  const c = tone === 'danger' ? p.danger : tone === 'warning' ? p.warning : p.primary;
  return (
    <View
      accessibilityRole="alert"
      style={{ flexDirection: 'row', gap: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: alpha(c, 0.08), borderLeftWidth: 3, borderLeftColor: c, marginTop: spacing.md }}
    >
      <Ionicons name={icon ?? (tone === 'info' ? 'information-circle-outline' : 'warning-outline')} size={20} color={c} />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="h3" style={{ fontSize: 14 }}>
          {title}
        </AppText>
        {text ? (
          <AppText variant="small" color="muted">
            {text}
          </AppText>
        ) : null}
        {action && onAction ? (
          <Pressable onPress={onAction} accessibilityRole="button" hitSlop={8} style={{ marginTop: 6 }}>
            <AppText variant="tiny" style={{ color: c }}>
              {action} →
            </AppText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function Field({ label, error, hint, style, ...rest }: TextInputProps & { label: string; error?: string; hint?: string; style?: StyleProp<TextStyle> }) {
  const p = usePalette();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6, marginBottom: spacing.md }}>
      <AppText variant="tiny" color={focused ? 'primary' : 'muted'}>
        {label}
      </AppText>
      <TextInput
        placeholderTextColor={p.textFaint}
        accessibilityLabel={label}
        {...rest}
        onFocus={(e) => (setFocused(true), rest.onFocus?.(e))}
        onBlur={(e) => (setFocused(false), rest.onBlur?.(e))}
        style={[
          font.body,
          {
            color: p.text,
            backgroundColor: p.surface,
            borderColor: error ? p.danger : focused ? p.primary : p.border,
            borderWidth: 1,
            borderRadius: radius.md,
            paddingHorizontal: spacing.md,
            paddingVertical: 12,
            minHeight: 50,
          },
          style,
        ]}
      />
      {error ? (
        <AppText variant="small" color="danger">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="small" color="faint">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

export function ListRow({
  icon,
  iconColor,
  label,
  value,
  onPress,
  toggle,
  onToggle,
  subtitle,
  last,
  destructive,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
  label: string;
  value?: string;
  onPress?: () => void;
  toggle?: boolean;
  onToggle?: (v: boolean) => void;
  subtitle?: string;
  last?: boolean;
  destructive?: boolean;
}) {
  const p = usePalette();
  const ic = iconColor ?? p.primary;
  const content = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 54, paddingVertical: 10, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: p.border }}>
      {icon ? (
        <View style={{ width: 32, height: 32, borderRadius: 10, borderWidth: 1, borderColor: alpha(ic.startsWith('#') ? ic : '#34E89E', 0.35), alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={icon} size={16} color={ic} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <AppText style={destructive ? { color: p.danger } : undefined}>{label}</AppText>
        {subtitle ? (
          <AppText variant="small" color="faint">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {value ? (
        <AppText variant="mono" color="muted" numberOfLines={1} style={{ maxWidth: 150, fontSize: 12 }}>
          {value}
        </AppText>
      ) : null}
      {toggle !== undefined ? (
        <Switch value={toggle} onValueChange={onToggle} trackColor={{ true: p.primary, false: p.border }} thumbColor={toggle ? '#F4FFF9' : '#C9D3DE'} accessibilityLabel={label} />
      ) : onPress ? (
        <Ionicons name="chevron-forward" size={16} color={p.textFaint} />
      ) : null}
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} android_ripple={{ color: p.surfaceAlt }}>
      {content}
    </Pressable>
  );
}

export function Group({ children, title, footer }: { children: React.ReactNode; title?: string; footer?: string }) {
  const p = usePalette();
  return (
    <View style={{ marginTop: spacing.xl }}>
      {title ? (
        <AppText variant="tiny" color="faint" style={{ marginBottom: spacing.sm, marginLeft: 4 }}>
          {title}
        </AppText>
      ) : null}
      <View style={{ backgroundColor: p.dark ? alpha(p.surface, 0.86) : p.surface, borderRadius: radius.lg, paddingHorizontal: spacing.lg, borderWidth: 1, borderColor: p.border }}>{children}</View>
      {footer ? (
        <AppText variant="small" color="faint" style={{ marginTop: 6, marginHorizontal: 4 }}>
          {footer}
        </AppText>
      ) : null}
    </View>
  );
}
