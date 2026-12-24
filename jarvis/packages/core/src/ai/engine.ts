import type { ChatEvent, Principal } from '@jarvis/shared';
import type { EventBus } from '../kernel/events';
import type { Logger } from '../kernel/logger';
import type { AuditLog } from '../security/audit';
import type { ToolRegistry } from '../tools/registry';
import type { Budget } from './budget';
import type { ConversationStore } from './conversations';
import { ProviderError, type ChatMessage } from './provider';
import { runAgentLoop } from './loop';
import type { Plan } from './service';
import { SYSTEM_PROMPT } from './prompt';
import { NO_PRIVATE_MODEL } from '../home/access';

const HIDDEN = '[Mensaje sobre datos personales resuelto en Mi cerebro, sin IA. No se comparte.]';
/** El historial que sale hacia un modelo: lo privado que resolvió Mi cerebro va tapado. */
const shareable = (l: ChatMessage[]): ChatMessage[] => l.map((m) => (m.raw?.provider === 'brain' ? { role: m.role, content: [{ type: 'text', text: HIDDEN }] } : m));

/** Identidad con la que el asistente invoca herramientas. Nunca es el usuario. */
export const JARVIS_PRINCIPAL: Principal = { kind: 'agent', id: 'jarvis' };
export const MAX_STEPS = 15;

export class ConversationBusyError extends Error {}

export interface EngineDeps {
  store: ConversationStore;
  budget: Budget;
  tools: ToolRegistry;
  audit: AuditLog;
  bus: EventBus;
  logger: Logger;
  /** Plan del repartidor: candidatos ordenados (o un único modelo fijado por el usuario). */
  plan: (message: string, o?: { noFree?: boolean }) => Plan;
  /** Mi cerebro: contesta o guarda en local lo que entiende con claridad (null = que siga la IA). */
  brain?: (message: string, channel: string, key: string) => Promise<{ text: string; private: boolean; empty?: boolean } | null>;
  /** La conversación nueva ya tiene id: la pregunta pendiente se muda con ella. */
  brainMoved?: (from: string, to: string) => void;
  /** Jarvis Home: ¿este mensaje debe quedar fuera de los modelos gratuitos? Texto de sistema adicional. */
  home?: { isPrivate: (message: string) => boolean; prompt: () => string };
  markUnavailable: (c: { provider: string; model: string }) => void;
  /** Búsqueda web activada por el usuario (null = desactivada). */
  webSearch: () => { maxUses: number } | null;
}

/**
 * Motor de conversación: bucle de turnos con uso de herramientas.
 * - Cada llamada al modelo pasa antes por el control de presupuesto.
 * - Cada herramienta pasa por ToolRegistry (validación, permisos, confirmación, auditoría).
 * - El historial es de solo inserción y siempre válido: todo tool_use recibe su tool_result.
 */
export class ChatEngine {
  private active = new Map<string, AbortController>();

  constructor(private d: EngineDeps) {}

  /** Conecta Mi cerebro (se crea después que el motor). */
  useBrain(brain: NonNullable<EngineDeps['brain']>, moved: NonNullable<EngineDeps['brainMoved']>) { this.d.brain = brain; this.d.brainMoved = moved; }

  activeConversations(): string[] {
    return [...this.active.keys()];
  }

  stop(conversationId: string): boolean {
    const c = this.active.get(conversationId);
    c?.abort();
    return !!c;
  }

  stopAll(): number {
    for (const c of this.active.values()) c.abort();
    return this.active.size;
  }

  /** Respuesta de Mi cerebro: queda en la conversación, pero lo privado va marcado para no salir de aquí. */
  private local(input: { conversationId?: string; message: string }, channel: string, r: { text: string; private: boolean }, emit: (e: ChatEvent) => void) {
    const { store, bus } = this.d;
    if (input.conversationId && !store.exists(input.conversationId)) throw new Error('Conversación inexistente');
    const conv = input.conversationId ? store.get(input.conversationId)! : store.create(input.message.replace(/\s+/g, ' ').trim().slice(0, 60));
    // Un «sí» en una conversación recién creada debe encontrar su pregunta.
    if (!input.conversationId) this.d.brainMoved?.(`${channel}:nueva`, `${channel}:${conv.id}`);
    const raw = r.private ? { provider: 'brain', blocks: [] } : null;
    emit({ type: 'start', conversationId: conv.id, title: conv.title });
    store.append(conv.id, { role: 'user', content: [{ type: 'text', text: input.message }], raw });
    store.append(conv.id, { role: 'assistant', content: [{ type: 'text', text: r.text }], raw });
    bus.emit('assistant.state', { state: 'speaking' });
    emit({ type: 'text', delta: r.text });
    emit({ type: 'message_end' });
    bus.emit('assistant.state', { state: 'idle' });
    emit({ type: 'done', stopReason: 'end_turn' });
  }

