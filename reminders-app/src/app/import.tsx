/**
 * Importador universal: CSV, JSON e iCalendar (.ics). El archivo se lee y
 * analiza en el dispositivo; no se sube a ningún servidor.
 */
import { router } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { pickFile } from '../data/files';
import { IMPORT_MAX_BYTES, markDuplicates, parseImport, type ImportResult } from '../domain/importer';
import { useApp } from '../state/AppContext';
import { notify } from '../ui/components/Dialog';
import { ImportPreview } from '../ui/components/ImportPreview';
import { AppText, Banner, Button, Card, Screen } from '../ui/components/primitives';
import { families, spacing } from '../ui/theme/theme';
import { bytesToText } from '../utils/bytes';
import { toUserMessage } from '../utils/errors';

const FORMAT_LABEL = { csv: 'CSV', json: 'JSON', ics: 'Calendario (.ics)' };

export default function ImportScreen() {
  const { container, settings } = useApp();
  const [result, setResult] = useState<(ImportResult & { name: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const choose = async () => {
    setError(null);
    setBusy(true);
    try {
      const f = await pickFile(['.csv', '.json', '.ics', 'text/csv', 'application/json', 'text/calendar', 'text/plain'], IMPORT_MAX_BYTES);
      if (!f) return;
      const r = parseImport(f.name, bytesToText(f.bytes), settings.defaultTime);
      if (!r.rows.length) throw new Error('No he encontrado ningún recordatorio en el archivo.');
      const existing = await container.service.getReminders();
      setResult({ ...r, rows: markDuplicates(r.rows, existing), name: f.name });
    } catch (e) {
      setError(e instanceof Error && !(e as { code?: string }).code ? e.message : toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={['bottom']}>
      {!result ? (
        <>
          <AppText color="muted">Trae tus tareas desde otra app exportando un archivo y abriéndolo aquí. No hay conexión directa con otras apps: tú eliges el archivo y revisas todo antes de crear nada.</AppText>
          <Card style={{ marginTop: spacing.lg, gap: spacing.sm }}>
            <AppText style={{ fontFamily: families.semibold }}>Formatos compatibles</AppText>
            <AppText variant="small" color="muted">
              • Calendario .ics: exportado desde Google Calendar, Outlook o Calendario de Apple (eventos y tareas, con repeticiones sencillas).{'\n'}• CSV (separado por comas, punto y coma o tabuladores) con cabecera: título/tarea, fecha, hora, notas, prioridad.{'\n'}• JSON: una lista de objetos con title/título, date/fecha, time/hora… (o una lista dentro de «items», «tasks» o «reminders»).
            </AppText>
            <AppText variant="small" color="faint">
              Fechas: AAAA-MM-DD o DD/MM/AAAA. Máximo 5 MB y 2000 filas.
            </AppText>
          </Card>
          {error && <Banner tone="danger" title="No se pudo leer el archivo" text={error} />}
          <Button title="Elegir archivo" icon="document-attach-outline" onPress={choose} loading={busy} style={{ marginTop: spacing.lg }} />
        </>
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md }}>
            <AppText style={{ flex: 1, fontFamily: families.semibold }} numberOfLines={1}>
              {result.name} · {FORMAT_LABEL[result.format]}
            </AppText>
            <Button title="Otro archivo" variant="ghost" compact onPress={() => setResult(null)} />
          </View>
          {result.skipped > 0 && <Banner tone="warning" title={`${result.skipped} elementos no se han podido leer o estaban cancelados/completados`} />}
          <ImportPreview
            rows={result.rows}
            onDone={(n) => {
              notify('Importación completada', `Se han creado ${n} recordatorios con sus avisos.`, 'success');
              router.back();
            }}
          />
        </>
      )}
    </Screen>
  );
}
