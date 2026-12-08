import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { deviceTimeZone } from '../../domain/dates';
import { exportBackup, importBackup } from '../../data/backupFiles';
import { ACCENT_PRESETS, type ThemeMode } from '../../data/settings';
import { useApp } from '../../state/AppContext';
import { AppText, Field, Group, ListRow, Screen, Segmented } from '../../ui/components/primitives';
import { isValidHex, spacing } from '../../ui/theme/theme';
import { toUserMessage } from '../../utils/errors';

export default function SettingsScreen() {
  const { container, settings, updateSettings, palette: p, health, account } = useApp();
  const [hex, setHex] = useState(settings.accentColor);
  const jarvisStatus = container.jarvis.getStatus();

  const notifLabel = health?.notifications === 'granted' ? 'Activadas' : health?.notifications === 'denied' ? 'Desactivadas' : 'Sin configurar';
  const aiLabel = settings.ai.mode === 'account' ? 'Con tu cuenta' : settings.ai.mode === 'direct' ? 'Clave propia' : settings.ai.mode === 'proxy' ? 'Servidor proxy' : 'Desactivada';

  return (
    <Screen>
      <AppText variant="title" accessibilityRole="header">
        Ajustes
      </AppText>

      <Group title="Cuenta">
        <ListRow icon="person-circle-outline" iconColor="#34E89E" label={account?.name ?? 'Cuenta'} value={settings.sync.enabled ? 'Copia activada' : 'Solo este móvil'} onPress={() => router.push('/settings/account')} last />
      </Group>

      <Group title="Apariencia">
        <View style={{ paddingVertical: spacing.md, gap: spacing.md }}>
          <AppText>Tema</AppText>
          <Segmented<ThemeMode>
            value={settings.themeMode}
            onChange={(themeMode) => updateSettings({ themeMode })}
            options={[
              { value: 'system', label: 'Sistema' },
              { value: 'light', label: 'Claro' },
              { value: 'dark', label: 'Oscuro' },
            ]}
          />
          <AppText>Color principal</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
            {ACCENT_PRESETS.map((c) => {
              const sel = settings.accentColor.toLowerCase() === c.toLowerCase();
              return (
                <Pressable
                  key={c}
                  onPress={() => {
                    setHex(c);
                    updateSettings({ accentColor: c });
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: sel }}
                  accessibilityLabel={`Color ${c}`}
                  style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c, borderWidth: sel ? 3 : 0, borderColor: p.text, alignItems: 'center', justifyContent: 'center' }}
                />
              );
            })}
          </View>
          <Field
            label="Color personalizado (hex)"
            value={hex}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={7}
            onChangeText={(t) => {
              setHex(t);
              if (isValidHex(t)) updateSettings({ accentColor: t });
            }}
            error={hex && !isValidHex(hex) ? 'Formato: #RRGGBB' : undefined}
          />
        </View>
      </Group>

      <Group title="Recordatorios y avisos">
        <ListRow icon="notifications-outline" label="Notificaciones" value={notifLabel} onPress={() => router.push('/settings/notifications')} />
        <ListRow icon="pricetags-outline" iconColor="#EC4899" label="Categorías personalizadas" value={String(settings.customCategories.length)} onPress={() => router.push('/settings/categories')} />
        <ListRow icon="globe-outline" iconColor="#0EA5E9" label="Zona horaria" value={deviceTimeZone()} subtitle="Se usa la del dispositivo" last />
      </Group>

      <Group title="Inteligencia artificial y voz">
        <ListRow icon="sparkles-outline" iconColor="#8B5CF6" label="Gemini" value={aiLabel} onPress={() => router.push('/settings/ai')} />
        <ListRow icon="mic-outline" iconColor="#10B981" label="Asistente de voz" value={settings.voiceEnabled ? 'Activado' : 'Desactivado'} onPress={() => router.push('/settings/voice')} last />
      </Group>

      <Group title="Integraciones">
        <ListRow
          icon="hardware-chip-outline"
          iconColor="#F59E0B"
          label="JARVIS"
          value={!settings.jarvis.enabled ? 'Desactivado' : jarvisStatus.state === 'connected' ? 'Conectado' : 'Sin conectar'}
          onPress={() => router.push('/settings/jarvis')}
          last
        />

      </Group>

      <Group title="Datos" footer="Todo se guarda en este dispositivo y, si lo tienes activado, en tu cuenta. La copia de seguridad no incluye claves ni tokens.">
        <ListRow
          icon="download-outline"
          label="Exportar copia de seguridad"
          onPress={() => exportBackup(container).catch((e) => Alert.alert('No se pudo exportar', toUserMessage(e)))}
        />
        <ListRow
          icon="cloud-upload-outline"
          label="Importar copia de seguridad"
          last
          onPress={() =>
            Alert.alert('Importar copia', 'Se reemplazarán todos los recordatorios actuales por los de la copia. ¿Continuar?', [
              { text: 'Cancelar', style: 'cancel' },
              {
                text: 'Importar',
                style: 'destructive',
                onPress: () =>
                  importBackup(container)
                    .then((n) => n !== null && Alert.alert('Importación completada', `Se han restaurado ${n} recordatorios y reprogramado sus avisos.`))
                    .catch((e) => Alert.alert('No se pudo importar', toUserMessage(e))),
              },
            ])
          }
        />
      </Group>

      <Group>
        <ListRow icon="information-circle-outline" iconColor={p.textMuted} label="Acerca de y privacidad" onPress={() => router.push('/settings/about')} last />
      </Group>
    </Screen>
  );
}
