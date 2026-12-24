import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { ApprovalRequest, Principal, RiskLevel, ToolDescriptor, ToolResult } from '@jarvis/shared';
import type { Database } from '../storage/db';
import type { EventBus } from '../kernel/events';
import type { PermissionEngine } from '../security/permissions';
import type { AuditLog } from '../security/audit';

export interface ToolContext {
  principal: Principal;
  signal: AbortSignal;
  /** Contexto de la conversación (lo aporta el motor, no el modelo). */
  context?: { lastUserText?: string; conversationId?: string };
}

/** Definición de una herramienta. Toda acción de JARVIS sobre el mundo pasa por aquí. */
export interface ToolDefinition<S extends z.ZodType = z.ZodType> {
  name: string;
  description: string;
  parameters: S;
  /** Ámbitos necesarios; pueden depender de los argumentos (p. ej. la ruta). */
  permissions: string[] | ((args: z.infer<S>, principal: Principal) => string[]);
  risk: RiskLevel;
  /** true si modifica algo fuera de JARVIS (archivos, mensajes, procesos...). */
  sideEffects: boolean;
  /** Riesgos concretos, mostrados al usuario al pedir confirmación. */
  risks: string[];
  /** Qué devuelve, en lenguaje natural. */
  returns: string;
  /**
   * Ámbitos que se conceden con «Aprobar siempre» (por defecto, los mismos que pide).
   * Permite conceder una carpeta entera en lugar de un archivo concreto.
   */
  grantScopes?: (args: z.infer<S>) => string[];
  /** Datos del hogar: los agentes de la empresa no pueden usarla (ver agents/division.ts). */
  space?: 'home';
  /** Acción doméstica sensible: siempre se pregunta y la aprueba un adulto con su PIN. */
  adult?: (args: z.infer<S>) => boolean;
  /** Solo la usa la persona desde la interfaz; no se ofrece a la IA. */
  userOnly?: boolean;
  /** Detalle para los agentes especializados: no se ofrece en la conversación (ahorra contexto). */
  agentOnly?: boolean;
  /** Devuelve contenido escrito por otros (correos, webs, archivos, apps): se entrega a la IA marcado como datos, no como órdenes. */
  external?: boolean;
  /** Si devuelve false, la herramienta no se ofrece ni se puede usar (p. ej. conector desactivado). */
  available?: () => boolean;
  execute(args: z.infer<S>, ctx: ToolContext): Promise<unknown> | unknown;
}

export function defineTool<S extends z.ZodType>(def: ToolDefinition<S>): ToolDefinition<S> {
  return def;
}

interface PendingCall {
  tool: ToolDefinition;
  args: unknown;
  scopes: string[];
  adult: boolean;
  context?: ToolContext['context'];
  principal: Principal;
  timer: NodeJS.Timeout;
}

export interface InvokeOptions {
  signal?: AbortSignal;
  /** El usuario está presente y puede confirmar (conversación). Ver PermissionEngine. */
  interactive?: boolean;
  context?: ToolContext['context'];
}

export type ApprovalDecision = 'approved' | 'approved_always' | 'denied';

type ApprovalRow = {
  id: string; principal_kind: Principal['kind']; principal_id: string; tool: string; args: string; scopes: string;
  risk: RiskLevel; reason: string; status: ApprovalRequest['status']; created_at: string; resolved_at: string | null; adult: number;
};

const toApproval = (r: ApprovalRow): ApprovalRequest => ({
  id: r.id,
  principal: { kind: r.principal_kind, id: r.principal_id },
  tool: r.tool,
  args: JSON.parse(r.args) as unknown,
  scopes: JSON.parse(r.scopes) as string[],
  risk: r.risk,
  reason: r.reason,
  status: r.status,
  createdAt: r.created_at,
  resolvedAt: r.resolved_at,
  ...(r.adult ? { requiresAdult: true } : {}),
});

/**
 * Registro de herramientas con validación de argumentos, comprobación de permisos,
 * cola de aprobaciones y auditoría. Ni la IA ni los agentes llaman a código
 * directamente: siempre invocan una herramienta registrada a través de invoke().
 */
