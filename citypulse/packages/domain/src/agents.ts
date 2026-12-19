import { z } from 'zod';
import { Claim } from './opportunity.ts';

/** Los seis agentes especializados (requisito §7). */
export const AgentId = z.enum([
  'business_intelligence',
  'need_detector',
  'tourism_intelligence',
  'competitor_analyst',
  'geo_intelligence',
  'trend_analyst',
]);
export type AgentId = z.infer<typeof AgentId>;

/** Petición del orquestador a un agente: alcance acotado para evitar trabajo duplicado. */
export const AgentTask = z
  .object({
    taskId: z.uuid(),
    runId: z.uuid(),
    agent: AgentId,
    question: z.string().min(1),
    cityIds: z.array(z.string().min(1)).min(1),
    sectors: z.array(z.string()).default([]),
    /** Resultados previos de otros agentes que este puede reutilizar (por taskId). */
    dependsOn: z.array(z.uuid()).default([]),
  })
  .strict();
export type AgentTask = z.infer<typeof AgentTask>;

/** Resultado estructurado y verificable de un agente. */
export const AgentResult = z
  .object({
    taskId: z.uuid(),
    agent: AgentId,
    findings: z.array(Claim),
    /** Datos que el agente necesitaba y no encontró. */
    dataGaps: z.array(z.string()),
    /** Herramientas invocadas (para auditoría y reproducibilidad). */
    toolCalls: z.array(z.object({ tool: z.string(), argsHash: z.string() }).strict()),
    status: z.enum(['ok', 'partial', 'failed']),
  })
  .strict();
export type AgentResult = z.infer<typeof AgentResult>;
