import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { View } from 'react-native';
import { isValidLocalDate, isValidLocalTime } from '../../domain/dates';
import { usePalette } from '../../state/AppContext';
import { families, radius, spacing } from '../theme/theme';
import { AppText } from './primitives';

/**
 * Versión web (PWA): el selector nativo de React Native no existe en el
 * navegador, así que encima de la tarjeta va un <input type="date|time">
 * transparente. Al tocarlo, el móvil abre su propio selector de fecha u hora
 * (rueda en iPhone, calendario/reloj en Android y escritorio).
 */
export function DateTimeField({
  mode,
  value,
  onChange,
  label,
  display,
  minimumDate,
}: {
  mode: 'date' | 'time';
  value: string;
  onChange: (v: string) => void;
  label: string;
  display: string;
  minimumDate?: string;
}) {
  const p = usePalette();
  const [focused, setFocused] = useState(false);

  const handle = (e: { currentTarget: HTMLInputElement }) => {
    const v = e.currentTarget.value;
    if (mode === 'date' ? isValidLocalDate(v) && (!minimumDate || v >= minimumDate) : isValidLocalTime(v)) onChange(v);
  };

  return (
    <View style={{ flex: 1 }}>
      <View
        style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: focused ? p.primary : p.border, backgroundColor: p.surface }}
      >
        <Ionicons name={mode === 'date' ? 'calendar-outline' : 'time-outline'} size={18} color={p.primary} />
        <View style={{ flex: 1 }}>
          <AppText variant="tiny" color="faint">
            {label.toUpperCase()}
          </AppText>
          <AppText style={{ fontFamily: families.semibold }} numberOfLines={1}>
            {display}
          </AppText>
        </View>
        <Ionicons name="chevron-down" size={14} color={p.textFaint} />
        <input
          type={mode}
          value={value}
          min={mode === 'date' ? minimumDate : undefined}
          step={mode === 'time' ? 60 : undefined}
          aria-label={`${label}: ${display}. Pulsa para cambiar`}
          onChange={handle}
          onInput={handle}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onClick={(e) => {
            // Escritorio: abre el selector al hacer clic en cualquier parte.
            const el = e.currentTarget as HTMLInputElement & { showPicker?: () => void };
            try {
              el.showPicker?.();
            } catch {
              /* algunos navegadores no lo permiten; el input sigue funcionando */
            }
          }}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            opacity: 0.011,
            border: 'none',
            margin: 0,
            padding: 0,
            fontSize: 16, // evita el zoom de iPhone al tocar
            cursor: 'pointer',
            colorScheme: p.dark ? 'dark' : 'light',
            WebkitAppearance: 'none',
          }}
        />
      </View>
    </View>
  );
}
