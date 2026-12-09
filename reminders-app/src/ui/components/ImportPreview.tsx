/**
 * Vista previa editable de lo que se va a crear (importador y escáner):
 * seleccionar, corregir título/fecha/hora, ver errores y duplicados y
 * confirmar. Nada se guarda hasta pulsar "Crear".
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { localDateOf } from '../../domain/dates';
import { rowErrors, type ImportRow } from '../../domain/importer';
import { useApp } from '../../state/AppContext';
import { toUserMessage } from '../../utils/errors';
import { formatLongDate } from '../../utils/format';
import { alpha, families, radius, spacing } from '../theme/theme';
import { confirmDialog } from './Dialog';
import { DateTimeField } from './DateTimeField';
import { AppText, Banner, Button, Chip } from './primitives';

export function ImportPreview({ rows: initial, onDone, extra }: { rows: ImportRow[]; onDone: (created: number) => void; extra?: (r: ImportRow) => string | null }) {
  const { container, settings, palette: p } = useApp();
  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const today = localDateOf(new Date());

  const upd = (key: string, patch: Partial<ImportRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const selected = rows.filter((r) => r.selected);
  const invalid = selected.filter((r) => rowErrors(r).length > 0);
  const stats = useMemo(() => ({ dup: rows.filter((r) => r.duplicate).length, err: rows.filter((r) => rowErrors(r).length).length }), [rows]);

  const create = async () => {
    if (!selected.length || invalid.length) return;
    if (!(await confirmDialog('Crear recordatorios', `Se crearán ${selected.length} recordatorios${settings.activeProfile !== 'all' ? ' en tu perfil actual' : ''}. ¿Continuar?`, `Crear ${selected.length}`))) return;
    setBusy(true);
    setError(null);
    let ok = 0;
    const failed: string[] = [];
    for (const r of selected) {
      try {
        await container.service.createReminder({
          title: r.title,
          date: r.date,
          time: r.time,
          notes: r.notes,
          category: r.category,
          priority: r.priority,
          recurrence: r.recurrence,
          profile: settings.activeProfile === 'all' ? 'personal' : settings.activeProfile,
        });
        ok++;
        setProgress(ok);
      } catch (e) {
        failed.push(`${r.title}: ${toUserMessage(e)}`);
      }
    }
    setBusy(false);
    if (failed.length) {
      setError(`Creados ${ok}. No se pudieron crear ${failed.length}: ${failed.slice(0, 3).join('; ')}`);
      setRows((rs) => rs.filter((r) => !r.selected || failed.some((f) => f.startsWith(`${r.title}:`))));
    } else onDone(ok);
  };

  return (
    <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' }}>
        <AppText color="muted" style={{ flex: 1 }}>
          {rows.length} encontrados · {selected.length} seleccionados{stats.dup ? ` · ${stats.dup} posibles duplicados` : ''}{stats.err ? ` · ${stats.err} por corregir` : ''}
        </AppText>
        <Chip label="Todos" onPress={() => setRows((rs) => rs.map((r) => ({ ...r, selected: true })))} />
        <Chip label="Ninguno" onPress={() => setRows((rs) => rs.map((r) => ({ ...r, selected: false })))} />
      </View>

      {rows.map((r) => {
        const errs = rowErrors(r);
        const note = extra?.(r);
        return (
          <View key={r.key} style={{ marginTop: spacing.sm, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: r.selected && errs.length ? alpha(p.danger, 0.6) : r.selected ? alpha(p.primary, 0.45) : p.border, backgroundColor: p.surface, opacity: r.selected ? 1 : 0.6, gap: spacing.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Pressable onPress={() => upd(r.key, { selected: !r.selected })} accessibilityRole="checkbox" accessibilityState={{ checked: r.selected }} accessibilityLabel={`Incluir ${r.title || 'fila sin título'}`} hitSlop={8}>
                <Ionicons name={r.selected ? 'checkbox' : 'square-outline'} size={22} color={r.selected ? p.primary : p.textFaint} />
              </Pressable>
              <TextInput value={r.title} onChangeText={(title) => upd(r.key, { title })} placeholder="Título" placeholderTextColor={p.textFaint} maxLength={200} accessibilityLabel="Título" style={{ flex: 1, minHeight: 40, color: p.text, fontFamily: families.medium, fontSize: 15, borderBottomWidth: 1, borderBottomColor: p.border }} />
            </View>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <DateTimeField mode="date" label="Fecha" value={r.date || today} display={r.date ? formatLongDate(r.date) : 'Elegir fecha'} onChange={(date) => upd(r.key, { date })} />
              <View style={{ width: 110 }}>
                <DateTimeField mode="time" label="Hora" value={r.time || settings.defaultTime} display={r.time || '—'} onChange={(time) => upd(r.key, { time, warnings: r.warnings.filter((w) => !/hora|día completo/i.test(w)) })} />
              </View>
            </View>
            {r.notes ? (
              <AppText variant="small" color="faint" numberOfLines={2}>
                {r.notes}
              </AppText>
            ) : null}
            {r.duplicate && (
              <AppText variant="small" style={{ color: p.secondary }}>
                Parece repetido (mismo título y fecha que otro). Desmarcado por si acaso.
              </AppText>
            )}
            {note ? (
              <AppText variant="small" color="muted">
                {note}
              </AppText>
            ) : null}
            {[...errs, ...r.warnings].map((w) => (
              <AppText key={w} variant="small" color={errs.includes(w) ? 'danger' : 'faint'}>
                {errs.includes(w) ? '✕ ' : '· '}
                {w}
              </AppText>
            ))}
          </View>
        );
      })}

      {error && <Banner tone="danger" title={error} />}
      {invalid.length > 0 && <Banner tone="warning" title={`Corrige o desmarca ${invalid.length} ${invalid.length === 1 ? 'fila' : 'filas'} para continuar`} />}
      <Button title={busy ? `Creando ${progress}/${selected.length}…` : `Crear ${selected.length} recordatorios`} icon="checkmark-done" onPress={create} loading={busy} disabled={!selected.length || invalid.length > 0} style={{ marginTop: spacing.lg }} />
    </View>
  );
}