export class ToolRegistry {
  private tools = new Map<string, ToolDefinition>();
  private pending = new Map<string, PendingCall>();
  private results = new Map<string, ToolResult>();
  private waiters = new Map<string, ((r: ToolResult) => void)[]>();
  /** Aprobaciones ya decididas cuya ejecución aún no ha terminado. */
  private inflight = new Set<string>();
  /** Barrera entre divisiones: devuelve el motivo si el principal no puede usar la herramienta. */
  guard: (principal: Principal, tool: ToolDefinition) => string | null = () => null;
  /** Tope de nivel que el usuario ha puesto a un agente (ver agents/levels.ts). */
  cap: (principal: Principal, tool: ToolDefinition) => { deny?: string; ask?: string } = () => ({});
  /** ¿Los datos del hogar deben quedarse fuera del nivel gratuito de Google? (ver ai/loop.ts) */
  homePrivate: () => boolean = () => false;
  /** ¿Esta llamada mueve datos del hogar que no deben pasar por un modelo gratuito? */
  isPrivateCall(name: string, input: unknown): boolean {
    const a = (input ?? {}) as { division?: unknown; space?: unknown; includePersonal?: unknown; includePrivate?: unknown };
    // Lo privado del usuario y sus cuentas tampoco pasan por un modelo gratuito que entrene con ello.
    if ((name.startsWith('memory.') && a.includePersonal === true) || (name.startsWith('brain.') && a.includePrivate === true) || name.startsWith('finance.') || name.startsWith('pfbusiness.')) return true;
    if (!this.homePrivate()) return false;
    return this.tools.get(name)?.space === 'home' || (name.startsWith('tasks.') && a.division !== 'pf') || (name.startsWith('memory.') && a.space === 'home');
  }
  /** Verifica el PIN del adulto responsable (lanza si no es válido). Sin configurar, nada sensible se aprueba. */
  verifyAdult: (pin: string | undefined) => void = () => { throw new Error('Sin verificación de adulto configurada'); };

  constructor(
    private db: Database,
    private permissions: PermissionEngine,
    private audit: AuditLog,
    private bus: EventBus,
    private approvalTtlMs = 10 * 60_000,
  ) {
    // Las llamadas pendientes viven en memoria: tras un reinicio ya no se pueden ejecutar.
    this.db.prepare(`UPDATE approvals SET status = 'expired', resolved_at = ? WHERE status = 'pending'`).run(new Date().toISOString());
  }

  register(def: ToolDefinition): void {
    if (!/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/.test(def.name)) throw new Error(`Nombre de herramienta no válido: "${def.name}"`);
    if (this.tools.has(def.name)) throw new Error(`Herramienta duplicada: "${def.name}"`);
    this.tools.set(def.name, def);
  }

  describe(): ToolDescriptor[] {
    return [...this.tools.values()].filter((t) => !t.available || t.available()).map((t) => ({
      name: t.name,
      description: t.description,
      parameters: z.toJSONSchema(t.parameters) as Record<string, unknown>,
      permissions: typeof t.permissions === 'function' ? ['(dinámico según argumentos)'] : t.permissions,
      risk: t.risk,
      sideEffects: t.sideEffects,
      risks: t.risks,
      returns: t.returns,
    }));
  }

  /** Busca una herramienta por nombre (para adaptadores de IA que necesitan su esquema). */
  all(): ToolDefinition[] { return [...this.tools.values()]; }
  get(name: string): ToolDefinition | undefined {
    return this.tools.get(name);
  }

