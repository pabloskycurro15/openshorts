import type { PermissionLevel } from '@jarvis/shared';
import type { ToolDefinition } from '../tools/registry';
import { scopeMatches, type Grant } from '../security/permissions';
import { allowsTool, type AgentDef } from './definitions';

/** Solo preparan algo dentro de JARVIS o en local para que lo revises: no salen hacia fuera ni cambian lo que ya hay. */
const DRAFTS = [/^tasks\.(create|update)$/, /^memory\.save$/, /\.draft$/, /^automations\.propose$/, /^fs\.(create_file|make_dir)$/, /^builder\.copy$/, /^video\.(subtitle|cut|convert|render)/];
export const isDraft = (name: string) => DRAFTS.some((r) => r.test(name));

/** Nivel real según lo que puede usar y lo que el usuario le ha concedido. */
export function naturalLevel(def: AgentDef, tools: ToolDefinition[], grants: Grant[]): PermissionLevel {
  const mine = tools.filter((t) => t.sideEffects && !t.userOnly && allowsTool(def, t.name) && !['tasks.create', 'tasks.update', 'tasks.list'].includes(t.name));
  if (!mine.length) return 2;
  if (mine.every((t) => isDraft(t.name))) return 3;
  // Lo de riesgo alto pregunta siempre: solo es «automática» si algo de menos riesgo ya está concedido.
  const auto = mine.some((t) => (t.risk === 'low' || t.risk === 'medium') && !isDraft(t.name)
    && (Array.isArray(t.permissions) ? t.permissions.length > 0 && t.permissions.every((s) => grants.some((g) => g.mode === 'allow' && scopeMatches(g.scope, s))) : false));
  return auto ? 5 : 4;
}

/** Lo que un tope de nivel hace con una herramienta. */
export function levelGate(level: PermissionLevel | null, tool: ToolDefinition): { deny?: string; ask?: string } {
  if (!level || level === 5) return {};
  if (level === 1 && (tool.sideEffects || tool.risk !== 'low')) return { deny: 'Este agente está en «Solo lectura» (Agentes → nivel)' };
  if (!tool.sideEffects) return {};
  if (level === 2) return { deny: 'Este agente está en «Lectura y análisis»: no puede cambiar nada (Agentes → nivel)' };
  if (level === 3) return isDraft(tool.name) ? {} : { deny: 'Este agente solo puede crear borradores (Agentes → nivel)' };
  return { ask: 'Este agente pregunta antes de cada acción (Agentes → nivel)' };
}
