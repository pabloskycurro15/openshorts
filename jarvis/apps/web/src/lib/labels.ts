import { levelOf, SCREEN_READS, type AssistantState, type RiskLevel } from '@jarvis/shared';

/** Estados que sabe dibujar el núcleo: los del asistente y los del sistema (bloqueo, espera…). */
export type CoreVisual = AssistantState | 'sleeping' | 'locked' | 'authenticating' | 'waiting' | 'maintenance';

export const STATE_LABEL: Record<CoreVisual, string> = {
  idle: 'En espera',
  listening: 'Escuchando',
  processing: 'Procesando',
  thinking: 'Pensando',
  speaking: 'Respondiendo',
  executing: 'Ejecutando tareas',
  error: 'Error',
  offline: 'Desconectado',
  sleeping: 'En reposo',
  locked: 'Bloqueado',
  authenticating: 'Comprobando quién eres',
  waiting: 'Espera tu confirmación',
  maintenance: 'En mantenimiento',
};

export const RISK_LABEL: Record<RiskLevel, string> = { low: 'Bajo', medium: 'Medio', high: 'Alto', critical: 'Crítico' };

/** Nivel de autorización: 1 permiso, 2 confirmación cada vez, 3 doble confirmación. */
export const levelText = (r: RiskLevel) => `Nivel ${levelOf(r)}`;

export const EVENT_LABEL: Record<string, string> = {
  'assistant.state': 'Cambio de estado',
  'module.status': 'Estado de módulo',
  'approval.requested': 'Confirmación solicitada',
  'approval.resolved': 'Confirmación resuelta',
  'tool.invoked': 'Herramienta',
  'audit.appended': 'Registro de auditoría',
  'emergency.changed': 'Modo emergencia',
  'agent.state': 'Estado de un agente',
  'task.updated': 'Tarea de agentes',
  'connector.event': 'Conector',
  'automation.run': 'Automatización',
  'notification': 'Aviso',
  'autopilot.changed': 'Piloto automático',
  'proactive.paused': 'Pausa general',
};

const ACTION_LABEL: Record<string, string> = {
  'autopilot.settings': 'Ajustes del piloto', 'autopilot.goal.add': 'Objetivo permanente añadido', 'autopilot.goal.remove': 'Objetivo permanente borrado', 'autopilot.run': 'Repaso del piloto', 'autopilot.task.create': 'Tarea encargada por el piloto', 'proactive.pause': 'Pausa general', 'proactive.resume': 'Reanudado',
  'task.create': 'Objetivo encargado', 'task.resume': 'Objetivo continuado', 'agent.disable': 'Agente pausado', 'agent.enable': 'Agente activado', 'agent.configure': 'Agente configurado', 'home.settings': 'Ajustes del hogar', 'home.pin.set': 'PIN de adulto cambiado',
  'approval.approved': 'Operación aprobada', 'approval.denied': 'Operación denegada', 'connector.configure': 'Conector configurado', 'connector.enable': 'Conector activado', 'connector.disable': 'Conector apagado', 'tool.invoke': 'Usó', 'ai.turn': 'Consultó la IA', 'grant.add': 'Permiso concedido',
};
/** Nombre legible de una acción del registro; si no tiene, el suyo propio. */
export const actionLabel = (a: string) => ACTION_LABEL[a] ?? a;
/** ¿Es el eco de una consulta que hace la propia pantalla al refrescarse? No es actividad de nadie. */
export function isScreenEvent(type: string, payload: unknown): boolean {
  const p = (payload ?? {}) as { tool?: string; action?: string; target?: string; outcome?: string; principal?: { kind?: string } };
  if (p.principal?.kind !== 'user') return false;
  if (type === 'tool.invoked') return p.outcome === 'ok' && SCREEN_READS.includes(p.tool ?? '');
  return type === 'audit.appended' && p.action === 'tool.invoke' && p.outcome === 'success' && SCREEN_READS.includes(p.target ?? '');
}

export const PRINCIPAL_LABEL: Record<string, string> = {
  user: 'Usuario',
  core: 'Núcleo',
  module: 'Módulo',
  agent: 'Agente',
  connector: 'Conector',
  automation: 'Automatización',
};

export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'hace unos segundos';
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  return new Date(iso).toLocaleString('es-ES');
}
