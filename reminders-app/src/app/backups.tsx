/**
 * Copias de seguridad: locales (en este dispositivo), en tu cuenta y en
 * archivo. Todas llevan huella SHA-256; restaurar pide confirmación y guarda
 * antes una copia para poder deshacerlo.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { pickFile, saveTextFile } from '../data/files';
import type { BackupSummary } from '../data/backup';
import type { BackupReason, CloudBackupMeta, LocalBackupMeta } from '../services/BackupService';
import { useApp, useLiveQuery } from '../state/AppContext';
import { confirmDialog } from '../ui/components/Dialog';
import { AppText, Banner, Button, Card, Screen } from '../ui/components/primitives';
import { families, spacing } from '../ui/theme/theme';
import { bytesToText } from '../utils/bytes';
import { toUserMessage } from '../utils/errors';

const REASON: Record<BackupReason, string> = { manual: 'Manual', auto: 'Automática', pre_restore: 'Antes de restaurar' };
const fmt = (iso: string) => new Date(iso).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export default function BackupsScreen() {
  const { container, settings, updateSettings, account, palette: p } = useApp();
  const [tick, setTick] = useState(0);
  const local = useLiveQuery((c) => c.backups.listLocal(), [tick]).data ?? [];
  const cloud = useLiveQuery(async (c) => (account ? c.backups.listCloud().catch((e) => ({ error: toUserMessage(e) })) : null), [tick, account?.id]).data;
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async (key: string, fn: () => Promise<string | void>) => {
    setBusy(key);
    setMsg(null);
    try {
      const text = await fn();
      if (text) setMsg({ ok: true, text });
      setTick((t) => t + 1);
    } catch (e) {
      setMsg({ ok: false, text: toUserMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  const describe = (s: BackupSummary) => `${s.reminders} recordatorios · ${s.docs} elementos (viajes, memoria, reglas…)`;

  /** Verifica y pide confirmación antes de restaurar. */
  const restoreText = async (text: string, origin: string) => {
    const info = await container.backups.inspect(text);
    const ok = await confirmDialog(
      'Restaurar copia',
      `${origin} del ${fmt(info.summary.exportedAt)}\n${describe(info.summary)}\nIntegridad: ${info.integrity === 'ok' ? 'verificada ✓' : 'copia antigua sin huella'}\n\nSe sustituirá TODO lo actual (también en tu cuenta al sincronizar). Antes se guardará una copia local para poder deshacerlo.`,
      'Restaurar',
      true,
    );
    if (!ok) return;
    const r = await container.backups.restore(text);
    return `Restaurado: ${describe(r.summary)}. Si te arrepientes, restaura la copia «Antes de restaurar».`;
  };

  const download = async (text: string, when: string) => saveTextFile(`orbita-copia-${when.slice(0, 10)}.json`, text);
  const cloudList = Array.isArray(cloud) ? (cloud as CloudBackupMeta[]) : [];
  const cloudError = cloud && !Array.isArray(cloud) ? (cloud as { error: string }).error : null;

  return (
    <Screen edges={['bottom']}>
      {msg && <Banner tone={msg.ok ? 'info' : 'danger'} icon={msg.ok ? 'checkmark-circle-outline' : undefined} title={msg.text} />}

      <Card style={{ marginTop: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Ionicons name="time-outline" size={20} color={p.primary} />
          <View style={{ flex: 1 }}>
            <AppText style={{ fontFamily: families.semibold }}>Copia automática diaria</AppText>
            <AppText variant="small" color="muted">
              Al abrir Órbita, una vez al día, en este dispositivo (se guardan las 5 últimas).
            </AppText>
          </View>
          <Switch value={settings.autoBackup} onValueChange={(autoBackup) => updateSettings({ autoBackup })} trackColor={{ true: p.primary, false: p.border }} accessibilityLabel="Copia automática diaria" />
        </View>
      </Card>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.lg }}>
        <Button title="Copia en este dispositivo" icon="phone-portrait-outline" compact loading={busy === 'local'} onPress={() => run('local', async () => (await container.backups.createLocal('manual'), 'Copia guardada en este dispositivo.'))} />
        <Button title="Copia en mi cuenta" icon="cloud-upload-outline" compact variant="secondary" disabled={!account} loading={busy === 'cloud'} onPress={() => run('cloud', async () => (await container.backups.createCloud('manual'), 'Copia guardada en tu cuenta.'))} />
        <Button title="Descargar archivo" icon="download-outline" compact variant="secondary" loading={busy === 'file'} onPress={() => run('file', async () => { const s = await container.backups.snapshot(); await download(s.text, s.backup.exportedAt); })} />
        <Button
          title="Restaurar desde archivo"
          icon="document-attach-outline"
          compact
          variant="ghost"
          loading={busy === 'upload'}
          onPress={() =>
            run('upload', async () => {
              const f = await pickFile(['application/json', '.json'], 6 * 1024 * 1024);
              if (!f) return;
              return restoreText(bytesToText(f.bytes), 'Archivo');
            })
          }
        />
      </View>

      <AppText variant="tiny" color="muted" style={{ marginTop: spacing.xl, marginBottom: spacing.sm }}>
        EN ESTE DISPOSITIVO
      </AppText>
      {local.length === 0 && <AppText color="faint">Aún no hay copias locales.</AppText>}
      {local.map((b: LocalBackupMeta) => (
        <Row
          key={b.id}
          title={`${REASON[b.reason]} · ${fmt(b.createdAt)}`}
          subtitle={`${describe(b.summary)} · ${kb(b.sizeBytes)}`}
          hash={b.sha256}
          busy={busy === b.id}
          onRestore={() => run(b.id, async () => restoreText(await container.backups.localText(b.id), 'Copia local'))}
          onDownload={() => run(b.id, async () => download(await container.backups.localText(b.id), b.createdAt))}
          onDelete={() => run(b.id, async () => ((await confirmDialog('Borrar copia', '¿Borrar esta copia del dispositivo?', 'Borrar', true)) ? container.backups.deleteLocal(b.id) : undefined))}
        />
      ))}

      <AppText variant="tiny" color="muted" style={{ marginTop: spacing.xl, marginBottom: spacing.sm }}>
        EN TU CUENTA
      </AppText>
      {!account && <AppText color="faint">Inicia sesión para guardar copias en tu cuenta.</AppText>}
      {cloudError && <Banner tone="danger" title="No se pudieron cargar" text={cloudError} />}
      {account && !cloudError && cloudList.length === 0 && <AppText color="faint">Aún no hay copias en tu cuenta.</AppText>}
      {cloudList.map((b) => (
        <Row
          key={b.id}
          title={`${REASON[b.reason] ?? b.reason} · ${fmt(b.createdAt)}`}
          subtitle={`${b.items} elementos · ${kb(b.sizeBytes)}`}
          hash={b.sha256}
          busy={busy === b.id}
          onRestore={() => run(b.id, async () => restoreText(await container.backups.cloudText(b.id), 'Copia de tu cuenta'))}
          onDownload={() => run(b.id, async () => download(await container.backups.cloudText(b.id), b.createdAt))}
          onDelete={() => run(b.id, async () => ((await confirmDialog('Borrar copia', '¿Borrar esta copia de tu cuenta?', 'Borrar', true)) ? container.backups.deleteCloud(b.id) : undefined))}
        />
      ))}

      <AppText variant="small" color="faint" style={{ marginTop: spacing.xl }}>
        Las copias incluyen recordatorios, historial, viajes, memoria, automatizaciones, objetivos y preferencias. Nunca incluyen contraseñas, claves ni tokens. En tu cuenta se guardan las 20 más recientes y solo tú puedes leerlas.
      </AppText>
    </Screen>
  );
}

function Row({ title, subtitle, hash, busy, onRestore, onDownload, onDelete }: { title: string; subtitle: string; hash: string; busy: boolean; onRestore: () => void; onDownload: () => void; onDelete: () => void }) {
  const p = useApp().palette;
  return (
    <Card style={{ marginBottom: spacing.sm, padding: spacing.md }}>
      <AppText style={{ fontFamily: families.semibold }}>{title}</AppText>
      <AppText variant="small" color="muted">
        {subtitle}
      </AppText>
      <AppText variant="mono" color="faint" style={{ fontSize: 10, marginTop: 2 }}>
        SHA-256 {hash.slice(0, 16)}…
      </AppText>
      <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm, alignItems: 'center' }}>
        <Button title="Restaurar" icon="refresh-outline" compact loading={busy} onPress={onRestore} />
        <Button title="Descargar" icon="download-outline" compact variant="ghost" onPress={onDownload} />
        <View style={{ flex: 1 }} />
        <Pressable onPress={onDelete} accessibilityLabel="Borrar copia" style={{ padding: 6 }}>
          <Ionicons name="trash-outline" size={18} color={p.danger} />
        </Pressable>
      </View>
    </Card>
  );
}
