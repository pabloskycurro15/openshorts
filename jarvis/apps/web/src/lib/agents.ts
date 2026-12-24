import {
  Activity, BrainCircuit, ClipboardList, Eye, Hammer, LifeBuoy, ListTree, AppWindow, BarChart3, Bot, Briefcase, Building2, CalendarHeart, ChefHat, Code2, Cpu, FileText, GraduationCap, House, Lightbulb, PlugZap, Search,
  ShieldCheck, ShoppingCart, Sparkles, UserRound, UsersRound, Wallet, Workflow, Wrench, CalendarCheck, type LucideIcon,
} from 'lucide-react';
import type { AgentPresence, TaskPriority, TaskState, TaskStatus } from '@jarvis/shared';

type Tone = 'accent' | 'ok' | 'warn' | 'danger' | 'muted';

const ICONS: Record<string, LucideIcon> = {
  investigador: Search, programador: Code2, documental: FileText, productividad: CalendarCheck, analista: BarChart3, sistema: Cpu, automatizacion: Workflow, integraciones: PlugZap,
  hogar: House, compras: ShoppingCart, cocina: ChefHat, mantenimiento: Wrench, familia: CalendarHeart, casa_inteligente: Lightbulb, finanzas_hogar: Wallet, asistente_personal: UserRound,
  supervisor: ShieldCheck, citypulse: Building2, pf_business: Briefcase, equipo_pf: UsersRound, boveda: AppWindow, orbita: GraduationCap, coordinador: Sparkles, jarvis: Sparkles,
  monitor: Activity, recuperacion: LifeBuoy, planificador: ListTree, finanzas: Wallet, informes: ClipboardList, constructor_apps: Hammer, vision: Eye, conocimiento: BrainCircuit,
};
// hasOwn: un id como «constructor» no debe encontrar lo que JavaScript trae de serie en todo objeto.
export const agentIcon = (id: string): LucideIcon => (Object.hasOwn(ICONS, id) ? ICONS[id]! : Bot);

export const PRESENCE_TONE: Record<AgentPresence, Tone> = { available: 'ok', working: 'accent', collaborating: 'accent', reviewing: 'accent', waiting: 'warn', error: 'danger' };
/** Estados en los que el agente está haciendo algo de verdad ahora mismo. */
export const isLive = (p: AgentPresence) => p === 'working' || p === 'collaborating' || p === 'reviewing';

export const STATUS_LABEL: Record<TaskStatus, [string, Tone]> = {
  pending: ['Pendiente', 'muted'], planning: ['Planificando', 'accent'], running: ['En marcha', 'accent'], waiting: ['En espera', 'warn'], reviewing: ['Revisando', 'accent'],
  approval_required: ['Espera tu permiso', 'warn'], done: ['Terminada', 'ok'], failed: ['Fallida', 'danger'], cancelled: ['Cancelada', 'muted'],
};
export const STATE_TONE: Record<TaskState, [string, Tone]> = {
  PENDING: STATUS_LABEL.pending, PLANNING: STATUS_LABEL.planning, RUNNING: STATUS_LABEL.running, WAITING: STATUS_LABEL.waiting, REVIEWING: STATUS_LABEL.reviewing,
  APPROVAL_REQUIRED: STATUS_LABEL.approval_required, COMPLETED: STATUS_LABEL.done, FAILED: STATUS_LABEL.failed, CANCELLED: STATUS_LABEL.cancelled,
};
export const PRIORITY_LABEL: Record<TaskPriority, string> = { high: 'Alta', normal: 'Normal', low: 'Baja' };
export const DIVISION_LABEL: Record<string, string> = { pf: 'PF', home: 'Hogar', both: 'PF + Hogar', general: 'General', core: 'Núcleo' };
