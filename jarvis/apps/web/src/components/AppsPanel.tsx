import { useState } from 'react';
import { AppWindow, Copy } from 'lucide-react';
import type { AppInput, Capability, CapabilityStatus } from '@jarvis/shared';
import { core } from '../lib/api';
import { useCoreData } from '../lib/connection';
import { Adder, Form, Item, List } from '../sections/hogar/common';
import { Badge, Button, Empty, Panel } from './ui';

const STATUS: Record<CapabilityStatus, [string, 'ok' | 'warn' | 'muted']> = { ready: ['Lista', 'ok'], needs_setup: ['Por configurar', 'warn'], disabled: ['Apagada', 'muted'], unavailable: ['Sin conexión posible', 'muted'] };
/** Incluidas de serie: se configuran en su conector y no se borran. */
const BUILTIN = new Set(['orbita', 'boveda', 'citypulse', 'pf_business', 'openshorts']);
const KIND: [string, string][] = [['rest', 'JARVIS le pregunta (API)'], ['webhook', 'La app avisa a JARVIS'], ['none', 'Solo anotarla']];

/** Aplicaciones que JARVIS conoce, con su estado real, y alta de las tuyas. */
export function AppsPanel() {
  const { data, refresh } = useCoreData(() => core.capabilities(), [], 15_000);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [secret, setSecret] = useState<{ id: string; url: string; secret: string } | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); setNote({ ok: true, text: ok }); await refresh(); return true; } catch (e) { setNote({ ok: false, text: (e as Error).message }); return false; }
  };
  const apps = (data ?? []).filter((c) => c.kind === 'app');
  const own = (c: Capability) => !BUILTIN.has(c.id);
  return (
    <Panel title="Tus aplicaciones" icon={AppWindow}>
      <p className="mb-3 max-w-3xl text-sm text-muted">Registra una aplicación tuya y JARVIS podrá consultarla, o recibir sus avisos y usarlos en una automatización.</p>
      <Adder label="Añadir aplicación">{(close) => (
        <Form id="app" submit="Añadir" onCancel={close}
          fields={[
            { key: 'name', label: 'Nombre', required: true }, { key: 'id', label: 'Identificador', required: true, placeholder: 'mi-tienda' },
            { key: 'integration', label: 'Cómo se conecta', type: 'select', options: KIND }, { key: 'baseUrl', label: 'Dirección (https)', placeholder: 'https://…' },
            { key: 'description', label: 'Para qué sirve', wide: true },
          ]}
          initial={{ integration: 'rest' }}
          onSubmit={async (v) => { const ok = await act(() => core.saveApp(v as Partial<AppInput>), 'Añadida.'); if (ok) close(); return ok; }} />
      )}</Adder>
      {note && <p role="status" className={`mb-3 text-sm ${note.ok ? 'text-ok' : 'text-danger'}`}>{note.text}</p>}
      {apps.length ? <List>{apps.map((c) => (
        <Item key={c.id} title={c.name} meta={<>{c.description}{c.notes && <span className="block text-dim">{c.notes}</span>}</>} tags={<Badge tone={STATUS[c.status][1]}>{STATUS[c.status][0]}</Badge>}
          actions={own(c) && <>
            {c.integration === 'rest' && <Button tone="ghost" onClick={() => setToken(token === c.id ? null : c.id)}>Clave</Button>}
            {c.integration === 'webhook' && <Button tone="ghost" onClick={() => { if (window.confirm('Se creará un secreto nuevo y el anterior dejará de valer. ¿Seguir?')) void act(async () => setSecret({ id: c.id, ...(await core.newWebhookSecret(c.id)) }), 'Secreto creado: cópialo ahora, no se vuelve a mostrar.'); }}>Secreto</Button>}
            <Button tone="ghost" onClick={() => void act(() => core.setAppEnabled(c.id, c.status === 'disabled'), c.status === 'disabled' ? 'Encendida.' : 'Apagada.')}>{c.status === 'disabled' ? 'Encender' : 'Apagar'}</Button>
          </>}
          onDelete={own(c) ? () => { if (window.confirm(`¿Quitar «${c.name}» y su clave de JARVIS? La aplicación no se toca.`)) void act(() => core.deleteApp(c.id), 'Quitada.'); } : undefined}>
          {token === c.id && <div className="mt-3"><Form id={`token-${c.id}`} fields={[{ key: 'token', label: 'Clave de acceso (se guarda cifrada; vacía = borrarla)', nullable: true, secret: true }]} submit="Guardar clave" onCancel={() => setToken(null)}
            onSubmit={async (v) => { const ok = await act(() => core.setAppToken(c.id, (v.token as string | null) ?? null), 'Clave guardada.'); if (ok) setToken(null); return ok; }} /></div>}
          {secret?.id === c.id && <div className="mt-3 space-y-1 text-xs text-muted">
            <p>Tu app manda sus avisos (JSON) por POST a <code className="font-mono break-all text-ink">{secret.url}</code>, con la cabecera <code className="font-mono break-all text-ink">x-jarvis-signature: sha256=…</code> (HMAC-SHA256 del cuerpo con este secreto):</p>
            <p className="flex items-center gap-2"><code className="min-w-0 font-mono break-all text-ink">{secret.secret}</code><button type="button" aria-label="Copiar secreto" className="p-1 text-accent" onClick={() => void navigator.clipboard?.writeText(secret.secret)}><Copy size={14} aria-hidden /></button></p>
          </div>}
        </Item>
      ))}</List> : <Empty>Cargando…</Empty>}
    </Panel>
  );
}
