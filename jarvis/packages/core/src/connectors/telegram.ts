import { z } from 'zod';
import { defineTool } from '../tools/registry';
import type { ConnectorCtx, ConnectorDef } from './framework';
import { jsonFetch } from './http';
import type { ApprovalRequest } from '@jarvis/shared';
import { notifyType } from '../notify/router';

interface TgUser { id: number; first_name?: string; username?: string }
interface TgFile { file_id: string; duration?: number; file_size?: number }
interface TgMessage { message_id: number; chat: { id: number; type: string; title?: string; first_name?: string; username?: string }; from?: TgUser; text?: string; voice?: TgFile; audio?: TgFile; photo?: TgFile[]; caption?: string }
interface TgUpdate { update_id: number; message?: TgMessage; callback_query?: { id: string; from: TgUser; data?: string; message?: TgMessage } }

const MENU = [['status', 'Cómo está todo'], ['tasks', 'Tareas en marcha'], ['schedule', 'Lo programado, o programar algo'], ['report', 'Informe de las últimas 24 h'], ['buenosdias', 'Agenda, prioridades y proyectos'], ['cerebro', 'Lo que sé y lo que falta'], ['perfil', 'Lo que sé de ti'], ['proyectos', 'Tus proyectos'], ['autopilot', 'Piloto automático'], ['agents', 'Equipo de agentes'], ['models', 'Modelos y gasto'], ['pause', 'Parar lo automático'], ['resume', 'Reanudar'], ['help', 'Ayuda']]
  .map(([command, description]) => ({ command, description }));
const MAX_VOICE_SEC = 300;
const MAX_VOICE_BYTES = 20 * 1024 * 1024;

/**
 * Telegram (API oficial de bots): conversación, notas de voz, órdenes «/…», avisos y confirmaciones con botones.
 * Solo obedece a UNA persona en UN chat, los que el usuario autoriza desde la interfaz; el resto se anota y se ignora.
 *
 * Las conversaciones van en su propia cola: el bucle de escucha nunca espera a la IA, porque una
 * respuesta puede estar esperando justo al botón que llega por ese bucle.
 */
