import { z } from 'zod';

// ───────────────────────── Estado central, bloqueo y activación (2.0) ─────────────────────────

export const SYSTEM_STATES = ['SLEEPING', 'LISTENING', 'LOCKED', 'AUTHENTICATING', 'READY', 'THINKING', 'WORKING', 'WAITING', 'ERROR', 'MAINTENANCE'] as const;
export type SystemState = (typeof SYSTEM_STATES)[number];
export const SYSTEM_STATE_LABEL: Record<SystemState, string> = {
  SLEEPING: 'En reposo', LISTENING: 'Escuchándote', LOCKED: 'Bloqueado', AUTHENTICATING: 'Comprobando quién eres', READY: 'Preparado',
  THINKING: 'Pensando', WORKING: 'Trabajando', WAITING: 'Espera tu confirmación', ERROR: 'Ha habido un error', MAINTENANCE: 'En mantenimiento',
};
export type SystemEvent = 'sound' | 'open' | 'auth_start' | 'auth_ok' | 'auth_fail' | 'timeout' | 'lock' | 'sleep' | 'listen' | 'think' | 'work' | 'wait' | 'done' | 'error' | 'recover' | 'maintenance_on' | 'maintenance_off' | 'unprotected';
export interface SystemStateEntry { id: number; ts: string; from: SystemState; to: SystemState; event: SystemEvent; detail: string }
export interface SystemStateView { state: SystemState; since: string; log: SystemStateEntry[] }

export type UnlockMethod = 'pin' | 'passkey' | 'touchid';
export const LockSettings = z.object({
  /** Minutos sin actividad antes de bloquear (0 = no bloquear solo). */
  autoLockMin: z.number().int().min(0).max(720).default(10),
  /** Segundos que la pantalla de desbloqueo espera antes de volver al reposo. */
  standbySec: z.number().int().min(10).max(300).default(30),
  /** Conectores que se apagan con la parada de emergencia. */
  emergencyConnectors: z.array(z.string().max(40)).max(40).default([]),
});
export type LockSettings = z.infer<typeof LockSettings>;
export interface LockSession { id: string; method: UnlockMethod; device: string; createdAt: string; lastSeenAt: string; current: boolean }
export interface PasskeyInfo { id: string; name: string; rpId: string; createdAt: string; lastUsedAt: string | null }
export interface AccessEntry { id: number; ts: string; kind: string; outcome: 'ok' | 'fail' | 'info'; detail: string }
/** Lo que puede saber una pantalla bloqueada: nada personal. */
export interface LockPublic { enabled: boolean; unlocked: boolean; passkeys: boolean; state: SystemState; standbySec: number; retryInSec: number }
export interface LockStatus extends LockPublic { settings: LockSettings; sessions: LockSession[]; passkeyList: PasskeyInfo[] }

export const LockSecret = z.string().max(200);
export const PasskeyRegisterRequest = z.object({
  name: z.string().trim().min(1).max(60), challenge: z.string().max(200), id: z.string().max(1400),
  clientDataJSON: z.string().max(8000), authenticatorData: z.string().max(8000), publicKey: z.string().max(8000), algorithm: z.number().int(),
}).strict();
export const PasskeyLoginRequest = z.object({
  challenge: z.string().max(200), id: z.string().max(1400), clientDataJSON: z.string().max(8000), authenticatorData: z.string().max(8000), signature: z.string().max(8000),
}).strict();

// ───────────────────────── Niveles de permiso por agente ─────────────────────────

export const PERMISSION_LEVELS = [1, 2, 3, 4, 5] as const;
export type PermissionLevel = (typeof PERMISSION_LEVELS)[number];
export const PERMISSION_LEVEL_LABEL: Record<PermissionLevel, string> = {
  1: 'Solo lectura', 2: 'Lectura y análisis', 3: 'Creación de borradores', 4: 'Ejecución con confirmación', 5: 'Ejecución automática limitada',
};

// ───────────────────────── Autoevaluación de tareas ─────────────────────────

export interface EvaluationCheck { id: string; label: string; ok: boolean | null; detail: string }
export interface TaskEvaluation { score: number; checks: EvaluationCheck[]; at: string }

