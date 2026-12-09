/** Ajustes → Cuenta: tu nombre, la copia en la nube y cerrar sesión. */
import React, { useEffect, useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import type { SyncState } from '../../services/SyncService';
import { useApp } from '../../state/AppContext';
import { AppText, Banner, Button, Group, ListRow, Screen } from '../../ui/components/primitives';
import { families, spacing } from '../../ui/theme/theme';
import { toUserMessage } from '../../utils/errors';

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' }) : 'Nunca');

function confirm(title: string, text: string, action: string, go: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${text}`)) go();
    return;
  }
  Alert.alert(title, text, [
    { text: 'Cancelar', style: 'cancel' },
    { text: action, style: 'destructive', onPress: go },
  ]);
}

export default function AccountSettings() {
  const { container, settings, updateSettings, account, signOut, revision } = useApp();
  const [state, setState] = useState<SyncState | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    container.sync.getState().then((st) => alive && setState(st));
    return () => {
      alive = false;
    };
  }, [container, revision, busy]);

  const syncNow = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await container.sync.syncNow();
      setMsg({ ok: true, text: `Sincronizado: ${r.pushed} enviados, ${r.applied} cambios recibidos.` });
    } catch (e) {
      setMsg({ ok: false, text: toUserMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  const run = (fn: () => Promise<void>) => async () => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setMsg({ ok: false, text: toUserMessage(e) });
      setBusy(false);
    }
  };

  return (
    <Screen edges={['bottom']}>
      <View style={{ alignItems: 'center', paddingVertical: spacing.lg, gap: 4 }}>
        <AppText variant="tiny" color="primary">
          Tripulante
        </AppText>
        <AppText variant="title" style={{ fontFamily: families.bold }}>
          {account?.name}
        </AppText>
        <AppText variant="small" color="faint">
          {account?.email ? `${account.email} · ` : ''}Cuenta guardada en Supabase
        </AppText>
      </View>

      <Group title="Copia en tu cuenta" footer="Tus recordatorios se guardan en tu cuenta para que no se pierdan y puedas entrar desde otro móvil con tu correo y tu contraseña. Si la desactivas, solo quedan en este dispositivo.">
        <ListRow icon="cloud-outline" label="Guardar en mi cuenta" toggle={settings.sync.enabled} onToggle={(v) => updateSettings((s) => ({ ...s, sync: { ...s.sync, enabled: v } }))} />
        <ListRow icon="repeat-outline" label="Automática" subtitle="Tras cada cambio y al abrir la app" toggle={settings.sync.auto} onToggle={(v) => updateSettings((s) => ({ ...s, sync: { ...s.sync, auto: v } }))} />
        <ListRow icon="time-outline" label="Última sincronización" value={fmt(state?.lastSyncAt ?? null)} last />
      </Group>

      {msg && <Banner tone={msg.ok ? 'info' : 'danger'} title={msg.text} />}
      <Button title="Sincronizar ahora" icon="sync-outline" loading={busy} onPress={syncNow} disabled={!settings.sync.enabled} style={{ marginTop: spacing.md }} />
      <Button
        title="Cerrar sesión"
        variant="secondary"
        icon="log-out-outline"
        onPress={() => confirm('Cerrar sesión', 'Tus recordatorios se quedan en este dispositivo. Para volver a entrar necesitas tu correo y tu contraseña.', 'Cerrar sesión', run(signOut))}
        style={{ marginTop: spacing.sm }}
      />
      <Button
        title="Borrar mi cuenta"
        variant="ghost"
        icon="trash-outline"
        onPress={() =>
          confirm('Borrar cuenta', 'Se borrará tu cuenta y todo lo guardado en el servidor. Los recordatorios de este dispositivo no se tocan. No se puede deshacer.', 'Borrar', run(async () => {
            await container.account.deleteAccount();
            await container.sync.resetState();
            await signOut({ alreadyLoggedOut: true });
          }))
        }
        style={{ marginTop: spacing.sm }}
      />
    </Screen>
  );
}
