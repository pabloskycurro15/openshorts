import React, { useEffect, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { parseModelJson } from '../../ai/GeminiClient';
import type { AiMode } from '../../data/settings';
import { useApp } from '../../state/AppContext';
import { AppText, Banner, Button, Field, Group, ListRow, Screen, Segmented } from '../../ui/components/primitives';
import { spacing } from '../../ui/theme/theme';
import { toUserMessage } from '../../utils/errors';

export default function AiSettings() {
  const { container, settings, updateSettings } = useApp();
  const [mode, setMode] = useState<AiMode>(settings.ai.mode);
  const [apiKey, setApiKey] = useState('');
  const [hasKey, setHasKey] = useState(false);
  const [proxyUrl, setProxyUrl] = useState(settings.ai.proxyUrl);
  const [proxyToken, setProxyToken] = useState('');
  const [hasToken, setHasToken] = useState(false);
  const [model, setModel] = useState(settings.ai.model);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    container.secrets.get('gemini_api_key').then((k) => setHasKey(!!k));
    container.secrets.get('gemini_proxy_token').then((k) => setHasToken(!!k));
  }, [container]);

  const save = async () => {
    if (apiKey.trim()) {
      await container.secrets.set('gemini_api_key', apiKey.trim());
      setApiKey('');
      setHasKey(true);
    }
    if (proxyToken.trim()) {
      await container.secrets.set('gemini_proxy_token', proxyToken.trim());
      setProxyToken('');
      setHasToken(true);
    }
    await updateSettings((s) => ({ ...s, ai: { ...s.ai, mode, proxyUrl: proxyUrl.trim(), model: model.trim() || s.ai.model } }));
    setStatus({ ok: true, text: 'Configuración guardada.' });
  };

  const test = async () => {
    setTesting(true);
    setStatus(null);
    try {
      await save();
      const t = container.getAiTransport();
      if (!t) throw new Error('La IA está desactivada');
      const out = parseModelJson(await t.generateJson('Responde solo JSON.', 'Devuelve {"ok": true}')) as { ok?: boolean };
      setStatus(out?.ok ? { ok: true, text: 'Conexión correcta con Gemini.' } : { ok: false, text: 'Gemini respondió, pero en un formato inesperado.' });
    } catch (e) {
      setStatus({ ok: false, text: toUserMessage(e) });
    } finally {
      setTesting(false);
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Banner
        icon="shield-checkmark-outline"
        title="Privacidad"
        text="La IA recibe lo que escribes o dictas al asistente, la conversación reciente, tus memorias activas y la fecha y hora. Tus recordatorios solo se envían con tu permiso (título, fecha, hora, prioridad y duración; nunca las notas). La conversación se guarda en este dispositivo y se borra con «Nueva conversación». Sin IA, la app funciona igual de forma manual."
      />

      {Platform.OS === 'web' && (mode === 'direct' || mode === 'proxy') && (
        <Banner
          tone="warning"
          title="Versión web: la clave se guarda en este navegador"
          text="En la web no hay almacén cifrado como en el móvil. La clave o el token quedan en el almacenamiento local de este navegador. No la uses en un ordenador compartido; si puedes, usa el modo Proxy."
        />
      )}

      <Group title="Modo">
        <View style={{ paddingVertical: spacing.md }}>
          <Segmented<AiMode>
            value={mode}
            onChange={setMode}
            options={[
              { value: 'account', label: 'Cuenta' },
              { value: 'disabled', label: 'No' },
              { value: 'direct', label: 'Clave' },
              { value: 'proxy', label: 'Proxy' },
            ]}
          />
        </View>
      </Group>

      {mode === 'account' && (
        <Group title="Gemini con tu cuenta" footer="Recomendado. La clave de Gemini está guardada en el servidor (secretos de Supabase) y nunca llega a tu móvil. La app usa tu sesión para pedir respuestas. Hay un límite de uso por hora para proteger la cuota.">
          <View style={{ height: spacing.sm }} />
        </Group>
      )}

      {mode === 'direct' && (
        <Group title="Clave de Gemini" footer="Se guarda cifrada en el almacén seguro del sistema (Android Keystore / iOS Keychain). Nunca se incluye en el código ni en las copias de seguridad.">
          <View style={{ paddingTop: spacing.md }}>
            <Field label="API key" value={apiKey} onChangeText={setApiKey} placeholder={hasKey ? '•••••••• (guardada)' : 'Pega aquí tu clave'} secureTextEntry autoCapitalize="none" autoCorrect={false} />
          </View>
          <ListRow icon="open-outline" label="Obtener una clave en Google AI Studio" onPress={() => Linking.openURL('https://aistudio.google.com/apikey')} />
          {hasKey && (
            <ListRow
              icon="trash-outline"
              label="Borrar clave guardada"
              destructive
              last
              onPress={async () => {
                await container.secrets.remove('gemini_api_key');
                setHasKey(false);
              }}
            />
          )}
        </Group>
      )}

      {mode === 'proxy' && (
        <Group title="Servidor proxy" footer="Recomendado: la clave de Gemini vive en tu servidor (archivo .env) y nunca llega al móvil. Ver server/README en el proyecto.">
          <View style={{ paddingTop: spacing.md }}>
            <Field label="URL del proxy" value={proxyUrl} onChangeText={setProxyUrl} placeholder="https://mi-servidor.example.com" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
            <Field label="Token de acceso" value={proxyToken} onChangeText={setProxyToken} placeholder={hasToken ? '•••••••• (guardado)' : 'PROXY_ACCESS_TOKEN del servidor'} secureTextEntry autoCapitalize="none" autoCorrect={false} />
          </View>
        </Group>
      )}

      {mode !== 'disabled' && (
        <Group title="Modelo">
          <View style={{ paddingTop: spacing.md }}>
            <Field label="Modelo de Gemini" value={model} onChangeText={setModel} autoCapitalize="none" autoCorrect={false} hint="Por defecto gemini-3.5-flash-lite. Puedes usar cualquier modelo disponible en tu cuenta." />
          </View>
          <ListRow
            icon="eye-outline"
            label="Permitir «organizar mi día» sin volver a preguntar"
            toggle={settings.ai.privacyAccepted}
            onToggle={(v) => updateSettings((s) => ({ ...s, ai: { ...s.ai, privacyAccepted: v } }))}
          />
          <ListRow
            icon="calendar-outline"
            label="El asistente puede leer mi agenda"
            subtitle="Próximos 14 días y vencidos, sin notas. Así puede buscar huecos y aconsejarte."
            toggle={settings.ai.shareAgenda}
            onToggle={(v) => updateSettings((s) => ({ ...s, ai: { ...s.ai, shareAgenda: v } }))}
            last
          />
        </Group>
      )}

      {status && <Banner tone={status.ok ? 'info' : 'danger'} title={status.text} />}
      <Button title="Guardar" icon="checkmark" onPress={save} style={{ marginTop: spacing.lg }} />
      {mode !== 'disabled' && <Button title="Probar conexión" icon="flash-outline" variant="secondary" loading={testing} onPress={test} style={{ marginTop: spacing.sm }} />}
      <AppText variant="small" color="faint" style={{ marginTop: spacing.lg }}>
        Gestión de errores: sin conexión, límite de uso o respuestas inválidas se informan en el asistente; las consultas sencillas («¿qué tengo hoy?») funcionan aunque Gemini falle.
      </AppText>
    </Screen>
  );
}
