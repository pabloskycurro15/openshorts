/**
 * Componentes base reutilizables con el tema aplicado y accesibilidad
 * (roles, etiquetas y áreas táctiles de al menos 44 pt).
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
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
import { font, radius, spacing } from '../theme/theme';

type Variant = keyof typeof font;

export function AppText({ variant = 'body', color, style, ...rest }: TextProps & { variant?: Variant; color?: 'muted' | 'faint' | 'primary' | 'danger' | 'success' | string }) {
  const p = usePalette();
  const c = color === 'muted' ? p.textMuted : color === 'faint' ? p.textFaint : color === 'primary' ? p.primary : color === 'danger' ? p.danger : color === 'success' ? p.success : color ?? p.text;
  return <Text {...rest} style={[font[variant], { color: c }, style]} maxFontSizeMultiplier={1.6} />;
}

export function Screen({ children, scroll = true, contentStyle, edges = ['top'], ...rest }: { children: React.ReactNode; scroll?: boolean; contentStyle?: StyleProp<ViewStyle>; edges?: ('top' | 'bottom')[] } & ScrollViewProps) {
  const p = usePalette();
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: p.bg }}>
      {scroll ? (
        <ScrollView contentContainerStyle={[{ padding: spacing.lg, paddingBottom: 120 }, contentStyle]} keyboardShouldPersistTaps="handled" {...rest}>
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, contentStyle]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Card({ children, style, onPress, accessibilityLabel }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; accessibilityLabel?: string }) {
  const p = usePalette();
  const base: ViewStyle = {
    backgroundColor: p.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: p.border,
    shadowColor: p.shadow,
    shadowOpacity: p.dark ? 0 : 0.05,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: p.dark ? 0 : 1,
  };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <ScalePressable onPress={onPress} style={[base, style]} accessibilityRole="button" accessibilityLabel={accessibilityLabel}>
      {children}
    </ScalePressable>
  );
}

/** Pressable con ligera animación de escala (nativa, 60 fps). */
export function ScalePressable({ style, children, ...rest }: PressableProps & { style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const [scale] = useState(() => new Animated.Value(1));
  const to = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 6 }).start();
  return (
    <Pressable {...rest} onPressIn={(e) => (to(0.97), rest.onPressIn?.(e))} onPressOut={(e) => (to(1), rest.onPressOut?.(e))}>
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
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  icon?: keyof typeof Ionicons.glyphMap;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}) {
  const p = usePalette();
  const bg = variant === 'primary' ? p.primary : variant === 'danger' ? p.danger : variant === 'secondary' ? p.primarySoft : 'transparent';
  const fg = variant === 'primary' ? p.onPrimary : variant === 'danger' ? '#fff' : p.primary;
  return (
    <ScalePressable
      onPress={disabled || loading ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      style={[
        {
          backgroundColor: bg,
          minHeight: compact ? 38 : 48,
          paddingHorizontal: compact ? spacing.md : spacing.lg,
          borderRadius: radius.md,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: spacing.sm,
          opacity: disabled ? 0.45 : 1,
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
      style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: filled ? p.surfaceAlt : 'transparent' }}
    >
      <Ionicons name={icon} size={size} color={color ?? p.text} />
    </ScalePressable>
  );
}

export function Chip({ label, selected, onPress, color, icon }: { label: string; selected?: boolean; onPress?: () => void; color?: string; icon?: keyof typeof Ionicons.glyphMap }) {
  const p = usePalette();
  const c = color ?? p.primary;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 12,
        minHeight: 36,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: selected ? c : p.border,
        backgroundColor: selected ? `${c}22` : p.surface,
      }}
    >
      {icon ? <Ionicons name={icon} size={14} color={selected ? c : p.textMuted} /> : color ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c }} /> : null}
      <Text style={[font.small, { color: selected ? c : p.textMuted, fontWeight: selected ? '600' : '500' }]}>{label}</Text>
    </Pressable>
  );
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const p = usePalette();
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: p.surfaceAlt, borderRadius: radius.md, padding: 3 }}>
      {options.map((o) => {
        const sel = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: sel }}
            style={{ flex: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: sel ? p.surface : 'transparent' }}
          >
            <Text style={[font.small, { color: sel ? p.text : p.textMuted, fontWeight: sel ? '700' : '500' }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SectionHeader({ title, action, onAction, count }: { title: string; action?: string; onAction?: () => void; count?: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xl, marginBottom: spacing.sm }}>
      <AppText variant="h3" accessibilityRole="header">
        {title}
        {count !== undefined ? <AppText variant="h3" color="faint">{`  ${count}`}</AppText> : null}
      </AppText>
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={10} accessibilityRole="button">
          <AppText variant="small" color="primary" style={{ fontWeight: '600' }}>
            {action}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

export function EmptyState({ icon, title, subtitle }: { icon: keyof typeof Ionicons.glyphMap; title: string; subtitle?: string }) {
  const p = usePalette();
  return (
    <View style={{ alignItems: 'center', paddingVertical: spacing.xl, gap: spacing.sm }}>
      <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: p.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={24} color={p.primary} />
      </View>
      <AppText variant="h3">{title}</AppText>
      {subtitle ? (
        <AppText variant="small" color="muted" style={{ textAlign: 'center', maxWidth: 280 }}>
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
    <View accessibilityRole="alert" style={{ flexDirection: 'row', gap: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: `${c}1A`, borderWidth: 1, borderColor: `${c}40`, marginTop: spacing.md }}>
      <Ionicons name={icon ?? (tone === 'info' ? 'information-circle' : 'warning')} size={22} color={c} />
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
            <AppText variant="small" style={{ color: c, fontWeight: '700' }}>
              {action}
            </AppText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function Field({ label, error, hint, style, ...rest }: TextInputProps & { label: string; error?: string; hint?: string; style?: StyleProp<TextStyle> }) {
  const p = usePalette();
  return (
    <View style={{ gap: 6, marginBottom: spacing.md }}>
      <AppText variant="tiny" color="muted">
        {label.toUpperCase()}
      </AppText>
      <TextInput
        placeholderTextColor={p.textFaint}
        accessibilityLabel={label}
        {...rest}
        style={[
          font.body,
          {
            color: p.text,
            backgroundColor: p.surface,
            borderColor: error ? p.danger : p.border,
            borderWidth: 1,
            borderRadius: radius.md,
            paddingHorizontal: spacing.md,
            paddingVertical: 12,
            minHeight: 48,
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
  const content = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52, paddingVertical: 10, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: p.border }}>
      {icon ? (
        <View style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: `${iconColor ?? p.primary}22`, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={icon} size={17} color={iconColor ?? p.primary} />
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
        <AppText variant="small" color="muted" numberOfLines={1} style={{ maxWidth: 150 }}>
          {value}
        </AppText>
      ) : null}
      {toggle !== undefined ? (
        <Switch value={toggle} onValueChange={onToggle} trackColor={{ true: p.primary, false: p.border }} thumbColor="#fff" accessibilityLabel={label} />
      ) : onPress ? (
        <Ionicons name="chevron-forward" size={18} color={p.textFaint} />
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
          {title.toUpperCase()}
        </AppText>
      ) : null}
      <View style={{ backgroundColor: p.surface, borderRadius: radius.lg, paddingHorizontal: spacing.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: p.border }}>{children}</View>
      {footer ? (
        <AppText variant="small" color="faint" style={{ marginTop: 6, marginHorizontal: 4 }}>
          {footer}
        </AppText>
      ) : null}
    </View>
  );
}
