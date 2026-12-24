import React, { useCallback, useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { getScheduledCount, PLATFORM_LIMIT, scheduleTestAlarm, scheduleTestNotification } from '../../services/notifications/expoGateway';
import type { SyncReport } from '../../services/notifications/NotificationSync';
import { enablePush, pushActive } from '../../services/pwa';
import {
  openAppSettings,
  openBatteryOptimizationSettings,
  requestExactAlarms,
  requestNotificationPermission,
} from '../../services/notifications/permissions';
import { useApp } from '../../state/AppContext';
import { AppText, Banner, Button, Group, ListRow, Screen } from '../../ui/components/primitives';
import { spacing } from '../../ui/theme/theme';
import { toUserMessage } from '../../utils/errors';

export default function NotificationSettings() {
  const { container, settings, updateSettings, health, refreshHealth } = useApp();
  const [report, setReport] = useState<SyncReport | null>(null);
  const [scheduledCount, setScheduledCount] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(
    () =>
      Promise.all([container.service.syncNotifications(), getScheduledCount(), refreshHealth()]).then(([r, count]) => {
        setReport(r);
        setScheduledCount(count);
      }),
    [container, refreshHealth],
  );
  const refresh = () => {
    load();
  };

  useEffect(() => {
    load();
  }, [load]);

  const test = async () => {
    try {
      await scheduleTestNotification({ sound: settings.notificationSound, vibration: settings.notificationVibration });
      setMsg(
        Platform.OS === 'web'
          ? 'Notificación de prueba en 15 segundos. Deja esta pestaña abierta.'
          : 'Notificación de prueba programada en 15 segundos. Cierra la app (deslízala fuera de recientes) para comprobar que llega igualmente.',
      );
    } catch (e) {
      setMsg(toUserMessage(e));
    }
  };

  const testAlarm = async () => {
    try {
      const at = await scheduleTestAlarm({ sound: settings.notificationSound, vibration: settings.notificationVibration });
      const hour = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setMsg(
        Platform.OS === 'web' && !pushActive()
          ? `La alarma sonará a las ${hour} solo si dejas la app abierta: los avisos con la app cerrada no están activos en este dispositivo.`
          : `La alarma sonará a las ${hour}. Espera 5 segundos y bloquea el móvil o cierra la app para comprobarlo.`,
      );
    } catch (e) {
      setMsg(toUserMessage(e));
    }
  };

  const perm = health?.notifications;
  const syncErr = container.service.getSyncStatus().error;

  return (
    <Screen edges={['bottom']}>
      {Platform.OS === 'web' && (
        <Banner
          icon="phone-portrait-outline"
          title="Web instalada (PWA)"
          text={pushActive() ? 'Avisos push activos: llegan aunque cierres la app (con hasta ~1 minuto de margen).' : 'Activa el permiso para recibir avisos con la app cerrada. En iPhone, primero añade la web a la pantalla de inicio (Compartir → Añadir a pantalla de inicio).'}
        />
      )}
      {perm === 'denied' && <Banner tone="danger" title="Permiso denegado" text="Android/iOS no mostrará ningún aviso. Actívalo en los ajustes del sistema." action="Abrir ajustes del sistema" onAction={openAppSettings} />}
      {syncErr && <Banner tone="warning" title="Error al programar avisos" text={toUserMessage(syncErr)} />}

      <Group title="Permisos">
        <ListRow
          icon="notifications-outline"
          label="Permiso de notificaciones"
          value={perm === 'granted' ? 'Concedido' : perm === 'denied' ? 'Denegado' : 'Pendiente'}
          onPress={async () => {
            if (perm === 'granted') return;
            if (perm === 'denied' && !health?.canAskAgain) return openAppSettings();
            if (await requestNotificationPermission()) await enablePush();
            refresh();
          }}
          last={Platform.OS !== 'android'}
        />
        {Platform.OS === 'android' && (
          <>
            <ListRow
              icon="alarm-outline"
              label="Alarmas y recordatorios exactos"
              subtitle="Android 12+: sin este permiso los avisos pueden retrasarse varios minutos"
              value={health?.exactAlarms === 'granted' ? 'Concedido' : health?.exactAlarms === 'denied' ? 'No concedido' : '—'}
              onPress={async () => {
                await requestExactAlarms().catch(() => openAppSettings());
                refresh();
              }}
            />
            <ListRow
              icon="battery-half-outline"
              label="Optimización de batería"
              subtitle="Algunos fabricantes (Xiaomi, Huawei, Samsung…) cierran apps en segundo plano. Marca esta app como «Sin restricciones»."
              onPress={openBatteryOptimizationSettings}
              last
            />
          </>
        )}
      </Group>

      <Group title="Sonido y vibración" footer={Platform.OS === 'android' ? 'En Android cada combinación usa su propio canal; también puedes ajustarlos en Ajustes del sistema → Notificaciones.' : 'En iOS la vibración la controla el sistema según el modo de sonido.'}>
        <ListRow icon="volume-high-outline" label="Sonido" toggle={settings.notificationSound} onToggle={(v) => updateSettings({ notificationSound: v })} />
        <ListRow icon="phone-portrait-outline" label="Vibración" toggle={settings.notificationVibration} onToggle={(v) => updateSettings({ notificationVibration: v })} last={Platform.OS !== 'android'} />
        {Platform.OS === 'android' && (
          <ListRow
            icon="alarm"
            label="Modo alarma (máxima puntualidad)"
            subtitle="Usa la API de alarmas del sistema: no se retrasa por ahorro de batería, pero muestra un icono de alarma. Los recordatorios urgentes siempre lo usan."
            toggle={settings.alarmClockDelivery}
            onToggle={(v) => updateSettings({ alarmClockDelivery: v })}
            last
          />
        )}
      </Group>

      <Group
        title="Alarma de los urgentes"
        footer={
          Platform.OS === 'web'
            ? 'Con la app cerrada, el móvil muestra el aviso de Órbita y suena varias veces durante 5 minutos hasta que lo atiendes. El sonido es el de notificaciones del móvil: en silencio o en modo concentración puede no oírse. Con la app abierta suena una alarma a pantalla completa.'
            : 'Los recordatorios con prioridad urgente insisten durante 5 minutos hasta que los atiendes.'
        }
      >
        <ListRow icon="alarm-outline" label="Probar la alarma" subtitle="Suena en el próximo minuto" onPress={testAlarm} last />
      </Group>

      <Group title="Diagnóstico">
        <View style={{ paddingVertical: spacing.md, gap: 6 }}>
          <AppText variant="small" color="muted">
            Avisos programados en el sistema: {scheduledCount ?? '…'}
          </AppText>
          <AppText variant="small" color="muted">
            Próximo aviso: {report?.nextFireAt ? report.nextFireAt.toLocaleString() : 'ninguno'}
          </AppText>
          <AppText variant="small" color="faint">
            Se programan por adelantado las próximas apariciones (hasta 60 días, máx. {PLATFORM_LIMIT} por límite del sistema) y se rellenan al abrir la app y en segundo plano.
          </AppText>
        </View>
      </Group>

      {msg && <Banner title={msg} />}
      <Button title="Enviar notificación de prueba" icon="paper-plane-outline" variant="secondary" onPress={test} style={{ marginTop: spacing.lg }} />
      <Button title="Reprogramar todos los avisos" icon="refresh" variant="ghost" onPress={refresh} style={{ marginTop: spacing.sm }} />
    </Screen>
  );
}
