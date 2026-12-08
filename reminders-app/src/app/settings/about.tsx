import React from 'react';
import { Platform } from 'react-native';
import { deviceTimeZone } from '../../domain/dates';
import { useApp } from '../../state/AppContext';
import { AppText, Group, ListRow, Screen } from '../../ui/components/primitives';
import { spacing } from '../../ui/theme/theme';

export default function AboutScreen() {
  const { container } = useApp();
  return (
    <Screen edges={['bottom']}>
      <Group title="Aplicación">
        <ListRow icon="apps-outline" label="Recordatorios IA" value={`v${container.appVersion}`} />
        <ListRow icon="phone-portrait-outline" label="Plataforma" value={`${Platform.OS} ${Platform.Version}`} />
        <ListRow icon="globe-outline" label="Zona horaria" value={deviceTimeZone()} last />
      </Group>

      <Group title="Privacidad">
        <Paragraph>• Sin cuentas ni registro. Todo se guarda en una base de datos local (SQLite) en este dispositivo.</Paragraph>
        <Paragraph>• Las claves y tokens se guardan cifrados en el almacén seguro del sistema y nunca se exportan.</Paragraph>
        <Paragraph>• Si activas Gemini, se envía a Google el texto que dictas o escribes al asistente, junto con la fecha y hora actuales. Tus recordatorios no se envían, salvo en «organizar mi día» (solo título, fecha, hora, categoría y prioridad, con tu permiso).</Paragraph>
        <Paragraph>• El reconocimiento de voz lo realiza el servicio del sistema (Google / Apple), que puede procesar el audio en sus servidores.</Paragraph>
        <Paragraph last>• JARVIS está desactivado por defecto y no se conecta a nada hasta que lo configures.</Paragraph>
      </Group>

      <Group title="Limitaciones de las notificaciones">
        <Paragraph>• Los avisos se programan en el sistema y llegan con la app cerrada. Si fuerzas el cierre de la app («Forzar detención» en Android) el sistema cancela sus alarmas hasta que vuelvas a abrirla.</Paragraph>
        <Paragraph>• Android: algunos fabricantes aplican ahorro de batería agresivo. Concede «Alarmas y recordatorios» y desactiva la optimización de batería para esta app.</Paragraph>
        <Paragraph>• Android: tras reiniciar, los avisos se recuperan automáticamente al arrancar el sistema (si el dispositivo no lo bloquea).</Paragraph>
        <Paragraph>• iOS: máximo 64 avisos pendientes por app; se programan los más próximos y se rellenan al abrir la app o en segundo plano.</Paragraph>
        <Paragraph last>• Los modos No molestar / Concentración pueden silenciar avisos.</Paragraph>
      </Group>
      <AppText variant="small" color="faint" style={{ marginTop: spacing.lg, textAlign: 'center' }}>
        Hecho con React Native + Expo
      </AppText>
    </Screen>
  );
}

function Paragraph({ children, last }: { children: React.ReactNode; last?: boolean }) {
  return (
    <AppText variant="small" color="muted" style={{ paddingVertical: spacing.sm, paddingBottom: last ? spacing.md : spacing.sm }}>
      {children}
    </AppText>
  );
}