  async run(input: { conversationId?: string; message: string; approvalWaitMs?: number; channel?: string }, emit: (e: ChatEvent) => void, outerSignal?: AbortSignal): Promise<void> {
    const { store, bus } = this.d;
    if (input.conversationId && this.active.has(input.conversationId)) throw new ConversationBusyError('Esta conversación ya está respondiendo');
    const channel = input.channel ?? 'app';
    const local = channel === 'phone' ? null : await this.d.brain?.(input.message, channel, `${channel}:${input.conversationId ?? 'nueva'}`);
    if (local && !(local.empty && this.d.plan(input.message).candidates.length)) return this.local(input, channel, local, emit);
    // Una conversación que ya ha consultado datos del hogar sigue fuera del nivel gratuito.
    const noFree = !!this.d.home?.isPrivate(input.message) || (!!input.conversationId && store.exists(input.conversationId)
      && store.history(input.conversationId).some((m) => m.content.some((c) => c.type === 'tool_use' && this.d.tools.isPrivateCall(c.name, c.input))));
    const plan = this.d.plan(input.message, { noFree });
    if (!plan.candidates.length) {
      emit({ type: 'error', message: noFree && this.d.plan(input.message).candidates.length ? NO_PRIVATE_MODEL : plan.decision?.sensitive && plan.auto
        ? 'Tu mensaje parece contener datos sensibles y no lo envío al Gemini gratuito (Google puede usar esos datos para mejorar sus modelos). Añade una clave de pago (Anthropic u OpenAI) o quita los datos sensibles.'
        : plan.auto || !input.message
          ? 'El cerebro no está configurado: añade al menos una clave (Anthropic, OpenAI o Gemini) en Configuración.'
          : 'El modelo elegido no tiene clave configurada. Añádela en Configuración o elige «Automático».' });
      emit({ type: 'done', stopReason: 'not_configured' });
      return;
    }
    if (input.conversationId && this.active.has(input.conversationId)) throw new ConversationBusyError('Esta conversación ya está respondiendo');
    if (input.conversationId && !store.exists(input.conversationId)) throw new Error('Conversación inexistente');

    const conv = input.conversationId ? store.get(input.conversationId)! : store.create(input.message.replace(/\s+/g, ' ').trim().slice(0, 60));
    const ctrl = new AbortController();
    const onOuterAbort = () => ctrl.abort();
    outerSignal?.addEventListener('abort', onOuterAbort);
    this.active.set(conv.id, ctrl);
    emit({ type: 'start', conversationId: conv.id, title: conv.title });

    store.append(conv.id, { role: 'user', content: [{ type: 'text', text: input.message }] });
    let finalState: 'idle' | 'error' = 'idle';
    let stopReason: string;

    try {
      const r = await runAgentLoop(this.d, {
        plan,
        principal: JARVIS_PRINCIPAL,
        system: SYSTEM_PROMPT + (this.d.home?.prompt() ?? ''),
        allowTool: (name) => { const t = this.d.tools.get(name); return !t?.agentOnly && !t?.userOnly; },
        history: { get: () => shareable(store.history(conv.id)), append: (m) => { store.append(conv.id, m); } },
        usageTag: conv.id,
        emit,
        signal: ctrl.signal,
        maxSteps: MAX_STEPS,
        webSearch: this.d.webSearch(),
        context: { lastUserText: input.message, conversationId: conv.id },
        visualState: true,
        approvalWaitMs: input.approvalWaitMs,
      });
      stopReason = r.stopReason;
    } catch (err) {
      if (ctrl.signal.aborted) {
        stopReason = 'cancelled';
      } else {
        finalState = 'error';
        stopReason = 'error';
        const message = err instanceof ProviderError ? err.message : 'Error inesperado al generar la respuesta.';
        this.d.logger.error({ err }, 'Fallo en el turno de conversación');
        emit({ type: 'error', message });
      }
    } finally {
      this.active.delete(conv.id);
      outerSignal?.removeEventListener('abort', onOuterAbort);
      bus.emit('assistant.state', { state: finalState });
      if (finalState === 'error') setTimeout(() => bus.emit('assistant.state', { state: 'idle' }), 4000).unref();
    }
    emit({ type: 'done', stopReason });
  }
}
