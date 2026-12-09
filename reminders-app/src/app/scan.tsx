/**
 * Escáner de documentos (JPG, PNG, PDF). El archivo se valida en el
 * dispositivo (tipo real y tamaño), se envía SOLO si el usuario lo confirma, el
 * servidor lo pasa a Gemini y no lo guarda. Después se elige qué crear.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Image, Platform, View } from 'react-native';
import { scanDocument, SCAN_MAX_BYTES, sniffScanMime, type ScanItem, type ScanMime } from '../ai/tools';
import { pickFile } from '../data/files';
import { deviceTimeZone, localDateOf } from '../domain/dates';
import { markDuplicates, type ImportRow } from '../domain/importer';
import { NO_RECURRENCE, type CategoryId } from '../domain/types';
import { useApp } from '../state/AppContext';
import { notify } from '../ui/components/Dialog';
import { ImportPreview } from '../ui/components/ImportPreview';
import { AppText, Banner, Button, Card, EmptyState, Screen } from '../ui/components/primitives';
import { families, radius, spacing } from '../ui/theme/theme';
import { bytesToBase64 } from '../utils/bytes';
import { toUserMessage } from '../utils/errors';

const KIND_CATEGORY: Record<ScanItem['kind'], CategoryId> = { appointment: 'appointment', deadline: 'homework', event: 'event', task: 'other' };
const KIND_LABEL: Record<ScanItem['kind'], string> = { appointment: 'Cita', deadline: 'Fecha límite', event: 'Evento', task: 'Tarea' };

export default function ScanScreen() {
  const { container, settings, palette: p, account } = useApp();
  const [file, setFile] = useState<{ name: string; size: number; mime: ScanMime; base64: string } | null>(null);
  const [rows, setRows] = useState<(ImportRow & { kind: ScanItem['kind']; confidence: number })[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const choose = async () => {
    setError(null);
    setRows(null);
    try {
      const f = await pickFile(['image/jpeg', 'image/png', 'application/pdf', '.jpg', '.jpeg', '.png', '.pdf'], SCAN_MAX_BYTES);
      if (!f) return;
      const mime = sniffScanMime(f.bytes);
      if (!mime) throw new Error('El archivo no es un JPG, PNG o PDF válido.');
      setFile({ name: f.name, size: f.size, mime, base64: bytesToBase64(f.bytes) });
    } catch (e) {
      setError(e instanceof Error && !(e as { code?: string }).code ? e.message : toUserMessage(e));
    }
  };

  const analyze = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const items = await scanDocument(container.syncServerUrl(), await container.sessionToken(), file, localDateOf(new Date()), deviceTimeZone());
      const base: (ImportRow & { kind: ScanItem['kind']; confidence: number })[] = items.map((it, i) => ({
        key: `s${i}`,
        title: it.title,
        date: it.date,
        time: it.time || settings.defaultTime,
        notes: it.notes,
        category: KIND_CATEGORY[it.kind],
        priority: it.kind === 'deadline' ? 'high' : 'medium',
        recurrence: { ...NO_RECURRENCE },
        warnings: [...(it.time ? [] : [`Sin hora en el documento: se usará ${settings.defaultTime}`]), ...(it.confidence < 0.5 ? ['Lectura poco segura: revisa los datos'] : [])],
        duplicate: false,
        selected: it.confidence >= 0.5,
        kind: it.kind,
        confidence: it.confidence,
      }));
      const marked = markDuplicates(base, await container.service.getReminders()) as typeof base;
      setRows(marked.map((r, i) => ({ ...r, kind: base[i].kind, confidence: base[i].confidence })));
      // El archivo ya no hace falta: se descarta de la memoria.
      setFile(null);
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={['bottom']}>
      {!rows && (
        <>
          <AppText color="muted">Haz una foto o elige un PDF de una cita, convocatoria, horario o circular y Órbita detectará fechas, horas, plazos y eventos. Tú eliges qué se crea.</AppText>
          <Card style={{ marginTop: spacing.lg, gap: 6 }}>
            <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
              <Ionicons name="shield-checkmark-outline" size={18} color={p.primary} />
              <AppText style={{ fontFamily: families.semibold }}>Privacidad</AppText>
            </View>
            <AppText variant="small" color="muted">
              • Solo se envía el archivo que eliges, cuando pulsas «Analizar».{'\n'}• Va cifrado a tu servidor de Órbita, que lo pasa a Google Gemini para leerlo y no lo guarda.{'\n'}• Evita documentos con datos muy sensibles que no necesites (tarjetas, cuentas bancarias).{'\n'}• JPG, PNG o PDF de hasta 4 MB.
            </AppText>
          </Card>
          {!account && <Banner tone="warning" title="Inicia sesión para usar el escáner" />}
          {error && <Banner tone="danger" title="No se pudo analizar" text={error} />}

          {file ? (
            <Card style={{ marginTop: spacing.lg }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
                {file.mime !== 'application/pdf' && Platform.OS === 'web' ? (
                  <Image source={{ uri: `data:${file.mime};base64,${file.base64}` }} style={{ width: 64, height: 64, borderRadius: radius.sm }} accessibilityLabel="Vista previa" />
                ) : (
                  <Ionicons name={file.mime === 'application/pdf' ? 'document-text' : 'image'} size={40} color={p.secondary} />
                )}
                <View style={{ flex: 1 }}>
                  <AppText numberOfLines={1} style={{ fontFamily: families.semibold }}>
                    {file.name}
                  </AppText>
                  <AppText variant="small" color="muted">
                    {file.mime === 'application/pdf' ? 'PDF' : file.mime === 'image/png' ? 'PNG' : 'JPG'} · {Math.round(file.size / 1024)} KB
                  </AppText>
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }}>
                <Button title={busy ? 'Leyendo el documento…' : 'Analizar'} icon="scan-outline" onPress={analyze} loading={busy} disabled={!account} style={{ flex: 1 }} />
                <Button title="Quitar" variant="ghost" onPress={() => setFile(null)} />
              </View>
            </Card>
          ) : (
            <Button title="Elegir foto o PDF" icon="camera-outline" onPress={choose} style={{ marginTop: spacing.lg }} />
          )}
        </>
      )}

      {rows && rows.length === 0 && (
        <>
          <EmptyState icon="document-outline" title="No he encontrado fechas" subtitle="El documento no parece tener citas, plazos ni eventos con fecha. Prueba con una imagen más nítida." />
          <Button title="Probar con otro" variant="secondary" onPress={() => setRows(null)} />
        </>
      )}
      {rows && rows.length > 0 && (
        <>
          <Banner title="Revisa antes de crear" text="La lectura automática puede equivocarse. Corrige lo que haga falta; las lecturas poco seguras vienen desmarcadas." />
          <View style={{ height: spacing.md }} />
          <ImportPreview
            rows={rows}
            extra={(r) => {
              const s = rows.find((x) => x.key === r.key);
              return s ? `${KIND_LABEL[s.kind]} · confianza ${Math.round(s.confidence * 100)} %` : null;
            }}
            onDone={(n) => {
              notify('Listo', `Se han creado ${n} recordatorios.`, 'success');
              router.back();
            }}
          />
          <Button title="Escanear otro" variant="ghost" style={{ marginTop: spacing.sm }} onPress={() => setRows(null)} />
        </>
      )}
    </Screen>
  );
}