export function telegramConnector(opts: { baseUrl?: string; pollTimeoutSec?: number } = {}): ConnectorDef {
  const base = opts.baseUrl ?? 'https://api.telegram.org';
  let stopped = true;
  let loop: Promise<void> | null = null;
  let abort: AbortController | null = null;
  let bot: string | null = null;
  const pending = new Map<string, { chatId: string; userId: string | null; name: string; text: string; ts: string }>();
  /** Confirmaciones enviadas y aún sin resolver: para actualizar su mensaje se resuelvan donde se resuelvan. */
  const cards = new Map<string, { chatId: string; messageId: number; text: string }>();
  const levels = new Map<string, number>();
  let talk: Promise<void> = Promise.resolve();
  let unsub: (() => void)[] = [];
  let lastError: string | null = null;

  const api = <T>(ctx: ConnectorCtx, method: string, body?: unknown, signal?: AbortSignal, timeoutMs?: number) =>
    jsonFetch<{ ok: boolean; result: T }>(ctx.fetch, `${base}/bot${ctx.get('botToken')}/${method}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}), signal, timeoutMs,
    }).then((r) => r.result);

  const send = async (ctx: ConnectorCtx, chatId: string, text: string) => {
    for (let i = 0; i < text.length; i += 4000) await api(ctx, 'sendMessage', { chat_id: chatId, text: text.slice(i, i + 4000) });
  };

  /** Persona autorizada. En un chat privado su número es el del propio chat; en un grupo hay que haberla anotado. */
  const owner = (ctx: ConnectorCtx) => {
    const chatId = ctx.get('ownerChatId');
    if (!chatId) return null;
    const userId = ctx.get('ownerUserId') || (chatId.startsWith('-') ? null : chatId);
    return userId ? { chatId, userId } : null;
  };
  const isOwner = (ctx: ConnectorCtx, chatId: string, userId: string | null) => {
    const o = owner(ctx);
    return !!o && o.chatId === chatId && (userId ?? (chatId.startsWith('-') ? null : chatId)) === o.userId;
  };

  const keyboard = (id: string, adult: boolean, sure = false) => ({ inline_keyboard: [[
    ...(adult ? [] : [sure ? { text: '⚠️ Sí, estoy seguro', callback_data: `c:${id}` } : { text: '✅ Aprobar', callback_data: `a:${id}` }]),
    { text: '❌ Rechazar', callback_data: `d:${id}` },
  ]] });

  async function askApproval(ctx: ConnectorCtx, a: ApprovalRequest) {
    const o = owner(ctx);
    if (!o || !ctx.hub.wants('approval')) return;
    const c = ctx.hub.card(a);
    const m = await api<{ message_id: number }>(ctx, 'sendMessage', { chat_id: o.chatId, text: c.text.slice(0, 4000), reply_markup: keyboard(a.id, c.adult) });
    levels.set(a.id, c.level);
    cards.set(a.id, { chatId: o.chatId, messageId: m.message_id, text: c.text.slice(0, 3900) });
    // Pudo resolverse en la app mientras el mensaje salía.
    const now = ctx.hub.approval(a.id);
    if (now && now.status !== 'pending') await closeCard(ctx, now);
  }

  async function closeCard(ctx: ConnectorCtx, a: ApprovalRequest) {
    const c = cards.get(a.id);
    if (!c) return;
    cards.delete(a.id);
    levels.delete(a.id);
    const label = a.status === 'approved' ? '✅ Aprobada' : a.status === 'denied' ? '❌ Rechazada' : '⌛ Caducada';
    await api(ctx, 'editMessageText', { chat_id: c.chatId, message_id: c.messageId, text: `${c.text}\n\n${label}` });
  }

  async function onButton(ctx: ConnectorCtx, q: NonNullable<TgUpdate['callback_query']>) {
    const answer = (text: string, alert = false) => api(ctx, 'answerCallbackQuery', { callback_query_id: q.id, text: text.slice(0, 190), show_alert: alert });
    const chatId = String(q.message?.chat.id ?? '');
    if (!isOwner(ctx, chatId, String(q.from.id))) {
      ctx.log('botón', 'info', `Pulsación de una persona no autorizada (${q.from.id}) ignorada`);
      return void await answer('No tienes permiso.');
    }
    const m = /^([acd]):([0-9a-f-]{36})$/.exec(q.data ?? '');
    const card = m && cards.get(m[2]!);
    if (!m || !card) return void await answer('Esta confirmación ya no está pendiente.');
    const [, op, id] = m as unknown as [string, string, string];
    // Nivel 3: se confirma dos veces.
    if (op === 'a' && card && (levels.get(id) ?? 3) === 3) {
      await api(ctx, 'editMessageReplyMarkup', { chat_id: chatId, message_id: card.messageId, reply_markup: keyboard(id, false, true) });
      return void await answer('Es una acción crítica: confírmalo otra vez.', true);
    }
    await answer(op === 'd' ? 'Rechazada' : 'Aprobada: la hago ahora');
    ctx.log('confirmación', 'info', op === 'd' ? 'rechazada' : 'aprobada');
    // La acción puede tardar: no se espera aquí. Si falla, se dice.
    void ctx.hub.resolve(id, op !== 'd').then((r) => (r.status === 'error' ? send(ctx, chatId, `⚠️ La acción aprobada falló: ${r.error}`) : undefined))
      .catch((err: Error) => send(ctx, chatId, `⚠️ ${err.message}`)).catch(() => undefined);
  }
  
  async function hear(ctx: ConnectorCtx, f: TgFile): Promise<string> {
    if ((f.duration ?? 0) > MAX_VOICE_SEC || (f.file_size ?? 0) > MAX_VOICE_BYTES) throw new Error('Esa nota de voz es muy larga: máximo 5 minutos');
    return ctx.hub.transcribe(await download(ctx, f, MAX_VOICE_BYTES));
  }
  async function download(ctx: ConnectorCtx, f: TgFile, max: number): Promise<Uint8Array> {
    const { file_path } = await api<{ file_path?: string }>(ctx, 'getFile', { file_id: f.file_id });
    if (!file_path) throw new Error('Telegram no ha dado el archivo');
    const r = await ctx.fetch(`${base}/file/bot${ctx.get('botToken')}/${file_path}`, { signal: AbortSignal.timeout(60_000) });
    if (!r.ok) throw new Error(`No he podido descargar el archivo (${r.status})`);
    const data = new Uint8Array(await r.arrayBuffer());
    if (data.length > max) throw new Error('Ese archivo es demasiado grande');
    return data;
  }

  async function onMessage(ctx: ConnectorCtx, m: TgMessage) {
    const voice = m.voice ?? m.audio;
    const photo = m.photo?.at(-1);
    if (!m.text && !voice && !photo) return;
    const chatId = String(m.chat.id);
    const userId = m.from ? String(m.from.id) : null;
    if (!isOwner(ctx, chatId, userId)) {
      pending.set(chatId, { chatId, userId, name: m.chat.title ?? m.chat.username ?? m.chat.first_name ?? chatId, text: (m.text ?? (photo ? '(foto)' : '(nota de voz)')).slice(0, 200), ts: new Date().toISOString() });
      if (pending.size > 20) pending.delete(pending.keys().next().value!);
      ctx.log('mensaje', 'info', `Mensaje de un chat no autorizado (${chatId}) ignorado`);
      return;
    }
    if (m.text?.startsWith('/')) {
      ctx.log('orden', 'info', m.text.split(/\s/)[0]!.slice(0, 40));
      // Tampoco se espera: una orden puede llamar a la IA.
      void ctx.hub.command(m.text).then((r) => (r ? send(ctx, chatId, r) : undefined)).catch((err: Error) => ctx.log('orden', 'error', err.message));
      return;
    }
    if (ctx.lockdown()) return send(ctx, chatId, '⛔ JARVIS está en modo emergencia. No ejecuto órdenes remotas.');
    talk = talk.then(async () => {
      if (stopped) return;
      let text = m.text ?? '';
      if (photo) {
        void api(ctx, 'sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => undefined);
        ctx.log('orden', 'info', 'foto');
        return send(ctx, chatId, await ctx.hub.see(await download(ctx, photo, 6_000_000), 'image/jpeg', m.caption?.slice(0, 1000) ?? ''));
      }
      if (voice) {
        void api(ctx, 'sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => undefined);
        text = await hear(ctx, voice);
        if (!text) return send(ctx, chatId, 'No he entendido nada en esa nota de voz.');
        await send(ctx, chatId, `🎙 «${text}»`);
      }
      ctx.log('orden', 'info', voice ? 'nota de voz' : text.slice(0, 120));
      await send(ctx, chatId, await ctx.converse(text, 'telegram'));
    }).catch(async (err: Error) => {
      if (stopped) return;
      ctx.log('orden', 'error', err.message);
      await send(ctx, chatId, `⚠️ ${err.message}`).catch(() => undefined);
    });
  }

  async function poll(ctx: ConnectorCtx) {
    let offset = 0;
    while (!stopped) {
      try {
        abort = new AbortController();
        const updates = await api<TgUpdate[]>(ctx, 'getUpdates', { offset, timeout: opts.pollTimeoutSec ?? 25, allowed_updates: ['message', 'callback_query'] }, abort.signal, ((opts.pollTimeoutSec ?? 25) + 10) * 1000);
        lastError = null;
        // Si el servidor devuelve al instante (sin long polling), no saturar el bucle.
        if (!updates.length) await new Promise((r) => setTimeout(r, 250));
        for (const u of updates) {
          offset = u.update_id + 1;
          if (u.message) await onMessage(ctx, u.message);
          else if (u.callback_query) await onButton(ctx, u.callback_query);
        }
      } catch (err) {
        if (stopped) break;
        lastError = (err as Error).message;
        ctx.log('recibir', 'error', lastError);
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
  }

  return {
    id: 'telegram',
    name: 'Telegram',
    description: 'Habla con JARVIS desde Telegram (texto o voz), recibe avisos y aprueba con un botón. Usa un bot propio creado con @BotFather.',
    official: true,
    docsUrl: 'https://core.telegram.org/bots/tutorial',
    fields: [
      { key: 'botToken', label: 'Token del bot', secret: true, required: true, placeholder: '123456:ABC…', help: 'Créalo en Telegram con @BotFather → /newbot.' },
      { key: 'ownerChatId', label: 'Chat autorizado', secret: false, required: false, help: 'Escribe a tu bot y autoriza tu chat desde aquí. Solo ese chat puede dar órdenes.' },
    ],
    async test(ctx) {
      const me = await api<{ username: string }>(ctx, 'getMe');
      bot = me.username;
      return { ok: true, detail: `Bot @${me.username} conectado` };
    },
    async start(ctx) {
      stopped = false;
      if (!bot) await this.test(ctx).catch(() => undefined);
      const quiet = (what: string, p: Promise<unknown>) => void p.catch((err: Error) => ctx.log(what, 'error', err.message));
      unsub = [
        ctx.bus.on('approval.requested', (a) => quiet('confirmación', askApproval(ctx, a))),
        ctx.bus.on('approval.resolved', (a) => quiet('confirmación', closeCard(ctx, a))),
        ctx.bus.on('notification', (n) => {
          const o = owner(ctx);
          if (o && !ctx.hub.holds(n.source) && ctx.hub.wants(notifyType(n.source))) quiet('aviso', send(ctx, o.chatId, `🔔 ${n.title}${n.body ? `\n${n.body}` : ''}`));
        }),
      ];
      // Menú de órdenes de Telegram (si falla, funcionan igual escribiéndolas).
      void api(ctx, 'setMyCommands', { commands: MENU }).catch(() => undefined);
      loop = poll(ctx);
    },
    async stop() {
      stopped = true;
      for (const u of unsub.splice(0)) u();
      cards.clear();
      levels.clear();
      abort?.abort();
      await loop?.catch(() => undefined);
      loop = null;
    },
    status: (ctx) => ({ bot, listening: !stopped, pendingChats: [...pending.values()], lastError, needsReauthorize: !!ctx.get('ownerChatId') && !owner(ctx) }),
    actions: {
      async authorize(ctx, body) {
        const chatId = z.string().regex(/^-?\d{1,20}$/).parse(String(body.chatId));
        const userId = pending.get(chatId)?.userId ?? (chatId.startsWith('-') ? null : chatId);
        if (!userId) throw new Error('En un grupo, escribe antes a tu bot desde tu cuenta: solo te obedecerá a ti');
        ctx.set('ownerChatId', chatId);
        ctx.set('ownerUserId', userId);
        pending.delete(chatId);
        await send(ctx, chatId, '✅ Chat autorizado. Ya puedes hablar con JARVIS por aquí.');
        return { ownerChatId: chatId };
      },
    },
    tools: (ctx) => [
      defineTool({
        name: 'telegram.send',
        description: 'Envía un mensaje de Telegram al usuario (solo a su chat autorizado). Útil para avisos.',
        parameters: z.object({ text: z.string().min(1).max(8000) }),
        permissions: ['connector.telegram.send'],
        risk: 'medium',
        sideEffects: true,
        risks: ['Envía un mensaje a tu chat de Telegram'],
        returns: 'Confirmación del envío.',
        async execute({ text }) {
          const chatId = ctx.get('ownerChatId');
          if (!chatId) throw new Error('No hay chat autorizado: escribe a tu bot y autorízalo en Conectores');
          await send(ctx, chatId, text);
          return { sent: true };
        },
      }),
    ],
  };
}