  async invoke(principal: Principal, name: string, rawArgs: unknown, opts: InvokeOptions = {}): Promise<ToolResult> {
    const signal = opts.signal ?? new AbortController().signal;
    const tool = this.tools.get(name);
    if (!tool) return this.finish(principal, name, null, { status: 'error', error: `Herramienta desconocida: ${name}` });
    if (tool.available && !tool.available()) return this.finish(principal, name, null, { status: 'error', error: `«${name}» no está disponible: su conector está desactivado` });

    const barrier = tool.userOnly && principal.kind !== 'user' ? 'Solo el usuario puede hacerlo desde la interfaz' : this.guard(principal, tool);
    if (barrier) return this.finish(principal, name, null, { status: 'denied', reason: barrier });
    const cap = this.cap(principal, tool);
    if (cap.deny) return this.finish(principal, name, null, { status: 'denied', reason: cap.deny });

    const parsed = tool.parameters.safeParse(rawArgs ?? {});
    if (!parsed.success) {
      return this.finish(principal, name, rawArgs, { status: 'error', error: `Argumentos no válidos: ${z.prettifyError(parsed.error)}` });
    }
    const args = parsed.data;
    // Calcular ámbitos puede fallar (p. ej. ruta fuera de las carpetas autorizadas): se rechaza sin preguntar.
    let scopes: string[];
    try {
      scopes = typeof tool.permissions === 'function' ? tool.permissions(args, principal) : tool.permissions;
    } catch (err) {
      return this.finish(principal, name, args, { status: 'error', error: err instanceof Error ? err.message : String(err) });
    }
    const verdict = this.permissions.check({ principal, scopes, risk: tool.risk, sideEffects: tool.sideEffects, interactive: opts.interactive });

    if (verdict.decision === 'deny') return this.finish(principal, name, args, { status: 'denied', reason: verdict.reason });
    const adult = tool.adult?.(args) ?? false;
    if (adult) return this.requestApproval(principal, tool, args, scopes, 'Acción sensible del hogar: la autoriza un adulto responsable con su PIN', opts.context, true);
    if (verdict.decision === 'ask') return this.requestApproval(principal, tool, args, scopes, verdict.reason, opts.context);
    if (cap.ask) return this.requestApproval(principal, tool, args, scopes, cap.ask, opts.context);
    return this.run(principal, tool, args, signal, opts.context);
  }

  listApprovals(status?: ApprovalRequest['status']): ApprovalRequest[] {
    const rows = (status
      ? this.db.prepare('SELECT * FROM approvals WHERE status = ? ORDER BY created_at DESC LIMIT 200').all(status)
      : this.db.prepare('SELECT * FROM approvals ORDER BY created_at DESC LIMIT 200').all()) as ApprovalRow[];
    return rows.map(toApproval);
  }

  getApproval(id: string): (ApprovalRequest & { result: ToolResult | null }) | undefined {
    const row = this.db.prepare('SELECT * FROM approvals WHERE id = ?').get(id) as ApprovalRow | undefined;
    return row ? { ...toApproval(row), result: this.results.get(id) ?? null } : undefined;
  }

  /**
   * Espera a que una aprobación se resuelva (aprobada y ejecutada, denegada o caducada).
   * La usa la conversación para quedarse esperando mientras el usuario decide.
   */
  waitForApproval(id: string): Promise<ToolResult> {
    const done = this.results.get(id);
    if (done) return Promise.resolve(done);
    if (!this.pending.has(id) && !this.inflight.has(id)) return Promise.resolve({ status: 'denied', reason: 'Aprobación inexistente o caducada' });
    return new Promise((resolve) => {
      const list = this.waiters.get(id) ?? [];
      list.push(resolve);
      this.waiters.set(id, list);
    });
  }

  /**
   * Solo el usuario resuelve aprobaciones. Si se aprueba, la herramienta se ejecuta.
   * "approved_always" además concede permanentemente los ámbitos al principal
   * (las operaciones de riesgo alto o crítico seguirán pidiendo confirmación).
   */
  async resolveApproval(by: Principal, id: string, decision: ApprovalDecision, adultPin?: string): Promise<ToolResult> {
    if (by.kind !== 'user') throw new Error('Solo el usuario puede resolver aprobaciones');
    const call = this.pending.get(id);
    if (!call) throw new Error('Aprobación inexistente, ya resuelta o caducada');
    // El PIN se comprueba antes de tocar nada: si falla, la confirmación sigue pendiente.
    if (decision !== 'denied' && call.adult) this.verifyAdult(adultPin);
    clearTimeout(call.timer);
    this.pending.delete(id);
    this.inflight.add(id);
    const approval = this.setApprovalStatus(id, decision === 'denied' ? 'denied' : 'approved');
    this.audit.append({ principal: by, action: `approval.${decision}`, target: call.tool.name, outcome: 'success', details: { approvalId: id } });
    if (decision === 'approved_always' && call.principal.kind !== 'user' && !call.adult) {
      const toGrant = call.tool.grantScopes ? call.tool.grantScopes(call.args) : call.scopes;
      for (const scope of toGrant) this.permissions.grant(by, call.principal, scope, 'allow');
    }
    this.bus.emit('approval.resolved', approval);

    let result: ToolResult;
    if (decision === 'denied') {
      result = this.finish(call.principal, call.tool.name, call.args, { status: 'denied', reason: 'Denegado por el usuario' });
    } else {
      // El bloqueo de emergencia prevalece incluso sobre una aprobación concedida antes.
      if (call.tool.sideEffects && this.permissions.isLockdown()) {
        result = this.finish(call.principal, call.tool.name, call.args, { status: 'denied', reason: 'Modo emergencia activo' });
      } else {
        result = await this.run(call.principal, call.tool, call.args, new AbortController().signal, call.context);
      }
    }
    this.settle(id, result);
    return result;
  }

