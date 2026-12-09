/**
 * Diálogos propios (confirmaciones y avisos) que funcionan igual en web y
 * móvil. En la web `Alert.alert` de React Native no hace nada, así que toda la
 * app usa `showDialog` / `confirmDialog` / `notify`.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, View } from 'react-native';
import { usePalette } from '../../state/AppContext';
import { alpha, radius, spacing } from '../theme/theme';
import { AppText, Button } from './primitives';

export interface DialogButton {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
}
interface DialogState {
  title: string;
  message?: string;
  buttons: DialogButton[];
  tone?: 'info' | 'danger' | 'success';
}

let push: ((d: DialogState) => void) | null = null;
const pending: DialogState[] = [];

export function showDialog(title: string, message?: string, buttons: DialogButton[] = [{ text: 'Vale' }], tone?: DialogState['tone']) {
  const d = { title, message, buttons, tone };
  if (push) push(d);
  else pending.push(d);
}

/** Devuelve true si el usuario confirma. */
export function confirmDialog(title: string, message: string, confirmText = 'Continuar', destructive = false): Promise<boolean> {
  return new Promise((resolve) => {
    showDialog(title, message, [
      { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
      { text: confirmText, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ], destructive ? 'danger' : 'info');
  });
}

export function notify(title: string, message?: string, tone: DialogState['tone'] = 'info') {
  showDialog(title, message, [{ text: 'Vale' }], tone);
}

export function DialogHost() {
  const p = usePalette();
  const [queue, setQueue] = useState<DialogState[]>([]);
  useEffect(() => {
    push = (d) => setQueue((q) => [...q, d]);
    // Lo que se pidió antes de montar el host se muestra en el siguiente ciclo.
    if (pending.length) queueMicrotask(() => setQueue((q) => [...q, ...pending.splice(0)]));
    return () => {
      push = null;
    };
  }, []);
  const current = queue[0];
  const close = (b?: DialogButton) => {
    setQueue((q) => q.slice(1));
    b?.onPress?.();
  };
  if (!current) return null;
  const cancel = current.buttons.find((b) => b.style === 'cancel');
  const icon = current.tone === 'danger' ? 'warning-outline' : current.tone === 'success' ? 'checkmark-circle-outline' : 'information-circle-outline';
  const color = current.tone === 'danger' ? p.danger : current.tone === 'success' ? p.success : p.primary;
  return (
    <Modal transparent visible animationType="fade" onRequestClose={() => close(cancel)} statusBarTranslucent>
      <Pressable onPress={() => close(cancel)} style={{ flex: 1, backgroundColor: 'rgba(3,6,12,0.62)', alignItems: 'center', justifyContent: 'center', padding: spacing.xl }} accessibilityLabel="Cerrar">
        <Pressable
          onPress={(e) => e.stopPropagation()}
          accessibilityRole="alert"
          style={{ width: '100%', maxWidth: 420, backgroundColor: p.surface, borderRadius: radius.lg, padding: spacing.xl, borderWidth: 1, borderColor: alpha(color, 0.4), gap: spacing.md, ...(Platform.OS === 'web' ? ({ boxShadow: '0 20px 60px rgba(0,0,0,0.45)' } as object) : {}) }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Ionicons name={icon} size={22} color={color} />
            <AppText variant="h3" style={{ flex: 1 }}>
              {current.title}
            </AppText>
          </View>
          {current.message ? <AppText color="muted">{current.message}</AppText> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: spacing.sm, marginTop: spacing.sm }}>
            {current.buttons.map((b) => (
              <Button key={b.text} title={b.text} compact variant={b.style === 'destructive' ? 'danger' : b.style === 'cancel' ? 'ghost' : 'primary'} onPress={() => close(b)} />
            ))}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
