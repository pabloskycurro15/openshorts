import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import React from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useApp } from '../state/AppContext';
import { openPalette } from '../ui/commands';
import { AppText, Card, Screen } from '../ui/components/primitives';
import { alpha, families, spacing } from '../ui/theme/theme';

export const FEATURES: { href: string; title: string; text: string; icon: string; tone: 'primary' | 'secondary' }[] = [
  { href: '/plan?tab=day', title: 'Reorganizar el día', text: 'Detecta solapamientos y propone un orden. Tú decides.', icon: 'git-compare-outline', tone: 'primary' },
  { href: '/plan?tab=decide', title: '¿Qué hago primero?', text: 'La siguiente tarea, con sus motivos.', icon: 'compass-outline', tone: 'primary' },
  { href: '/plan?tab=load', title: 'Carga de la semana', text: 'Prevé días sobrecargados y sugiere repartir.', icon: 'pulse-outline', tone: 'primary' },
  { href: '/profiles', title: 'Perfiles y objetivos', text: 'Personal, Trabajo, Estudios, Familia y Viajes.', icon: 'people-outline', tone: 'secondary' },
  { href: '/trips', title: 'Modo viaje', text: 'Transportes, maleta, documentos y cuenta atrás.', icon: 'airplane-outline', tone: 'secondary' },
  { href: '/scan', title: 'Escáner', text: 'Fechas y citas desde una foto o un PDF.', icon: 'scan-outline', tone: 'secondary' },
  { href: '/import', title: 'Importar', text: 'CSV, JSON o calendario .ics.', icon: 'download-outline', tone: 'secondary' },
  { href: '/automations', title: 'Automatizaciones', text: 'Reglas que trabajan por ti.', icon: 'flash-outline', tone: 'primary' },
  { href: '/memory', title: 'Memoria', text: 'Preferencias que la IA tiene en cuenta.', icon: 'bulb-outline', tone: 'primary' },
  { href: '/backups', title: 'Copias de seguridad', text: 'Crear, verificar y restaurar.', icon: 'shield-checkmark-outline', tone: 'secondary' },
  { href: '/shortcuts', title: 'Comandos y atajos', text: 'Paleta Ctrl/⌘+K y atajos de teclado.', icon: 'keypad-outline', tone: 'secondary' },
];

export default function ToolsScreen() {
  const { palette: p } = useApp();
  const { width } = useWindowDimensions();
  const cols = width >= 1000 ? 3 : width >= 620 ? 2 : 1;
  return (
    <Screen edges={['bottom']}>
      <Card onPress={openPalette} accessibilityLabel="Buscar comandos">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Ionicons name="search" size={20} color={p.primary} />
          <AppText color="muted" style={{ flex: 1 }}>
            Buscar comandos o recordatorios…
          </AppText>
        </View>
      </Card>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: spacing.lg, marginHorizontal: -spacing.xs }}>
        {FEATURES.map((f) => {
          const c = f.tone === 'primary' ? p.primary : p.secondary;
          return (
            <View key={f.href} style={{ width: `${100 / cols}%`, padding: spacing.xs }}>
              <Card onPress={() => router.push(f.href as Href)} accessibilityLabel={f.title} style={{ minHeight: 110 }}>
                <View style={{ width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(c, 0.12), marginBottom: spacing.sm }}>
                  <Ionicons name={f.icon as 'add'} size={20} color={c} />
                </View>
                <AppText style={{ fontFamily: families.semibold }}>{f.title}</AppText>
                <AppText variant="small" color="muted">
                  {f.text}
                </AppText>
              </Card>
            </View>
          );
        })}
      </View>
    </Screen>
  );
}
