import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { validateJarvisUrl, type JarvisStatus } from '../../integrations/jarvis/JarvisConnector';
import { JARVIS_API_VERSION } from '../../integrations/jarvis/protocol';
import { useApp } from '../../state/AppContext';
import { AppText, Banner, Button, Field, Group, ListRow, Screen } from '../../ui/components/primitives';
import { spacing } from '../../ui/theme/theme';
import { toUserMessage } from '../../utils/errors';

const STATE_LABEL: Record<JarvisStatus['state'], string> = {
  disabled: 'Desactivado',
  not_configured: 'Falta configuración',
  idle: 'En espera',
  connected: 'Conectado',
  error: 'Error de conexión',
};

export default function JarvisSettings() {
  const { container, settings, updateSettings } = useApp();
  const [url, setUrl] = useState(settings.jarvis.baseUrl);
  const [token, setToken] = useState('');
  const [hasToken, setHasToken] = useState(false);
  const [status, setStatus] = useState<JarvisStatus>(container.jarvis.getStatus());
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    container.secrets.get('jarvis_token').then((t) => setHasToken(!!t));
    return container.jarvis.onStatus(setStatus);
  }, [container]);

  const urlCheck = url ? validateJarvisUrl(url) : null;

  const save = async () => {
    if (token.trim()) {
      await container.secrets.set('jarvis_token', token.trim());
      setToken('');
      setHasToken(true);
    }
    await updateSettings((s) => ({ ...s, jarvis: { ...s.jarvis, baseUrl: urlCheck?.ok ? urlCheck.url : url.trim() } }));
  };

  const test = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await save();
      const h = await container.jarvis.testConnection();
      setMsg({ ok: true, text: `Conectado con ${h.name ?? 'JARVIS'} (API ${h.apiVersion}).` });
    } catch (e) {
      setMsg({ ok: false, text: toUserMessage(e) + (status.lastError ? ` (${status.lastError})` : '') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Banner
        icon="construct-outline"
        title="Preparado para el futuro"
        text="La integración está lista en la app, pero JARVIS aún no tiene servidor. Hasta que lo configures, no se realiza ninguna conexión y la app funciona con normalidad. Especificación: docs/JARVIS_API.md."
      />

      <Group title="Estado">
        <ListRow icon="pulse-outline" label="Estado" value={STATE_LABEL[status.state]} subtitle={status.lastError ?? undefined} />
        <ListRow icon="git-branch-outline" label="Versión de la API" value={`v${JARVIS_API_VERSION}`} />
        <ListRow icon="file-tray-outline" label="Eventos en cola" value={String(status.queued)} last />
      </Group>

      <Group title="Conexión">
        <ListRow icon="power-outline" label="Activar integración" toggle={settings.jarvis.enabled} onToggle={(v) => updateSettings((s) => ({ ...s, jarvis: { ...s.jarvis, enabled: v } }))} />
        <ListRow
          icon="create-outline"
          label="Permitir que JARVIS modifique recordatorios"
          subtitle="Desactivado: JARVIS solo puede leer. Activado: puede crear, editar, completar y eliminar."
          toggle={settings.jarvis.allowWrite}
          onToggle={(v) => updateSettings((s) => ({ ...s, jarvis: { ...s.jarvis, allowWrite: v } }))}
          last
        />
      </Group>

      <View style={{ marginTop: spacing.lg }}>
        <Field label="URL del servidor JARVIS" value={url} onChangeText={setUrl} placeholder="https://jarvis.midominio.com" autoCapitalize="none" autoCorrect={false} keyboardType="url" error={urlCheck && !urlCheck.ok ? urlCheck.reason : undefined} />
        <Field label="Token de acceso" value={token} onChangeText={setToken} placeholder={hasToken ? '•••••••• (guardado)' : 'Token generado por JARVIS'} secureTextEntry autoCapitalize="none" autoCorrect={false} hint="Se guarda cifrado en el dispositivo y se envía como «Authorization: Bearer»." />
      </View>

      {msg && <Banner tone={msg.ok ? 'info' : 'danger'} title={msg.text} />}
      <Button title="Guardar" icon="checkmark" onPress={save} style={{ marginTop: spacing.md }} />
      <Button title="Probar conexión" icon="flash-outline" variant="secondary" loading={busy} onPress={test} disabled={!settings.jarvis.enabled} style={{ marginTop: spacing.sm }} />
      {hasToken && (
        <Button
          title="Borrar token"
          variant="ghost"
          icon="trash-outline"
          onPress={async () => {
            await container.secrets.remove('jarvis_token');
            setHasToken(false);
          }}
          style={{ marginTop: spacing.sm }}
        />
      )}
      <AppText variant="small" color="faint" style={{ marginTop: spacing.lg }}>
        Operaciones disponibles para JARVIS: getReminders, getTodayTasks, getNextReminder, createReminder, updateReminder, completeReminder, deleteReminder.
      </AppText>
    </Screen>
  );
}
