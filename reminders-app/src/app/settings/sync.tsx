/**
 * Ajustes → Sincronización con la base de datos de Netlify.
 * Desactivada por defecto: mientras no la actives no se envía nada.
 */
import * as Crypto from 'expo-crypto';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import type { SyncState } from '../../services/SyncService';
import { useApp } from '../../state/AppContext';
import { AppText, Banner, Button, Field, Group, ListRow, Screen } from '../../ui/components/primitives';
import { families, spacing } from '../../ui/theme/theme';
import { toUserMessage } from '../../utils/errors';

function newCode(): string {
  const bytes = Crypto.getRandomBytes(24);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' }) : 'Nunca');

export default function SyncSettings() {
  const { container, settings, updateSettings } = useApp();
  const [url, setUrl] = useState(settings.sync.serverUrl);
  const [code, setCode] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [pasted, setPasted] = useState('');
  const [state, setState] = useState<SyncState | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const refresh = useCallback(async () => {
    setCode(await container.secrets.get('sync_code'));
    setState(await container.sync.getState());
  }, [container]);
  useEffect(() => {
    let alive = true;
    Promise.all([container.secrets.get('sync_code'), container.sync.getState()]).then(([c, st]) => {
      if (!alive) return;
      setCode(c);
      setState(st);
    });
    return () => {
      alive = false;
    };
  }, [container]);

  const effectiveUrl = url.trim() || container.syncServerUrl();
  const urlOk = /^https:\/\/[^\s/]+/i.test(effectiveUrl) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(effectiveUrl);

  const saveUrl = () => updateSettings((s) => ({ ...s, sync: { ...s.sync, serverUrl: url.trim().replace(/\/+$/, '') } }));

  const syncNow = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await saveUrl();
      const r = await container.sync.syncNow();
      setMsg({ ok: true, text: `Sincronizado: ${r.pushed} enviados, ${r.applied} cambios recibidos.` });
    } catch (e) {
      setMsg({ ok: false, text: toUserMessage(e) });
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const enable = async (on: boolean) => {
    if (on && !code) {
      const c = newCode();
      await container.secrets.set('sync_code', c);
      await container.sync.resetState();
      setCode(c);
    }
    await saveUrl();
    await updateSettings((s) => ({ ...s, sync: { ...s.sync, enabled: on } }));
  };

  const useOtherCode = async () => {
    const c = pasted.trim().toLowerCase();
    if (!/^[0-9a-f]{48}$/.test(c)) {
      setMsg({ ok: false, text: 'El código debe tener 48 caracteres (0-9, a-f). Cópialo de Ajustes → Sincronización en tu otro dispositivo.' });
      return;
    }
    await container.secrets.set('sync_code', c);
    await container.sync.resetState();
    setPasted('');
    setCode(c);
    setMsg({ ok: true, text: 'Código guardado. Pulsa «Sincronizar ahora».' });
  };

  const wipe = () => {
    const go = async () => {
      setBusy(true);
      try {
        await container.sync.wipeRemote();
        setMsg({ ok: true, text: 'Datos borrados del servidor. Tus recordatorios siguen en este dispositivo.' });
      } catch (e) {
        setMsg({ ok: false, text: toUserMessage(e) });
      } finally {
        setBusy(false);
        refresh();
      }
    };
    if (Platform.OS === 'web') {
      if (window.confirm('¿Borrar del servidor todos los datos sincronizados con este código?')) go();
    } else {
      Alert.alert('Borrar datos de la nube', 'Se borrará del servidor todo lo sincronizado con este código. Tus recordatorios locales no se tocan.', [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Borrar', style: 'destructive', onPress: go },
      ]);
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Banner
        icon="cloud-outline"
        title="Opcional y desactivada por defecto"
        text="Al activarla, tus recordatorios (título, notas, fechas) se guardan en la base de datos de Netlify de TU sitio para compartirlos entre tus dispositivos. Sin activarla no sale nada del dispositivo. Requiere que el sitio tenga Netlify Database (planes con créditos) y que la API no esté protegida con contraseña."
      />

      <Group title="Estado">
        <ListRow icon="power-outline" label="Sincronizar con Netlify" toggle={settings.sync.enabled} onToggle={(v) => enable(v)} />
        <ListRow
          icon="repeat-outline"
          label="Automática"
          subtitle="Tras cada cambio y al abrir la app"
          toggle={settings.sync.auto}
          onToggle={(v) => updateSettings((s) => ({ ...s, sync: { ...s.sync, auto: v } }))}
        />
        <ListRow icon="time-outline" label="Última sincronización" value={fmt(state?.lastSyncAt ?? null)} last />
      </Group>

      <View style={{ marginTop: spacing.lg }}>
        <Field
          label="URL del sitio de Netlify"
          value={url}
          onChangeText={setUrl}
          onBlur={saveUrl}
          placeholder={container.syncServerUrl() || 'https://tu-sitio.netlify.app'}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          error={effectiveUrl && !urlOk ? 'Usa una dirección https://' : undefined}
          hint={Platform.OS === 'web' ? 'Vacío = este mismo sitio.' : 'La dirección donde desplegaste la app web con sus funciones.'}
        />
      </View>

      {code && (
        <Group title="Código de sincronización" footer="Es la llave de tus datos: quien lo tenga puede leerlos y cambiarlos. Introdúcelo solo en tus dispositivos. El servidor guarda únicamente una huella (SHA-256), nunca el código.">
          <View style={{ padding: spacing.md, gap: spacing.sm }}>
            <AppText selectable style={{ fontFamily: families.mono, letterSpacing: 1 }}>
              {showCode ? code.match(/.{1,8}/g)?.join(' ') : '•••• •••• •••• •••• •••• ••••'}
            </AppText>
            <Button title={showCode ? 'Ocultar' : 'Mostrar para copiar'} compact variant="ghost" icon={showCode ? 'eye-off-outline' : 'eye-outline'} onPress={() => setShowCode((v) => !v)} />
          </View>
        </Group>
      )}

      <View style={{ marginTop: spacing.md }}>
        <Field label="Vincular con otro dispositivo" value={pasted} onChangeText={setPasted} placeholder="Pega aquí el código del otro dispositivo" autoCapitalize="none" autoCorrect={false} />
        <Button title="Usar este código" variant="secondary" icon="link-outline" onPress={useOtherCode} disabled={!pasted.trim()} />
      </View>

      {msg && <Banner tone={msg.ok ? 'info' : 'danger'} title={msg.text} />}
      <Button title="Sincronizar ahora" icon="sync-outline" loading={busy} onPress={syncNow} disabled={!settings.sync.enabled || !urlOk} style={{ marginTop: spacing.md }} />
      {code && <Button title="Borrar mis datos del servidor" variant="ghost" icon="trash-outline" onPress={wipe} disabled={busy || !urlOk} style={{ marginTop: spacing.sm }} />}
    </Screen>
  );
}
