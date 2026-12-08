import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import React, { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { localDateOf, localTimeOf, parseDate, parseTime } from '../../domain/dates';
import { usePalette } from '../../state/AppContext';
import { families, radius, spacing } from '../theme/theme';
import { AppText } from './primitives';

/**
 * Selector nativo de fecha u hora: diálogo del sistema en Android y selector
 * en línea en iOS. Trabaja con fechas/horas locales `YYYY-MM-DD` / `HH:mm`.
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
  const [iosOpen, setIosOpen] = useState(false);

  const asDate = (): Date => {
    if (mode === 'date') {
      const { y, m, d } = parseDate(value);
      return new Date(y, m - 1, d, 12, 0);
    }
    const { h, min } = parseTime(value);
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, min);
  };
  const emit = (d: Date) => onChange(mode === 'date' ? localDateOf(d) : localTimeOf(d));
  const min = minimumDate ? (() => {
    const { y, m, d } = parseDate(minimumDate);
    return new Date(y, m - 1, d);
  })() : undefined;

  const open = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ value: asDate(), mode, is24Hour: true, minimumDate: min, onValueChange: (_e, d) => emit(d) });
    } else {
      setIosOpen((v) => !v);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${display}. Pulsa para cambiar`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: iosOpen ? p.primary : p.border, backgroundColor: p.surface }}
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
      </Pressable>
      {Platform.OS === 'ios' && iosOpen && (
        <DateTimePicker
          value={asDate()}
          mode={mode}
          display={mode === 'date' ? 'inline' : 'spinner'}
          locale="es-ES"
          minimumDate={min}
          minuteInterval={1}
          themeVariant={p.dark ? 'dark' : 'light'}
          accentColor={p.primary}
          onValueChange={(_e, d) => emit(d)}
        />
      )}
    </View>
  );
}