// ───────────────────────── Vigilancia de aplicaciones ─────────────────────────

export const WatchInput = z.object({ name: z.string().trim().min(1).max(80), url: z.string().trim().url().max(300).regex(/^https?:\/\//, 'La dirección debe empezar por http:// o https://') }).strict();
export interface WatchTarget {
  id: string; name: string; url: string; own: boolean; enabled: boolean;
  /** null = aún sin comprobar. */
  up: boolean | null; status: number | null; ms: number | null; detail: string; checkedAt: string | null; downSince: string | null;
  /** Disponibilidad de los últimos 7 días (0-1); null si no hay comprobaciones. */
  uptime: number | null; checks: number;
}

// ───────────────────────── Planes ─────────────────────────

export const PlanStepInput = z.object({
  title: z.string().trim().min(1).max(160), phase: z.string().trim().max(80).default(''), priority: z.enum(['high', 'normal', 'low']).default('normal'),
  dependsOn: z.array(z.number().int().min(1).max(60)).max(20).default([]), dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
});
export const PlanInput = z.object({ title: z.string().trim().min(1).max(160), goal: z.string().trim().max(1000).default(''), project: z.string().trim().max(120).nullish(), steps: z.array(PlanStepInput).min(1).max(60) }).strict();
export type PlanInput = z.input<typeof PlanInput>;
export type PlanStepStatus = 'pending' | 'doing' | 'done' | 'cancelled';
export interface PlanStep { id: string; index: number; title: string; phase: string; priority: 'high' | 'normal' | 'low'; status: PlanStepStatus; dependsOn: number[]; dueDate: string | null; blocked: boolean }
export interface PlanView { id: string; title: string; goal: string; project: string | null; status: 'active' | 'done' | 'cancelled'; progress: number; steps: PlanStep[]; createdAt: string; updatedAt: string }

// ───────────────────────── Finanzas de la empresa ─────────────────────────

export const LedgerInput = z.object({
  kind: z.enum(['income', 'expense']), amount: z.number().positive().max(10_000_000), concept: z.string().trim().min(1).max(160),
  category: z.string().trim().max(60).default(''), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), project: z.string().trim().max(120).nullish(),
  /** Se repite cada mes o cada año (solo se cuenta; JARVIS no paga nada). */
  recurring: z.enum(['monthly', 'yearly']).nullish(),
}).strict();
export type LedgerInput = z.input<typeof LedgerInput>;
export interface LedgerEntry { id: string; kind: 'income' | 'expense'; amount: number; concept: string; category: string; date: string; project: string | null; recurring: 'monthly' | 'yearly' | null; source: string; createdAt: string }
export interface LedgerSummary {
  month: string; income: number; expense: number; balance: number; yearIncome: number; yearExpense: number;
  /** Gasto fijo al mes (los anuales, divididos entre 12). */
  recurringMonthly: number; byCategory: { category: string; amount: number; budget: number | null }[]; months: { month: string; income: number; expense: number }[]; entries: number;
}

// ───────────────────────── Informes y rutinas ─────────────────────────

export const ROUTINES = ['buenos_dias', 'pf_digital', 'noche', 'mantenimiento', 'semanal'] as const;
export type RoutineId = (typeof ROUTINES)[number];
export const ROUTINE_LABEL: Record<RoutineId, string> = { buenos_dias: 'Buenos días', pf_digital: 'PF Digital', noche: 'Noche', mantenimiento: 'Mantenimiento', semanal: 'Informe semanal' };

// ───────────────────────── Mi cerebro (JARVIS Knowledge Core) ─────────────────────────

export const BRAIN_MODULES = ['personal', 'preference', 'business', 'project', 'client', 'finance', 'goal', 'timeline', 'conversation', 'relationship'] as const;
export const BrainModule = z.enum(BRAIN_MODULES);
export type BrainModule = z.infer<typeof BrainModule>;
export const BRAIN_MODULE_LABEL: Record<BrainModule, string> = {
  personal: 'Perfil', preference: 'Preferencias', business: 'Empresa', project: 'Proyectos', client: 'Clientes', finance: 'Finanzas', goal: 'Objetivos',
  timeline: 'Cronología', conversation: 'Conversaciones', relationship: 'Relaciones',
};
export const BrainLifecycle = z.enum(['active', 'historic', 'pending']);
export type BrainLifecycle = z.infer<typeof BrainLifecycle>;
export const BRAIN_LIFECYCLE_LABEL: Record<BrainLifecycle, string> = { active: 'Activo', historic: 'Histórico', pending: 'Pendiente de aclarar' };
export const BrainPrivacy = z.enum(['normal', 'private']);
export type BrainPrivacy = z.infer<typeof BrainPrivacy>;

export const BrainInput = z.object({
  module: BrainModule, title: z.string().trim().min(1).max(200), content: z.string().trim().min(1).max(20_000), subcategory: z.string().trim().max(60).default(''),
  /** De quién o de qué trata: un proyecto, un cliente… */
  entity: z.string().trim().max(120).nullish(),
  /** Identidad del dato («precio:web»): solo puede haber uno activo; el nuevo pasa al histórico al anterior. */
  slot: z.string().trim().max(120).nullish(),
  importance: z.number().int().min(1).max(5).default(3), confidence: z.number().min(0).max(1).default(1), lifecycle: BrainLifecycle.default('active'), privacy: BrainPrivacy.optional(),
  /** Qué falta por aclarar (solo si está pendiente). */
  question: z.string().trim().max(300).nullish(), tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
}).strict();
export type BrainInput = z.input<typeof BrainInput>;
export const BrainPatch = z.object({
  module: BrainModule, title: z.string().trim().min(1).max(200), content: z.string().trim().min(1).max(20_000), subcategory: z.string().trim().max(60), entity: z.string().trim().max(120).nullable(),
  importance: z.number().int().min(1).max(5), confidence: z.number().min(0).max(1), lifecycle: BrainLifecycle, privacy: BrainPrivacy, question: z.string().trim().max(300).nullable(), tags: z.array(z.string().trim().min(1).max(40)).max(20),
}).partial().strict();
export type BrainPatch = z.infer<typeof BrainPatch>;

export interface BrainItem {
  id: string; module: BrainModule; title: string; content: string; subcategory: string; entity: string | null; slot: string | null; importance: number; confidence: number;
  lifecycle: BrainLifecycle; privacy: BrainPrivacy; question: string | null; tags: string[]; source: string; createdAt: string; updatedAt: string;
}
export interface BrainHistoryEntry { id: number; ts: string; by: string; action: string; note: string; before: Partial<BrainItem> | null }
export interface BrainDetail { item: BrainItem; history: BrainHistoryEntry[]; related: { item: BrainItem; relation: string }[] }
export interface BrainListQuery { q?: string; module?: BrainModule; lifecycle?: BrainLifecycle | 'all'; entity?: string; from?: string; to?: string; limit?: number }
export interface BrainOverview {
  total: number; byModule: Record<BrainModule, number>; pending: number; historic: number; private: number; duplicates: number;
  conflicts: { slot: string; items: BrainItem[] }[]; lastChange: string | null; suggestions: string[];
}
export interface BrainMap { nodes: { id: string; label: string; kind: 'me' | 'module' | 'entity' | 'item'; module: BrainModule | null; weight: number }[]; edges: { from: string; to: string; relation: string }[] }
export interface BrainAccessEntry { id: number; ts: string; by: string; action: string; count: number; detail: string }
/** Formato del archivo de exportar e importar. */
export const BrainFile = z.object({ format: z.literal('jarvis-cerebro'), version: z.literal(1), exportedAt: z.string().max(40).optional(), items: z.array(BrainInput.extend({ source: z.string().max(200).optional(), createdAt: z.string().max(40).optional() })).max(5000) });
export type BrainFile = z.input<typeof BrainFile>;
export interface BrainImportResult { added: number; updated: number; skipped: number; pending: number }

// ───────────────────────── Visión ─────────────────────────

export const VisionRequest = z.object({
  /** Imagen en base64, sin el prefijo data:. */
  data: z.string().min(20).max(9_000_000), mediaType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/gif']), question: z.string().trim().max(1000).default(''),
}).strict();
export type VisionRequest = z.input<typeof VisionRequest>;
export interface VisionResult { text: string; model: string; costUsd: number; suggestedAgent: string | null }