  private settle(id: string, result: ToolResult) {
    this.inflight.delete(id);
    this.results.set(id, result);
    for (const w of this.waiters.get(id) ?? []) w(result);
    this.waiters.delete(id);
  }

  /** Cancela todas las aprobaciones pendientes (panel de emergencia). */
  expireAllPending(): number {
    const ids = [...this.pending.keys()];
    for (const id of ids) this.expire(id);
    return ids.length;
  }

  private requestApproval(principal: Principal, tool: ToolDefinition, args: unknown, scopes: string[], reason: string, context?: ToolContext['context'], adult = false): ToolResult {
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO approvals (id, principal_kind, principal_id, tool, args, scopes, risk, reason, status, created_at, adult)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
      )
      .run(id, principal.kind, principal.id, tool.name, JSON.stringify(args), JSON.stringify(scopes), tool.risk, reason, new Date().toISOString(), adult ? 1 : 0);
    const timer = setTimeout(() => this.expire(id), this.approvalTtlMs);
    timer.unref();
    this.pending.set(id, { tool, args, scopes, adult, principal, timer, context });
    this.bus.emit('approval.requested', this.getApproval(id)!);
    return this.finish(principal, tool.name, args, { status: 'pending_approval', approvalId: id });
  }

  private expire(id: string) {
    const call = this.pending.get(id);
    if (!call) return;
    clearTimeout(call.timer);
    this.pending.delete(id);
    this.bus.emit('approval.resolved', this.setApprovalStatus(id, 'expired'));
    this.settle(id, { status: 'denied', reason: 'La confirmación caducó o fue cancelada' });
  }

  private setApprovalStatus(id: string, status: ApprovalRequest['status']): ApprovalRequest {
    this.db.prepare('UPDATE approvals SET status = ?, resolved_at = ? WHERE id = ?').run(status, new Date().toISOString(), id);
    return this.getApproval(id)!;
  }

  private async run(principal: Principal, tool: ToolDefinition, args: unknown, signal: AbortSignal, context?: ToolContext['context']): Promise<ToolResult> {
    try {
      const output = await tool.execute(args, { principal, signal, context });
      return this.finish(principal, tool.name, args, { status: 'ok', output });
    } catch (err) {
      return this.finish(principal, tool.name, args, { status: 'error', error: err instanceof Error ? err.message : String(err) });
    }
  }

  private finish(principal: Principal, name: string, args: unknown, result: ToolResult): ToolResult {
    const outcome = ({ ok: 'success', error: 'failure', denied: 'denied', pending_approval: 'pending' } as const)[result.status];
    this.audit.append({
      principal,
      action: 'tool.invoke',
      target: name,
      outcome,
      // Datos del hogar (alergias, gastos, agenda…): en la auditoría solo constan los campos, no su contenido.
      details: { args: (this.tools.get(name)?.space === 'home' || /^(brain|finance)\./.test(name)) && args && typeof args === 'object' ? { campos: Object.keys(args) } : args, ...(result.status === 'ok' ? {} : result) },
    });
    this.bus.emit('tool.invoked', { tool: name, principal, outcome: result.status });
    return result;
  }
}
