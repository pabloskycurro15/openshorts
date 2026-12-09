import * as Crypto from 'expo-crypto';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { showDialog } from '../../ui/components/Dialog';
import { BUILTIN_CATEGORY_META } from '../../domain/catalog';
import { useApp } from '../../state/AppContext';
import { AppText, Button, Field, Group, ListRow, Screen } from '../../ui/components/primitives';
import { spacing } from '../../ui/theme/theme';

const COLORS = ['#F97316', '#84CC16', '#06B6D4', '#A855F7', '#E11D48', '#0891B2', '#CA8A04', '#4F46E5'];

export default function CategoriesScreen() {
  const { settings, updateSettings, container, palette: p } = useApp();
  const [name, setName] = useState('');
  const [color, setColor] = useState(COLORS[0]);

  const add = () => {
    const n = name.trim();
    if (!n) return;
    const id = `custom:${Crypto.randomUUID()}` as const;
    updateSettings((s) => ({ ...s, customCategories: [...s.customCategories, { id, name: n.slice(0, 30), color }] }));
    setName('');
  };

  const remove = async (id: string, label: string) => {
    const inUse = (await container.service.getReminders()).filter((r) => r.category === id).length;
    showDialog('Eliminar categoría', inUse ? `${inUse} recordatorios la usan y pasarán a «General».` : `¿Eliminar «${label}»?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          for (const r of (await container.service.getReminders()).filter((x) => x.category === id)) {
            await container.service.updateReminder(r.id, { category: 'other' });
          }
          updateSettings((s) => ({ ...s, customCategories: s.customCategories.filter((c) => c.id !== id) }));
        },
      },
    ]);
  };

  return (
    <Screen edges={['bottom']}>
      <Group title="Predefinidas">
        {Object.values(BUILTIN_CATEGORY_META).map((c, i, arr) => (
          <ListRow key={c.id} icon={c.icon as never} iconColor={c.color} label={c.label} last={i === arr.length - 1} />
        ))}
      </Group>
      <Group title="Personalizadas">
        {settings.customCategories.length === 0 ? (
          <AppText variant="small" color="faint" style={{ paddingVertical: spacing.md }}>
            Aún no has creado ninguna.
          </AppText>
        ) : (
          settings.customCategories.map((c, i, arr) => (
            <ListRow key={c.id} icon="pricetag-outline" iconColor={c.color} label={c.name} value="Eliminar" onPress={() => remove(c.id, c.name)} last={i === arr.length - 1} />
          ))
        )}
      </Group>
      <View style={{ marginTop: spacing.xl }}>
        <Field label="Nueva categoría" value={name} onChangeText={setName} placeholder="Ej.: Música" maxLength={30} onSubmitEditing={add} />
        <View style={{ flexDirection: 'row', gap: spacing.md, marginBottom: spacing.lg }}>
          {COLORS.map((c) => (
            <Pressable
              key={c}
              onPress={() => setColor(c)}
              accessibilityRole="radio"
              accessibilityState={{ selected: color === c }}
              accessibilityLabel={`Color ${c}`}
              style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: c, borderWidth: color === c ? 3 : 0, borderColor: p.text }}
            />
          ))}
        </View>
        <Button title="Añadir categoría" icon="add" onPress={add} disabled={!name.trim()} />
      </View>
    </Screen>
  );
}
