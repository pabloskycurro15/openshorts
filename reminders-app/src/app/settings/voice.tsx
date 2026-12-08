import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useApp } from '../../state/AppContext';
import { AppText, Banner, Button, Chip, Group, ListRow, Screen, Segmented } from '../../ui/components/primitives';
import { spacing } from '../../ui/theme/theme';
import { speechToText, textToSpeech } from '../../voice/speech';

const LANGS = [
  { value: 'es-ES', label: 'Español (España)' },
  { value: 'es-MX', label: 'Español (México)' },
  { value: 'es-US', label: 'Español (EE. UU.)' },
  { value: 'es-AR', label: 'Español (Argentina)' },
];

export default function VoiceSettings() {
  const { settings, updateSettings } = useApp();
  const [voices, setVoices] = useState<{ identifier: string; name: string; language: string }[]>([]);
  const [available] = useState<boolean>(() => {
    try {
      return speechToText.isAvailable();
    } catch {
      return false;
    }
  });

  useEffect(() => {
    textToSpeech.listSpanishVoices().then(setVoices).catch(() => setVoices([]));
  }, []);

  return (
    <Screen edges={['bottom']}>
      {available === false && (
        <Banner tone="warning" title="Reconocimiento de voz no disponible" text="Instala o activa el servicio de voz de Google (Android) o activa Siri y Dictado (iOS). Mientras tanto, puedes escribir al asistente." />
      )}
      <Group title="Asistente" footer="El micrófono solo se activa mientras pulsas el botón de voz. No hay escucha permanente ni palabra de activación (ver docs/VOZ.md).">
        <ListRow icon="mic-outline" label="Asistente de voz" toggle={settings.voiceEnabled} onToggle={(v) => updateSettings({ voiceEnabled: v })} />
        <ListRow icon="volume-high-outline" label="Leer las respuestas en voz alta" toggle={settings.speakResponses} onToggle={(v) => updateSettings({ speakResponses: v })} last />
      </Group>

      <Group title="Idioma">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingVertical: spacing.md }}>
          {LANGS.map((l) => (
            <Chip key={l.value} label={l.label} selected={settings.voiceLanguage === l.value} onPress={() => updateSettings({ voiceLanguage: l.value, voiceId: null })} />
          ))}
        </View>
      </Group>

      <Group title="Velocidad de la voz">
        <View style={{ paddingVertical: spacing.md }}>
          <Segmented
            value={String(settings.voiceRate)}
            onChange={(v) => updateSettings({ voiceRate: Number(v) })}
            options={[
              { value: '0.85', label: 'Lenta' },
              { value: '1', label: 'Normal' },
              { value: '1.15', label: 'Rápida' },
            ]}
          />
        </View>
      </Group>

      <Group title="Voz" footer={voices.length === 0 ? 'No se encontraron voces en español instaladas; se usará la predeterminada del sistema.' : undefined}>
        <ListRow icon="person-outline" label="Predeterminada del sistema" toggle={settings.voiceId === null} onToggle={() => updateSettings({ voiceId: null })} last={voices.length === 0} />
        {voices
          .filter((v) => v.language.toLowerCase().replace('_', '-').startsWith(settings.voiceLanguage.slice(0, 2)))
          .slice(0, 12)
          .map((v, i, arr) => (
            <ListRow key={v.identifier} label={v.name} subtitle={v.language} toggle={settings.voiceId === v.identifier} onToggle={() => updateSettings({ voiceId: v.identifier })} last={i === arr.length - 1} />
          ))}
      </Group>

      <Button
        title="Probar voz"
        icon="play-outline"
        variant="secondary"
        style={{ marginTop: spacing.lg }}
        onPress={() => textToSpeech.speak('Hola, soy tu asistente. Mañana a las seis tienes que estudiar inglés.', { language: settings.voiceLanguage, rate: settings.voiceRate, voice: settings.voiceId })}
      />
      <AppText variant="small" color="faint" style={{ marginTop: spacing.lg }}>
        El reconocimiento usa el motor de voz del sistema; según el dispositivo puede necesitar conexión a internet.
      </AppText>
    </Screen>
  );
}
